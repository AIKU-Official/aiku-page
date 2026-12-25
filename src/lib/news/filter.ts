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

const HASH_PREFIX = "#show-";

/** The choices as the page's address keeps them (#show-CVPR,ICCV); "" for none. */
export const hashForChosen = (chosen: Chosen) =>
  chosenNames(chosen).length
    ? HASH_PREFIX + chosenNames(chosen).map(encodeURIComponent).join(",")
    : "";

/** Reads them back, leaving out what the filter does not offer. */
export function chosenFromHash(hash: string, options: readonly string[]): Chosen {
  if (!hash.startsWith(HASH_PREFIX)) return [];
  const names = hash
    .slice(HASH_PREFIX.length)
    .split(",")
    .map((name) => {
      try {
        return decodeURIComponent(name);
      } catch {
        return name;
      }
    });
  return [...new Set(names)].filter((name) => options.includes(name));
}
