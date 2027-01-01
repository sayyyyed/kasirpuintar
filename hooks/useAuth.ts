import { createContext, createElement, useContext, type ReactNode, useEffect, useRef, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/services/supabase";
import { signInWithPin } from "@/services/auth";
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

  useEffect(() => {
    let alive = true;
    let revision = 0;
    const hydrate = async () => {
      const saved = await AsyncStorage.getItem(SESSION_KEY);
      if (!saved) return;
      const profile: AuthUser = JSON.parse(saved);
      if (!profile.id || !profile.name || !redirectFor(profile)) return;
      if (profile.role === "owner") {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== profile.id) return;
      }
      if (alive && !revision) {
        userRef.current = profile;
        setUser(profile);
      }
    };
    const { data: listener } = supabase.auth.onAuthStateChange(event => {
      if (event !== "SIGNED_OUT" || userRef.current?.role !== "owner") return;
      revision++;
      userRef.current = null;
      setUser(null);
      void AsyncStorage.removeItem(SESSION_KEY);
    });
    hydrate().catch(() => {}).finally(() => { if (alive) setIsLoading(false); });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const login = useCallback(async (pin: string) => {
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

    const sessionData = { ...data.user };
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
    userRef.current = sessionData;
    setUser(sessionData);
    return { error: null, redirectPath: redirectFor(sessionData) };
  }, []);

  const signOut = useCallback(async () => {
    const current = userRef.current;
    userRef.current = null;
    if (current?.role === "owner") {
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {}
    }
    setUser(null);
    await AsyncStorage.multiRemove([SESSION_KEY, "cart_items_v1"]);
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
