import json
import math
import os
import re
import threading
import time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import MetaTrader5 as mt5


PORT = int(os.environ.get("PIPLAB_MT5_BRIDGE_PORT", "4174"))
MAX_QUOTE_AGE_MS = 120_000
BOT_RUNNER_STALE_MS = 5_000
APP_SYMBOLS = (
    "XAGUSD", "XAUUSD", "XPDUSD", "XPTUSD", "XAUEUR", "XAGEUR",
    "BCHUSD", "BNBUSD", "BTCUSD", "DSHUSD", "EURUSD", "GBPUSD",
    "USDJPY", "V75",
)
BOT_DEFAULTS = {
    "enabled": False,
    "symbol": "XAUUSD",
    "lots": 0.01,
    "maxPositions": 1,
    "direction": "auto",
    "durationSeconds": 30,
    "restartId": 0,
    "updatedAt": 0,
}
TIMEFRAMES = {
    "M1": mt5.TIMEFRAME_M1,
    "M5": mt5.TIMEFRAME_M5,
    "M15": mt5.TIMEFRAME_M15,
    "H1": mt5.TIMEFRAME_H1,
    "H4": mt5.TIMEFRAME_H4,
    "D1": mt5.TIMEFRAME_D1,
}
PRODUCTION_ORIGINS = {"https://meta-trader-5-nine.vercel.app"}
PRODUCTION_ORIGINS.add("https://mt5-bot-dashboard.vercel.app")
LOCAL_ORIGIN = re.compile(r"^http://(?:localhost|127\.0\.0\.1)(?::\d+)?$")
mt5_lock = threading.Lock()
bot_lock = threading.Lock()
last_tick_seen = {}
bot_control_path = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "PipLab" / "bot-control.json"


def valid_bot_settings(value):
    settings = {key: value[key] for key in BOT_DEFAULTS if key in value}
    symbol = settings.get("symbol", BOT_DEFAULTS["symbol"])
    lots = settings.get("lots", BOT_DEFAULTS["lots"])
    max_positions = settings.get("maxPositions", BOT_DEFAULTS["maxPositions"])
    direction = settings.get("direction", BOT_DEFAULTS["direction"])
    duration = settings.get("durationSeconds", BOT_DEFAULTS["durationSeconds"])

    if symbol not in APP_SYMBOLS:
        raise ValueError("Choose a supported market symbol.")
    if not isinstance(lots, (int, float)) or isinstance(lots, bool) or not math.isfinite(lots):
        raise ValueError("Lot size must be a finite number.")
    if lots < 0.01 or lots > 1 or abs(lots * 100 - round(lots * 100)) > 1e-6:
        raise ValueError("Lot size must be from 0.01 to 1.00 in 0.01 steps.")
    if not isinstance(max_positions, int) or isinstance(max_positions, bool) or not 1 <= max_positions <= 4:
        raise ValueError("Maximum positions must be from 1 to 4.")
    if direction not in ("auto", "buy", "sell"):
        raise ValueError("Direction must be auto, buy, or sell.")
    if not isinstance(duration, int) or isinstance(duration, bool) or not 1 <= duration <= 60:
        raise ValueError("Exit duration must be from 1 to 60 seconds.")

    settings = {}
    if "symbol" in value:
        settings["symbol"] = symbol
    if "lots" in value:
        settings["lots"] = round(float(lots), 2)
    if "maxPositions" in value:
        settings["maxPositions"] = max_positions
    if "direction" in value:
        settings["direction"] = direction
    if "durationSeconds" in value:
        settings["durationSeconds"] = duration
    return settings


