import { decodeHash } from "@/lib/ui/hash";

/**
 * What a news filter has chosen, each choice in a place of its own that it
 * keeps while others come and go (its line in the chart keeps its colour);
 * null is a place left free.
 */
export type Chosen = readonly (string | null)[];

export const chosenNames = (chosen: Chosen) => chosen.filter((name) => name !== null);

/** Takes `name` out, or puts it in the first free place. */
export function toggleChosen(chosen: Chosen, name: string): Chosen {
  if (chosen.includes(name)) return chosen.map((other) => (other === name ? null : other));
  const free = chosen.indexOf(null);
  return free < 0 ? [...chosen, name] : chosen.with(free, name);
}

/** The choice among what is still offered, the others' places left free: an edit may take an option away. */
export const offeredOf = (chosen: Chosen, options: readonly string[]): Chosen =>
  chosen.map((name) => (name !== null && options.includes(name) ? name : null));

/** What a news page shows: what the filter has chosen, and which page of the list, from 0. */
export type NewsView = { chosen: Chosen; page: number };

const CHOSEN = "show-";
const PAGE = "page-";

/** The view as the page's address keeps it (#show-CVPR,ICCV&page-2); "" for the first page of everything. */
export function hashForView({ chosen, page }: NewsView): string {
  const names = chosenNames(chosen);
  const parts = [
    ...(names.length ? [CHOSEN + names.map(encodeURIComponent).join(",")] : []),
    ...(page > 0 ? [`${PAGE}${page + 1}`] : []),
  ];
  return parts.length ? `#${parts.join("&")}` : "";
}

/** Reads it back, leaving out what the filter does not offer. */
export function viewFromHash(hash: string, options: readonly string[]): NewsView {
  const parts = hash.replace(/^#/, "").split("&");
  const after = (prefix: string) =>
    parts.find((part) => part.startsWith(prefix))?.slice(prefix.length) ?? "";
  const names = new Set(after(CHOSEN).split(",").map(decodeHash));
  return {
    chosen: [...names].filter((name) => options.includes(name)),
    page: /^[1-9]\d{0,5}$/.test(after(PAGE)) ? Number(after(PAGE)) - 1 : 0,
  };
}
