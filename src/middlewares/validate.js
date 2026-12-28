import { ApiError } from "../lib/api-error.js";

function formatIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    message: issue.message,
  }));
}

/**
 * Validate request input with a Zod schema.
 * - body/params: parsed data replaces the original value.
 * - query: parsed data is stored on `req.validatedQuery` (req.query is read-only in Express 5).
 */
export function validate(schema, source = "body") {
  return (req, _res, next) => {
    const input = source === "query" ? req.query : req[source];
    const result = schema.safeParse(input ?? {});
    if (!result.success) {
      return next(new ApiError(422, "Please fix the validation errors and try again.", formatIssues(result.error)));
    }
    if (source === "query") req.validatedQuery = result.data;
    else req[source] = result.data;
    next();
  };
}

export const getQuery = (req) => req.validatedQuery ?? req.query ?? {};
