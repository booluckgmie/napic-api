import { useEffect, useState } from "react";
import Tank from "../components/Tank.jsx";
import { getJSON } from "../lib/data.js";
import { instalment } from "../lib/finance.js";
import { rm, rmShort, titleCase } from "../lib/format.js";

const RATES = [3, 4, 5];
const pct = (a, b) => (a && b ? Math.round((b / a - 1) * 100) : null);
const signed = (v) => (v == null ? "–" : `${v >= 0 ? "+" : "−"}${Math.abs(v)}%`);
const explore = (area) => `#/explore?a=${encodeURIComponent(area)}`;

function Gauge({ level, value, label }) {
  return (
    <div className="gauge">
      <Tank level={level} label={`${label}: ${value}`} />
      <strong>{value}</strong>
      <span className="meta">{label}</span>
    </div>
  );
}

function Ranking({ title, rows, format }) {
  return (
    <div>
      <h2>{title}</h2>
      <ul className="rank">
        {rows.map((a) => (
          <li key={a.id}>
            <a href={explore(a.id)}>
              <span>{a.name} <span className="meta">{titleCase(a.state)}</span></span>
              <b>{format(a)}</b>
            </a>
          </li>
        ))}
      </ul>
    </div>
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
    <section className="card glass wide" data-tour="states">
      <h2>{t.statesTitle}</h2>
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
    </section>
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
  const scale = Math.max(median, same) * 1.25; // headroom above the taller tank
  const pairs = areas.flatMap((a) => a.pairs);
  const loan = { rate, years: 35, deposit: 10 };
  const buy = pairs.filter(([p, r]) => instalment(p, loan) <= r).length / pairs.length;
  const ranked = (key) => areas.filter((a) => a[key] != null).sort((a, b) => b[key] - a[key]);
  const multiples = ranked("multiple2019"), yields = ranked("yield");
  const years = Object.keys(national.history.price).sort().reverse();

  return (
    <>
      <main className="dash">
        <section className="card glass wide headline">
          <div>
            <div className="big">{signed(same)}</div>
            <h1>{t.heroLead(2019, year)}</h1>
            <p className="meta">{t.heroContrast(signed(median))}</p>
            <a className="go" data-tour="go" href="#/explore">{t.cta} →</a>
          </div>
          <div className="pair">
            <Gauge level={median / scale} value={signed(median)} label={t.typicalPrice} />
            <Gauge level={same / scale} value={signed(same)} label={t.sameHomes} />
          </div>
        </section>

        <section className="card glass">
          <h2>{t.natYears}</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>{t.year}</th><th>{t.typicalPrice}</th><th>{t.rent}</th><th>{t.idxPrice}</th><th>{t.idxRent}</th></tr></thead>
              <tbody>
                {years.map((y) => (
                  <tr key={y}><td>{y}</td><td>{rm(national.history.price[y])}</td><td>{rm(national.history.rent[y])}</td>
                    <td>{national.index.price[y]?.toFixed(1) ?? "–"}</td><td>{national.index.rent[y]?.toFixed(1) ?? "–"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="meta">{t.historyNote}</p>
          <p className="meta">{t.moves(market.up, market.down, market.flat)}</p>
        </section>

        <div style={{ display: "grid", gap: "var(--s2)" }}>
          <section className="card glass">
            <h2>{t.bandsTitle(year)}</h2>
            <div className="band">
              {market.bands.map((b) => <Gauge key={b.max} level={b.share / 100} value={`${b.share}%`} label={t.upto(rmShort(b.max))} />)}
            </div>
            <p className="meta">{t.bandsNote(market.schemes)}</p>
          </section>

          <section className="card glass">
            <h2>{t.buyTitle}</h2>
            <div className="split">
              <div>
                <span className={`big ${buy < 0.2 ? "alert-text" : ""}`}>{Math.round(buy * 100)}<small>%</small></span>
                <p>{t.buyNat(rate)}</p>
                <div className="chips">
                  {RATES.map((r) => <button key={r} aria-pressed={rate === r} onClick={() => setRate(r)}>{r}%</button>)}
                </div>
              </div>
              <div className="gauge"><Tank level={buy} label={t.buyNat(rate)} /></div>
            </div>
            <p className="meta">{t.buyNatNote(pairs.length)}</p>
          </section>
        </div>

        <section className="card glass wide">
          <h2>{t.typesTitle}</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>{t.type}</th><th>{t.typicalPrice} 2019</th><th>{t.typicalPrice} {year}</th><th>{t.change}</th><th>{t.rent} {year}</th></tr></thead>
              <tbody>
                {Object.entries(types).map(([g, v]) => (
                  <tr key={g}><td>{t[g]}</td><td>{rm(v.history.price[2019])}</td><td>{rm(v.history.price[year])}</td>
                    <td>{signed(pct(v.index.price[2019], v.index.price[year]))}</td><td>{rm(v.history.rent[year])}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <States t={t} data={data} />

        <section className="card glass duo">
          <Ranking title={t.hardest} rows={multiples.slice(0, 5)} format={(a) => t.yearsShort(a.multiple2019.toFixed(1))} />
          <Ranking title={t.easiest} rows={multiples.slice(-5).reverse()} format={(a) => t.yearsShort(a.multiple2019.toFixed(1))} />
        </section>
        <section className="card glass duo">
          <Ranking title={t.bestYield} rows={yields.slice(0, 5)} format={(a) => `${a.yield}%`} />
          <Ranking title={t.lowYield} rows={yields.slice(-5).reverse()} format={(a) => `${a.yield}%`} />
        </section>
      </main>
      <footer>
        <p>{t.source} ({year}). {t.disclaimer}</p>
        <p>Boundaries and income: DOSM data-open (CC BY 4.0).</p>
      </footer>
    </>
  );
}
