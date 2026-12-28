package server_test

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/lostevo/gameserverpanel/daemon/internal/gitsync"
	"github.com/lostevo/gameserverpanel/daemon/internal/server"
)

// fakeGit liefert je Repository einen festen Commit und ein Archiv mit GitHubs Präfix-Ordner.
type fakeGit struct {
	mu         sync.Mutex
	sha        string
	files      map[string]string
	resolveErr error
	downloads  int
	// slow verzögert jedes gelesene Stück des Archivs (für Fortschrittszeilen)
	slow time.Duration
	// wait: Pause, bevor das Archiv die ersten Daten liefert (nur mit slow)
	wait time.Duration
	// sized: Das Archiv nennt seine Größe (wie mit Content-Length); sonst −1 wie meist bei GitHub
	sized bool
	// treeErr: Antwort von Tree; nil = Dateiliste aus files
	treeErr error
	trees   int
	// fileDownloads zählt einzeln geholte Dateien; corrupt verfälscht sie
	fileDownloads int
	corrupt       bool
}

// slowBody liefert das Archiv in kleinen Stücken mit Pause und nennt die Größe wie gitsync.Sized.
type slowBody struct {
	data  []byte
	size  int64
	delay time.Duration
	// wait: Pause vor dem ersten Stück (GitHub erzeugt das Archiv noch)
	wait time.Duration
}

func (b *slowBody) Read(p []byte) (int, error) {
	if len(b.data) == 0 {
		return 0, io.EOF
	}
	time.Sleep(b.delay + b.wait)
	b.wait = 0
	n := copy(p[:min(len(p), 64)], b.data)
	b.data = b.data[n:]
	return n, nil
}

func (b *slowBody) Close() error { return nil }
func (b *slowBody) Size() int64  { return b.size }

func (g *fakeGit) Resolve(_ context.Context, _ gitsync.Repo) (string, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.sha, g.resolveErr
}

func (g *fakeGit) Tree(_ context.Context, repo gitsync.Repo, _ string) (gitsync.Tree, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.trees++
	if g.treeErr != nil {
		return gitsync.Tree{}, g.treeErr
	}
	var tree gitsync.Tree
	for name, content := range g.files {
		relative := name
		if repo.Source != "" {
			trimmed, ok := strings.CutPrefix(name, repo.Source+"/")
			if !ok {
				continue
			}
			relative = trimmed
		}
		tree.Entries = append(tree.Entries, gitsync.TreeEntry{Path: relative, SHA: blobSHA(content), Size: int64(len(content))})
	}
	return tree, nil
}

// File liefert den Inhalt wie raw.githubusercontent.com; corrupt verfälscht ihn (Prüfsumme passt nicht).
func (g *fakeGit) File(ctx context.Context, repo gitsync.Repo, _ string, entry gitsync.TreeEntry) (io.ReadCloser, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.fileDownloads++
	name := entry.Path
	if repo.Source != "" {
		name = repo.Source + "/" + name
	}
	content, ok := g.files[name]
	if !ok {
		return nil, gitsync.ErrNoAccess
	}
	if g.corrupt {
		content = strings.ToUpper(content)
	}
	return gitsync.NewBlobReader(io.NopCloser(strings.NewReader(content)), entry.SHA, entry.Size), nil
}

func blobSHA(content string) string {
	h := sha1.New() //nolint:gosec // Git-Prüfsumme, keine Sicherheitsfunktion
	_, _ = fmt.Fprintf(h, "blob %d\x00%s", len(content), content)
	return hex.EncodeToString(h.Sum(nil))
}

