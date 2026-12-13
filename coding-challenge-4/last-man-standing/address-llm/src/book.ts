// What the address module needs from the data folder: the province list and the merger mapping.
// The engine hands these over (src/recheck.ts); the CLI and eval read them with loadBook(). No engine imports here.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { squash } from "./fold.js";

export interface MappingRow { oldProvince: string; oldDistrict: string; oldWard: string; newProvince: string; newWard: string }
export interface AddressBook { provinces: string[]; rows: MappingRow[] }

/** RFC 4180 lines: commas, double-quoted fields, "" for a quote. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

export function loadBook(dir: string): AddressBook {
  const provinces = JSON.parse(readFileSync(resolve(dir, "provinces.json"), "utf8")) as string[];
  const canonical = (name: string): string => provinces.find((p) => squash(p) === squash(name)) ?? name;
  const [header = [], ...records] = parseCsv(readFileSync(resolve(dir, "mapping.csv"), "utf8"));
  const col = (name: string): number => header.map((h) => h.trim()).indexOf(name);
  const rows = records
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => r.some((c) => c !== ""))
    .map((r) => ({
      oldProvince: canonical(r[col("old_province")] ?? ""), oldDistrict: r[col("old_district")] ?? "", oldWard: r[col("old_ward")] ?? "",
      newProvince: canonical(r[col("new_province")] ?? ""), newWard: r[col("new_ward")] ?? "",
    }));
  return { provinces, rows };
}