def load_bot_control():
    saved = {}
    try:
        with bot_control_path.open("r", encoding="utf-8") as file:
            saved = json.load(file)
        if not isinstance(saved, dict):
            saved = {}
    except FileNotFoundError:
        pass
    except (OSError, ValueError):
        print("Ignoring unreadable saved bot configuration.")

    control = dict(BOT_DEFAULTS)
    try:
        control.update(valid_bot_settings(saved))
    except (TypeError, ValueError):
        print("Ignoring invalid saved bot configuration.")
    control["enabled"] = False
    control["restartId"] = saved.get("restartId", 0) if isinstance(saved.get("restartId"), int) else 0
    control["updatedAt"] = int(time.time() * 1000)
    return control


bot_control = load_bot_control()
bot_runtime = {
    "lastHeartbeatAt": 0,
    "runnerStartedAt": 0,
    "feedStatus": "disconnected",
    "marketDataMode": "mt5",
    "latencyMs": None,
    "server": None,
    "availableSymbols": [],
    "balance": None,
    "equity": None,
    "freeMargin": None,
    "profit": None,
    "openBotPositions": 0,
    "stats": {"closed": 0, "wins": 0, "losses": 0, "winRate": None, "profit": 0},
}


def save_bot_control(control):
    bot_control_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = bot_control_path.with_suffix(".tmp")
    saved = {key: control[key] for key in ("symbol", "lots", "maxPositions", "direction", "durationSeconds", "restartId")}
    with temporary_path.open("w", encoding="utf-8") as file:
        json.dump(saved, file)
    os.replace(temporary_path, bot_control_path)


