import { useEffect, useState } from "react";
import { getJSON } from "../lib/data.js";
import { rm, titleCase } from "../lib/format.js";

const PAGE = 8;

export default function Schemes({ t, area, year, group, budget }) {
  const [all, setAll] = useState([]);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let live = true;
    setAll([]); setOpen(null);
    getJSON(`/insights/schemes/${area.slug}.json`).then((d) => live && setAll(d)).catch(() => {});
    return () => { live = false; };
  }, [area.slug]);
  useEffect(() => { setLimit(PAGE); }, [area.slug, group, query]);

  const q = query.trim().toLowerCase();
  const rows = all
    .filter((s) => (group === "all" || s.g === group) && s.p[year] &&
      (budget == null || s.p[year] <= budget) && (!q || s.n.toLowerCase().includes(q)))
    // Closest to the budget first; with no budget, by name.
    .sort((a, b) => (budget == null ? a.n.localeCompare(b.n) : b.p[year] - a.p[year]));

  return (
    <div className="card glass">
      <h2>{budget == null ? t.listAll : t.listTitle} <span className="meta">{rows.length.toLocaleString()}</span></h2>
      <input type="search" placeholder={t.search} aria-label={t.search} value={query} onChange={(e) => setQuery(e.target.value)} />
      {!rows.length && all.length > 0 && <p className="meta">{t.nothing}</p>}
      <ul>
        {rows.slice(0, limit).map((s) => {
          const id = s.n + s.t + s.l;
          return (
            <li key={id}>
              <button className="item" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
                <span><b>{s.n}</b><span className="meta">{titleCase(s.t)}{s.l ? ` · ${s.l}` : ""}</span></span>
                <span className="num"><b>{rm(s.p[year])}</b>
                  <span className="meta">{s.r[year] ? `${t.rentAbout} ${rm(s.r[year])}` : t.noRent}</span></span>
              </button>
              {open === id && (
                <dl className="facts">
                  {Object.keys(s.p).sort().map((y) => <div key={y}><dt>{y}</dt><dd>{rm(s.p[y])}</dd></div>)}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > limit && <button className="ghost" onClick={() => setLimit(limit + 3 * PAGE)}>{t.more}</button>}
    </div>
  );
}
