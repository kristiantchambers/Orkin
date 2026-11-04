import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import type { MonthlyRecord, Population, RegionId } from '../../data/types';
import { provider, IS_DEMO } from '../../state/store';
import { REGIONS, REGION_BY_ID } from '../../data/geography';
import { POPULATION_LABEL } from '../../lib/labels';
import { Icon } from '../../components/Icon';

/** Validated categorical palette for charts (paper surface #fbf8f2): teal / violet / amber. */
const CHART_COLORS: Record<Population, string> = { 'southern-resident': '#1f9d8d', biggs: '#9070e4', unknown: '#a87a2a' };
/** Single-hue sequential ramp, low → high, for the heatmap. */
const HEAT = ['#74bfb1', '#4fa597', '#348a7d', '#236f64', '#185249'];
const POPS: Population[] = ['southern-resident', 'biggs', 'unknown'];
type PopFilter = Population | 'all';

const monthShort = (m: string, first?: string) => {
  const [y, mm] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mm - 1, 15));
  const mon = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return mm === 1 || m === first ? `${mon} ’${String(y).slice(2)}` : mon;
};
const monthLong = (m: string) => {
  const [y, mm] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mm - 1, 15)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

function ChartTooltip({ active, payload, label, unit }: TooltipContentProps<number, string> & { unit: string }) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((s, p) => s + (Number(p.value) || 0), 0);
  return (
    <div className="ctip">
      <div className="ctip__label">{label}</div>
      {payload.length > 1 && (
        <div className="ctip__row ctip__row--total"><strong>{total}</strong><span>{unit}</span></div>
      )}
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="ctip__row">
          <span className="ctip__key" style={{ background: p.color }} />
          <strong>{p.value}</strong>
          <span>{POPULATION_LABEL[p.dataKey as Population]}</span>
        </div>
      ))}
    </div>
  );
}

