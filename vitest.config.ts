import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    // Integration tests opt-in only; CI exports SKIP_INTEGRATION=1.
    // Tests check it themselves with `it.skipIf(process.env.SKIP_INTEGRATION === '1')`.
    passWithNoTests: true,
  },
});
