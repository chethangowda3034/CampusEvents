import {createHmac, timingSafeEqual} from "node:crypto";

export async function registry(payload) {
  const url = process.env.EVENTS_REGISTRY_WEBHOOK;
  const secret = process.env.CAMPUS_REGISTRY_SECRET;
  if (!url || !secret) throw new Error("Event registry is not configured.");
  const response = await fetch(url, {method: "POST", headers: {"Content-Type":"application/json"},
    body: JSON.stringify({...payload, serverKey: secret})});
  let data;
  try { data = await response.json(); } catch { throw new Error("Event registry returned an unreadable response."); }
  if (!response.ok || data.error || data.success === false) throw new Error(data.error || "Event registry request failed.");
  return data;
}

export function issueTicket(eventCode, fileId) {
  const value = [eventCode, fileId, Date.now() + 3600000].join(".");
  const signature = createHmac("sha256", process.env.CAMPUS_REGISTRY_SECRET).update(value).digest("hex");
  return value + "." + signature;
}

export function readTicket(ticket) {
  const parts = String(ticket || "").split(".");
  const [eventCode, fileId, expires, signature] = parts;
  if (parts.length !== 4 || !/^\d{6}$/.test(eventCode) || !/^[\w-]+$/.test(fileId) ||
      !/^\d+$/.test(expires) || Number(expires) < Date.now() || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const digest = createHmac("sha256", process.env.CAMPUS_REGISTRY_SECRET)
    .update(parts.slice(0, 3).join(".")).digest();
  return timingSafeEqual(digest, Buffer.from(signature, "hex")) ? {eventCode, fileId} : null;
}
