import Worker from "./.runtime/php/worker.js";
import { serverWorker } from "./server.js";
export { Interpreter } from "./.runtime/php/worker.js";
export default serverWorker(Worker, true);
