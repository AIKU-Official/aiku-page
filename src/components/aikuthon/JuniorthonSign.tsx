import { AIKUTHON_KINDS, type AikuthonKind } from "@/lib/aikuthons/kinds";

/** The sprout before the name of a JUNIORTHON, on its card and its announcement; nothing for another contest. */
export function JuniorthonSign({ kind }: { kind: AikuthonKind }) {
  if (kind !== "juniorthon") return null;
  const { label } = AIKUTHON_KINDS.juniorthon;
  return (
    <span role="img" aria-label={label} title={label}>
      🌱{" "}
    </span>
  );
}
