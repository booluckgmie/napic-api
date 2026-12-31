import { useEffect, useMemo, useState } from "react";
import { Houses, Strip } from "../components/Charts.jsx";
import MapScene from "../components/MapScene.jsx";
import Schemes from "../components/Schemes.jsx";
import History from "../components/History.jsx";
import Tabs from "../components/Tabs.jsx";
import { budgetFor, countAtMost, instalment, quantile } from "../lib/finance.js";
import { areaAt, getJSON, GROUPS, MIN_HOMES, narrow, SMALL, values } from "../lib/data.js";
import { rm, titleCase } from "../lib/format.js";

const DEFAULTS = { a: "SELANGOR|Petaling", i: 8000, g: "all", m: "afford" };
const MODES = ["afford", "fair", "buyrent"];

function fromLink() {
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  const i = Number(q.get("i"));
  return {
    a: q.get("a") || DEFAULTS.a,
    i: i >= 1500 && i <= 40000 ? i : DEFAULTS.i,
    g: GROUPS.includes(q.get("g")) ? q.get("g") : DEFAULTS.g,
    m: MODES.includes(q.get("m")) ? q.get("m") : DEFAULTS.m,
  };
}

/** The answer for one area in the current mode: {value 0..1, n} or null. */
function score(area, s) {
  if (s.m === "buyrent") {
    const pairs = area.pairs.filter(([, , g]) => s.g === "all" || g === s.g);
    if (pairs.length < MIN_HOMES) return null;
    return { value: pairs.filter(([p, r]) => instalment(p, s.loan) <= r).length / pairs.length, n: pairs.length };
  }
  const kind = s.m === "fair" ? s.kind : "price";
  const list = values(area, s.g, kind);
  if (list.length < MIN_HOMES) return null;
  const x = s.m === "fair" ? s.ask[kind] : s.budget;
  return { value: countAtMost(list, s.m === "fair" ? x - 1 : x) / list.length, n: list.length, list };
}

