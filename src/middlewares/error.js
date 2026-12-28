import { ApiError } from "../lib/api-error.js";
import { env } from "../config/env.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} was not found on this server.`,
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || "Something went wrong on the server.";
  let details = err.details;

  // Mongoose validation errors
  if (err.name === "ValidationError" && err.errors) {
    statusCode = 422;
    message = "Validation failed. Please check the highlighted fields.";
    details = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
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

  if (statusCode >= 500) {
    console.error("[error]", err);
  }

  if (res.headersSent) {
    return next(err);
  }

  const body = {
    success: false,
    message: statusCode >= 500 && !env.isProd ? message : statusCode >= 500 ? "Internal server error." : message,
  };
  if (details) body.errors = details;
  if (!env.isProd && statusCode >= 500 && err.stack) body.stack = err.stack;

  return res.status(statusCode).json(body);
}

export { ApiError };
