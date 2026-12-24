import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { accountSummary } from '../utils/math';
import { shouldRestoreTradexBalance } from './demoBalanceSync';
import { useMarketStore } from './useMarketStore';
import { useTradingStore } from './useTradingStore';
import { useUiStore } from './useUiStore';
import { createTradeSnapshot, TRADE_SYNC_APP, useSharedTradesStore } from './sharedTrades';

const hostedBridgeUrl = 'https://meta-trader-5-bridge-api-uud8.vercel.app/api/demo/bridge';

export function getBridgeUrl() {
  const configuredUrl = process.env.EXPO_PUBLIC_DEMO_BRIDGE_URL;
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '');

  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri ? new URL(hostUri.includes('://') ? hostUri : `http://${hostUri}`).hostname : null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const browserHost = window.location.hostname;
    const localBrowserHost = browserHost === 'localhost'
      || browserHost === '127.0.0.1'
      || browserHost.endsWith('.local')
      || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(browserHost);
    return localBrowserHost ? `http://${browserHost}:4173/api/demo/bridge` : hostedBridgeUrl;
  }
  return host ? `http://${host}:4173/api/demo/bridge` : hostedBridgeUrl;
}

/** Syncs this simulator's demo account with the local or hosted TradeX bridge. */
export function useTradexBridge(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const bridgeUrl = getBridgeUrl();
    if (!bridgeUrl) {
      console.warn('Set EXPO_PUBLIC_DEMO_BRIDGE_URL for hosted web sync, or start Expo with --lan for local sync.');
      useUiStore.getState().setDemoBalanceSyncReady(true);
      return;
    }
    let active = true;
    let syncing = false;
    let initialSyncFinished = false;
    let hasConnected = false;
    let hasShownOffline = false;
    let login = useTradingStore.getState().tradexLogin;
    useUiStore.getState().setDemoBalanceSyncReady(false);
    const sync = async () => {
      if (syncing || !active) return;
      syncing = true;
      try {
        if (!login) {
          const activeResponse = await fetch(`${bridgeUrl}?active=1`, { cache: 'no-store' });
          if (!activeResponse.ok) throw new Error(`TradeX sync lookup failed (${activeResponse.status})`);
          const activeAccount = await activeResponse.json() as { login: string | null };
          if (!activeAccount.login || !/^\d{1,20}$/.test(activeAccount.login)) return;
          login = activeAccount.login;
          useTradingStore.getState().setTradexLogin(login);
        }
        const savedResponse = await fetch(`${bridgeUrl}?login=${encodeURIComponent(login)}`, { cache: 'no-store' });
        if (!savedResponse.ok) throw new Error(`TradeX saved balance lookup failed (${savedResponse.status})`);
        const saved = await savedResponse.json() as {
          persisted: boolean; balance: number; balanceUpdatedAt?: number; updatedAt?: number;
          tradeSnapshots?: unknown;
        };
        useSharedTradesStore.getState().setFromBridge(saved.tradeSnapshots);
        const remoteUpdatedAt = Number.isFinite(saved.balanceUpdatedAt)
          ? saved.balanceUpdatedAt
          : Number.isFinite(saved.updatedAt) ? saved.updatedAt : undefined;
        const accountBeforeSync = useTradingStore.getState();
        if (Number.isFinite(saved.balance)
          && shouldRestoreTradexBalance(accountBeforeSync.balanceUpdatedAt, remoteUpdatedAt, saved.persisted)) {
          accountBeforeSync.restoreBalanceFromTradex(saved.balance, remoteUpdatedAt ?? Date.now());
        }
        const account = useTradingStore.getState();
        const market = useMarketStore.getState();
        if (!market.ready) return;
        const summary = accountSummary(account.balance, account.positions, market.quotes);
        const response = await fetch(bridgeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accountKind: 'demo',
            login: Number(login),
            balance: summary.balance,
            balanceUpdatedAt: account.balanceUpdatedAt,
            equity: summary.equity,
            freeMargin: summary.freeMargin,
            profit: summary.profit,
            positions: account.positions,
            pending: account.orders,
            tradeApp: TRADE_SYNC_APP,
            tradeSnapshot: createTradeSnapshot(account, market.quotes),
          }),
        });
        if (!response.ok) throw new Error(`TradeX balance update failed (${response.status})`);
        const synced = await response.json() as {
          balance?: number; balanceUpdatedAt?: number; updatedAt?: number;
          tradeSnapshots?: unknown;
        };
        useSharedTradesStore.getState().setFromBridge(synced.tradeSnapshots);
        const syncedUpdatedAt = Number.isFinite(synced.balanceUpdatedAt)
          ? synced.balanceUpdatedAt
          : Number.isFinite(synced.updatedAt) ? synced.updatedAt : undefined;
        const latest = useTradingStore.getState();
        if (Number.isFinite(synced.balance)
          && shouldRestoreTradexBalance(latest.balanceUpdatedAt, syncedUpdatedAt, true)) {
          latest.restoreBalanceFromTradex(synced.balance!, syncedUpdatedAt ?? Date.now());
        }
        if (!hasConnected) {
          hasConnected = true;
          useUiStore.getState().showToast('Connected to the TradeX Demo account');
        }
      } catch (error) {
        if (!hasShownOffline) {
          hasShownOffline = true;
          console.warn('TradeX demo sync is unavailable. Check that the bridge is available.', error);
          useUiStore.getState().showToast('TradeX sync unavailable — check the bridge connection');
        }
      } finally {
        syncing = false;
        if (!initialSyncFinished) {
          initialSyncFinished = true;
          useUiStore.getState().setDemoBalanceSyncReady(true);
        }
      }
    };

    void sync();
    const timer = setInterval(() => { void sync(); }, 1500);
    const unsubscribeTrading = useTradingStore.subscribe((state, previous) => {
      if (state.balanceUpdatedAt !== previous.balanceUpdatedAt
        || state.positions !== previous.positions
        || state.history !== previous.history) void sync();
    });
    const syncOnFocus = () => { void sync(); };
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('focus', syncOnFocus);
      document.addEventListener('visibilitychange', syncWhenVisible);
    }
    const appStateSubscription = Platform.OS === 'web'
      ? null
      : AppState.addEventListener('change', (state) => {
        if (state === 'active') void sync();
      });
    return () => {
      active = false;
      clearInterval(timer);
      unsubscribeTrading();
      appStateSubscription?.remove();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('focus', syncOnFocus);
        document.removeEventListener('visibilitychange', syncWhenVisible);
      }
    };
  }, [ready]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !ready || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const login = params.get('exnessLogin');
    if (params.get('exnessAccount') !== 'demo' || !login) return;

    const parent = window.opener;
    if (!parent || parent.closed) return;
    const parentOrigin = document.referrer ? new URL(document.referrer).origin : '';
    if (!parentOrigin || parentOrigin === window.location.origin) return;

    const publish = () => {
      const account = useTradingStore.getState();
      const market = useMarketStore.getState();
      if (!market.ready || parent.closed) return;
      const summary = accountSummary(account.balance, account.positions, market.quotes);
      parent.postMessage({
        type: 'exness-demo-account-update',
        accountKind: 'demo',
        login,
        balance: summary.balance,
        equity: summary.equity,
        freeMargin: summary.freeMargin,
        profit: summary.profit,
        positions: account.positions,
        pending: account.orders,
      }, parentOrigin);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== parent || event.origin !== parentOrigin) return;
      const message = event.data;
      if (message?.type === 'exness-demo-account-request'
        && message.accountKind === 'demo'
        && String(message.login) === login) publish();
    };

    window.addEventListener('message', onMessage);
    const unsubscribeTrading = useTradingStore.subscribe(publish);
    const unsubscribeMarket = useMarketStore.subscribe(publish);
    publish();
    return () => {
      window.removeEventListener('message', onMessage);
      unsubscribeTrading();
      unsubscribeMarket();
    };
  }, [ready]);
}
