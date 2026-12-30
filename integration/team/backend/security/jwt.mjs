import { createHmac, timingSafeEqual } from "node:crypto";
const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
export function signJwt(claims, secret = process.env.JWT_SECRET) {
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters");
  const h = encode({ alg: "HS256", typ: "JWT" });
  const p = encode(claims);
  return h + "." + p + "." + createHmac("sha256", secret).update(h + "." + p).digest("base64url");
}
export function verifyJwt(token, secret = process.env.JWT_SECRET) {
  const [h, p, s] = String(token || "").split(".");
  if (!h || !p || !s || !secret) throw new Error("Malformed JWT");
  const expected = createHmac("sha256", secret).update(h + "." + p).digest();
  const actual = Buffer.from(s, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("Invalid JWT signature");
  const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  if (payload.exp <= Math.floor(Date.now() / 1000)) throw new Error("Expired JWT");
  return payload;
}
