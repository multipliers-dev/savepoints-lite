import { defineConfig } from "vitest/config";

/** Git-aware integration tests assume one worker touches .git/config at a time. */
export default defineConfig({
  test: {
    fileParallelism: false,
  },
});