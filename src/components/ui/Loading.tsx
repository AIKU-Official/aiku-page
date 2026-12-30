import clsx from "clsx";

/** That something is being read, in a line of grey: "프로필을 불러오는 중입니다…". */
export function Loading({
  children = "불러오는 중입니다…",
  className,
}: {
  children?: string;
  className?: string;
}) {
  return (
    <p role="status" className={clsx("text-muted", className)}>
      {children}
    </p>
  );
}
