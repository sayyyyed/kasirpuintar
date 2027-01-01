import { sanitizeCurrency } from "@/utils/currency";
import { supabase } from "../supabase";
import { getSyncSettings, syncAllDetailed } from "../sync";
import { database } from "@/db";
import { Q } from "@nozbe/watermelondb";
import * as Crypto from "expo-crypto";
import { enqueueMutation } from "./helpers";

export type ShiftInput = {
  userId: string;
  openingCash: number;
};

export async function clockIn(input: ShiftInput) {
  const id = Crypto.randomUUID();
  const now = Date.now();

  const payload: Record<string, unknown> = {
    id,
    user_id: input.userId,
    clock_in_at: now,
    clock_out_at: null,
    opening_cash: sanitizeCurrency(input.openingCash),
    closing_cash: null,
    sales_total: 0,
    expense_total: 0,
    status: "open",
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

  await database.write(async () => {
    if (await getOpenShift(input.userId)) throw new Error("Shift sudah aktif.");
    await database.get("shifts").create((s: any) => {
      s._raw.id = id;
      Object.assign(s._raw, payload);
    });
  });

  await enqueueMutation("shifts", id, "upsert", payload);
  return id;
}

export async function clockOut(shiftId: string, closingCash: number) {
  const shift = await database.get("shifts").find(shiftId);
  const now = Date.now();

  const updates: Record<string, unknown> = {
    closed_by: (shift as any).userId,
    close_source: "employee",
    clock_out_at: now,
    closing_cash: sanitizeCurrency(closingCash),
    status: "closed",
    updated_at: now,
  };

  await database.write(async () => {
    if ((shift as any).status !== "open") throw new Error("Shift sudah berakhir.");
    await shift.update((s: any) => {
      Object.assign(s._raw, updates);
    });
  });

  const raw = {
    id: shift.id,
    user_id: (shift as any).userId,
    clock_in_at: (shift as any).clockInAt?.getTime?.() ?? null,
    clock_out_at: (shift as any).clockOutAt?.getTime?.() ?? null,
    opening_cash: (shift as any).openingCash,
    closing_cash: (shift as any).closingCash ?? null,
    sales_total: (shift as any).salesTotal,
    expense_total: (shift as any).expenseTotal,
    status: (shift as any).status,
    created_at: (shift as any).createdAt?.getTime?.() ?? null,
    deleted_at: null,
  };
  await enqueueMutation("shifts", shiftId, "upsert", {
    ...raw,
    ...updates,
  });
}

export async function updateShiftTotals(shiftId: string) {
  const txns = await database
    .get("transactions")
    .query(Q.where("shift_id", Q.eq(shiftId)))
    .fetch();

  const expenses = await database
    .get("expenses")
    .query(Q.where("shift_id", Q.eq(shiftId)))
    .fetch();

  const salesTotal = txns.reduce(
    (sum: number, t: any) => sum + t.total,
    0
  );
  const expenseTotal = expenses.reduce(
    (sum: number, e: any) => sum + (e.type === "income" ? 0 : e.amount),
    0
  );

  const shift = await database.get("shifts").find(shiftId);
  const now = Date.now();

  await database.write(async () => {
    await shift.update((s: any) => {
      Object.assign(s._raw, {
        sales_total: salesTotal,
        expense_total: expenseTotal,
        updated_at: now,
      });
    });
  });

  await enqueueMutation("shifts", shiftId, "upsert", {
    id: shiftId,
    user_id: (shift as any).userId,
    clock_in_at: (shift as any).clockInAt?.getTime?.() ?? null,
    clock_out_at: (shift as any).clockOutAt?.getTime?.() ?? null,
    opening_cash: (shift as any).openingCash,
    closing_cash: (shift as any).closingCash ?? null,
    sales_total: salesTotal,
    expense_total: expenseTotal,
    status: (shift as any).status,
    created_at: (shift as any).createdAt?.getTime?.() ?? null,
    deleted_at: null,
    updated_at: now,
  });
}

export async function getOpenShift(userId: string) {
  const shifts = await database
    .get("shifts")
    .query(
      Q.where("user_id", Q.eq(userId)),
      Q.where("status", Q.eq("open")),
      Q.or(Q.where("deleted_at", null), Q.where("deleted_at", 0))
    )
    .fetch();
  return shifts[0] || null;
}

export async function getShiftsByUser(userId: string) {
  return database
    .get("shifts")
    .query(Q.where("user_id", Q.eq(userId)))
    .fetch();
}

export async function endEmployeeShift(id: string, reason: string) {
  if ((await getSyncSettings()).offlineMode) throw new Error("Nonaktifkan mode offline untuk mengakhiri shift staf.");
  await syncAllDetailed();
  const { data, error } = await supabase.rpc("end_employee_shift", { shift_id: id, reason }).single();
  if (error || !data) {
    throw new Error("Periksa koneksi, akses owner dan status shift. Muat ulang sebelum mencoba lagi.");
  }
  const row = data as { clock_out_at: string; updated_at: string; closed_by: string };
  await database.write(async () => {
    const local = await database.get("shifts").find(id);
    await local.update((shift: any) => {
      shift.status = "closed";
      shift.clockOutAt = new Date(row.clock_out_at);
      shift.updatedAt = new Date(row.updated_at);
      shift.closedBy = row.closed_by;
      shift.closeSource = "owner";
      shift.closeReason = reason;
    });
  });
}
