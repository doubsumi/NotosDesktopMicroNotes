import { describe, expect, it } from "vitest";
import { splitMarkdown } from "./splitMarkdown";

describe("splitting submitted Markdown", () => {
  it("splits independent lines and preserves inline Markdown", () => {
    expect(splitMarkdown("整理资料\r\n发送 **审阅稿**\r\n")).toEqual([
      { contentMarkdown: "整理资料", completed: false },
      { contentMarkdown: "发送 **审阅稿**", completed: false },
    ]);
  });

  it("keeps nested content with its item and imports task-list completion", () => {
    expect(
      splitMarkdown("- [x] 检查构建\n  - 检查日志\n- [ ] 发布\n\n1. 更新文档"),
    ).toEqual([
      { contentMarkdown: "检查构建\n- 检查日志", completed: true },
      { contentMarkdown: "发布", completed: false },
      { contentMarkdown: "更新文档", completed: false },
    ]);
  });

  it("keeps code and tables whole", () => {
    const code = "~~~sh\npnpm build\npnpm test\n~~~";
    const table = "| 系统 | 结果 |\n| --- | --- |\n| Windows | 通过 |";
    expect(splitMarkdown("# 验证\n\n" + code + "\n\n" + table)).toEqual([
      { contentMarkdown: "# 验证\n\n" + code, completed: false },
      { contentMarkdown: table, completed: false },
    ]);
    expect(splitMarkdown("-     pnpm build")).toEqual([
      { contentMarkdown: "    pnpm build", completed: false },
    ]);
  });

  it("creates no tasks from blank, empty-list or separator input", () => {
    expect(splitMarkdown(" \n\n- \n\n---")).toEqual([]);
  });
});
