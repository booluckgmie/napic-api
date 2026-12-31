import { rm } from "../lib/format.js";

const change = (a, b) => (a && b ? `${b >= a ? "+" : "−"}${Math.abs((b / a - 1) * 100).toFixed(0)}%` : null);

export default function History({ t, area, state, onUseIncome }) {
  const years = Object.keys(area.history.price).sort().reverse();
  const own = Object.keys(area.index.price).length > 0;
  const index = own ? area.index.price : state.index.price;
  const last = years[0];
  const med = change(area.history.price[2019], area.history.price[last]);
  const same = change(index[2019], index[last]);

  return (
    <div className="card glass">
      <h2>{t.historyTitle}: {area.name}</h2>
      {med && same && <p>{t.surprise(med, same)}</p>}
      <table>
        <thead><tr><th>{t.year}</th><th>{t.median}</th><th>{t.same}{own ? "" : ` (${area.state})`}</th></tr></thead>
        <tbody>
          {years.map((y) => (
            <tr key={y}><td>{y}</td><td>{rm(area.history.price[y])}</td><td>{index[y]?.toFixed(1) ?? "–"}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="meta">{t.historyNote}</p>
      {area.income2019 && (
        <>
          <p className="meta">{t.income2019(rm(area.income2019))}</p>
          <button className="ghost" onClick={() => onUseIncome(area.income2019)}>{t.useIncome}</button>
        </>
      )}
    </div>
  );
}
