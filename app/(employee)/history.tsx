import React from "react";
import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/hooks/useAuth";
import ShiftHistory from "@/components/ShiftHistory";

export default function HistoryScreen() {
  const { user } = useAuth();
  return (
    <SafeAreaView className="flex-1 bg-kumo-base px-5">
      <Text className="text-2xl font-sans-semibold text-kumo-default pt-6 pb-3">Riwayat</Text>
      {user && <ShiftHistory userId={user.id} />}
    </SafeAreaView>
  );
}
