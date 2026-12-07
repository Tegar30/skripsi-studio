const ROMAN_VALUES: Record<string, number> = {
  I: 1,
  V: 5,
  X: 10,
  L: 50,
  C: 100,
};

function romanToInt(roman: string): number | null {
  const upper = roman.toUpperCase();
  if (!/^[IVXLCDM]+$/.test(upper)) return null;
  let total = 0;
  let prev = 0;
  for (let i = upper.length - 1; i >= 0; i -= 1) {
    const value = ROMAN_VALUES[upper[i]];
    if (!value) return null;
    if (value < prev) {
      total -= value;
    } else {
      total += value;
      prev = value;
    }
  }
  return total > 0 ? total : null;
}

/**
 * Menormalkan nomor bab dari judul ("BAB IV") maupun angka Arab (4 atau "4").
 * Kembalian default 1 bila tidak terbaca.
 */
export function parseChapterNumber(input: unknown): number {
  if (typeof input === "number" && Number.isFinite(input)) {
    return Math.trunc(input);
  }
  if (typeof input !== "string") return 1;

  const romanMatch =
    input.match(/\b(?:bab|chapter)\s+([IVX]+)\b/i) ??
    input.match(/^\s*([IVX]+)\s*$/i);
  if (romanMatch) {
    const roman = romanToInt(romanMatch[1]);
    if (roman !== null) return roman;
  }

  const digitMatch = input.match(/\d+/);
  if (digitMatch) {
    const value = Number.parseInt(digitMatch[0], 10);
    if (Number.isFinite(value)) return value;
  }

  return 1;
}
