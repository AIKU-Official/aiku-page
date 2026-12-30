import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

import { Repository } from "@/lib/supabase/repository";

import {
  type CodeExchange,
  type DevicePoll,
  type DevicePolled,
  type Issued,
  type NewCode,
  type NewDevice,
  OAuthBusyError,
  type OAuthClient,
  OAuthNotMemberError,
  type OAuthStore,
  OAuthTakenError,
  type RefreshRequest,
  type TokenActor,
  type TokenHashes,
  type WaitingDevice,
} from "./store";

/** The data of an answer; the functions' own refusals as the errors the endpoints know. */
function check<T>({ data, error }: { data: T; error: PostgrestError | null }): T {
  if (!error) return data;
  if (error.message === "OAUTH_TOO_MANY") throw new OAuthBusyError();
  if (error.message === "OAUTH_NOT_A_MEMBER") throw new OAuthNotMemberError();
  if (error.code === "23505") throw new OAuthTakenError();
  throw new Error(`${error.code}: ${error.message}`);
}

// The generated types call every argument a string; the functions take null for "none".
const orNull = (value: string | null) => value as string;

/**
 * The OAuth state in the database, reached through the public.oauth_*
 * functions (service_role only; supabase/migrations/20261221000040_oauth.sql).
 * Every code and token passes as its SHA-256 hash.
 */
export class OAuthRepository extends Repository implements OAuthStore {
  async client(id: string): Promise<OAuthClient | null> {
    const rows = check(await this.db.rpc("oauth_client", { p_client_id: id }));
    const row = rows?.[0];
    return row
      ? { id: row.id, name: row.name, redirectUris: row.redirect_uris, device: row.device }
      : null;
  }

  async registerClient(id: string, name: string, redirectUris: string[]): Promise<void> {
    check(
      await this.db.rpc("oauth_register_client", {
        p_id: id,
        p_name: name,
        p_redirect_uris: redirectUris,
      }),
    );
  }

  async createCode(code: NewCode): Promise<void> {
    check(
      await this.db.rpc("oauth_create_code", {
        p_code_hash: code.codeHash,
        p_client_id: code.clientId,
        p_member: code.memberId,
        p_redirect_uri: code.redirectUri,
        p_code_challenge: code.codeChallenge,
        p_resource: orNull(code.resource),
      }),
    );
  }

  async exchangeCode(code: CodeExchange, tokens: TokenHashes): Promise<Issued> {
    const rows = check(
      await this.db.rpc("oauth_exchange_code", {
        p_code_hash: code.codeHash,
        p_client_id: code.clientId,
        p_redirect_uri: code.redirectUri,
        p_code_challenge: code.codeChallenge,
        p_resource: orNull(code.resource),
        p_access_hash: tokens.accessHash,
        p_refresh_hash: tokens.refreshHash,
      }),
    );
    return rows?.[0] ? { expiresIn: rows[0].expires_in } : null;
  }

  async startDevice(device: NewDevice): Promise<{ expiresIn: number; interval: number } | null> {
    const rows = check(
      await this.db.rpc("oauth_start_device", {
        p_device_code_hash: device.deviceCodeHash,
        p_user_code_hash: device.userCodeHash,
        p_client_id: device.clientId,
        p_device_name: orNull(device.deviceName),
        p_resource: orNull(device.resource),
      }),
    );
    const row = rows?.[0];
    return row ? { expiresIn: row.expires_in, interval: row.poll_interval } : null;
  }

  async pollDevice(device: DevicePoll, tokens: TokenHashes): Promise<DevicePolled> {
    const rows = check(
      await this.db.rpc("oauth_poll_device", {
        p_device_code_hash: device.deviceCodeHash,
        p_client_id: device.clientId,
        p_resource: orNull(device.resource),
        p_access_hash: tokens.accessHash,
        p_refresh_hash: tokens.refreshHash,
      }),
    );
    const row = rows?.[0];
    return {
      status: (row?.status ?? "invalid") as DevicePolled["status"],
      expiresIn: row?.expires_in,
    };
  }

  async refresh(token: RefreshRequest, tokens: TokenHashes): Promise<Issued> {
    const rows = check(
      await this.db.rpc("oauth_refresh", {
        p_refresh_hash: token.refreshHash,
        p_client_id: token.clientId,
        p_resource: orNull(token.resource),
        p_access_hash: tokens.accessHash,
        p_new_refresh_hash: tokens.refreshHash,
      }),
    );
    return rows?.[0] ? { expiresIn: rows[0].expires_in } : null;
  }

  async revoke(tokenHash: string): Promise<void> {
    check(await this.db.rpc("oauth_revoke", { p_token_hash: tokenHash }));
  }

  async deviceShow(memberId: string, userCodeHash: string): Promise<WaitingDevice | null> {
    const rows = check(
      await this.db.rpc("oauth_device_show", {
        p_member: memberId,
        p_user_code_hash: userCodeHash,
      }),
    );
    const row = rows?.[0];
    return row ? { clientName: row.client_name, deviceName: row.device_name } : null;
  }

  async deviceDecide(memberId: string, userCodeHash: string, approve: boolean): Promise<boolean> {
    const decided = check(
      await this.db.rpc("oauth_device_decide", {
        p_member: memberId,
        p_user_code_hash: userCodeHash,
        p_approve: approve,
      }),
    );
    return decided === true;
  }

  async tokenActor(accessHash: string): Promise<TokenActor | null> {
    const rows = check(await this.db.rpc("oauth_token_actor", { p_access_hash: accessHash }));
    const row = rows?.[0];
    return row
      ? {
          id: row.member_id,
          name: row.name,
          generation: row.generation,
          level: row.level,
          resource: row.resource,
        }
      : null;
  }
}
