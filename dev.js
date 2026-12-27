/**
 * Zero-config local server:
 *  - starts a local MongoDB on MEMORY_DB_PORT (default 27099) backed by
 *    `server/.mongo-memory/mongodb` so data persists across restarts
 *  - seeds demo data when the database is empty
 *  - boots the Express app with the same code path as production
 *
 * Use `npm run dev:memory` from server/ (or `npm run dev` from the repo root).
 */
import fs from "node:fs";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import { env } from "./api/src/config/env.js";

const localDbPath = path.resolve(import.meta.dirname, ".mongo-memory", "mongodb");
fs.mkdirSync(localDbPath, { recursive: true });

const mongod = await MongoMemoryServer.create({
  instance: { port: env.memoryDbPort, dbName: "bechedaw", dbPath: localDbPath, storageEngine: "wiredTiger" },
});
process.env.MONGODB_URI = mongod.getUri("bechedaw");
process.env.USE_MEMORY_DB = "true";

const { connectDatabase, disconnectDatabase } = await import("./api/src/config/db.js");
await connectDatabase();

let seeded = false;
try {
  const { seedDatabase } = await import("./api/src/seed/seed.js");
  const result = await seedDatabase({ onlyIfEmpty: true });
  seeded = Boolean(result?.seeded);
} catch (error) {
  console.warn("[dev] Seed skipped:", error.message);
}

const { createApp } = await import("./api/src/app.js");
const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`[server] Local MongoDB ready at ${process.env.MONGODB_URI} (data: ${localDbPath})`);
  console.log(`[server] Bechedaw API listening on http://localhost:${env.port}`);
  if (seeded) console.log("[server] Demo data seeded. Login with admin@bechedaw.com / Admin@12345");
});

let shuttingDown = false;
const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal} received, stopping...`);
  server.close(async () => {
    await disconnectDatabase();
    await mongod.stop();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 8000).unref();
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
