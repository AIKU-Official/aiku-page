import { afterEach, describe, expect, it, vi } from "vitest";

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

  it("signs a file to be shown, or saved under its own name", async () => {
    const shown = new URL(await openBucket(env).signRead("talks/abc/1-x-deck.pdf"));
    expect(shown.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(shown.searchParams.has("response-content-disposition")).toBe(false);
    const saved = new URL(await openBucket(env).signRead("talks/abc/1-x-deck.pdf", "deck.pdf"));
    expect(saved.searchParams.get("response-content-disposition")).toMatch(/^attachment/);
  });

  describe("stat", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("reads an object's size, and null when there is none", async () => {
      const fetch = vi.fn(async (request: Request) =>
        request.url.endsWith("/there.pdf")
          ? new Response(null, { status: 200, headers: { "content-length": "1234" } })
          : new Response(null, { status: 404 }),
      );
      vi.stubGlobal("fetch", fetch);
      const bucket = openBucket(env);
      expect(await bucket.stat("talks/abc/there.pdf")).toEqual({ bytes: 1234 });
      expect(await bucket.stat("talks/abc/gone.pdf")).toBeNull();
      expect(fetch.mock.calls[0][0].method).toBe("HEAD");
    });

    it("throws when the bucket fails", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { status: 403 })),
      );
      await expect(openBucket(env).stat("talks/abc/x.pdf")).rejects.toThrow(/403/);
    });
  });
});
