const STEPS = [
  {
    title: "둘러보기",
    body: "빈 영역을 끌어 이동하고, ⌘ 또는 Ctrl을 누른 채 스크롤하거나 오른쪽 위 +, − 로 확대·축소하고, 그 아래 마지막 버튼으로 캔버스를 크게 띄웁니다. 표를 끌면 위치를 변경할 수 있습니다.",
  },
  {
    title: "표 열기",
    body: "표를 누르면 행 목록이 열립니다. 값으로 찾고, 행을 눌러 수정하거나, 행 추가로 새 행을 만듭니다.",
  },
  {
    title: "수정",
    body: "변경한 내용은 즉시 저장되지 않고 대기 상태로 유지됩니다. 변경된 표에는 개수가 표시되고, ⌘Z로 실행 취소하거나 취소로 모두 폐기할 수 있습니다.",
  },
  {
    title: "DB 업데이트",
    body: "하단 도구 막대의 DB 업데이트를 누르면 대기 중인 내용이 일괄 반영됩니다. 하나라도 실패하면 전체가 반영되지 않으며, 반영한 내용은 아래 변경 기록에서 되돌릴 수 있습니다.",
  },
] as const;

/** How the canvas is used, in four steps over it. */
export function CanvasGuide() {
  return (
    <ol className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
      {STEPS.map((step, index) => (
        <li
          key={step.title}
          className="rounded-card border border-line bg-surface-soft px-4 py-3.5"
        >
          <p className="text-small font-semibold text-ink">
            <span className="mr-1.5 text-muted tabular-nums">{index + 1}</span>
            {step.title}
          </p>
          <p className="mt-1 text-small leading-relaxed text-muted">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}
