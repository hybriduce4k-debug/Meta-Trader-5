# PipLab: trading simulator (academic project)

An Expo (SDK 54) + TypeScript + Expo Router app with an MT5-style mobile layout.
Every price is randomly generated and all money is virtual. It is not affiliated with MetaQuotes.

## Run

    npm install
    npx expo start      # press w for web, or open in an Expo Go build that supports SDK 54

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

## Mobile chart and trading features

- Charts support bars, candlesticks and line views across nine standard mobile timeframes.
- Chart pan gestures, zoom controls and fit-to-view are available; device rotation supports landscape charting.
- Six practical indicators are available: SMA, EMA, Bollinger Bands, RSI, MACD and ATR.
- Analytical objects include horizontal price lines and two-point trendlines.
- The chart quick-trade panel places simulated market orders at the current bid or ask.
- Depth of Market is a generated demo ladder; its volumes are synthetic and are not executable liquidity.
- Pending orders include buy/sell stop-limit orders; a triggered stop-limit becomes a limit order.
- Price alerts trigger once when the simulated bid crosses the selected level and appear in Messages. Native builds can optionally show device-local notifications after permission is granted; no remote push is sent.
- The community screen is an on-device chat demo with sample messages; it is not connected to other users or a community server.
- News includes hypothetical training bulletins and educational notes, not live market news.
- The monthly chart timeframe uses a synthetic 30-day candle interval.

PipLab is an MT5-style simulator, not a complete MetaTrader replacement. It uses one local demo account,
randomly generated quotes and candles, synthetic market depth, and local-only chat. It has no broker
connection, live market/news provider, shared community service, or remote push-notification backend.
The indicator and drawing catalogs are useful subsets, not the full MT5 catalogs. Live integrations need
provider-specific APIs and server-side handling; do not put provider credentials in this client app.

## Rules the engine follows

- P&L = price difference x lots x contract size. USDJPY is converted from JPY to USD.
- Margin = lots x contract size x price / 500. For USDJPY the price term is dropped,
  because the contract is already in USD.
- Buys open at ask and close at bid; sells open at bid and close at ask.
- S/L, T/P and pending orders fill at the current tick price, so they can slip.
- There is no automatic stop-out, swap or commission.
- Prices only move while the app is running. Past candles are generated at startup,
  separately for each timeframe.
