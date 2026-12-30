import Worker from "@sandbox-workers/perl";
import { serverWorker } from "./server.js";
export { Interpreter } from "@sandbox-workers/perl";
export default serverWorker(Worker);
