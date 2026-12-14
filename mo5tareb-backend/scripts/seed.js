import { openDb } from "../src/db/index.js";
import { seedSample } from "../src/db/seed.js";
import { hashPassword } from "../src/utils/password.js";
import { config } from "../src/config.js";

if (config.isProd && process.env.ALLOW_SAMPLE_DATA !== "yes") {
  console.error("Refusing to load sample accounts in production. Set ALLOW_SAMPLE_DATA=yes if you really mean it.");
  process.exit(1);
}
const db = openDb();
const password = process.env.SAMPLE_PASSWORD || "Password123";
const counts = seedSample(db, await hashPassword(password));
console.log("Sample data loaded:", counts);
console.log(`Sample accounts (all use the password "${password}"):`);
console.log("  landowners: landlord.salma@example.test, landlord.mahmoud@example.test, landlord.dina@example.test, landlord.tarek@example.test");
console.log("              landlord.hany@ (Cairo), landlord.amira@ (Ain Shams), landlord.sherif@ (Alexandria), landlord.khaled@ (Al-Azhar), landlord.noha@example.test (Mansoura)");
console.log("  students:   student.mariam@example.test, student.nour@example.test, student.youssef@example.test ...");
