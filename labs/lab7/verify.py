"""Tests locaux Payments. --failure remplace un seul pod du namespace de test."""
import argparse
import base64
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
from http.client import HTTPConnection
import json
import subprocess
import time
import uuid

from lab7 import K, NS, ROOT, kube, ready_pods, sync


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


@contextmanager
def forward(service, port):
    process = subprocess.Popen([*K, "port-forward", "svc/" + service, f"{port}:8085"],
                               stdout=subprocess.DEVNULL)
    client = HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        for _ in range(100):
            check(process.poll() is None, f"Échec du port-forward de {service}")
            try:
                client.connect()
                break
            except ConnectionRefusedError:
                time.sleep(0.1)
        else:
            raise TimeoutError(service)
        yield client
    finally:
        client.close()
        process.terminate()
        process.wait()


def request(client, path, expected=200, body=None, key=None):
    headers = {"Content-Type": "application/json"}
    if key:
        headers["X-Internal-Key"] = key
    method = "POST" if body is not None else "GET"
    client.request(method, path, json.dumps(body) if body is not None else None, headers)
    response = client.getresponse()
    raw = response.read()
    check(response.status == expected, f"{method} {path} : HTTP {response.status}, attendu {expected}")
    return json.loads(raw), response.getheader("X-Upstream")


def rest():
    encoded = kube("get", "secret", "payments-lab7", "-o", "jsonpath={.data.INTERNAL_KEY}")
    key = base64.b64decode(encoded).decode()
    order = {"id": "lab7-" + uuid.uuid4().hex, "userId": "system", "total": 125}
    prefix = "/internal/payments/" + order["id"]
    body = {"order": order, "method": "CARD"}
    with forward("payments", 28085) as direct, forward("payments-nginx", 18085) as proxy:
        health, _ = request(direct, "/health")
        check(health == {"service": "payments", "status": "UP"}, "Santé Payments")
        request(direct, "/api/payments", 401)
        request(proxy, prefix + "/capture", 403, body)
        first, _ = request(proxy, prefix + "/capture", body=body, key=key)
        again, _ = request(proxy, prefix + "/capture", body=body, key=key)
        check(first["status"] == "SUCCESS" and first["id"] == again["id"], "Capture idempotente")
        request(proxy, prefix + "/refund", body={}, key=key)
        rows, _ = request(direct, "/api/payments", key=key)
        matching = [p for p in rows if p["orderId"] == order["id"]]
        check(len(matching) == 1 and matching[0]["status"] == "REFUNDED", "Remboursement")
        request(proxy, prefix + "/capture", 409, body, key)
    return {"health": health, "unauthenticatedList": 401, "unauthorizedCapture": 403,
            "capture": first["status"], "samePaymentOnRetry": True,
            "afterRefund": matching[0]["status"], "recapture": 409}


def measure(pods=None):
    counts = Counter()
    retries = []
    with forward("payments-nginx", 18085) as proxy:
        for _ in range(60):
            data, route = request(proxy, "/health")
            check(data == {"service": "payments", "status": "UP"} and route, "Réponse NGINX")
            if "," in route:
                retries.append(route)
            counts[route.split(",")[-1].strip().rsplit(":", 1)[0]] += 1
    if pods:
        check(counts == dict(zip(pods.values(), [10, 20, 30])), f"Répartition inattendue : {counts}")
    return {"hits": dict(counts), "retries": retries}


def verify(failure):
    pods = sync()
    result = {"utc": datetime.now(timezone.utc).isoformat(), "namespace": NS,
              "podsBefore": pods, "rest": rest(), "before": measure(pods)}
    if failure:
        target = next(iter(pods))
        print(kube("delete", "pod", target, "--wait=false"))
        try:
            replacement = ready_pods(exclude=target)
            check(len(set(replacement) - set(pods)) == 1, "Remplacement du pod")
            result["stale"] = measure()
        finally:
            result["podsAfter"] = sync()
        result["after"] = measure(result["podsAfter"])
    result["status"] = "PASS"
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--failure", action="store_true", help="Remplacer un pod Payments de test")
    args = parser.parse_args()
    result = verify(args.failure)
    output = ROOT / "results" / ("failure.json" if args.failure else "rest.json")
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(output, result)
