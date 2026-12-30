import { assert, fail } from "../../../shared/runtime.mjs";
import { timingSafeEqual } from "node:crypto";
import { signJwt, verifyJwt } from "../../../security/jwt.mjs";
const clients = new Map([
  [process.env.ACCOUNTING_CLIENT_ID || "accounting-demo", process.env.ACCOUNTING_CLIENT_SECRET || "accounting-demo-secret-change-me"],
]);

export function issueAccountingToken(body) {
  assert(body?.grant_type === "client_credentials", "Only client_credentials is supported", 400);
  assert(body.scope === "payments:read", "Requested scope is not allowed", 400);
  const expected = clients.get(body.client_id);
  assert(expected && typeof body.client_secret === "string", "Invalid OAuth client", 401);
  const a = Buffer.from(expected);
  const b = Buffer.from(body.client_secret);
  assert(a.length === b.length && timingSafeEqual(a, b), "Invalid OAuth client", 401);
  const secret = process.env.OAUTH_SECRET || "lab9-accounting-oauth-secret-123456789012";
  const accessToken = signJwt({
    sub: "accounting", scope: "payments:read", iss: "msoa-oauth", aud: "payments",
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
  }, secret);
  return { access_token: accessToken, token_type: "Bearer", expires_in: 3600, scope: "payments:read" };
}

export function accountingPrincipal(req) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  try {
    return { id: "accounting", role: "ACCOUNTING", ...verifyJwt(token, {
      secret: process.env.OAUTH_SECRET || "lab9-accounting-oauth-secret-123456789012",
      issuer: "msoa-oauth", audience: "payments",
    }) };
  } catch {
    fail(401, "Invalid or expired partner token");
  }
}
