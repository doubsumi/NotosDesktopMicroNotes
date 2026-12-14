import { useText } from "../../app/i18n";
import { TooltipButton } from "../../app/TooltipButton";
import { useEffect, useState } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { getTaskContent, openWebLink, type TaskContent } from "./taskApi";
import { TaskWindowFrame } from "../../app/TaskWindowFrame";

const imageReference = /^attachment:(\d+)$/;

export function TaskDetails({ taskId }: { taskId: string }) {
  const t = useText();
  const [content, setContent] = useState<
    (TaskContent & { title: string }) | null
  >(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void getTaskContent(taskId).then(
      (result) => {
        if (!cancelled) setContent(result);
      },
      () => {
        if (!cancelled) setError(t("无法加载任务内容。"));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  const images = new Map(content?.images.map((image) => [image.id, image]));

  return (
    <TaskWindowFrame title={content?.title ?? t("任务内容")}>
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
              {content.contentMarkdown}
            </Markdown>
          </div>
        ) : (
          !error && <p role="status">{t("正在加载任务内容…")}</p>
        )}
      </div>
    </TaskWindowFrame>
  );
}
