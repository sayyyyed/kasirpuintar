import { createContext, createElement, useContext, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import Button from "@/components/ui/Button";
import { useAuth } from "./useAuth";
import type { Shift } from "@/db/models";
import { useEffect, useMemo, useState } from "react";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/db";

function useActiveShift(userId: string) {
  const [attempt, retry] = useState(0);
  const [state, setState] = useState("loading");
  const [shift, setShift] = useState<Shift | null>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const query = database.get<Shift>("shifts").query(
      Q.where("user_id", Q.eq(userId)),
      Q.where("status", Q.eq("open")),
      Q.or(Q.where("deleted_at", null), Q.where("deleted_at", 0)),
      Q.sortBy("clock_in_at", Q.desc)
    );

    const sub = query.observeWithColumns(["clock_in_at"]).subscribe({ next: records => {
      setState("ready");
      setShift(records.length > 0 ? records[0] : null);
      if (records.length === 0) {
        setElapsed(0);
      }
    }, error: () => setState("error") });

    return () => sub.unsubscribe();
  }, [userId, attempt]);

  const started = shift?.clockInAt?.getTime();
  useEffect(() => {
    if (!started) return;
    const tick = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [started]);

  const formattedTime = useMemo(() => {
    const hrs = Math.floor(elapsed / 3600);
    const mins = Math.floor((elapsed % 3600) / 60);
    const secs = elapsed % 60;
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }, [elapsed]);

  return { shift, elapsed, formattedTime, state, retry: () => { setState("loading"); retry(n => n + 1); } };
}

const Context = createContext<ReturnType<typeof useActiveShift> | null>(null);

export function ShiftProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const value = useActiveShift(user!.id);
  if (value.state !== "ready") {
    return createElement(View, { style: { flex: 1, alignItems: "center", justifyContent: "center" } },
      value.state === "error"
        ? createElement(Button, { onPress: value.retry, children: "Gagal memuat shift. Coba lagi" })
        : createElement(ActivityIndicator));
  }
  return createElement(Context.Provider, { value }, children);
}

export function useShift() {
  const value = useContext(Context);
  if (!value) throw new Error("ShiftProvider diperlukan");
  return value;
}
