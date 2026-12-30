import { execFileSync } from "node:child_process";
import { preview, runtimes, sandbox } from "../workers.ts";

const [group, ...flags] = process.argv.slice(2);
if (flags.some((flag) => flag !== "--dry-run"))
  throw new Error("Only --dry-run is supported.");

function deploy(worker?: string) {
  execFileSync(
    "cf",
    ["deploy", "--prebuilt", ...(worker ? ["--worker", worker] : []), ...flags],
    { stdio: "inherit" },
  );
}

switch (group) {
  case "sandbox":
    for (const language of runtimes) deploy(sandbox(language).name);
    break;
  case "app":
    // The preview Worker binds to the gateway's HttpSession namespace.
    deploy();
    deploy(preview.name);
    break;
  case "preview":
    deploy(preview.name);
    break;
  default:
    throw new Error("Choose app, preview or sandbox.");
}
