import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react-native";
import { Colors } from "@/constants/Colors";
import { formatTime, formatDateTime } from "@/utils/time";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/db";
import type { Shift, Transaction, TransactionItem, User } from "@/db/models";
import { formatCurrency as fmt } from "@/utils/currency";
import { usePayrollSettings } from "@/hooks/usePayrollSettings";
import Button from "./ui/Button";
import Badge from "./ui/Badge";

export function ShiftStatus({ shift }: { shift: Shift }) {
  if (shift.status === "open") return <Badge variant="secondary">Berjalan</Badge>;
  return shift.closeSource === "owner"
    ? <Badge variant="accent">Ditutup owner</Badge>
    : <Badge variant="muted">Selesai</Badge>;
}

export function duration(shift: Shift) {
  const mins = Math.max(0, Math.floor(((shift.clockOutAt?.getTime() ?? Date.now()) - shift.clockInAt.getTime()) / 60000));
  return Math.floor(mins / 60) + "j " + mins % 60 + "m";
}

const methods: Record<string, string> = { cash: "Tunai", qris: "QRIS", transfer: "Transfer" };
const live = () => Q.or(Q.where("deleted_at", null), Q.where("deleted_at", 0));

function day(date: Date) {
  return date.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <View className="flex-row flex-wrap justify-between gap-2">
    <Text className="font-sans text-base text-kumo-subtle">{label}</Text>
    <Text className={strong ? "font-sans-semibold text-lg text-kumo-brand" : "font-sans-medium text-base text-kumo-default"}>{value}</Text>
  </View>;
}

// Keep the summary lightweight even when there are many sales in a shift.
function useItemCounts(shiftId: string) {
  const [counts, setCounts] = useState(new Map<string, number>());
  useEffect(() => {
    let version = 0;
    const refresh = async () => {
      const request = ++version;
      try {
        const rows = await database.get<TransactionItem>("transaction_items").query(
          Q.unsafeSqlQuery(
            `SELECT i.transaction_id, SUM(i.qty) AS quantity
             FROM transactions t JOIN transaction_items i ON i.transaction_id = t.id
             WHERE t.shift_id = ? AND t._status != 'deleted' AND i._status != 'deleted'
               AND COALESCE(t.deleted_at, 0) = 0 AND COALESCE(i.deleted_at, 0) = 0
             GROUP BY i.transaction_id`, [shiftId]
          )
        ).unsafeFetchRaw();
        if (request === version) setCounts(new Map(rows.map(row => [row.transaction_id, row.quantity])));
      } catch {
        // The transaction remains accessible without its optional item count.
        if (request === version) setCounts(new Map());
      }
    };
    const unsubscribe = database.experimentalSubscribe(["transactions", "transaction_items"], refresh);
    void refresh();
    return () => { version++; unsubscribe(); };
  }, [shiftId]);
  return counts;
}

function SaleDetails({ sale }: { sale: Transaction }) {
  const [items, setItems] = useState<TransactionItem[] | null>(null);
  useEffect(() => {
    const sub = database.get<TransactionItem>("transaction_items").query(
      Q.where("transaction_id", sale.id), live()
    ).observe().subscribe(setItems);
    return () => sub.unsubscribe();
  }, [sale.id]);
  return <View className="mx-4 py-4 gap-3 border-t border-kumo-line">
      {!items ? <Text className="font-sans text-kumo-subtle">Memuat rincian…</Text> : !items.length ? (
        <Text className="font-sans text-kumo-subtle">Rincian produk belum tersedia.</Text>
      ) : items.map(item => <View key={item.id}>
        <Text className="font-sans-medium text-base text-kumo-default">{item.productName}</Text>
        <Row label={item.qty + " × " + fmt(item.price)} value={fmt(item.subtotal)} />
      </View>)}
      <View className="border-t border-kumo-line pt-3 gap-2">
        {sale.discount > 0 && <Row label="Diskon" value={"−" + fmt(sale.discount)} />}
        <Row label="Total" value={fmt(sale.total)} strong />
        <Row label="Dibayar" value={fmt(sale.paid)} />
        <Row label="Kembalian" value={fmt(sale.change)} />
      </View>
    </View>;
}

