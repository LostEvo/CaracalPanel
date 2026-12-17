import { describe, expect, it } from "vitest";
import { activeServerTab, serverTabHref, visibleServerTabs } from "./server-tabs";

describe("Server-Bereiche", () => {
  it("zeigt nur Bereiche mit Recht, Sub-User sehen immer „Nutzer“", () => {
    expect(visibleServerTabs({ role: "subuser", permissions: ["file.read"] })).toEqual([
      "overview",
      "files",
      "users",
    ]);
    expect(visibleServerTabs({ role: "admin", permissions: ["logs.read"] })).toEqual(["overview", "logs"]);
  });

  it("baut Links und erkennt den aktiven Bereich", () => {
    expect(serverTabHref("abcd1234", "overview")).toBe("/servers/abcd1234");
    expect(serverTabHref("abcd1234", "files")).toBe("/servers/abcd1234/files");
    expect(activeServerTab("/servers/abcd1234", "abcd1234")).toBe("overview");
    expect(activeServerTab("/servers/abcd1234/files/edit", "abcd1234")).toBe("files");
    expect(activeServerTab("/servers/abcd1234/logs/x", "abcd1234")).toBeNull();
    expect(activeServerTab("/servers/ffff0000/files", "abcd1234")).toBeNull();
  });
});
