// Keep the empty workspace callback local to the runtime Worker. Forwarding
// a callback through two RPC boundaries would retain a gateway stub.
export function serverWorker(Worker, writable = false) {
  return class extends Worker {
    executeServer(key, code) {
      return super.executeInContext(
        key,
        {
          contextId: "app",
          code,
          envVars: { PORT: "8080" },
          workspace: { dirs: [], manifest: {}, disabled: !writable },
        },
        () => [],
      );
    }
  };
}
