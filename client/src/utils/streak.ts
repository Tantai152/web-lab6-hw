/**
 * Pure streak & standings helpers for Man Dan FC.
 *
 * Convention: `matches` is ordered chronologically — oldest first, most recent
 * LAST. `calculateLosingStreak` walks backwards from the most recent match and
 * counts consecutive "L" results until the first "W" or "D".
 */

export type MatchOutcome = "W" | "D" | "L";

export interface MatchLike {
  outcome: MatchOutcome;
}

export interface StandingRow {
  id: string;
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  /** Rank the team held before the latest matchday (1 = top). */
  previousRank: number;
}

export type Movement = "up" | "down" | "unchanged";

export interface RankedStanding extends StandingRow {
  rank: number;
  goalDifference: number;
  /** previousRank - rank. Positive = climbed, negative = slipped. */
  delta: number;
  movement: Movement;
}

export interface RelegationDelta {
  teamId: string;
  team: string;
  /** Current rank (1-based) of the 2nd-from-bottom team. */
  rank: number;
  previousRank: number;
  /** Positive = moved up the table, negative = dropped. */
  delta: number;
  movement: Movement;
  totalTeams: number;
  /** Always true for this helper; kept explicit for UI/tests. */
  isSecondFromBottom: boolean;
  label: string;
}

/**
 * Count consecutive losses from the most recent match backwards.
 * Stops at the first win or draw. An empty history has a streak of 0.
 */
export function calculateLosingStreak(matches: readonly MatchLike[]): number {
  let streak = 0;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    if (!match) continue;
    if (match.outcome === "L") {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Count consecutive unbeaten results ("W" or "D") from the most recent match.
 * Used as the secondary badge next to the losing-streak counter.
 */
export function calculateUnbeatenStreak(matches: readonly MatchLike[]): number {
  let streak = 0;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    if (!match) continue;
    if (match.outcome === "W" || match.outcome === "D") {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

/** Win / draw / loss totals for a match history. */
export function summarizeForm(matches: readonly MatchLike[]): Record<MatchOutcome, number> {
  const totals: Record<MatchOutcome, number> = { W: 0, D: 0, L: 0 };
  for (const match of matches) {
    totals[match.outcome] += 1;
  }
  return totals;
}

function movementForDelta(delta: number): Movement {
  if (delta > 0) return "up";
  if (delta < 0) return "down";
  return "unchanged";
}

/**
 * Sort standings (points desc, goal difference desc, goals for desc, name asc)
 * and attach current rank, goal difference, rank delta and movement direction.
 */
export function rankStandings(standings: readonly StandingRow[]): RankedStanding[] {
  const sorted = [...standings].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.goalsFor - a.goalsAgainst;
    const gdB = b.goalsFor - b.goalsAgainst;
    if (gdB !== gdA) return gdB - gdA;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.team.localeCompare(b.team);
  });

  return sorted.map((row, index) => {
    const rank = index + 1;
    const delta = row.previousRank - rank;
    return {
      ...row,
      rank,
      goalDifference: row.goalsFor - row.goalsAgainst,
      delta,
      movement: movementForDelta(delta),
    };
  });
}

/**
 * Return the rank delta for the team sitting 2nd-from-bottom (the relegation
 * play-off spot) in the current table. Returns null when fewer than 2 teams
 * exist.
 */
export function getRelegationDelta(standings: readonly StandingRow[]): RelegationDelta | null {
  const ranked = rankStandings(standings);
  if (ranked.length < 2) return null;

  const target = ranked[ranked.length - 2];
  if (!target) return null;

  return {
    teamId: target.id,
    team: target.team,
    rank: target.rank,
    previousRank: target.previousRank,
    delta: target.delta,
    movement: target.movement,
    totalTeams: ranked.length,
    isSecondFromBottom: true,
    label: "Áp chót — vị trí play-off trụ hạng",
  };
}
