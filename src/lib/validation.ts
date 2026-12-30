import { z } from "zod";

// Input schemas for the admin Server Actions. Messages reuse the legacy
// server's Korean wording. Empty optional fields arrive as "" and become null.

export const text = (max: number) => z.string().trim().max(max, `${max}자 이하로 입력하세요.`);

export const required = (message: string, max = 200) => text(max).min(1, message);

export const idSchema = z.uuid("대상을 찾을 수 없습니다.");

/** Keeps the rows a member actually filled in. */
export const filled = <T extends Record<string, string>>(rows: T[]) =>
  rows.filter((row) => Object.values(row).some((value) => value !== ""));

// Session pages (Dashboard) ----------------------------------------------------

export const memberToken = z.string().min(1, "로그인이 필요합니다.");
