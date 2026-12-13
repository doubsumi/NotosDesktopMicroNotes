import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import {
  attachmentPreviews,
  referencedAttachmentIds,
} from "./attachmentPreview";

describe("composer attachment previews", () => {
  it("recognizes inline attachments and skips code, URLs, and plain text", () => {
    const { doc } = EditorState.create({
      doc: [
        "![图片](attachment:1)",
        '![手动编辑](<attachment:2> "标题")',
        "[附件链接](attachment:3)",
        "attachment:4",
        "![外部图片](https://example.com/picture.png)",
        "",
        "~~~md",
        "![代码](attachment:5)",
        "~~~",
      ].join("\n"),
    });
    expect([...referencedAttachmentIds(doc)]).toEqual([1, 2]);
  });

  it("tracks edits and only decorates available draft images", () => {
    const previews = attachmentPreviews((id) =>
      id === 1 ? "blob:preview" : undefined,
    );
    const state = EditorState.create({ extensions: [markdown(), previews] });
    const inserted = state.update({
      changes: {
        from: 0,
        insert: "![图片](attachment:1)\n\n![无附件](attachment:2)",
      },
    }).state;
    expect(inserted.field(previews).size).toBe(1);
    const removed = inserted.update({
      changes: { from: 0, to: inserted.doc.line(2).to },
    }).state;
    expect(removed.field(previews).size).toBe(0);
  });
});
