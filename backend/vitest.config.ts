import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Integration tests share one Postgres database. Running test files one at a time
    // stops one file's inserts from changing another file's counts and pages mid-test.
    // Tests inside a file already run in order, and the parallel requests in assign.test.ts
    // still race each other inside Postgres.
    fileParallelism: false,
  },
});
