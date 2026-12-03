import { spawnSync } from 'node:child_process';
for (const lab of ['lab2', 'lab3', 'lab4', 'lab5']) {
  console.log('\nVerifying Payments snapshot:', lab);
  const result = spawnSync(process.execPath, ['--test', 'tests/payments.test.mjs'], {
    stdio: 'inherit', env: { ...process.env, PAYMENTS_SOURCE_DIR: 'labs/' + lab, PAYMENTS_LAB: lab },
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
