package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/lostevo/gameserverpanel/daemon/internal/files"
	"github.com/lostevo/gameserverpanel/daemon/internal/gitsync"
)

// Grenzen für den Abgleich nur geänderter Dateien. Darüber ist das ganze Archiv meist schneller.
const (
	gitChangesMaxFiles = 2000
	gitChangesWorkers  = 8
	// gitKeptMaxLines: so viele behaltene Dateien nennt die Konsole einzeln
	gitKeptMaxLines = 10
)

// gitManifestID: Repository-IDs aus dem Panel werden zu Dateinamen; andere Zeichen gibt es dort nicht.
var gitManifestID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// gitManifest ist die Dateiliste des zuletzt vollständig geholten Commits: Pfad (relativ zum Zielordner)
// → Git-Prüfsumme und Größe. Damit holt der nächste Start nur, was sich geändert hat, und weiß, welche
// Dateien aus dem Repository stammen.
type gitManifest struct {
	// Commit ist leer, solange die Liste nicht sicher zu den Dateien passt (Archiv nicht vollständig entpackt).
	Commit string `json:"commit"`
	// Origin sagt, wofür die Liste gilt (gitOrigin); fehlt in Listen älterer Daemons
	Origin string                     `json:"origin,omitempty"`
	Files  map[string]gitManifestFile `json:"files"`
}

type gitManifestFile struct {
	SHA  string `json:"s"`
	Size int64  `json:"n"`
}

func (s *Server) gitManifestDir() string {
	return filepath.Join(s.env.GitStateDir, s.uuid+".files")
}

func (s *Server) gitManifestPath(id string) (string, bool) {
	if s.env.GitStateDir == "" || !gitManifestID.MatchString(id) {
		return "", false
	}
	return filepath.Join(s.gitManifestDir(), id+".json"), true
}

func (s *Server) loadGitManifest(id string) gitManifest {
	file, ok := s.gitManifestPath(id)
	if !ok {
		return gitManifest{}
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return gitManifest{}
	}
	var manifest gitManifest
	if err := json.Unmarshal(data, &manifest); err != nil || manifest.Files == nil {
		return gitManifest{}
	}
	return manifest
}

// gitOrigin kennzeichnet Repository, Quell- und Zielordner einer Dateiliste.
func gitOrigin(repo gitsync.Repo) string {
	return repo.Repository + ":" + repo.Source + ":" + path.Clean(repo.Path)
}

func (s *Server) saveGitManifest(repo gitsync.Repo, commit string, tree gitsync.Tree) {
	manifest := gitManifest{Commit: commit, Origin: gitOrigin(repo), Files: make(map[string]gitManifestFile, len(tree.Entries))}
	for _, entry := range tree.Entries {
		manifest.Files[entry.Path] = gitManifestFile{SHA: entry.SHA, Size: entry.Size}
	}
	s.writeGitManifest(repo.ID, manifest)
}

func (s *Server) writeGitManifest(id string, manifest gitManifest) {
	file, ok := s.gitManifestPath(id)
	if !ok {
		return
	}
	data, err := json.Marshal(manifest)
	if err == nil {
		err = os.MkdirAll(s.gitManifestDir(), 0o700)
	}
	if err == nil {
		err = writeFileAtomic(file, data, 0o600)
	}
	if err != nil {
		s.logger().Warn("GitHub-Dateiliste nicht gespeichert", "error", err)
	}
}

// invalidateGitManifest: Die Dateien passen nicht mehr sicher zu einem Commit. Die Liste selbst bleibt, damit
// auch nach einem abgebrochenen Download bekannt ist, was aus dem Repository stammt.
func (s *Server) invalidateGitManifest(id string, manifest gitManifest) {
	if manifest.Files == nil || manifest.Commit == "" {
		return
	}
	manifest.Commit = ""
	s.writeGitManifest(id, manifest)
}

