import { useCallback, useEffect, useState } from "react";
import { STRINGS } from "./i18n.js";
import Tutorial from "./components/Tutorial.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Explore from "./pages/Explore.jsx";
import Api from "./pages/Api.jsx";

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const page = () => {
  const h = location.hash;
  if (h.startsWith("#/api")) return "api";
  // "#/?a=…" links were shared before the Explore tab existed.
  return h.startsWith("#/explore") || /^#\/\?.*\ba=/.test(h) ? "explore" : "dashboard";
};
const TOURS = { dashboard: "toured-dash", explore: "toured" };

export default function App() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  const [lang, setLang] = useState(() => (read("lang") === "ms" ? "ms" : "en"));
  const [route, setRoute] = useState(page);
  const [replay, setReplay] = useState(false);
  const [seen, setSeen] = useState(() => Object.fromEntries(Object.entries(TOURS).map(([p, k]) => [p, !!read(k)])));
  const t = STRINGS[lang];

  useEffect(() => { document.documentElement.dataset.theme = theme; write("theme", theme); }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; write("lang", lang); }, [lang]);
  useEffect(() => {
    const on = () => { setRoute(page()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const closeTour = useCallback(() => {
    const p = page();
    setReplay(false);
    if (TOURS[p]) { write(TOURS[p], "1"); setSeen((s) => ({ ...s, [p]: true })); }
  }, []);
  useEffect(() => setReplay(false), [route]);
  const tour = TOURS[route] && (replay || !seen[route]);

  return (
    <>
      <div className="ambient" aria-hidden="true" />
      <header className="top glass">
        <a className="brand" href="#/">{t.brand}</a>
        <nav>
          <a href="#/" aria-current={route === "dashboard" ? "page" : undefined}>{t.dashboard}</a>
          <a href="#/explore" aria-current={route === "explore" ? "page" : undefined}>{t.explore}</a>
          <a href="#/api" aria-current={route === "api" ? "page" : undefined}>{t.api}</a>
        </nav>
        <div className="row">
          {TOURS[route] && <button className="icon" onClick={() => setReplay(true)} aria-label={t.help} title={t.help}>?</button>}
          <button className="icon" onClick={() => setLang(lang === "en" ? "ms" : "en")} aria-label={t.language} title={t.language}>
            {lang === "en" ? "BM" : "EN"}
          </button>
          <button className="icon" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={t.theme} title={t.theme}>
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </header>
      {route === "api" ? <Api /> : route === "explore" ? <Explore t={t} /> : <Dashboard t={t} />}
      {tour && (route === "explore"
        ? <Tutorial key="explore" t={t} steps={t.tour} targets={[null, "modes", "inputs", "map"]} onClose={closeTour} />
        : <Tutorial key="dash" t={t} steps={t.dashTour} targets={[null, "states", "go"]} onClose={closeTour} />)}
    </>
  );
}
