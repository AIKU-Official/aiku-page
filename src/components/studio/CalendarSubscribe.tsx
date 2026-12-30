"use client";

import clsx from "clsx";
import { useState } from "react";

import { getMyCalendar } from "@/actions/studio";
import { Button, buttonClassName, ButtonLink } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { focusRingClassName } from "@/components/ui/fields";
import { Loading } from "@/components/ui/Loading";
import { RoundButton } from "@/components/ui/RoundButton";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { answerOf } from "@/lib/result";

/**
 * 캘린더 구독: the member's own calendar address and the ways to add it to
 * Google's or Apple's calendar, which then follows AIKU's by itself. The
 * address needs no sign-in, so it can be replaced if it got out.
 */
export function CalendarSubscribe() {
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [renewing, setRenewing] = useState(false);

  const load = async (renew = false) => {
    setError("");
    const result = await answerOf(
      currentAccessToken().then((token) => getMyCalendar(token, renew)),
    );
    if (result.ok) setPath(result.data);
    else setError(result.message);
  };
  const renew = async () => {
    setAsking(false);
    setRenewing(true);
    await load(true);
    setCopied(false);
    setRenewing(false);
  };

  const address = path && `${window.location.origin}${path}`;
  // Calendar apps open webcal:, and Google takes the same address in its link.
  const webcal = address?.replace(/^https?:/, "webcal:");
  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      setError("주소를 복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.");
    }
  };

  return (
    <>
      <RoundButton
        onClick={() => {
          setOpen(true);
          if (!path) void load();
        }}
      >
        캘린더 구독
      </RoundButton>
      {open && (
        <CenterPeek
          label="캘린더 구독"
          onClose={() => {
            setOpen(false);
            setCopied(false);
          }}
          blend="focus"
          expandable={false}
          width="max-w-[520px]"
          className="p-8 max-sm:p-5"
        >
          <div className="grid gap-6">
            <div className="grid gap-2">
              <h2 className="text-heading font-bold text-ink">캘린더 구독</h2>
              <p className="text-small leading-relaxed text-muted">
                AIKU 일정과 본인 발표일이 캘린더 앱에 표시되고, 일정이 변경되면 자동으로 반영됩니다.
                반영 시점은 앱에 따라 다르며 Google 캘린더는 하루 정도 소요될 수 있습니다.
              </p>
            </div>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            {address && webcal ? (
              <>
                <div className="grid grid-cols-2 gap-2 max-sm:grid-cols-1">
                  <ButtonLink
                    href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
                    variant="secondary"
                  >
                    Google 캘린더에 추가
                  </ButtonLink>
                  <a href={webcal} className={buttonClassName({ variant: "secondary" })}>
                    Apple 캘린더에 추가
                  </a>
                </div>
                <p className="-mt-3 text-label text-muted">
                  Google 캘린더는 PC에서 추가하면 휴대폰 앱에도 표시됩니다.
                </p>
                <div className="grid gap-2">
                  <label htmlFor="calendar-address" className="text-small font-semibold text-ink">
                    구독 주소
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="calendar-address"
                      readOnly
                      value={address}
                      onFocus={(event) => event.currentTarget.select()}
                      className={clsx(
                        "min-h-10 min-w-0 flex-1 rounded-control border border-line bg-surface-soft px-3 text-small text-body",
                        focusRingClassName,
                      )}
                    />
                    <Button
                      variant="dark"
                      size="sm"
                      fullWidthOnMobile={false}
                      onClick={() => void copy()}
                      disabled={renewing}
                    >
                      {copied ? "복사됨" : "복사"}
                    </Button>
                  </div>
                  <p className="text-label leading-relaxed text-muted">
                    로그인 없이 열리는 본인 전용 주소입니다. 다른 사람과 공유하지 마세요.{" "}
                    <button
                      type="button"
                      onClick={() => setAsking(true)}
                      disabled={renewing}
                      className="font-semibold text-body underline underline-offset-2 hover:text-ink"
                    >
                      {renewing ? "변경 중…" : "새 주소로 변경"}
                    </button>
                  </p>
                </div>
              </>
            ) : (
              !error && <Loading className="text-small">주소를 불러오는 중입니다…</Loading>
            )}
          </div>
        </CenterPeek>
      )}
      {asking && (
        <ConfirmDialog
          title="구독 주소를 변경하시겠습니까?"
          confirmLabel="변경"
          onConfirm={() => void renew()}
          onCancel={() => setAsking(false)}
        >
          현재 주소로 구독한 캘린더는 더 이상 갱신되지 않습니다. 새 주소로 다시 구독해야 합니다.
        </ConfirmDialog>
      )}
    </>
  );
}
