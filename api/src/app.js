import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import { toNodeHandler } from "better-auth/node";
import { env } from "./config.js";
import { auth, AUTH_HANDLER_PATH } from "./auth.js";
import { ApiError } from "./utils.js";
import apiRoutes from "./routes/index.js";

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} was not found on this server.`,
  });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || "Something went wrong on the server.";
  let details = err.details;

  // Mongoose validation errors
  if (err.name === "ValidationError" && err.errors) {
    statusCode = 422;
    message = "Validation failed. Please check the highlighted fields.";
    details = Object.values(err.errors).map((item) => ({ field: item.path, message: item.message }));
  }

  // Mongoose invalid ObjectId
  if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid value for "${err.path}".`;
  }

  // Duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || "field";
    message = `A record with this ${field} already exists.`;
  }

  // Multer upload errors
  if (err.name === "MulterError") {
    statusCode = 400;
    message = err.code === "LIMIT_FILE_SIZE" ? "Uploaded file is too large." : `Upload error: ${err.message}`;
  }

  if (statusCode >= 500) console.error("[error]", err);
  if (res.headersSent) return next(err);

  const body = {
    success: false,
    message: statusCode >= 500 && !env.isProd ? message : statusCode >= 500 ? "Internal server error." : message,
  };
  if (details) body.errors = details;
  if (!env.isProd && statusCode >= 500 && err.stack) body.stack = err.stack;

  return res.status(statusCode).json(body);
}

/**
 * Build the Express app. Database connection is handled once in index.js
 * (plain long-running server) - there is no serverless handler here.
 */
export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(compression());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.trustedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      exposedHeaders: ["set-auth-jwt"],
    }),
  );

  if (!env.isProd) app.use(morgan("dev"));

  // BetterAuth must receive the raw request stream BEFORE express.json() parses it.
  app.all(AUTH_HANDLER_PATH, toNodeHandler(auth));

  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      service: "bechedaw-server",
      status: "ok",
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/", (_req, res) => {
    res.json({ name: "Bechedaw.com API", version: "1.0.0", health: "/api/health" });
  });

  app.use("/api", apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export { ApiError };