function Sale({ sale, expanded, toggle, showDate, count }: {
  count?: number;
  sale: Transaction; expanded: boolean; toggle: () => void; showDate: boolean;
}) {
  const Arrow = expanded ? ChevronUp : ChevronDown;
  return <View className="mb-3 rounded-lg border border-kumo-line overflow-hidden">
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={toggle}
      className="min-h-12 p-4 flex-row items-center gap-2 active:bg-kumo-fill">
      <View className="flex-1 gap-1">
        <View className="flex-row flex-wrap justify-between gap-2">
          <Text className="font-sans-semibold text-base text-kumo-default">
            {showDate ? formatDateTime(sale.createdAt) : formatTime(sale.createdAt)}
          </Text>
          <Text className="font-sans-semibold text-lg text-kumo-default">{fmt(sale.total)}</Text>
        </View>
        <Text className="font-sans text-kumo-subtle">
          {methods[sale.paymentMethod] || sale.paymentMethod}{count ? " · " + count + " item" : ""}
        </Text>
      </View>
      <Arrow size={20} color={Colors.gray[600]} />
    </Pressable>
    {expanded && <SaleDetails key={sale.id} sale={sale} />}
  </View>;
}

export function ShiftSales({ shift }: { shift: Shift }) {
  const { height } = useWindowDimensions();
  const [sales, setSales] = useState<Transaction[]>([]);
  const counts = useItemCounts(shift.id);
  const [expanded, setExpanded] = useState("");
  const [closer, setCloser] = useState("");
  useEffect(() => {
    if (shift.closeSource === "owner" && shift.closedBy) database.get<User>("users").find(shift.closedBy)
      .then(u => setCloser(u.name)).catch(() => setCloser(""));
    const sub = database.get<Transaction>("transactions").query(
      Q.where("shift_id", shift.id), live(), Q.sortBy("created_at", Q.desc)
    ).observe().subscribe(setSales);
    return () => sub.unsubscribe();
  }, [shift.id, shift.closedBy, shift.closeSource]);
  return <View style={{ height, flexShrink: 1 }}>
    <FlashList data={sales} extraData={{ expanded, counts }} keyExtractor={s => s.id}
      renderItem={({ item }) => <Sale sale={item} count={counts.get(item.id)} expanded={item.id === expanded}
        showDate={item.createdAt.toDateString() !== shift.clockInAt.toDateString()}
        toggle={() => setExpanded(current => current === item.id ? "" : item.id)} />}
      ListEmptyComponent={<Text className="font-sans text-kumo-subtle py-4">Belum ada transaksi.</Text>}
      ListHeaderComponent={<View className="py-4 gap-4">
        <View className="border border-kumo-line rounded-lg p-4 gap-3">
          <View className="flex-row flex-wrap justify-between items-center gap-2">
            <Text className="font-sans-semibold text-base text-kumo-default">{day(shift.clockInAt)}</Text>
            <ShiftStatus shift={shift} />
          </View>
          <View>
            <Text className="font-sans text-kumo-subtle">Total penjualan</Text>
            <Text className="font-sans-semibold text-2xl text-kumo-brand">
              {fmt(sales.reduce((sum, sale) => sum + sale.total, 0))}
            </Text>
          </View>
          <Row label={sales.length + " transaksi"} value={duration(shift)} />
          <View className="border-t border-kumo-line pt-3 gap-2">
            <Row label="Mulai" value={formatTime(shift.clockInAt)} />
            <Row label="Selesai" value={!shift.clockOutAt ? "Belum selesai" :
              shift.clockOutAt.toDateString() === shift.clockInAt.toDateString()
                ? formatTime(shift.clockOutAt) : formatDateTime(shift.clockOutAt)} />
            {!!closer && <Row label="Ditutup oleh" value={closer} />}
            {shift.closeSource === "owner" && !!shift.closeReason && <Row label="Alasan" value={shift.closeReason} />}
          </View>
        </View>
        <Text className="font-sans-semibold text-lg text-kumo-default">Transaksi ({sales.length})</Text>
      </View>} />
  </View>;
}