// droppedFiles liefert die Dateien, die aus dem Repository stammen und dort gelöscht wurden. Ohne "spiegeln"
// nur unveränderte: Hat sie jemand auf dem Server bearbeitet, bleiben sie liegen (kept). Dateien, die ein
// anderes verbundenes Repository liefert, bleiben ebenfalls.
func (s *Server) droppedFiles(repo gitsync.Repo, repos []gitsync.Repo, tree gitsync.Tree, manifest gitManifest) (removed, kept []string) {
	if manifest.Origin != "" && manifest.Origin != gitOrigin(repo) {
		return nil, nil
	}
	present := make(map[string]bool, len(tree.Entries))
	for _, entry := range tree.Entries {
		present[entry.Path] = true
	}
	var others map[string]bool
	for name, old := range manifest.Files {
		if present[name] {
			continue
		}
		target := path.Join(repo.Path, name)
		if repo.Clean {
			removed = append(removed, target)
			continue
		}
		info, err := s.files.Info(target, false)
		if err != nil || !info.Mode().IsRegular() || s.files.Denied(target) {
			continue
		}
		if others == nil {
			others = s.otherRepoFiles(repo, repos)
		}
		switch {
		case others[target]:
		case info.Size() == old.Size && s.isBlob(target, old):
			removed = append(removed, target)
		default:
			kept = append(kept, target)
		}
	}
	slices.Sort(removed)
	slices.Sort(kept)
	return removed, kept
}

// otherRepoFiles: alle Dateien, die die übrigen Repositories des Servers zuletzt geliefert haben.
func (s *Server) otherRepoFiles(repo gitsync.Repo, repos []gitsync.Repo) map[string]bool {
	result := map[string]bool{}
	for _, other := range repos {
		if other.ID == repo.ID {
			continue
		}
		for name := range s.loadGitManifest(other.ID).Files {
			result[path.Join(other.Path, name)] = true
		}
	}
	return result
}

// isBlob prüft, ob die Datei auf dem Server noch genau den Inhalt aus dem Repository hat.
func (s *Server) isBlob(target string, blob gitManifestFile) bool {
	file, _, err := s.files.Open(target)
	if err != nil {
		return false
	}
	body := gitsync.NewBlobReader(file, blob.SHA, blob.Size)
	defer body.Close()
	_, err = io.Copy(io.Discard, body)
	return err == nil
}

func (s *Server) deleteDropped(removed []string) error {
	for _, target := range removed {
		if err := s.files.Delete(target); err != nil && !errors.Is(err, files.ErrNotFound) && !errors.Is(err, files.ErrDenied) {
			return fmt.Errorf("%s nicht gelöscht: %w", displayPath(target), err)
		}
	}
	return nil
}

// reportKept nennt Dateien, die es im Repository nicht mehr gibt, die aber auf dem Server bearbeitet wurden.
func (s *Server) reportKept(repo gitsync.Repo, kept []string) {
	for i, target := range kept {
		if i == gitKeptMaxLines {
			s.systemLine("GitHub %s: … und %d weitere.", repo.Repository, len(kept)-i)
			return
		}
		s.systemLine("GitHub %s: %s gibt es im Repository nicht mehr, bleibt aber, weil die Datei auf dem Server geändert wurde.",
			repo.Repository, displayPath(target))
	}
}

// pruneGitManifests entfernt Dateilisten von Repositories, die nicht mehr verbunden sind.
func (s *Server) pruneGitManifests(repos []gitsync.Repo) {
	if s.env.GitStateDir == "" {
		return
	}
	keep := map[string]bool{}
	for _, repo := range repos {
		keep[repo.ID+".json"] = true
	}
	entries, err := os.ReadDir(s.gitManifestDir())
	if err != nil {
		return
	}
	for _, entry := range entries {
		if !keep[entry.Name()] {
			_ = os.Remove(filepath.Join(s.gitManifestDir(), entry.Name()))
		}
	}
}

// gitChange ist eine Datei, die der Abgleich holen muss.
type gitChange struct {
	entry  gitsync.TreeEntry
	target string
}

