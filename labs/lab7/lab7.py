"""Déployer uniquement Payments dans le cluster local Docker Desktop."""
import argparse
import hashlib
import json
import secrets
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NS = "lab7-payments-solo"
K = ["kubectl", "--context", "docker-desktop", "-n", NS]


def kube(*args, data=None):
    return subprocess.check_output([*K, *args], cwd=ROOT, text=True, input=data).strip()


def ready_pods(exclude=None):
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        items = json.loads(kube("get", "pods", "-l", "app=payments", "-o", "json"))["items"]
        pods = {}
        for pod in items:
            meta, status = pod["metadata"], pod["status"]
            if meta.get("deletionTimestamp") or status["phase"] != "Running":
                continue
            if any(c["type"] == "Ready" and c["status"] == "True"
                   for c in status.get("conditions", [])):
                pods[meta["name"]] = status["podIP"]
        if len(pods) == 3 and exclude not in pods:
            return dict(sorted(pods.items()))
        time.sleep(2)
    raise TimeoutError(f"Trois pods Payments prêts attendus, état obtenu : {pods}")


def sync():
    print(kube("rollout", "status", "deployment/payments", "--timeout=240s"))
    pods = ready_pods()
    config = (ROOT / "nginx.conf").read_text(encoding="utf-8")
    for number, ip in enumerate(pods.values(), 1):
        config = config.replace(f"POD_{number}:", f"{ip}:")
    cm = {"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "payments-nginx"},
          "data": {"nginx.conf": config}}
    print(kube("apply", "-f", "-", data=json.dumps(cm)))
    # Le montage subPath requiert un nouveau pod quand les IP changent.
    manifest = (ROOT / "nginx-deployment.yaml").read_text(encoding="utf-8")
    digest = hashlib.sha256(config.encode()).hexdigest()
    manifest = manifest.replace("CONFIG_SHA256", digest)
    print(kube("apply", "-f", "-", data=manifest))
    print(kube("apply", "-f", "nginx-service.yaml"))
    print(kube("rollout", "status", "deployment/payments-nginx", "--timeout=240s"))
    kube("exec", "deployment/payments-nginx", "--", "nginx", "-t")
    return pods


def deploy():
    if not kube("get", "namespace", NS, "--ignore-not-found"):
        print(kube("create", "namespace", NS))
    if not kube("get", "secret", "payments-lab7", "--ignore-not-found"):
        secret = {"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "payments-lab7"},
                  "stringData": {"INTERNAL_KEY": secrets.token_hex(32), "LAB4": "0"}}
        print(kube("create", "-f", "-", data=json.dumps(secret)))
    print(kube("apply", "-f", "deployment.yaml", "-f", "service.yaml"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["deploy", "sync"])
    if parser.parse_args().action == "deploy":
        deploy()
    print(sync())
