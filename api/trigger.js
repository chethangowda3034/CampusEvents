export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = body.action || 'JOIN';
  const payload = body.payload && typeof body.payload === 'object'
    ? body.payload
    : {
        sheetId: body.sheetId || '',
        folderId: body.folderId || '',
        participantName: body.participantName || '',
        usn: body.usn || '',
        email: body.email || '',
        teamMembers: String(body.teamMembers || '1'),
        expectedUpiId: body.expectedUpiId || '',
        expectedFee: String(body.expectedFee || ''),
        screenshotLink: body.screenshotLink || '',
      };

  const inputArgumentsStr = JSON.stringify(payload);
  if (inputArgumentsStr.length > 10000) {
    return res.status(400).json({
      error: `InputArguments length (${inputArgumentsStr.length}) exceeds UiPath's 10,000-character limit.`
    });
  }

  const ORG = process.env.UIPATH_ORG_NAME;
  const TENANT = process.env.UIPATH_TENANT_NAME;
  const TOKEN = process.env.UIPATH_TOKEN;

  const isHost = action === 'HOST';
  const RELEASE_KEY = isHost
    ? process.env.UIPATH_HOST_PROCESS_KEY
    : process.env.UIPATH_JOIN_PROCESS_KEY;

  const FOLDER_ID = isHost
    ? (process.env.UIPATH_HOST_FOLDER_ID || process.env.UIPATH_FOLDER_ID)
    : process.env.UIPATH_FOLDER_ID;

  if (!ORG || !TENANT || !TOKEN) {
    return res.status(500).json({ error: 'Missing UiPath Org, Tenant, or Token environment variable' });
  }

  if (!RELEASE_KEY) {
    return res.status(500).json({ error: 'Missing UiPath Process ReleaseKey environment variable' });
  }

  if (!FOLDER_ID) {
    return res.status(500).json({ error: 'Missing UiPath Folder ID environment variable' });
  }

  try {
    const response = await fetch(
      `https://cloud.uipath.com/${ORG}/${TENANT}/orchestrator_/odata/Jobs/UiPath.Server.Configuration.OData.StartJobs`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${TOKEN}`,
          'Content-Type': 'application/json',
          'X-UIPATH-OrganizationUnitId': String(FOLDER_ID).trim(),
        },
        body: JSON.stringify({
          startInfo: {
            ReleaseKey: RELEASE_KEY,
            Strategy: 'ModernJobsCount',
            JobsCount: 1,
            InputArguments: inputArgumentsStr,
          },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.message || data.error || 'UiPath StartJobs request failed',
        details: data,
      });
    }

    return res.status(200).json({
      success: true,
      jobId: data.value?.[0]?.Key,
      value: data.value,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}