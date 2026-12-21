// Vitest scope: unit tests under tests/ only. Playwright specs under e2e/
// belong to the E2E workstream and are run by Playwright, not Vitest.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
