import { rm } from "../lib/format.js";
import { Bars } from "./Charts.jsx";

const change = (a, b) => (a && b ? `${b >= a ? "+" : "−"}${Math.abs((b / a - 1) * 100).toFixed(0)}%` : null);

export default function History({ t, area, state, onUseIncome }) {
  const years = Object.keys(area.history.price).sort().reverse();
  const own = Object.keys(area.index.price).length > 0;
  const index = own ? area.index.price : state.index.price;
  const last = years[0];
  const med = change(area.history.price[2019], area.history.price[last]);
  const same = change(index[2019], index[last]);

  return (
    <div>
      <h2>{t.historyTitle}: {area.name}</h2>
      {med && same && <p>{t.surprise(med, same)}{own ? "" : ` (${area.state})`}</p>}
      <p className="meta">{t.typicalByYear}</p>
      <Bars items={years.map((y) => ({ key: y, label: y, value: area.history.price[y], display: rm(area.history.price[y]) }))} />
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
