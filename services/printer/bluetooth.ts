import { PermissionsAndroid, Platform } from "react-native";

export type PairedDevice = { name: string; address: string };
type Driver = typeof import("@netinove/thermal-printer");

function driver(): Driver {
  if (Platform.OS !== "android") throw new Error("Cetak Bluetooth hanya tersedia di Android.");
  try {
    return require("@netinove/thermal-printer");
  } catch {
    throw new Error("Modul printer belum tersedia. Gunakan APK terbaru.");
  }
}

const pairing = "Pasangkan printer di Pengaturan Bluetooth Android, lalu muat ulang daftar.";
const disabled = "Aktifkan Bluetooth Android lalu coba lagi.";
const unsupported = "Perangkat tidak mendukung Bluetooth.";
const denied = "Izinkan akses Perangkat sekitar di Pengaturan aplikasi Android.";
const errors: Record<string, string> = {
  ERR_BT_UNAVAILABLE: unsupported,
  ERR_BT_DISABLED: disabled,
  ERR_PERMISSION_DENIED: denied,
  ERR_PAIRING_FAILED: pairing,
  ERR_PAIRING_TIMEOUT: pairing,
  ERR_INVALID_ADDRESS: pairing,
};

function failure(error: unknown, fallback: string) {
  return new Error(errors[(error as { code?: string })?.code ?? ""] || fallback);
}

export async function pairedDevices(): Promise<PairedDevice[]> {
  const bt = driver();
  if (Number(Platform.Version) >= 31) {
    const permission = PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT;
    if (!(await PermissionsAndroid.check(permission))) {
      const result = await PermissionsAndroid.request(permission);
      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) throw new Error(denied);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        throw new Error("Izin Bluetooth ditolak. Coba lagi dan izinkan akses Perangkat sekitar.");
      }
    }
  }
  const state = await bt.getBluetoothState().catch(e => { throw failure(e, disabled); });
  if (state === "unsupported") throw new Error(unsupported);
  if (state !== "enabled") throw new Error(disabled);
  const devices = await bt.getBondedPrinters().catch(e => { throw failure(e, pairing); });
  return devices.filter(d => d.bonded).map(d => ({
    address: d.address,
    name: d.name === "Dispositivo sem nome" || !d.name ? "Tanpa nama" : d.name,
  }));
}

// A JS deadline cannot cancel a blocking RFCOMM socket. Keep the native job
// exclusive until cleanup and never advance a late connection to write().
let active = false;

export async function sendBytes(address: string, bytes: number[]) {
  if (active) throw new Error("Printer masih menyelesaikan operasi sebelumnya. Tunggu sebentar.");
  const bt = driver();
  active = true;
  try {
    const devices = await pairedDevices();
    if (!devices.some(d => d.address === address)) throw new Error(pairing);
  } catch (error) {
    active = false;
    throw error;
  }

  let expired = false;
  let writing = false;
  let timer: ReturnType<typeof setTimeout>;
  const uncertain = "Pengiriman terputus atau belum terkonfirmasi. Periksa struk sebelum mencetak ulang.";
  const job = async () => {
    try {
      const state = bt.getConnectionState();
      if (!state.connected || state.address !== address) {
        if (state.connected) await bt.disconnect();
        if (expired) return;
        await bt.connect(address);
      }
      if (expired) return;
      const current = bt.getConnectionState();
      if (!current.connected || current.address !== address) throw new Error();
      writing = true;
      await bt.write(bytes);
    } catch (error) {
      throw failure(error, writing ? uncertain : "Koneksi gagal. Periksa daya dan jarak printer.");
    } finally {
      await bt.disconnect().catch(() => {});
      active = false;
    }
  };
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error(writing ? uncertain : "Koneksi terlalu lama. Periksa daya dan jarak printer."));
    }, 30000);
  });
  return Promise.race([job(), deadline]).finally(() => clearTimeout(timer));
}
