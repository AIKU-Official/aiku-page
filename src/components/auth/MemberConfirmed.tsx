import { ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

/** Shown once an account is linked to a roster member. */
export function MemberConfirmed({ message }: { message: string }) {
  return (
    <Notice
      title={message}
      status
      actions={
        <>
          <ButtonLink href="/profile" variant="dark" size="sm">
            내 프로필 보기
          </ButtonLink>
          <ButtonLink href="/" variant="secondary" size="sm">
            홈으로
          </ButtonLink>
        </>
      }
    >
      이제 이 계정으로 로그인하면 AIKU 학회원으로 인식됩니다.
    </Notice>
  );
}
