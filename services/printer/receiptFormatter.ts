import type { PrinterSettings, ReceiptInput } from "../printer";
import { ascii, EscPos, wrap } from "./escpos";

const methods: Record<string, string> = { cash: "Tunai", qris: "QRIS", transfer: "Transfer" };
const money = (n: number) => "Rp " + n.toLocaleString("id-ID");
const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function formatReceipt(r: ReceiptInput, settings: PrinterSettings) {
  const date = new Date(r.createdAt ?? Date.now());
  if (!r.items?.length || !Number.isFinite(date.getTime()) ||
      ![r.total, r.paid, r.change].every(valid) || !r.paymentMethod ||
      r.items.some(i => !i.name || !ascii(i.name) || !valid(i.qty) || !i.qty ||
        !valid(i.price) || !valid(i.qty * i.price))) {
    throw new Error("Data struk kosong atau tidak valid. Periksa transaksi.");
  }

  const width = settings.paperWidth === 58 ? 32 : 48;
  const out = new EscPos();
  const rule = () => out.line("-".repeat(width));
  function center(value: string, bold = false) {
    for (const line of wrap(value, width)) {
      out.line(" ".repeat(Math.floor((width - line.length) / 2)) + line, bold);
    }
  }
  function pair(label: string, value: string, bold = false) {
    const left = ascii(label);
    const right = ascii(value);
    if (left.length + right.length < width) {
      out.line(left + right.padStart(width - left.length), bold);
    } else {
      for (const line of wrap(left, width)) out.line(line, bold);
      for (const line of wrap(right, width)) out.line(line.padStart(width), bold);
    }
  }

  if (settings.showStoreName) center(r.storeName || "KasirPuintar", true);
  if (settings.showDate) center(date.toLocaleString("id-ID"));
  if (r.transactionId) center("ID: " + r.transactionId);
  if (settings.showCashierName && r.employeeName) center("Kasir: " + r.employeeName);
  rule();
  for (const item of r.items) {
    for (const line of wrap(item.name, width)) out.line(line);
    pair(item.qty + " x " + money(item.price), money(item.qty * item.price));
  }
  rule();
  pair("TOTAL", money(r.total), true);
  if (settings.showPayment) {
    pair("Metode", methods[r.paymentMethod] || r.paymentMethod);
    pair("Dibayar", money(r.paid));
    if (r.change > 0) pair("Kembalian", money(r.change));
  }
  rule();
  center(settings.footerText);
  return out.finish(settings.autoCut === true);
}