export default function PatternsView() {
  const [data, setData] = useState<MonthlyRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pop, setPop] = useState<PopFilter>('all');
  const [month, setMonth] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionId | null>(null);
  const [heatFocus, setHeatFocus] = useState<{ r: RegionId; m: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setError(null);
    provider.listMonthlyHistory(ctrl.signal).then(setData).catch((e) => {
      if (e?.name !== 'AbortError') setError(String(e?.message ?? e));
    });
    return () => ctrl.abort();
  }, [attempt]);

  const pops = pop === 'all' ? POPS : [pop];
  // illustrative in demo mode, and in live mode when no Orkin server holds the archive token
  const simulated = IS_DEMO || !!data?.some((r) => r.isSimulated);
  // months and regions come from the data (a live archive starts when Acartia's does)
  const HISTORY_MONTHS = useMemo(() => [...new Set((data ?? []).map((r) => r.month))].sort(), [data]);
  const REGIONS_SHOWN = useMemo(() => REGIONS.filter((reg) => (data ?? []).some((r) => r.regionId === reg.id && r.reportedSightings > 0)), [data]);
  const first = HISTORY_MONTHS[0];
  const current = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).format(Date.now()).slice(0, 7);

  const monthly = useMemo(() => {
    if (!data) return [];
    return HISTORY_MONTHS.map((m) => {
      const row: Record<string, string | number> = { month: m, label: monthShort(m, first) };
      for (const p of pops) row[p] = data.filter((r) => r.month === m && r.population === p && (!region || r.regionId === region)).reduce((s, r) => s + r.reportedSightings, 0);
      return row;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, pop, region]);

  const byRegion = useMemo(() => {
    if (!data) return [];
    return REGIONS_SHOWN.map((reg) => {
      const row: Record<string, string | number> = { region: reg.id, label: reg.short };
      for (const p of pops) row[p] = data.filter((r) => r.regionId === reg.id && r.population === p && (!month || r.month === month)).reduce((s, r) => s + r.reportedSightings, 0);
      return row;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, pop, month]);

  const heat = useMemo(() => {
    if (!data) return { cells: new Map<string, number>(), max: 1 };
    const cells = new Map<string, number>();
    for (const r of data) if (pops.includes(r.population)) cells.set(`${r.regionId}|${r.month}`, (cells.get(`${r.regionId}|${r.month}`) ?? 0) + r.reportedSightings);
    return { cells, max: Math.max(1, ...cells.values()) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, pop]);

  const total = (row: Record<string, string | number>) => pops.reduce((s, p) => s + Number(row[p] ?? 0), 0);
  const peakMonth = monthly.length ? monthly.reduce((a, b) => (total(b) > total(a) ? b : a)) : null;
  // the month in progress is incomplete, so it never counts as the quietest
  const complete = monthly.filter((m) => m.month !== current || simulated);
  const lowMonth = complete.length ? complete.reduce((a, b) => (total(b) < total(a) ? b : a)) : null;
  const topRegion = byRegion.length ? byRegion.reduce((a, b) => (total(b) > total(a) ? b : a)) : null;
  const popWord = pop === 'all' ? 'all populations' : POPULATION_LABEL[pop];
  const heatLevel = (v: number) => (v === 0 ? -1 : Math.min(HEAT.length - 1, Math.floor((v / heat.max) * HEAT.length)));

  const focusCell = heatFocus ?? (region && month ? { r: region, m: month } : null);

  return (
    <main id="main" className="page patterns">
      <header className="page__hero">
        <p className="eyebrow">{simulated ? 'Illustrative data · November 2025 – October 2026' : `Acartia reports · ${first ? monthLong(first) : '…'} – ${HISTORY_MONTHS.length ? monthLong(HISTORY_MONTHS[HISTORY_MONTHS.length - 1]) : '…'}`}</p>
        <h1 className="page__title serif">Patterns in the reports</h1>
        <p className="page__lede">
          {simulated
            ? <>A year of simulated sighting reports across the Salish Sea.{!IS_DEMO && ' Real monthly counts come from Acartia’s archive, which needs the Orkin server; this build doesn’t have one, so the year shown is illustrative.'}</>
            : <>Every orca report in the Acartia archive, counted once per observation. Most reports don’t say which population they saw, so “Unknown” is large.{HISTORY_MONTHS.includes(current) && ' This month is still in progress.'}</>}{' '}
          Choose a month or region to look closer. These charts count <em>reports</em>, which rise and fall with who is watching as much as with where whales are.
        </p>
      </header>

      <div className="patterns__filters" role="toolbar" aria-label="Pattern filters">
        <div className="seg" role="radiogroup" aria-label="Population">
          {(['all', ...POPS] as PopFilter[]).map((p) => (
            <button key={p} role="radio" aria-checked={pop === p} className="seg__btn" onClick={() => setPop(p)}>
              {p !== 'all' && <span className="seg__key" style={{ background: CHART_COLORS[p] }} aria-hidden="true" />}
              {p === 'all' ? 'All populations' : POPULATION_LABEL[p]}
            </button>
          ))}
        </div>
        <label className="patterns__select">
          <span className="note">Region</span>
          <select className="select" value={region ?? ''} onChange={(e) => setRegion((e.target.value || null) as RegionId | null)}>
            <option value="">All regions</option>
            {REGIONS_SHOWN.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="patterns__select">
          <span className="note">Month</span>
          <select className="select" value={month ?? ''} onChange={(e) => setMonth(e.target.value || null)}>
            <option value="">All months</option>
            {HISTORY_MONTHS.map((m) => <option key={m} value={m}>{monthLong(m)}</option>)}
          </select>
        </label>
        {(region || month || pop !== 'all') && (
          <button className="btn btn--sm" onClick={() => { setRegion(null); setMonth(null); setPop('all'); }}>
            <Icon name="reset" size={14} /> Clear
          </button>
        )}
      </div>

      {error && (
        <div className="empty" role="alert">
          <h3 className="serif">History couldn’t be loaded</h3>
          <p>{error}</p>
          <button className="btn btn--primary" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
        </div>
      )}
      {!data && !error && <div className="patterns__loading" aria-busy="true"><div className="skeleton" /><div className="skeleton" /></div>}

      {data && (
        <div className="patterns__grid">
          <section className="pcard pcard--wide" aria-labelledby="pc-monthly">
            <div className="pcard__head">
              <div>
                <h2 id="pc-monthly" className="pcard__title serif">Reported sightings by month</h2>
                <p className="pcard__sub">{region ? REGION_BY_ID[region].name : 'All regions'} · {popWord}</p>
              </div>
              {region && <button className="chip" aria-pressed="true" onClick={() => setRegion(null)}>Region: {REGION_BY_ID[region].short} <Icon name="close" size={12} /></button>}
            </div>
            <p className="pcard__takeaway">
              Most reports in <strong>{peakMonth && monthLong(String(peakMonth.month))}</strong> ({peakMonth && total(peakMonth)}); fewest in {lowMonth && monthLong(String(lowMonth.month))} ({lowMonth && total(lowMonth)}). Select a bar to compare regions for that month.
            </p>
            <Legend pops={pops} />
            <div className="pcard__chart" style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke="rgba(60,50,30,0.1)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'rgba(60,50,30,0.3)' }} tick={{ fill: '#4a4840', fontSize: 12 }} interval={0} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: '#6b665c', fontSize: 11 }} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(60,50,30,0.05)' }} content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} unit="reported sightings" />} />
                  {pops.map((p, i) => (
                    <Bar
                      key={p}
                      dataKey={p}
                      stackId="a"
                      fill={CHART_COLORS[p]}
                      stroke="#fbf8f2"
                      strokeWidth={1}
                      radius={i === pops.length - 1 ? [4, 4, 0, 0] : 0}
                      onClick={(d: { payload?: { month?: string } }) => { const m = d?.payload?.month ?? null; setMonth(m === month ? null : m); }}
                      style={{ cursor: 'pointer' }}
                      isAnimationActive={false}
                    >
                      {monthly.map((row) => (
                        <Cell key={String(row.month)} fillOpacity={!month || month === row.month ? 1 : 0.32} />
                      ))}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <DataTable
              caption={`Reported sightings by month, ${region ? REGION_BY_ID[region].name : 'all regions'}, ${popWord}`}
              head="Month"
              rows={monthly.map((r) => ({ key: String(r.month), label: monthLong(String(r.month)), values: pops.map((p) => Number(r[p])) }))}
              pops={pops}
            />
          </section>

          <section className="pcard" aria-labelledby="pc-region">
            <div className="pcard__head">
              <div>
                <h2 id="pc-region" className="pcard__title serif">By region</h2>
                <p className="pcard__sub">{month ? monthLong(month) : `All ${HISTORY_MONTHS.length} months`} · {popWord}</p>
              </div>
              {month && <button className="chip" aria-pressed="true" onClick={() => setMonth(null)}>Month: {monthShort(month, first)} <Icon name="close" size={12} /></button>}
            </div>
            <p className="pcard__takeaway">
              {topRegion && total(topRegion) > 0 ? <>Most reports from <strong>{REGION_BY_ID[topRegion.region as RegionId].name}</strong> ({total(topRegion)}). Select a bar to filter the monthly chart.</> : 'No reports for this selection.'}
            </p>
            <div className="pcard__chart" style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byRegion} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 8 }} barCategoryGap="24%">
                  <CartesianGrid horizontal={false} stroke="rgba(60,50,30,0.1)" />
                  <XAxis type="number" tickLine={false} axisLine={false} tick={{ fill: '#6b665c', fontSize: 11 }} allowDecimals={false} />
                  <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={96} tick={{ fill: '#2b2f37', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: 'rgba(60,50,30,0.05)' }} content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} unit="reported sightings" />} />
                  {pops.map((p, i) => (
                    <Bar
                      key={p}
                      dataKey={p}
                      stackId="r"
                      fill={CHART_COLORS[p]}
                      stroke="#fbf8f2"
                      strokeWidth={1}
                      radius={i === pops.length - 1 ? [0, 4, 4, 0] : 0}
                      onClick={(d: { payload?: { region?: RegionId } }) => { const r = d?.payload?.region ?? null; setRegion(r === region ? null : r); }}
                      style={{ cursor: 'pointer' }}
                      isAnimationActive={false}
                    >
                      {byRegion.map((row) => (
                        <Cell key={String(row.region)} fillOpacity={!region || region === row.region ? 1 : 0.32} />
                      ))}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <DataTable
              caption={`Reported sightings by region, ${month ? monthLong(month) : 'all months'}, ${popWord}`}
              head="Region"
              rows={byRegion.map((r) => ({ key: String(r.region), label: REGION_BY_ID[r.region as RegionId].name, values: pops.map((p) => Number(r[p])) }))}
              pops={pops}
            />
          </section>

          <section className="pcard" aria-labelledby="pc-heat">
            <div className="pcard__head">
              <div>
                <h2 id="pc-heat" className="pcard__title serif">Seasonal rhythm</h2>
                <p className="pcard__sub">Region × month · {popWord}</p>
              </div>
            </div>
            <p className="pcard__takeaway" aria-live="polite">
              {focusCell
                ? <><strong>{heat.cells.get(`${focusCell.r}|${focusCell.m}`) ?? 0}</strong> reported sightings · {REGION_BY_ID[focusCell.r].name} · {monthLong(focusCell.m)}</>
                : 'Darker cells mean more reports. Select a cell to set both region and month.'}
            </p>
            <div className="heat" role="grid" aria-label={`Reported sightings by region and month, ${popWord}`}>
              <div className="heat__row heat__row--head" role="row">
                <span className="heat__rowhead" role="columnheader" />
                {HISTORY_MONTHS.map((m) => (
                  <span key={m} role="columnheader" className={`heat__colhead${month === m ? ' is-on' : ''}`} aria-label={monthLong(m)}>{monthShort(m, first).slice(0, 1)}</span>
                ))}
              </div>
              {REGIONS_SHOWN.map((reg) => (
                <div key={reg.id} className={`heat__row${region === reg.id ? ' is-on' : ''}`} role="row">
                  <span className="heat__rowhead" role="rowheader">{reg.short}</span>
                  {HISTORY_MONTHS.map((m) => {
                    const v = heat.cells.get(`${reg.id}|${m}`) ?? 0;
                    const lvl = heatLevel(v);
                    const on = (region === reg.id && month === m) || (heatFocus?.r === reg.id && heatFocus?.m === m);
                    return (
                      <button
                        key={m}
                        role="gridcell"
                        className={`heat__cell${on ? ' is-on' : ''}${(region && region !== reg.id) || (month && month !== m) ? ' is-dim' : ''}`}
                        style={{ background: lvl < 0 ? 'rgba(60,50,30,0.05)' : HEAT[lvl] }}
                        aria-label={`${reg.name}, ${monthLong(m)}: ${v} reported sightings`}
                        aria-selected={region === reg.id && month === m}
                        onPointerEnter={() => setHeatFocus({ r: reg.id, m })}
                        onPointerLeave={() => setHeatFocus(null)}
                        onFocus={() => setHeatFocus({ r: reg.id, m })}
                        onBlur={() => setHeatFocus(null)}
                        onClick={() => {
                          const same = region === reg.id && month === m;
                          setRegion(same ? null : reg.id);
                          setMonth(same ? null : m);
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="heat__scale" aria-hidden="true">
              <span>Fewer</span>
              <span className="heat__swatch" style={{ background: 'rgba(60,50,30,0.05)' }} />
              {HEAT.map((c) => <span key={c} className="heat__swatch" style={{ background: c }} />)}
              <span>More reports</span>
            </div>
          </section>

          <aside className="pcard pcard--note" aria-labelledby="pc-note">
            <h2 id="pc-note" className="pcard__title serif">Reading these patterns</h2>
            <ul className="pnote">
              <li><strong>Reports, not whales.</strong> A count here is the number of sighting reports, not the number of orcas or the size of any population.</li>
              <li><strong>Effort shapes the numbers.</strong> Summer whale-watching, ferry routes, daylight, weather and popular shorelines all change how often whales are seen and reported.</li>
              <li><strong>No migration claims.</strong> A rise in one region does not show that whales moved there. Orkin does not infer migration from counts.</li>
              {simulated
                ? <li><strong>Illustrative only.</strong> This year of data is simulated for the prototype and is separate from the reports in Explore.</li>
                : <li><strong>One archive.</strong> These are Acartia’s records only (mostly Orca Network reports via Whale Alert). Other networks’ sightings are not included, and the archive only goes back to {first ? monthLong(first) : 'its start'}.</li>}
            </ul>
          </aside>
        </div>
      )}
    </main>
  );
}

function Legend({ pops }: { pops: Population[] }) {
  if (pops.length < 2) return null;
  return (
    <div className="plegend" aria-hidden="true">
      {pops.map((p) => (
        <span key={p} className="plegend__item"><span className="plegend__key" style={{ background: CHART_COLORS[p] }} />{POPULATION_LABEL[p]}</span>
      ))}
    </div>
  );
}

function DataTable({ caption, head, rows, pops }: { caption: string; head: string; rows: { key: string; label: string; values: number[] }[]; pops: Population[] }) {
  return (
    <details className="ptable">
      <summary>View as table</summary>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{head}</th>
            {pops.map((p) => <th key={p} scope="col">{POPULATION_LABEL[p]}</th>)}
            {pops.length > 1 && <th scope="col">Total</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              {r.values.map((v, i) => <td key={i}>{v}</td>)}
              {pops.length > 1 && <td>{r.values.reduce((a, b) => a + b, 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
