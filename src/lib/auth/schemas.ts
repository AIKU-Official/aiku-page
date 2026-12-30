import { z } from "zod";

import { LOGIN_ID_PATTERN, MIN_PASSWORD_LENGTH, normalizeLoginId } from "@/lib/auth/login-id";
import { required } from "@/lib/validation";

// Member sign-up ------------------------------------------------------------

/** Who a visitor says they are, checked against the roster. */
export const identitySchema = z.object({
  name: required("이름을 입력하세요.", 60),
  generation: required("기수를 선택하세요.", 40),
  studentId: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "학번 10자리를 숫자로 입력하세요."),
});
export type Identity = z.output<typeof identitySchema>;

/** Sign-up with AIKU's own ID and password, verified against the roster like any other. */
export const passwordSignupSchema = z.object({
  loginId: z
    .string()
    .transform(normalizeLoginId)
    .pipe(
      z
        .string()
        .regex(
          LOGIN_ID_PATTERN,
          "아이디는 영문 소문자, 숫자, . _ - 로 4~20자여야 하며 영문이나 숫자로 시작해야 합니다.",
        ),
    ),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.`)
    .max(72, "비밀번호는 72자 이하여야 합니다."),
  ...identitySchema.shape,
});
export type PasswordSignup = z.output<typeof passwordSignupSchema>;

/** Adds the account of `accountToken` to the member that `memberToken` is already verified as. */
export const linkAccountSchema = z.object({
  memberToken: z.string().min(1, "로그인이 필요합니다."),
  accountToken: z.string().min(1, "로그인이 필요합니다."),
});
