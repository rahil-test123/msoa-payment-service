import { spawn } from "node:child_process";
import { signJwt } from "../../backend/security/jwt.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const secret = "lab9-jwt-secret-123456789012345678901234";
const port = 18086;
const make = (extra = {}) => signJwt({
  sub: "user-1", email: "demo@msoa.shop", role: "CUSTOMER",
  scope: "payments:read payments:write", iss: "msoa-auth", aud: "msoa-api",
  iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, ...extra,
}, secret);
const request = async (token) => {
  const response = await fetch("http://127.0.0.1:" + port + "/api/payments", {
    headers: token ? { Authorization: "Bearer " + token, connection: "close" } : { connection: "close" },
  });
  return response.status;
};
const processRef = spawn(process.execPath, ["backend/services/payments/index.mjs"], {
  cwd: new URL("../..", import.meta.url),
  env: { ...process.env, INTERNAL_KEY: "lab9-internal-key-123456789012345678901234", PAYMENT_STORE: "sqlite", DATA_DIR: fileURLToPath(new URL("./.jwt-data/", import.meta.url)), PORT: String(port), JWT_SECRET: secret, JWT_STRICT: "1", JWT_ISSUER: "msoa-auth", JWT_AUDIENCE: "msoa-api" },
  stdio: ["ignore", "pipe", "pipe"],
});
try {
  let output = "";
  processRef.stdout.on("data", (chunk) => { output += chunk.toString(); });
  processRef.stderr.on("data", (chunk) => { output += chunk.toString(); });
  for (let i = 0; i < 30 && !output.includes("payments ready"); i++) {
    if (processRef.exitCode !== null) throw new Error(output || "Payment exited during startup");
    await delay(200);
  }
  if (!output.includes("payments ready")) throw new Error("Payment did not become ready: " + output);
  const results = { noToken: await request(), invalid: await request(make({ exp: Math.floor(Date.now() / 1000) - 1 })), wrongIssuer: await request(make({ iss: "other-service" })), valid: await request(make()) };
  assert.equal(results.noToken, 401);
  assert.equal(results.invalid, 401);
  assert.equal(results.wrongIssuer, 401);
  assert.equal(results.valid, 200);
  const evidence = { generatedAt: new Date().toISOString(), ...results, status: "PASS" };
  mkdirSync(new URL("./preuves/", import.meta.url), { recursive: true });
  writeFileSync(new URL("./preuves/jwt.json", import.meta.url), JSON.stringify(evidence, null, 2) + "\n");
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  processRef.kill("SIGTERM");
}
