# CampusEvents

CampusEvents is a campus event registration portal with automated **UPI receipt screening**. An organizer creates an event and shares a six-digit code. Participants register with that code and submit a payment receipt. The organizer gets a registration ledger for that event.

[Open the web portal](https://campusevents-seven.vercel.app/)

## Why I built it

For a college hackathon, payments and registration often get tracked in separate places. Participants fill in a form, then send payment screenshots in a chat. Organizers have to work out which screenshot belongs to which person and check each amount and receiver by hand.

CampusEvents puts the event details, receipt submission, and screening status in one flow. Each event gets its own Google Sheet for registrations and Drive folder for receipts, so records from different events do not get mixed together.

## How it works

**Example:** An organizer creates a hackathon with a ₹100 registration fee and enters the club’s UPI ID. The portal generates an event code. A participant enters that code, sees the correct fee and receiver, fills in their registration details, and submits a receipt after paying through their own UPI app.

1. **Create the event.** The organizer signs in with Google. The Vercel API checks the Google sign-in token and sends the event details to Google Apps Script. Apps Script creates a unique six-digit code, a registrations sheet, and a receipts folder.
2. **Submit the receipt.** The participant enters the event code and either uploads a receipt image or provides a readable Google Drive file link. Apps Script stores a copy of the image in that event’s folder. The registry validates image type and size (JPG or PNG, up to 3 MB).
3. **Screen it in UiPath.** The Vercel API starts a UiPath Orchestrator job with the stored receipt link, participant details, expected amount and receiver UPI ID. The workflow downloads the actual image, extracts the visible receipt details and compares them with the event’s settings. A browser link alone is not the image input the analyzer needs.
4. **Show the result.** UiPath records the outcome and remarks in the event’s Google Sheet. The browser checks a status endpoint using a signed, expiring ticket and displays the result when it is available: `VERIFIED` or `FAILED`. Until the workflow writes a result, it is `PENDING`.

```text
Organizer → Google sign-in → Vercel API → Apps Script → event code + Sheet + Drive folder

Participant → event code + receipt → Vercel API → Apps Script saves the image to Drive
                                         ↓
                            UiPath Orchestrator starts a job
                                         ↓
                            Download image → check receipt
                                         ↓
                                 Registration Sheet
                                         ↑
                              Browser polls status API
```

## Repository guide

| File | What it does |
| --- | --- |
| [`index.html`](index.html) | Organizer and participant screens. |
| [`portal.js`](portal.js) | Event lookup, form submission, receipt upload, Google sign-in, and status polling. |
| [`portal.css`](portal.css) and [`theme.js`](theme.js) | Styling and the light/dark toggle. |
| [`api/event.js`](api/event.js) | Looks up events and verifies the organizer’s Google identity before creating an event. |
| [`api/trigger.js`](api/trigger.js) | Validates the submission, asks Apps Script to store the receipt, and starts the UiPath job. |
| [`api/status.js`](api/status.js) | Checks the signed status ticket and reads the result from the event’s ledger. |
| [`lib/registry.js`](lib/registry.js) | Connects the Vercel functions to Apps Script and signs and verifies status tickets. |
| [`apps-script/Code.gs`](apps-script/Code.gs) | Manages the Events registry, creates Sheets and Drive folders, saves receipt images, and reads verification results. |
| [`apps-script/appsscript.json`](apps-script/appsscript.json) | Google Apps Script project settings. |
| [`package.json`](package.json) | Node.js module settings and the Google authentication dependency. |

## What you need to run the full workflow

Opening the HTML by itself will not run registration or receipt verification. The portal needs the Vercel API routes, a deployed Apps Script registry, and a configured UiPath process.

- **Google:** Create an `Events` registry tab, configure the Apps Script properties `EVENTS_SPREADSHEET_ID` and `CAMPUS_REGISTRY_SECRET`, and deploy the Apps Script web app. Configure the Google OAuth client for your deployment and set the verifier account for the Drive and Sheets permissions.
- **Vercel:** Set `EVENTS_REGISTRY_WEBHOOK` and the matching `CAMPUS_REGISTRY_SECRET`. Configure `UIPATH_ORG_NAME`, `UIPATH_TENANT_NAME`, `UIPATH_TOKEN`, `UIPATH_JOIN_PROCESS_KEY`, and `UIPATH_FOLDER_ID` in the server environment.
- **UiPath:** Publish the verification process in Orchestrator and give the verifier account access to read receipts and write results to the registration sheet. The UiPath process is configured separately from this web portal repository.

Use synthetic participant details and sample receipts for demos. Keep tokens, registry secrets, private Drive links, and real participant records out of Git.

## What “verified” means

CampusEvents screens the **receipt image** against the event settings. It does not collect payments, connect to a bank ledger, or confirm that money settled. Screenshots can be altered, so a `VERIFIED` result is not proof that the organizer received the payment. For real events, confirm exceptions and reconcile against the actual payment account.
