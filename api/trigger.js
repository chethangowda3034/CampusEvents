export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { action, payload } = req.body;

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
            InputArguments: JSON.stringify(payload ?? {}),
          },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);

    return res.status(200).json({ success: true, jobId: data.value?.[0]?.Key });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}