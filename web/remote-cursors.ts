import { EditorSelection, StateEffect } from "@codemirror/state";
import {
  EditorView,
  layer,
  RectangleMarker,
  type LayerMarker,
} from "@codemirror/view";
import { ySyncFacet } from "y-codemirror.next";
import type { Awareness } from "y-protocols/awareness";
import { compareRelativePositions } from "yjs";

export const peersChanged = StateEffect.define<void>();

// Keep remote carets and selections out of the text flow. Inline widgets
// split glyph runs, and line decorations can change indentation and wrapping.
class PeerMarker implements LayerMarker {
  constructor(
    readonly rect: RectangleMarker,
    readonly color: string,
    readonly name?: string,
    readonly alignEnd = false,
  ) {}
  eq(other: PeerMarker) {
    return (
      this.rect.eq(other.rect) &&
      this.color === other.color &&
      this.name === other.name &&
      this.alignEnd === other.alignEnd
    );
  }
  draw() {
    const el = this.rect.draw();
    el.style.backgroundColor = this.color;
    if (this.name !== undefined) {
      const label = document.createElement("span");
      label.className = "cm-ySelectionInfo";
      label.textContent = this.name;
      if (this.alignEnd) label.style.right = "0";
      el.append(label);
    }
    return el;
  }
  update(el: HTMLElement, previous: PeerMarker) {
    if (
      this.name !== previous.name ||
      this.color !== previous.color ||
      this.alignEnd !== previous.alignEnd
    )
      return false;
    if (!this.rect.update(el, previous.rect)) return false;
    if (this.name !== undefined && !this.eq(previous)) {
      for (const anim of el.firstElementChild?.getAnimations() ?? []) {
        anim.currentTime = 0;
        anim.play();
      }
    }
    return true;
  }
}

export function remoteCursors(awareness: Awareness, file: string) {
  return [
    EditorView.updateListener.of(
      ({ view, state, focusChanged, selectionSet, docChanged }) => {
        if (!view.hasFocus || !(focusChanged || selectionSet || docChanged))
          return;
        const sync = state.facet(ySyncFacet);
        const range = state.selection.main;
        const anchor = sync.toYPos(range.anchor),
          head = sync.toYPos(range.head);
        const old = awareness.getLocalState()?.cursor;
        if (
          old &&
          compareRelativePositions(old.anchor, anchor) &&
          compareRelativePositions(old.head, head)
        )
          return;
        awareness.setLocalStateField("cursor", { anchor, head, file });
      },
    ),
    layer({
      above: true,
      class: "peer-layer",
      update: (u) =>
        u.viewportChanged ||
        u.docChanged ||
        u.transactions.some((tr) => tr.effects.some((e) => e.is(peersChanged))),
      markers(view) {
        const sync = view.state.facet(ySyncFacet);
        const markers: PeerMarker[] = [];
        for (const [id, { cursor, user }] of awareness.getStates()) {
          if (
            (cursor?.file ?? "codemirror") !== file ||
            id === awareness.clientID ||
            !cursor?.head ||
            !cursor.anchor
          )
            continue;
          let anchor, head;
          try {
            anchor = sync.fromYPos(cursor.anchor).pos;
            head = sync.fromYPos(cursor.head).pos;
          } catch {
            // Awareness can arrive before the corresponding document update.
            continue;
          }
          if (Math.max(anchor, head) > view.state.doc.length) continue;
          const color =
            typeof user?.color === "string" && /^#[a-f\d]{6}$/i.test(user.color)
              ? user.color
              : "#335aff";
          if (anchor !== head) {
            for (const rect of RectangleMarker.forRange(
              view,
              "cm-ySelection",
              EditorSelection.range(anchor, head),
            )) {
              markers.push(new PeerMarker(rect, color + "33"));
            }
          }
          const [caret] = RectangleMarker.forRange(
            view,
            "cm-ySelectionCaret",
            EditorSelection.cursor(head, head > anchor ? -1 : 1),
          );
          if (caret) {
            const alignEnd =
              caret.left - view.scrollDOM.scrollLeft >
              view.scrollDOM.clientWidth - 150;
            markers.push(
              new PeerMarker(
                caret,
                color,
                typeof user?.name === "string" ? user.name : "Guest",
                alignEnd,
              ),
            );
          }
        }
        return markers;
      },
    }),
  ];
}
