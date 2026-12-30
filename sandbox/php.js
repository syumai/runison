import Worker from "@sandbox-workers/php";
import { serverWorker } from "./server.js";
export { Interpreter } from "@sandbox-workers/php";
export default serverWorker(Worker, true);
