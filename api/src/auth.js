import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";
import { createLocalJWKSet, jwtVerify } from "jose";
import { env, mongoClient, mongoDb } from "./config.js";
import { ROLES, SELLER_STATUS } from "./constants.js";
import { User } from "./models/index.js";
import { ApiError, asyncHandler, forbidden, unauthorized } from "./utils.js";

/**
 * BetterAuth is the single source of truth for identity.
 * - MongoDB adapter stores users/sessions/accounts in the same database as the marketplace.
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
    fields: { image: "profileImage" },
    additionalFields: {
      role: { type: "string", required: false, defaultValue: "user", input: false },
      sellerStatus: { type: "string", required: false, input: false },
      phone: { type: "string", required: false, input: true },
      address: { type: "string", required: false, input: true },
      businessName: { type: "string", required: false, input: false },
      businessDescription: { type: "string", required: false, input: false },
      isBanned: { type: "boolean", required: false, defaultValue: false, input: false },
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
  plugins: [
    jwt({
      jwt: {
        issuer: env.betterAuthUrl,
        audience: env.betterAuthUrl,
        expirationTime: "1h",
        definePayload: ({ user }) => ({ id: user.id, email: user.email, name: user.name, role: user.role }),
      },
    }),
  ],
  advanced: {
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/" },
  },
  rateLimit: { enabled: env.isProd, window: 60, max: 120 },
  telemetry: { enabled: false },
});

export const AUTH_HANDLER_PATH = "/api/auth/*splat";

/* --------------------------- JWT verification ---------------------------- */
// BetterAuth's JWT plugin exposes its public JWKS through its API. Cache a local
// copy to avoid a round-trip on every request while verifying signature + claims.
let localKeySet = null;
let keysFetchedAt = 0;
const KEY_CACHE_MS = 10 * 60 * 1000;

async function getKeySet(forceRefresh = false) {
  if (!localKeySet || forceRefresh || Date.now() - keysFetchedAt > KEY_CACHE_MS) {
    const jwks = await auth.api.getJwks();
    if (!jwks?.keys?.length) throw new ApiError(503, "Authentication keys are not ready yet. Please try again.");
    localKeySet = createLocalJWKSet({ keys: jwks.keys });
    keysFetchedAt = Date.now();
  }
  return localKeySet;
}

function mapJwtError(error) {
  if (error?.code === "ERR_JWT_EXPIRED") return unauthorized("Your session token has expired. Please sign in again.");
  if (error instanceof ApiError) return error;
  return unauthorized("Invalid authentication token.");
}

async function verifyAccessToken(token) {
  const options = { issuer: env.betterAuthUrl, audience: env.betterAuthUrl };
  try {
    const { payload } = await jwtVerify(token, await getKeySet(), options);
    return payload;
  } catch (error) {
    if (error?.code === "ERR_JWKS_NO_MATCHING_KEY") {
      try {
        const { payload } = await jwtVerify(token, await getKeySet(true), options);
        return payload;
      } catch (retryError) {
        throw mapJwtError(retryError);
      }
    }
    throw mapJwtError(error);
  }
}

async function resolveUserFromRequest(req, { optional }) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    if (optional) return null;
    throw unauthorized("Authentication required. Send a Bearer token with this request.");
  }

  const token = header.slice(7).trim();
  if (!token) {
    if (optional) return null;
    throw unauthorized("Authentication token is missing.");
  }

  let payload;
  try {
    payload = await verifyAccessToken(token);
  } catch (error) {
    if (optional) return null;
    throw error;
  }

  const userId = payload.sub || payload.id;
  if (!userId) {
    if (optional) return null;
    throw unauthorized("Invalid authentication token.");
  }

  const user = await User.findById(userId);
  if (!user) {
    if (optional) return null;
    throw unauthorized("The account linked to this token no longer exists.");
  }
  if (user.isBanned) {
    throw forbidden("Your account has been suspended. Please contact Bechedaw support.");
  }

  req.auth = payload;
  return user;
}

/** Require a valid BetterAuth JWT and an active (non-banned) user. */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  req.user = await resolveUserFromRequest(req, { optional: false });
  next();
});

/** Populate req.user when a valid token is present; never rejects anonymous visitors. */
export const optionalAuth = asyncHandler(async (req, _res, next) => {
  try {
    req.user = await resolveUserFromRequest(req, { optional: true });
  } catch {
    req.user = null;
  }
  next();
});

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden("You do not have permission to access this resource."));
    }
    next();
  };
}

export function ensureApprovedSeller(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== ROLES.SELLER) {
    return next(forbidden("Only seller accounts can perform this action."));
  }
  if (req.user.sellerStatus !== SELLER_STATUS.APPROVED) {
    return next(
      forbidden(
        req.user.sellerStatus === SELLER_STATUS.PENDING
          ? "Your seller application is still pending admin approval."
          : "Your seller account is not approved. Please submit a seller application.",
      ),
    );
  }
  next();
}

/** Approved sellers only: role === seller AND sellerStatus === approved. */
export const requireApprovedSeller = [requireAuth, requireRole(ROLES.SELLER), ensureApprovedSeller];

export const requireAdmin = [requireAuth, requireRole(ROLES.ADMIN)];
