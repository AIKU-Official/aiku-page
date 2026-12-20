import "server-only";

import { headers } from "next/headers";

import { MCP_RESOURCE } from "./resource";

/** The MCP server's resource identifier (RFC 8707): AIKU_MCP_RESOURCE, else https://mcp.aiku.kr/mcp. */
export const mcpResource = () => process.env.AIKU_MCP_RESOURCE?.trim() || MCP_RESOURCE;

/**
 * The address a page or Server Action was reached at, as requestOrigin gives it
 * for a route: https://aiku.kr in production, localhost in development.
 */
export async function currentOrigin(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? "http";
  return `${proto}://${host}`;
}
