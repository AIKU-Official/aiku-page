"use client";

import { type FormEvent, useRef } from "react";

import { FieldPair } from "@/components/edit/EditFields";
import { LeaveGuard } from "@/components/edit/UnsavedDialog";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/fields";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { FOCUS_LIMITS } from "@/lib/profile/draft";
import { PROFILE_LIMITS } from "@/lib/profile/profile";
import type { ProfilePage } from "@/lib/profile/repository";

import { EditPanel } from "./EditPanel";
import { LoginMethods } from "./LoginMethods";
import { RowsEditor } from "./RowsEditor";
import { MAX_AVATAR_MB, useProfileDraft } from "./use-profile-draft";

/** The member's profile, field by field in the order the profile shows it. */
export function ProfileForm({ page }: { page: ProfilePage }) {
  const { draft, set, text, unsaved, avatarSrc, chooseAvatar, removeAvatar, save, status, task } =
    useProfileDraft(page.profile);
  const busy = task !== null;
  const fileInput = useRef<HTMLInputElement>(null);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save();
  };

  return (
    <form onSubmit={onSubmit} className="mx-auto grid w-full max-w-[760px] gap-5">
      <EditPanel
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
                onClick={removeAvatar}
              >
                사진 삭제
              </Button>
            ) : null}
          </div>
        </div>
      </EditPanel>

      <EditPanel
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
      </EditPanel>

      <EditPanel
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
      </EditPanel>

      <EditPanel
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
      </EditPanel>

      <EditPanel title="Interests" hint="관심 연구·공부 분야를 카드로 표시합니다.">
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
      </EditPanel>

      <EditPanel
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
      </EditPanel>

      <EditPanel
        title="Skills"
        hint="분류와 내용을 입력합니다. 내용은 여러 줄로 입력할 수 있습니다."
      >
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
      </EditPanel>

      <LoginMethods />

      <EditPanel title="공개 여부">
        <CheckboxField
          label="프로필 공개"
          hint="공개하면 Members 페이지에서 누구나 이 프로필을 볼 수 있습니다. 비공개로 전환하면 본인과 운영자만 볼 수 있습니다."
          checked={draft.isPublic}
          onChange={(event) => set("isPublic", event.target.checked)}
        />
      </EditPanel>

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
