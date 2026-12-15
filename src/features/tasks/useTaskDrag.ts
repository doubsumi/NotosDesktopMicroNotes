import {
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

export type MoveTask = (
  id: string,
  targetId: string,
  after: boolean,
) => Promise<void>;

interface DragRow {
  element: HTMLElement;
  id: string;
  box: DOMRect;
}

interface TaskDrag {
  source: DragRow;
  rows: DragRow[];
  target: DragRow;
  pointer: number;
  startY: number;
  currentY: number;
  scroller: HTMLElement;
  startScroll: number;
  maxScroll: number;
  gap: number;
  dragging: boolean;
  settling: boolean;
  frame: number;
}

export function useTaskDrag(
  onMove: MoveTask,
  onActivate?: (id: string) => void,
) {
  const active = useRef<TaskDrag | null>(null);

  function reset() {
    const drag = active.current;
    if (!drag) return;
    active.current = null;
    cancelAnimationFrame(drag.frame);
    delete drag.scroller.dataset.sortingTasks;
    for (const { element } of drag.rows) {
      delete element.dataset.dragging;
      delete element.dataset.taskShifting;
      element.style.removeProperty("--task-offset");
    }
    if (drag.source.element.hasPointerCapture(drag.pointer)) {
      drag.source.element.releasePointerCapture(drag.pointer);
    }
  }

  useEffect(() => reset, []);
  useLayoutEffect(() => {
    const drag = active.current;
    if (
      drag?.settling &&
      drag.rows.some(
        ({ element }, index) =>
          index > 0 &&
          Boolean(
            element.compareDocumentPosition(drag.rows[index - 1].element) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          ),
      )
    ) {
      reset();
    }
  });

  function paint(drag: TaskDrag) {
    const offset =
      drag.currentY - drag.startY + drag.scroller.scrollTop - drag.startScroll;
    const center = drag.source.box.top + drag.source.box.height / 2 + offset;
    const sourceIndex = drag.rows.indexOf(drag.source);
    let targetIndex = sourceIndex;
    drag.rows.forEach(({ box }, index) => {
      const midpoint = box.top + box.height / 2;
      if (index < sourceIndex && center < midpoint)
        targetIndex = Math.min(targetIndex, index);
      if (index > sourceIndex && center > midpoint) targetIndex = index;
    });
    drag.target = drag.rows[targetIndex];
    const distance = drag.source.box.height + drag.gap;
    drag.rows.forEach(({ element }, index) => {
      const shift =
        index === sourceIndex
          ? offset
          : targetIndex < sourceIndex &&
              index >= targetIndex &&
              index < sourceIndex
            ? distance
            : targetIndex > sourceIndex &&
                index <= targetIndex &&
                index > sourceIndex
              ? -distance
              : 0;
      element.style.setProperty("--task-offset", shift + "px");
      element.dataset.taskShifting = "";
    });
  }

  function tick(drag: TaskDrag) {
    const bounds = drag.scroller.getBoundingClientRect();
    const edge = 26;
    let scrollTop = drag.scroller.scrollTop;
    if (drag.currentY < bounds.top + edge) {
      scrollTop -= Math.min(12, (bounds.top + edge - drag.currentY) / 3);
    } else if (drag.currentY > bounds.bottom - edge) {
      scrollTop += Math.min(12, (drag.currentY - bounds.bottom + edge) / 3);
    }
    if (scrollTop !== drag.scroller.scrollTop)
      drag.scroller.scrollTop = Math.max(
        0,
        Math.min(drag.maxScroll, scrollTop),
      );
    paint(drag);
    drag.frame = requestAnimationFrame(() => tick(drag));
  }

  function start(event: PointerEvent<HTMLElement>) {
    const element = event.currentTarget;
    const target = event.target as Element;
    if (
      active.current ||
      element.hasAttribute("data-sort-disabled") ||
      event.button !== 0 ||
      !event.isPrimary ||
      target.closest("[data-task-row]") !== element ||
      (target.closest(
        "button, input, textarea, select, a, [contenteditable]",
      ) &&
        !target.closest(".task-grip"))
    )
      return;

    const scroller = element.closest<HTMLElement>(".task-scroll");
    if (!scroller || !element.parentElement) return;
    const rows = Array.from(element.parentElement.children).flatMap((child) =>
      child instanceof HTMLElement && child.dataset.taskRow
        ? [
            {
              element: child,
              box: child.getBoundingClientRect(),
              id: child.dataset.taskRow,
            },
          ]
        : [],
    );
    const source = rows.find((row) => row.element === element);
    if (!source || rows.length < 2) return;
    const margin = parseFloat(getComputedStyle(rows[1].element).marginTop);
    const rowGap = parseFloat(getComputedStyle(element.parentElement).rowGap);
    active.current = {
      source,
      rows,
      target: source,
      pointer: event.pointerId,
      startY: event.clientY,
      currentY: event.clientY,
      scroller,
      startScroll: scroller.scrollTop,
      maxScroll: scroller.scrollHeight - scroller.clientHeight,
      gap: (margin || 0) + (rowGap || 0),
      dragging: false,
      settling: false,
      frame: 0,
    };
    element.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const drag = active.current;
    if (
      !drag ||
      drag.pointer !== event.pointerId ||
      drag.source.element !== event.currentTarget ||
      drag.settling
    )
      return;
    drag.currentY = event.clientY;
    if (!drag.dragging && Math.abs(drag.currentY - drag.startY) >= 5) {
      drag.dragging = true;
      drag.scroller.dataset.sortingTasks = "";
      drag.source.element.dataset.dragging = "";
      paint(drag);
      drag.frame = requestAnimationFrame(() => tick(drag));
    }
  }

  function finish(event: PointerEvent<HTMLElement>) {
    const drag = active.current;
    if (
      !drag ||
      drag.pointer !== event.pointerId ||
      drag.source.element !== event.currentTarget ||
      drag.settling
    )
      return;
    drag.currentY = event.clientY;
    if (drag.dragging) paint(drag);
    const { source, target } = drag;
    if (!drag.dragging) {
      event.preventDefault();
      event.stopPropagation();
      reset();
      onActivate?.(source.id);
      return;
    }
    if (source === target) {
      reset();
      return;
    }
    const after = target.box.top > source.box.top;
    const offset = after
      ? target.box.bottom - source.box.bottom
      : target.box.top - source.box.top;
    drag.settling = true;
    cancelAnimationFrame(drag.frame);
    delete source.element.dataset.dragging;
    source.element.style.setProperty("--task-offset", offset + "px");
    void onMove(source.id, target.id, after).finally(() => {
      if (active.current === drag) reset();
    });
  }

  function cancel(event: PointerEvent<HTMLElement>) {
    const drag = active.current;
    if (
      drag &&
      !drag.settling &&
      drag.pointer === event.pointerId &&
      drag.source.element === event.currentTarget
    )
      reset();
  }

  function cancelWithEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || !active.current || active.current.settling)
      return;
    event.preventDefault();
    reset();
  }

  return {
    reset,
    rowHandlers: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onKeyDown: cancelWithEscape,
    },
  };
}
