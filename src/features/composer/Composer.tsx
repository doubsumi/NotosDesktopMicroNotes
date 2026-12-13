import { useEffect, useRef, useState } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { ArrowRight } from "lucide-react";
import type { TaskCategory } from "../tasks/taskApi";

interface ComposerProps {
  ready: boolean;
  onSubmit: (source: string, category: TaskCategory) => Promise<boolean>;
}

export function Composer({ ready, onSubmit }: ComposerProps) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const submitAction = useRef<() => void>(() => {});
  const saving = useRef(false);
  const [hasText, setHasText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<TaskCategory>("daily");

  async function submit() {
    const view = editor.current;
    const source = view?.state.doc.toString();
    if (!ready || !view || !source?.trim() || saving.current || view.composing)
      return;
    saving.current = true;
    setBusy(true);
    try {
      const saved = await onSubmit(source, category);
      if (editor.current !== view) return;
      if (saved && view.state.doc.toString() === source) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length } });
      }
      view.focus();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    submitAction.current = () => void submit();
  });

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        extensions: [
          markdown(),
          history(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": "快速记录 Markdown",
            "aria-describedby": "composer-hint",
          }),
          placeholder("输入或粘贴 Markdown…"),
          keymap.of([
            {
              key: "Ctrl-Enter",
              run: () => {
                submitAction.current();
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged)
              setHasText(Boolean(update.state.doc.toString().trim()));
          }),
        ],
      }),
    });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, []);

  return (
    <section className="pane composer" aria-labelledby="composer-heading">
      <div className="pane-heading">
        <h2 id="composer-heading">快速记录</h2>
        <select
          className="task-category"
          aria-label="录入任务分类"
          value={category}
          onChange={(event) =>
            setCategory(
              event.currentTarget.value === "daily" ? "daily" : "other",
            )
          }
        >
          <option value="daily">日常任务</option>
          <option value="other">其他任务</option>
        </select>
      </div>
      <p className="composer-hint" id="composer-hint">
        支持 Markdown，一行一项。
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="editor" ref={host} />
        <button
          className="submit"
          type="submit"
          disabled={!ready || !hasText || busy}
          aria-keyshortcuts="Control+Enter"
        >
          <span>{busy ? "正在添加…" : "添加任务"}</span>
          <span className="submit-shortcut" aria-hidden="true">
            <kbd>Ctrl ↵</kbd>
            <ArrowRight size={15} />
          </span>
        </button>
      </form>
    </section>
  );
}
