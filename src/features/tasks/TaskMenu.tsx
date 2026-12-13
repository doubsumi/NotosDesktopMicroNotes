import { useEffect, useLayoutEffect, useRef } from "react";

export interface MenuPosition {
  x: number;
  y: number;
}

interface MenuAction {
  label: string;
  run: () => void;
}

export function TaskMenu({
  position,
  actions,
  onClose,
}: {
  position: MenuPosition;
  actions: MenuAction[];
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    element.style.left =
      Math.max(
        8,
        Math.min(position.x, window.innerWidth - element.offsetWidth - 8),
      ) + "px";
    element.style.top =
      Math.max(
        8,
        Math.min(position.y, window.innerHeight - element.offsetHeight - 8),
      ) + "px";
    element.querySelector("button")?.focus({ preventScroll: true });
  }, [position]);

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) onClose();
    }

    window.addEventListener("pointerdown", outside);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  return (
    <div
      className="task-menu"
      ref={menu}
      role="menu"
      aria-label="任务操作"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Tab") {
          if (event.key === "Escape") event.preventDefault();
          onClose();
          return;
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
          return;
        const buttons = [...event.currentTarget.querySelectorAll("button")];
        const index = buttons.indexOf(event.target as HTMLButtonElement);
        const offset = event.key === "ArrowUp" ? -1 : 1;
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? buttons.length - 1
              : (index + offset + buttons.length) % buttons.length;
        event.preventDefault();
        buttons[next]?.focus({ preventScroll: true });
      }}
    >
      {actions.map(({ label, run }) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            onClose();
            run();
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