export default function Explore({ t }) {
  const [data, setData] = useState(null);
  const [geo, setGeo] = useState(null);
  const [error, setError] = useState(false);
  const [state, setState] = useState(fromLink);
  const [loan, setLoan] = useState({ rate: 4, years: 35, deposit: 10, share: 30 });
  const [kind, setKind] = useState("price");
  const [ask, setAsk] = useState({ price: 450000, rent: 1600 });
  const [note, setNote] = useState("");
  const [schemes, setSchemes] = useState({ slug: null, list: [] });
  const [place, setPlace] = useState("");
  const set = (patch) => { setNote(""); setState((s) => ({ ...s, ...patch })); };

  useEffect(() => {
    Promise.all([getJSON("/insights/summary.json"), getJSON("/insights/geo.json")])
      .then(([d, g]) => { setData(d); setGeo(g); })
      .catch(() => setError(true));
  }, []);

  const budget = budgetFor(state.i, loan);
  const view = { ...state, loan, kind, ask, budget };
  const areas = data?.areas ?? [];
  const district = areas.find((a) => a.id === state.a) ?? areas[0];
  const slug = district?.slug;
  useEffect(() => {
    let live = true;
    setPlace("");
    if (slug) getJSON(`/insights/schemes/${slug}.json`).then((list) => live && setSchemes({ slug, list })).catch(() => {});
    return () => { live = false; };
  }, [slug]);
  const list = schemes.slug === slug ? schemes.list : [];
  const chosen = district && district.places.includes(place) && list.length ? place : "";
  const area = chosen ? narrow(district, list, chosen, data.recent, data.year) : district;
  const here = area ? score(area, view) : null;

  const { scores, labels } = useMemo(() => {
    const scores = {}, labels = {};
    for (const a of areas) {
      const s = score(a, view);
      // In "fair" mode a darker area means the asking figure goes further there.
      scores[a.id] = s ? s.value : null;
      labels[a.id] = `${a.name}: ${s ? Math.round(s.value * 100) + "%" : "–"}`;
    }
    return { scores, labels };
  }, [data, state.i, state.g, state.m, loan, kind, ask]);

  if (error) return <main className="center">{t.failed}</main>;
  if (!area) return <main className="center">{t.loading}</main>;

  const pct = here ? Math.round(here.value * 100) : null;
  const alert = here && (
    (state.m === "afford" && here.value < 0.2 && t.affordAlert) ||
    (state.m === "fair" && here.value > 0.75 && t.fairAlert) ||
    (state.m === "buyrent" && here.value < 0.2 && t.buyAlert));
  const heroText = { afford: t.affordHero, fair: t.fairHero, buyrent: t.buyHero }[state.m](area.name);
  const stateNames = [...new Set(areas.map((a) => a.state))].sort();

  const locate = () => navigator.geolocation?.getCurrentPosition(
    ({ coords }) => {
      const id = areaAt(geo, coords.longitude, coords.latitude);
      if (areas.some((a) => a.id === id)) set({ a: id }); else setNote(t.locateFail);
    },
    () => setNote(t.locateFail));

  const share = async () => {
    const q = new URLSearchParams({ a: district.id, i: state.i, g: state.g, m: state.m });
    const url = `${location.origin}${location.pathname}#/explore?${q}`;
    try { await navigator.clipboard.writeText(url); setNote(t.copied); } catch { setNote(url); }
  };

  return (
    <main className="explore">
      <div data-tour="map" className="scene-wrap">
        <MapScene geo={geo} scores={scores} labels={labels} selected={district.id} label={t.map}
          onSelect={(id) => (areas.some((a) => a.id === id) ? set({ a: id }) : setNote(t.emptyArea))} />
        <div className="legend glass">{t.legendLow}<span />{t.legendHigh}</div>
      </div>

        <div className="panel glass">
          <div className="seg" role="tablist" data-tour="modes">
            {MODES.map((m) => (
              <button key={m} role="tab" aria-selected={state.m === m} onClick={() => set({ m })}>{t[m]}</button>
            ))}
          </div>

          <div className="answer" aria-live="polite">
              <div className="big" key={state.m + area.id}>{pct == null ? "–" : pct}<small>%</small></div>
              <p className="lead">{here ? heroText : t.noData}</p>
              {here && <p className="meta">{t.homesCounted(here.n)} · {data.year - data.recent + 1}–{data.year}{here.n < SMALL ? ` · ${t.small}` : ""}</p>}
            <Houses share={here?.value} label={heroText} caption={here ? t.outOfTen(Math.round(here.value * 10)) : null} />
          </div>
          {alert && <p className="alert">{alert}</p>}

          {here && state.m === "afford" && (
            <dl className="facts">
              <div><dt>{t.budget}</dt><dd>{rm(Math.round(budget / 1000) * 1000)}</dd></div>
              <div><dt>{t.monthly}</dt><dd>{rm(state.i * loan.share / 100)}</dd></div>
              <div><dt>{t.typical}</dt><dd>{rm(quantile(here.list, 0.5))}</dd></div>
            </dl>
          )}
          {here && state.m === "fair" && (
            <>
              <Strip low={quantile(here.list, 0.05)} q1={quantile(here.list, 0.25)} q3={quantile(here.list, 0.75)} high={quantile(here.list, 0.95)}
                value={ask[kind]} format={rm} labels={{ all: t.middle, you: t.yourFigure, middle: t.middleHalf }} />
              <dl className="facts">
                <div><dt>{t.middle}</dt><dd>{rm(quantile(here.list, 0.25))} – {rm(quantile(here.list, 0.75))}</dd></div>
              </dl>
            </>
          )}
          {state.m === "buyrent" && <p className="meta">{t.buyNote}{area.yield ? ` ${t.yield(area.yield)}.` : ""}</p>}

          <div className="inputs" data-tour="inputs">
            {state.m === "afford" && (
              <label className="field">
                <span>{t.income}<strong>{rm(state.i)}</strong></span>
                <input type="range" min="1500" max="40000" step="500" value={state.i} onChange={(e) => set({ i: +e.target.value })} />
              </label>
            )}
            {state.m === "fair" && (
              <div className="field">
                <div className="chips">
                  {["price", "rent"].map((k) => (
                    <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k === "price" ? t.checkPrice : t.checkRent}</button>
                  ))}
                </div>
                <label>
                  <span>{kind === "price" ? t.buying : t.renting} (RM)</span>
                  <input type="number" inputMode="numeric" min="0" step={kind === "price" ? 10000 : 50}
                    value={ask[kind] || ""} onChange={(e) => setAsk({ ...ask, [kind]: +e.target.value })} />
                </label>
              </div>
            )}

            <div className="chips" role="group" aria-label={t.homeType}>
              {GROUPS.map((g) => <button key={g} aria-pressed={state.g === g} onClick={() => set({ g })}>{t[g]}</button>)}
            </div>

            <div className="pick">
              <label><span>{t.allStates}</span>
                <select value={district.state} onChange={(e) => set({ a: areas.find((a) => a.state === e.target.value).id })}>
                  {stateNames.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                </select>
              </label>
              <label><span>{t.area}</span>
                <select value={district.id} onChange={(e) => set({ a: e.target.value })}>
                  {areas.filter((a) => a.state === district.state).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            </div>

            {district.places.length > 0 && (
              <label><span>{t.place}</span>
                <select value={chosen} onChange={(e) => setPlace(e.target.value)}>
                  <option value="">{t.allPlaces}</option>
                  {district.places.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}

            <div className="row wrap">
              <button className="ghost" onClick={locate}>{t.locate}</button>
              <button className="ghost" onClick={share}>{t.share_link}</button>
            </div>
            {note && <p className="meta" role="status">{note}</p>}

            {state.m !== "fair" && (
              <details>
                <summary>{t.assumptions}</summary>
                <div className="pick">
                  {Object.entries(loan).filter(([k]) => state.m === "afford" || k !== "share").map(([k, v]) => (
                    <label key={k}><span>{t[k]}</span>
                      <input type="number" inputMode="decimal" min={k === "years" ? 5 : k === "share" ? 10 : 0}
                        max={{ rate: 15, years: 40, deposit: 90, share: 70 }[k]} step={k === "rate" ? 0.1 : 1} value={v}
                        onChange={(e) => {
                          const n = +e.target.value, hi = { rate: 15, years: 40, deposit: 90, share: 70 }[k];
                          setLoan({ ...loan, [k]: Math.min(hi, Math.max(k === "years" ? 1 : 0, n)) });
                        }} />
                    </label>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>

      <div className="side">
        <Tabs tabs={[
          { id: "homes", label: t.tabHomes, body: (
            <Schemes t={t} all={list} place={chosen} areaKey={slug} year={data.year} group={state.g} budget={state.m === "afford" ? budget : null} />
          ) },
          { id: "history", label: t.historyTitle, body: (
            <History t={t} area={district} state={data.states[district.state]}
              onUseIncome={(i) => { set({ i: Math.min(40000, Math.max(1500, Math.round(i / 500) * 500)), m: "afford" }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          ) },
        ]} />
        <p className="meta note">{t.source} ({data.year}). {t.disclaimer} Boundaries and income: DOSM data-open (CC BY 4.0).</p>
      </div>
    </main>
  );
}
