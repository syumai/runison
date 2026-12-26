import { test } from "node:test";
import assert from "node:assert/strict";
import { Doc, applyUpdate, encodeStateAsUpdate } from "yjs";
import { editorHistory } from "../web/history.ts";

test("undo follows both sides of a restored insertion split by a remote edit", () => {
  const local = new Doc(),
    remote = new Doc();
  const text = local.getText();
  const history = editorHistory(text);
  text.insert(0, "abc");
  history.stopCapturing();
  text.delete(0, 3);
  history.undo();
  applyUpdate(remote, encodeStateAsUpdate(local));
  remote.getText().insert(1, "remote");
  applyUpdate(local, encodeStateAsUpdate(remote), "peer");
  assert.equal(text.toString(), "aremotebc");
  history.undo();
  assert.equal(text.toString(), "remote");
  history.redo();
  assert.equal(text.toString(), "aremotebc");
  local.destroy();
  remote.destroy();
});
