import AsyncStorage from "@react-native-async-storage/async-storage";
import { sendBytes } from "./printer/bluetooth";
import { formatReceipt } from "./printer/receiptFormatter";
import { getAppSettings } from "@/services/appSettings";

const PRINTER_SETTINGS_KEY = "printer_settings";

export type PaperWidth = 58 | 80;

export type PrinterSettings = {
  paperWidth: PaperWidth;
  showStoreName: boolean;
  showDate: boolean;
  showPayment: boolean;
  footerText: string;
  showCashierName: boolean;
  autoCut?: boolean;
  printerName?: string;
  printerAddress?: string;
};

export type ReceiptInput = {
  storeName?: string;
  employeeName?: string;
  transactionId?: string;
  createdAt?: Date | number;
  items: Array<{
    name: string;
    qty: number;
    price: number;
  }>;
  total: number;
  paymentMethod: string;
  paid: number;
  change: number;
};

const DEFAULT_SETTINGS: PrinterSettings = {
  paperWidth: 58,
  showStoreName: true,
  showDate: true,
  showPayment: true,
  footerText: "Terima kasih",
  showCashierName: true,
};

export async function getPrinterSettings(): Promise<PrinterSettings> {
  const raw = await AsyncStorage.getItem(PRINTER_SETTINGS_KEY);
  if (!raw) return DEFAULT_SETTINGS;

  try {
    const parsed = JSON.parse(raw) as Partial<PrinterSettings>;
    const address = parsed.printerAddress;
    const printerAddress = typeof address === "string" && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(address)
      ? address : undefined;
    return {
      printerAddress,
      autoCut: !!printerAddress && parsed.autoCut === true,
      paperWidth: parsed.paperWidth === 80 ? 80 : 58,
      showStoreName: parsed.showStoreName !== false,
      showDate: parsed.showDate !== false,
      showPayment: parsed.showPayment !== false,
      footerText: typeof parsed.footerText === "string" ? parsed.footerText : DEFAULT_SETTINGS.footerText,
      showCashierName: parsed.showCashierName !== false,
      printerName: printerAddress && typeof parsed.printerName === "string" ? parsed.printerName : undefined,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function savePrinterSettings(settings: PrinterSettings) {
  await AsyncStorage.setItem(PRINTER_SETTINGS_KEY, JSON.stringify(settings));
}

let printing = false;

export async function printReceipt(receipt: ReceiptInput) {
  if (printing) throw new Error("Pencetakan sedang berlangsung.");
  printing = true;
  try {
    const [settings, app] = await Promise.all([getPrinterSettings(), getAppSettings()]);
    if (!settings.printerAddress) {
      throw new Error("Pilih printer di Pengaturan Printer terlebih dahulu.");
    }
    const bytes = formatReceipt({ ...receipt, storeName: receipt.storeName || app.storeName }, settings);
    await sendBytes(settings.printerAddress, bytes);
  } finally {
    printing = false;
  }
}

export async function testPrint() {
  await printReceipt({
    transactionId: "TEST",
    createdAt: Date.now(),
    items: [{ name: "Test Printer", qty: 1, price: 1000 }],
    total: 1000,
    paymentMethod: "cash",
    paid: 1000,
    change: 0,
  });
}
