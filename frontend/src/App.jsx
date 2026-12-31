import { useCallback, useEffect, useState } from "react";
import { STRINGS } from "./i18n.js";
import Tutorial from "./components/Tutorial.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Api from "./pages/Api.jsx";

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const page = () => (location.hash.startsWith("#/api") ? "api" : "dashboard");

export default function App() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  const [lang, setLang] = useState(() => (read("lang") === "ms" ? "ms" : "en"));
  const [route, setRoute] = useState(page);
  const [tour, setTour] = useState(() => !read("toured") && page() === "dashboard");
  const t = STRINGS[lang];

  useEffect(() => { document.documentElement.dataset.theme = theme; write("theme", theme); }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; write("lang", lang); }, [lang]);
  useEffect(() => {
    const on = () => { setRoute(page()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const closeTour = useCallback(() => { setTour(false); write("toured", "1"); }, []);

  return (
    <>
      <div className="ambient" aria-hidden="true" />
      <header className="top glass">
        <a className="brand" href="#/">{t.brand}</a>
        <nav>
          <a href="#/" aria-current={route === "dashboard" ? "page" : undefined}>{t.dashboard}</a>
          <a href="#/api" aria-current={route === "api" ? "page" : undefined}>{t.api}</a>
        </nav>
        <div className="row">
          {route === "dashboard" && <button className="icon" onClick={() => setTour(true)} aria-label={t.help} title={t.help}>?</button>}
          <button className="icon" onClick={() => setLang(lang === "en" ? "ms" : "en")} aria-label={t.language} title={t.language}>
            {lang === "en" ? "BM" : "EN"}
          </button>
          <button className="icon" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={t.theme} title={t.theme}>
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </header>
      {route === "api" ? <Api /> : <Dashboard t={t} />}
      {tour && route === "dashboard" && <Tutorial t={t} onClose={closeTour} />}
    </>
  );
}
