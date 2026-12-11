import {issueTicket, registry} from "../lib/registry.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed."});
  const {eventCode, participantName, usn, email, teamMembers, receiptUrl, base64Image} = req.body || {};
  if (!/^\d{6}$/.test(eventCode) || typeof participantName !== "string" || !participantName.trim() ||
      participantName.length > 150 || !/^[\w-]{1,60}$/.test(usn || "") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") ||
      email.length > 254 || !/^(?:[1-9]|1[0-5])$/.test(teamMembers) ||
      Boolean(receiptUrl) === Boolean(base64Image)) return res.status(400).json({error:"Check the registration details and provide one receipt."});
  const env = process.env;
  if (![env.UIPATH_ORG_NAME, env.UIPATH_TENANT_NAME, env.UIPATH_TOKEN, env.UIPATH_JOIN_PROCESS_KEY, env.UIPATH_FOLDER_ID].every(Boolean)) {
    return res.status(503).json({error:"Verification service is not configured."});
  }
  try {
    const stored = await registry(receiptUrl ?
      {action:"importReceipt", eventCode, usn, receiptUrl} :
      {action:"uploadReceipt", eventCode, usn, base64Image});
    const {sheetId, folderId, expectedUpiId, expectedFee, screenshotLink, fileId} = stored;
    if (!stored.success || ![sheetId, folderId, expectedUpiId, screenshotLink, fileId].every(Boolean) || expectedFee == null) {
      throw new Error("Registry did not return a complete receipt record.");
    }
    const payload = {participantName, usn, email, teamMembers:String(teamMembers), sheetId, folderId,
      expectedUpiId, expectedFee:String(expectedFee), screenshotLink};
    const endpoint = "https://cloud.uipath.com/" + encodeURIComponent(env.UIPATH_ORG_NAME) + "/" +
      encodeURIComponent(env.UIPATH_TENANT_NAME) + "/orchestrator_/odata/Jobs/UiPath.Server.Configuration.OData.StartJobs";
    const job = await fetch(endpoint, {method:"POST", headers:{
      Authorization:"Bearer " + env.UIPATH_TOKEN, "Content-Type":"application/json",
      "X-UIPATH-OrganizationUnitId":env.UIPATH_FOLDER_ID
    }, body:JSON.stringify({startInfo:{ReleaseKey:env.UIPATH_JOIN_PROCESS_KEY, Strategy:"ModernJobsCount",
      JobsCount:1, InputArguments:JSON.stringify(payload)}})});
    if (!job.ok) throw new Error("Receipt saved, but UiPath did not accept the verification job.");
    const result = await job.json();
    if (!result.value?.[0]?.Key) throw new Error("Receipt saved. UiPath job status could not be confirmed.");
    return res.status(202).json({ticket:issueTicket(eventCode, fileId)});
  } catch (e) { return res.status(502).json({error:e.message}); }
}
