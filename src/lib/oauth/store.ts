/**
 * What aiku.kr's OAuth server needs kept, apart from how: the database keeps it in production
 * (OAuthRepository), and a test in an object of its own.
 */

/** An app that may ask to be connected. */
export type OAuthClient = { id: string; name: string; redirectUris: string[]; device: boolean };
export type TokenHashes = { accessHash: string; refreshHash: string };
/** The member a token speaks for, and the resource it is good for. */
export type TokenActor = {
  id: string;
  name: string;
  generation: string;
  level: string;
  resource: string | null;
};
/** An authorization code for the client a member approved. */
export type NewCode = {
  codeHash: string;
  clientId: string;
  memberId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string | null;
};
/** The same code, brought back by the client. */
export type CodeExchange = Omit<NewCode, "memberId">;
/** A device that asks to be connected, by the code it polls with and the one a person types. */
export type NewDevice = {
  deviceCodeHash: string;
  userCodeHash: string;
  clientId: string;
  deviceName: string | null;
  resource: string | null;
};
export type DevicePoll = { deviceCodeHash: string; clientId: string; resource: string | null };
export type DevicePolled = {
  status: "pending" | "slow_down" | "expired" | "denied" | "approved" | "invalid";
  expiresIn?: number;
};
export type RefreshRequest = { refreshHash: string; clientId: string; resource: string | null };
/** For how long the tokens are good; null when they were not given. */
export type Issued = { expiresIn: number } | null;
/** A device waiting for a member's answer. */
export type WaitingDevice = { clientName: string; deviceName: string | null };

/** Where the clients, the codes and the tokens are kept; codes and tokens as their SHA-256 hashes. */
export interface OAuthStore {
  client(id: string): Promise<OAuthClient | null>;
  registerClient(id: string, name: string, redirectUris: string[]): Promise<void>;
  createCode(code: NewCode): Promise<void>;
  exchangeCode(code: CodeExchange, tokens: TokenHashes): Promise<Issued>;
  startDevice(device: NewDevice): Promise<{ expiresIn: number; interval: number } | null>;
  pollDevice(device: DevicePoll, tokens: TokenHashes): Promise<DevicePolled>;
  refresh(token: RefreshRequest, tokens: TokenHashes): Promise<Issued>;
  revoke(tokenHash: string): Promise<void>;
  deviceShow(memberId: string, userCodeHash: string): Promise<WaitingDevice | null>;
  deviceDecide(memberId: string, userCodeHash: string, approve: boolean): Promise<boolean>;
  tokenActor(accessHash: string): Promise<TokenActor | null>;
}

/** A throttle in the database said no (OAUTH_TOO_MANY). */
export class OAuthBusyError extends Error {}
/** The member is not on the roster (OAUTH_NOT_A_MEMBER). */
export class OAuthNotMemberError extends Error {}
/** A user code that is already waiting (a unique violation): draw another. */
export class OAuthTakenError extends Error {}