// syncChanges holt nur die Dateien, die sich seit dem gemerkten Commit geändert haben, fehlen oder lokal eine
// andere Größe haben, und entfernt Dateien, die es im Repository nicht mehr gibt (droppedFiles). Liefert
// (nil, nil), wenn sich der Abgleich nicht lohnt; dann lädt der Aufrufer das ganze Archiv. Bei einem Fehler
// können schon einzelne Dateien neu sein, das Archiv bringt danach alles auf den neuen Stand.
func (s *Server) syncChanges(ctx context.Context, repo gitsync.Repo, repos []gitsync.Repo, sha string, tree gitsync.Tree, manifest gitManifest) (*gitChange, error) {
	if len(tree.Entries) == 0 {
		// Leerer oder fehlender Ordner im Repository: Das Archiv meldet den Grund verständlich.
		return nil, nil
	}
	var changes []gitChange
	var changedBytes, totalBytes int64
	for _, entry := range tree.Entries {
		totalBytes += entry.Size
		target := path.Join(repo.Path, entry.Path)
		if s.files.Denied(target) {
			continue
		}
		if old, ok := manifest.Files[entry.Path]; ok && old.SHA == entry.SHA {
			if info, err := s.files.Info(target, false); err == nil && info.Mode().IsRegular() && info.Size() == entry.Size {
				continue
			}
		}
		changes = append(changes, gitChange{entry: entry, target: target})
		changedBytes += entry.Size
		if len(changes) > gitChangesMaxFiles {
			s.systemLine("GitHub %s: mehr als %d Dateien geändert, lade das ganze Repository …", repo.Repository, gitChangesMaxFiles)
			return nil, nil
		}
	}
	if totalBytes > 0 && changedBytes*2 > totalBytes {
		s.systemLine("GitHub %s: mehr als die Hälfte geändert, lade das ganze Repository …", repo.Repository)
		return nil, nil
	}
	removed, kept := s.droppedFiles(repo, repos, tree, manifest)
	s.systemLine("GitHub %s: %d Dateien geändert (%s), %d entfernt – hole nur die Änderungen …", repo.Repository,
		len(changes), formatMiB(changedBytes), len(removed))

	if err := s.fetchChanges(ctx, repo, sha, changes, changedBytes); err != nil {
		return nil, err
	}
	if err := s.deleteDropped(removed); err != nil {
		return nil, err
	}
	s.reportKept(repo, kept)
	s.systemLine("GitHub %s: auf %s aktualisiert (%d Dateien geändert, %d entfernt, %s).", repo.Repository, shortSHA(sha),
		len(changes), len(removed), formatMiB(changedBytes))
	return &gitChange{}, nil
}

// fetchChanges lädt die Dateien parallel und schreibt jede atomar (erst nach geprüfter Prüfsumme sichtbar).
func (s *Server) fetchChanges(ctx context.Context, repo gitsync.Repo, sha string, changes []gitChange, totalBytes int64) error {
	if len(changes) == 0 {
		return nil
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var doneFiles, doneBytes atomic.Int64
	reportCtx, stopReport := context.WithCancel(ctx)
	reported := make(chan struct{})
	go func() {
		defer close(reported)
		ticker := time.NewTicker(gitProgressInterval)
		defer ticker.Stop()
		for {
			select {
			case <-reportCtx.Done():
				return
			case <-ticker.C:
				s.systemLine("GitHub %s: %d von %d Dateien (%s von %s) …", repo.Repository, doneFiles.Load(), len(changes),
					formatMiB(doneBytes.Load()), formatMiB(totalBytes))
			}
		}
	}()
	defer func() {
		stopReport()
		<-reported
	}()

	jobs := make(chan gitChange)
	var once sync.Once
	var firstErr error
	var wg sync.WaitGroup
	for range min(gitChangesWorkers, len(changes)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for change := range jobs {
				if err := s.fetchChange(ctx, repo, sha, change); err != nil {
					once.Do(func() {
						firstErr = err
						cancel()
					})
					return
				}
				doneFiles.Add(1)
				doneBytes.Add(change.entry.Size)
			}
		}()
	}
send:
	for _, change := range changes {
		select {
		case jobs <- change:
		case <-ctx.Done():
			break send
		}
	}
	close(jobs)
	wg.Wait()
	if firstErr != nil {
		return firstErr
	}
	return ctx.Err()
}

func (s *Server) fetchChange(ctx context.Context, repo gitsync.Repo, sha string, change gitChange) error {
	body, err := s.env.Git.File(ctx, repo, sha, change.entry)
	if err != nil {
		return fmt.Errorf("%s: %w", change.entry.Path, err)
	}
	defer body.Close()
	if _, err := s.files.Write(change.target, body, change.entry.Size); err != nil {
		return fmt.Errorf("%s: %w", change.entry.Path, err)
	}
	if change.entry.Executable {
		_ = s.files.Chmod(change.target, 0o755)
	}
	return nil
}
