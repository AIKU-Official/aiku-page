/**
 * The subject particle a name takes: "이" after a final consonant, "가" after a
 * vowel ("AIKU CLI가", "커서가", "노트북이"). Hangul is read from its batchim;
 * for Latin names the last letter is read as Korean speakers say it: a spelled
 * acronym by its letter name (L, M, N, R end in a consonant), a word by its
 * ending (-m, -n, -l, -ng, -k, -t, -p end in one). Digits by their Korean names.
 */
export function subjectParticle(name: string): "이" | "가" {
  const trimmed = name.trim().replace(/[^\p{L}\p{N}]+$/u, "");
  const last = trimmed.at(-1) ?? "";
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? "가" : "이";
  if (/\d/.test(last)) return "013678".includes(last) ? "이" : "가";
  const word = trimmed.split(/\s+/).at(-1) ?? "";
  if (/^[A-Z]+$/.test(word) && word.length <= 5) return "LMNR".includes(last) ? "이" : "가";
  return /(m|n|l|ng|k|t|p)$/i.test(word) ? "이" : "가";
}

/** The object particle a name takes, by the same rule: "12회를", "MT를", "개강총회를", "공지사항을". */
export const objectParticle = (name: string): "을" | "를" =>
  subjectParticle(name) === "이" ? "을" : "를";
