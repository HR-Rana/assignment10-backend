import mongoose from "mongoose";
import { mongoClient } from "./mongo.js";

mongoose.set("strictQuery", true);

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  await mongoClient.connect();
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27099/bechedaw", {
    serverSelectionTimeoutMS: 15000,
    maxPoolSize: 15,
  });
  console.log(`[db] Connected to MongoDB database "${mongoose.connection.name}"`);
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
  await mongoClient.close().catch(() => {});
}
