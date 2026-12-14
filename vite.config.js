import { defineConfig } from "vite";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/ocr", { recursive: true });
for (const path of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
]) {
  copyFileSync(`node_modules/${path}`, `public/ocr/${path.split("/").pop()}`);
}
export default defineConfig({});
