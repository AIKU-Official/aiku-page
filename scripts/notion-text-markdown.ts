/**
 * Turns Notion text cells into the Markdown the site keeps, for the Python
 * import scripts (scripts/import-reviews.py), so they write exactly what the
 * site's editor reads and writes (src/lib/markdown/notion-text.ts).
 *
 *   echo '[[{"type":"text","plain_text":"1. 하나"}]]' | pnpm exec tsx scripts/notion-text-markdown.ts
 *
 * Reads a JSON array of rich_text arrays on stdin and prints, in the same
 * order, a JSON array of {markdown, marksDropped}. A text whose words would
 * not read back the same stops the run rather than being written changed.
 */
import { readFileSync } from "node:fs";

import { notionTextMarkdown, type NotionText } from "../src/lib/markdown/notion-text";

const cells = JSON.parse(readFileSync(0, "utf8")) as NotionText[][];
process.stdout.write(JSON.stringify(cells.map(notionTextMarkdown)));
