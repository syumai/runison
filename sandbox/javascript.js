import JavaScriptWorker from "@sandbox-workers/javascript";
export { Interpreter } from "@sandbox-workers/javascript";

// Keep the empty workspace callback local to the runtime Worker. Forwarding
// a callback through two RPC boundaries would retain a gateway stub.
export default class extends JavaScriptWorker {
  executeServer(key, code) {
    return super.executeInContext(
      key,
      {
        contextId: "app",
        code,
        envVars: { PORT: "8080" },
        workspace: { dirs: [], manifest: {}, disabled: true },
      },
      () => [],
    );
  }
}
