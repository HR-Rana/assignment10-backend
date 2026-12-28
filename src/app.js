import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import { toNodeHandler } from "better-auth/node";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";
import { auth, AUTH_HANDLER_PATH } from "./lib/auth.js";
import { errorHandler, notFoundHandler } from "./middlewares/error.js";
import apiRoutes from "./routes/index.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // On serverless hosts (Vercel) the process can cold-start per request, so make
  // sure MongoDB is connected before BetterAuth or any route touches the database.
  // Once connected this is an immediate no-op; Render/local connect at startup too.
  app.use(async (req, _res, next) => {
    try {
      await connectDatabase();
      next();
    } catch (error) {
      next(error);
    }
  });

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

  app.get("/api/health", (req, res) => {
    res.json({
      success: true,
      service: "bechedaw-server",
      status: "ok",
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/", (req, res) => {
    res.json({
      name: "Bechedaw.com API",
      version: "1.0.0",
      health: "/api/health",
    });
  });

  // Every domain module exposes its own router, wired together in routes/index.js.
  app.use("/api", apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
