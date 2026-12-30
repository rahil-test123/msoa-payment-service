import https from "node:https";
import fs from "node:fs";
import process from "node:process";
const server = https.createServer({
  key: fs.readFileSync(process.env.MTLS_SERVER_KEY),
  cert: fs.readFileSync(process.env.MTLS_SERVER_CERT),
  ca: fs.readFileSync(process.env.MTLS_CA),
  requestCert: true,
  rejectUnauthorized: true,
}, (req, res) => {
  const subject = req.socket.getPeerCertificate()?.subject || {};
  if (subject.OU !== "orders") {
    res.writeHead(403, { "content-type": "application/json" });
    return res.end(JSON.stringify({ message: "Orders client certificate required" }));
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ success: true, client: subject.CN, operation: "refund" }));
});
server.listen(Number(process.env.MTLS_PORT || 9443), "127.0.0.1", () => console.log("Payment mTLS endpoint ready"));