export function periodStart(index: number) {
  const d = new Date();
  d.setHours(0,0,0,0);
  if (index === 1) d.setDate(d.getDate() - (d.getDay()+6)%7);
  if (index === 2) d.setDate(1);
  if (index === 3) d.setMonth(0,1);
  return index === 4 ? 0 : d.getTime();
}

export function PeriodFilter({ value, onChange }: { value: number; onChange: (i:number) => void }) {
  return <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 py-2">
    {["Hari ini","Minggu ini","Bulan ini","Tahun ini","Semua waktu"].map((label,i) =>
      <Button key={label} variant={i === value ? "primary" : "outline"} onPress={() => onChange(i)}>{label}</Button>)}
  </ScrollView></View>;
}

export default function ShiftHistory({ userId }: { userId: string }) {
  // Give FlashList a viewport in both the tab and the resizable staff sheet.
  const { height } = useWindowDimensions();
  const [period, setPeriod] = useState(4);
  const [rows, setRows] = useState<Shift[]>([]);
  const [id, select] = useState("");
  const [counts, setCounts] = useState(new Map<string, number>());
  const [rate, setRate] = useState(0);
  const { enabled } = usePayrollSettings();
  useEffect(() => {
    database.get<User>("users").find(userId).then(u => setRate(u.hourlyRate || 0)).catch(() => setRate(0));
    const sales = database.get<Transaction>("transactions").query(Q.where("user_id",userId),live())
      .observe().subscribe(txns => {
        const next = new Map<string, number>();
        txns.forEach(t => next.set(t.shiftId,(next.get(t.shiftId) ?? 0) + 1));
        setCounts(next);
      });
    const sub = database.get<Shift>("shifts").query(Q.where("user_id",userId),live(),
      Q.sortBy("clock_in_at",Q.desc)).observeWithColumns(["status","sales_total","clock_out_at"])
      .subscribe(s => setRows([...s]));
    return () => { sub.unsubscribe(); sales.unsubscribe(); };
  },[userId]);
  const selected = rows.find(s => s.id === id);
  if (selected) return <View style={{ height, flexShrink: 1 }}>
    <Button variant="outline" onPress={() => select("")}>Kembali ke riwayat</Button>
    <ShiftSales shift={selected} />
  </View>;
  const start = periodStart(period);
  return <View style={{ height, flexShrink: 1 }}>
    <PeriodFilter value={period} onChange={setPeriod} />
    <FlashList data={rows.filter(s => s.clockInAt.getTime() >= start)} keyExtractor={s => s.id}
      ListEmptyComponent={<Text className="font-sans py-6 text-kumo-subtle">Belum ada shift pada periode ini.</Text>}
      renderItem={({item:s}) => <Pressable accessibilityRole="button" onPress={() => select(s.id)}
        className="border border-kumo-line rounded-lg p-4 mb-3 gap-2 active:bg-kumo-fill">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="text-base font-sans-semibold text-kumo-default">{day(s.clockInAt)}</Text>
          <ShiftStatus shift={s} />
        </View>
        <Text className="font-sans text-kumo-default">{formatTime(s.clockInAt)} – {s.clockOutAt ? formatTime(s.clockOutAt) : "sekarang"} · {duration(s)}</Text>
        <View className="flex-row items-center justify-between">
          <View className="flex-1">
            <Text className="text-xl font-sans-semibold text-kumo-brand">{fmt(s.salesTotal)}</Text>
            <Text className="font-sans text-kumo-subtle">{counts.get(s.id) || 0} transaksi</Text>
          </View>
          <ChevronRight size={20} color={Colors.gray[600]} />
        </View>
        {enabled && rate > 0 && !!s.clockOutAt && <Text className="font-sans text-kumo-subtle">Upah {fmt(Math.round(rate * (s.clockOutAt.getTime()-s.clockInAt.getTime())/3600000))}</Text>}
      </Pressable>} />
  </View>;
}
