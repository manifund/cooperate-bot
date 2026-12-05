import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { colorFor } from "@/components/avatar";
import type { Cursor } from "@/lib/presence";

export type RemoteCursor = { session: string; name: string; cursor: Cursor };

const key = new PluginKey<DecorationSet>("presenceCursors");

// Other people in the memo, drawn into the text: an editor's caret and selection, or a
// reader's pointer, in their avatar color with their first name. Positions are anchored to
// the document, not the screen, so they land on the same words at any window size.
export const PresenceCursors = Extension.create({
  name: "presenceCursors",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const next = tr.getMeta(key) as RemoteCursor[] | undefined;
            if (next) return next.length ? build(tr.doc, next) : DecorationSet.empty;
            return old.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

// Hands the editor the latest cursors. preventUpdate: this transaction can wake plugins that
// tidy the doc (StarterKit's trailing paragraph), and that mustn't count as an edit and save.
export function setRemoteCursors(
  view: { state: EditorState; dispatch: (tr: EditorState["tr"]) => void },
  cursors: RemoteCursor[],
) {
  if (!cursors.length && key.getState(view.state) === DecorationSet.empty) return;
  view.dispatch(
    view.state.tr
      .setMeta(key, cursors)
      .setMeta("addToHistory", false)
      .setMeta("preventUpdate", true),
  );
}

function build(doc: PMNode, cursors: RemoteCursor[]) {
  const size = doc.content.size;
  const clamp = (n: number) => Math.max(0, Math.min(size, n));
  const decos: Decoration[] = [];
  for (const { session, name, cursor } of cursors) {
    const color = colorFor(name);
    const first = name.split(/\s+/)[0];
    const from = clamp(Math.min(cursor.from, cursor.to));
    const to = clamp(Math.max(cursor.from, cursor.to));
    if (cursor.kind === "caret" && from !== to)
      decos.push(
        Decoration.inline(from, to, {
          class: "presence-selection",
          style: `background-color: ${color}33`,
        }),
      );
    decos.push(
      Decoration.widget(clamp(cursor.to), () => widget(cursor.kind, color, first), {
        key: `${session}:${cursor.kind}:${color}:${first}`,
        side: 1,
        ignoreSelection: true,
      }),
    );
  }
  return DecorationSet.create(doc, decos);
}

function widget(kind: Cursor["kind"], color: string, name: string) {
  const el = document.createElement("span");
  el.className = `presence-${kind}`;
  el.setAttribute("aria-hidden", "true");
  el.contentEditable = "false";
  el.style.setProperty("--presence", color);
  if (kind === "pointer")
    el.innerHTML = `<svg width="16" height="18" viewBox="0 0 16 18"><path d="M1.5 1.5v14l4-3.8 2.6 5.6 2.4-1.1-2.6-5.4h5.6z" fill="${color}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  const label = document.createElement("span");
  label.className = "presence-label";
  label.textContent = name;
  el.appendChild(label);
  return el;
}
