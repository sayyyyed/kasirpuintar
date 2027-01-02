import { formatTime, formatDateTime } from "@/utils/time";
import React, { useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/db";
import type { Shift, User, Transaction } from "@/db/models";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { endEmployeeShift } from "@/services/repositories/shiftRepository";
import Button from "../ui/Button";
import SheetModal from "../ui/SheetModal";
import { duration, ShiftSales, ShiftStatus } from "../ShiftHistory";

const warningHours = 10;
const reasons = ["Lupa mengakhiri shift", "Pergantian karyawan", "Koreksi operasional", "Lainnya"];

function ActiveRow({ shift, name, open }: {shift: Shift; name: string; open: (end:boolean, count:number) => void}) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sub = database.get<Transaction>("transactions").query(Q.where("shift_id", shift.id),
      Q.or(Q.where("deleted_at", null), Q.where("deleted_at", 0))).observeCount().subscribe(setCount);
    return () => sub.unsubscribe();
  }, [shift.id]);
  return <View className="rounded-lg border border-kumo-line p-4 gap-3">
    <View className="flex-row items-center gap-2">
      <Text className="flex-1 font-sans-semibold text-lg text-kumo-default">{name}</Text>
      <ShiftStatus shift={shift} />
    </View>
    <Text className="font-sans text-kumo-default">Mulai {formatTime(shift.clockInAt)} · {duration(shift)} · {count} transaksi</Text>
    {Date.now() - shift.clockInAt.getTime() >= warningHours*3600000 &&
      <Text className="font-sans-semibold text-kumo-warning">Shift sudah berjalan {warningHours} jam atau lebih</Text>}
    <View className="flex-row flex-wrap gap-2">
      <Button variant="outline" onPress={() => open(false, count)}>Detail</Button>
      <Button variant="danger" onPress={() => open(true, count)}>Akhiri Shift</Button>
    </View>
  </View>;
}

export default function ActiveShifts({ onCount }: {onCount:(n:number)=>void}) {
  const { isOnline, outboxPending, lastSyncFormatted } = useSyncStatus();
  const [rows, setRows] = useState<Shift[]>([]);
  const [names, setNames] = useState(new Map<string,string>());
  const [selected, select] = useState("");
  const [closing, setClosing] = useState(false);
  const [count, setCount] = useState(0);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = React.useRef(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(t => t+1), 30000);
    const staff = database.get<User>("users").query().observeWithColumns(["name"])
      .subscribe(users => setNames(new Map(users.map(u => [u.id,u.name]))));
    const shifts = database.get<Shift>("shifts").query(Q.where("status","open"),
      Q.or(Q.where("deleted_at",null),Q.where("deleted_at",0)),Q.sortBy("clock_in_at",Q.asc))
      .observeWithColumns(["clock_in_at"]).subscribe(list => { setRows([...list]); onCount(list.length); });
    return () => { staff.unsubscribe(); shifts.unsubscribe(); clearInterval(timer); };
  },[onCount]);
  const shift = rows.find(s => s.id === selected);
  const finish = async () => {
    if (!shift || !reason || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await endEmployeeShift(shift.id, reason);
      select("");
      Alert.alert("Shift berhasil diakhiri");
    } catch (e) {
      Alert.alert("Tidak dapat mengonfirmasi penutupan", e instanceof Error ? e.message : "Coba lagi.");
    } finally { lock.current = false; setBusy(false); }
  };
  return <View className="px-6 mt-6 gap-3">
    <Text className="text-lg font-sans-semibold text-kumo-default">Sedang Bertugas</Text>
    <Text className="font-sans text-sm text-kumo-subtle">{isOnline ? "Sinkron terakhir" : "Offline · Data terakhir"} {lastSyncFormatted} · {outboxPending} tertunda</Text>
    {!rows.length && <Text className="font-sans text-kumo-subtle">Tidak ada shift aktif.</Text>}
    {rows.map(s => <ActiveRow key={s.id} shift={s} name={names.get(s.userId) || "Staf belum tersinkron"}
      open={(end, total) => {setCount(total); select(s.id); setClosing(end); setReason("");}} />)}
    <SheetModal visible={!!shift} title={(closing ? "Akhiri shift " : "Shift ") + (names.get(shift?.userId || "") || "staf")}
      onClose={() => {if (!busy) select("");}}>
      {shift && (closing ? <ScrollView>
        <Text className="font-sans text-kumo-default mb-2">Mulai {formatDateTime(shift.clockInAt)} · {duration(shift)} · {count} transaksi. Pilih alasan untuk menutup shift sekarang.</Text>
        {reasons.map(r => <Button className="mb-2" key={r} variant={r===reason?"primary":"outline"} onPress={() => setReason(r)}>{r}</Button>)}
        <View className="flex-row gap-2 flex-wrap">
          <Button variant="outline" disabled={busy} onPress={() => select("")}>Batal</Button>
          <Button loading={busy} variant="danger" disabled={!reason || !isOnline} onPress={finish}>Akhiri Shift</Button>
        </View>
        {!isOnline && <Text className="font-sans text-kumo-warning">Perlu koneksi untuk menutup shift staf.</Text>}
      </ScrollView> : <ShiftSales shift={shift} />)}
    </SheetModal>
  </View>;
}
