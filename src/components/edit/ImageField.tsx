"use client";

import { useRef } from "react";

import { fieldLabelClassName } from "@/components/ui/fields";
import { CloseIcon, PlusIcon } from "@/components/ui/icons";
import { storageFileUrl } from "@/lib/storage/file-url";
import { IMAGE_EXTENSIONS, uploadProblem } from "@/lib/storage/keys";

/** A picture picked and not up yet, with an address to show it by. */
export type PickedImage = { file: File; url: string };

/** A form's pictures: the saved ones less those taken off (`drop`), and the ones picked, which go up when it is saved. */
export function ImageField({
  label,
  saved,
  drop,
  added,
  onChange,
  onError,
}: {
  label: string;
  /** Object keys. */
  saved: string[];
  drop: string[];
  added: PickedImage[];
  onChange: (change: { drop?: string[]; added?: PickedImage[] }) => void;
  onError: (message: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const shown = [
    ...saved
      .filter((path) => !drop.includes(path))
      .map((path) => ({
        key: path,
        url: storageFileUrl(path),
        remove: () => onChange({ drop: [...drop, path] }),
      })),
    ...added.map((image) => ({
      key: image.url,
      url: image.url,
      remove: () => {
        URL.revokeObjectURL(image.url);
        onChange({ added: added.filter((other) => other !== image) });
      },
    })),
  ];
  const pick = (files: File[]) => {
    onError(null);
    for (const file of files) {
      const problem = uploadProblem(file.name, file.size, "image");
      if (problem) return onError(problem);
    }
    onChange({
      added: [...added, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))],
    });
  };

  return (
    <div className="grid gap-2">
      <span className={fieldLabelClassName}>{label}</span>
      <ul className="flex flex-wrap gap-2">
        {shown.map((image, i) => (
          <li key={image.key} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file, or one not up yet */}
            <img
              src={image.url}
              alt={`사진 ${i + 1}`}
              className="size-24 rounded-control border border-line object-cover"
            />
            <button
              type="button"
              aria-label={`사진 ${i + 1} 제외`}
              title="제외"
              onClick={image.remove}
              className="absolute -top-1.5 -right-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-muted hover:text-ink"
            >
              <CloseIcon className="size-3" />
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            aria-label="사진 추가"
            title="사진 추가"
            onClick={() => input.current?.click()}
            className="inline-flex size-24 cursor-pointer items-center justify-center rounded-control border border-dashed border-line-strong text-muted transition-colors hover:border-ink/40 hover:text-ink"
          >
            <PlusIcon className="size-5" />
          </button>
        </li>
      </ul>
      <input
        ref={input}
        type="file"
        accept={IMAGE_EXTENSIONS.join(",")}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label={`${label} 파일`}
        onChange={(event) => {
          pick([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
