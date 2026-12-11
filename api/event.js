import {OAuth2Client} from "google-auth-library";
import {registry} from "../lib/registry.js";

const google = new OAuth2Client();
const audience = "97593968816-2di55vc32nk7d1n9gmhajlsjq7tg5uvt.apps.googleusercontent.com";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const eventCode = String(req.query.code || "");
      if (!/^\d{6}$/.test(eventCode)) return res.status(400).json({error:"Enter a six-digit event code."});
      return res.json(await registry({action:"lookup", eventCode}));
    }
    if (req.method !== "POST") return res.status(405).json({error:"Method not allowed."});
    const {action, credential, eventName, expectedUpiId, expectedFee} = req.body || {};
    if (action !== "createEvent") return res.status(400).json({error:"Unknown event action."});
    let identity;
    try {
      identity = (await google.verifyIdToken({idToken:credential, audience})).getPayload();
    } catch { return res.status(401).json({error:"Sign in with Google again to create an event."}); }
    if (!identity?.email_verified) return res.status(403).json({error:"A verified organizer email is required."});
    const result = await registry({action, eventName, expectedUpiId, expectedFee, organizerEmail:identity.email});
    return res.status(201).json({eventCode:result.eventCode, sheetId:result.sheetId});
  } catch (e) { return res.status(502).json({error:e.message}); }
}
