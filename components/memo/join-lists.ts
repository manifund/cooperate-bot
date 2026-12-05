import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const LISTS = new Set(["bulletList", "orderedList"]);

// Ending a list and then deleting the empty line after it (Enter, Backspace, Backspace) leaves
// two lists of the same kind side by side, which ProseMirror doesn't merge. They look like one
// list with a gap and save as two. When an edit leaves two such lists touching, join them.
// Only boundaries this person's edit touched: remote steps and untouched parts of the doc stay as
// they are, so two editors never both join the same pair.
export const JoinLists = Extension.create({
  name: "joinLists",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey("joinLists"),
        appendTransaction(trs, _old, state) {
          if (!editor.isEditable) return null;
          // Steps from other editors come in as rebases, kept out of undo history.
          const local = trs.filter((tr) => tr.docChanged && tr.getMeta("addToHistory") !== false);
          if (!local.length) return null;

          // Where the edits landed, in the new doc's positions.
          const touched: [number, number][] = [];
          trs.forEach((tr, i) => {
            if (!local.includes(tr)) return;
            const later = trs.slice(i + 1);
            tr.mapping.maps.forEach((map, j) => {
              map.forEach((_a, _b, from, to) => {
                for (const m of tr.mapping.maps.slice(j + 1))
                  [from, to] = [m.map(from, -1), m.map(to, 1)];
                for (const t of later) [from, to] = [t.mapping.map(from, -1), t.mapping.map(to, 1)];
                touched.push([from, to]);
              });
            });
          });

          const joins: number[] = [];
          // `start` is where node's content begins.
          const walk = (node: PMNode, start: number) => {
            let prev: PMNode | null = null;
            node.forEach((child, offset) => {
              const at = start + offset; // the boundary between prev and child
              if (
                prev &&
                LISTS.has(child.type.name) &&
                prev.type === child.type &&
                touched.some(([from, to]) => from <= at && at <= to)
              )
                joins.push(at);
              if (!child.isTextblock && !child.isLeaf) walk(child, at + 1);
              prev = child;
            });
          };
          walk(state.doc, 0);
          if (!joins.length) return null;

          const tr = state.tr;
          for (const at of joins.reverse()) tr.join(at);
          return tr;
        },
      }),
    ];
  },
});
