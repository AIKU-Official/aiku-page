export type TagLinkRow = { sort_order: number; tags: { name: string } | null };

/** Tag names of a project or event, in their stored order. */
export const tagNames = (links: TagLinkRow[] = []): string[] =>
  [...links]
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((link) => (link.tags ? [link.tags.name] : []));