func (g *fakeGit) Download(_ context.Context, _ gitsync.Repo, sha string) (io.ReadCloser, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.downloads++
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	prefix := "owner-repo-" + sha[:7] + "/"
	if err := tw.WriteHeader(&tar.Header{Name: prefix, Typeflag: tar.TypeDir, Mode: 0o755}); err != nil {
		return nil, err
	}
	for name, content := range g.files {
		if err := tw.WriteHeader(&tar.Header{Name: prefix + name, Typeflag: tar.TypeReg, Mode: 0o644, Size: int64(len(content))}); err != nil {
			return nil, err
		}
		if _, err := tw.Write([]byte(content)); err != nil {
			return nil, err
		}
	}
	if err := tw.Close(); err != nil {
		return nil, err
	}
	if err := gz.Close(); err != nil {
		return nil, err
	}
	if g.slow > 0 {
		size := int64(-1)
		if g.sized {
			size = int64(buf.Len())
		}
		return &slowBody{data: buf.Bytes(), size: size, delay: g.slow, wait: g.wait}, nil
	}
	return io.NopCloser(&buf), nil
}

func (g *fakeGit) set(sha string, files map[string]string, err error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.sha, g.files, g.resolveErr = sha, files, err
}

func (g *fakeGit) count() int {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.downloads
}

func TestGitSyncBeforeStart(t *testing.T) {
	f := newFixture(t)
	git := &fakeGit{}
	f.env.Git = git
	f.env.GitStateDir = filepath.Join(f.dir, "git")
	git.set("1111111111111111111111111111111111111111", map[string]string{"lua/init.lua": "print(1)", "README.md": "hallo"}, nil)

	cfg := testConfig()
	cfg.Git = []gitsync.Repo{{ID: "repo1", Repository: "owner/repo", Path: "garrysmod/addons/mein-addon", Clean: true}}
	instance := f.put(t, cfg)
	addon := filepath.Join(instance.VolumePath(), "garrysmod/addons/mein-addon")
	if err := os.MkdirAll(addon, 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(addon, "alt.lua"), []byte("weg"), 0o644); err != nil {
		t.Fatal(err)
	}

	start := func() []server.GitResult {
		t.Helper()
		if err := instance.Start(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateRunning)
		results := <-f.reporter.Git
		if err := instance.Stop(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateOffline)
		return results
	}

	results := start()
	if len(results) != 1 || !results[0].Changed || results[0].Commit != git.sha || results[0].Error != "" {
		t.Fatalf("Ergebnis: %+v", results)
	}
	if data, err := os.ReadFile(filepath.Join(addon, "lua/init.lua")); err != nil || string(data) != "print(1)" {
		t.Errorf("Datei aus dem Repo: %q %v", data, err)
	}
	if _, err := os.Stat(filepath.Join(addon, "alt.lua")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("Spiegeln hat alte Datei behalten: %v", err)
	}
	if !consoleContains(instance, "auf 1111111 aktualisiert") {
		t.Error("Konsolenzeile fehlt")
	}

	// Gleicher Commit: kein erneuter Download
	results = start()
	if git.count() != 1 || results[0].Changed || results[0].Commit != git.sha {
		t.Errorf("unverändert: downloads=%d %+v", git.count(), results)
	}

	// Fehler: Server startet trotzdem, alter Commit bleibt gemeldet
	git.set("2222222222222222222222222222222222222222", nil, gitsync.ErrNoAccess)
	results = start()
	if results[0].Error == "" || results[0].Commit != "1111111111111111111111111111111111111111" {
		t.Errorf("Fehler: %+v", results)
	}
	if _, err := os.Stat(filepath.Join(addon, "lua/init.lua")); err != nil {
		t.Errorf("alter Stand fehlt: %v", err)
	}

	// Neuer Commit: neu holen
	git.set("3333333333333333333333333333333333333333", map[string]string{"neu.lua": "x"}, nil)
	results = start()
	if !results[0].Changed || git.count() != 2 {
		t.Errorf("neuer Commit: %+v", results)
	}
	if _, err := os.Stat(filepath.Join(addon, "lua/init.lua")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("Spiegeln: alte Repo-Datei noch da: %v", err)
	}

	if err := f.manager.Delete(context.Background(), testUUID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(f.dir, "git", testUUID+".json")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("Stand nach Löschen noch da: %v", err)
	}
}

