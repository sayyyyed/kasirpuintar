import { formatCurrency as fmt } from "@/utils/currency";
import BestSellers from "@/components/admin/BestSellers";
import ActiveShifts from "@/components/admin/ActiveShifts";
import { syncAll } from "@/services/sync";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Q } from "@nozbe/watermelondb";
import {
  DollarSign,
  Users,
  AlertTriangle,
  Package,
  Calendar,
  ChevronRight,
} from "lucide-react-native";
import { Colors } from "@/constants/Colors";
import { database } from "@/db";
import ReportsSheet from "@/components/admin/ReportsSheet";
import Button from "@/components/ui/Button";

const fmtShort = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}jt`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}rb`;
  return String(n);
};


function startOfDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function endOfDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

const DAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const WEEK_COLORS = [
  Colors.primary.DEFAULT,
  Colors.secondary.DEFAULT,
  Colors.accent.DEFAULT,
  "#6366F1",
  "#EC4899",
  "#14B8A6",
  "#F97316",
];

export default function AnalyticsScreen() {
  const [todayRevenue, setTodayRevenue] = useState(0);
  const [todayTxns, setTodayTxns] = useState(0);
  const [activeShifts, setActiveShifts] = useState(0);
  const [lowStock, setLowStock] = useState(0);
  const [weekly, setWeekly] = useState<{ day: string; total: number }[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const weeklyMax = Math.max(...weekly.map((w) => w.total), 1);

  const loadData = useCallback(async () => {
    const todayStart = startOfDay();
    const todayEnd = endOfDay();

    const [txns, products] = await Promise.all([
      database.get("transactions").query(
        Q.where("created_at", Q.gte(todayStart)),
        Q.where("created_at", Q.lte(todayEnd)),
      ).fetch(),
      database.get("products").query(
        Q.where("deleted_at", Q.eq(null)),
        Q.where("active", Q.eq(true)),
      ).fetch(),
    ]).catch(() => [[], []]);

    const revenue = (txns as any[]).reduce((s: number, t: any) => s + (t.total || 0), 0);
    setTodayRevenue(revenue);
    setTodayTxns((txns as any[]).length);

    setLowStock((products as any[]).filter((p: any) => (p.stock || 0) <= 10).length);

    const weekData: { day: string; total: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const s = startOfDay(i);
      const e = endOfDay(i);
      const dayTxns = await database.get("transactions").query(
        Q.where("created_at", Q.gte(s)),
        Q.where("created_at", Q.lte(e)),
      ).fetch().catch(() => []);
      const dayTotal = (dayTxns as any[]).reduce((sum: number, t: any) => sum + (t.total || 0), 0);
      const d = new Date();
      d.setDate(d.getDate() - i);
      weekData.push({ day: DAY_NAMES[d.getDay()], total: dayTotal });
    }
    setWeekly(weekData);

  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await syncAll().catch(() => {});
    await loadData();
    setRefreshing(false);
  };

  return (
    <SafeAreaView className="flex-1 bg-kumo-base">
      <ScrollView
        className="flex-1"
        contentContainerClassName="pb-8"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[Colors.primary.DEFAULT]} />}
      >
        {/* Header */}
        <View className="px-6 pt-6 pb-2 flex-row items-end justify-between">
          <View>
            <Text className="text-sm font-sans-semibold text-kumo-subtle  ">
              Dashboard Pemilik
            </Text>
            <Text
              className="text-3xl font-sans-semibold text-kumo-default mt-1"

            >
              Analitik
            </Text>
          </View>
          <Button
            variant="secondary"
            size="sm"
            icon={<Calendar size={16} color={Colors.primary.DEFAULT} strokeWidth={2.5} />}
            onPress={() => setShowReports(true)}
          >
            <View className="flex-row items-center gap-2">
              <Text className="text-sm font-sans-medium text-kumo-default">Riwayat</Text>
              <ChevronRight size={14} color={Colors.primary.DEFAULT} />
            </View>
          </Button>
        </View>

        {/* Revenue Card */}
        <View className="px-6 mt-4">
          <View className="bg-kumo-brand rounded-lg p-6">
            <View className="absolute top-3 right-3 w-24 h-24 rounded-full bg-kumo-base opacity-5" />
            <View className="absolute bottom-2 right-16 w-16 h-16 rounded-lg bg-kumo-base opacity-5 rotate-45" />
            <View className="flex-row items-center justify-between">
              <View>
                <Text className="text-sm font-sans-semibold text-kumo-inverse opacity-80  ">
                  Pendapatan Hari Ini
                </Text>
                <Text
                  className="text-3xl font-sans-semibold text-kumo-inverse mt-2"

                >
                  {fmt(todayRevenue)}
                </Text>
                {todayTxns > 0 && (
                  <Text className="text-xs font-sans-medium text-kumo-inverse opacity-60 mt-1">
                    {todayTxns} transaksi
                  </Text>
                )}
              </View>
              <View className="w-16 h-16 rounded-full bg-kumo-inverse/10 items-center justify-center">
                <DollarSign size={28} color="#FFFFFF" strokeWidth={2.5} />
              </View>
            </View>
          </View>
        </View>

        {/* KPI Row */}
        <View className="px-6 mt-3 flex-row gap-3">
          <View className="flex-1 bg-kumo-success-tint rounded-lg p-5">
            <View className="w-12 h-12 rounded-full bg-kumo-success-tint items-center justify-center mb-3">
              <Users size={22} color={Colors.secondary.DEFAULT} strokeWidth={2.5} />
            </View>
            <Text
              className="text-3xl font-sans-semibold text-kumo-default"

            >
              {activeShifts}
            </Text>
            <Text className="text-xs font-sans-semibold text-kumo-subtle   mt-1">
              Shift Aktif
            </Text>
          </View>

          <View className="flex-1 bg-kumo-warning-tint rounded-lg p-5">
            <View className="w-12 h-12 rounded-full bg-kumo-warning-tint items-center justify-center mb-3">
              <AlertTriangle size={22} color={Colors.accent.DEFAULT} strokeWidth={2.5} />
            </View>
            <Text
              className={`text-3xl font-sans-semibold ${lowStock > 0 ? "text-kumo-danger" : "text-kumo-default"}`}

            >
              {lowStock}
            </Text>
            <Text className="text-xs font-sans-semibold text-kumo-subtle   mt-1">
              Stok Rendah
            </Text>
          </View>
        </View>

        <ActiveShifts onCount={setActiveShifts} />

        {/* Weekly Sales Chart */}
        <View className="px-6 mt-8">
          <Text className="text-sm font-sans-semibold text-kumo-subtle   mb-4">
            Penjualan 7 Hari
          </Text>
          <View className="bg-kumo-base border border-kumo-hairline rounded-lg p-5">
            <View className="flex-row items-end justify-between" style={{ height: 120 }}>
              {weekly.map((d, i) => (
                <View key={i} className="items-center flex-1">
                  <Text className="text-[10px] font-sans-semibold text-kumo-subtle mb-1">
                    {d.total > 0 ? "Rp " + fmtShort(d.total) : ""}
                  </Text>
                  <View
                    className="w-8 rounded-t-md"
                    style={{
                      height: d.total > 0 ? Math.max(8, (d.total / weeklyMax) * 80) : 4,
                      backgroundColor: d.total > 0 ? WEEK_COLORS[i] : Colors.gray[200],
                    }}
                  />
                  <Text className="text-[10px] font-sans-semibold text-kumo-subtle mt-2">
                    {d.day}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        <BestSellers />
      </ScrollView>

      <ReportsSheet visible={showReports} onClose={() => setShowReports(false)} />
    </SafeAreaView>
  );
}
