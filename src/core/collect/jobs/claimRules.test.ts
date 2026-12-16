import { describe, expect, it } from "vitest";

import { claimRulesSql } from "./claimRules";

const STATUS = { pending: "pending", running: "running" };

function render(rules: Parameters<typeof claimRulesSql>[0]) {
  const { guards, rank } = claimRulesSql(rules, STATUS);
  const flat = (sql: string) => sql.replace(/\s+/g, " ").trim();
  return {
    guards: flat(guards.sql),
    guardValues: guards.values,
    rank: flat(rank.sql),
    rankValues: rank.values,
  };
}

describe("claimRulesSql", () => {
  it("ne pose aucune condition sur une sorte qui ne déclare qu'un rang", () => {
    const sql = render({ simple: { rank: 4 } });
    expect(sql.guards).toBe("");
    expect(sql.rank).toBe(
      'CASE WHEN candidate."kind" = ? THEN ?::int ELSE ?::int END',
    );
    expect(sql.rankValues).toEqual(["simple", 4, 1]);
  });

  it("plafonne les jobs en cours d'une sorte", () => {
    const sql = render({ lourd: { rank: 1, maxRunning: 2 } });
    expect(sql.guards).toMatch(/^AND \( candidate\."kind" <> \? OR \(/);
    expect(sql.guardValues).toEqual(["lourd", "running", "lourd", 2]);
  });

  it("fait céder une sorte devant toutes celles qu'elle nomme", () => {
    const sql = render({ fond: { rank: 1, yieldsTo: ["a", "b"] } });
    expect(sql.guards).toContain('waiting."kind" IN (?,?)');
    expect(sql.guards).not.toContain("running");
    expect(sql.guardValues).toEqual(["fond", "pending", "a", "b"]);
  });

  it("un slot réservé lève la cession et passe avant tous les rangs", () => {
    const sql = render({
      premier: { rank: 0 },
      reserve: { rank: 5, yieldsTo: ["premier"], reservedSlots: 1 },
    });
    expect(sql.guardValues.slice(-3)).toEqual(["running", "reserve", 1]);
    expect(sql.rankValues.slice(0, 5)).toEqual([
      "reserve",
      "running",
      "reserve",
      1,
      -1,
    ]);
  });

  it("reste valide sans aucune règle", () => {
    expect(render({})).toMatchObject({ guards: "", rank: "?::int" });
  });
});