func TestGitSyncTakesSourceFolder(t *testing.T) {
	f := newFixture(t)
	git := &fakeGit{}
	f.env.Git = git
	f.env.GitStateDir = filepath.Join(f.dir, "git")
	git.set("4444444444444444444444444444444444444444", map[string]string{
		"README.md": "nicht kopieren",
		"gmod-server-files/addons/a/lua/init.lua": "print(1)",
		"gmod-server-files/gamemodes/gm/gm.txt":   "gm",
	}, nil)

	cfg := testConfig()
	cfg.Git = []gitsync.Repo{{ID: "repo1", Repository: "owner/repo", Source: "gmod-server-files", Path: "garrysmod"}}
	instance := f.put(t, cfg)
	root := filepath.Join(instance.VolumePath(), "garrysmod")
	if err := os.MkdirAll(filepath.Join(root, "cfg"), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "cfg/server.cfg"), []byte("bleibt"), 0o644); err != nil {
		t.Fatal(err)
	}

	if err := instance.Start(); err != nil {
		t.Fatal(err)
	}
	waitState(t, instance, server.StateRunning)
	results := <-f.reporter.Git
	if err := instance.Stop(); err != nil {
		t.Fatal(err)
	}
	waitState(t, instance, server.StateOffline)

	if len(results) != 1 || !results[0].Changed || results[0].Error != "" {
		t.Fatalf("Ergebnis: %+v", results)
	}
	for name, want := range map[string]string{"addons/a/lua/init.lua": "print(1)", "gamemodes/gm/gm.txt": "gm", "cfg/server.cfg": "bleibt"} {
		if data, err := os.ReadFile(filepath.Join(root, name)); err != nil || string(data) != want {
			t.Errorf("%s: %q %v", name, data, err)
		}
	}
	for _, name := range []string{"README.md", "gmod-server-files"} {
		if _, err := os.Stat(filepath.Join(root, name)); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("%s sollte fehlen: %v", name, err)
		}
	}
}

func TestParseConfigValidatesGit(t *testing.T) {
	cfg := testConfig()
	cfg.Git = []gitsync.Repo{{ID: "a", Repository: "owner/repo", Path: "/"}}
	if err := cfg.Validate(); err == nil {
		t.Error("Wurzel als Ziel akzeptiert")
	}
	cfg.Git = []gitsync.Repo{{ID: "a", Repository: "owner/repo", Path: "x"}, {ID: "a", Repository: "owner/repo", Path: "y"}}
	if err := cfg.Validate(); err == nil {
		t.Error("doppelte ID akzeptiert")
	}
}

// progressFiles liefert 40 Dateien, deren Archiv einige KB groß wird (schlecht komprimierbar).
func progressFiles(seed int) map[string]string {
	files := map[string]string{}
	for i := range 40 {
		files[fmt.Sprintf("lua/datei%02d.lua", i)] = strings.Repeat(fmt.Sprintf("%x", (i+seed)*7919), 200)
	}
	return files
}

// syncWithProgress startet und stoppt den Server einmal und liefert die Fortschrittszeilen der Konsole.
func syncWithProgress(t *testing.T, f *fixture, instance *server.Server) []string {
	t.Helper()
	if err := instance.Start(); err != nil {
		t.Fatal(err)
	}
	waitState(t, instance, server.StateRunning)
	<-f.reporter.Git
	if err := instance.Stop(); err != nil {
		t.Fatal(err)
	}
	waitState(t, instance, server.StateOffline)
	var progress []string
	for _, line := range instance.Console(500) {
		if strings.Contains(line, "GitHub owner/repo:") && strings.HasSuffix(strings.TrimSpace(line), "…") &&
			!strings.Contains(line, " hole ") {
			progress = append(progress, line)
		}
	}
	if len(progress) == 0 {
		t.Fatalf("keine Fortschrittszeile in der Konsole: %q", instance.Console(500))
	}
	return progress
}

