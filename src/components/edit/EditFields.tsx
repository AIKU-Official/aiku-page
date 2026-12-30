import type { ComponentProps, ReactNode } from "react";

import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { TextField } from "@/components/ui/fields";
import { Loading } from "@/components/ui/Loading";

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
  return problem ? <ErrorNotice>{problem}</ErrorNotice> : <Loading />;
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

/** The keys of a form that hold what is typed. */
type TextKey<Form> = {
  [Key in keyof Form]: Form[Key] extends string ? Key : never;
}[keyof Form];

/** The text fields of a form, each bound to its key: `text("venue", "장소")`. */
export function textFields<Form extends object>(form: Form, set: (change: Partial<Form>) => void) {
  return function text(
    key: TextKey<Form>,
    label: string,
    more: Omit<ComponentProps<"input">, "value" | "onChange"> = {},
  ) {
    return (
      <TextField
        label={label}
        value={form[key] as string}
        {...more}
        onChange={(event) => set({ [key]: event.target.value } as Partial<Form>)}
      />
    );
  };
}
