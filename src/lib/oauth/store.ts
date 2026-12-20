import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin-client";

import { OAuthBusyError, OAuthNotMemberError, type OAuthStore, OAuthTakenError } from "./endpoints";

/**
 * The OAuth state in the database, reached through the public.oauth_*
 * functions (service_role only; supabase/migrations/20261221000040_oauth.sql).
 * Every code and token passes as its SHA-256 hash.
 */

function check<T>({ data, error }: { data: T; error: PostgrestError | null }): T {
  if (!error) return data;
  if (error.message === "OAUTH_TOO_MANY") throw new OAuthBusyError();
  if (error.message === "OAUTH_NOT_A_MEMBER") throw new OAuthNotMemberError();
  if (error.code === "23505") throw new OAuthTakenError();
  throw new Error(`${error.code}: ${error.message}`);
}

// The generated types call every argument a string; the functions take null for "none".
const orNull = (value: string | null) => value as string;

export function oauthStore(): OAuthStore {
  const db = createAdminClient();
  return {
    async client(id) {
      const rows = check(await db.rpc("oauth_client", { p_client_id: id }));
      const row = rows?.[0];
      return row
        ? { id: row.id, name: row.name, redirectUris: row.redirect_uris, device: row.device }
        : null;
    },
    async registerClient(id, name, redirectUris) {
      check(
        await db.rpc("oauth_register_client", {
          p_id: id,
          p_name: name,
          p_redirect_uris: redirectUris,
        }),
      );
    },
    async createCode({ codeHash, clientId, memberId, redirectUri, codeChallenge, resource }) {
      check(
        await db.rpc("oauth_create_code", {
          p_code_hash: codeHash,
          p_client_id: clientId,
          p_member: memberId,
          p_redirect_uri: redirectUri,
          p_code_challenge: codeChallenge,
          p_resource: orNull(resource),
        }),
      );
    },
    async exchangeCode({ codeHash, clientId, redirectUri, codeChallenge, resource }, tokens) {
      const rows = check(
        await db.rpc("oauth_exchange_code", {
          p_code_hash: codeHash,
          p_client_id: clientId,
          p_redirect_uri: redirectUri,
          p_code_challenge: codeChallenge,
          p_resource: orNull(resource),
          p_access_hash: tokens.accessHash,
          p_refresh_hash: tokens.refreshHash,
        }),
      );
      return rows?.[0] ? { expiresIn: rows[0].expires_in } : null;
    },
    async startDevice({ deviceCodeHash, userCodeHash, clientId, deviceName, resource }) {
      const rows = check(
        await db.rpc("oauth_start_device", {
          p_device_code_hash: deviceCodeHash,
          p_user_code_hash: userCodeHash,
          p_client_id: clientId,
          p_device_name: orNull(deviceName),
          p_resource: orNull(resource),
        }),
      );
      const row = rows?.[0];
      return row ? { expiresIn: row.expires_in, interval: row.poll_interval } : null;
    },
    async pollDevice({ deviceCodeHash, clientId, resource }, tokens) {
      const rows = check(
        await db.rpc("oauth_poll_device", {
          p_device_code_hash: deviceCodeHash,
          p_client_id: clientId,
          p_resource: orNull(resource),
          p_access_hash: tokens.accessHash,
          p_refresh_hash: tokens.refreshHash,
        }),
      );
      const row = rows?.[0];
      return { status: (row?.status ?? "invalid") as DevicePollStatus, expiresIn: row?.expires_in };
    },
    async refresh({ refreshHash, clientId, resource }, tokens) {
      const rows = check(
        await db.rpc("oauth_refresh", {
          p_refresh_hash: refreshHash,
          p_client_id: clientId,
          p_resource: orNull(resource),
          p_access_hash: tokens.accessHash,
          p_new_refresh_hash: tokens.refreshHash,
        }),
      );
      return rows?.[0] ? { expiresIn: rows[0].expires_in } : null;
    },
    async revoke(tokenHash) {
      check(await db.rpc("oauth_revoke", { p_token_hash: tokenHash }));
    },
    async deviceShow(memberId, userCodeHash) {
      const rows = check(
        await db.rpc("oauth_device_show", { p_member: memberId, p_user_code_hash: userCodeHash }),
      );
      const row = rows?.[0];
      return row ? { clientName: row.client_name, deviceName: row.device_name } : null;
    },
    async deviceDecide(memberId, userCodeHash, approve) {
      const decided = check(
        await db.rpc("oauth_device_decide", {
          p_member: memberId,
          p_user_code_hash: userCodeHash,
          p_approve: approve,
        }),
      );
      return decided === true;
    },
    async tokenActor(accessHash) {
      const rows = check(await db.rpc("oauth_token_actor", { p_access_hash: accessHash }));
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
    },
  };
}

type DevicePollStatus = Awaited<ReturnType<OAuthStore["pollDevice"]>>["status"];
