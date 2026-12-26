import { beforeEach, describe, expect, it, vi } from "vitest";

import { fileAccess, refuseFile } from "./access";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  pass: null as string | null,
  roster: {} as Record<string, string>,
  publicAvatars: [] as string[],
  admins: [] as string[],
}));

vi.mock("@/lib/auth/session", () => ({ filePassMember: async () => state.pass }));
vi.mock("@/lib/members/officers", () => ({
  isSiteAdmin: async (_: unknown, id: string) => state.admins.includes(id),
}));
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => ((filters[column] = value), query),
        maybeSingle: async () => {
          const id = String(filters.id);
          const found =
            table === "members"
              ? state.roster[id] && { grade: state.roster[id] }
              : filters.is_public === true &&
                state.publicAvatars.includes(String(filters.avatar_path)) && { member_id: "x" };
          return { data: found || null, error: null };
        },
      };
      return query;
    },
  }),
}));

const project = "projects/p1/1-x-a.png";
const talk = "talks/t1/1-x-a.pdf";
const avatar = "members/junior/1-x-me.png";

describe("fileAccess", () => {
  beforeEach(() => {
    state.pass = null;
    state.roster = { junior: "junior", other: "senior", ob: "ob" };
    state.publicAvatars = [];
    state.admins = [];
  });

  it("gives a visitor nothing but the picture of a public profile", async () => {
    for (const key of [project, talk, avatar]) expect(await fileAccess(key)).toBe("signed-out");
    state.publicAvatars = [avatar];
    expect(await fileAccess(avatar)).toBe("public");
  });

  it("gives members projects, and Dashboard members talks", async () => {
    state.pass = "junior";
    expect(await fileAccess(project)).toBe("member");
    expect(await fileAccess(talk)).toBe("member");
    state.pass = "ob";
    expect(await fileAccess(project)).toBe("member");
    expect(await fileAccess(talk)).toBe("refused");
  });

  it("keeps a private profile's picture to its member and the admins", async () => {
    state.pass = "junior";
    expect(await fileAccess(avatar)).toBe("member");
    state.pass = "other";
    expect(await fileAccess(avatar)).toBe("refused");
    state.admins = ["other"];
    expect(await fileAccess(avatar)).toBe("member");
  });

  it("takes the files from someone who left the roster", async () => {
    state.pass = "gone";
    expect(await fileAccess(project)).toBe("signed-out");
  });

  it("knows no other keys", async () => {
    state.pass = "junior";
    for (const key of ["", "backups/a/b.sql", "talks/t1/../../x.pdf", "projects/p1"])
      expect(await fileAccess(key)).toBe("not-found");
  });
});

describe("refuseFile", () => {
  const request = (dest: string) =>
    new Request("https://aiku.kr/download?path=talks%2Ft1%2Fa.pdf", {
      headers: { "sec-fetch-dest": dest },
    });

  it("sends a person to sign in and back, and just refuses a picture", () => {
    const sent = refuseFile(request("document"), "signed-out");
    expect(sent.status).toBe(302);
    expect(sent.headers.get("location")).toBe(
      `/login?next=${encodeURIComponent("/download?path=talks%2Ft1%2Fa.pdf")}`,
    );
    expect(refuseFile(request("image"), "signed-out").status).toBe(403);
    expect(refuseFile(request("document"), "refused").status).toBe(403);
    expect(refuseFile(request("document"), "not-found").status).toBe(404);
  });
});
