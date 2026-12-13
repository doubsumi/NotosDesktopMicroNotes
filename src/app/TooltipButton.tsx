import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";
import { createPortal } from "react-dom";

type TooltipButtonProps = ComponentPropsWithoutRef<"button"> & {
  tooltip: string;
};

export function TooltipButton({
  tooltip,
  onClick,
  onDragStart,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  "aria-describedby": describedBy,
  ...props
}: TooltipButtonProps) {
  const anchor = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);
  const [visible, setVisible] = useState(false);
  const id = useId();

  function cancelTimer() {
    window.clearTimeout(timer.current);
  }

  function show() {
    cancelTimer();
    timer.current = window.setTimeout(() => setVisible(true), 350);
  }

  function hide() {
    cancelTimer();
    setVisible(false);
  }

  function leave() {
    cancelTimer();
    if (anchor.current?.matches(":focus-visible")) return;
    timer.current = window.setTimeout(() => setVisible(false), 110);
  }

  useEffect(() => cancelTimer, []);

  useLayoutEffect(() => {
    if (!visible || props.disabled || !anchor.current || !bubble.current)
      return;
    const target = anchor.current.getBoundingClientRect();
    const tip = bubble.current;
    const inset = 8;
    const gap = 6;
    const fitsAbove = target.top - gap - tip.offsetHeight >= inset;
    const left = Math.min(
      window.innerWidth - tip.offsetWidth - inset,
      target.left + (target.width - tip.offsetWidth) / 2,
    );
    const top = fitsAbove
      ? target.top - tip.offsetHeight - gap
      : target.bottom + gap;
    tip.style.left = Math.max(inset, left) + "px";
    tip.style.top =
      Math.max(
        inset,
        Math.min(top, window.innerHeight - tip.offsetHeight - inset),
      ) + "px";
  }, [visible, props.disabled, tooltip]);

  useEffect(() => {
    if (!visible) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      hide();
    }
    document.addEventListener("keydown", escape);
    window.addEventListener("blur", hide);
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("keydown", escape);
      window.removeEventListener("blur", hide);
      window.removeEventListener("resize", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, [visible]);

  const showTooltip = visible && !props.disabled;
  return (
    <>
      <button
        {...props}
        ref={anchor}
        aria-describedby={
          showTooltip
            ? [describedBy, id].filter(Boolean).join(" ")
            : describedBy
        }
        onPointerEnter={(event) => {
          onPointerEnter?.(event);
          if (event.pointerType !== "touch" && !props.disabled) show();
        }}
        onPointerLeave={(event) => {
          onPointerLeave?.(event);
          leave();
        }}
        onFocus={(event) => {
          onFocus?.(event);
          if (event.currentTarget.matches(":focus-visible")) show();
        }}
        onBlur={(event) => {
          onBlur?.(event);
          hide();
        }}
        onClick={(event) => {
          hide();
          onClick?.(event);
        }}
        onDragStart={(event) => {
          hide();
          onDragStart?.(event);
        }}
      />
      {showTooltip &&
        createPortal(
          <div
            ref={bubble}
            id={id}
            role="tooltip"
            className="tooltip"
            onPointerEnter={cancelTimer}
            onPointerLeave={leave}
          >
            {tooltip}
          </div>,
          anchor.current?.closest("dialog[open]") ?? document.body,
        )}
    </>
  );
}
