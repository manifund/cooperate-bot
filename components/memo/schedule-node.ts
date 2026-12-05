import { Node } from "@tiptap/core";

// The live schedule block in the Schedule memo: an empty atom whose view (schedule-widget.tsx)
// fills the session slots with published memos. Shared with the server schema in
// convex/collab.ts, which can't load the React view.
export const ScheduleNode = Node.create({
  name: "schedule",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  parseHTML() {
    return [{ tag: "div[data-schedule]" }];
  },
  renderHTML() {
    return ["div", { "data-schedule": "" }];
  },
});
