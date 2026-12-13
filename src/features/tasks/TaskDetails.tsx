import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { getTaskContent, openWebLink, type TaskContent } from "./taskApi";

const imageReference = /^attachment:(\d+)$/;

export function TaskDetails({
  taskId,
  title,
  onClose,
}: {
  taskId: string;
  title: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  const [content, setContent] = useState<TaskContent | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    let cancelled = false;
    void getTaskContent(taskId).then(
      (result) => {
        if (!cancelled) setContent(result);
      },
      () => {
        if (!cancelled) setError("无法加载任务内容。");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  const images = new Map(content?.images.map((image) => [image.id, image]));

  return (
    <dialog
      ref={dialog}
      className="task-details"
      aria-labelledby={label}
      onClose={onClose}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <div className="task-details-heading">
        <h2 id={label}>{title}</h2>
        <button
          type="button"
          aria-label="关闭任务内容"
          autoFocus
          onClick={() => dialog.current?.close()}
        >
          <X size={17} />
        </button>
      </div>
      <div className="task-details-body">
        {error && (
          <p className="composer-error" role="alert">
            {error}
          </p>
        )}
        {content ? (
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
                    typeof src === "string" && imageReference.exec(src)?.[1];
                  const image = id && images.get(Number(id));
                  if (!image) return <span>{alt || "图片"}（未嵌入）</span>;
                  return (
                    <img
                      src={`data:${image.mimeType};base64,${image.dataBase64}`}
                      alt={alt ?? ""}
                    />
                  );
                },
                a: ({ href, children }) =>
                  href && /^https?:\/\//i.test(href) ? (
                    <button
                      type="button"
                      role="link"
                      className="markdown-link"
                      title={href}
                      onClick={() => {
                        setError("");
                        void openWebLink(href).catch(() =>
                          setError("无法打开链接。"),
                        );
                      }}
                    >
                      {children}
                    </button>
                  ) : (
                    <span>{children}</span>
                  ),
              }}
            >
              {content.contentMarkdown}
            </Markdown>
          </div>
        ) : (
          !error && <p role="status">正在加载任务内容…</p>
        )}
      </div>
    </dialog>
  );
}
