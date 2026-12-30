"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { getLinkedLogins } from "@/actions/membership";
import { requestAvatarUpload, saveMyProfile, type ProfilePage } from "@/actions/profile";
import {
  CheckboxField,
  StatusMessage,
  TextAreaField,
  TextField,
  type Status,
} from "@/components/admin/ui";
import { RegisterNotice } from "@/components/auth/RegisterNotice";
import { FieldPair } from "@/components/edit/EditFields";
import { LeaveGuard } from "@/components/edit/UnsavedDialog";
import { useMyProfile } from "@/components/profile/useMyProfile";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { Loading } from "@/components/ui/Loading";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { refreshMemberAccount, useMemberAccount } from "@/lib/auth/member";
import { loginHref } from "@/lib/auth/return-to";
import { MAX_AVATAR_BYTES, PROFILE_LIMITS, type MemberProfile } from "@/lib/members/profile";
import { putUpload } from "@/lib/storage/keys";
import { storageFileUrl } from "@/lib/storage/file-url";
import { startLinking, type MemberAuthProvider } from "@/lib/supabase/auth-client";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";

function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 card p-7 max-sm:p-5">
      <div>
        <h2 className="text-subheading">{title}</h2>
        {hint ? <p className="mt-1 text-small text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

type Row = Record<string, string>;
type RowField<T extends Row> = { key: keyof T & string; label: string; multiline?: boolean };

/** A list of small records the member can add to, edit and remove. */
function RowsEditor<T extends Row>({
  rows,
  onChange,
  fields,
  empty,
  max,
  addLabel,
}: {
  rows: T[];
  onChange: (rows: T[]) => void;
  fields: RowField<T>[];
  empty: T;
  max: number;
  addLabel: string;
}) {
  const update = (index: number, key: string, value: string) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  return (
    <div className="grid gap-3">
      {rows.map((row, index) => (
        <div key={index} className="grid gap-3 rounded-control border border-soft-line p-4">
          {fields.map((field) =>
            field.multiline ? (
              <TextAreaField
                key={field.key}
                label={field.label}
                rows={3}
                className="min-h-24!"
                value={row[field.key]}
                onChange={(event) => update(index, field.key, event.target.value)}
              />
            ) : (
              <TextField
                key={field.key}
                label={field.label}
                value={row[field.key]}
                onChange={(event) => update(index, field.key, event.target.value)}
              />
            ),
          )}
          <div>
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
              className="cursor-pointer text-small font-medium text-danger underline-offset-4 hover:underline"
            >
              삭제
            </button>
          </div>
        </div>
      ))}
      {rows.length < max ? (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange([...rows, empty])}
          >
            {addLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const LOGIN_METHODS: { id: "email" | MemberAuthProvider; label: string }[] = [
  { id: "email", label: "AIKU 아이디" },
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
];

/** Which sign-in methods lead to this member, and a way to add Google or GitHub. */
function LoginMethods() {
  const [linked, setLinked] = useState<string[] | null>(null);
  const [linking, setLinking] = useState<MemberAuthProvider | null>(null);
  // Set by the callback page after an attempt to add a method.
  const [result] = useState(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("linked"),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await getLinkedLogins(await currentAccessToken());
      if (!cancelled) setLinked(response.ok ? response.data : []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const link = async (provider: MemberAuthProvider) => {
    setLinking(provider);
    const { error } = await startLinking(provider);
    if (error) setLinking(null);
  };

  return (
    <section id="logins" className="grid scroll-mt-24 gap-5 card p-7 max-sm:p-5">
      <div>
        <h2 className="text-subheading">로그인 방법</h2>
        <p className="mt-1 text-small text-muted">
          연결한 방법 중 어느 것으로 로그인해도 같은 계정과 프로필로 연결됩니다.
        </p>
      </div>
      <ul className="divide-y divide-soft-line border-y border-soft-line">
        {LOGIN_METHODS.map((method) => {
          const isLinked = linked?.includes(method.id);
          return (
            <li key={method.id} className="flex min-h-14 items-center justify-between gap-4 py-2">
              <span className="font-medium text-ink">{method.label}</span>
              {linked === null ? (
                <span className="text-small text-muted">확인 중…</span>
              ) : isLinked ? (
                <Pill tone="bg-green-100 text-green-800">연결됨</Pill>
              ) : method.id === "email" ? (
                <ButtonLink href="/login/signup" variant="secondary" size="sm">
                  아이디 만들기
                </ButtonLink>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={linking !== null}
                  onClick={() => link(method.id as MemberAuthProvider)}
                >
                  {linking === method.id ? "이동 중…" : "연결"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <StatusMessage
        status={
          result === "1"
            ? { tone: "success", message: "로그인 방법을 연결했습니다." }
            : result === "0"
              ? {
                  tone: "error",
                  message:
                    "연결하지 못했습니다. 그 계정이 이미 다른 학회원에게 연결되어 있을 수 있습니다.",
                }
              : null
        }
      />
    </section>
  );
}

const MAX_AVATAR_MB = Math.round(MAX_AVATAR_BYTES / 1024 / 1024);

type Draft = Omit<
  MemberProfile,
  "contactEmail" | "githubUrl" | "instagramUrl" | "linkedinUrl" | "websiteUrl" | "focus"
> & {
  contactEmail: string;
  githubUrl: string;
  instagramUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
  /** Pills while editing, and the keyword still being typed. */
  focus: KeywordDraft;
};

const FOCUS_LIMITS = { max: PROFILE_LIMITS.focus, length: PROFILE_LIMITS.keyword };

const toDraft = (profile: MemberProfile): Draft => ({
  ...profile,
  contactEmail: profile.contactEmail ?? "",
  githubUrl: profile.githubUrl ?? "",
  instagramUrl: profile.instagramUrl ?? "",
  linkedinUrl: profile.linkedinUrl ?? "",
  websiteUrl: profile.websiteUrl ?? "",
  focus: keywordDraft(profile.focus),
});

function EditorForm({ page }: { page: ProfilePage }) {
  const router = useRouter();
  const [saved] = useState<Draft>(() => toDraft(page.profile));
  const [draft, setDraft] = useState(saved);
  const unsaved = JSON.stringify(draft) !== JSON.stringify(saved);
  const [status, setStatus] = useState<Status>(null);
  // Which action is running; its button shows the progress and all are disabled meanwhile.
  const [task, setTask] = useState<"upload" | "save" | null>(null);
  const busy = task !== null;
  // Local preview of a picture chosen in this visit.
  const [preview, setPreview] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const text = (
    key:
      | "headline"
      | "tagline"
      | "bio"
      | "contactEmail"
      | "githubUrl"
      | "instagramUrl"
      | "linkedinUrl"
      | "websiteUrl",
  ) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  });

  const chooseAvatar = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      setStatus({
        tone: "error",
        message: `사진 용량이 제한을 초과했습니다. (최대 ${MAX_AVATAR_MB}MB)`,
      });
      return;
    }
    setTask("upload");
    setStatus(null);
    const request = await requestAvatarUpload({
      accessToken: await currentAccessToken(),
      name: file.name,
      size: file.size,
    });
    if (!request.ok) {
      setTask(null);
      setStatus({ tone: "error", message: request.message });
      return;
    }
    const uploaded = await putUpload(request.data, file).then(
      () => true,
      () => false,
    );
    setTask(null);
    if (!uploaded) {
      setStatus({ tone: "error", message: "사진을 업로드하지 못했습니다. 다시 시도해 주세요." });
      return;
    }
    set("avatarPath", request.data.path);
    setPreview(URL.createObjectURL(file));
    setStatus({ tone: "info", message: "사진을 업로드했습니다. 저장해야 반영됩니다." });
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTask("save");
    setStatus(null);
    const result = await saveMyProfile({
      ...draft,
      accessToken: await currentAccessToken(),
      focus: draftKeywords(draft.focus, FOCUS_LIMITS),
    });
    if (!result.ok) {
      setTask(null);
      setStatus({ tone: "error", message: result.message });
      return;
    }
    // The header picture follows the profile picture.
    await refreshMemberAccount();
    router.push("/profile");
  };

  const avatarSrc = preview ?? (draft.avatarPath ? storageFileUrl(draft.avatarPath) : null);

  return (
    <form onSubmit={onSubmit} className="mx-auto grid w-full max-w-[760px] gap-5">
      <Panel
        title="프로필 사진"
        hint={`PNG, JPG, WEBP, GIF · 최대 ${MAX_AVATAR_MB}MB. 원형으로 표시됩니다. 업로드하지 않으면 기본 이미지가 표시됩니다.`}
      >
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={page.subject.name} src={avatarSrc} className="size-24 text-[2rem]" />
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              aria-label="프로필 사진 파일"
              onChange={(event) => {
                void chooseAvatar(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              {task === "upload" ? "업로드 중…" : "사진 선택"}
            </Button>
            {draft.avatarPath ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => {
                  set("avatarPath", null);
                  setPreview(null);
                }}
              >
                사진 삭제
              </Button>
            ) : null}
          </div>
        </div>
      </Panel>

      <Panel
        title="소개"
        hint={`이름, 기수, 학과, 등급은 학회 명단(${page.subject.generation} ${page.subject.name})에서 가져오며 이 페이지에서 변경할 수 없습니다.`}
      >
        <TextAreaField
          label="한 줄 소개"
          rows={2}
          className="min-h-[4.5rem]!"
          maxLength={120}
          placeholder={"예: Research Intern, Vision & AI Lab\nKorea University"}
          {...text("headline")}
        />
        <TextField
          label="부가 정보"
          maxLength={120}
          placeholder="예: 컴퓨터학과 3학년 · Seoul"
          {...text("tagline")}
        />
        <TextAreaField
          label="About"
          rows={5}
          maxLength={1200}
          placeholder="학습 분야와 관심사를 입력해 주세요."
          {...text("bio")}
        />
      </Panel>

      <Panel
        title="링크"
        hint="아이디만 입력해도 됩니다. 입력한 항목만 프로필에 아이콘으로 표시됩니다."
      >
        <TextField
          label="공개 이메일"
          type="email"
          maxLength={200}
          placeholder="name@example.com"
          {...text("contactEmail")}
        />
        <FieldPair stack>
          <TextField
            label="GitHub"
            maxLength={300}
            placeholder="아이디 또는 주소"
            {...text("githubUrl")}
          />
          <TextField
            label="Instagram"
            maxLength={300}
            placeholder="@아이디 또는 주소"
            {...text("instagramUrl")}
          />
          <TextField
            label="LinkedIn"
            maxLength={300}
            placeholder="아이디 또는 주소"
            {...text("linkedinUrl")}
          />
          <TextField
            label="웹사이트"
            maxLength={300}
            placeholder="https://"
            {...text("websiteUrl")}
          />
        </FieldPair>
      </Panel>

      <Panel
        title="Focus"
        hint={`관심 키워드를 쉼표나 Enter로 하나씩, ${PROFILE_LIMITS.focus}개까지 입력해 주세요.`}
      >
        <KeywordInput
          label="키워드"
          value={draft.focus}
          onChange={(focus) => set("focus", focus)}
          limits={FOCUS_LIMITS}
          placeholder="예: Diffusion, Computer vision, World models"
        />
      </Panel>

      <Panel title="Interests" hint="관심 연구·공부 분야를 카드로 표시합니다.">
        <RowsEditor
          rows={draft.interests}
          onChange={(rows) => set("interests", rows)}
          fields={[
            { key: "title", label: "제목" },
            { key: "description", label: "설명", multiline: true },
          ]}
          empty={{ title: "", description: "" }}
          max={PROFILE_LIMITS.interests}
          addLabel="관심 분야 추가"
        />
      </Panel>

      <Panel
        title="Experience"
        hint="경력, 학력, 수상, 참여한 프로젝트와 스터디를 최근 순으로 입력해 주세요."
      >
        <RowsEditor
          rows={draft.experience}
          onChange={(rows) => set("experience", rows)}
          fields={[
            { key: "period", label: "기간" },
            { key: "title", label: "제목" },
            { key: "organization", label: "소속 · 설명" },
          ]}
          empty={{ period: "", title: "", organization: "" }}
          max={PROFILE_LIMITS.experience}
          addLabel="항목 추가"
        />
      </Panel>

      <Panel title="Skills" hint="분류와 내용을 입력합니다. 내용은 여러 줄로 입력할 수 있습니다.">
        <RowsEditor
          rows={draft.skills}
          onChange={(rows) => set("skills", rows)}
          fields={[
            { key: "label", label: "분류" },
            { key: "items", label: "내용", multiline: true },
          ]}
          empty={{ label: "", items: "" }}
          max={PROFILE_LIMITS.skills}
          addLabel="분류 추가"
        />
      </Panel>

      <LoginMethods />

      <Panel title="공개 여부">
        <CheckboxField
          label="프로필 공개"
          hint="공개하면 Members 페이지에서 누구나 이 프로필을 볼 수 있습니다. 비공개로 전환하면 본인과 운영자만 볼 수 있습니다."
          checked={draft.isPublic}
          onChange={(event) => set("isPublic", event.target.checked)}
        />
      </Panel>

      <StatusMessage status={status} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="dark" disabled={busy}>
          {task === "save" ? "저장 중…" : "저장"}
        </Button>
        <ButtonLink href="/profile" variant="secondary">
          취소
        </ButtonLink>
      </div>
      <LeaveGuard unsaved={unsaved} />
    </form>
  );
}

/** Edit form for the signed-in member's own profile. */
export function ProfileEditor() {
  const account = useMemberAccount({ eager: true });
  const [state] = useMyProfile(account);

  if (account === undefined || (account?.member && state.status === "loading")) {
    return <Loading>프로필을 불러오는 중입니다…</Loading>;
  }
  if (!account) {
    return (
      <Notice action={{ href: loginHref("/profile/edit"), label: "로그인" }}>
        학회원으로 확인된 계정만 프로필을 수정할 수 있습니다.
      </Notice>
    );
  }
  if (!account.member) {
    return (
      <RegisterNotice pending={account.pending}>
        학회원으로 확인된 계정만 프로필을 수정할 수 있습니다.
      </RegisterNotice>
    );
  }
  if (state.status === "error") return <ErrorNotice>{state.message}</ErrorNotice>;
  if (state.status !== "ready") return null;
  return <EditorForm page={state.data} />;
}
