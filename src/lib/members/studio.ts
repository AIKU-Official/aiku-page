// What a grade says: of whom attendance and points are kept. What a member may open
// is their right's to say (access.ts). Safe to import anywhere.

/** Grades kept out of attendance and points: both kinds of OB. */
export const isOb = (grade: string | null | undefined) => grade === "ob" || grade === "active_ob";
