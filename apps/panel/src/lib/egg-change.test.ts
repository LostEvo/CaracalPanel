import { describe, expect, it } from "vitest";
import { carryOverVariables } from "./egg-change";

describe("carryOverVariables", () => {
  it("übernimmt passende Werte gleichen Namens und füllt den Rest mit Standardwerten", () => {
    const current = [
      { envName: "SRCDS_MAP", value: "rp_downtown" },
      { envName: "MAX_PLAYERS", value: "128" },
      { envName: "WORKSHOP_ID", value: "123" },
    ];
    const target = [
      { envName: "SRCDS_MAP", defaultValue: "gm_construct", rules: "required|string|max:64" },
      { envName: "MAX_PLAYERS", defaultValue: "32", rules: "required|numeric|max:64" },
      { envName: "TICKRATE", defaultValue: "66", rules: "required|numeric" },
    ];
    expect(carryOverVariables(current, target)).toEqual({
      SRCDS_MAP: "rp_downtown",
      // 128 verletzt max:64 des neuen Eggs
      MAX_PLAYERS: "32",
      TICKRATE: "66",
    });
  });
});
