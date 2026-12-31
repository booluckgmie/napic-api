export const rm = (v) => (v == null ? "–" : "RM " + Math.round(v).toLocaleString("en-MY"));
export const rmShort = (v) =>
  v >= 1e6 ? `RM ${(v / 1e6).toFixed(2)}m` : v >= 1e4 ? `RM ${Math.round(v / 1000)}k` : rm(v);
export const titleCase = (s) =>
  (s || "").toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/^Wp /, "WP ");
