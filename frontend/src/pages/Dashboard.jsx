import { useEffect, useState } from "react";
import Tabs from "../components/Tabs.jsx";
import { Bars, Dumbbells, Houses, Lines } from "../components/Charts.jsx";
import { getJSON } from "../lib/data.js";
import { instalment } from "../lib/finance.js";
import { rm, rmShort, titleCase } from "../lib/format.js";

const RATES = [3, 4, 5];
const pct = (a, b) => (a && b ? Math.round((b / a - 1) * 100) : null);
const signed = (v) => (v == null ? "–" : `${v >= 0 ? "+" : "−"}${Math.abs(v)}%`);
const explore = (area) => `#/explore?a=${encodeURIComponent(area)}`;

function Ranking({ title, rows, value, format, mark }) {
  return (
    <div>
      <h2>{title}</h2>
      <Bars mark={mark} items={rows.map((a) => ({
        key: a.id, label: a.name, sub: titleCase(a.state), href: explore(a.id), value: value(a), display: format(a),
      }))} />
    </div>
  );
}

function StateBars({ t, data }) {
  const [metric, setMetric] = useState("price");
  const last = data.year;
  const METRICS = {
    price: { label: t.typicalPrice, get: (s) => s.history.price[last], show: rm },
    rent: { label: t.rent, get: (s) => s.history.rent[last], show: rm },
    same: { label: t.sameHomes, get: (s) => pct(s.index.price[2019], s.index.price[last]), show: signed },
    multiple: { label: t.tabAfford, get: (s) => s.multiple2019, show: (v) => (v == null ? "–" : t.yearsShort(v.toFixed(1))) },
  };
  const m = METRICS[metric];
  const items = Object.entries(data.states)
    .map(([name, s]) => {
      const link = data.areas.find((a) => a.state === name)?.id;
      return { key: name, label: titleCase(name), value: m.get(s), display: m.show(m.get(s)), href: link && explore(link) };
    })
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  return (
    <>
      <div className="chips">
        {Object.entries(METRICS).map(([k, v]) => <button key={k} aria-pressed={metric === k} onClick={() => setMetric(k)}>{v.label}</button>)}
      </div>
      <p className="meta">{t.stateHints[metric](last)}</p>
      <Bars items={items} mark={metric === "multiple" ? { value: 3 } : undefined} />
      <details>
        <summary>{t.allNumbers}</summary>
        <States t={t} data={data} />
      </details>
    </>
  );
}

