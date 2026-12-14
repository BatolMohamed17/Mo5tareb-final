import { config } from "../config.js";
import { nowIso, tx } from "../db/index.js";
import { notify, notifyAdmins } from "./common.js";
import { REASON_CODES, aiEnabled, checkDocument } from "./aiPrecheck.js";

const KIND_LABEL = { id: "national", student: "student" }; // same names the admin queue and notifications use

// A short sentence for the user, in both languages (the dashboard prints the reason as it is).
function reasonText(codes) {
  const list = codes.length ? codes : ["unreadable"];
  const en = list.map((c) => REASON_CODES[c].en).join(", ");
  const ar = list.map((c) => REASON_CODES[c].ar).join("، ");
  return `Automatic check: ${en}. / فحص تلقائي: ${ar}.`;
}

// Runs the AI check for one saved document and applies the rules:
//   passed / uncertain / unchecked -> only the hint is saved, the document waits for the admin
//   needs_reupload, first 2 times   -> the document is rejected automatically and the user uploads again
//   needs_reupload, after that      -> it goes to the admin marked "suspicious"
// The AI never approves. `check` can be replaced in tests.
export async function precheckDocument(db, docId, check = checkDocument) {
  const doc = db.prepare("SELECT d.*, u.name FROM documents d JOIN users u ON u.id = d.user_id WHERE d.id = ?").get(docId);
  if (!doc || doc.status !== "pending") return null;
  const { state, reasons } = await check(doc);
  return tx(db, () => {
    const now = nowIso();
    const fresh = db.prepare("SELECT status FROM documents WHERE id = ?").get(docId);
    if (fresh.status !== "pending") return null; // an admin was faster than the AI: leave their decision alone
    if (state !== "needs_reupload") {
      db.prepare("UPDATE documents SET ai_state = ?, ai_reasons = ?, ai_checked_at = ? WHERE id = ?").run(state, JSON.stringify(reasons), now, docId);
      return state;
    }
    const before = db.prepare("SELECT COUNT(*) c FROM documents WHERE user_id = ? AND kind = ? AND ai_state = 'needs_reupload' AND id != ?").get(doc.user_id, doc.kind, docId).c;
    if (before >= config.ai.maxRejections) {
      db.prepare("UPDATE documents SET ai_state = 'suspicious', ai_reasons = ?, ai_checked_at = ? WHERE id = ?").run(JSON.stringify(reasons), now, docId);
      notifyAdmins(db, { key: "admin-suspicious-document", type: "alert", params: { name: doc.name }, target: { view: "admin", section: "queue" } });
      return "suspicious";
    }
    db.prepare("UPDATE documents SET status = 'rejected', reason = ?, ai_state = 'needs_reupload', ai_reasons = ?, ai_checked_at = ?, reviewed_at = ? WHERE id = ?")
      .run(reasonText(reasons), JSON.stringify(reasons), now, now, docId);
    notify(db, doc.user_id, { key: "docs-ai-reupload", type: "verify", params: { kind: KIND_LABEL[doc.kind], reason: reasonText(reasons), left: config.ai.maxRejections - before - 1 }, target: { view: "dashboard" } });
    return "needs_reupload";
  });
}

// Called right after an upload was saved. It runs in the background so the upload never waits for the AI.
export function startPrecheck(db, docIds) {
  if (!aiEnabled()) return;
  for (const id of docIds) precheckDocument(db, id).catch((e) => console.warn("AI pre-check failed:", e.message));
}
