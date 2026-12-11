function showSection(id) {
  const join = id === "joinSection";
  el("joinSection").classList.toggle("hidden", !join);
  el("hostSection").classList.toggle("hidden", join);
  el(join ? "tabHost" : "tabJoin").removeAttribute("aria-current");
  el(join ? "tabJoin" : "tabHost").setAttribute("aria-current", "page");
}

function compressImageToDataUrl(file, maxWidth = 1000, quality = 0.8) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            const scale = Math.min(1, maxWidth / img.width);
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", quality));
          };
          img.onerror = reject;
          img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

const el = id => document.getElementById(id);
let eventCode = "";
let lookupVersion = 0;
let organizerCredential = "";

function message(id, value) {
  const target = el(id);
  target.textContent = value;
  target.classList.remove("hidden");
}

async function request(path, body) {
  const response = await fetch(path, body ? {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(body)
  } : {cache: "no-store"});
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error || "Request failed.");
  return data;
}

function resetEvent() {
  lookupVersion++;
  eventCode = "";
  el("regForm").inert = true;

  el("eventBanner").classList.add("hidden");
  el("joinStatus").textContent = "";
}

async function lookupJoinCode() {
  resetEvent();
  const version = lookupVersion;
  const code = el("joinCodeInput").value.trim();
  if (!/^\d{6}$/.test(code)) return message("joinStatus", "Enter a 6-digit event code.");
  message("joinStatus", "Finding event…");
  try {
    const data = await request("/api/event?code=" + code);
    if (version !== lookupVersion) return;
    if (!data.found) throw new Error("No event found for that code.");
    eventCode = code;
    el("bannerEventName").textContent = data.eventName;
    el("bannerFee").textContent = data.expectedFee;
    el("bannerUpi").textContent = data.expectedUpiId;
    el("eventBanner").classList.remove("hidden");
    el("regForm").inert = false;

    message("joinStatus", "Event found.");
  } catch (error) {
    if (version === lookupVersion) message("joinStatus", error.message);
  }
}

async function submitRegistration() {
  const btn = el("submitRegBtn");
  if (!eventCode || btn.disabled) return;
  const body = { eventCode };
  for (const field of ["participantName", "usn", "email", "teamMembers"]) {
    body[field] = el(field).value.trim();
    if (!body[field] || !el(field).reportValidity()) return message("regResult", "Check your registration details.");
  }
  const file = el("receiptFile").disabled ? null : el("receiptFile").files[0];
  body.receiptUrl = el("receiptUrl").disabled ? "" : el("receiptUrl").value.trim();
  if (Boolean(file) === Boolean(body.receiptUrl)) return message("regResult", "Choose one receipt: a Drive link or an image.");
  delete el("regResult").dataset.result;
  btn.disabled = true;
  try {
    message("regResult", "Saving your receipt…");
    if (file) body.base64Image = (await compressImageToDataUrl(file)).split(",")[1];
    const result = await request("/api/trigger", body);
    message("regResult", "Receipt submitted. Checking verification status…");
    for (let attempt = 0; attempt < 24; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      let outcome;
      try { outcome = await request("/api/status", {ticket: result.ticket}); }
      catch { continue; }
      if (["FAILED", "VERIFIED"].includes(outcome.status)) {
        el("regResult").dataset.result = outcome.status;
        const label = outcome.status === "VERIFIED" ? "Receipt verified" : "Receipt verification failed";
        message("regResult", label + ". " + (outcome.remarks || ""));
        return;
      }
    }
    message("regResult", "The final result is not available yet. Check your confirmation email.");
  } catch (error) {
    message("regResult", error.message || "Could not read the receipt image.");
  } finally {
    btn.disabled = false;
  }
}

async function createCampusEvent() {
  const btn = el("createEventBtn");
  if (btn.disabled) return;
  if (!organizerCredential) return message("hostStatus", "Sign in with Google first.");
  btn.disabled = true;
  try {
    message("hostStatus", "Creating event…");
    const result = await request("/api/event", {action: "createEvent",
      eventName: el("hostEventName").value.trim(), expectedFee: el("hostFee").value,
      expectedUpiId: el("hostUpiId").value.trim(), credential: organizerCredential});
    if (!/^\d{6}$/.test(result.eventCode)) throw new Error("Registry did not confirm a new event.");
    message("hostStatus", "Event code: " + result.eventCode + " · ");
    const link = document.createElement("a");
    link.href = "/?code=" + result.eventCode;
    link.textContent = "Registration link";
    link.className = "underline";
    el("hostStatus").append(link);
    if (/^[\w-]+$/.test(result.sheetId)) {
      const sheet = document.createElement("a");
      sheet.href = "https://docs.google.com/spreadsheets/d/" + result.sheetId + "/edit";
      sheet.textContent = "Open ledger";
      sheet.className = "underline";
      el("hostStatus").append(" · ", sheet);
    }
  } catch (error) { message("hostStatus", error.message); }
  finally { btn.disabled = false; }
}

el("joinCodeInput").addEventListener("input", resetEvent);
document.querySelectorAll('input[name="method"]').forEach(radio => {
  radio.addEventListener("change", () => {
    const useLink = radio.value === "link";
    el("linkFields").hidden = !useLink;
    el("fileFields").hidden = useLink;
    el("receiptUrl").disabled = !useLink;
    el("receiptUrl").required = useLink;
    el("receiptFile").disabled = useLink;
    el("receiptFile").required = !useLink;
  });
});
const initialCode = new URLSearchParams(location.search).get("code");
if (initialCode) {
  el("joinCodeInput").value = initialCode;
  lookupJoinCode();
}
window.addEventListener("load", () => {
  const identity = window.google?.accounts?.id;
  if (!identity) return message("hostStatus", "Google sign-in could not load. Refresh to try again.");
  identity.initialize({
    client_id: "97593968816-2di55vc32nk7d1n9gmhajlsjq7tg5uvt.apps.googleusercontent.com",
    callback: response => { organizerCredential = response.credential; message("hostStatus", "Signed in. You can now create an event."); }
  });
  identity.renderButton(el("hostSignIn"), {theme: "outline", size: "large"});
});
