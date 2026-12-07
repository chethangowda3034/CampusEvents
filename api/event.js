export default async function handler(req, res) {
  const webhookUrl = process.env.EVENTS_REGISTRY_WEBHOOK;

  if (!webhookUrl) {
    return res.status(500).json({ error: "EVENTS_REGISTRY_WEBHOOK is not configured" });
  }

  if (req.method === "POST") {
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body || {})
      });
      const text = await response.text();
      return res.status(200).send(text);
    } catch (err) {
      return res.status(500).json({ error: "Failed to save event code", details: err.message });
    }
  }

  if (req.method === "GET") {
    try {
      const code = String(req.query.code || "").trim();
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ found: false, error: "Please enter a valid 6-digit event code" });
      }

      const url = `${webhookUrl}?code=${encodeURIComponent(code)}`;
      const response = await fetch(url, { method: "GET" });
      const text = await response.text();
      return res.status(200).send(text);
    } catch (err) {
      return res.status(500).json({ error: "Failed to look up event code", details: err.message });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}