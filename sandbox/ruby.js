import Worker from "./.runtime/ruby/worker.js";
import { serverWorker } from "./server.js";
export { Interpreter } from "./.runtime/ruby/worker.js";
export default serverWorker(Worker);
