// Creative bonus: messy address -> structured input. Not part of the quote engine (run.sh never loads this folder).
// fold(): a loose key for matching free text. Unlike normalise() (AC-01), it drops diacritics and punctuation,
// because people type "ho chi minh", "Hồ Chí Minh" and "HỒ-CHÍ-MINH" for the same place.

export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/([a-z])(\d)/g, "$1 $2") // "q1" -> "q 1", "p12" -> "p 12"
    .replace(/(\d)([a-z]{2,})/g, "$1 $2") // "1tphcm" -> "1 tphcm"; "12a" (house number) stays
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const foldTokens = (text: string): string[] => {
  const f = fold(text);
  return f ? f.split(" ") : [];
};

/** Same place written with or without spaces: "hanoi" = "ha noi". */
export const squash = (text: string): string => fold(text).replace(/ /g, "");

// Administrative prefixes, folded. Unit words of the brief (AC-01 prefixes) plus the short forms people type.
export const WARD_PREFIXES = [["phuong"], ["xa"], ["thi", "tran"], ["tt"], ["p"], ["f"], ["x"], ["ward"]];
export const DISTRICT_PREFIXES = [["quan"], ["huyen"], ["thi", "xa"], ["tx"], ["q"], ["h"], ["district"]];
export const PROVINCE_PREFIXES = [["thanh", "pho"], ["tinh"], ["tp"], ["city"]];

/** A name without diacritics, case and its unit word: "Quận 1" = "q.1" = "1", "TP. Thủ Đức" = "thu duc". */
export function bare(name: string): string {
  const t = foldTokens(name);
  const pre = [...WARD_PREFIXES, ...DISTRICT_PREFIXES, ...PROVINCE_PREFIXES]
    .sort((a, b) => b.length - a.length)
    .find((p) => t.length > p.length && p.every((w, k) => t[k] === w));
  return (pre ? t.slice(pre.length) : t).join(" ");
}

/** Display form of a numbered unit: "Quận 7", "Phường 12" (normalise() of it gives the bare number, as AC-01 wants). */
export const numberedDistrict = (n: string): string => `Quận ${Number(n)}`;
export const numberedWard = (n: string): string => `Phường ${Number(n)}`;
