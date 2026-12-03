import { spawnSync } from 'node:child_process';
const result = spawnSync(process.execPath, ['--test', 'tests/payments.test.mjs'], {
  stdio: 'inherit', env: { ...process.env, TEST_CONTAINER_IMAGE: process.env.TEST_CONTAINER_IMAGE || 'rahil0212/msoa-payments:1.0.0' },
});
process.exit(result.status ?? 1);
