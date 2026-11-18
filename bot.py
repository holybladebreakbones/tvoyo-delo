#!/usr/bin/env python3
"""Minimal Telegram bot: /start -> Open Mini App button."""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_PATH = ROOT / ".env"
DEFAULT_MINI_APP_URL = "https://commented-urls-interface-foster.trycloudflare.com"


def load_env(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    if not path.exists():
        return data
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        data[key.strip()] = value.strip().strip('"').strip("'")
    return data


def api(token: str, method: str, payload: dict | None = None) -> dict:
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = None
    headers = {}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def send_start(token: str, chat_id: int, mini_app_url: str) -> None:
    keyboard = {
        "inline_keyboard": [
            [
                {
                    "text": "Открыть",
                    "web_app": {"url": mini_app_url},
                }
            ]
        ]
    }
    api(
        token,
        "sendMessage",
        {
            "chat_id": chat_id,
            "text": "Нажми кнопку, чтобы открыть Mini App:",
            "reply_markup": keyboard,
        },
    )


def main() -> None:
    env = load_env(ENV_PATH)
    token = os.environ.get("BOT_TOKEN") or env.get("BOT_TOKEN")
    mini_app_url = (
        os.environ.get("MINI_APP_URL")
        or env.get("MINI_APP_URL")
        or DEFAULT_MINI_APP_URL
    )
    if not token:
        raise SystemExit("BOT_TOKEN is missing. Put it in .env")

    me = api(token, "getMe")
    if not me.get("ok"):
        raise SystemExit("getMe failed")
    print(f"Bot @{me['result']['username']} started. Mini App: {mini_app_url}")

    offset = 0
    while True:
        try:
            updates = api(
                token,
                "getUpdates",
                {"offset": offset, "timeout": 30, "allowed_updates": ["message"]},
            )
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            print(f"network error: {exc}; retry in 3s")
            time.sleep(3)
            continue
        except Exception as exc:  # noqa: BLE001 — keep polling loop alive
            print(f"getUpdates error: {exc}; retry in 3s")
            time.sleep(3)
            continue

        if not updates.get("ok"):
            time.sleep(1)
            continue

        for update in updates.get("result", []):
            offset = update["update_id"] + 1
            message = update.get("message") or {}
            text = (message.get("text") or "").strip()
            chat = message.get("chat") or {}
            chat_id = chat.get("id")
            if not chat_id:
                continue
            if text.startswith("/start"):
                try:
                    send_start(token, chat_id, mini_app_url)
                    print(f"/start -> chat {chat_id}")
                except Exception as exc:  # noqa: BLE001
                    print(f"send_start failed for {chat_id}: {exc}")


if __name__ == "__main__":
    main()
