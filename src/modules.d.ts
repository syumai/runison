declare module "*.txt" {
  const source: string;
  export default source;
}
declare module "*.wasm" {
  const module: WebAssembly.Module;
  export default module;
}
declare module "esbuild-wasm/esm/browser.js" {
  export { initialize, build } from "esbuild-wasm";
}