func progressServer(t *testing.T, git *fakeGit) (*fixture, *server.Server) {
	t.Helper()
	f := newFixture(t)
	f.env.Git = git
	f.env.GitStateDir = filepath.Join(f.dir, "git")
	cfg := testConfig()
	cfg.Git = []gitsync.Repo{{ID: "repo1", Repository: "owner/repo", Path: "garrysmod/addons/gross"}}
	return f, f.put(t, cfg)
}

func TestGitSyncProgressWithArchiveSize(t *testing.T) {
	defer server.SetGitProgressInterval(20 * time.Millisecond)()
	git := &fakeGit{slow: 5 * time.Millisecond, sized: true}
	git.set("3333333333333333333333333333333333333333", progressFiles(0), nil)
	f, instance := progressServer(t, git)

	progress := syncWithProgress(t, f, instance)
	if !strings.Contains(progress[0], " KB von ") || !strings.Contains(progress[0], "%), ") || !strings.Contains(progress[0], "Dateien") {
		t.Errorf("Fortschrittszeile: %q", progress[0])
	}
	// Die Dateiliste wird auch bei bekannter Größe geholt: Sie ist die Grundlage für den nächsten Einzelabgleich.
	if git.trees != 1 {
		t.Errorf("Dateiliste: %d Abfragen", git.trees)
	}
	if !consoleContains(instance, "auf 3333333 aktualisiert (") || !consoleContains(instance, "40 Dateien)") {
		t.Errorf("Abschlusszeile fehlt: %q", instance.Console(500))
	}
}

func TestGitSyncProgressFromFileList(t *testing.T) {
	defer server.SetGitProgressInterval(20 * time.Millisecond)()
	git := &fakeGit{slow: 5 * time.Millisecond}
	files := progressFiles(0)
	total := 0
	for _, content := range files {
		total += len(content)
	}
	git.set("3333333333333333333333333333333333333333", files, nil)
	f, instance := progressServer(t, git)

	progress := syncWithProgress(t, f, instance)
	for _, line := range progress {
		if !strings.Contains(line, " entpackt (") || !strings.Contains(line, " von 40 Dateien") ||
			!strings.Contains(line, fmt.Sprintf("von %d KB", (total+1023)/1024)) {
			t.Errorf("Fortschrittszeile: %q", line)
		}
	}
	if git.trees != 1 {
		t.Errorf("Dateiliste: %d Abfragen", git.trees)
	}
}

func TestGitSyncProgressEstimatedFromLastSync(t *testing.T) {
	defer server.SetGitProgressInterval(20 * time.Millisecond)()
	git := &fakeGit{slow: 5 * time.Millisecond, treeErr: gitsync.ErrTreeTruncated}
	f, instance := progressServer(t, git)
	// Stand eines älteren Daemons: nur der Commit als Text
	if err := os.MkdirAll(f.env.GitStateDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(f.env.GitStateDir, testUUID+".json"),
		[]byte(`{"repo1":"2222222222222222222222222222222222222222"}`), 0o600); err != nil {
		t.Fatal(err)
	}

	// Erster Abgleich: weder Größe noch Dateiliste noch gemerkte Größe → ohne Anteil
	git.set("3333333333333333333333333333333333333333", progressFiles(0), nil)
	progress := syncWithProgress(t, f, instance)
	if last := progress[len(progress)-1]; !strings.Contains(last, " geladen, ") || strings.Contains(last, "%") {
		t.Errorf("ohne Anhaltspunkt: %q", last)
	}
	data, err := os.ReadFile(filepath.Join(f.env.GitStateDir, testUUID+".json"))
	if err != nil || !strings.Contains(string(data), `"archiveBytes":`) {
		t.Fatalf("gemerkte Größe: %s %v", data, err)
	}

	// Zweiter Abgleich mit neuem Commit: Schätzung aus der Größe vom letzten Mal, nie 100 % vor dem Ende
	git.set("4444444444444444444444444444444444444444", progressFiles(1), nil)
	progress = syncWithProgress(t, f, instance)
	estimated := 0
	for _, line := range progress {
		if strings.Contains(line, " von ca. ") {
			estimated++
			if strings.Contains(line, "(100 %)") {
				t.Errorf("Schätzung bei 100 %%: %q", line)
			}
		}
	}
	if estimated == 0 {
		t.Errorf("keine geschätzte Zeile: %q", progress)
	}
}

