import { useEffect, useRef } from "react";
import L from "leaflet";

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const layers = () => ({
  "Esri Streets": L.tileLayer(`${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    { maxZoom: 18, attribution: "Tiles © Esri" }),
  "Esri Light Gray": L.tileLayer(`${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    { maxZoom: 16, attribution: "Tiles © Esri" }),
  OpenTopoMap: L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    { maxZoom: 17, attribution: "© OpenStreetMap contributors, © OpenTopoMap" }),
  "OSM Standard": L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    { maxZoom: 19, attribution: "© OpenStreetMap contributors" }),
});
const MALAYSIA = [[0.8, 99.6], [7.4, 119.4]];

/** Room the floating hero panel takes, so the area in view is not hidden behind it. */
const padding = () => window.innerWidth >= 1024
  ? { paddingTopLeft: [488, 80], paddingBottomRight: [32, 32] }
  : { padding: [16, 16] };

export default function MapScene({ geo, scores, labels, selected, onSelect, label }) {
  const box = useRef(null), map = useRef(null), shapes = useRef(null);
  const latest = useRef({});
  latest.current = { scores, labels, selected, onSelect };

  const style = (f) => {
    const { scores, selected } = latest.current;
    const v = scores[f.properties.area], on = f.properties.area === selected;
    return {
      className: "district", color: "var(--map-fill)", fillColor: "var(--map-fill)",
      weight: on ? 3 : 0.6, opacity: on ? 1 : 0.45,
      fillOpacity: v == null ? 0.02 : 0.08 + 0.64 * v,
    };
  };

  useEffect(() => {
    const m = L.map(box.current, { zoomControl: false, scrollWheelZoom: false, zoomSnap: 0.25 });
    const base = layers();
    base["Esri Streets"].addTo(m);
    L.control.layers(base, null, { position: "topright" }).addTo(m);
    L.control.zoom({ position: "topright" }).addTo(m);
    m.fitBounds(MALAYSIA, padding());
    map.current = m;
    const watch = new ResizeObserver(() => m.invalidateSize());
    watch.observe(box.current);
    return () => { watch.disconnect(); m.remove(); };
  }, []);

  useEffect(() => {
    if (!geo) return;
    const g = L.geoJSON(geo, {
      style,
      onEachFeature: (f, layer) => {
        layer.on("click", () => latest.current.onSelect(f.properties.area));
        layer.bindTooltip(() => latest.current.labels[f.properties.area] || f.properties.district,
          { sticky: true });
      },
    }).addTo(map.current);
    shapes.current = g;
    return () => g.remove();
  }, [geo]);

  useEffect(() => { shapes.current?.setStyle(style); }, [geo, scores, selected]);

  useEffect(() => {
    if (!shapes.current || !selected) return;
    const bounds = L.latLngBounds([]);
    shapes.current.eachLayer((l) => {
      if (l.feature.properties.area === selected) bounds.extend(l.getBounds());
    });
    if (!bounds.isValid()) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.current[still ? "fitBounds" : "flyToBounds"](bounds, { ...padding(), maxZoom: 9, duration: 1.2 });
  }, [geo, selected]);

  return <div ref={box} className="scene" role="region" aria-label={label} />;
}
