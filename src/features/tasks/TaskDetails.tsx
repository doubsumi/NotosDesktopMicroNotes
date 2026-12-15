import { useText } from "../../app/i18n";
import { TooltipButton } from "../../app/TooltipButton";
import { useEffect, useState } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  getTaskContent,
  openWebLink,
  updateTaskContent,
  type TaskContent,
} from "./taskApi";
import { TaskWindowFrame } from "../../app/TaskWindowFrame";
import { getCurrentWindow } from "@tauri-apps/api/window";

const imageReference = /^attachment:(\d+)$/;

export function TaskDetails({ taskId }: { taskId: string }) {
  const t = useText();
  const [content, setContent] = useState<
    (TaskContent & { title: string }) | null
  >(null);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getTaskContent(taskId).then(
      (result) => {
        if (!cancelled) {
          setContent(result);
          setTitle(result.title);
          setMarkdown(result.contentMarkdown);
        }
      },
      () => {
        if (!cancelled) setError(t("无法加载任务内容。"));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  async function save() {
    if (!content || saving || !title.trim()) return;
    setSaving(true);
    setError("");
    try {
      await updateTaskContent(taskId, title, markdown);
      void getCurrentWindow().close();
    } catch (failure) {
      setError(
        failure === "invalid_task"
          ? t("标题限 120 字，正文限 64 KB。")
          : failure === "task_not_found"
            ? t("任务已不存在。")
            : t("任务内容保存失败。"),
      );
    } finally {
      setSaving(false);
    }
  }

  const images = new Map(content?.images.map((image) => [image.id, image]));

  return (
    <TaskWindowFrame
      title={
        title ? t("任务") + "：" + title : (content?.title ?? t("任务内容"))
      }
    >
      <div className="task-details-body">
        {!content && error && (
          <p className="composer-error" role="alert">
            {error}
          </p>
        )}
        {content ? (
          <form
            className="task-details-editor"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <input
              className="task-details-title"
              value={title}
              maxLength={120}
              aria-label={t("标题")}
              onChange={(event) => setTitle(event.currentTarget.value)}
              disabled={saving}
            />
            <textarea
              className="task-details-markdown"
              value={markdown}
              aria-label={t("任务正文 Markdown")}
              onChange={(event) => setMarkdown(event.currentTarget.value)}
              disabled={saving}
              spellCheck={false}
            />
            <div className="task-details-actions">
              <span>{markdown.length}/65536</span>
              <button
                className="submit"
                type="submit"
                disabled={saving || !title.trim()}
              >
                {saving ? t("保存中…") : t("保存")}
              </button>
            </div>
            <div className="task-details-preview">
              <p className="task-details-preview-label">{t("预览")}</p>
              <div className="task-content task-markdown">
                <Markdown
                  skipHtml
                  remarkPlugins={[remarkGfm]}
                  urlTransform={(url, key) =>
                    key === "src" && imageReference.test(url)
                      ? url
                      : defaultUrlTransform(url)
                  }
                  components={{
                    img: ({ src, alt }) => {
                      const id =
                        typeof src === "string" &&
                        imageReference.exec(src)?.[1];
                      const image = id && images.get(Number(id));
                      if (!image)
                        return (
                          <span>
                            {alt || t("图片")}
                            {t("（未嵌入）")}
                          </span>
                        );
                      return (
                        <img
                          src={`data:${image.mimeType};base64,${image.dataBase64}`}
                          alt={alt ?? ""}
                        />
                      );
                    },
                    a: ({ href, children }) =>
                      href && /^https?:\/\//i.test(href) ? (
                        <TooltipButton
                          type="button"
                          role="link"
                          className="markdown-link"
                          tooltip={href}
                          onClick={() => {
                            setError("");
                            void openWebLink(href).catch(() =>
                              setError(t("无法打开链接。")),
                            );
                          }}
                        >
                          {children}
                        </TooltipButton>
                      ) : (
                        <span>{children}</span>
                      ),
                  }}
                >
                  {markdown}
                </Markdown>
              </div>
            </div>
            {error && (
              <p className="composer-error" role="alert">
                {error}
              </p>
            )}
          </form>
        ) : (
          !error && <p role="status">{t("正在加载任务内容…")}</p>
        )}
      </div>
    </TaskWindowFrame>
  );
}
