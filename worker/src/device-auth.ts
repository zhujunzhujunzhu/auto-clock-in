import type { Env } from "./env";
import { verifySecret } from "./password";

type DeviceRow = {
  id: string;
  user_id: string;
  report_key_hash: string;
  enabled: number;
};

export type AuthenticatedDevice = {
  id: string;
  userId: string;
};

export async function requireDevice(request: Request, env: Env): Promise<AuthenticatedDevice> {
  const deviceId = request.headers.get("x-device-id") || "";
  const reportKey = request.headers.get("x-report-key") || "";
  if (!deviceId || !reportKey) throw new Error("device_unauthorized");

  const device = await env.DB.prepare("SELECT id, user_id, report_key_hash, enabled FROM devices WHERE id = ?")
    .bind(deviceId)
    .first<DeviceRow>();

  if (!device || device.enabled !== 1 || !(await verifySecret(reportKey, device.report_key_hash))) {
    throw new Error("device_unauthorized");
  }

  const now = new Date().toISOString();
  await env.DB.prepare("UPDATE devices SET last_seen_at = ?, updated_at = ? WHERE id = ?")
    .bind(now, now, device.id)
    .run();

  return { id: device.id, userId: device.user_id };
}
