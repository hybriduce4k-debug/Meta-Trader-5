# PipLab: MT5-style trading simulator

An Expo (SDK 54) + TypeScript + Expo Router app with an MT5-style mobile layout.
The market source can be switched between the connected desktop MT5 terminal and locally
simulated prices. PipLab orders and account balances remain virtual; it is not affiliated
with MetaQuotes.

## Run

    npm install
    npx expo start      # press w for web, or open in an Expo Go build that supports SDK 54

## Local MT5 market and bot-control bridge

On Windows, keep the desktop MetaTrader 5 terminal open and connected to the broker
whose prices you want. Install and start the local bridge:

    py -3.14 -m pip install -r mt5-bridge\requirements.txt
    py -3.14 mt5-bridge\server.py

The bridge listens only on `127.0.0.1:4174`. It reads current bid/ask quotes and candle
history from the terminal; supported symbols are enabled in MT5 Market Watch as needed.
It also stores shared settings for PipLab's simulated Auto Bot and reports whether the
PipLab app is currently running. It never sends orders to the broker.

PipLab orders remain simulated, and trade actions are blocked while the feed is
disconnected or a symbol has no current quote. In PipLab Settings, turn on **MT5 live
prices**. To control the Auto Bot from its separate dashboard, keep both the bridge and
PipLab app running on this computer; the PipLab app executes the simulated bot.

The hosted PipLab page and the separate bot dashboard can use this local bridge only in
a browser on the same computer as the MT5 terminal. The browser may ask permission for
local-network access. Mobile devices and other computers cannot reach this loopback-only
service; a separate secured relay is needed for those.

## TradeX demo balance sync

For Expo Go, run the TradeX dashboard server on the computer with `cd ../Tradex && npm run dev`,
then start Expo with `npx expo start --lan`. Keep both on the same Wi-Fi network. Open the
dashboard at `http://localhost:4173`, select Demo, and press that account's Trade button.
Scan Expo's terminal QR code with Expo Go. Trades made in the mobile simulator and its
automatically running synthetic bot update the selected TradeX Demo account's balance,
equity, floating P/L, positions, and pending orders over the local network.

Keep the TradeX server running while syncing. TradeX saves Demo account state locally,
and PipLab keeps its account in device storage, so the balance survives closing either
app and continues from the saved amount on the next trade. This is local demo use only;
it does not connect to a real broker or sync over the internet. On desktop web, the
existing Trade button popup bridge continues to work too.

The Deriv Trader demo page in `D:\Projects\DerivNext` can also share the selected TradeX
Demo balance with PipLab. Serve that HTML page from a local HTTP server on the same
computer/network and keep the TradeX server running. Deriv options trades update the
shared demo balance, and PipLab/TradeX updates are reflected back in Deriv. Closed
simulated trades and open positions are also shared; positions opened in the other app
are view-only and must be managed from their originating app.

## Hosted demo sync (Vercel + Supabase)

The dedicated bridge project provides the shared serverless endpoint at
`https://meta-trader-5-bridge-api-uud8.vercel.app/api/demo/bridge`. Configure these
environment variables on the `meta-trader-5-bridge-api-uud8` Vercel project:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`)
- `ALLOWED_ORIGINS`

Run `bridge-api/supabase/schema.sql` in the Supabase SQL Editor. It creates storage
tables dedicated to the shared bridge and leaves any existing `demo_accounts` table
untouched. Set `ALLOWED_ORIGINS`
to `https://meta-trader-5-nine.vercel.app,https://deriv578.vercel.app` and redeploy
the bridge project. After updating the bridge code, run the schema file again to update
the merge function; it is safe to rerun and does not recreate or clear stored accounts.
The bridge is public and accepts simulated demo-balance updates without sign-in;
`ALLOWED_ORIGINS` is browser CORS, not authentication. Use this only for simulated
data, never live-account data or credentials. Keep `SUPABASE_SERVICE_ROLE_KEY` only
in Vercel server-side environment variables. For new Supabase keys, use the
`sb_secret_...` key as `SUPABASE_SECRET_KEY`; never use the publishable key here.

