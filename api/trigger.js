export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { action, payload } = req.body;

  const ORG = process.env.UIPATH_ORG_NAME;
  const TENANT = process.env.UIPATH_TENANT_NAME;
  const TOKEN = process.env.UIPATH_TOKEN;
  const RELEASE_KEY = action === 'HOST'
    ? process.env.UIPATH_HOST_PROCESS_KEY
    : process.env.UIPATH_JOIN_PROCESS_KEY;

  try {
    const response = await fetch(
      `https://cloud.uipath.com/${ORG}/${TENANT}/orchestrator_/odata/Jobs/UiPath.Server.Configuration.OData.StartJobs`, { method: 'POST', headers: { 'Authorization': `Bearer ${TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startInfo: {
            ReleaseKey: RELEASE_KEY,
            Strategy: 'ModernJobsCount',
            JobsCount: 1,
            InputArguments: JSON.stringify(payload),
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