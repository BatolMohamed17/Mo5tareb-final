import { config } from "./config.js";
import { openDb } from "./db/index.js";
import { createApp } from "./app.js";
import { expireListings } from "./services/listings.js";
import { aiStatus } from "./services/aiPrecheck.js";
import { prepareDemo } from "./db/prepare-demo.js";

const db = openDb();
if (process.env.DEMO_MODE === "yes") await prepareDemo(db);
const app = createApp(db);

// Listings older than 2 months (60 days) go offline. Checked now and every hour.
const sweep = () => { const n = expireListings(db); if (n) console.log(`Expired ${n} listing(s).`); };
sweep();
const timer = setInterval(sweep, 3600_000);
timer.unref();

const server = app.listen(config.port, () => {
  console.log(`Mo5tareb API listening on ${config.publicUrl}  (CORS: ${config.corsOrigins.join(", ")})`);
  console.log(`AI document pre-check: ${aiStatus()}`);
  if (!config.isProd) console.log("Development mode. Run `npm run seed` for sample data and `npm run create-admin` for an admin account.");
});

const stop = () => { clearInterval(timer); server.close(() => { db.close(); process.exit(0); }); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