func TestGitSyncFetchesOnlyChangedFiles(t *testing.T) {
	f := newFixture(t)
	git := &fakeGit{}
	f.env.Git = git
	f.env.GitStateDir = filepath.Join(f.dir, "git")
	files := map[string]string{"README.md": "nicht kopieren"}
	for i := range 10 {
		files[fmt.Sprintf("src/lua/datei%d.lua", i)] = fmt.Sprintf("print(%d)", i)
	}
	snapshot := func(changes map[string]string, removed ...string) map[string]string {
		next := map[string]string{}
		for name, content := range files {
			next[name] = content
		}
		for name, content := range changes {
			next[name] = content
		}
		for _, name := range removed {
			delete(next, name)
		}
		files = next
		return next
	}
	git.set("1111111111111111111111111111111111111111", snapshot(nil), nil)

	cfg := testConfig()
	cfg.Git = []gitsync.Repo{{ID: "repo1", Repository: "owner/repo", Source: "src", Path: "garrysmod", Clean: true}}
	instance := f.put(t, cfg)
	root := filepath.Join(instance.VolumePath(), "garrysmod")
	sync := func() server.GitResult {
		t.Helper()
		if err := instance.Start(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateRunning)
		results := <-f.reporter.Git
		if err := instance.Stop(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateOffline)
		if len(results) != 1 || results[0].Error != "" {
			t.Fatalf("Ergebnis: %+v", results)
		}
		return results[0]
	}
	read := func(name string) string {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(root, name))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		return string(data)
	}

	// Erster Abgleich: ganzes Archiv, danach ist die Dateiliste gemerkt
	if result := sync(); !result.Changed || git.count() != 1 || git.fileDownloads != 0 {
		t.Fatalf("erster Abgleich: %+v downloads=%d files=%d", result, git.count(), git.fileDownloads)
	}

	// Eine Datei geändert, eine neu, eine entfernt; eine lokal gelöschte wird nachgeholt
	if err := os.Remove(filepath.Join(root, "lua/datei5.lua")); err != nil {
		t.Fatal(err)
	}
	git.set("2222222222222222222222222222222222222222", snapshot(map[string]string{
		"src/lua/datei1.lua": "print('neu')", "src/lua/neu.lua": "neu",
	}, "src/lua/datei2.lua"), nil)
	result := sync()
	if !result.Changed || result.Commit != git.sha || git.count() != 1 || git.fileDownloads != 3 {
		t.Fatalf("Einzelabgleich: %+v downloads=%d files=%d", result, git.count(), git.fileDownloads)
	}
	if read("lua/datei1.lua") != "print('neu')" || read("lua/neu.lua") != "neu" || read("lua/datei5.lua") != "print(5)" {
		t.Error("geänderte Dateien fehlen")
	}
	if _, err := os.Stat(filepath.Join(root, "lua/datei2.lua")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("entfernte Datei noch da: %v", err)
	}
	if !consoleContains(instance, "auf 2222222 aktualisiert (3 Dateien geändert, 1 entfernt") {
		t.Errorf("Konsolenzeile fehlt: %q", instance.Console(100))
	}

	// Prüfsumme passt nicht: zurück auf das ganze Archiv, das alles richtig stellt
	git.mu.Lock()
	git.corrupt = true
	git.mu.Unlock()
	git.set("3333333333333333333333333333333333333333", snapshot(map[string]string{"src/lua/datei3.lua": "print('drei')"}), nil)
	if result := sync(); !result.Changed || git.count() != 2 {
		t.Fatalf("Prüfsummenfehler: %+v downloads=%d", result, git.count())
	}
	if read("lua/datei3.lua") != "print('drei')" {
		t.Error("Archiv hat die Datei nicht richtig gestellt")
	}
	if !consoleContains(instance, "Einzelabgleich fehlgeschlagen") {
		t.Error("Hinweis auf den Rückfall fehlt")
	}
	git.mu.Lock()
	git.corrupt = false
	git.mu.Unlock()

	// Mehr als die Hälfte geändert: ganzes Archiv
	changes := map[string]string{}
	for i := range 10 {
		changes[fmt.Sprintf("src/lua/datei%d.lua", i)] = fmt.Sprintf("print(%d, 'v4')", i)
	}
	before := git.fileDownloads
	git.set("4444444444444444444444444444444444444444", snapshot(changes), nil)
	if result := sync(); !result.Changed || git.count() != 3 || git.fileDownloads != before {
		t.Fatalf("viele Änderungen: %+v downloads=%d files=%d", result, git.count(), git.fileDownloads-before)
	}
	if read("lua/datei9.lua") != "print(9, 'v4')" {
		t.Error("Archiv nicht entpackt")
	}

	if err := f.manager.Delete(context.Background(), testUUID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(f.dir, "git", testUUID+".files")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("Dateiliste nach Löschen noch da: %v", err)
	}
}

