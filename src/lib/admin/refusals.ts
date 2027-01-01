/** What the database says when it refuses a change of the canvas, in words for the admin who made it. */
const REFUSALS: { match: RegExp; message: (detail: string) => string }[] = [
  {
    match: /ADMIN_ROW_NOT_FOUND/,
    message: () => "편집 중 변경되었거나 삭제된 행이 있습니다. 새로고침한 후 다시 시도해 주세요.",
  },
  { match: /ADMIN_TABLE_NOT_ALLOWED/, message: () => "이 표는 직접 수정할 수 없습니다." },
  {
    match: /violates foreign key constraint/,
    message: (d) => `다른 표가 이 행을 가리키고 있거나, 가리키는 행이 없습니다. (${d})`,
  },
  { match: /duplicate key value/, message: (d) => `같은 값을 가진 행이 이미 있습니다. (${d})` },
  {
    match: /null value in column "([^"]+)"/,
    message: (d) => `필수 칸이 비어 있습니다: ${/column "([^"]+)"/.exec(d)?.[1] ?? ""}`,
  },
  { match: /violates check constraint/, message: (d) => `허용되지 않는 값이 있습니다. (${d})` },
  {
    match: /invalid input syntax|invalid input value/,
    message: (d) => `값의 형식이 맞지 않습니다. (${d})`,
  },
  {
    match: /ADMIN_REVERT_STALE/,
    message: () => "이후 다시 변경된 행이 있어 되돌릴 수 없습니다. 그 변경을 먼저 되돌리세요.",
  },
  {
    match: /relation "[^"]+" does not exist/,
    message: () => "이후 폐지된 항목의 변경이 포함되어 있어 되돌릴 수 없습니다.",
  },
  { match: /ADMIN_ALREADY_REVERTED/, message: () => "이미 되돌린 변경입니다." },
  {
    match: /SESSION_NUMBER_REQUIRED/,
    message: () =>
      "DeepIntoDeep, Momentum, Seminar에는 번호가 있는 회차(12회)만 입력할 수 있습니다. OT나 개강총회 같은 행사는 Networking Day의 일정으로 등록해 주세요.",
  },
  {
    match: /OFFICIAL_DAY_FIXED/,
    message: () =>
      "공식 일정은 추가하거나 삭제할 수 없으며, 기준 일정(follows)과 일수(days_after)만 변경할 수 있습니다.",
  },
  {
    match: /SEASON_NAME_FORMAT/,
    message: () =>
      "시즌 이름은 26-1, 26-여름, 26-2, 26-겨울 형식으로 입력해 주세요. 2026-S, 26-W 형식도 사용할 수 있습니다.",
  },
];

/** The words for a refusal, or null for an error that is not one. */
export function refusalWords(error: { message: string; details?: string | null }): string | null {
  const detail = [error.message, error.details].filter(Boolean).join(" ");
  return REFUSALS.find(({ match }) => match.test(detail))?.message(detail) ?? null;
}
