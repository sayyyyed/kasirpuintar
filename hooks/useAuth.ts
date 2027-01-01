import { createContext, createElement, useContext, type ReactNode, useEffect, useRef, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/services/supabase";
import { currentCashier, signInWithPin } from "@/services/auth";
import { syncAllDetailed } from "@/services/sync";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: "owner" | "cashier";
};

const SESSION_KEY = "user_session_v2";

function redirectFor(user: AuthUser | null): string | null {
  if (user?.role === "owner") return "/(admin)/analytics";
  if (user?.role === "cashier") return "/(employee)/dashboard";
  return null;
}

function useSession() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const userRef = useRef<AuthUser | null>(null);

  const generation = useRef(0);
  useEffect(() => {
    let alive = true;
    const revision = generation.current;
    const hydrate = async () => {
      const saved = await AsyncStorage.getItem(SESSION_KEY);
      if (!saved) return;
      let profile: AuthUser = JSON.parse(saved);
      if (!profile.id || !profile.name || !redirectFor(profile)) return;
      if (profile.role === "owner") {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== profile.id) return;
      }
      if (profile.role === "cashier") {
        const cashier = await currentCashier(profile.id);
        if (!cashier) return;
        profile = cashier;
      }
      if (alive && revision === generation.current) {
        userRef.current = profile;
        setUser(profile);
      }
    };
    const { data: listener } = supabase.auth.onAuthStateChange(event => {
      if (event !== "SIGNED_OUT" || userRef.current?.role !== "owner") return;
      generation.current++;
      userRef.current = null;
      setUser(null);
      void AsyncStorage.removeItem(SESSION_KEY);
    });
    hydrate().catch(() => {}).finally(() => { if (alive) setIsLoading(false); });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const login = useCallback(async (pin: string) => {
    const revision = ++generation.current;
    const { data, error } = await signInWithPin(pin);
    if (error || !data?.user) {
      return { error };
    }

    // Kegagalan push (upload) tidak menghalangi login; hanya kegagalan pull
    // (unduh data) yang dianggap fatal karena data lokal belum lengkap.
    const { pullFailed } = await syncAllDetailed();
    if (pullFailed > 0) {
      return {
        data: null,
        error: new Error(
          "Login berhasil, tetapi data belum selesai diunduh. Periksa koneksi lalu coba lagi."
        ),
      };
    }

    const sessionData = data.user.role === "cashier"
      ? await currentCashier(data.user.id, pin)
      : data.user;
    if (!sessionData || revision !== generation.current) {
      return { error: new Error("Akun atau PIN berubah. Silakan masuk kembali.") };
    }
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
    userRef.current = sessionData;
    setUser(sessionData);
    return { error: null, redirectPath: redirectFor(sessionData) };
  }, []);

  const signOut = useCallback(async () => {
    generation.current++;
    const current = userRef.current;
    userRef.current = null;
    if (current?.role === "owner") {
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {}
    }
    await AsyncStorage.multiRemove([SESSION_KEY, "cart_items_v1", "cart_items_v2:" + current?.id]);
    setUser(null);
  }, []);

  const redirectPath = redirectFor(user);

  return { user, isLoading, login, signOut, redirectPath };
}

const AuthContext = createContext<ReturnType<typeof useSession> | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  return createElement(AuthContext.Provider, { value: session }, children);
}

export function useAuth() {
  const session = useContext(AuthContext);
  if (!session) throw new Error("AuthProvider diperlukan");
  return session;
}