function States({ t, data }) {
  const [sort, setSort] = useState({ key: "price", dir: -1 });
  const last = data.year;
  const rows = Object.entries(data.states).map(([name, s]) => ({
    name,
    price: s.history.price[last],
    rent: s.history.rent[last],
    same: pct(s.index.price[2019], s.index.price[last]),
    multiple: s.multiple2019,
    link: data.areas.find((a) => a.state === name)?.id,
  }));
  // Missing figures always sort last.
  rows.sort((a, b) =>
    sort.key === "name" ? sort.dir * a.name.localeCompare(b.name)
      : a[sort.key] == null ? 1 : b[sort.key] == null ? -1 : sort.dir * (a[sort.key] - b[sort.key]));
  const top = Math.max(...rows.map((r) => r.price || 0));
  const head = (key, label) => (
    <th aria-sort={sort.key === key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
      <button onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : key === "name" ? 1 : -1 }))}>
        {label}{sort.key === key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
  return (
    <>
      <div className="scroll">
        <table>
          <thead>
            <tr>{head("name", t.state)}{head("price", `${t.typicalPrice} ${last}`)}{head("rent", `${t.rent} ${last}`)}{head("same", `${t.sameHomes} 2019–${last}`)}{head("multiple", t.multiple)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>{r.link ? <a href={explore(r.link)}>{titleCase(r.name)}</a> : titleCase(r.name)}</td>
                <td className="fill" style={{ "--level": `${((r.price || 0) / top) * 100}%` }}>{rm(r.price)}</td>
                <td>{rm(r.rent)}</td>
                <td>{signed(r.same)}</td>
                <td>{r.multiple?.toFixed(1) ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta">{t.statesNote}</p>
    </>
  );
}

export default function Dashboard({ t }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [rate, setRate] = useState(4);
  useEffect(() => { getJSON("/insights/summary.json").then(setData).catch(() => setError(true)); }, []);
  if (error) return <main className="center">{t.failed}</main>;
  if (!data) return <main className="center">{t.loading}</main>;

  const { national, market, types, areas, year } = data;
  const median = pct(national.history.price[2019], national.history.price[year]);
  const same = pct(national.index.price[2019], national.index.price[year]);
  const pairs = areas.flatMap((a) => a.pairs);
  const loan = { rate, years: 35, deposit: 10 };
  const buy = pairs.filter(([p, r]) => instalment(p, loan) <= r).length / pairs.length;
  const ranked = (key) => areas.filter((a) => a[key] != null).sort((a, b) => b[key] - a[key]);
  const multiples = ranked("multiple2019"), yields = ranked("yield");
  const years = Object.keys(national.history.price).sort();
  const since = (idx) => Object.fromEntries(years.map((y) => [y, idx[y] == null ? null : Math.round((idx[y] - 100) * 10) / 10]));

  const yearsView = (
    <>
      <h2>{t.moveTitle(years[0])}</h2>
      <Lines years={years} label={t.moveTitle(years[0])} format={(v) => (v == null ? "–" : `${v > 0 ? "+" : ""}${v}%`)}
        series={[{ name: t.priceWord, points: since(national.index.price) }, { name: t.rentWord, points: since(national.index.rent) }]} />
      <p className="meta">{t.moves(market.up, market.down, market.flat)}</p>
      <details>
        <summary>{t.allNumbers}</summary>
        <div className="scroll">
          <table>
            <thead><tr><th>{t.year}</th><th>{t.typicalPrice}</th><th>{t.rent}</th><th>{t.idxPrice}</th><th>{t.idxRent}</th></tr></thead>
            <tbody>
              {[...years].reverse().map((y) => (
                <tr key={y}><td>{y}</td><td>{rm(national.history.price[y])}</td><td>{rm(national.history.rent[y])}</td>
                  <td>{national.index.price[y]?.toFixed(1) ?? "–"}</td><td>{national.index.rent[y]?.toFixed(1) ?? "–"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="meta">{t.historyNote}</p>
      </details>
    </>
  );
  const typesView = (
    <>
      <h2>{t.typeTitle}</h2>
      <Dumbbells from="2019" to={year} format={rm}
        items={Object.entries(types).map(([g, v]) => ({ key: g, label: t[g], a: v.history.price[2019], b: v.history.price[year] }))} />
      <details>
        <summary>{t.allNumbers}</summary>
        <div className="scroll">
          <table>
            <thead><tr><th>{t.type}</th><th>{t.change}</th><th>{t.rent} {year}</th></tr></thead>
            <tbody>
              {Object.entries(types).map(([g, v]) => (
                <tr key={g}><td>{t[g]}</td><td>{signed(pct(v.index.price[2019], v.index.price[year]))}</td><td>{rm(v.history.rent[year])}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
  const bandsView = (
    <>
      <h2>{t.bandsTitle(year)}</h2>
      {market.bands.map((b) => (
        <div className="band" key={b.max}>
          <p><b>{t.upto(rmShort(b.max))}</b> · {t.outOfTen(Math.round(b.share / 10))} ({b.share}%)</p>
          <Houses share={b.share / 100} label={`${t.upto(rmShort(b.max))}: ${b.share}%`} />
        </div>
      ))}
      <p className="meta">{t.bandsNote(market.schemes)}</p>
    </>
  );
  const buyView = (
    <>
      <h2>{t.buyTitle}</h2>
      <span className={`big ${buy < 0.2 ? "alert-text" : ""}`}>{Math.round(buy * 100)}<small>%</small></span>
      <p>{t.buyNat(rate)}</p>
      <Houses share={buy} label={t.buyNat(rate)} />
      <div className="chips">
        {RATES.map((r) => <button key={r} aria-pressed={rate === r} onClick={() => setRate(r)}>{r}%</button>)}
      </div>
      <p className="meta">{t.buyNatNote(pairs.length, `${year - data.recent + 1}–${year}`)}</p>
    </>
  );

  return (
    <main className="dash">
      <section className="card glass headline">
        <div>
          <div className="big">{signed(same)}</div>
          <h1>{t.heroLead(2019, year)}</h1>
          <p className="meta">{t.heroContrast(signed(median))}</p>
        </div>
        <div className="compare">
          <Bars items={[
            { key: "typical", label: t.typicalPrice, value: median, display: signed(median) },
            { key: "same", label: t.sameHomes, value: same, display: signed(same) },
          ]} />
        </div>
        <a className="go" data-tour="go" href="#/explore">{t.cta} →</a>
      </section>

      <Tabs className="main-tabs" tour="states" tabs={[
        { id: "states", label: t.statesTitle, body: <StateBars t={t} data={data} /> },
        { id: "years", label: t.natYears, body: yearsView },
        { id: "types", label: t.typesTitle, body: typesView },
      ]} />

      <Tabs className="side-tabs" tabs={[
        { id: "bands", label: t.tabBands, body: bandsView },
        { id: "buy", label: t.buyrent, body: buyView },
        { id: "afford", label: t.tabAfford, body: (
          <>
            <p className="meta">{t.multipleHint}</p>
            <Ranking title={t.hardest} rows={multiples.slice(0, 5)} mark={{ value: 3 }} value={(a) => a.multiple2019} format={(a) => t.yearsShort(a.multiple2019.toFixed(1))} />
            <Ranking title={t.easiest} rows={multiples.slice(-5).reverse()} mark={{ value: 3 }} value={(a) => a.multiple2019} format={(a) => t.yearsShort(a.multiple2019.toFixed(1))} />
          </>
        ) },
        { id: "yield", label: t.tabYield, body: (
          <>
            <p className="meta">{t.yieldHint}</p>
            <Ranking title={t.bestYield} rows={yields.slice(0, 5)} value={(a) => a.yield} format={(a) => `${a.yield}%`} />
            <Ranking title={t.lowYield} rows={yields.slice(-5).reverse()} value={(a) => a.yield} format={(a) => `${a.yield}%`} />
          </>
        ) },
      ]} />

      <p className="meta note">{t.source} ({year}). {t.disclaimer} Boundaries and income: DOSM data-open (CC BY 4.0).</p>
    </main>
  );
}
