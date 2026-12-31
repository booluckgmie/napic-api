import { useEffect, useState } from "react";
import { rm, titleCase } from "../lib/format.js";

const PAGE = 8;

export default function Schemes({ t, all, place, areaKey, year, group, budget }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(null);

  useEffect(() => { setOpen(null); }, [areaKey]);
  useEffect(() => { setLimit(PAGE); }, [areaKey, place, group, query]);

  const q = query.trim().toLowerCase();
  const rows = all
    .filter((s) => (group === "all" || s.g === group) && s.py && (!place || s.l === place) &&
      (budget == null || s.p[s.py] <= budget) && (!q || s.n.toLowerCase().includes(q)))
    // Closest to the budget first; with no budget, by name.
    .sort((a, b) => (budget == null ? a.n.localeCompare(b.n) : b.p[b.py] - a.p[a.py]));

  return (
    <div>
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
                <span className="num"><b>{rm(s.p[s.py])}</b>{s.py < year && <span className="meta">{s.py}</span>}
                  <span className="meta">{s.ry ? `${t.rentAbout} ${rm(s.r[s.ry])}${s.ry < year ? ` (${s.ry})` : ""}` : t.noRent}</span></span>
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
