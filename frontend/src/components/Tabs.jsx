import { useState } from "react";

/** One card, several views. Keeps a page inside the window on desktop. */
export default function Tabs({ tabs, className = "", tour }) {
  const [id, setId] = useState(tabs[0].id);
  const current = tabs.find((x) => x.id === id) ?? tabs[0];
  return (
    <section className={`card glass tabbed ${className}`} data-tour={tour}>
      <div className="tabbar" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} role="tab" aria-selected={x.id === current.id} onClick={() => setId(x.id)}>{x.label}</button>
        ))}
      </div>
      <div className="tabbody" role="tabpanel" key={current.id} tabIndex={0}>{current.body}</div>
    </section>
  );
}
