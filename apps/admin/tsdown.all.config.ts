import { mergeConfig } from "tsdown";
import config from "./tsdown.config.ts";

const outDir = "dist/bin";
const nodeVersion = process.versions.node;

export default mergeConfig(config, {
  clean: [outDir],
  exe: {
    outDir,
    seaConfig: { useCodeCache: false, useSnapshot: false },
    targets: [
      { platform: "darwin", arch: "arm64", nodeVersion },
      { platform: "darwin", arch: "x64", nodeVersion },
      { platform: "linux", arch: "arm64", nodeVersion },
      { platform: "linux", arch: "x64", nodeVersion },
      { platform: "win", arch: "arm64", nodeVersion },
      { platform: "win", arch: "x64", nodeVersion }
    ]
  }
});
