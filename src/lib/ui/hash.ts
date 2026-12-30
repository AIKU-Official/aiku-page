/** What a link wrote after "#", read back; as it stands when it is no valid percent-encoding. */
export function decodeHash(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The one of `options` that an address names after `prefix` ("#period-26-1"), or null. */
export function optionInHash(
  hash: string,
  prefix: string,
  options: readonly string[],
): string | null {
  if (!hash.startsWith(prefix)) return null;
  const name = decodeHash(hash.slice(prefix.length));
  return options.includes(name) ? name : null;
}
