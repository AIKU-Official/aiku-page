"use client";

import { useState } from "react";

import { addMyTalk } from "@/actions/session-talks";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { answerOf } from "@/lib/result";
import { talksOpen } from "@/lib/studio/session-page";
import type { ProgramSession } from "@/lib/studio/types";

import { TrackChip } from "./TrackPicker";

/**
 * For a member who gives no talk here, while talks are taken: adding
 * themselves as a presenter, asked once more since a presenter's talk is not
 * deleted here. In a run with tracks the talk goes in a track, the one shown
 * (`track`) unless they pick another in the question. The talk then gets its
 * own row, with its form.
 */
export function AddTalk({
  session,
  track,
  now,
  onChange,
  onAdded,
}: {
  session: ProgramSession;
  track: string | null;
  now: string;
  onChange: (session: ProgramSession) => void;
  onAdded: (talkId: string | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The track the talk goes in, asked in the question; null in a run without tracks.
  const [into, setInto] = useState<string | null>(null);

  if (session.talks.some((talk) => talk.mine) || !talksOpen(session, now)) return null;

  const ask = () => {
    setInto(track ?? session.tracks[0]?.id ?? null);
    setConfirming(true);
  };

  const add = async () => {
    setAdding(true);
    setError(null);
    const result = await answerOf(
      currentAccessToken().then((accessToken) =>
        addMyTalk({ accessToken, sessionId: session.id, trackId: into }),
      ),
    );
    setAdding(false);
    if (result.ok) {
      onAdded(result.data.talks.find((talk) => talk.mine)?.id ?? null);
      onChange(result.data);
    } else setError(result.message);
  };

  return (
    <section className="grid gap-3 border-t border-soft-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-small text-muted">
          이 회차에 발표하는 경우 발표자로 본인을 추가하고 제목, 키워드, 발표자료(PDF)를 입력해
          주세요.
        </p>
        <Button type="button" variant="secondary" size="sm" disabled={adding} onClick={ask}>
          {adding ? "추가 중…" : "내 발표 추가"}
        </Button>
      </div>
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      {confirming ? (
        <ConfirmDialog
          title="이 회차의 발표자로 본인을 추가하시겠습니까?"
          confirmLabel="발표자로 추가"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void add();
          }}
        >
          발표 목록에 본인 이름이 등록되며, 제목과 키워드, 발표자료를 입력할 수 있습니다. 잘못
          추가한 경우 운영자에게 문의해 주세요.
          {session.tracks.length ? (
            <span className="mt-4 grid gap-2">
              <span className="text-small font-semibold text-ink">발표할 트랙</span>
              <span role="group" aria-label="발표할 트랙" className="flex flex-wrap gap-2">
                {session.tracks.map((row) => (
                  <TrackChip
                    key={row.id}
                    track={row}
                    chosen={into === row.id}
                    onChoose={() => setInto(row.id)}
                  />
                ))}
              </span>
            </span>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
