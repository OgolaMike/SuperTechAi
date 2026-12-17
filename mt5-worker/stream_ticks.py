"""Optional, read-only MT5 tick publisher for the independent market stream.

This sidecar never submits, modifies, or closes trades. It reads ticks from the
already logged-in local MT5 terminal and forwards changed quotes over WSS.
"""
from __future__ import annotations

import json
import logging
import os
import signal
import time
from typing import Any

import MetaTrader5 as mt5
import websocket

STREAM_URL = os.environ["STAI_MARKET_STREAM_URL"].rstrip("/")
STREAM_TOKEN = os.environ["STAI_MARKET_STREAM_TOKEN"]
SYMBOLS = [item.strip() for item in os.getenv("STAI_STREAM_SYMBOLS", "").split(",") if item.strip()]
TERMINAL_PATH = os.getenv("STAI_MT5_TERMINAL_PATH")
SAMPLE_SECONDS = max(0.02, min(0.25, float(os.getenv("STAI_STREAM_SAMPLE_SECONDS", "0.05"))))
LOG = logging.getLogger("supertech-market-stream")
STOP = False


def stop(*_: Any) -> None:
    global STOP
    STOP = True


def connect_mt5() -> None:
    initialized = mt5.initialize(path=TERMINAL_PATH) if TERMINAL_PATH else mt5.initialize()
    if not initialized:
        raise RuntimeError(f"MT5 initialization failed ({mt5.last_error()[0]})")
    terminal = mt5.terminal_info()
    account = mt5.account_info()
    if terminal is None or account is None or not terminal.connected:
        raise RuntimeError("MT5 must be logged in and connected before streaming")
    for symbol in SYMBOLS:
        if not mt5.symbol_select(symbol, True):
            raise RuntimeError(f"MT5 symbol is unavailable: {symbol}")


def run_connection() -> None:
    headers = [f"Authorization: Bearer {STREAM_TOKEN}"]
    socket = websocket.create_connection(STREAM_URL + "/ws/ingest", header=headers, timeout=10)
    socket.settimeout(0.01)
    LOG.info("Connected to SuperTech AI market stream")
    last_seen: dict[str, int] = {}
    try:
        while not STOP:
            for symbol in SYMBOLS:
                tick = mt5.symbol_info_tick(symbol)
                if tick is None:
                    continue
                stamp = int(getattr(tick, "time_msc", 0) or 0)
                if stamp <= last_seen.get(symbol, 0):
                    continue
                last_seen[symbol] = stamp
                event = {
                    "type": "tick",
                    "data": {
                        "symbol": symbol,
                        "bid": float(tick.bid),
                        "ask": float(tick.ask),
                        "last": float(getattr(tick, "last", 0.0)),
                        "volume": float(getattr(tick, "volume", 0.0)),
                        "time_msc": stamp,
                        "source": "mt5-terminal",
                    },
                }
                socket.send(json.dumps(event, separators=(",", ":")))
            try:
                socket.recv()
            except websocket.WebSocketTimeoutException:
                pass
            time.sleep(SAMPLE_SECONDS)
    finally:
        socket.close()


def main() -> None:
    if not SYMBOLS:
        raise RuntimeError("Set STAI_STREAM_SYMBOLS to one or more exact broker symbols")
    if not STREAM_TOKEN:
        raise RuntimeError("Set STAI_MARKET_STREAM_TOKEN")
    logging.basicConfig(level=os.getenv("STAI_LOG_LEVEL", "INFO").upper(),
                        format="%(asctime)s %(levelname)s %(message)s")
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    connect_mt5()
    delay = 1.0
    try:
        while not STOP:
            try:
                run_connection()
                delay = 1.0
            except Exception as exc:
                LOG.warning("Market stream disconnected (%s); retrying", type(exc).__name__)
                time.sleep(delay)
                delay = min(delay * 2, 30.0)
    finally:
        mt5.shutdown()


if __name__ == "__main__":
    main()
