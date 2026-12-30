import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import https from "node:https";
const dir = mkdtempSync(join(tmpdir(), "msoa-lab9-mtls-"));
const openssl = process.env.OPENSSL_BIN || (process.platform === "win32" ? "C:\\Program Files\\Git\\usr\\bin\\openssl.exe" : "openssl");
const run = (args) => execFileSync(openssl, args, { cwd: dir, stdio: "pipe" });
const key = (name) => join(dir, name);
const get = (cert, clientKey, ca) => new Promise((resolve) => {
  const req = https.request({ hostname: "127.0.0.1", port: 19443, path: "/internal/payments/test/refund", ca: readFileSync(ca), cert: cert && readFileSync(cert), key: clientKey && readFileSync(clientKey), rejectUnauthorized: true, checkServerIdentity: () => undefined }, (res) => {
    let body = ""; res.on("data", (chunk) => body += chunk); res.on("end", () => resolve({ status: res.statusCode, body }));
  });
  req.on("error", (error) => resolve({ error: error.code || error.message }));
  req.end();
});
try {
  run(["genrsa", "-out", key("ca.key"), "2048"]);
  run(["req", "-x509", "-new", "-key", key("ca.key"), "-sha256", "-days", "1", "-subj", "/CN=MSOA Lab9 CA", "-out", key("ca.crt")]);
  run(["genrsa", "-out", key("server.key"), "2048"]);
  run(["req", "-new", "-key", key("server.key"), "-subj", "/CN=127.0.0.1", "-out", key("server.csr")]);
  run(["x509", "-req", "-in", key("server.csr"), "-CA", key("ca.crt"), "-CAkey", key("ca.key"), "-CAcreateserial", "-days", "1", "-sha256", "-out", key("server.crt")]);
  run(["genrsa", "-out", key("orders.key"), "2048"]);
  run(["req", "-new", "-key", key("orders.key"), "-subj", "/CN=orders/OU=orders", "-out", key("orders.csr")]);
  run(["x509", "-req", "-in", key("orders.csr"), "-CA", key("ca.crt"), "-CAkey", key("ca.key"), "-CAcreateserial", "-days", "1", "-sha256", "-out", key("orders.crt")]);
  run(["genrsa", "-out", key("untrusted.key"), "2048"]);
  run(["req", "-x509", "-new", "-key", key("untrusted.key"), "-days", "1", "-subj", "/CN=untrusted", "-out", key("untrusted.crt")]);
  const server = spawn(process.execPath, ["labs/lab9/mtls-server.mjs"], { cwd: new URL("../..", import.meta.url), env: { ...process.env, MTLS_SERVER_KEY: key("server.key"), MTLS_SERVER_CERT: key("server.crt"), MTLS_CA: key("ca.crt"), MTLS_PORT: "19443" }, stdio: ["ignore", "pipe", "pipe"] });
  await delay(1500);
  const valid = await get(key("orders.crt"), key("orders.key"), key("ca.crt"));
  const missing = await get(null, null, key("ca.crt"));
  const untrusted = await get(key("untrusted.crt"), key("untrusted.key"), key("ca.crt"));
  assert.equal(valid.status, 200);
  assert.ok(missing.error);
  assert.ok(untrusted.error);
  const evidence = { generatedAt: new Date().toISOString(), validClient: valid, missingClient: missing, untrustedClient: untrusted, status: "PASS" };
  writeFileSync(new URL("./preuves/mtls.json", import.meta.url), JSON.stringify(evidence, null, 2) + "\n");
  console.log(JSON.stringify(evidence, null, 2));
  server.kill("SIGTERM");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
