import { describe, expect, it } from "vitest";
import { LEAGUE_STANDINGS, TEAM_ID, TEAM_NAME } from "../data/matchData";
import {
  calculateLosingStreak,
  calculateUnbeatenStreak,
  getRelegationDelta,
  rankStandings,
  summarizeForm,
  type MatchOutcome,
  type StandingRow,
} from "./streak";

function outcomes(...sequence: MatchOutcome[]) {
  return sequence.map((outcome, index) => ({ outcome, id: `m-${index}` }));
}

describe("calculateLosingStreak", () => {
  it("returns 0 for an empty match history", () => {
    expect(calculateLosingStreak([])).toBe(0);
  });

  it("returns 0 when every match is a win", () => {
    expect(calculateLosingStreak(outcomes("W", "W", "W", "W"))).toBe(0);
  });

  it("returns 0 when every match is a draw", () => {
    expect(calculateLosingStreak(outcomes("D", "D", "D"))).toBe(0);
  });

  it("counts every match when the whole history is losses", () => {
    expect(calculateLosingStreak(outcomes("L", "L", "L", "L", "L"))).toBe(5);
  });

  it("stops at the first win when the streak is interrupted", () => {
    expect(calculateLosingStreak(outcomes("L", "L", "L", "W", "L", "L"))).toBe(2);
  });

  it("stops at the first draw when the streak is interrupted", () => {
    expect(calculateLosingStreak(outcomes("L", "D", "L", "L", "L"))).toBe(3);
  });

  it("handles a single loss", () => {
    expect(calculateLosingStreak(outcomes("L"))).toBe(1);
  });

  it("handles a single win or draw", () => {
    expect(calculateLosingStreak(outcomes("W"))).toBe(0);
    expect(calculateLosingStreak(outcomes("D"))).toBe(0);
  });

  it("only counts losses at the most recent end of the history", () => {
    // Oldest first, most recent last: the trailing result is a win.
    expect(calculateLosingStreak(outcomes("L", "L", "L", "L", "W"))).toBe(0);
  });

  it("does not mutate the input array", () => {
    const history = outcomes("W", "L", "L");
    const snapshot = [...history];
    calculateLosingStreak(history);
    expect(history).toEqual(snapshot);
  });
});

describe("calculateUnbeatenStreak", () => {
  it("counts trailing wins and draws and stops at a loss", () => {
    expect(calculateUnbeatenStreak(outcomes("L", "W", "D", "W"))).toBe(3);
    expect(calculateUnbeatenStreak(outcomes("W", "W", "L"))).toBe(0);
    expect(calculateUnbeatenStreak([])).toBe(0);
  });
});

describe("summarizeForm", () => {
  it("totals wins, draws and losses", () => {
    expect(summarizeForm(outcomes("W", "D", "L", "L", "W", "D"))).toEqual({ W: 2, D: 2, L: 2 });
    expect(summarizeForm([])).toEqual({ W: 0, D: 0, L: 0 });
  });
});

function row(partial: Partial<StandingRow> & Pick<StandingRow, "id" | "team">): StandingRow {
  return {
    played: 10,
    won: 3,
    drawn: 3,
    lost: 4,
    goalsFor: 10,
    goalsAgainst: 14,
    points: 12,
    previousRank: 5,
    ...partial,
  };
}

describe("rankStandings & getRelegationDelta", () => {
  it("places the mock Man Dan FC 7th of 8 (2nd-from-bottom) with a -1 rank delta", () => {
    const relegation = getRelegationDelta(LEAGUE_STANDINGS);
    expect(relegation).not.toBeNull();
    expect(relegation).toMatchObject({
      teamId: TEAM_ID,
      team: TEAM_NAME,
      rank: 7,
      previousRank: 6,
      delta: -1,
      movement: "down",
      totalTeams: 8,
      isSecondFromBottom: true,
    });
  });

  it("sorts the mock table by points and pulls Man Dan FC out as the highlighted row", () => {
    const ranked = rankStandings(LEAGUE_STANDINGS);
    expect(ranked).toHaveLength(8);
    const points = ranked.map((entry) => entry.points);
    expect(points).toEqual([...points].sort((a, b) => b - a));

    const manDan = ranked.find((entry) => entry.id === TEAM_ID);
    expect(manDan?.rank).toBe(7);
    expect(manDan?.delta).toBe(-1);
    expect(manDan?.movement).toBe("down");
    // 2nd-from-bottom is index length - 2.
    expect(ranked[ranked.length - 2]?.id).toBe(TEAM_ID);
    expect(ranked[ranked.length - 1]?.id).toBe("bien-hoa-timber");
  });

  it("returns null when fewer than two teams exist", () => {
    expect(getRelegationDelta([])).toBeNull();
    expect(getRelegationDelta([row({ id: "only", team: "Only FC", points: 30, previousRank: 1 })])).toBeNull();
  });

  it("breaks point ties by goal difference, then goals scored", () => {
    const table: StandingRow[] = [
      row({ id: "a", team: "Alpha", points: 20, goalsFor: 15, goalsAgainst: 10, previousRank: 1 }),
      row({ id: "b", team: "Beta", points: 20, goalsFor: 18, goalsAgainst: 10, previousRank: 3 }),
      row({ id: "c", team: "Gamma", points: 20, goalsFor: 16, goalsAgainst: 11, previousRank: 2 }),
    ];
    const ranked = rankStandings(table);
    expect(ranked.map((entry) => entry.id)).toEqual(["b", "c", "a"]);
    expect(ranked.map((entry) => entry.goalDifference)).toEqual([8, 5, 5]);
    expect(ranked.map((entry) => entry.delta)).toEqual([2, 0, -2]);
  });

  it("reports an upward move when the 2nd-from-bottom side climbed a place", () => {
    const table: StandingRow[] = [
      row({ id: "top", team: "Top FC", points: 30, previousRank: 1 }),
      row({ id: "second", team: "Safe FC", points: 22, previousRank: 3 }),
      row({ id: "third", team: "Playoff FC", points: 17, previousRank: 4 }),
      row({ id: "bottom", team: "Bottom FC", points: 8, previousRank: 4 }),
    ];
    const relegation = getRelegationDelta(table);
    expect(relegation).toMatchObject({
      teamId: "third",
      team: "Playoff FC",
      rank: 3,
      previousRank: 4,
      delta: 1,
      movement: "up",
      totalTeams: 4,
      isSecondFromBottom: true,
    });
  });

  it("reports unchanged when the 2nd-from-bottom side kept its rank", () => {
    const table: StandingRow[] = [
      row({ id: "top", team: "Top FC", points: 30, previousRank: 1 }),
      row({ id: "playoff", team: "Playoff FC", points: 17, previousRank: 2 }),
      row({ id: "bottom", team: "Bottom FC", points: 8, previousRank: 3 }),
    ];
    expect(getRelegationDelta(table)).toMatchObject({
      teamId: "playoff",
      rank: 2,
      previousRank: 2,
      delta: 0,
      movement: "unchanged",
      totalTeams: 3,
    });
  });
});
