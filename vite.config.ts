import { defineConfig } from "vite";

// Relative base so the build works when published as a Claude artifact.
export default defineConfig({
  base: "./",
  build: { outDir: "dist", assetsInlineLimit: 0, sourcemap: false },
  // Tests read the stylesheet as text to guard layout rules (L47).
  test: { css: { include: [/style\.css/] } },
});
