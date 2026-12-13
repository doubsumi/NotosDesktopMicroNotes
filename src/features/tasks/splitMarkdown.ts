import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

export interface TaskInput {
  contentMarkdown: string;
  completed: boolean;
}

const parser = unified().use(remarkParse).use(remarkGfm);

export function splitMarkdown(source: string): TaskInput[] {
  const { children } = parser.parse(source);
  const tasks: TaskInput[] = [];
  const definitions: string[] = [];
  let heading: { start: number; end: number } | undefined;

  function add(content: string, completed = false) {
    if (content.trim()) tasks.push({ contentMarkdown: content, completed });
  }

  for (const node of children) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) continue;
    const raw = source.slice(start, end);

    if (node.type === "definition" || node.type === "footnoteDefinition") {
      definitions.push(raw);
    } else if (node.type === "thematicBreak" || node.type === "html") {
      continue;
    } else if (node.type === "heading") {
      if (heading) add(source.slice(heading.start, heading.end));
      heading = { start, end };
    } else if (node.type === "list") {
      if (heading) {
        add(source.slice(heading.start, heading.end));
        heading = undefined;
      }
      for (const item of node.children) {
        const rawItem = source.slice(
          item.position?.start.offset,
          item.position?.end.offset,
        );
        const marker = /^([*+-]|\d{1,9}[.)])([ \t]*)/.exec(rawItem);
        if (!marker) continue;
        const [firstLine, ...continuation] = rawItem.split(/\r?\n/);
        const padding = marker[2].length > 4 ? 1 : marker[2].length;
        const prefix = marker[1].length + padding;
        const indent =
          (item.position?.start.column ?? 1) -
          1 +
          marker[1].length +
          Math.max(padding, 1);
        const lines = continuation.map((line) => {
          const spaces = /^ */.exec(line)?.[0].length ?? 0;
          return line.slice(Math.min(spaces, indent));
        });
        let body = firstLine.slice(prefix);
        if (item.checked != null) {
          body = body.replace(/^\[[ xX]\](?:[ \t]+|$)/, "");
        }
        add(
          (body ? [body, ...lines] : lines).join("\n"),
          item.checked === true,
        );
      }
    } else if (heading) {
      add(source.slice(heading.start, end));
      heading = undefined;
    } else if (
      node.type === "paragraph" &&
      node.children.every(
        (inline) =>
          inline.type === "text" ||
          (inline.type !== "break" &&
            inline.position?.start.line === inline.position?.end.line),
      )
    ) {
      for (const line of raw.split(/\r?\n/)) add(line.trim());
    } else {
      add(raw);
    }
  }
  if (heading) add(source.slice(heading.start, heading.end));
  if (!definitions.length) return tasks;
  const references = definitions.join("\n\n");
  return tasks.map((task) => ({
    ...task,
    contentMarkdown: task.contentMarkdown + "\n\n" + references,
  }));
}
