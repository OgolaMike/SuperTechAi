"""Local TCP relay for native MT5 OnTick events -> SuperTech AI WSS gateway.

The MT5 EA connects only to 127.0.0.1. The cloud ingest token remains here,
never in the terminal EA or browser. Stale ticks are dropped on disconnect.
"""
from __future__ import annotations

import json
import logging
import os
import socket
import socketserver
import threading
import time
from typing import Any

import websocket

LOG = logging.getLogger("supertech-mt5-stream-relay")
STREAM_URL = os.environ["STAI_MARKET_STREAM_URL"].rstrip("/")
STREAM_TOKEN = os.environ["STAI_MARKET_STREAM_TOKEN"]
LISTEN_PORT = int(os.getenv("STAI_STREAM_PORT", "8765"))


def valid_tick(value: Any) -> bool:
    return (
        isinstance(value, dict)
        and isinstance(value.get("symbol"), str)
        and 0 < len(value["symbol"]) <= 48
        and isinstance(value.get("bid"), (int, float))
        and isinstance(value.get("ask"), (int, float))
        and 0 <= value["bid"] <= value["ask"]
        and isinstance(value.get("time_msc"), int)
        and value["time_msc"] > 0
    )


class Upstream:
    def __init__(self) -> None:
        self._socket: websocket.WebSocket | None = None
        self._lock = threading.Lock()

    def _connect(self) -> websocket.WebSocket:
        return websocket.create_connection(
            STREAM_URL + "/ws/ingest",
            header=[f"Authorization: Bearer {STREAM_TOKEN}"],
            timeout=5,
            enable_multithread=True,
        )

    def send(self, tick: dict[str, Any]) -> bool:
        payload = json.dumps({"type": "tick", "data": tick}, separators=(",", ":"))
        with self._lock:
            for attempt in range(2):
                try:
                    if self._socket is None or not self._socket.connected:
                        self._socket = self._connect()
                    self._socket.send(payload)
                    return True
                except Exception as exc:
                    LOG.warning("Cloud stream unavailable (%s)", type(exc).__name__)
                    if self._socket is not None:
                        try:
                            self._socket.close()
                        except Exception:
                            pass
                    self._socket = None
                    if attempt == 0:
                        time.sleep(0.1)
            return False

    def close(self) -> None:
        with self._lock:
            if self._socket is not None:
                try:
                    self._socket.close()
                except Exception:
                    pass
                self._socket = None


UPSTREAM = Upstream()


class TickHandler(socketserver.StreamRequestHandler):
    def handle(self) -> None:
        self.request.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        peer = self.client_address[0]
        if peer not in ("127.0.0.1", "::1"):
            LOG.warning("Rejected non-loopback publisher")
            return

        LOG.info("Native MT5 publisher connected")
        while True:
            line = self.rfile.readline(4097)
            if not line:
                break
            if len(line) > 4096 or not line.endswith(b"\n"):
                LOG.warning("Dropped oversized or incomplete tick frame")
                continue
            try:
                tick = json.loads(line)
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            if not valid_tick(tick):
                continue
            tick["source"] = "mt5-on-tick"
            if not UPSTREAM.send(tick):
                LOG.warning("Tick dropped: upstream is unavailable")
        LOG.info("Native MT5 publisher disconnected")


class LocalServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    if not STREAM_TOKEN or not STREAM_URL.startswith("wss://"):
        raise RuntimeError("A WSS endpoint and private ingest token are required")
    logging.basicConfig(
        level=os.getenv("STAI_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(message)s",
    )
    server = LocalServer(("127.0.0.1", LISTEN_PORT), TickHandler)
    LOG.info("Listening only on 127.0.0.1:%s", LISTEN_PORT)
    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.server_close()
        UPSTREAM.close()


if __name__ == "__main__":
    main()
