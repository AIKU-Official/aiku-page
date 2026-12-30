"use client";

import { Button } from "@/components/ui/Button";
import { TextAreaField, TextField } from "@/components/ui/fields";

type Row = Record<string, string>;
type RowField<T extends Row> = { key: keyof T & string; label: string; multiline?: boolean };

/** A list of small records the member can add to, edit and remove. */
export function RowsEditor<T extends Row>({
  rows,
  onChange,
  fields,
  empty,
  max,
  addLabel,
}: {
  rows: T[];
  onChange: (rows: T[]) => void;
  fields: RowField<T>[];
  empty: T;
  max: number;
  addLabel: string;
}) {
  const update = (index: number, key: string, value: string) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  return (
    <div className="grid gap-3">
      {rows.map((row, index) => (
        <div key={index} className="grid gap-3 rounded-control border border-soft-line p-4">
          {fields.map((field) =>
            field.multiline ? (
              <TextAreaField
                key={field.key}
                label={field.label}
                rows={3}
                className="min-h-24!"
                value={row[field.key]}
                onChange={(event) => update(index, field.key, event.target.value)}
              />
            ) : (
              <TextField
                key={field.key}
                label={field.label}
                value={row[field.key]}
                onChange={(event) => update(index, field.key, event.target.value)}
              />
            ),
          )}
          <div>
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
              className="cursor-pointer text-small font-medium text-danger underline-offset-4 hover:underline"
            >
              삭제
            </button>
          </div>
        </div>
      ))}
      {rows.length < max ? (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange([...rows, empty])}
          >
            {addLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
