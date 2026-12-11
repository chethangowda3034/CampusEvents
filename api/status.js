import {readTicket, registry} from "../lib/registry.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed."});
  try {
    const receipt = readTicket(req.body?.ticket);
    if (!receipt) return res.status(403).json({error:"Invalid or expired status link."});
    return res.json(await registry({action:"receiptStatus", ...receipt}));
  } catch { return res.status(502).json({error:"Status is temporarily unavailable."}); }
}
