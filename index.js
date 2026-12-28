/**
 * Bechedaw API entry point — a normal, long-running Express server.
 *
 *   npm run dev    -> node index.js (NODE_ENV from backend/.env, usually development)
 *   npm start      -> node index.js (production on Render / VPS / any Node host)
 *
 * The server connects to the MongoDB database from MONGODB_URI in backend/.env.
 * There is no serverless / Vercel handler here.
 */
import { env, connectDatabase, disconnectDatabase } from "./api/src/config.js";
import { createApp } from "./api/src/app.js";

async function main() {
  if (!env.mongoUri) {
    throw new Error("MONGODB_URI is missing. Add it to backend/.env before starting the server.");
  }

  await connectDatabase();

  // On a fresh development database, add the demo accounts/listings automatically.
  // If the database already has data (like your Atlas cluster), this is a no-op.
  if (!env.isProd) {
    try {
      const { seedDatabase } = await import("./api/src/seed.js");
      const result = await seedDatabase({ onlyIfEmpty: true });
      if (result.seeded) console.log("[seed] Demo data added. Login: admin@bechedaw.com / Admin@12345");
    } catch (error) {
      console.warn("[seed] Skipped:", error.message);
    }
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[server] Bechedaw API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[server] ${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDatabase().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[server] Failed to start:", error.message);
  process.exit(1);
});
