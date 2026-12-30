import Worker from "@sandbox-workers/ruby";
import { serverWorker } from "./server.js";
export { Interpreter } from "@sandbox-workers/ruby";
export default serverWorker(Worker);
