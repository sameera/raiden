import { defineConfig } from "vitest/config";

export default defineConfig({
    esbuild: { jsx: "automatic", jsxImportSource: "preact" },
    // The 1,000-issue jsdom tests take about 2.5s alone and over 5s while the Go suite runs beside them.
    test: { environment: "jsdom", setupFiles: ["src/test-setup.ts"], testTimeout: 15000 },
});