// Ohne "spiegeln": Im Repository gelöschte Dateien verschwinden, eigene und bearbeitete bleiben.
func TestGitSyncRemovesDroppedFiles(t *testing.T) {
	f := newFixture(t)
	git := &fakeGit{}
	f.env.Git = git
	f.env.GitStateDir = filepath.Join(f.dir, "git")
	files := map[string]string{}
	for i := range 12 {
		files[fmt.Sprintf("src/lua/datei%d.lua", i)] = fmt.Sprintf("print(%d)", i)
	}
	next := func(sha string, removed ...int) {
		copied := map[string]string{}
		for name, content := range files {
			copied[name] = content
		}
		for _, i := range removed {
			delete(copied, fmt.Sprintf("src/lua/datei%d.lua", i))
		}
		files = copied
		git.set(sha, copied, nil)
	}
	next("1111111111111111111111111111111111111111")

	cfg := testConfig()
	cfg.Git = []gitsync.Repo{{ID: "repo1", Repository: "owner/repo", Source: "src", Path: "garrysmod"}}
	instance := f.put(t, cfg)
	root := filepath.Join(instance.VolumePath(), "garrysmod")
	sync := func() server.GitResult {
		t.Helper()
		if err := instance.Start(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateRunning)
		results := <-f.reporter.Git
		if err := instance.Stop(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateOffline)
		return results[0]
	}
	exists := func(name string) bool {
		_, err := os.Stat(filepath.Join(root, name))
		return err == nil
	}
	write := func(name, content string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(filepath.Join(root, name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	check := func(when string, gone, there []string) {
		t.Helper()
		for _, name := range gone {
			if exists(name) {
				t.Errorf("%s: %s noch da", when, name)
			}
		}
		for _, name := range there {
			if !exists(name) {
				t.Errorf("%s: %s fehlt", when, name)
			}
		}
	}

	if result := sync(); result.Error != "" {
		t.Fatal(result.Error)
	}
	write("data/geheim.json", "{}")
	write("lua/eigene.lua", "eigen")
	// gleiche Länge wie das Original: Nur die Prüfsumme verrät die Änderung
	write("lua/datei1.lua", "print(9)")
	write("lua/datei2.lua", "print('länger')")

	// Einzelabgleich
	next("2222222222222222222222222222222222222222", 0, 1, 2)
	if result := sync(); result.Error != "" || git.count() != 1 {
		t.Fatalf("Einzelabgleich: %+v downloads=%d", result, git.count())
	}
	own := []string{"data/geheim.json", "lua/eigene.lua", "lua/datei1.lua", "lua/datei2.lua"}
	check("Einzelabgleich", []string{"lua/datei0.lua"}, append(own, "lua/datei3.lua"))
	if !consoleContains(instance, "/garrysmod/lua/datei1.lua gibt es im Repository nicht mehr, bleibt aber") {
		t.Errorf("Hinweis auf die behaltene Datei fehlt: %q", instance.Console(100))
	}

	// GitHub liefert keine Dateiliste: Es bleibt bekannt, was aus dem Repository stammt. Der nächste Start räumt auf.
	git.mu.Lock()
	git.treeErr = errors.New("nicht verfügbar")
	git.mu.Unlock()
	next("3333333333333333333333333333333333333333", 3)
	if result := sync(); result.Error != "" || git.count() != 2 {
		t.Fatalf("ohne Dateiliste: %+v downloads=%d", result, git.count())
	}
	check("ohne Dateiliste", nil, append(own, "lua/datei3.lua"))
	git.mu.Lock()
	git.treeErr = nil
	git.mu.Unlock()
	next("4444444444444444444444444444444444444444", 4)
	if result := sync(); result.Error != "" || git.count() != 3 {
		t.Fatalf("Archiv: %+v downloads=%d", result, git.count())
	}
	check("Archiv", []string{"lua/datei3.lua", "lua/datei4.lua"}, append(own, "lua/datei5.lua"))

	// Anderer Zielordner: Am alten Ort bleibt alles liegen
	cfg.Git[0].Path = "neu"
	if created, err := f.manager.Put(cfg); err != nil || created {
		t.Fatalf("Konfiguration nicht übernommen: created=%v err=%v", created, err)
	}
	next("5555555555555555555555555555555555555555", 5)
	if result := sync(); result.Error != "" {
		t.Fatal(result.Error)
	}
	check("neuer Zielordner", nil, append(own, "lua/datei5.lua"))
}

// Liefert ein zweites Repository dieselbe Datei, bleibt sie.
func TestGitSyncKeepsFilesOfOtherRepos(t *testing.T) {
	f := newFixture(t)
	git := &fakeGit{}
	f.env.Git = git
	f.env.GitStateDir = filepath.Join(f.dir, "git")
	cfg := testConfig()
	cfg.Git = []gitsync.Repo{
		{ID: "repo1", Repository: "owner/eins", Source: "a", Path: "garrysmod"},
		{ID: "repo2", Repository: "owner/zwei", Source: "b", Path: "garrysmod/lua"},
	}
	git.set("1111111111111111111111111111111111111111", map[string]string{
		"a/lua/beide.lua": "gleich", "a/lua/eins.lua": "1", "a/bleibt.lua": "a", "b/beide.lua": "gleich",
	}, nil)
	instance := f.put(t, cfg)
	for _, sha := range []string{"", "2222222222222222222222222222222222222222"} {
		if sha != "" {
			git.set(sha, map[string]string{"a/bleibt.lua": "a", "b/beide.lua": "gleich"}, nil)
		}
		if err := instance.Start(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateRunning)
		<-f.reporter.Git
		if err := instance.Stop(); err != nil {
			t.Fatal(err)
		}
		waitState(t, instance, server.StateOffline)
	}
	root := filepath.Join(instance.VolumePath(), "garrysmod/lua")
	if _, err := os.Stat(filepath.Join(root, "beide.lua")); err != nil {
		t.Errorf("Datei des zweiten Repositories fehlt: %v", err)
	}
	if _, err := os.Stat(filepath.Join(root, "eins.lua")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("gelöschte Datei noch da: %v", err)
	}
}

func TestGitSyncProgressWhileGitHubBuildsArchive(t *testing.T) {
	defer server.SetGitProgressInterval(20 * time.Millisecond)()
	git := &fakeGit{slow: 5 * time.Millisecond, wait: 120 * time.Millisecond}
	git.set("3333333333333333333333333333333333333333", progressFiles(0), nil)
	f, instance := progressServer(t, git)

	progress := syncWithProgress(t, f, instance)
	if !strings.Contains(progress[0], "GitHub erstellt das Archiv, warte auf die ersten Daten (") {
		t.Errorf("erste Zeile: %q", progress[0])
	}
	if last := progress[len(progress)-1]; !strings.Contains(last, " entpackt (") {
		t.Errorf("nach dem Warten: %q", last)
	}
}
