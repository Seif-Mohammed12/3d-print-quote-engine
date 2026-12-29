// Refreshes shared/bosta-areas.js from Bosta's public list of places. It needs no login.
//   node scripts/update-bosta-areas.mjs
import fs from "node:fs";

// Bosta's spelling on the left where ours differs.
const NAMES = {
  Assuit: "Asyut",
  "Bani Suif": "Beni Suef",
  Behira: "Beheira",
  "El Kalioubia": "Qalyubia",
  Fayoum: "Faiyum",
  "Kafr Alsheikh": "Kafr El Sheikh",
  Menya: "Minya",
};
const tidy = (s) => String(s || "").replace(/\s+/g, " ").trim();

const res = await fetch("https://app.bosta.co/api/v2/cities/getAllDistricts", { signal: AbortSignal.timeout(30_000) });
if (!res.ok) throw new Error(`Bosta answered ${res.status}`);
const { data } = await res.json();
const cities = data?.list || data;
if (!Array.isArray(cities) || cities.length < 20) throw new Error("Bosta's list looks incomplete, so nothing was changed.");

const governorates = cities
  .map((city) => {
    const zones = new Map();
    for (const d of city.districts) {
      const zone = zones.get(d.zoneId) || { name: tidy(d.zoneName), ar: tidy(d.zoneOtherName), yes: 0, no: 0 };
      zone[d.dropOffAvailability ? "yes" : "no"] += 1;
      zones.set(d.zoneId, zone);
    }
    return {
      name: NAMES[city.cityName] || tidy(city.cityName),
      bosta: tidy(city.cityName),
      ar: tidy(city.cityOtherName),
      areas: [...zones.values()]
        .filter((z) => z.yes > 0)
        .sort((a, b) => a.name.localeCompare(b.name, "en"))
        .map((z) => (z.no > 0 ? [z.name, z.ar, 1] : [z.name, z.ar])),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const text = (v) => JSON.stringify(v);
const lines = governorates.map(
  (g) => `  { name: ${text(g.name)}, bosta: ${text(g.bosta)}, ar: ${text(g.ar)}, areas: [\n${g.areas.map((a) => `    ${text(a)},\n`).join("")}  ] },\n`
);
fs.writeFileSync(
  new URL("../shared/bosta-areas.js", import.meta.url),
  `// Made by scripts/update-bosta-areas.mjs from Bosta's public list. Don't edit it by hand.
// Each area is [name, Arabic name], with a 1 after them when Bosta skips some places in it.
// Areas Bosta doesn't deliver to are left out, so a governorate with none can't be ordered to.
export const BOSTA_GOVERNORATES = [\n${lines.join("")}];\n`
);
console.log(`${governorates.length} governorates, ${governorates.reduce((n, g) => n + g.areas.length, 0)} areas`);
