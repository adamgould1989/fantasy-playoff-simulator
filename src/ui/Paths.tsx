import type { RosterId, Team } from '../model/types.ts';
import { conditionalOdds, type ScenarioResult } from '../logic/scenarios.ts';
import { literalText, pointsNeedText, teamPaths, type PathTerm } from '../logic/explain.ts';
import { oddsText } from './marks.tsx';

interface Props {
  teams: Map<RosterId, Team>;
  order: RosterId[];
  scen: ScenarioResult;
  /** Same question for a first-round bye; null when the league has no byes. */
  byeScen: ScenarioResult | null;
  me: RosterId | null;
  week: number;
  onPickTeam: (id: RosterId | null) => void;
}

const pct = (p: number) => (p >= 0.995 && p < 1 ? '>99%' : p <= 0.005 && p > 0 ? '<1%' : `${Math.round(p * 100)}%`);

function PointsNeeds({ points, name }: { points: NonNullable<PathTerm['points']>; name: (id: RosterId) => string }) {
  const { need, needs } = points;
  if (needs.length === 1) return <p class="points-need">{pointsNeedText(needs[0], name)}</p>;
  return (
    <div class="points-need">
      <p>{need === needs.length ? 'You need all of these:' : need === 1 ? 'You need at least one of these:' : `You need at least ${need} of these:`}</p>
      <ul>
        {needs.map((x, k) => (
          <li key={k}>{pointsNeedText(x, name)}</li>
        ))}
      </ul>
    </div>
  );
}

function Terms({ terms, me, name }: { terms: PathTerm[]; me: RosterId; name: (id: RosterId) => string }) {
  return (
    <ol class="terms">
      {terms.map((t, k) => (
        <li key={k}>
          {k > 0 && <span class="or">or</span>}
          <span class="term">
            {t.literals.length === 0
              ? 'whatever happens'
              : t.literals.map((l, j) => (
                  <span key={j} class="lit">
                    {j > 0 && <span class="and">and </span>}
                    {literalText(l, me, name)}
                  </span>
                ))}
          </span>
          {t.points && <PointsNeeds points={t.points} name={name} />}
        </li>
      ))}
    </ol>
  );
}

