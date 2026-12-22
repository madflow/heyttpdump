import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "heyttpdump-web",
    entrypoint: "@tanstack/react-start/server-entry",
    compatibilityDate: "2026-04-01",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: true,
    previewUrls: true,
    env: {
      ASSETS: bindings.assets(),
      API: bindings.worker({ worker: "heyttpdump-api" }),
    },
  },
});
