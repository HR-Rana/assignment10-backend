import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoClient } from "mongodb";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// api/src -> api root (the Node project root, where package.json and .env live)
export const projectRoot = path.resolve(__dirname, "..");

// Load api/.env no matter which folder the process was started from.
dotenv.config({ path: path.join(projectRoot, ".env"), quiet: true });

const toList = (value, fallback = []) =>
  (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .concat(fallback)
    .filter((item, index, arr) => arr.indexOf(item) === index);

const nodeEnv = process.env.NODE_ENV || "development";
const isProd = nodeEnv === "production";
const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

export const env = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || "",
  clientUrl,
  serverUrl: (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, ""),
  betterAuthUrl: (process.env.BETTER_AUTH_URL || clientUrl).replace(/\/$/, ""),
  betterAuthSecret:
    process.env.BETTER_AUTH_SECRET || "bechedaw-development-secret-change-me-please-1234567890",
  trustedOrigins: toList(process.env.BETTER_AUTH_TRUSTED_ORIGINS, [clientUrl]),
  paymentMode: (process.env.PAYMENT_MODE || (process.env.SSLCOMMERZ_STORE_ID ? "sslcommerz" : "mock")).toLowerCase(),
  sslcommerz: {
    storeId: process.env.SSLCOMMERZ_STORE_ID || "",
    storePassword: process.env.SSLCOMMERZ_STORE_PASSWORD || "",
    isLive: String(process.env.SSLCOMMERZ_IS_LIVE || "false") === "true",
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || "",
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  },
  seed: {
    adminEmail: process.env.ADMIN_EMAIL || "admin@bechedaw.com",
    adminPassword: process.env.ADMIN_PASSWORD || "Admin@12345",
    demoPassword: process.env.SEED_DEMO_PASSWORD || "Demo@12345",
  },
};

if (isProd) {
  if (!process.env.MONGODB_URI) throw new Error("[env] Missing required production variable: MONGODB_URI");
  if (!process.env.BETTER_AUTH_SECRET) throw new Error("[env] Missing required production variable: BETTER_AUTH_SECRET");
}

// BetterAuth's MongoDB adapter needs a MongoClient + Db handle at module load.
const uri = env.mongoUri || "mongodb://127.0.0.1:27099/bechedaw";
export const mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
export const mongoDb = mongoClient.db();

mongoose.set("strictQuery", true);

let connecting = null;

/** Connect Mongoose + the shared MongoClient once and reuse the same promise for concurrent calls. */
export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (connecting) return connecting;

  connecting = (async () => {
    await mongoClient.connect();
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, maxPoolSize: 15 });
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
