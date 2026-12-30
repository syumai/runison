import Worker from "@sandbox-workers/python";
import { serverWorker } from "./server.js";
export { Interpreter } from "@sandbox-workers/python";
export default serverWorker(Worker);
