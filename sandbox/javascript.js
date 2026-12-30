import Worker from "@sandbox-workers/javascript";
import { serverWorker } from "./server.js";
export { Interpreter } from "@sandbox-workers/javascript";
export default serverWorker(Worker);
