import { useState } from "react";

/** What a form's PdfField or ImageField was told: the saved files taken off (`drop`) and the ones picked. */
export function useFileChanges<Picked = File>() {
  const [files, setFiles] = useState<{ drop: string[]; added: Picked[] }>({ drop: [], added: [] });
  return {
    ...files,
    change: (change: Partial<typeof files>) => setFiles((now) => ({ ...now, ...change })),
  };
}
