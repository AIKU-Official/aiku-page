"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

/** The question before unsaved changes are lost, on closing an editor's panel or leaving a page's form. */
export function UnsavedDialog({
  leave,
  onStay,
  onLeave,
}: {
  leave: "닫기" | "이동";
  onStay: () => void;
  onLeave: () => void;
}) {
  return (
    <ConfirmDialog
      title={leave === "닫기" ? "저장하지 않고 닫으시겠습니까?" : "저장하지 않고 이동하시겠습니까?"}
      confirmLabel={leave}
      tone="danger"
      onCancel={onStay}
      onConfirm={onLeave}
    >
      변경한 내용이 저장되지 않습니다.
    </ConfirmDialog>
  );
}

/**
 * Asks before a page whose form has unsaved changes is left: by any link of the site, by a
 * button marked `data-leaves` (BackLink), and by closing or reloading the tab, where the
 * browser asks in its own words. The browser's own back button is not stopped.
 */
export function LeaveGuard({ unsaved }: { unsaved: boolean }) {
  const router = useRouter();
  const [pressed, setPressed] = useState<HTMLElement | null>(null);
  // The press that was answered 이동, let through the second time.
  const passing = useRef(false);

  useEffect(() => {
    if (!unsaved) return;
    const onClick = (event: MouseEvent) => {
      if (passing.current || event.button || event.metaKey || event.ctrlKey || event.shiftKey)
        return;
      const target = (event.target as Element).closest<HTMLElement>("a[href], [data-leaves]");
      if (!target) return;
      if (target instanceof HTMLAnchorElement) {
        const samePage =
          target.pathname === window.location.pathname && target.origin === window.location.origin;
        if (target.target === "_blank" || samePage) return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPressed(target);
    };
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // Before React's own listeners, so that the link does nothing until it is answered.
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [unsaved]);

  if (!pressed) return null;
  return (
    <UnsavedDialog
      leave="이동"
      onStay={() => setPressed(null)}
      onLeave={() => {
        setPressed(null);
        passing.current = true;
        // Pressed again, so that it does all it does; from a menu closed meanwhile, its address alone.
        if (pressed.isConnected) pressed.click();
        else if (pressed instanceof HTMLAnchorElement) router.push(pressed.pathname);
        passing.current = false;
      }}
    />
  );
}
