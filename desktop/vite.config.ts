import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "src/renderer",
  base: "./",
  plugins: [react()],
  build: {
    outDir: "../../dist/renderer",
    emptyOutDir: true,
    target: "chrome140",
    sourcemap: false,
    // Fonts are bundled as files, never inlined from or fetched to the network.
    assetsInlineLimit: 0,
  },
});
