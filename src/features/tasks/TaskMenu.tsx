import { useText } from "../../app/i18n";
import { useEffect, useLayoutEffect, useRef } from "react";

export interface MenuPosition {
  x: number;
  y: number;
}

interface MenuAction {
  label: string;
  run: () => void;
  selected?: boolean;
}

export function TaskMenu({
  position,
  actions,
  onClose,
  label,
  anchor,
}: {
  position: MenuPosition;
  actions: MenuAction[];
  onClose: () => void;
  label?: string;
  anchor?: HTMLButtonElement;
}) {
  const t = useText();
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    element.style.left =
      Math.max(
        8,
        Math.min(
          anchor ? position.x - element.offsetWidth : position.x,
          window.innerWidth - element.offsetWidth - 8,
        ),
      ) + "px";
    element.style.top =
      Math.max(
        8,
        Math.min(position.y, window.innerHeight - element.offsetHeight - 8),
      ) + "px";
    const selected = element.querySelector<HTMLButtonElement>(
      '[aria-checked="true"]',
    );
    (selected ?? element.querySelector("button"))?.focus({
      preventScroll: true,
    });
  }, [anchor, position]);

  useEffect(() => {
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !anchor?.contains(target))
        onClose();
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
  }, [anchor, onClose]);

  return (
    <div
      className="task-menu"
      ref={menu}
      role="menu"
      aria-label={label ?? t("任务操作")}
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
      {actions.map(({ label, run, selected }) => (
        <button
          key={label}
          type="button"
          role={selected === undefined ? "menuitem" : "menuitemradio"}
          aria-checked={selected}
          tabIndex={-1}
          onClick={() => {
            onClose();
            run();
          }}
        >
          {label}
          {selected !== undefined && (
            <span aria-hidden="true" className="menu-selection">
              {selected ? "✓" : ""}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
