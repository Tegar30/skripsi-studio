// Loader test kustom: transpilasi TS/JSX dengan jiti + alias "@/..." -> src/.
// Jalankan: node --import ./tests/register.mjs --test tests/*.test.ts
import { register } from "node:module";

register("./loader.mjs", import.meta.url);
