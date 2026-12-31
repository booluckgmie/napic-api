import { useState } from "react";

const ENDPOINTS = [
  ["/data/price?state=Selangor&year=2025&q=Taman&limit=5", "House prices, filtered"],
  ["/data/rent?state=WP KL&year=2025&property_type=condo&limit=5", "Monthly rents, filtered"],
  ["/summary/price?state=Johor", "Median by year"],
  ["/coverage", "Which state and year files are loaded"],
  ["/health", "Is the service up"],
  ["/insights/summary.json", "District analytics used by the dashboard"],
];

function Copy({ text }) {
  const [done, setDone] = useState(false);
  return (
    <div className="code">
      <pre><code>{text}</code></pre>
      <button className="ghost" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export default function Api() {
  const [path, setPath] = useState(ENDPOINTS[0][0]);
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const url = location.origin + encodeURI(path);

  const run = async () => {
    setBusy(true);
    try {
      const r = await fetch(path);
      const body = await r.text();
      let shown = body;
      try { shown = JSON.stringify(JSON.parse(body), null, 2); } catch { /* not JSON */ }
      setOut(`HTTP ${r.status}\n${shown.slice(0, 6000)}${shown.length > 6000 ? "\n…" : ""}`);
    } catch (e) { setOut(String(e)); }
    setBusy(false);
  };

  return (
    <main className="doc">
      <div className="intro">
      <h1>Open data API</h1>
      <p>Free, no key, read-only. Unofficial copy of NAPIC's "Jadual Harga dan Sewa" tables. <a href="/docs">Full reference (OpenAPI)</a>.</p>
      </div>

      <section className="card glass try">
        <h2>Try it</h2>
        <label><span>Request</span>
          <select value={path} onChange={(e) => { setPath(e.target.value); setOut(""); }}>
            {ENDPOINTS.map(([p, d]) => <option key={p} value={p}>{d}</option>)}
          </select>
        </label>
        <label><span>Path (edit it)</span><input value={path} onChange={(e) => setPath(e.target.value.startsWith("/") ? e.target.value : "/" + e.target.value)} /></label>
        <button className="primary" onClick={run} disabled={busy}>{busy ? "Running…" : "Run"}</button>
        {out && <pre className="result" tabIndex={0}>{out}</pre>}
      </section>

      <div className="rest">
      <section className="card glass">
        <h2>Copy into your tool</h2>
        <p className="meta">Python</p>
        <Copy text={`import requests\nrows = requests.get("${url}").json()`} />
        <p className="meta">JavaScript</p>
        <Copy text={`const rows = await fetch("${url}").then(r => r.json());`} />
        <p className="meta">Excel or Power BI: Get data, From web, paste this address</p>
        <Copy text={`${location.origin}/data/price.csv?state=Selangor&year=2025`} />
      </section>

      <section className="card glass">
        <h2>Download</h2>
        <p><a href="/data/price.csv?year=2025">Prices 2025 (CSV)</a> · <a href="/data/rent.csv?year=2025">Rents 2025 (CSV)</a></p>
      </section>

      <section className="card glass">
        <h2>Ideas to build with it</h2>
        <ul className="plain">
          <li>A rent check bot on WhatsApp or Telegram for students and new workers.</li>
          <li>A district affordability sheet for MPs, councils and residents' associations.</li>
          <li>A newsroom page that updates when NAPIC publishes a new year.</li>
          <li>Coursework on price indices: compare the median with the same-home index.</li>
          <li>Site screening for affordable housing: where typical prices sit far above local income.</li>
        </ul>
      </section>

      <section className="card glass">
        <h2>Read before you quote a figure</h2>
        <ul className="plain">
          <li>Values are the ranges NAPIC prints for each scheme. <code>value_mid</code> is the middle of the range.</li>
          <li>Some source cells have typos. <code>value_raw</code> keeps the original text.</li>
          <li>Each row links to the NAPIC workbook it came from.</li>
          <li>A scheme counts once whether it had one transaction or a hundred. See <code>sample_size</code>.</li>
        </ul>
      </section>
      </div>
    </main>
  );
}
