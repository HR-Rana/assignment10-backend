// Express entry point.
// - Vercel detects Express from this file (it imports `express`) and deploys the
//   whole API as ONE Vercel Function using the default export below.
// - Locally and on Render (`npm start`) it connects to MongoDB and starts the
//   HTTP listener on PORT.
import express from "express";
import { env } from "./src/config/env.js";
import { connectDatabase, disconnectDatabase } from "./src/config/db.js";
import { createApp } from "./src/app.js";

const app = createApp();

// Used by Vercel's Express runtime (single serverless function).
export default app;

// Vercel sets VERCEL=1 automatically; it invokes the exported app itself.
if (!process.env.VERCEL) {
  async function main() {
    await connectDatabase();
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
}