def bot_snapshot():
    now = int(time.time() * 1000)
    with bot_lock:
        runner = dict(bot_runtime)
        runner["availableSymbols"] = list(bot_runtime["availableSymbols"])
        runner["stats"] = dict(bot_runtime["stats"])
        runner["online"] = now - runner["lastHeartbeatAt"] <= BOT_RUNNER_STALE_MS
        runner["uptimeSeconds"] = max(0, (now - runner["runnerStartedAt"]) // 1000) if runner["online"] else 0
        return {"control": dict(bot_control), "runner": runner}


def update_bot_control(payload):
    global bot_control
    allowed = {"enabled", "symbol", "lots", "maxPositions", "direction", "durationSeconds", "restart"}
    if not isinstance(payload, dict) or set(payload) - allowed:
        raise ValueError("Bot control contains unsupported fields.")
    settings = valid_bot_settings(payload)
    if "enabled" in payload and not isinstance(payload["enabled"], bool):
        raise ValueError("Enabled must be a boolean.")
    if "restart" in payload and not isinstance(payload["restart"], bool):
        raise ValueError("Restart must be a boolean.")
    with bot_lock:
        next_control = dict(bot_control)
        next_control.update(settings)
        if "enabled" in payload:
            next_control["enabled"] = payload["enabled"]
        if payload.get("restart") is True:
            next_control["enabled"] = True
            next_control["restartId"] += 1
        next_control["updatedAt"] = max(int(time.time() * 1000), bot_control["updatedAt"] + 1)
        save_bot_control(next_control)
        bot_control = next_control
    return bot_snapshot()


def update_bot_runtime(payload):
    required = {
        "feedStatus", "marketDataMode", "latencyMs", "server", "availableSymbols",
        "balance", "equity", "freeMargin", "profit", "openBotPositions", "stats",
    }
    if not isinstance(payload, dict) or set(payload) != required:
        raise ValueError("Bot status payload is incomplete or contains unsupported fields.")
    if payload["feedStatus"] not in ("simulated", "connecting", "connected", "disconnected"):
        raise ValueError("Invalid market feed status.")
    if payload["marketDataMode"] not in ("mt5", "simulated"):
        raise ValueError("Invalid market data mode.")
    if payload["latencyMs"] is not None and (
        not isinstance(payload["latencyMs"], (int, float))
        or isinstance(payload["latencyMs"], bool)
        or not math.isfinite(payload["latencyMs"])
        or not 0 <= payload["latencyMs"] <= 60_000
    ):
        raise ValueError("Invalid feed latency.")
    if payload["server"] is not None and (not isinstance(payload["server"], str) or len(payload["server"]) > 128):
        raise ValueError("Invalid MT5 server name.")
    if not isinstance(payload["availableSymbols"], list) or any(symbol not in APP_SYMBOLS for symbol in payload["availableSymbols"]):
        raise ValueError("Invalid available symbols.")
    for key in ("balance", "equity", "freeMargin", "profit"):
        if not isinstance(payload[key], (int, float)) or isinstance(payload[key], bool) or not math.isfinite(payload[key]):
            raise ValueError(f"Invalid account {key}.")
    if not isinstance(payload["openBotPositions"], int) or not 0 <= payload["openBotPositions"] <= 4:
        raise ValueError("Invalid open bot position count.")

    stats = payload["stats"]
    if not isinstance(stats, dict) or set(stats) != {"closed", "wins", "losses", "winRate", "profit"}:
        raise ValueError("Invalid bot statistics.")
    for key in ("closed", "wins", "losses"):
        if not isinstance(stats[key], int) or stats[key] < 0:
            raise ValueError("Invalid bot trade count.")
    if stats["wins"] + stats["losses"] > stats["closed"]:
        raise ValueError("Bot wins and losses exceed the closed trade count.")
    if stats["winRate"] is not None and (
        not isinstance(stats["winRate"], (int, float))
        or isinstance(stats["winRate"], bool)
        or not math.isfinite(stats["winRate"])
        or not 0 <= stats["winRate"] <= 100
    ):
        raise ValueError("Invalid bot win rate.")
    if not isinstance(stats["profit"], (int, float)) or isinstance(stats["profit"], bool) or not math.isfinite(stats["profit"]):
        raise ValueError("Invalid bot profit.")

    now = int(time.time() * 1000)
    with bot_lock:
        if now - bot_runtime["lastHeartbeatAt"] > BOT_RUNNER_STALE_MS:
            bot_runtime["runnerStartedAt"] = now
        bot_runtime.update({
            "lastHeartbeatAt": now,
            "feedStatus": payload["feedStatus"],
            "marketDataMode": payload["marketDataMode"],
            "latencyMs": payload["latencyMs"],
            "server": payload["server"],
            "availableSymbols": list(dict.fromkeys(payload["availableSymbols"])),
            "balance": float(payload["balance"]),
            "equity": float(payload["equity"]),
            "freeMargin": float(payload["freeMargin"]),
            "profit": float(payload["profit"]),
            "openBotPositions": payload["openBotPositions"],
            "stats": dict(stats),
        })
    return bot_snapshot()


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
    def log_message(self, format, *args):
        if len(args) > 1 and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)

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
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")
        self.end_headers()

    def read_json_body(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ValueError("Invalid request body length.") from error
        if length <= 0 or length > 1_000_000:
            raise ValueError("Request body must be between 1 byte and 1 MB.")
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise ValueError("Request body must contain valid JSON.") from error

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/bot/control":
            self.send_json(200, bot_snapshot())
            return

        if parsed.path == "/api/bot/status":
            self.send_json(200, bot_snapshot()["runner"])
            return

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

    def do_POST(self):
        origin = self.headers.get("Origin")
        if origin and not is_allowed_origin(origin):
            self.send_json(403, {"error": "Origin is not allowed."})
            return

        parsed = urlparse(self.path)
        if parsed.path not in ("/api/bot/control", "/api/bot/status"):
            self.send_json(404, {"error": "Not found."})
            return

        try:
            payload = self.read_json_body()
            result = update_bot_control(payload) if parsed.path == "/api/bot/control" else update_bot_runtime(payload)
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
            return
        except OSError as error:
            print(f"Could not save local bot control: {error}")
            self.send_json(503, {"error": "Local bot control storage is unavailable."})
            return

        self.send_json(200, result)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), RequestHandler)
    print(f"MT5 market and simulated bot control bridge listening at http://127.0.0.1:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping MT5 market bridge.")
    finally:
        server.server_close()
        mt5.shutdown()
