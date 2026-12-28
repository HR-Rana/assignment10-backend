import { createLocalJWKSet, jwtVerify } from "jose";
import { auth } from "../lib/auth.js";
import { env } from "../config/env.js";
import { ROLES, SELLER_STATUS } from "../config/constants.js";
import { User } from "../modules/users/user.model.js";
import { ApiError, forbidden, unauthorized } from "../lib/api-error.js";
import { asyncHandler } from "../lib/async-handler.js";

// BetterAuth's JWT plugin exposes the public JWKS through its API. Keeping a local
// JWK set avoids a network round-trip on every request while still verifying the
// EdDSA signature, issuer, audience and expiry cryptographically with jose.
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

async function verifyAccessToken(token) {
  const options = { issuer: env.betterAuthUrl, audience: env.betterAuthUrl };
  try {
    const { payload } = await jwtVerify(token, await getKeySet(), options);
    return payload;
  } catch (error) {
    // Key rotation: refetch once when the token's kid is unknown.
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

function mapJwtError(error) {
  if (error?.code === "ERR_JWT_EXPIRED") return unauthorized("Your session token has expired. Please sign in again.");
  if (error instanceof ApiError) return error;
  return unauthorized("Invalid authentication token.");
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

/**
 * Require a valid BetterAuth JWT and an active (non-banned) user.
 * Role/status are loaded fresh from MongoDB so changes take effect immediately.
 */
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
