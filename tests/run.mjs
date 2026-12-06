// Menjalankan seluruh tests/*.test.ts lewat jiti (TS+JSX+alias @/).
// node:test mendaftarkan tes saat modul diimpor.
import { createJiti } from "jiti";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);
const jiti = createJiti(import.meta.url, {
  jsx: true,
  interopDefault: true,
  alias: { "@": fileURLToPath(src) },
});

const dir = new URL(".", import.meta.url);
const files = (await readdir(dir)).filter((f) => f.endsWith(".test.ts")).sort();

for (const file of files) {
  await jiti.import(fileURLToPath(new URL(file, dir)));
}
