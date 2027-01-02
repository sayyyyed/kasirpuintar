import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/db";
import type { Product, Category, TransactionItem, Transaction } from "@/db/models";
import { formatCurrency } from "@/utils/currency";
import { PeriodFilter, periodStart } from "../ShiftHistory";
import Button from "../ui/Button";
import ProductAvatar from "../ui/ProductAvatar";

type Sold = { name: string; id: string; qty: number; total: number };
const live = () => Q.or(Q.where("deleted_at",null), Q.where("deleted_at",0));

export default function BestSellers() {
  const [period, changePeriod] = useState(0);
  const [category, select] = useState("");
  const [expanded, show] = useState(false);
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [sales, setSales] = useState(new Set<string>());
  const [products, setProducts] = useState(new Map<string,Product>());
  const [categories, setCategories] = useState(new Map<string,string>());
  const [today, refresh] = useState(new Date().toDateString());
  useEffect(() => {
    const timer = setInterval(() => refresh(new Date().toDateString()),60000);
    const a = database.get<Product>("products").query().observeWithColumns(["category_id","name"])
      .subscribe(rows => setProducts(new Map(rows.map(p => [p.id,p]))));
    const b = database.get<Category>("categories").query(live()).observeWithColumns(["name"])
      .subscribe(rows => setCategories(new Map(rows.map(c => [c.id,c.name]))));
    return () => {clearInterval(timer); a.unsubscribe(); b.unsubscribe();};
  },[]);
  useEffect(() => {
    const since = periodStart(period);
    const from = () => Q.where("created_at",Q.gte(since));
    const a = database.get<Transaction>("transactions").query(from(),live())
      .observe().subscribe(rows => setSales(new Set(rows.map(t => t.id))));
    const b = database.get<TransactionItem>("transaction_items").query(from(),live())
      .observeWithColumns(["category_id","qty","subtotal"]).subscribe(rows => setItems([...rows]));
    return () => {a.unsubscribe(); b.unsubscribe();};
  },[period,today]);

  const { groups, ranked } = useMemo(() => {
    const groups = new Map(categories);
    const totals = new Map<string,Sold>();
    for (const item of items) {
      if (!sales.has(item.transactionId)) continue;
      const product = products.get(item.productId);
      const group = item.categoryId || product?.categoryId || "unknown";
      if (!groups.has(group)) groups.set(group,item.categoryName || "Tanpa kategori");
      if (category && group !== category) continue;
      const row = totals.get(item.productId) || {
        id:item.productId, name:product?.name || item.productName, qty:0, total:0,
      };
      row.qty += item.qty;
      row.total += item.subtotal;
      totals.set(row.id,row);
    }
    const ranked = Array.from(totals.values()).sort((a,b) =>
      b.qty-a.qty || b.total-a.total || a.name.localeCompare(b.name,"id"));
    return { groups, ranked };
  },[categories,items,products,sales,category]);

  return <View className="px-6 mt-8 gap-2">
    <Text className="font-sans-semibold text-lg text-kumo-default">Produk Terlaris</Text>
    <PeriodFilter value={period} onChange={i => {changePeriod(i); show(false); select("");}} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pb-2">
      {[["","Semua kategori"], ...Array.from(groups)].map(([id,label]) =>
        <Button key={id} variant={id === category ? "primary" : "outline"}
          onPress={() => {select(id);show(false);}}>{label}</Button>)}
    </ScrollView>
    {!ranked.length && <Text className="font-sans text-kumo-subtle">Belum ada penjualan untuk pilihan ini.</Text>}
    {ranked.slice(0,expanded ? ranked.length : 5).map((p,i) => <View key={p.id} className="flex-row items-center py-3 gap-3 border-b border-kumo-line">
      <Text className="font-sans-semibold text-kumo-default">{i+1}</Text>
      <ProductAvatar compact name={p.name} uri={products.get(p.id)?.imageUrl} />
      <View className="flex-1 gap-1">
        <Text className="text-base font-sans-semibold text-kumo-default">{p.name}</Text>
        <Text className="font-sans text-kumo-default">{p.qty} terjual · {formatCurrency(p.total)}</Text>
        <View className="h-1 bg-kumo-fill rounded-full">
          <View className="h-1 bg-kumo-brand rounded-full" style={{width: 100*p.qty/Math.max(1,ranked[0].qty)+"%" as `${number}%`}} />
        </View>
      </View>
    </View>)}
    {ranked.length > 5 && <Button variant="outline" onPress={() => show(!expanded)}>
      {!expanded ? "Lihat Semua Produk" : "Tampilkan 5 Produk"}
    </Button>}
  </View>;
}
