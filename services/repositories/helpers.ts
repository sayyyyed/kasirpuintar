import { database } from "@/db";
import { schedulePush } from "@/services/sync";

export function prepareMutation(tableName: string, recordId: string, payload: Record<string, unknown>, operation = "upsert") {
  return database.get("sync_outbox").prepareCreate((row: any) => {
    row.tableName = tableName;
    row.recordId = recordId;
    row.operation = operation;
    row.payload = JSON.stringify(payload);
    row.attempts = 0;
  });
}

export async function enqueueMutation(
  tableName: string,
  recordId: string,
  operation: string,
  payload: Record<string, unknown>
) {
  await database.write(async () => {
    await database.batch(prepareMutation(tableName, recordId, payload, operation));
  });

  // Online: kirim otomatis (debounced) supaya tidak perlu tombol sync.
  schedulePush();
}
