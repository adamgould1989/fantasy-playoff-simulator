/**
 * When a team's place comes down to points, work out exactly which points comparisons matter:
 * against whom, on which tiebreak, and by how much.
 */
import type { RosterId } from '../model/types.ts';
import type { Outcome, ScenarioResult } from './scenarios.ts';
import { pointsFreeBuckets, winGroups } from './standings.ts';

/** h2h: points per game against the teams tied on record. pf: total season points. */
export type PointsStat = 'h2h' | 'pf';

export type PointsNeed = { rival: RosterId; stat: PointsStat } & (
  /** You score more than `cents` this week. */
  | { kind: 'score-above'; cents: number }
  /** The rival scores less than `cents` this week. */
  | { kind: 'rival-below'; cents: number }
  /** Your score minus the rival's is more than `cents` (0 = just outscore them). */
  | { kind: 'outscore-by'; cents: number; sameGame: boolean }
  /** The rival's score minus yours is less than `cents`. */
  | { kind: 'not-outscored-by'; cents: number; sameGame: boolean }
  /** Points per game with different game counts: no single margin to quote. */
  | { kind: 'ratio'; mine: [number, number]; theirs: [number, number] }
);

export type PointsVerdict =
  | { kind: 'in' }
  | { kind: 'out' }
  /** Finish above at least `need` of these rivals. */
  | { kind: 'needs'; need: number; needs: PointsNeed[] };

/** A team's tiebreak value as (A + v·x) / D, where x is its unknown score this week. */
interface Linear {
  a: number;
  d: number;
  v: 0 | 1;
}

type PairResult = { fixed: 1 | -1 } | { need: PointsNeed };

function compareLinear(
  rival: RosterId,
  stat: PointsStat,
  x: Linear,
  y: Linear,
  sameGame: 'won' | 'lost' | null,
): PairResult | 'equal' {
  if (!x.v && !y.v) {
    const c = x.a * y.d - y.a * x.d;
    return c === 0 ? 'equal' : { fixed: c > 0 ? 1 : -1 };
  }
  if (x.v && !y.v) {
    const t = (y.a * x.d) / y.d - x.a;
    return t < 0 ? { fixed: 1 } : { need: { rival, stat, kind: 'score-above', cents: t } };
  }
  if (!x.v && y.v) {
    const t = (x.a * y.d) / x.d - y.a;
    return t <= 0 ? { fixed: -1 } : { need: { rival, stat, kind: 'rival-below', cents: t } };
  }
  if (x.d !== y.d) {
    return { need: { rival, stat, kind: 'ratio', mine: [x.a, x.d - 1], theirs: [y.a, y.d - 1] } };
  }
  // Same number of games: it's a straight margin. You need (your score − theirs) > gap.
  const gap = y.a - x.a;
  if (sameGame === 'won') {
    return gap < 0 ? { fixed: 1 } : { need: { rival, stat, kind: 'outscore-by', cents: gap, sameGame: true } };
  }
  if (sameGame === 'lost') {
    return gap >= 0 ? { fixed: -1 } : { need: { rival, stat, kind: 'not-outscored-by', cents: -gap, sameGame: true } };
  }
  return gap >= 0
    ? { need: { rival, stat, kind: 'outscore-by', cents: gap, sameGame: false } }
    : { need: { rival, stat, kind: 'not-outscored-by', cents: -gap, sameGame: false } };
}

/** What `me` needs on points in one outcome where its place depends on points. */
export function pointsVerdict(res: ScenarioResult, o: Outcome, me: RosterId): PointsVerdict {
  const agg = res.base.clone();
  // Results with unknown points: who plays whom this week, and who won.
  const opp = new Map<number, { other: number; won: boolean }>();
  const decided = [
    ...res.forced,
    ...res.open.map((m, k) => ({ m, winner: ((o.bits >> k) & 1 ? 'b' : 'a') as 'a' | 'b' })),
  ];
  for (const { m, winner } of decided) {
    agg.add({ week: 0, a: m.a, b: m.b, pa: 0, pb: 0, winner });
    const ia = agg.index.get(m.a)!;
    const ib = agg.index.get(m.b)!;
    opp.set(ia, { other: ib, won: winner === 'a' });
    opp.set(ib, { other: ia, won: winner === 'b' });
  }

  const i = agg.index.get(me)!;
  const n = agg.n;
  const group = winGroups(agg).find((gr) => gr.includes(i))!;
  let start = 0;
  let bucket: number[] = [];
  for (const b of pointsFreeBuckets(agg)) {
    if (b.includes(i)) {
      bucket = b;
      break;
    }
    start += b.length;
  }

  const h2h = (t: number): Linear => {
    let games = 0;
    let p = 0;
    for (const k of group) {
      if (k === t) continue;
      games += agg.hg[t * n + k];
      p += agg.hp[t * n + k];
    }
    const g = opp.get(t);
    // No games against the tied teams: the season average stands in, so this week counts.
    if (!games) return { a: agg.pf[t], d: agg.g[t], v: g ? 1 : 0 };
    return { a: p, d: games, v: g && group.includes(g.other) ? 1 : 0 };
  };
  const pf = (t: number): Linear => ({ a: agg.pf[t], d: 1, v: opp.has(t) ? 1 : 0 });

  let beaten = 0;
  const needs: PointsNeed[] = [];
  for (const j of bucket) {
    if (j === i) continue;
    const mine = opp.get(i);
    const sameGame = mine && mine.other === j ? (mine.won ? 'won' : 'lost') : null;
    let r = compareLinear(agg.ids[j], 'h2h', h2h(i), h2h(j), sameGame);
    if (r === 'equal') r = compareLinear(agg.ids[j], 'pf', pf(i), pf(j), sameGame);
    if (r === 'equal') r = { fixed: me < agg.ids[j] ? 1 : -1 };
    if ('fixed' in r) {
      if (r.fixed > 0) beaten++;
    } else needs.push(r.need);
  }

  // Your place in the bucket is the number of bucket rivals above you.
  const spots = res.playoffTeams - start;
  const need = bucket.length - spots - beaten;
  if (need <= 0) return { kind: 'in' };
  if (need > needs.length) return { kind: 'out' };
  return { kind: 'needs', need, needs };
}
