import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// api/src/config -> server root (where package.json and .env live)
const serverRoot = path.resolve(__dirname, "../../..");

// Load backend/.env regardless of the directory the process was started from.
dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true });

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

const requiredInProd = (key) => {
  if (isProd && !process.env[key]) {
    throw new Error(`[env] Missing required production environment variable: ${key}`);
  }
};

requiredInProd("MONGODB_URI");
requiredInProd("BETTER_AUTH_SECRET");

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
  jwksUrl: process.env.JWKS_URL || "",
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
  memoryDbPort: Number(process.env.MEMORY_DB_PORT || 27099),
};

export const serverRootDir = serverRoot;
