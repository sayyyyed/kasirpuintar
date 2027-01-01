import { useEffect } from "react";
import { View, Image } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/hooks/useAuth";

export default function IndexScreen() {
  const router = useRouter();
  const { user, isLoading, redirectPath } = useAuth();

  useEffect(() => {
    if (!isLoading) {
      if (user && redirectPath) {
        router.replace(redirectPath as any);
      } else if (!user) {
        router.replace("/(auth)/login");
      }
    }
  }, [isLoading, user, redirectPath]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFDA00" }}>
      <Image
        source={require("@/assets/images/splash-icon.png")}
        style={{ width: 144, height: 144 }}
        resizeMode="contain"
        accessibilityLabel="Warung Mbak Yu Hanik"
      />
    </View>
  );
}
