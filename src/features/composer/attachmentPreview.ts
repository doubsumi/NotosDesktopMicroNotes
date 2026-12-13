import { commonmarkLanguage } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { StateField, type Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view";

function attachmentReferences(
  doc: Text,
  tree = commonmarkLanguage.parser.parse(doc.toString()),
) {
  const references: { id: number; end: number }[] = [];
  tree.iterate({
    enter({ name, node, to }) {
      if (name !== "Image") return;
      const destination = node.getChild("URL");
      if (!destination) return;
      const value = doc.sliceString(destination.from, destination.to);
      const url =
        value.startsWith("<") && value.endsWith(">")
          ? value.slice(1, -1)
          : value;
      const id = /^attachment:(\d+)$/.exec(url)?.[1];
      if (id) references.push({ id: Number(id), end: to });
    },
  });
  return references;
}

export function referencedAttachmentIds(doc: Text) {
  return new Set(attachmentReferences(doc).map(({ id }) => id));
}

class AttachmentPreview extends WidgetType {
  constructor(readonly url: string) {
    super();
  }

  eq(other: AttachmentPreview) {
    return this.url === other.url;
  }

  toDOM(view: EditorView) {
    const document = view.dom.ownerDocument;
    const wrapper = document.createElement("div");
    const image = document.createElement("img");
    wrapper.className = "attachment-preview";
    image.alt = "附件图片预览";
    image.addEventListener("load", () => view.requestMeasure(), { once: true });
    image.src = this.url;
    wrapper.append(image);
    return wrapper;
  }
}

export function attachmentPreviews(urlFor: (id: number) => string | undefined) {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(previews, transaction) {
      const tree = syntaxTree(transaction.state);
      if (
        !transaction.docChanged &&
        tree === syntaxTree(transaction.startState)
      )
        return previews;
      const doc = transaction.state.doc;
      return Decoration.set(
        attachmentReferences(doc, tree).flatMap(({ id, end }) => {
          const url = urlFor(id);
          return url
            ? [
                Decoration.widget({
                  widget: new AttachmentPreview(url),
                  side: 1,
                  block: true,
                }).range(doc.lineAt(end).to),
              ]
            : [];
        }),
        true,
      );
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}
