import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Playwright specs live in e2e/ and are executed by `npm run test:e2e`.
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
    restoreMocks: true,
    css: false,
  },
});
