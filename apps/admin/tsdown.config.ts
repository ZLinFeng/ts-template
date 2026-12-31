import { defineConfig } from "tsdown";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  entry: ["src/index.ts"],
  // tsdown cleans exe.outDir even with clean: false. Preserve the regular tsc output.
  clean: ["!dist/**"],
  deps: { alwaysBundle: /.*/, onlyImport: [], onlyBundle: false },
  inputOptions: {
    resolve: { conditionNames: ["development", "node", "import"] }
  },
  exe: { outDir: "dist", fileName: Object.keys(pkg.bin)[0] }
});
