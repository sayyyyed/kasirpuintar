import { useEffect, useState } from "react";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/db";

type ProductRow = {
  id: string;
  sku: string;
  name: string;
  category_id: string;
  price: number;
  cogs: number;
  stock: number;
  image_url?: string;
  active: boolean;
};

export function useProducts(categoryId?: string, searchQuery?: string) {
  const [products, setProducts] = useState<ProductRow[]>([]);

  useEffect(() => {
    const conditions: any[] = [
      Q.where("deleted_at", Q.eq(null)),
      Q.where("active", Q.eq(true)),
    ];

    if (categoryId) {
      conditions.push(Q.where("category_id", Q.eq(categoryId)));
    }

    if (searchQuery) {
      conditions.push(
        Q.where("name", Q.like(`%${Q.sanitizeLikeString(searchQuery)}%`))
      );
    }

    const query = database.get("products").query(...conditions);

    const sub = query.observeWithColumns(["name","category_id","price","cogs","image_url","stock"]).subscribe((records: any) => {
      setProducts(
        records.map((r: any) => ({ id: r.id, sku: r.sku, name: r.name, category_id: r.categoryId, price: r.price, cogs: r.cogs, stock: r.stock, image_url: r.imageUrl, active: r.active }))
      );
    });

    return () => sub.unsubscribe();
  }, [categoryId, searchQuery]);

  return products;
}