export function Paths({ teams, order, scen, byeScen, me, week, onPickTeam }: Props) {
  const name = (id: RosterId) => teams.get(id)?.name ?? `Team ${id}`;
  const select = (
    <label class="team-select">
      <span>Team</span>
      <select
        value={me ?? ''}
        onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value;
          onPickTeam(v ? Number(v) : null);
        }}
      >
        <option value="">Choose a team</option>
        {order.map((id) => (
          <option key={id} value={id}>
            {name(id)}
          </option>
        ))}
      </select>
    </label>
  );

  if (me === null) {
    return (
      <section class="panel">
        {select}
        <p class="empty">Choose a team to see exactly what it needs in week {week}, and who to root for.</p>
      </section>
    );
  }

  const po = summarise(scen, me);
  const bye = byeScen ? summarise(byeScen, me) : null;
  // Root for a bye once the playoffs are settled.
  const root = po.badge === 'clinched' && bye && bye.badge === 'alive' ? bye : po;
  const rootingNote = root === bye ? 'How much each result raises your chance of a bye.' : 'How much each result raises your playoff odds.';

  return (
    <section class="panel paths">
      {select}
      <div class="verdict">
        <p class="hand verdict-line">
          {po.badge === 'clinched'
            ? `${name(me)} is in.`
            : po.badge === 'eliminated'
              ? `${name(me)} is out.`
              : `${name(me)} makes it in ${oddsText(po.odds, po.badge)} of simulations.`}
        </p>
        {bye && po.badge !== 'eliminated' && (
          <p class="hand verdict-bye">
            {bye.badge === 'clinched'
              ? 'First-round bye locked up.'
              : bye.badge === 'eliminated'
                ? 'No first-round bye possible.'
                : `Gets a first-round bye in ${oddsText(bye.odds, bye.badge)}.`}
          </p>
        )}
        <p class="note">Based on results up to week {week - 1}. Picks and scores from week {week} aren't included.</p>
      </div>

      {po.own && po.badge === 'alive' && <OwnGame own={po.own} me={me} label="" />}
      {bye?.own && bye.badge === 'alive' && <OwnGame own={bye.own} me={me} label="bye " />}

      {po.paths.kind === 'open' && (
        <>
          <h3>In for sure if</h3>
          {po.paths.inTerms.length ? <Terms terms={po.paths.inTerms} me={me} name={name} /> : <p class="note">No combination guarantees a place.</p>}
          {po.paths.ptsTerms.length > 0 && (
            <>
              <h3>Down to points if</h3>
              <Terms terms={po.paths.ptsTerms} me={me} name={name} />
            </>
          )}
          <p class="note">Any other combination and {name(me)} misses out.</p>
        </>
      )}

      {bye && bye.paths.kind === 'open' && po.badge !== 'eliminated' && (
        <>
          <h3>Bye for sure if</h3>
          {bye.paths.inTerms.length ? <Terms terms={bye.paths.inTerms} me={me} name={name} /> : <p class="note">No combination guarantees a bye.</p>}
          {bye.paths.ptsTerms.length > 0 && (
            <>
              <h3>Bye down to points if</h3>
              <Terms terms={bye.paths.ptsTerms} me={me} name={name} />
            </>
          )}
          <p class="note">Any other combination and {name(me)} doesn't get a bye.</p>
        </>
      )}

      {root.matters.length > 0 && (
        <>
          <h3>Who to root for</h3>
          <ul class="rooting">
            {root.matters.map(({ c, fav, other, delta }) => (
              <li key={c.m.id}>
                <span>
                  <strong>{name(fav)}</strong> over {name(other)}
                </span>
                <span class="num swing">+{Math.round(delta * 100)}%</span>
              </li>
            ))}
          </ul>
          <p class="note">{rootingNote}</p>
        </>
      )}
      {root.noMatter.length > 0 && root.badge === 'alive' && (
        <p class="note">Doesn't affect you: {root.noMatter.map((o) => `${name(o.c.m.a)} v ${name(o.c.m.b)}`).join('; ')}.</p>
      )}
    </section>
  );
}

type Cond = ReturnType<typeof conditionalOdds>[number];

/** Odds, badge, paths and rooting for one team against one cut line. */
function summarise(scen: ScenarioResult, me: RosterId) {
  const cond = conditionalOdds(scen, scen.ids.indexOf(me));
  const own = cond.find((c) => c.m.a === me || c.m.b === me);
  const others = cond
    .filter((c) => c !== own)
    .map((c) => {
      const delta = c.ifA - c.ifB;
      const fav = delta >= 0 ? c.m.a : c.m.b;
      const other = delta >= 0 ? c.m.b : c.m.a;
      return { c, delta: Math.abs(delta), fav, other };
    })
    .sort((x, y) => y.delta - x.delta);
  return {
    odds: scen.odds.get(me) ?? 0,
    badge: scen.badge.get(me),
    paths: teamPaths(scen, me),
    own,
    matters: others.filter((o) => o.delta >= 0.005),
    noMatter: others.filter((o) => o.delta < 0.005),
  };
}

function OwnGame({ own, me, label }: { own: Cond; me: RosterId; label: string }) {
  const win = own.m.a === me ? own.ifA : own.ifB;
  const lose = own.m.a === me ? own.ifB : own.ifA;
  return (
    <div class="own-game">
      <div>
        <span class="big num">{pct(win)}</span>
        <span>{label}if you win</span>
      </div>
      <div>
        <span class="big num">{pct(lose)}</span>
        <span>{label}if you lose</span>
      </div>
    </div>
  );
}
