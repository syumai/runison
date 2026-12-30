import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

export function editorTheme(dark: boolean) {
  const keyword = dark ? "#c4a7ff" : "#7643b0";
  const variable = dark ? "#d3daef" : "#354268";
  const selection = dark ? "#424965" : "#dddff5";
  const syntax = HighlightStyle.define([
    { tag: [t.keyword, t.modifier, t.bool, t.null, t.atom], color: keyword },
    {
      tag: [t.controlKeyword, t.moduleKeyword],
      color: dark ? "#f49bbc" : "#aa3765",
    },
    { tag: [t.variableName, t.propertyName, t.attributeName], color: variable },
    {
      tag: [
        t.function(t.variableName),
        t.function(t.propertyName),
        t.labelName,
      ],
      color: dark ? "#92befa" : "#3659ae",
    },
    {
      tag: [t.className, t.typeName, t.namespace, t.tagName],
      color: dark ? "#80d2cf" : "#146b74",
    },
    {
      tag: [t.string, t.special(t.string)],
      color: dark ? "#89dabc" : "#107052",
    },
    { tag: [t.escape, t.regexp], color: dark ? "#f4c58d" : "#9b4c2a" },
    { tag: t.number, color: dark ? "#f5b786" : "#b15220" },
    { tag: t.comment, color: dark ? "#8993a8" : "#687388" },
    { tag: t.invalid, color: dark ? "#f48771" : "#cd3131" },
  ]);
  return [
    syntaxHighlighting(syntax),
    EditorView.theme(
      {
        "&": { color: dark ? "#d6dbe8" : "#25293b" },
        ".cm-content": { caretColor: dark ? "#ccd2e3" : "#000" },
        ".cm-cursor, .cm-dropCursor": {
          borderLeftColor: dark ? "#ccd2e3" : "#000",
          borderLeftWidth: "2px",
        },
        "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
          { backgroundColor: selection },
        ".cm-matchingBracket": {
          outline: "1px solid #888",
          backgroundColor: "#8883",
        },
        ".cm-selectionMatch": {
          backgroundColor: dark ? "#4c536a99" : "#dddff570",
        },
        ".cm-searchMatch": {
          backgroundColor: dark ? "#ea5c0055" : "#ea5c0033",
        },
        ".cm-searchMatch.cm-searchMatch-selected": {
          backgroundColor: dark ? "#a05816" : "#ffcc80",
        },
      },
      { dark },
    ),
  ];
}
