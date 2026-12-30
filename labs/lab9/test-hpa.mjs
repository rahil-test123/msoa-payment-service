import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const regular = 40 / 200 * 100;
const flash = 180 / 200 * 100;
const desired = (usage) => Math.max(1, Math.min(6, Math.ceil(3 * usage / 70)));
const hpa = readFileSync(new URL("./hpa-payment.yaml", import.meta.url), "utf8");
assert.match(hpa, /averageUtilization:\s*70/);
assert.match(hpa, /minReplicas:\s*1/);
assert.match(hpa, /maxReplicas:\s*6/);
const evidence = {
  generatedAt: new Date().toISOString(),
  requestCpuMillicores: 200,
  targetPercent: 70,
  regular: { usageMillicores: 40, utilizationPercent: regular, replicasFromThree: desired(regular) },
  flashSale: { usageMillicores: 180, utilizationPercent: flash, replicasFromThree: desired(flash) },
  status: "PASS",
};
mkdirSync(new URL("./preuves/", import.meta.url), { recursive: true });
writeFileSync(new URL("./preuves/hpa.json", import.meta.url), JSON.stringify(evidence, null, 2) + "\n");
console.log(JSON.stringify(evidence, null, 2));
