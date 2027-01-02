import { formatDateTime } from "@/utils/time";
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { database } from "@/db";

const WATERMARK_KEY = "sync_last_pulled_at";

export function useSyncStatus() {
  const [offline, setOffline] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [outboxPending, setOutboxPending] = useState(0);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setIsOnline(!!state.isConnected);
    });

    AsyncStorage.getItem(WATERMARK_KEY).then((val) => setLastSync(val));

    const interval = setInterval(() => {
      AsyncStorage.multiGet([WATERMARK_KEY, "sync_offline_mode"]).then(([last, mode]) => {
        setLastSync(last[1]);
        setOffline(mode[1] === "true");
      });
      database
        .get("sync_outbox")
        .query()
        .fetchCount()
        .then((count) => setOutboxPending(count));
    }, 3000);

    database
      .get("sync_outbox")
      .query()
      .fetchCount()
      .then((count) => setOutboxPending(count));

    return () => {
      unsub();
      clearInterval(interval);
    };
  }, []);

  const lastSyncFormatted = lastSync
    ? formatDateTime(new Date(lastSync))
    : "Belum pernah";

  return { isOnline: isOnline && !offline, lastSyncFormatted, outboxPending };
}
