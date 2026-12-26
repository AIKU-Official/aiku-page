import type { ReactNode } from "react";

import { ErrorNotice } from "@/components/ui/ErrorNotice";

/** An editor's fields once what it edits is read; until then, that it is being read or why it was not. */
export function EditFields<T>({
  form,
  problem,
  children,
}: {
  form: T | null;
  problem: string | null;
  children: (form: T) => ReactNode;
}) {
  if (form) return children(form);
  return problem ? (
    <ErrorNotice>{problem}</ErrorNotice>
  ) : (
    <p role="status" className="text-muted">
      불러오는 중입니다…
    </p>
  );
}

/** Two short fields side by side; on phones too, unless `stack`. */
export function FieldPair({ stack = false, children }: { stack?: boolean; children: ReactNode }) {
  return (
    <div
      className={
        stack ? "grid grid-cols-2 gap-4 max-sm:grid-cols-1" : "grid grid-cols-2 gap-4 max-sm:gap-3"
      }
    >
      {children}
    </div>
  );
}
