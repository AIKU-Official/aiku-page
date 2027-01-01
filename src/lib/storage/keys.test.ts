import { describe, expect, it } from "vitest";

import {
  asciiBaseName,
  createObjectKey,
  fileExtension,
  isObjectKey,
  isObjectKeyOf,
  objectKeyUploadedAt,
  uploadProblem,
} from "./keys";

describe("fileExtension", () => {
  it("returns the lower-cased extension", () => {
    expect(fileExtension("Deck.PPTX")).toBe(".pptx");
    expect(fileExtension("dir/a.b.png")).toBe(".png");
    expect(fileExtension("README")).toBe("");
    expect(fileExtension(".env")).toBe("");
  });
});

describe("asciiBaseName", () => {
  it("replaces non-ASCII runs like the legacy server", () => {
    expect(asciiBaseName("양자양자_Project_Conference_26_1.pptx")).toBe("_Project_Conference_26_1");
    expect(asciiBaseName("발표 자료 (최종).pdf")).toBe("file");
    expect(asciiBaseName("pareto retain.png")).toBe("pareto-retain");
  });
});

describe("createObjectKey", () => {
  it("builds a unique ASCII key inside the entity folder", () => {
    expect(createObjectKey("projects", "abc", "발표.PPTX", "a1b2c3", 1700000000000)).toBe(
      "projects/abc/1700000000000-a1b2c3-file.pptx",
    );
  });
});

describe("objectKeyUploadedAt", () => {
  it("reads the upload time from the key", () => {
    const key = createObjectKey("members", "abc", "photo.png", "a1b2c3", 1797754274592);
    expect(objectKeyUploadedAt(key)).toBe(1797754274592);
    expect(objectKeyUploadedAt("projects/abc/presentation02.pdf")).toBeNull();
    expect(objectKeyUploadedAt("projects/abc/17977-x.pdf")).toBeNull();
  });
});

describe("isObjectKeyOf", () => {
  it("accepts only direct children of the entity folder", () => {
    expect(isObjectKeyOf("projects/abc/1-x-deck.pptx", "projects", "abc")).toBe(true);
    expect(isObjectKeyOf("projects/other/1-x-deck.pptx", "projects", "abc")).toBe(false);
    expect(isObjectKeyOf("projects/abc/../other/x.png", "projects", "abc")).toBe(false);
    expect(isObjectKeyOf("members/abc/x.png", "projects", "abc")).toBe(false);
  });
});

describe("isObjectKey", () => {
  it("accepts the site's own keys only", () => {
    expect(isObjectKey("talks/0012c178-6288/1797699625108-19e6-deck.pdf")).toBe(true);
    expect(isObjectKey("members/abc/1-x-photo.png")).toBe(true);
    expect(isObjectKey("talks/abc/../../secret.pdf")).toBe(false);
    expect(isObjectKey("backups/abc/x.pdf")).toBe(false);
    expect(isObjectKey("talks/abc/sub/x.pdf")).toBe(false);
  });
});

describe("uploadProblem", () => {
  it("refuses another type or a file over its kind's limit", () => {
    expect(uploadProblem("deck.PDF", 1024, "presentation")).toBeNull();
    expect(uploadProblem("deck.pptx", 1024, "presentation")).toBe(
      "지원하지 않는 파일 형식입니다: .pptx (가능한 형식: PDF)",
    );
    expect(uploadProblem("photo.png", 11 * 1024 * 1024, "image")).toBe(
      "photo.png 파일 용량이 제한을 초과했습니다. (최대 10MB)",
    );
    expect(uploadProblem("README", 1, "image")).toContain("지원하지 않는 파일 형식입니다: README");
  });
});
