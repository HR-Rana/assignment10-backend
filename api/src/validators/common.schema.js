import { z } from "zod";

export const objectIdSchema = z
  .string({ error: "A valid id is required" })
  .regex(/^[a-f\d]{24}$/i, "Invalid id format");

export const idParamSchema = z.object({ id: objectIdSchema });

export const emptyToUndefined = (value) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const optionalTrimmedString = (max = 200) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max).optional());

export const optionalNumber = (min = 0, max = Number.MAX_SAFE_INTEGER) =>
  z.preprocess((value) => {
    if (value === "" || value === null || value === undefined) return undefined;
    return Number(value);
  }, z.number().finite().min(min).max(max).optional());

export const booleanQuery = z.preprocess((value) => {
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return undefined;
}, z.boolean().optional());

export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
};

export const phoneRegex = /^[+()\-\s\d]{6,20}$/;
