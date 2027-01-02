/**
 * Widok sezonu i punktacja po stronie serwera. Punkty z `pointsFor` (src/season/Season.ts).
 */

import { pointsFor } from '../src/season/Season';
import { DRIVERS } from '../src/data/drivers';
import { TEAMS } from '../src/data/teams';
import { latestSeason, listRounds, type Db, type RoundRow } from './db';
import type { SeasonView, TeamStandingView } from './protocol';

export function standingsFrom(rounds: RoundRow[]): SeasonView['standings'] {
  const points = new Map<string, number>();
  const wins = new Map<string, number>();
  for (const r of rounds) {
    r.order.forEach((driverId, i) => {
      const pos = i + 1;
      points.set(driverId, (points.get(driverId) ?? 0) + pointsFor(pos));
      if (pos === 1) wins.set(driverId, (wins.get(driverId) ?? 0) + 1);
    });
  }
  return DRIVERS.map((d) => ({ driverId: d.id, points: points.get(d.id) ?? 0, wins: wins.get(d.id) ?? 0 })).sort(
    (a, b) => b.points - a.points || b.wins - a.wins,
  );
}

/** Punkty zespołu = suma punktów jego kierowców. */
export function teamStandingsFrom(driverStandings: SeasonView['standings']): TeamStandingView[] {
  const teamOf = new Map(DRIVERS.map((d) => [d.id, d.teamId]));
  const points = new Map<string, number>();
  const wins = new Map<string, number>();
  for (const s of driverStandings) {
    const teamId = teamOf.get(s.driverId);
    if (!teamId) continue;
    points.set(teamId, (points.get(teamId) ?? 0) + s.points);
    wins.set(teamId, (wins.get(teamId) ?? 0) + s.wins);
  }
  return TEAMS.map((t) => ({ teamId: t.id, points: points.get(t.id) ?? 0, wins: wins.get(t.id) ?? 0 })).sort(
    (a, b) => b.points - a.points || b.wins - a.wins,
  );
}

export function buildSeasonView(db: Db, raceRunning: boolean): SeasonView {
  const season = latestSeason(db);
  if (!season) {
    const standings = standingsFrom([]);
    return { season: null, rounds: [], standings, teamStandings: teamStandingsFrom(standings), canStartRound: false };
  }

  const rounds = listRounds(db, season.id);
  const done = rounds.length;
  const total = season.calendar.length;
  const byRound = new Map(rounds.map((r) => [r.round, r]));

  const roundViews = season.calendar.map((trackId, i) => {
    const round = i + 1;
    const played = byRound.get(round);
    const status: 'done' | 'next' | 'pending' = played ? 'done' : round === done + 1 && season.status === 'active' ? 'next' : 'pending';
    return { round, trackId, status, order: played?.order ?? [], dnf: played?.dnf ?? [] };
  });

  return {
    season: { id: season.id, name: season.name, status: season.status, total, done },
    rounds: roundViews,
    standings: standingsFrom(rounds),
    teamStandings: teamStandingsFrom(standingsFrom(rounds)),
    canStartRound: season.status === 'active' && done < total && !raceRunning,
  };
}
