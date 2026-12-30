import { createHmac, timingSafeEqual } from "node:crypto";

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (value) => JSON.parse(Buffer.from(value, "base64url").toString("utf8"));

export function signJwt(claims, secret = process.env.JWT_SECRET) {
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode(claims);
  const input = header + "." + payload;
  const signature = createHmac("sha256", secret).update(input).digest("base64url");
  return input + "." + signature;
}

export function verifyJwt(token, options = {}) {
  const secret = options.secret || process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET is not configured");
  const [encodedHeader, encodedPayload, encodedSignature] = String(token || "").split(".");
  if (!encodedHeader || !encodedPayload || !encodedSignature) throw new Error("Malformed JWT");
  const expected = createHmac("sha256", secret)
    .update(encodedHeader + "." + encodedPayload)
    .digest();
  const actual = Buffer.from(encodedSignature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error("Invalid JWT signature");
  const header = decode(encodedHeader);
  const payload = decode(encodedPayload);
  if (header.alg !== "HS256" || header.typ !== "JWT") throw new Error("Unsupported JWT");
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(payload.exp) || payload.exp <= now) throw new Error("Expired JWT");
  if (payload.nbf && payload.nbf > now) throw new Error("JWT not active");
  if (options.issuer && payload.iss !== options.issuer) throw new Error("Invalid JWT issuer");
  if (options.audience && payload.aud !== options.audience) throw new Error("Invalid JWT audience");
  return payload;
}

export function hasScope(claims, scope) {
  return String(claims?.scope || "").split(/s+/).includes(scope);
}
