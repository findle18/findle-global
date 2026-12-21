#!/usr/bin/env python3
"""Curl-level check of the local CRM build with a cookie-injected session.

Creates a synthetic admin (Auth Admin API), exchanges a password grant for
tokens, builds the @supabase/ssr session cookie (base64url, chunked at 3180
chars exactly like the library), then curls the local server:
  /crm        -> 308 to /admin/crm
  /admin/crm  -> 307 to /admin/login (no cookie)
  /admin/crm  -> 200 with the CRM shell (with cookie)
Deletes the synthetic admin on exit. Run while `next start -p 3100` serves
the local production build.
Usage: python3 scripts/check-crm-auth.py
"""
import base64
import json
import subprocess
import sys
import time

SB_API = "/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py"
PROJECT = "dtmgulknjiogxnrcutgl"
SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
BASE = "http://localhost:3100"
COOKIE_KEY = "sb-dtmgulknjiogxnrcutgl-auth-token"
MAX_CHUNK = 3180


def sb_api(method, path, payload=None):
    args = ["python3", SB_API, method, path]
    if payload is not None:
        args.append(json.dumps(payload))
    r = subprocess.run(args, capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError(f"sb_api {method} {path} failed: {r.stderr[:300]}")
    lines = [l for l in r.stdout.splitlines() if not l.startswith("userConfirmation")]
    return json.loads("\n".join(lines) or "[]")


def service_key():
    d = sb_api("GET", f"/v1/projects/{PROJECT}/api-keys")
    keys = d if isinstance(d, list) else d.get("api_keys", [])
    k = next((x for x in keys if x.get("name") == "service_role"
              and (x.get("api_key") or "").startswith("eyJhbGciOi")), None)
    if not k:
        raise RuntimeError("service_role key not found")
    return k["api_key"]


def curl(method, url, key, body=None):
    args = ["curl", "-sS", "--max-time", "30",
            "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}"]
    if body is not None:
        args += ["-H", "Content-Type: application/json", "-d", json.dumps(body)]
    args += ["-X", method, url]
    r = subprocess.run(args, capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError(f"curl {method} {url} failed: {r.stderr[:300]}")
    try:
        return json.loads(r.stdout)
    except json.JSONDecodeError:
        return {"raw": r.stdout}


def curl_local(path, cookie_args=None):
    args = ["curl", "-sS", "-o", "/dev/null", "-w", "%{http_code} %{redirect_url}",
            "--max-time", "30"]
    if cookie_args:
        args += ["-H", f"Cookie: {cookie_args}"]
    args.append(BASE + path)
    r = subprocess.run(args, capture_output=True, text=True, timeout=60)
    return r.stdout.strip()


def curl_local_body(path, cookie_args):
    args = ["curl", "-sS", "--max-time", "30",
            "-H", f"Cookie: {cookie_args}", BASE + path]
    r = subprocess.run(args, capture_output=True, text=True, timeout=60)
    return r.stdout


def main():
    key = service_key()
    stamp = str(int(time.time()))
    email = f"crm-r2-curl-{stamp}@example.invalid"
    password = f"CurlR2-{stamp}-xQ!"
    admin = curl("POST", f"{SUPABASE_URL}/auth/v1/admin/users", key, {
        "email": email, "password": password,
        "email_confirm": True, "app_metadata": {"role": "admin"},
    })
    admin_id = admin.get("id")
    assert admin_id, f"admin create failed: {json.dumps(admin)[:300]}"
    print(f"synthetic admin created: {admin_id}")
    try:
        # Password grant -> session tokens.
        tok = curl("POST", f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
                   key, {"email": email, "password": password})
        assert tok.get("access_token"), f"token grant failed: {json.dumps(tok)[:300]}"
        session = {
            "access_token": tok["access_token"],
            "refresh_token": tok["refresh_token"],
            "expires_at": int(time.time()) + int(tok.get("expires_in", 3600)),
            "token_type": tok.get("token_type", "bearer"),
            "user": tok["user"],
        }
        value = "base64-" + base64.urlsafe_b64encode(
            json.dumps(session).encode()).decode().rstrip("=")
        chunks = [value[i:i + MAX_CHUNK] for i in range(0, len(value), MAX_CHUNK)]
        if len(chunks) == 1:
            cookie = f"{COOKIE_KEY}={chunks[0]}"
        else:
            cookie = "; ".join(f"{COOKIE_KEY}.{i}={c}" for i, c in enumerate(chunks))
        print(f"session cookie: {len(chunks)} chunk(s), {len(value)} chars")

        # 1. /crm redirects to /admin/crm (no auth needed for the redirect).
        r1 = curl_local("/crm")
        print(f"/crm -> {r1}")
        assert r1.startswith("308") and r1.endswith("/admin/crm"), "redirect wrong"

        # 2. /admin/crm without a session bounces to /admin/login.
        r2 = curl_local("/admin/crm")
        print(f"/admin/crm (anon) -> {r2}")
        assert r2.startswith("307") and "/admin/login" in r2, "anon should bounce"

        # 3. /admin/crm with the session cookie returns 200 + CRM shell.
        body = curl_local_body("/admin/crm", cookie)
        print(f"/admin/crm (authed) -> {len(body)} bytes")
        assert "CRM — Leads" in body, "H1 missing from authed HTML"
        assert "Release 2" in body, "Release 2 label missing from authed HTML"
        assert "Loading leads" in body or "Total leads" in body, "CRM shell missing"
        print("PASS — all curl checks")
    finally:
        curl("DELETE", f"{SUPABASE_URL}/auth/v1/admin/users/{admin_id}", key)
        print("synthetic admin deleted")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(f"FAIL — {e}")
        sys.exit(1)
