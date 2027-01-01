import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
    esbuild: { jsx: "automatic", jsxImportSource: "preact" },
    resolve: { alias: [{ find: /^@raiden\/shared$/, replacement: fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)) }] },
    // The 1,000-issue jsdom tests take about 2.5s alone and over 5s while the Go suite runs beside them.
    test: { environment: "jsdom", setupFiles: ["src/test-setup.ts"], testTimeout: 15000 },
});
