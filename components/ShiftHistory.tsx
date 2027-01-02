import { formatTime, formatDateTime } from "@/utils/time";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { FlashList, useRecyclingState } from "@shopify/flash-list";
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

function Sale({ sale }: { sale: Transaction }) {
  const [items, setItems] = useRecyclingState<TransactionItem[]>([], [sale.id]);
  useEffect(() => {
    const sub = database.get<TransactionItem>("transaction_items").query(
      Q.where("transaction_id", sale.id), live()
    ).observe().subscribe(setItems);
    return () => sub.unsubscribe();
  }, [sale.id]);
  return <View className="border-b border-kumo-line py-4 gap-2">
    <Text className="text-base font-sans-semibold text-kumo-default">
      {formatDateTime(sale.createdAt)} · {methods[sale.paymentMethod] || sale.paymentMethod}
    </Text>
    {items.map(i => <View key={i.id} className="flex-row gap-2">
      <Text className="font-sans flex-1 text-kumo-default">{i.productName} · {i.qty} × {fmt(i.price)}</Text>
      <Text className="font-sans-medium text-kumo-default">{fmt(i.subtotal)}</Text>
    </View>)}
    {sale.discount > 0 && <Text className="font-sans text-kumo-default">Diskon {fmt(sale.discount)}</Text>}
    <Text className="text-base font-sans-semibold text-kumo-brand">Total {fmt(sale.total)}</Text>
    <Text className="font-sans text-kumo-subtle">Dibayar {fmt(sale.paid)} · Kembali {fmt(sale.change)}</Text>
  </View>;
}

export function ShiftSales({ shift }: { shift: Shift }) {
  const { height } = useWindowDimensions();
  const [sales, setSales] = useState<Transaction[]>([]);
  const [closer, setCloser] = useState("");
  useEffect(() => {
    if (shift.closedBy) database.get<User>("users").find(shift.closedBy)
      .then(u => setCloser(u.name)).catch(() => setCloser(""));
    const sub = database.get<Transaction>("transactions").query(
      Q.where("shift_id", shift.id), live(), Q.sortBy("created_at", Q.desc)
    ).observe().subscribe(setSales);
    return () => sub.unsubscribe();
  }, [shift.id, shift.closedBy]);
  return <View style={{ height, flexShrink: 1 }}>
    <FlashList data={sales} keyExtractor={s => s.id} renderItem={({ item }) => <Sale sale={item} />}
    ListHeaderComponent={<View className="gap-2 py-3 items-start">
      <ShiftStatus shift={shift} />
      <Text className="font-sans text-kumo-default">{formatDateTime(shift.clockInAt)} – {shift.clockOutAt?.toLocaleString("id-ID") || "sekarang"} · {duration(shift)}</Text>
      {!!closer && <Text className="font-sans text-kumo-default">Ditutup oleh {closer}</Text>}
      {!!shift.closeReason && <Text className="font-sans text-kumo-default">Alasan · {shift.closeReason}</Text>}
      <Text className="text-lg font-sans-semibold text-kumo-default">{sales.length} transaksi · {fmt(sales.reduce((n,t) => n+t.total,0))}</Text>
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
          <Text className="text-base font-sans-semibold text-kumo-default">{s.clockInAt.toLocaleDateString("id-ID")}</Text>
          <ShiftStatus shift={s} />
        </View>
        <Text className="font-sans text-kumo-default">{formatTime(s.clockInAt)} – {s.clockOutAt ? formatTime(s.clockOutAt) : "sekarang"} · {duration(s)}</Text>
        <Text className="text-lg font-sans-semibold text-kumo-brand">{counts.get(s.id) || 0} transaksi · {fmt(s.salesTotal)}</Text>
        {enabled && rate > 0 && !!s.clockOutAt && <Text className="font-sans text-kumo-subtle">Upah {fmt(Math.round(rate * (s.clockOutAt.getTime()-s.clockInAt.getTime())/3600000))}</Text>}
      </Pressable>} />
  </View>;
}
