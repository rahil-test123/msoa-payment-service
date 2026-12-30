import { serve, assert, fail, actor, own, call, requireInternal } from "../../shared/runtime.mjs";
import { hasScope } from "../../security/jwt.mjs";
import { accountingPrincipal, issueAccountingToken } from "./lab9/oauth.mjs";

const driver = process.env.PAYMENT_STORE || "sqlite";
assert(["sqlite","postgres"].includes(driver),"Unknown PAYMENT_STORE");
const store = await import(driver === "postgres" ? "./lab8/store.mjs" : "./sqlite.mjs");
await store.start();

serve("payments", async (req, url, b) => {
  const p = url.pathname;
  let m;
  if (p === "/oauth/token" && req.method === "POST")
    return issueAccountingToken(b);
  if (p === "/api/partner/payments" && req.method === "GET") {
    const partner = accountingPrincipal(req);
    assert(partner.scope.split(/\s+/).includes("payments:read"), "Insufficient scope", 403);
    return store.allPayments();
  }
  if (
    (m = p.match(/^\/internal\/payments\/([^/]+)\/(capture|refund)$/)) &&
    req.method === "POST"
  ) {
    requireInternal(req);
    return store.change(m[1], m[2], b);
  }
  const user = await actor(req);
  if (p === "/api/payments" && req.method === "GET")
    return store.byUser(user.id);
  if (
    (m = p.match(/^\/api\/payments\/order\/([^/]+)$/)) &&
    req.method === "GET"
  ) {
    own(user, await call("orders", "/api/orders/" + m[1]));
    const r = await store.byOrder(m[1]);
    assert(r, "Payment not found", 404);
    return r;
  }
  if (p === "/api/payments" && req.method === "POST") {
    assert(user.role === "CUSTOMER" && (!process.env.JWT_STRICT || hasScope(user, "payments:write")),
      "Payment write permission required", 403);
    assert(
      typeof b.orderId === "string" && ["CARD", "CASH"].includes(b.method),
      "Invalid order or payment method",
    );
    own(user, await call("orders", "/api/orders/" + b.orderId));
    return call("orders", `/internal/orders/${b.orderId}/action`, "POST", {
      action: "PAY",
      method: b.method,
    });
  }
  fail(404, "Not found");
});
