import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  test: {
    css: { include: [/styles\.css/] },
  },
  server: {
    port: 1420,
    strictPort: true,
  },
});
