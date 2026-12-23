import json
import math
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import MetaTrader5 as mt5


PORT = int(os.environ.get("PIPLAB_MT5_BRIDGE_PORT", "4174"))
MAX_QUOTE_AGE_MS = 120_000
APP_SYMBOLS = (
    "XAGUSD", "XAUUSD", "XPDUSD", "XPTUSD", "XAUEUR", "XAGEUR",
    "BCHUSD", "BNBUSD", "BTCUSD", "DSHUSD", "EURUSD", "GBPUSD",
    "USDJPY", "V75",
)
TIMEFRAMES = {
    "M1": mt5.TIMEFRAME_M1,
    "M5": mt5.TIMEFRAME_M5,
    "M15": mt5.TIMEFRAME_M15,
    "H1": mt5.TIMEFRAME_H1,
    "H4": mt5.TIMEFRAME_H4,
    "D1": mt5.TIMEFRAME_D1,
}
PRODUCTION_ORIGINS = {"https://meta-trader-5-nine.vercel.app"}
LOCAL_ORIGIN = re.compile(r"^http://(?:localhost|127\.0\.0\.1)(?::\d+)?$")
mt5_lock = threading.Lock()
last_tick_seen = {}


def connection_error():
    if not mt5.initialize():
        return f"Could not connect to the running MT5 terminal: {mt5.last_error()}"
    terminal = mt5.terminal_info()
    if terminal is None or not terminal.connected:
        return "MT5 is open but is not connected to its broker."
    return None


def select_symbol(symbol):
    info = mt5.symbol_info(symbol)
    if info is None:
        return "Symbol is not available from this MT5 broker."
    if not info.visible and not mt5.symbol_select(symbol, True):
        return f"Could not enable {symbol} in MT5 Market Watch: {mt5.last_error()}"
    return None


def get_quotes(requested):
    error = connection_error()
    if error:
        return None, error

    quotes = {}
    unavailable = {}
    for symbol in requested:
        error = select_symbol(symbol)
        if error:
            unavailable[symbol] = error
            continue

        tick = mt5.symbol_info_tick(symbol)
        if tick is None or not math.isfinite(tick.bid) or not math.isfinite(tick.ask) or tick.bid <= 0 or tick.ask <= 0:
            unavailable[symbol] = f"No current MT5 quote is available for {symbol}."
            continue

        tick_time = int(getattr(tick, "time_msc", 0) or tick.time * 1000)
        observed_at = time.monotonic()
        previous_tick = last_tick_seen.get(symbol)
        if previous_tick is None or previous_tick[0] != tick_time:
            last_tick_seen[symbol] = (tick_time, observed_at)
        elif observed_at - previous_tick[1] > MAX_QUOTE_AGE_MS / 1000:
            unavailable[symbol] = f"The last MT5 quote for {symbol} is stale."
            continue

        bars = mt5.copy_rates_from_pos(symbol, mt5.TIMEFRAME_D1, 0, 1)
        daily = bars[0] if bars is not None and len(bars) else None
        quotes[symbol] = {
            "bid": float(tick.bid),
            "ask": float(tick.ask),
            "time": tick_time,
            "high": float(daily["high"]) if daily is not None else float(tick.bid),
            "low": float(daily["low"]) if daily is not None else float(tick.bid),
        }

    return {"connected": True, "quotes": quotes, "unavailable": unavailable}, None


def get_candles(symbol, timeframe, count):
    error = connection_error()
    if error:
        return None, error
    error = select_symbol(symbol)
    if error:
        return None, error

    rates = mt5.copy_rates_from_pos(symbol, TIMEFRAMES[timeframe], 0, count)
    if rates is None or len(rates) == 0:
        return None, f"MT5 has no {timeframe} candle history available for {symbol}."

    candles = [
        {
            "time": int(bar["time"]) * 1000,
            "open": float(bar["open"]),
            "high": float(bar["high"]),
            "low": float(bar["low"]),
            "close": float(bar["close"]),
        }
        for bar in rates
    ]
    return {"connected": True, "symbol": symbol, "timeframe": timeframe, "candles": candles}, None


def is_allowed_origin(origin):
    return origin in PRODUCTION_ORIGINS or bool(LOCAL_ORIGIN.fullmatch(origin))


class RequestHandler(BaseHTTPRequestHandler):
    def send_json(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Vary", "Origin")
        origin = self.headers.get("Origin")
        if origin and is_allowed_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            if self.headers.get("Access-Control-Request-Private-Network") == "true":
                self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if not is_allowed_origin(origin):
            self.send_error(403, "Origin is not allowed")
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/market/health":
            with mt5_lock:
                error = connection_error()
                account = mt5.account_info() if error is None else None
            self.send_json(200 if error is None else 503, {
                "connected": error is None,
                "source": "MetaTrader 5",
                "server": account.server if account else None,
                "error": error,
            })
            return

        if parsed.path == "/api/market/quotes":
            params = parse_qs(parsed.query)
            requested = params.get("symbols", [",".join(APP_SYMBOLS)])[0].split(",")
            requested = list(dict.fromkeys(symbol for symbol in requested if symbol in APP_SYMBOLS))
            if not requested:
                self.send_json(400, {"error": "Request at least one supported symbol."})
                return
            with mt5_lock:
                result, error = get_quotes(requested)
            self.send_json(503 if error else 200, {"connected": False, "error": error} if error else result)
            return

        if parsed.path == "/api/market/candles":
            params = parse_qs(parsed.query)
            symbol = params.get("symbol", [""])[0]
            timeframe = params.get("timeframe", [""])[0]
            try:
                count = int(params.get("count", ["140"])[0])
            except ValueError:
                self.send_json(400, {"error": "Candle count must be an integer."})
                return
            if symbol not in APP_SYMBOLS or timeframe not in TIMEFRAMES or not 1 <= count <= 500:
                self.send_json(400, {"error": "Use a supported symbol, timeframe, and candle count from 1 to 500."})
                return
            with mt5_lock:
                result, error = get_candles(symbol, timeframe, count)
            self.send_json(503 if error else 200, {"error": error} if error else result)
            return

        self.send_json(404, {"error": "Not found."})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), RequestHandler)
    print(f"MT5 read-only market bridge listening at http://127.0.0.1:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping MT5 market bridge.")
    finally:
        server.server_close()
        mt5.shutdown()
