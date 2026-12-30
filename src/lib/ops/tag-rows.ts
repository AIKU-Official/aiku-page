"use client";

import { runOp } from "./client";

/** A field tag with how much carries it. */
export type TagRow = {
  id: string;
  name: string;
  abbreviation: string | null;
  projects: number;
  aikuthons: number;
  tracks: number;
  talks: number;
};

/** Every field tag there is, asked each time since a save may add one. */
export const loadTags = () =>
  runOp<{ tags: TagRow[] }>("tags.list", {}).then((result) => {
    if (!result.ok) throw new Error(result.message);
    return result.data.tags;
  });
