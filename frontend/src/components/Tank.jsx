/** A literal gauge: the water level is the number. */
export default function Tank({ level, label }) {
  const pct = level == null ? 0 : Math.round(level * 100);
  return (
    <div className="tank" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <div className="water" style={{ "--level": pct / 100 }}>
        <svg viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 8 Q25 0 50 8 T100 8 T150 8 T200 8 V16 H0Z" />
        </svg>
      </div>
      {[75, 50, 25].map((t) => <i key={t} style={{ bottom: `${t}%` }} />)}
    </div>
  );
}
