export const MIN_HOMES = 3; // below this there is no answer
export const SMALL = 10; // below this the answer carries a warning
export const GROUPS = ["all", "terrace", "highrise", "semi", "detached"];

const cache = new Map();
export function getJSON(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return r.json();
    }).catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}

const GROUP_KEYS = ["terrace", "highrise", "semi", "detached", "other"];
const asc = (a, b) => a - b;

/** The same shape as a district entry, built from the schemes of one precinct or mukim. */
export function narrow(area, schemes, place, recent, year) {
  const own = schemes.filter((s) => s.l === place);
  const groups = Object.fromEntries(GROUP_KEYS.map((g) => [g, {
    price: own.filter((s) => s.g === g && s.py).map((s) => s.p[s.py]).sort(asc),
    rent: own.filter((s) => s.g === g && s.ry).map((s) => s.r[s.ry]).sort(asc),
  }]));
  const pairs = own.flatMap((s) => {
    const both = Object.keys(s.p).filter((y) => s.r[y] && y > year - recent).sort();
    const y = both[both.length - 1];
    return y ? [[s.p[y], s.r[y], s.g]] : [];
  });
  return { ...area, name: `${place}, ${area.name}`, groups, pairs };
}

/** Sorted recent values for one area and home type. */
export function values(area, group, kind) {
  if (group !== "all") return area.groups[group][kind];
  return Object.values(area.groups).flatMap((g) => g[kind]).sort((a, b) => a - b);
}

/** Ray-casting point-in-polygon over the district boundaries. */
export function areaAt(geo, lng, lat) {
  const inside = (ring) => ring.reduce((hit, [x1, y1], i) => {
    const [x2, y2] = ring[(i + ring.length - 1) % ring.length];
    return (y1 > lat) !== (y2 > lat) && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1 ? !hit : hit;
  }, false);
  const f = geo.features.find((f) =>
    f.geometry.coordinates.some((poly) => inside(poly[0]) && !poly.slice(1).some(inside)));
  return f?.properties.area ?? null;
}
