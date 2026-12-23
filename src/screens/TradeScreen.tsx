import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/AppText';
import { AccountHeader } from '../components/AccountHeader';
import { ModifyPositionSheet } from '../components/ModifyPositionSheet';
import { openChart, openOrder } from '../components/OrderActionSheet';
import { afterSheetCloses, Button, Empty, IconButton, Screen, Sheet, SheetItem, TopBar } from '../components/ui';
import { ORDER_LABELS } from '../store/engine';
import { useMarketStore } from '../store/useMarketStore';
import { useTradingStore } from '../store/useTradingStore';
import { useSharedTradesStore } from '../store/sharedTrades';
import { useUiStore } from '../store/useUiStore';
import { fontFamily, tabular, useColors } from '../theme';
import type { Order, Position } from '../types';
import type { MirroredHistoryDeal, MirroredPosition } from '../store/sharedTrades';
import { formatDateTime, formatMoney } from '../utils/format';
import { INSTRUMENTS } from '../utils/instruments';
import { closingPrice, floatingProfit } from '../utils/math';
import type { HistoryDeal } from '../types';

export function TradeScreen() {
  const c = useColors();
  const positions = useTradingStore((s) => s.positions);
  const mirroredPositions = useSharedTradesStore((s) => s.positions);
  const history = useTradingStore((s) => s.history);
  const mirroredHistory = useSharedTradesStore((s) => s.history);
  const orders = useTradingStore((s) => s.orders);
  const quotes = useMarketStore((s) => s.quotes);
  const close = useTradingStore((s) => s.closePosition);
  const cancel = useTradingStore((s) => s.cancelOrder);
  const chartSymbol = useUiStore((s) => s.chartSymbol);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [menu, setMenu] = useState<Position | null>(null);
  const [orderMenu, setOrderMenu] = useState<Order | null>(null);
  const [modifying, setModifying] = useState<Position | null>(null);
  const [confirming, setConfirming] = useState<Position | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [ordersExpanded, setOrdersExpanded] = useState(true);

  const section = (title: string) => (
    <Text style={[styles.section, { color: c.muted, backgroundColor: c.bg2, borderColor: c.border, fontFamily: fontFamily.regular }]}>{title}</Text>
  );
  const confirmClose = () => {
    if (!confirming) return;
    const error = close(confirming.id);
    if (error) {
      setCloseError(error);
      return;
    }
    setConfirming(null);
    setCloseError(null);
    setExpanded(null);
  };

  return (
    <Screen>
      <TopBar title="Trade" right={<IconButton icon="add" label="New order" onPress={() => openOrder(chartSymbol)} />} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <AccountHeader />
        {section('Positions')}
        {positions.length === 0 && mirroredPositions.length === 0 && <Empty text="No open positions. Tap + to place a simulated order." />}
        {positions.map((p) => (
          <PositionRow
            key={p.id}
            position={p}
            expanded={expanded === p.id}
            onPress={() => setExpanded(expanded === p.id ? null : p.id)}
            onLongPress={() => setMenu(p)}
            onClose={() => { setCloseError(null); setConfirming(p); }}
            onModify={() => setModifying(p)}
          />
        ))}
        {mirroredPositions.map((position) => (
          <MirroredPositionRow key={`${position.sourceApp}:${position.id}:${position.openTime}`} position={position} />
        ))}
        {orders.length > 0 && (
          <Pressable
            onPress={() => setOrdersExpanded(!ordersExpanded)}
            accessibilityRole="button"
            accessibilityLabel={ordersExpanded ? 'Collapse orders' : 'Expand orders'}
            style={[styles.section, styles.sectionToggle, { backgroundColor: c.bg2, borderColor: c.border }]}
          >
            <Text style={{ color: c.muted, fontFamily: fontFamily.regular }}>Orders ({orders.length})</Text>
            <Ionicons name={ordersExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
          </Pressable>
        )}
        {ordersExpanded && orders.map((o) => <OrderRow key={o.id} order={o} onLongPress={() => setOrderMenu(o)} />)}
        {section('History')}
        {history.length === 0 && mirroredHistory.length === 0
          ? <Empty text="No closed trades yet." />
          : [...history, ...mirroredHistory]
            .sort((a, b) => b.closeTime - a.closeTime)
            .slice(0, 50)
            .map((deal) => (
              <HistoryRow
                key={`${'sourceApp' in deal ? deal.sourceApp : 'piplab'}:${deal.id}:${deal.openTime}:${deal.closeTime}`}
                deal={deal}
              />
            ))}
      </ScrollView>

      <Sheet visible={menu !== null} onClose={() => setMenu(null)} title={menu ? `#${menu.id} ${menu.symbol}, ${menu.side} ${menu.lots}` : ''}>
        {menu && (
          menu.demoBot ? (
            <Text style={{ color: c.muted, textAlign: 'center', padding: 16 }}>
              Synthetic bot positions settle automatically after the selected duration.
            </Text>
          ) : (
            <>
            <SheetItem icon="close-circle-outline" label="Close Position" color={c.down} onPress={() => { const position = menu; setMenu(null); afterSheetCloses(() => { setCloseError(null); setConfirming(position); }); }} />
            <SheetItem icon="create-outline" label="Modify Position" onPress={() => { setMenu(null); afterSheetCloses(() => setModifying(menu)); }} />
            <SheetItem icon="add-circle-outline" label="New Order" onPress={() => { setMenu(null); afterSheetCloses(() => openOrder(menu.symbol)); }} />
            <SheetItem icon="stats-chart-outline" label="Chart" onPress={() => { setMenu(null); openChart(menu.symbol); }} />
            </>
          )
        )}
      </Sheet>
      <Sheet visible={confirming !== null} onClose={() => { setConfirming(null); setCloseError(null); }} title={confirming ? `Close #${confirming.id} ${confirming.symbol}?` : ''}>
        {confirming && (
          <>
            <Text style={[tabular, { color: c.text, textAlign: 'center', paddingHorizontal: 16, paddingTop: 16 }]}>
              Close price: {closingPrice(confirming, quotes).toFixed(INSTRUMENTS[confirming.symbol].digits)}
            </Text>
            <Text style={[tabular, { color: floatingProfit(confirming, quotes) < 0 ? c.down : c.up, textAlign: 'center', padding: 8, fontWeight: '700' }]}>
              P&amp;L: {formatMoney(floatingProfit(confirming, quotes))} USD
            </Text>
            {closeError && <Text style={{ color: c.down, textAlign: 'center', paddingHorizontal: 16 }}>{closeError}</Text>}
            <Button label="CONFIRM CLOSE" color={c.down} onPress={confirmClose} />
            <SheetItem label="Cancel" onPress={() => { setConfirming(null); setCloseError(null); }} />
          </>
        )}
      </Sheet>
      <Sheet visible={orderMenu !== null} onClose={() => setOrderMenu(null)} title={orderMenu ? `Order #${orderMenu.id}` : ''}>
        {orderMenu && (
          <>
            <SheetItem icon="trash-outline" label="Delete Order" color={c.down} onPress={() => { cancel(orderMenu.id); setOrderMenu(null); }} />
            <SheetItem icon="stats-chart-outline" label="Chart" onPress={() => { setOrderMenu(null); openChart(orderMenu.symbol); }} />
          </>
        )}
      </Sheet>
      <ModifyPositionSheet position={modifying} onClose={() => setModifying(null)} />
    </Screen>
  );
}

function MirroredPositionRow({ position: p }: { position: MirroredPosition }) {
  const c = useColors();
  const { digits } = INSTRUMENTS[p.symbol];
  const source = p.sourceApp === 'deriv' ? 'Deriv' : 'MT5';
  const symbol = p.sourceSymbol ?? p.symbol;
  const contractType = p.contractType === 'CALL' ? 'RISE'
    : p.contractType === 'PUT' ? 'FALL'
      : p.contractType === 'ACCU' ? 'ACCUMULATOR'
        : null;
  const tradeLabel = contractType
    ? `${contractType} · ${formatMoney(p.stake ?? 0)} stake`
    : `${p.side} ${p.lots.toFixed(2)}`;
  return (
    <View
      accessibilityLabel={`${symbol} ${tradeLabel}, mirrored from ${source}, floating profit ${formatMoney(p.floatingProfit)}`}
      style={[styles.row, { borderColor: c.border }]}
    >
      <View style={styles.line}>
        <Text style={{ color: c.text, fontFamily: fontFamily.bold }}>
          {symbol}, <Text style={{ color: p.side === 'buy' ? c.accent : c.down }}>{tradeLabel}</Text>
        </Text>
        <Text style={[tabular, { fontFamily: fontFamily.bold, color: p.floatingProfit < 0 ? c.down : p.floatingProfit > 0 ? c.accent : c.muted }]}>
          {formatMoney(p.floatingProfit)} USD
        </Text>
      </View>
      <View style={styles.line}>
        <Text style={[tabular, { color: c.muted, fontFamily: fontFamily.regular }]}>
          {p.openPrice.toFixed(digits)} → {p.markPrice.toFixed(digits)}
        </Text>
        <Text style={{ color: c.muted, fontSize: 11, fontFamily: fontFamily.regular }}>{source} · mirrored</Text>
      </View>
    </View>
  );
}

function PositionRow({ position: p, expanded, onPress, onLongPress, onClose, onModify }: {
  position: Position; expanded: boolean; onPress: () => void; onLongPress: () => void; onClose: () => void; onModify: () => void;
}) {
  const c = useColors();
  const quotes = useMarketStore((s) => s.quotes);
  const { digits } = INSTRUMENTS[p.symbol];
  const profit = floatingProfit(p, quotes);
  const details: [string, string][] = [
    ['S/L', p.sl?.toFixed(digits) ?? '—'],
    ['T/P', p.tp?.toFixed(digits) ?? '—'],
    ['Open Time', formatDateTime(p.openTime)],
    ...(p.demoBot && p.demoBotCloseAt ? [['Auto settle', formatDateTime(p.demoBotCloseAt)] as [string, string]] : []),
    ['Order ID', `#${p.id}`],
    ['Swap', formatMoney(p.swap)],
    ['Commission', formatMoney(p.commission)],
  ];
  return (
    <View style={[styles.row, { borderColor: c.border }]}>
      <Pressable onPress={onPress} onLongPress={onLongPress}>
        <View style={styles.line}>
          <Text style={{ color: c.text, fontFamily: fontFamily.bold }}>
            {p.symbol}, <Text style={{ color: p.side === 'buy' ? c.accent : c.down }}>{p.side} {p.lots.toFixed(2)}</Text>
          </Text>
          <Text style={[tabular, { fontFamily: fontFamily.bold, color: profit < 0 ? c.down : profit > 0 ? c.accent : c.muted }]}>{formatMoney(profit)} USD</Text>
        </View>
        <Text style={[tabular, { color: c.muted, fontFamily: fontFamily.regular }]}>{p.openPrice.toFixed(digits)} → {closingPrice(p, quotes).toFixed(digits)}</Text>
      </Pressable>
      {expanded && (
        <View style={styles.details}>
          {details.map(([k, v]) => (
            <View key={k} style={styles.line}>
              <Text style={{ color: c.muted, fontSize: 12, fontFamily: fontFamily.regular }}>{k}</Text>
              <Text style={[tabular, { color: c.text, fontSize: 12, fontFamily: fontFamily.regular }]}>{v}</Text>
            </View>
          ))}
          {p.demoBot ? (
            <Text style={{ color: c.muted, fontSize: 12, paddingTop: 6 }}>Synthetic bot position settles automatically.</Text>
          ) : (
            <View style={styles.actions}>
              <Pressable onPress={onClose} accessibilityRole="button" style={[styles.action, { borderColor: c.down }]}>
                <Text style={{ color: c.down, fontFamily: fontFamily.bold, fontSize: 12 }}>Close Position</Text>
              </Pressable>
              <Pressable onPress={onModify} accessibilityRole="button" style={[styles.action, { borderColor: c.accent }]}>
                <Text style={{ color: c.accent, fontFamily: fontFamily.bold, fontSize: 12 }}>Modify Position</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function OrderRow({ order: o, onLongPress }: { order: Order; onLongPress: () => void }) {
  const c = useColors();
  const quote = useMarketStore((s) => s.quotes[o.symbol]);
  const { digits } = INSTRUMENTS[o.symbol];
  const buy = o.type.startsWith('buy');
  return (
    <Pressable onLongPress={onLongPress} style={[styles.row, { borderColor: c.border }]}>
      <View style={styles.line}>
        <Text style={{ color: c.text, fontFamily: fontFamily.bold }}>
          {o.symbol}, <Text style={{ color: buy ? c.accent : c.down }}>{ORDER_LABELS[o.type].toLowerCase()} {o.lots.toFixed(2)}</Text>
        </Text>
        <Text style={{ color: c.muted, fontFamily: fontFamily.regular }}>placed</Text>
      </View>
      <Text style={[tabular, { color: c.muted, fontFamily: fontFamily.regular }]}>at {o.price.toFixed(digits)} → {(buy ? quote.ask : quote.bid).toFixed(digits)}</Text>
    </Pressable>
  );
}

function HistoryRow({ deal }: { deal: HistoryDeal | MirroredHistoryDeal }) {
  const c = useColors();
  const { digits } = INSTRUMENTS[deal.symbol];
  const sourceSymbol = 'sourceSymbol' in deal && typeof deal.sourceSymbol === 'string'
    ? deal.sourceSymbol
    : deal.symbol;
  const contractType = 'contractType' in deal
    && (deal.contractType === 'CALL' || deal.contractType === 'PUT' || deal.contractType === 'ACCU')
    ? deal.contractType
    : null;
  const tradeType = contractType === 'CALL' ? 'RISE'
    : contractType === 'PUT' ? 'FALL'
      : contractType === 'ACCU' ? 'ACCUMULATOR'
        : `${deal.side} ${deal.lots.toFixed(2)}`;
  const sourceLabel = 'sourceApp' in deal
    ? deal.sourceApp === 'deriv' ? 'Deriv' : 'MT5'
    : null;

  return (
    <View
      accessibilityLabel={`${sourceSymbol} ${tradeType}, closed ${formatDateTime(deal.closeTime)}, profit ${formatMoney(deal.profit)}${sourceLabel ? `, from ${sourceLabel}` : ''}`}
      style={[styles.historyRow, { borderColor: c.border, backgroundColor: c.bg }]}
    >
      <View style={styles.line}>
        <Text numberOfLines={1} style={{ flex: 1, color: c.text, fontFamily: fontFamily.bold }}>
          {sourceSymbol} <Text style={{ color: deal.side === 'buy' ? c.accent : c.down }}>{tradeType}</Text>
          {sourceLabel ? <Text style={{ color: c.muted, fontSize: 11 }}> · {sourceLabel}</Text> : null}
        </Text>
        <Text style={[tabular, { color: deal.profit < 0 ? c.down : c.up, fontFamily: fontFamily.bold }]}>
          {formatMoney(deal.profit)} USD
        </Text>
      </View>
      <View style={styles.line}>
        <Text style={[tabular, { color: c.muted, fontSize: 12 }]}>
          {deal.openPrice.toFixed(digits)} → {deal.closePrice.toFixed(digits)}
          {deal.demoBot ? ' · Bot' : deal.reason === 'manual' ? '' : ` · ${deal.reason}`}
        </Text>
        <Text style={[tabular, { color: c.muted, fontSize: 11 }]}>{formatDateTime(deal.closeTime)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 24 },
  section: { paddingHorizontal: 16, paddingVertical: 6, fontWeight: '700', borderBottomWidth: StyleSheet.hairlineWidth },
  sectionToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 0 },
  row: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  historyRow: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 3 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  details: { paddingTop: 8, gap: 4 },
  actions: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  action: { flex: 1, alignItems: 'center', borderWidth: 1, borderRadius: 6, paddingVertical: 9 },
});
