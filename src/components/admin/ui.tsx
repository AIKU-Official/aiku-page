import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";

import { ErrorNotice } from "@/components/ui/ErrorNotice";

// Form building blocks for the admin screens (legacy .admin-form, .form-field,
// .admin-status styles).

export const adminFormClassName = "card grid gap-5 p-7 max-sm:p-5";

const controlSurface =
  "w-full min-h-11 rounded-control border border-line bg-surface px-3 py-2.5 leading-[1.45] text-ink transition-[border-color,box-shadow] placeholder:text-muted/70 disabled:cursor-not-allowed disabled:bg-surface-soft";

/** The ring of a field being typed in; for an input that is not one of the fields below, too. */
export const focusRingClassName =
  "transition-[border-color,box-shadow] focus:border-green-500 focus:shadow-(--shadow-focus) focus:outline-none";

/** The look of every text input and text area; red while aria-invalid (a required field left empty). */
export const controlClassName = clsx(
  controlSurface,
  focusRingClassName,
  "aria-invalid:border-danger aria-invalid:focus:border-danger aria-invalid:focus:shadow-(--shadow-focus-danger)",
);

/** The same look for a box around its own input (keywords), lit while that input has focus; red with data-invalid. */
export const controlBoxClassName = clsx(
  controlSurface,
  "focus-within:border-green-500 focus-within:shadow-(--shadow-focus)",
  "data-invalid:border-danger data-invalid:focus-within:border-danger data-invalid:focus-within:shadow-(--shadow-focus-danger)",
);

/** A field's label above its control. */
export const fieldLabelClassName = "text-small font-semibold text-ink";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-2">
      <span className={fieldLabelClassName}>{label}</span>
      {children}
    </label>
  );
}

export function TextField({
  label,
  className,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <Field label={label}>
      <input
        className={clsx(
          controlClassName,
          props.type === "file" &&
            "p-2 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-surface-soft file:px-3 file:py-1 file:text-small file:font-semibold file:text-ink",
          className,
        )}
        {...props}
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  className,
  ...props
}: ComponentProps<"textarea"> & { label: string }) {
  return (
    <Field label={label}>
      <textarea
        className={clsx(controlClassName, "min-h-[150px] resize-y", className)}
        {...props}
      />
    </Field>
  );
}

export function SelectField({
  label,
  className,
  ...props
}: ComponentProps<"select"> & { label: string }) {
  return (
    <Field label={label}>
      {/* Safari ignores padding and borders on a native select, so the arrow is drawn here. */}
      <span className="relative block">
        <select
          className={clsx(
            controlClassName,
            "cursor-pointer appearance-none pr-10 invalid:text-muted/70",
            className,
          )}
          {...props}
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </span>
    </Field>
  );
}

/** Checkbox drawn to match the form controls: white with a hairline border, ink when checked. */
export function Checkbox({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <span className={clsx("relative inline-flex size-[18px] shrink-0", className)}>
      <input
        type="checkbox"
        className="peer size-full cursor-pointer appearance-none rounded-[5px] border border-line-strong bg-surface transition-[background-color,border-color,box-shadow] checked:border-ink checked:bg-ink hover:border-ink/50 focus-visible:border-green-500 focus-visible:shadow-(--shadow-focus) focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-surface-soft"
        {...props}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="pointer-events-none absolute inset-0 m-auto size-3 text-surface opacity-0 transition-opacity peer-checked:opacity-100"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    </span>
  );
}

/** A checkbox with its words beside it; `hint` is a second, quieter line under them. */
export function CheckboxField({
  label,
  hint,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label
      className={clsx(
        "flex w-fit cursor-pointer gap-2 text-small text-body has-disabled:cursor-not-allowed",
        hint ? "items-start" : "items-center",
        className,
      )}
    >
      <Checkbox className={hint ? "mt-0.5" : undefined} {...props} />
      <span>
        {label}
        {hint ? <span className="block text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

export type StatusTone = "info" | "success" | "error";
export type Status = { tone: StatusTone; message: string } | null;

const toneClassName: Record<Exclude<StatusTone, "error">, string> = {
  info: "border-line bg-surface-soft text-muted",
  success: "border-green-500/30 bg-green-50 text-green-800",
};

/** How a form's action went; an error is said as everywhere else (ErrorNotice). */
export function StatusMessage({ status, className }: { status: Status; className?: string }) {
  if (!status?.message) {
    return null;
  }
  if (status.tone === "error") {
    return <ErrorNotice className={className}>{status.message}</ErrorNotice>;
  }
  return (
    <p
      role="status"
      className={clsx(
        "rounded-control border px-4 py-3 text-small",
        toneClassName[status.tone],
        className,
      )}
    >
      {status.message}
    </p>
  );
}
