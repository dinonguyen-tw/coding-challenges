// Every place name the data folder knows, in matching form. Built once from loadData(); nothing is hard-coded (R1).
import type { Data } from "../data.js";
import { normalise } from "../names.js";
import { fold, foldTokens, squash } from "./fold.js";

export interface Place { province: string; district: string | null; ward: string | null }

export interface Gazetteer {
  provinces: string[];
  /** alias token list -> province; built from the names in provinces.json */
  provinceAliases: { tokens: string[]; province: string }[];
  /** per province: old-format rows, new-format wards and old districts */
  oldRows: Map<string, { district: string; ward: string }[]>;
  newWards: Map<string, string[]>;
  districts: Map<string, string[]>;
  /** every known place as a candidate for the LLM prompt */
  places: Place[];
}

const push = <T>(m: Map<string, T[]>, k: string, v: T): void => {
  const list = m.get(k) ?? [];
  if (!list.includes(v)) list.push(v);
  m.set(k, list);
};

export function buildGazetteer(data: Data): Gazetteer {
  const provinces = [...new Set(data.provinces.values())];
  const initials = new Map<string, string[]>();
  for (const p of provinces) {
    const t = foldTokens(p);
    if (t.length >= 2) push(initials, t.map((w) => w[0]).join(""), p);
  }
  const provinceAliases: Gazetteer["provinceAliases"] = [];
  for (const p of provinces) {
    const aliases = new Set([fold(p), squash(p), `tp${squash(p)}`]);
    const t = foldTokens(p);
    const ini = t.map((w) => w[0]).join("");
    // Initials only when no other province shares them ("hcm" yes; "hn" is two provinces, so no).
    if (t.length >= 2 && initials.get(ini)?.length === 1) { aliases.add(ini); aliases.add(`tp${ini}`); }
    for (const a of aliases) provinceAliases.push({ tokens: a.split(" "), province: p });
  }

  const oldRows = new Map<string, { district: string; ward: string }[]>();
  const newWards = new Map<string, string[]>();
  const districts = new Map<string, string[]>();
  const places: Place[] = provinces.map((province) => ({ province, district: null, ward: null }));
  const seen = new Set<string>();
  const addPlace = (pl: Place): void => {
    const k = [pl.province, pl.district ?? "", pl.ward ?? ""].map(normalise).join("|");
    if (!seen.has(k)) { seen.add(k); places.push(pl); }
  };
  for (const row of data.oldAddresses.values()) {
    const list = oldRows.get(row.oldProvince) ?? [];
    list.push({ district: row.oldDistrict, ward: row.oldWard });
    oldRows.set(row.oldProvince, list);
    push(districts, row.oldProvince, row.oldDistrict);
    push(newWards, row.newProvince, row.newWard);
    addPlace({ province: row.oldProvince, district: row.oldDistrict, ward: row.oldWard });
    addPlace({ province: row.newProvince, district: null, ward: row.newWard });
    addPlace({ province: row.oldProvince, district: row.oldDistrict, ward: null });
  }
  return { provinces, provinceAliases, oldRows, newWards, districts, places };
}
