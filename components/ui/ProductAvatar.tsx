import React, { useState } from "react";
import { Image, Text, View } from "react-native";

export default function ProductAvatar({ name, uri, compact }: { name: string; uri?: string; compact?: boolean }) {
  const [failed, setFailed] = useState("");
  const words = name.trim().split(/\s+/);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0,2)).toUpperCase();
  const backgrounds = ["bg-kumo-info-tint","bg-kumo-success-tint","bg-kumo-warning-tint","bg-kumo-fill"];
  const color = backgrounds[(initials.charCodeAt(0) || 0) % backgrounds.length];
  return <View className={`${compact ? "w-14 h-14" : "w-full aspect-square mb-2"} rounded-lg overflow-hidden items-center justify-center ${color}`}>
    {uri && uri !== failed ? <Image source={{uri}} className="w-full h-full" onError={() => setFailed(uri)} />
      : <Text accessible={false} className={`font-sans-semibold text-kumo-default ${compact ? "text-xl" : "text-3xl"}`}>{initials}</Text>}
  </View>;
}
