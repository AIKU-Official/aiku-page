import { describe, expect, it } from "vitest";

import { attachmentDisposition, openBucket } from "./bucket";

describe("attachmentDisposition", () => {
  it("keeps the Korean name and gives an ASCII fallback", () => {
    expect(attachmentDisposition("발표자료 NeRF.pdf")).toBe(
      `attachment; filename="_ NeRF.pdf"; filename*=UTF-8''%EB%B0%9C%ED%91%9C%EC%9E%90%EB%A3%8C%20NeRF.pdf`,
    );
    expect(attachmentDisposition('a"b.pdf')).toContain('filename="a_b.pdf"');
  });
});

describe("openBucket", () => {
  const env = {
    STORAGE_S3_ENDPOINT: "https://account.r2.cloudflarestorage.com",
    STORAGE_S3_ACCESS_KEY_ID: "id",
    STORAGE_S3_SECRET_ACCESS_KEY: "secret",
  };

  it("refuses to start without its settings", () => {
    expect(() => openBucket({})).toThrow(/STORAGE_S3_ENDPOINT/);
  });

  it("signs the type and size of an upload", async () => {
    const url = new URL(
      await openBucket(env).signUpload("talks/abc/1-x-deck.pdf", "application/pdf", 1234),
    );
    expect(url.pathname).toBe("/aiku-uploads/talks/abc/1-x-deck.pdf");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
  });
});
