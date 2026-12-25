import { env } from "./api/src/config/env.js";
import { connectDatabase, disconnectDatabase } from "./api/src/config/db.js";

async function main() {
  await connectDatabase();
  const { createApp } = await import("./api/src/app.js");
  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(`[server] Bechedaw API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`\n[server] ${signal} received, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[server] Failed to start:", error);
  process.exit(1);
});
