import { useRouter } from "expo-router";
import { formatTime } from "@/utils/time";
import { formatCurrency as fmt } from "@/utils/currency";
import { useCart } from "@/hooks/useCart";
import { Button as ActionButton } from "@/components/ui/Button";
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Timer,
  DollarSign,
  ShoppingCart,
  TrendingUp,
  LogOut,
  Printer,
  ChevronRight,
  Play,
  Clock,
  Banknote,
} from "lucide-react-native";
import { Card } from "@/components/ui/Card";
import { IconCircle } from "@/components/ui/IconCircle";
import { Badge } from "@/components/ui/Badge";
import { Colors } from "@/constants/Colors";
import { useAuth } from "@/hooks/useAuth";
import { useShift } from "@/hooks/useShift";
import { usePayrollSettings } from "@/hooks/usePayrollSettings";
import { useEmployeeTab } from "@/hooks/useEmployeeTab";
import { clockIn, clockOut } from "@/services/repositories/shiftRepository";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/db";


export default function EmployeeDashboard() {
  const router = useRouter();
  const { goTo } = useEmployeeTab();
  const { user, signOut } = useAuth();
  const { shift, formattedTime, elapsed } = useShift();
  const { enabled: payrollEnabled } = usePayrollSettings();
  const [isClocking, setIsClocking] = useState(false);
  const [todayTxns, setTodayTxns] = useState<any[]>([]);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [hourlyRate, setHourlyRate] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (user?.id) {
      database.get("users").find(user.id).then((u: any) => {
        setHourlyRate(u.hourlyRate ?? 0);
      }).catch(() => {});
    }
  }, [user?.id]);

  const formattedDate = useMemo(() => {
    return currentTime.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }, [currentTime]);

  const formattedClock = useMemo(() => {
    return formatTime(currentTime, true);
  }, [currentTime]);

  useEffect(() => {
    setTodayTxns([]);
    if (!shift?.id) return;
    const sub = database.get("transactions").query(Q.where("shift_id",shift.id))
      .observeWithColumns(["total"]).subscribe(rows => setTodayTxns([...rows]));
    return () => sub.unsubscribe();
  }, [shift?.id]);

  const todayRevenue = txnsToTotal(todayTxns);
  const todayCount = todayTxns.length;
  const [todayItems, setTodayItems] = useState(0);
  useEffect(() => {
    if (!todayTxns.length) { setTodayItems(0); return; }
    const ids = todayTxns.map(t => t.id);
    const sub = database.get<import("@/db/models").TransactionItem>("transaction_items")
      .query(Q.where("transaction_id", Q.oneOf(ids)))
      .observeWithColumns(["qty"]).subscribe(items => setTodayItems(items.reduce((n,i) => n + i.qty,0)));
    return () => sub.unsubscribe();
  }, [todayTxns]);

  const handleClockIn = async () => {
    if (!user) return;
    setIsClocking(true);
    try {
      await clockIn({ userId: user.id, openingCash: 0 });
    } catch (err: any) {
      Alert.alert("Gagal", err.message || "Gagal memulai shift");
    } finally {
      setIsClocking(false);
    }
  };

  const handleClockOut = () => {
    if (!shift?.id) return;
    Alert.alert(
      "Akhiri Shift",
      "Apakah Anda yakin akan mengakhiri shift?",
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Ya, Akhiri",
          style: "destructive",
          onPress: async () => {
            setIsClocking(true);
            try {
              await clockOut(shift.id, 0);
            } catch (err: any) {
              Alert.alert("Gagal", err.message || "Gagal mengakhiri shift");
            } finally {
              setIsClocking(false);
            }
          },
        },
      ]
    );
  };

  const { count, clearCart } = useCart();
  const logout = async () => {
    clearCart();
    await signOut();
  };

  const handleLogout = () => {
    if (!count) return void logout();
    Alert.alert("Keluar dari akun?", "Pesanan di keranjang akan dihapus. Shift tetap berjalan.", [
      { text: "Batal", style: "cancel" },
      { text: "Keluar", style: "destructive", onPress: logout },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-kumo-base">
      <ScrollView className="flex-1" contentContainerClassName="pb-8">
        {/* Header */}
        <View className="px-6 pt-6 pb-4 flex-row flex-wrap items-center justify-between gap-y-3">
          <View className="grow min-w-32 mr-2 items-start">
            <Text
              className="text-3xl font-sans-semibold text-kumo-default mt-1"

            >
              {user?.name || "Kasir"}
            </Text>
            <Badge variant={shift ? "secondary" : "muted"}>
              {shift ? "Shift Aktif" : "Belum Shift"}
            </Badge>
          </View>
          <View className="flex-row items-center gap-2 flex-wrap">
            <ActionButton variant="outline" onPress={() => router.push("/printer-settings")}
              icon={<Printer size={20} color={Colors.primary.DEFAULT} />}>
              Printer
            </ActionButton>
            <ActionButton variant="ghostDanger" onPress={handleLogout} icon={<LogOut size={20} color={Colors.kumo.danger} />} textClassName="text-kumo-danger">Keluar</ActionButton>
          </View>
        </View>

        {/* Live Clock Display */}
        <View className="px-6 pb-2">
          <View className="bg-kumo-base border border-kumo-hairline rounded-lg p-5 flex-row items-center justify-between">
            <View className="flex-row items-center">
              <View className="w-10 h-10 rounded-full bg-kumo-base items-center justify-center">
                <Clock size={18} color={Colors.primary.DEFAULT} strokeWidth={2.5} />
              </View>
              <View className="ml-3">
                <Text className="text-[10px] font-sans-semibold text-kumo-subtle  ">
                  Jam Kerja Lokal
                </Text>
                <Text className="text-sm font-sans-semibold text-kumo-default mt-0.5">
                  {formattedDate}
                </Text>
              </View>
            </View>
            <View className="bg-kumo-brand px-4 py-2 rounded-md">
              <Text className="text-base font-sans-semibold text-kumo-inverse ">
                {formattedClock}
              </Text>
            </View>
          </View>
        </View>

        {!shift ? (
          /* No active shift */
          <View className="px-6 mb-6">
            <View className="bg-kumo-base border border-kumo-hairline rounded-lg p-8 items-center">
              <Play size={32} color={Colors.primary.DEFAULT} strokeWidth={2} />
              <Text className="text-base font-sans-semibold text-kumo-default mt-4 text-center">
                Belum ada shift aktif
              </Text>
              <Text className="text-sm font-sans text-kumo-subtle mt-1 text-center">
                Tekan tombol di bawah untuk memulai shift
              </Text>
              <Pressable
                className="h-14 rounded-lg bg-kumo-brand shadow-kumo-primary items-center justify-center mt-6 px-8"
                onPress={handleClockIn}
                disabled={isClocking}
              >
                <Text className="text-base font-sans-semibold text-kumo-inverse">
                  {isClocking ? "Memulai..." : "Mulai Shift"}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          /* Active shift */
          <>
            {/* Shift Timer Card */}
            <View className="px-6 mb-6">
              <View className="bg-kumo-brand rounded-lg p-6">
                <View className="absolute top-3 right-3 w-20 h-20 rounded-full bg-kumo-base opacity-5" />
                <View className="absolute bottom-4 right-16 w-12 h-12 rounded-lg bg-kumo-base opacity-5 rotate-45" />

                <View className="flex-row items-center mb-3">
                  <Timer size={20} color="#FFFFFF" strokeWidth={2.5} />
                  <Text className="ml-2 text-sm font-sans-semibold text-kumo-inverse   opacity-80">
                    Durasi Shift
                  </Text>
                </View>
                <Text
                  className="text-4xl font-sans-semibold text-kumo-inverse"

                >
                  {formattedTime}
                </Text>
                <Text className="text-sm font-sans text-kumo-inverse opacity-60 mt-2">
                  Mulai pukul{" "}
                  {shift?.clockInAt
                    ? formatTime(shift.clockInAt)
                    : "--:--"}{" "}
                  WIB
                </Text>
              </View>
            </View>

            {/* Stats Row */}
            <View className="px-6 mb-6">
              <Text className="text-sm font-sans-semibold text-kumo-subtle   mb-3">
                Shift Ini
              </Text>
              <View className="flex-row gap-3">
                <Card color="blue" className="flex-1">
                  <IconCircle color="primary" size="sm">
                    <DollarSign
                      size={18}
                      color={Colors.primary.DEFAULT}
                      strokeWidth={2.5}
                    />
                  </IconCircle>
                  <Text
                    className="text-2xl font-sans-semibold text-kumo-default mt-3"

                  >
                    {fmt(todayRevenue)}
                  </Text>
                  <Text className="text-xs font-sans-medium text-kumo-subtle   mt-1">
                    Pendapatan
                  </Text>
                </Card>

                <View className="gap-3 flex-1">
                  <Card color="green" className="flex-1">
                    <View className="flex-row items-center justify-between">
                      <Text
                        className="text-2xl font-sans-semibold text-kumo-default"

                      >
                        {todayCount}
                      </Text>
                      <IconCircle color="secondary" size="sm">
                        <ShoppingCart
                          size={16}
                          color={Colors.secondary.DEFAULT}
                          strokeWidth={2.5}
                        />
                      </IconCircle>
                    </View>
                    <Text className="text-xs font-sans-medium text-kumo-subtle   mt-1">
                      Transaksi
                    </Text>
                  </Card>
                  <Card color="amber" className="flex-1">
                    <View className="flex-row items-center justify-between">
                      <Text
                        className="text-2xl font-sans-semibold text-kumo-default"

                      >
                        {todayItems}
                      </Text>
                      <IconCircle color="accent" size="sm">
                        <TrendingUp
                          size={16}
                          color={Colors.accent.DEFAULT}
                          strokeWidth={2.5}
                        />
                      </IconCircle>
                    </View>
                    <Text className="text-xs font-sans-medium text-kumo-subtle   mt-1">
                      Item Terjual
                    </Text>
                  </Card>
                </View>
              </View>
            </View>

            {/* Quick Actions */}
            <View className="px-6 mb-6">
              <Text className="text-sm font-sans-semibold text-kumo-subtle   mb-3">
                Aksi Cepat
              </Text>
              <Pressable
                className="flex-row items-center bg-kumo-base border border-kumo-hairline rounded-lg p-4"
                onPress={() => goTo(1)}
              >
                <IconCircle color="primary" size="sm">
                  <ShoppingCart
                    size={18}
                    color={Colors.primary.DEFAULT}
                    strokeWidth={2}
                  />
                </IconCircle>
                <View className="ml-4 flex-1">
                  <Text className="text-base font-sans-semibold text-kumo-default">
                    Buka Kasir
                  </Text>
                  <Text className="text-xs font-sans text-kumo-subtle">
                    Mulai transaksi baru
                  </Text>
                </View>
                <ChevronRight size={20} color={Colors.gray[400]} />
              </Pressable>
            </View>

            {/* Payroll Card */}
            {payrollEnabled && shift && hourlyRate > 0 && (
              <View className="px-6 mb-6">
                <View className="bg-kumo-success-tint rounded-lg p-4 flex-row items-center">
                  <View className="w-12 h-12 rounded-full bg-kumo-success-tint items-center justify-center mr-4">
                    <Banknote size={22} color={Colors.secondary.DEFAULT} strokeWidth={2.5} />
                  </View>
                  <View className="flex-1">
                    <Text className="text-xs font-sans-semibold text-kumo-subtle  ">
                      Estimasi Gaji Shift Ini
                    </Text>
                    <Text className="text-xl font-sans-semibold text-kumo-success mt-0.5">
                      {fmt(Math.round((elapsed / 3600) * hourlyRate))}
                    </Text>
                    <Text className="text-[10px] font-sans text-kumo-subtle mt-0.5">
                      {fmt(hourlyRate)}/jam · {Math.floor(elapsed / 3600)}j {Math.floor((elapsed % 3600) / 60)}m kerja
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Clock Out */}
            <View className="px-6">
              <Pressable
                className="h-14 rounded-lg items-center justify-center border border-kumo-danger flex-row"
                onPress={handleClockOut}
              >
                <LogOut size={20} color={Colors.kumo.danger} strokeWidth={2.5} />
                <Text className="ml-2 text-base font-sans-semibold text-kumo-danger">
                  Akhiri Shift
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function txnsToTotal(txns: any[]) {
  return txns.reduce((sum, t) => sum + (t.total || 0), 0);
}
