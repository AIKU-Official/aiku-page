import { describe, expect, it, vi } from "vitest";

import { Approvals } from "./approvals";
import { s256Challenge, sha256Hex } from "./codes";
import { type NewCode, OAuthBusyError, OAuthNotMemberError, type OAuthStore } from "./store";

vi.mock("server-only", () => ({}));
vi.mock("./settings", () => ({
  currentOrigin: async () => "https://aiku.kr",
  mcpResource: () => "https://mcp.aiku.kr/mcp",
}));

const CODE = "BCDF-GHJK";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

/** What a member is asked to approve, over a store that answers as each test sets it. */
const approvals = (store: Partial<OAuthStore>) => new Approvals("m1", store as OAuthStore);

describe("a device on /cli", () => {
  const waiting = { clientName: "AIKU CLI", deviceName: "노트북" };

  it("is found by its code, however typed", async () => {
    const deviceShow = vi.fn(async () => waiting);
    expect(await approvals({ deviceShow }).device("bcdf ghjk")).toEqual({
      userCode: CODE,
      ...waiting,
    });
    expect(deviceShow).toHaveBeenCalledWith("m1", sha256Hex(CODE));
  });

  it("is refused alike for a code that cannot be one and one nobody waits with", async () => {
    const deviceShow = vi.fn(async () => null);
    for (const typed of ["", "AEIO-UAEI", CODE]) {
      await expect(approvals({ deviceShow }).device(typed)).rejects.toThrow(
        "코드가 일치하지 않거나 만료되었습니다.",
      );
    }
    expect(deviceShow).toHaveBeenCalledOnce();
  });

  it("says why the database refused", async () => {
    const refusing = (error: Error) =>
      approvals({
        deviceShow: () => Promise.reject(error),
        deviceDecide: () => Promise.reject(error),
      });
    await expect(refusing(new OAuthBusyError()).device(CODE)).rejects.toThrow(
      "코드를 여러 번 잘못 입력했습니다.",
    );
    await expect(refusing(new OAuthNotMemberError()).decide(CODE, true)).rejects.toThrow(
      "일반 권한 이상의 학회원만",
    );
    await expect(refusing(new Error("down")).device(CODE)).rejects.toThrow("down");
  });

  it("cannot be answered twice", async () => {
    await expect(approvals({ deviceDecide: async () => false }).decide(CODE, true)).rejects.toThrow(
      "만료되었거나 이미 처리된 코드입니다.",
    );
  });
});

describe("an app on /oauth/authorize", () => {
  const params = {
    client_id: "mcp_x",
    redirect_uri: REDIRECT,
    response_type: "code",
    code_challenge: s256Challenge("v".repeat(43)),
    code_challenge_method: "S256",
    state: "s1",
  };
  const client = async (id: string) =>
    id === "mcp_x" ? { id, name: "Claude", redirectUris: [REDIRECT], device: false } : null;

  it("gets a code of which the database keeps only the hash", async () => {
    const createCode = vi.fn(async (_code: NewCode) => {});
    const to = new URL(await approvals({ client, createCode }).authorize(params));
    expect(to.origin + to.pathname).toBe(REDIRECT);
    expect(to.searchParams.get("state")).toBe("s1");
    expect(createCode.mock.calls[0][0]).toMatchObject({
      codeHash: sha256Hex(to.searchParams.get("code")!),
      clientId: "mcp_x",
      memberId: "m1",
    });
  });

  it("gets none when it is not registered or its request is at fault", async () => {
    const createCode = vi.fn(async (_code: NewCode) => {});
    const asked = approvals({ client, createCode });
    await expect(asked.authorize({ ...params, client_id: "nobody" })).rejects.toThrow(
      "등록되지 않은 앱의 요청입니다.",
    );
    const to = await asked.authorize({ ...params, code_challenge_method: "plain" });
    expect(new URL(to).searchParams.get("error")).toBe("invalid_request");
    expect(createCode).not.toHaveBeenCalled();
  });
});
