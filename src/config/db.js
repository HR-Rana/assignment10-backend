import mongoose from "mongoose";
import { mongoClient } from "./mongo.js";

mongoose.set("strictQuery", true);

let connecting = null;

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  // Reuse an in-flight connection attempt (Fluid compute can run concurrent
  // requests on the same instance, e.g. on a Vercel cold start).
  if (connecting) return connecting;

  connecting = (async () => {
    await mongoClient.connect();
    await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27099/bechedaw", {
      serverSelectionTimeoutMS: 15000,
      maxPoolSize: 15,
    });
    console.log(`[db] Connected to MongoDB database "${mongoose.connection.name}"`);
  })().finally(() => {
    connecting = null;
  });

  return connecting;
}

export async function disconnectDatabase() {
  connecting = null;
  await mongoose.disconnect();
  await mongoClient.close().catch(() => {});
}
