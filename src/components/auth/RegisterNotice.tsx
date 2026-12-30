import { ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

/** The way on for an account not yet linked to the roster: again when its request waits to be approved. */
const registerAction = (pending: boolean) => ({
  href: "/login/register",
  label: `회원 등록 ${pending ? "다시 하기" : "계속하기"}`,
});

/** Where such an account stands. */
export const registerStanding = (pending: boolean) =>
  pending
    ? "회원 등록 요청이 운영자의 승인을 기다리고 있습니다."
    : "아직 학회원 명단과 연결되지 않은 계정입니다.";

export function RegisterButton({ pending }: { pending: boolean }) {
  const { href, label } = registerAction(pending);
  return (
    <ButtonLink href={href} variant="dark" size="sm">
      {label}
    </ButtonLink>
  );
}

/** Told to an account not on the roster yet, where only members may go on; `children` is what that keeps it from. */
export function RegisterNotice({ pending, children }: { pending: boolean; children: string }) {
  return (
    <Notice action={registerAction(pending)}>{`${registerStanding(pending)} ${children}`}</Notice>
  );
}
