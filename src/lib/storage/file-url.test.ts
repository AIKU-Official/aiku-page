import { describe, expect, it } from "vitest";

import { isFileAddress, storageDownloadUrl, storageFileUrl } from "./file-url";

describe("file addresses", () => {
  it("are the site's own, never the bucket's", () => {
    expect(storageFileUrl("projects/abc/1-x-a.png")).toBe("/files/projects/abc/1-x-a.png");
    expect(storageDownloadUrl("talks/abc/1-x-a.pdf", "발표.pdf")).toBe(
      "/download?path=talks%2Fabc%2F1-x-a.pdf&name=%EB%B0%9C%ED%91%9C.pdf",
    );
  });

  it("are told from pages", () => {
    expect(isFileAddress(storageFileUrl("a/b/c.png"))).toBe(true);
    expect(isFileAddress(storageDownloadUrl("a/b/c.pdf"))).toBe(true);
    expect(isFileAddress("/dashboard")).toBe(false);
  });
});
