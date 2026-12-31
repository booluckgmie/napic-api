import { useEffect, useRef, useState } from "react";

const HOUSE = "M12 2 1 11h3v11h6v-7h4v7h6V11h3z";

/** Ten houses; the filled ones are the share. Easier to picture than a percentage. */
export function Houses({ share, label, caption }) {
  const tens = share == null ? 0 : share * 10;
  return (
    <figure className="houses">
      <div role="img" aria-label={label}>
        {Array.from({ length: 10 }, (_, i) => {
          const fill = Math.round(Math.min(1, Math.max(0, tens - i)) * 100);
          return (
            <svg key={i} viewBox="0 0 24 24" aria-hidden="true">
              <path d={HOUSE} className="empty" />
              <path d={HOUSE} className="full" style={{ clipPath: `inset(0 ${100 - fill}% 0 0)` }} />
            </svg>
          );
        })}
      </div>
      {caption && <figcaption className="meta">{caption}</figcaption>}
    </figure>
  );
}

/** Ranked horizontal bars, all drawn from zero on one scale. */
export function Bars({ items, mark }) {
  const top = Math.max(mark?.value ?? 0, ...items.map((i) => Math.abs(i.value ?? 0))) || 1;
  const width = (v) => `${(Math.abs(v) / top) * 100}%`;
  return (
    <ul className="bars">
      {items.map((i) => {
        const Row = i.href ? "a" : "div";
        return (
          <li key={i.key}>
            <Row href={i.href}>
              <span>{i.label}{i.sub && <span className="meta"> {i.sub}</span>}</span>
              <b>{i.display}</b>
              <span className="track">
                {i.value != null && <i style={{ width: width(i.value) }} />}
                {mark && <u style={{ left: width(mark.value) }} />}
              </span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

/** Lines over years on one axis. Hover, tap or use the arrow keys to read a year. */
export function Lines({ years, series, format, label }) {
  const box = useRef(null);
  const [width, setWidth] = useState(320);
  const [at, setAt] = useState(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width || 320));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const height = 200, left = 40, right = 56, top = 8, bottom = 24;
  const all = series.flatMap((s) => years.map((y) => s.points[y])).filter((v) => v != null);
  const lo = Math.min(0, ...all), hi = Math.max(1, ...all);
  const x = (i) => left + (i / Math.max(1, years.length - 1)) * (width - left - right);
  const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
  const shown = at ?? years.length - 1;
  const move = (e) => {
    const rect = box.current.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left - left) / (width - left - right)) * (years.length - 1));
    setAt(Math.min(years.length - 1, Math.max(0, i)));
  };

  return (
    <figure className="lines">
      <figcaption className="readout" aria-live="polite">
        <b>{years[shown]}</b>
        {series.map((s, n) => <span key={s.name}><i className={`key k${n}`} />{s.name} <b>{format(s.points[years[shown]])}</b></span>)}
      </figcaption>
      <div ref={box}>
        <svg width={width} height={height} role="img" aria-label={label} tabIndex={0}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}
          onKeyDown={(e) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (step) { e.preventDefault(); setAt(Math.min(years.length - 1, Math.max(0, shown + step))); }
          }}>
          {[lo, (lo + hi) / 2, hi].map((v) => (
            <g key={v}><line x1={left} x2={width - right} y1={y(v)} y2={y(v)} className="grid" />
              <text x={left - 8} y={y(v) + 4} textAnchor="end">{format(Math.round(v))}</text></g>
          ))}
          {years.map((yr, i) => (width > 420 || i % 2 === (years.length - 1) % 2) && (
            <text key={yr} x={x(i)} y={height - 4} textAnchor="middle">{yr}</text>
          ))}
          <line x1={x(shown)} x2={x(shown)} y1={top} y2={height - bottom} className="cross" />
          {series.map((s, n) => {
            const pts = years.map((yr, i) => [i, s.points[yr]]).filter(([, v]) => v != null);
            const end = pts[pts.length - 1];
            return (
              <g key={s.name} className={`k${n}`}>
                <polyline points={pts.map(([i, v]) => `${x(i)},${y(v)}`).join(" ")} />
                {s.points[years[shown]] != null && <circle cx={x(shown)} cy={y(s.points[years[shown]])} r="4" />}
                {end && <text className="end" x={x(end[0]) + 8} y={y(end[1]) + 4}>{format(end[1])}</text>}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

/** Before and after on a shared scale: hollow dot is then, solid dot is now. */
export function Dumbbells({ items, format, from, to }) {
  const top = Math.max(1, ...items.flatMap((i) => [i.a ?? 0, i.b ?? 0])) * 1.05;
  const pos = (v) => `${(v / top) * 100}%`;
  return (
    <>
      <p className="meta"><i className="dot then" /> {from}  <i className="dot now" /> {to}</p>
      <ul className="bars">
        {items.map((i) => (
          <li key={i.key}>
            <div>
              <span>{i.label}</span>
              <b>{format(i.a)} → {format(i.b)}</b>
              <span className="track bell">
                {i.a != null && i.b != null && <u style={{ left: pos(Math.min(i.a, i.b)), width: pos(Math.abs(i.b - i.a)) }} />}
                {i.a != null && <i className="dot then" style={{ left: pos(i.a) }} />}
                {i.b != null && <i className="dot now" style={{ left: pos(i.b) }} />}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where one figure sits among local homes: cheapest to dearest, middle half shaded. */
export function Strip({ low, q1, q3, high, value, format, labels }) {
  const pos = (v) => `${Math.min(100, Math.max(0, ((v - low) / (high - low || 1)) * 100))}%`;
  return (
    <figure className="strip" aria-label={labels.all}>
      <div className="track">
        <u style={{ left: pos(q1), width: `calc(${pos(q3)} - ${pos(q1)})` }} />
        {value > 0 && <i style={{ left: pos(value) }}><span className="meta">{labels.you}</span></i>}
      </div>
      <figcaption className="row spread meta"><span>{format(low)}</span><span>{labels.middle}</span><span>{format(high)}</span></figcaption>
    </figure>
  );
}
