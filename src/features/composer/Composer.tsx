import { useText } from "../../app/i18n";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { classHighlighter } from "@lezer/highlight";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { ArrowRight, ChevronDown } from "lucide-react";
import {
  createTask,
  type TaskCategory,
  type TaskImage,
} from "../tasks/taskApi";
import { TaskWindowFrame } from "../../app/TaskWindowFrame";
import { TaskMenu, type MenuPosition } from "../tasks/TaskMenu";
import {
  attachmentPreviews,
  referencedAttachmentIds,
} from "./attachmentPreview";

const imageTypes = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const mib = 1024 * 1024;
const categoryOptions = [
  { value: "daily", label: "日常任务" },
  { value: "other", label: "其他任务" },
] as const;

function clearImages(files: Map<number, { file: File; url: string }>) {
  for (const { url } of files.values()) URL.revokeObjectURL(url);
  files.clear();
}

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

export function Composer({
  inline = false,
  defaultCategory = "other",
}: {
  inline?: boolean;
  defaultCategory?: TaskCategory;
}) {
  const t = useText();
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const editorLabels = useRef(new Compartment());
  const titleInput = useRef<HTMLInputElement>(null);
  const categoryTrigger = useRef<HTMLButtonElement>(null);
  const files = useRef(new Map<number, { file: File; url: string }>());
  const nextImageId = useRef(1);
  const submitAction = useRef<() => void>(() => {});
  const saving = useRef(false);
  const [title, setTitle] = useState("");
  const [imageError, setImageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<TaskCategory>(defaultCategory);
  const [categoryMenu, setCategoryMenu] = useState<MenuPosition | null>(null);

  useLayoutEffect(() => {
    setCategory(defaultCategory);
  }, [defaultCategory]);

  const closeCategoryMenu = useCallback(() => {
    setCategoryMenu(null);
    if (document.activeElement?.closest('[role="menu"]')) {
      categoryTrigger.current?.focus({ preventScroll: true });
    }
  }, []);

  function openCategoryMenu() {
    const bounds = categoryTrigger.current?.getBoundingClientRect();
    if (bounds) setCategoryMenu({ x: bounds.right, y: bounds.bottom + 5 });
  }

  async function submit() {
    const view = editor.current;
    const source = view?.state.doc.toString();
    if (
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
      const references = referencedAttachmentIds(view.state.doc);
      const images = await Promise.all(
        [...files.current]
          .filter(([id]) => references.has(id))
          .map(([id, { file }]) => readImage(id, file)),
      );
      await createTask(title, { contentMarkdown: source, images }, category);
      if (editor.current !== view) return;
      const labels = editorLabels.current.get(view.state) ?? [];
      view.setState(makeEditorState(labels));
      clearImages(files.current);
      setTitle("");
      titleInput.current?.focus();
    } catch (error) {
      setImageError(
        error === "invalid_task"
          ? t("标题限 120 字，正文限 64 KB。")
          : error === "invalid_images"
            ? t("无法保存图片，请检查文件格式和大小。")
            : t("任务保存失败，输入内容已保留。"),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function insertImages(view: EditorView, incoming: File[]) {
    if (saving.current || incoming.length === 0) return;
    const referencesInDraft = referencedAttachmentIds(view.state.doc);
    const referenced = [...files.current]
      .filter(([id]) => referencesInDraft.has(id))
      .map(([, { file }]) => file);
    const all = [...referenced, ...incoming];
    if (
      incoming.some(
        (file) => !imageTypes.includes(file.type) || file.size > 5 * mib,
      ) ||
      all.length > 8 ||
      all.reduce((sum, file) => sum + file.size, 0) > 15 * mib
    ) {
      setImageError(
        t("支持 PNG、JPEG、GIF 和 WebP。最多 8 张，每张 5 MB，总计 15 MB。"),
      );
      return;
    }
    setImageError("");
    const references = incoming.map((file) => {
      const id = nextImageId.current++;
      files.current.set(id, { file, url: URL.createObjectURL(file) });
      return `![${t("图片")}](attachment:${id})`;
    });
    view.dispatch(
      view.state.replaceSelection(`\n\n${references.join("\n\n")}\n\n`),
      { scrollIntoView: true },
    );
    view.focus();
  }

  useEffect(() => {
    submitAction.current = () => void submit();
  });

  function makeEditorState(labels: import("@codemirror/state").Extension = []) {
    return EditorState.create({
      extensions: [
        markdown(),
        attachmentPreviews((id) => files.current.get(id)?.url),
        history(),
        syntaxHighlighting(classHighlighter),
        EditorView.lineWrapping,
        editorLabels.current.of(labels),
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
          drop(event, view) {
            const files = [...(event.dataTransfer?.files ?? [])];
            if (files.length === 0) return false;
            const position = view.posAtCoords({
              x: event.clientX,
              y: event.clientY,
            });
            if (position !== null && !saving.current) {
              view.dispatch({ selection: { anchor: position } });
            }
            insertImages(view, files);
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
    titleInput.current?.focus();
    return () => {
      editor.current = null;
      view.destroy();
      clearImages(files.current);
    };
  }, []);

  useEffect(() => {
    editor.current?.dispatch({
      effects: editorLabels.current.reconfigure([
        EditorView.contentAttributes.of({
          "aria-label": t("任务正文 Markdown"),
        }),
        placeholder(t("正文（可选，支持 Markdown）")),
      ]),
    });
  }, [t]);

  const composerContent = (
    <>
      <div className="composer-category">
        <button
          type="button"
          className="task-category"
          ref={categoryTrigger}
          aria-label={`${t("录入任务分类")}: ${category === "daily" ? t("日常任务") : t("其他任务")}`}
          aria-haspopup="menu"
          aria-expanded={categoryMenu !== null}
          disabled={busy}
          onClick={() =>
            categoryMenu ? closeCategoryMenu() : openCategoryMenu()
          }
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            openCategoryMenu();
          }}
        >
          {category === "daily" ? t("日常任务") : t("其他任务")}
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {categoryMenu && (
          <TaskMenu
            position={categoryMenu}
            label={t("录入任务分类")}
            anchor={categoryTrigger.current ?? undefined}
            onClose={closeCategoryMenu}
            actions={categoryOptions.map(({ value, label }) => ({
              label: t(label),
              selected: category === value,
              run: () => setCategory(value),
            }))}
          />
        )}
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
          placeholder={t("标题")}
          aria-label={t("标题")}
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
        {imageError && (
          <p role="alert" className="composer-error">
            {imageError}
          </p>
        )}
        <button
          className="submit"
          type="submit"
          disabled={!title.trim() || busy}
          aria-keyshortcuts="Control+Enter"
        >
          <span>{busy ? t("正在添加…") : t("添加任务")}</span>
          <span className="submit-shortcut" aria-hidden="true">
            <kbd>Ctrl ↵</kbd>
            <ArrowRight size={15} />
          </span>
        </button>
      </form>
    </>
  );

  return inline ? (
    <section className="composer task-window-editor inline-composer">
      {composerContent}
    </section>
  ) : (
    <TaskWindowFrame title={t("录入任务")}>
      <section className="composer task-window-editor">
        {composerContent}
      </section>
    </TaskWindowFrame>
  );
}
