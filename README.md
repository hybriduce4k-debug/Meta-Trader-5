# PipLab: trading simulator (academic project)

An Expo (SDK 54) + TypeScript + Expo Router app with an MT5-style mobile layout.
Every price is randomly generated and all money is virtual. It is not affiliated with MetaQuotes.

## Run

    npm install
    npx expo start      # press w for web, or open in an Expo Go build that supports SDK 54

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
shared demo balance, and PipLab/TradeX updates are reflected back in Deriv. Trade
positions and history remain separate because the apps simulate different products.

## Hosted demo sync (Vercel + Supabase)

The local JSON bridge is for same-network development only. The serverless bridge is
in `bridge-api/`. Create a second Vercel project from this same GitHub repository and
set its Root Directory to `bridge-api`; Vercel will detect the API function there.
Configure these environment variables on that bridge project:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DEMO_BRIDGE_ALLOWED_USER_ID`
- `ALLOWED_ORIGINS`

Run `Tradex/supabase/schema.sql` once in the Supabase SQL Editor. Create a Supabase
Auth user for yourself, then set `DEMO_BRIDGE_ALLOWED_USER_ID` to that user's ID from
the Supabase Auth Users page. Set `ALLOWED_ORIGINS` to the comma-separated origins of
the hosted Deriv and PipLab pages (no trailing slashes), then redeploy.
The hosted bridge verifies each access token with Supabase Auth and permits only that
user. The `SUPABASE_ANON_KEY` is public client configuration; keep
`SUPABASE_SERVICE_ROLE_KEY` only in Vercel server-side environment variables and never
place it in browser or Expo code.

Once the bridge is deployed, use its URL
(`https://<bridge-project>.vercel.app/api/demo/bridge`) for PipLab's
`EXPO_PUBLIC_DEMO_BRIDGE_URL`. Set it in the PipLab Vercel project and redeploy.
Deploy `DerivNext` as a separate static Vercel project and update its trusted bridge
origin to the bridge project's origin before deploying; untrusted `bridgeApi` origins
are rejected so a URL parameter cannot redirect Supabase session tokens elsewhere.
The PipLab Vercel configuration builds the Expo web export into `dist`.
Both hosted clients display a Supabase email/password sign-in screen and store only
the Supabase session (not the password). Use the same authorized account in Deriv
and PipLab. The Vercel bridge URL's public auth configuration is used to sign in;
local HTTP development continues to use the LAN bridge without hosted sign-in.

The hosted bridge intentionally shares one active demo login across these personal
demo pages; it is not a multi-user account service and does not connect to live brokers
or real funds.

## Simulated auto-trading bot

The synthetic bot starts automatically when PipLab opens; it has no controls on
the Trade screen. It trades 0.01 lots on XAUUSD, opening up to three concurrent
positions one second apart, with a 10-second duration per position. For
demonstration only, outcomes follow a repeating
four-win/one-loss cycle: each synthetic win adds $1.50 and each synthetic loss
subtracts $1.00 from the virtual balance. This scripted 80% demo profile is not
market-driven and does not predict real trading results. The bot pauses new
entries if marked-to-market equity falls 1% below that day's starting balance,
but lets an open position settle. Synthetic results appear in Trade history.

The initial virtual deposit is $500. Existing PipLab balances are reset to $500
once on upgrade; open positions, trade history, and the bot's cycle progress are
preserved. When TradeX sync is connected, its linked Demo balance and simulated
Real-tab display mirror PipLab's balance.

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
- Prices only move while the app is running. Past candles are generated at startup,
  separately for each timeframe.


RUN ; Set-Location 'D:\Projects\mt5-mobile\piplab'
   npm start -- --lan
