// Bundles the main process and preload with esbuild. Electron is external;
// everything else (Anthropic SDK, MCP client, zod...) is bundled in.
import { build } from "esbuild";
const common = {
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  sourcemap: true,
  external: ["electron"],
  logLevel: "info",
};
await build({
  ...common,
  entryPoints: ["src/main/main.ts"],
  outfile: "dist/main/main.cjs",
});
await build({
  ...common,
  entryPoints: ["src/preload/preload.ts"],
  outfile: "dist/preload/preload.cjs",
  sourcemap: false,
});
