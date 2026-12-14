// Runs the AI pre-check now for documents that are still waiting and have no AI opinion yet
// (for example documents uploaded before the AI was switched on).  Run:  npm run ai-check
// It follows the same rules as an upload: the AI never approves, and it can reject at most 2 times.
import { openDb } from "../src/db/index.js";
import { aiStatus } from "../src/services/aiPrecheck.js";
import { precheckDocument } from "../src/services/documents.js";

console.log(`AI document pre-check: ${aiStatus()}`);
if (!aiStatus().startsWith("ON")) process.exit(1);

const db = openDb();
const rows = db.prepare("SELECT d.id, d.kind, u.name FROM documents d JOIN users u ON u.id = d.user_id WHERE d.status = 'pending' AND (d.ai_state IS NULL OR d.ai_state = 'unchecked') ORDER BY d.id").all();
if (!rows.length) console.log("No waiting documents need a check.");
for (const d of rows) {
  const result = await precheckDocument(db, d.id);
  const saved = db.prepare("SELECT ai_state, ai_reasons FROM documents WHERE id = ?").get(d.id);
  console.log(`Document ${d.id} (${d.name}, ${d.kind}): ${saved.ai_state ?? result} ${saved.ai_reasons ?? ""}`);
}
db.close();
