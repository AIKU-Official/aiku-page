import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { commitChanges, getTableRows } from "@/actions/db-admin";
import { type ChangeHistory, emptyHistory, redo, toPayload, undo } from "@/lib/admin/changes";
import type { Row } from "@/lib/admin/schema-types";
import { type ActionResult, answerOf } from "@/lib/result";

export type CanvasNotice = { tone: "error" | "info"; message: string };

/**
 * The rows read so far, and the changes that wait to be written: `commit` applies them all in
 * one transaction and `discard` drops them; until then every step can be undone and redone,
 * with ⌘Z too. A table whose rows could not be read keeps the answer that says why.
 */
export function useSchemaChanges() {
  const router = useRouter();
  const [history, setHistory] = useState<ChangeHistory>(emptyHistory);
  const [rows, setRows] = useState<Record<string, ActionResult<Row[]>>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<CanvasNotice | null>(null);

  // ⌘Z / Ctrl+Z undo, with Shift redo, unless typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement | null)?.closest("input, textarea, select");
      if (typing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      setHistory((current) => (event.shiftKey ? redo(current) : undo(current)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadRows = useCallback(async (table: string) => {
    setRows(({ [table]: _, ...rest }) => rest);
    const read = await answerOf(getTableRows(table));
    setRows((current) => ({ ...current, [table]: read }));
  }, []);

  /** `open` is the table whose rows are on the screen, read again at once. */
  const commit = async (open: string | null) => {
    setBusy(true);
    setNotice(null);
    const result = await answerOf(commitChanges(toPayload(history.changes)));
    setBusy(false);
    if (!result.ok) {
      setNotice({ tone: "error", message: result.message });
      return;
    }
    setHistory(emptyHistory);
    setRows({});
    setNotice({ tone: "info", message: result.message });
    if (open) void loadRows(open);
    router.refresh();
  };

  const discard = () => {
    setHistory(emptyHistory);
    setNotice(null);
  };

  return { history, setHistory, rows, loadRows, busy, notice, commit, discard };
}
