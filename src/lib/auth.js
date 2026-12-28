import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";
import { env } from "../config/env.js";
import { mongoClient, mongoDb } from "../config/mongo.js";

/**
 * BetterAuth is the single source of truth for identity.
 * - MongoDB adapter persists users/sessions/accounts in the same database as the marketplace.
 * - JWT plugin issues short-lived, JWKS-verifiable tokens for the Express API.
 * - Privileged fields (role, sellerStatus, isBanned, business info) are `input: false`
 *   so clients can never set or escalate them through the signup payload.
 */
export const auth = betterAuth({
  appName: "Bechedaw.com",
  baseURL: env.betterAuthUrl,
  basePath: "/api/auth",
  secret: env.betterAuthSecret,
  trustedOrigins: env.trustedOrigins,
  database: mongodbAdapter(mongoDb, { client: mongoClient, transaction: false }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  user: {
    modelName: "users",
    fields: {
      image: "profileImage",
    },
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
      sellerStatus: {
        type: "string",
        required: false,
        input: false,
      },
      phone: {
        type: "string",
        required: false,
        input: true,
      },
      address: {
        type: "string",
        required: false,
        input: true,
      },
      businessName: {
        type: "string",
        required: false,
        input: false,
      },
      businessDescription: {
        type: "string",
        required: false,
        input: false,
      },
      isBanned: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  plugins: [
    jwt({
      jwt: {
        issuer: env.betterAuthUrl,
        audience: env.betterAuthUrl,
        expirationTime: "1h",
        definePayload: ({ user }) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        }),
      },
    }),
  ],
  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProd,
      path: "/",
    },
  },
  rateLimit: {
    enabled: env.isProd,
    window: 60,
    max: 120,
  },
  telemetry: { enabled: false },
});

export const AUTH_HANDLER_PATH = "/api/auth/*splat";
