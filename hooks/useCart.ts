import { createContext, createElement, useContext, type ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type CartItem = {
  productId: string;
  name: string;
  price: number;
  cogs: number;
  qty: number;
};

function useCartState(userId: string) {
  const CART_KEY = "cart_items_v2:" + userId;
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<CartItem[]>([]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(CART_KEY).then(saved => {
      if (active && saved) setItems(JSON.parse(saved));
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [CART_KEY]);

  useEffect(() => {
    if (!ready) return;
    const job = items.length
      ? AsyncStorage.setItem(CART_KEY, JSON.stringify(items))
      : AsyncStorage.removeItem(CART_KEY);
    job.catch(() => {});
  }, [CART_KEY, items, ready]);

  const addItem = useCallback(
    (product: { id: string; name: string; price: number; cogs?: number }) => {
      setItems((prev) => {
        const ex = prev.find((i) => i.productId === product.id);
        const next = ex
          ? prev.map((i) =>
              i.productId === product.id ? { ...i, qty: i.qty + 1 } : i
            )
          : [
              ...prev,
              {
                productId: product.id,
                name: product.name,
                price: product.price,
                cogs: product.cogs ?? product.price,
                qty: 1,
              },
            ];
        return next;
      });
    },
    []
  );

  const updateQty = useCallback((productId: string, delta: number) => {
    setItems((prev) => {
      const next = prev
        .map((i) =>
          i.productId === productId
            ? { ...i, qty: Math.max(0, i.qty + delta) }
            : i
        )
        .filter((i) => i.qty > 0);
      return next;
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => {
      const next = prev.filter((i) => i.productId !== productId);
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const total = useMemo(
    () => items.reduce((s, i) => s + i.price * i.qty, 0),
    [items]
  );
  const count = useMemo(
    () => items.reduce((s, i) => s + i.qty, 0),
    [items]
  );

  return { ready, items, addItem, updateQty, removeItem, clearCart, total, count };
}

const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);

export function CartProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const cart = useCartState(userId);
  return cart.ready ? createElement(CartContext.Provider, { value: cart }, children) : null;
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("CartProvider diperlukan");
  return cart;
}
