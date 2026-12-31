import { useEffect, useRef, useState } from "react";

const TARGETS = [null, "modes", "inputs", "map"];

export default function Tutorial({ t, onClose }) {
  const [step, setStep] = useState(0);
  const card = useRef(null);
  const last = step === t.tour.length - 1;

  useEffect(() => {
    const el = TARGETS[step] && document.querySelector(`[data-tour="${TARGETS[step]}"]`);
    el?.classList.add("tour-ring");
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    card.current?.focus();
    return () => el?.classList.remove("tour-ring");
  }, [step]);

  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const [title, body] = t.tour[step];
  return (
    <div className="tour">
      <div className="tour-card glass" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={card} key={step}>
        <h2>{title}</h2>
        <p>{body}</p>
        <div className="dots">{t.tour.map((_, i) => <b key={i} className={i === step ? "on" : ""} />)}</div>
        <div className="row spread">
          <button className="ghost" onClick={step ? () => setStep(step - 1) : onClose}>{step ? t.back : t.skip}</button>
          <button className="primary" onClick={last ? onClose : () => setStep(step + 1)}>{last ? t.start : t.next}</button>
        </div>
      </div>
    </div>
  );
}