PipLab and DerivNext use `EXPO_PUBLIC_DEMO_BRIDGE_URL` when set. Set it in both
projects to `https://meta-trader-5-bridge-api-uud8.vercel.app/api/demo/bridge` and
redeploy both apps. The source defaults to the same hosted bridge. Local HTTP
development in PipLab continues to use the LAN bridge unless the environment variable
overrides it.
The PipLab Vercel configuration builds the Expo web export into `dist`.

The bridge intentionally shares one active demo login across the public demo pages;
it is not a multi-user account service and does not connect to live brokers or real funds.

## Simulated auto-trading bot

The auto bot is off by default. Start or stop it from Settings or the separate bot
dashboard; both controls share the local bridge's state. Its shared configuration includes
symbol, lot size, maximum positions, direction, and timed exit duration. Defaults are
0.01 lots on XAUUSD, one position, auto direction, and a 30-second duration.
Synthetic-market bot trades settle at randomized outcomes from -$0.25 to +$0.25;
both floating and closed P/L use the same contract-size and currency-conversion
math as other simulated positions. With MT5 live prices, bot positions close at
the current quote after their duration, so virtual P/L follows the market.
Neither mode sends real orders. The bot pauses new entries if marked-to-market
equity falls 1% below that day's starting balance, but lets an open position
settle. Synthetic results appear in Trade history; previously recorded results
are unchanged.

The simulator calculates Forex margin from lot size, contract size, account
leverage (1:500 in this demo), and conversion of the base currency to USD.
Non-USD quote currencies are converted using the applicable live/simulated
currency quote; margin is revalued from current quotes. This is a simulator
estimate, not the broker's exact margin: MT5 brokers can apply symbol-specific
calculation modes, leverage, margin rates, account currency, and other rules.
MT5 provides `OrderCalcMargin` and `OrderCalcProfit` for estimates using the
connected account and symbol configuration. This app reads quotes only and
continues to simulate all orders and account math. See the [MT5
`OrderCalcMargin`](https://www.mql5.com/en/docs/trading/ordercalcmargin) and
[`OrderCalcProfit`](https://www.mql5.com/en/docs/trading/ordercalcprofit)
references.

## MT5-style chart controls

The chart toolbar includes crosshair, indicators, drawing tools, a one-click
trading-panel toggle, and a tile-chart view. The trading panel is visible by
default and shows live simulated SELL quotes in red and BUY quotes in blue
with an editable lot size; tapping either trade button opens a simulated market
position immediately. Tile charts shows four symbols at once; tap a tile to
open it as the main chart. Horizontal, vertical, and trend lines can be added
from the drawing tools menu. Mailbox remains available from the navigation
drawer; the bottom tabs include Settings.

The initial virtual deposit is $500. Set Starting Balance in Settings changes
the current account balance and the amount used by future demo resets. The
deposit shown in History follows that configured starting balance. When TradeX
sync is connected, its linked Demo balance and simulated Real-tab display mirror
PipLab's balance.

To choose a different shared starting amount, open **Settings → Set Starting
Balance** in PipLab. This sets an exact USD amount from $1 to $1,000,000,000
(up to two decimal places), clears open positions and pending orders, preserves
closed history, and stops the auto bot. The connected Deriv demo account receives
the new balance through the shared bridge.

## Check

    npm run typecheck
    npm test            # trading engine tests

## Layout

    src/app/         routes only (Expo Router)
    src/screens/     Quotes, Charts, New Order, Trade, History, Messages, Journal/News/Settings
    src/components/  chart, split-digit price, sheets, drawer, account header
    src/store/       engine.ts (pure logic), market, trading (persisted) and UI stores
    src/utils/       instruments, P&L and margin math, formatting, indicators
    src/theme/       light and dark colours

## Rules the engine follows

- P&L = price difference x lots x contract size. USDJPY is converted from JPY to USD.
- Margin = lots x contract size x price / 500. For USDJPY the price term is dropped,
  because the contract is already in USD.
- Buys open at ask and close at bid; sells open at bid and close at ask.
- S/L, T/P and pending orders fill at the current tick price, so they can slip.
- There is no automatic stop-out, swap or commission.
- Prices update while the app is running. In simulated mode, past candles are generated
  at startup separately for each timeframe; in MT5 mode, charts load candle history
  from the connected terminal.


RUN ; Set-Location 'D:\Projects\mt5-mobile\piplab'
   npm start -- --lan
