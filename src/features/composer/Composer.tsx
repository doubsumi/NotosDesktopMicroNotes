import { useEffect, useRef, useState } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { ArrowRight, ImagePlus } from "lucide-react";
import type { TaskCategory, TaskContent, TaskImage } from "../tasks/taskApi";

const imageTypes = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const mib = 1024 * 1024;

function readImage(id: number, file: File): Promise<TaskImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onabort = () => reject(new Error("Image reading was interrupted"));
    reader.onload = () => {
      const result = String(reader.result);
      resolve({
        id,
        mimeType: file.type,
        dataBase64: result.slice(result.indexOf(",") + 1),
      });
    };
    reader.readAsDataURL(file);
  });
}

interface ComposerProps {
  ready: boolean;
  onSubmit: (
    title: string,
    content: TaskContent,
    category: TaskCategory,
  ) => Promise<boolean>;
}

export function Composer({ ready, onSubmit }: ComposerProps) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const files = useRef(new Map<number, File>());
  const nextImageId = useRef(1);
  const submitAction = useRef<() => void>(() => {});
  const saving = useRef(false);
  const [title, setTitle] = useState("");
  const [imageError, setImageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<TaskCategory>("daily");

  async function submit() {
    const view = editor.current;
    const source = view?.state.doc.toString();
    if (
      !ready ||
      !view ||
      source === undefined ||
      !title.trim() ||
      saving.current ||
      view.composing
    )
      return;
    saving.current = true;
    setBusy(true);
    setImageError("");
    try {
      const images = await Promise.all(
        [...files.current]
          .filter(([id]) => source.includes(`attachment:${id})`))
          .map(([id, file]) => readImage(id, file)),
      );
      const saved = await onSubmit(
        title,
        { contentMarkdown: source, images },
        category,
      );
      if (editor.current !== view) return;
      if (saved) {
        if (view.state.doc.toString() === source) {
          view.setState(makeEditorState());
          files.current.clear();
        }
        setTitle("");
        titleInput.current?.focus();
      }
    } catch {
      setImageError("无法读取图片，输入内容已保留。");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function insertImages(view: EditorView, incoming: File[]) {
    if (saving.current || incoming.length === 0) return;
    const source = view.state.doc.toString();
    const referenced = [...files.current]
      .filter(([id]) => source.includes(`attachment:${id})`))
      .map(([, file]) => file);
    const all = [...referenced, ...incoming];
    if (
      incoming.some(
        (file) => !imageTypes.includes(file.type) || file.size > 5 * mib,
      ) ||
      all.length > 8 ||
      all.reduce((sum, file) => sum + file.size, 0) > 15 * mib
    ) {
      setImageError(
        "支持 PNG、JPEG、GIF 和 WebP。最多 8 张，每张 5 MB，总计 15 MB。",
      );
      return;
    }
    setImageError("");
    const references = incoming.map((file) => {
      const id = nextImageId.current++;
      files.current.set(id, file);
      return `![图片](attachment:${id})`;
    });
    view.dispatch(
      view.state.replaceSelection(`\n\n${references.join("\n\n")}\n\n`),
    );
    view.focus();
  }

  useEffect(() => {
    submitAction.current = () => void submit();
  });

  function makeEditorState() {
    return EditorState.create({
      extensions: [
        markdown(),
        history(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          "aria-label": "快速记录 Markdown",
        }),
        placeholder("正文（可选，支持 Markdown）"),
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
        EditorView.domEventHandlers({
          paste(event, view) {
            const images = [...(event.clipboardData?.files ?? [])].filter(
              (file) => file.type.startsWith("image/"),
            );
            if (images.length === 0) return false;
            insertImages(view, images);
            return true;
          },
          beforeinput() {
            return saving.current;
          },
        }),
      ],
    });
  }

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: makeEditorState(),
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
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <input
          className="composer-title"
          ref={titleInput}
          placeholder="标题"
          aria-label="标题"
          required
          maxLength={120}
          value={title}
          readOnly={busy}
          onChange={(event) => setTitle(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (event.ctrlKey) void submit();
            else editor.current?.focus();
          }}
        />
        <div className="editor" ref={host} />
        <div className="composer-tools">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus size={15} /> 插入图片
          </button>
          <input
            type="file"
            hidden
            multiple
            ref={fileInput}
            accept={imageTypes.join(",")}
            onChange={(event) => {
              if (editor.current && event.currentTarget.files)
                insertImages(editor.current, [...event.currentTarget.files]);
              event.currentTarget.value = "";
            }}
          />
        </div>
        {imageError && (
          <p role="alert" className="composer-error">
            {imageError}
          </p>
        )}
        <button
          className="submit"
          type="submit"
          disabled={!ready || !title.trim() || busy}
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
