import { defineConfig } from 'vitest/config';

// Integration tests call the real Axum API over HTTP. They do not use mocks.
// Set INTEGRATION_API_URL (default http://127.0.0.1:8080) and start the API first.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.integ.test.ts'],
    testTimeout: 20_000,
  },
});
