import { database } from "@/db";
import { Q } from "@nozbe/watermelondb";
import * as Crypto from "expo-crypto";
import { enqueueMutation } from "./helpers";
import { sanitizeCurrency } from "@/utils/currency";

export type ProductInput = {
  barcode?: string;
  name: string;
  categoryId: string;
  price: number;
  cogs: number;
  imageUrl?: string;
};

export async function createProduct(input: ProductInput) {
  const id = Crypto.randomUUID();
  const now = Date.now();

  const payload: Record<string, unknown> = {
    id,
    sku: "PRD-" + id.replace(/-/g, "").slice(0, 8).toUpperCase(),
    barcode: input.barcode ?? null,
    name: input.name,
    category_id: input.categoryId,
    price: sanitizeCurrency(input.price),
    cogs: sanitizeCurrency(input.cogs),
    stock: 0,
    image_url: input.imageUrl ?? null,
    active: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

  await database.write(async () => {
    while (await database.get("products").query(Q.where("sku", String(payload.sku))).fetchCount()) {
      payload.sku = "PRD-" + Crypto.randomUUID().slice(0, 8).toUpperCase();
    }
    await database.get("products").create((p: any) => {
      p._raw.id = id;
      Object.assign(p._raw, payload);
    });
  });

  await enqueueMutation("products", id, "upsert", payload);
  return id;
}

export async function updateProduct(
  id: string,
  input: Partial<ProductInput>
) {
  const product = await database.get("products").find(id);
  const now = Date.now();

  const updates: Record<string, unknown> = { updated_at: now };
  if (input.barcode !== undefined) updates.barcode = input.barcode;
  if (input.name !== undefined) updates.name = input.name;
  if (input.categoryId !== undefined) updates.category_id = input.categoryId;
  if (input.price !== undefined) updates.price = sanitizeCurrency(input.price);
  if (input.cogs !== undefined) updates.cogs = sanitizeCurrency(input.cogs);
  if (input.imageUrl !== undefined) updates.image_url = input.imageUrl;

  await database.write(async () => {
    await product.update((p: any) => {
      Object.assign(p._raw, updates);
    });
  });

  await enqueueMutation("products", id, "upsert", {
    id,
    sku: (product as any).sku,
    barcode: (product as any).barcode ?? null,
    name: (product as any).name,
    category_id: (product as any).categoryId,
    price: (product as any).price,
    cogs: (product as any).cogs,
    stock: (product as any).stock,
    image_url: (product as any).imageUrl ?? null,
    active: (product as any).active,
    created_at: (product as any).createdAt?.getTime?.() ?? null,
    deleted_at: null,
    ...updates,
  });
}

export async function deleteProduct(id: string) {
  const now = Date.now();

  await database.write(async () => {
    const product = await database.get("products").find(id);
    await product.update((p: any) => {
      p.deleted_at = now;
      p.updated_at = now;
      p.active = false;
    });
  });

  await enqueueMutation("products", id, "upsert", {
    deleted_at: now,
    updated_at: now,
    active: false,
  });
}

export async function getProductsByCategory(categoryId: string) {
  const records = await database
    .get("products")
    .query(
      Q.where("category_id", Q.eq(categoryId)),
      Q.where("deleted_at", Q.eq(null)),
      Q.where("active", Q.eq(true))
    )
    .fetch();
  return records;
}

export async function searchProducts(query: string) {
  const records = await database
    .get("products")
    .query(
      Q.where("name", Q.like(`%${Q.sanitizeLikeString(query)}%`)),
      Q.where("deleted_at", Q.eq(null)),
      Q.where("active", Q.eq(true))
    )
    .fetch();
  return records;
}
