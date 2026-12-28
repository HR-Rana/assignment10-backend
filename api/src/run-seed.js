/**
 * Standalone seed script for the MongoDB database in backend/.env.
 * Usage: npm run seed
 * Safe to re-run: existing demo data is kept and only missing pieces are added.
 */
import { env, connectDatabase, disconnectDatabase } from "./config.js";
import { seedDatabase } from "./seed.js";

async function main() {
  if (!env.mongoUri) {
    console.error("[seed] MONGODB_URI is not set. Add it to backend/.env before seeding.");
    process.exit(1);
  }
  await connectDatabase();
  const result = await seedDatabase();
  console.log(`[seed] Done (${env.nodeEnv}). Seeded listings: ${result.seeded}`);
  console.table(result.counts);
  console.log(`[seed] Admin login: ${env.seed.adminEmail} / ${env.seed.adminPassword}`);
  console.log(`[seed] Demo buyer:  buyer@bechedaw.com / ${env.seed.demoPassword}`);
  console.log(`[seed] Demo seller: seller@bechedaw.com / ${env.seed.demoPassword}`);
  await disconnectDatabase();
  process.exit(0);
}

main().catch(async (error) => {
  console.error("[seed] Failed:", error);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
