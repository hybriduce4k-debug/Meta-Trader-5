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