const REGISTRATION_HEADERS = ["RegID","Timestamp","ParticipantName","USN","Email","TeamMembers","ScreenshotLink","UTR","AmountPaid","PaymentTime","Status","Remarks"];
const VERIFICATION_BOT_EMAIL = "chethangowda2430@gmail.com";
const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;

function authorizeServices() {
  const props = PropertiesService.getScriptProperties();
  const bound = SpreadsheetApp.getActiveSpreadsheet();
  if (!props.getProperty("EVENTS_SPREADSHEET_ID") && bound && bound.getSheetByName("Events")) {
    props.setProperty("EVENTS_SPREADSHEET_ID", bound.getId());
  }
  console.log("Drive: " + DriveApp.getRootFolder().getName());
  console.log("Registry: " + registrySheet_().getName());
  console.log("External request status: " + UrlFetchApp.fetch("https://www.google.com/robots.txt").getResponseCode());
}

function registrySheet_() {
  const id = PropertiesService.getScriptProperties().getProperty("EVENTS_SPREADSHEET_ID");
  if (!id) throw new Error("Set EVENTS_SPREADSHEET_ID in Script Properties to the Events registry ID.");
  const sheet = SpreadsheetApp.openById(id).getSheetByName("Events");
  if (!sheet) throw new Error("Events registry tab is missing.");
  return sheet;
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function findEvent_(code) {
  if (!/^\d{6}$/.test(code)) throw new Error("Invalid event code.");
  const rows = registrySheet_().getDataRange().getDisplayValues();
  const row = rows.slice(1).find(r => r[0].replace(/^'/,"").trim() === code);
  if (!row) return null;
  return {eventCode:code, eventName:row[1], sheetId:row[2], folderId:row[3], expectedUpiId:row[4],
    expectedFee:String(registrySheet_().getRange(rows.indexOf(row)+1,6).getValue())};
}

function doPost(e) {
  try {
    const input = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty("CAMPUS_REGISTRY_SECRET");
    if (!key || input.serverKey !== key) throw new Error("Registry authentication failed.");
    if (input.action === "createEvent") return json_(createEvent_(input));
    const event = findEvent_(String(input.eventCode || ""));
    if (input.action === "lookup") {
      return json_(event ? {found:true,eventName:event.eventName,expectedFee:event.expectedFee,expectedUpiId:event.expectedUpiId} : {found:false});
    }
    if (!event) throw new Error("Event not found.");
    if (input.action === "receiptStatus") return json_(status_(event, input.fileId));
    if (!["importReceipt", "uploadReceipt"].includes(input.action)) throw new Error("Unknown registry request.");
    const bytes = input.action === "importReceipt" ? importImage_(input.receiptUrl) : decodeImage_(input.base64Image);
    const file = saveImage_(event, bytes, input.usn);
    return json_(Object.assign({success:true,fileId:file.getId(),screenshotLink:file.getUrl()}, event));
  } catch (error) { return json_({success:false,error:error.message}); }
}

function createEvent_(data) {
  const name = String(data.eventName || "").trim();
  const upi = String(data.expectedUpiId || "").trim();
  const email = String(data.organizerEmail || "").trim();
  const fee = String(data.expectedFee == null ? "" : data.expectedFee).trim();
  if (!name || name.length > 150 || !/^[\w.+-]+@[\w.-]+$/.test(upi) ||
      !/^\d{1,9}(\.\d{1,2})?$/.test(fee) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Check the event name, organizer email, receiver UPI ID and fee.");
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let folder, ledger, registered = false;
  try {
    const registry = registrySheet_();
    const used = new Set(registry.getDataRange().getDisplayValues().slice(1).map(r => r[0].replace(/^'/,"")));
    let code;
    for (let i = 0; i < 100; i++) {
      const candidate = String(Math.floor(100000 + Math.random()*900000));
      if (!used.has(candidate)) { code = candidate; break; }
    }
    if (!code) throw new Error("Try creating the event again.");
    folder = DriveApp.createFolder(name + " - Payment Receipts - " + code);
    ledger = SpreadsheetApp.create(name + " - Registrations - " + code);
    const tab = ledger.getSheets()[0];
    tab.setName("Registrations");
    tab.getRange(1,1,1,REGISTRATION_HEADERS.length).setValues([REGISTRATION_HEADERS]);
    tab.setFrozenRows(1);
    const ledgerFile = DriveApp.getFileById(ledger.getId());
    const owner = ledgerFile.getOwner().getEmail().toLowerCase();
    if (VERIFICATION_BOT_EMAIL.toLowerCase() !== owner) {
      folder.addViewer(VERIFICATION_BOT_EMAIL);
      ledgerFile.addEditor(VERIFICATION_BOT_EMAIL);
    }
    if (email.toLowerCase() !== owner && email.toLowerCase() !== VERIFICATION_BOT_EMAIL.toLowerCase()) {
      ledgerFile.addViewer(email);
      folder.addViewer(email);
    }
    const safeText = value => /^[=+\-@]/.test(value) ? "'" + value : value;
    registry.appendRow(["'" + code, safeText(name), ledger.getId(), folder.getId(), safeText(upi),
      Number(fee), safeText(email), new Date().toISOString()]);
    registered = true;
    SpreadsheetApp.flush();
    return {success:true,eventCode:code,sheetId:ledger.getId()};
  } catch (err) {
    if (!registered) {
      if (ledger) { try { DriveApp.getFileById(ledger.getId()).setTrashed(true); } catch (_) {} }
      if (folder) { try { folder.setTrashed(true); } catch (_) {} }
    }
    throw err;
  } finally { lock.releaseLock(); }
}

function importImage_(url) {
  const link = String(url || "").trim();
  if (!/^https:\/\/drive\.google\.com\//i.test(link)) throw new Error("Paste a Google Drive file link.");
  const match = link.match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]{10,})(?:[/?#]|$)/i)
    || link.match(/^https:\/\/drive\.google\.com\/(?:open|uc)\?[^#]*?\bid=([\w-]{10,})(?:[&#]|$)/i);
  if (!match) throw new Error("Choose the receipt image's sharing link.");
  const resourceKey = link.match(/[?&]resourcekey=([\w-]+)(?:[&#]|$)/i);
  let target = "https://drive.google.com/uc?export=download&id=" + match[1];
  if (resourceKey) target += "&resourcekey=" + resourceKey[1];
  const response = UrlFetchApp.fetch(target, {muteHttpExceptions:true});
  if (response.getResponseCode() !== 200) throw new Error("Drive could not supply the receipt. Upload the image instead.");
  return response.getContent();
}

function decodeImage_(base64) {
  if (typeof base64 !== "string" || base64.length > 4*Math.ceil(MAX_RECEIPT_BYTES/3)) throw new Error("Maximum image size is 3 MB.");
  return Utilities.base64Decode(base64);
}

function saveImage_(event, bytes, usn) {
  if (!bytes.length || bytes.length > MAX_RECEIPT_BYTES) throw new Error("Image must be at most 3 MB.");
  const starts = signature => signature.every((value,index) => index < bytes.length && (bytes[index] & 255) === value);
  const png = starts([137,80,78,71,13,10,26,10]);
  if (!png && !starts([255,216,255])) throw new Error("Could not read a JPG or PNG. Use a publicly accessible file link or upload the image.");
  const filename = String(usn || "receipt").replace(/[^\w-]/g,"").slice(0,60) + "_" + Utilities.getUuid() + (png ? ".png" : ".jpg");
  const file = DriveApp.getFolderById(event.folderId).createFile(Utilities.newBlob(bytes,png ? "image/png" : "image/jpeg",filename));
  try {
    // Existing registry folders may predate folder-level robot sharing.
    if (file.getOwner().getEmail().toLowerCase() !== VERIFICATION_BOT_EMAIL.toLowerCase()) file.addViewer(VERIFICATION_BOT_EMAIL);
  } catch (err) { file.setTrashed(true); throw err; }
  return file;
}

function status_(event, fileId) {
  if (!/^[\w-]{10,}$/.test(fileId)) throw new Error("Invalid receipt reference.");
  const tab = SpreadsheetApp.openById(event.sheetId).getSheetByName("Registrations");
  if (!tab) throw new Error("Registrations tab is missing.");
  const last = tab.getLastRow();
  if (last > 1) {
    const rows = tab.getRange(2,7,last-1,6).getDisplayValues();
    for (let i=rows.length-1; i>=0; i--) {
      const id = rows[i][0].match(/\/file\/d\/([\w-]+)(?:[/?#]|$)/);
      if (id && id[1] === fileId && ["VERIFIED","FAILED"].includes(rows[i][4])) {
        return {status:rows[i][4],remarks:rows[i][5]};
      }
    }
  }
  return {status:"PENDING"};
}
