import { z } from "zod";
import { CONDITIONS, ORDER_STATUS, PAYMENT_RECORD_STATUS, PAYMENT_STATUS, ROLES } from "../../config/constants.js";
import {
  booleanQuery,
  emptyToUndefined,
  objectIdSchema,
  optionalNumber,
  optionalTrimmedString,
  paginationQuery,
} from "../../validators/common.schema.js";

const optionalDate = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date value")
    .optional(),
);

export const adminUsersQuerySchema = z.object({
  search: optionalTrimmedString(100),
  role: z.preprocess(emptyToUndefined, z.enum(Object.values(ROLES)).optional()),
  sellerStatus: z.preprocess(emptyToUndefined, z.enum(["pending", "approved", "rejected"]).optional()),
  banned: booleanQuery,
  ...paginationQuery,
});

export const setBanSchema = z.object({ isBanned: z.boolean({ error: "isBanned must be true or false" }) }).strict();

export const adminSellersQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: z.preprocess(emptyToUndefined, z.enum(["pending", "approved", "rejected"]).optional()),
  ...paginationQuery,
});

export const reviewApplicationSchema = z
  .object({
    status: z.enum(["approved", "rejected"], { error: "Decision must be approved or rejected" }),
    rejectionReason: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const adminListingsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  category: optionalTrimmedString(80),
  minPrice: optionalNumber(0, 100000000),
  maxPrice: optionalNumber(0, 100000000),
  condition: z.preprocess(emptyToUndefined, z.enum(CONDITIONS).optional()),
  location: optionalTrimmedString(80),
  featured: booleanQuery,
  includeDeleted: booleanQuery,
  status: z.preprocess(emptyToUndefined, z.enum(["pending", "approved", "rejected", "sold"]).optional()),
  sellerId: z.preprocess(emptyToUndefined, objectIdSchema.optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(["newest", "price_asc", "price_desc", "popular"]).default("newest")),
  ...paginationQuery,
});

export const rejectListingSchema = z
  .object({
    reason: z
      .string({ error: "A rejection reason is required" })
      .trim()
      .min(3, "Please provide at least 3 characters")
      .max(500, "Reason is too long"),
  })
  .strict();

export const featureListingSchema = z.object({ isFeatured: z.boolean() }).strict();

export const adminOrdersQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: z.preprocess(emptyToUndefined, z.enum(Object.values(ORDER_STATUS)).optional()),
  paymentStatus: z.preprocess(emptyToUndefined, z.enum(Object.values(PAYMENT_STATUS)).optional()),
  dateFrom: optionalDate,
  dateTo: optionalDate,
  ...paginationQuery,
});

export const refundOrderSchema = z
  .object({
    reason: z.string().trim().max(500, "Reason is too long").optional().default("Refund processed by admin"),
  })
  .strict();

export const adminTransactionsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: z.preprocess(emptyToUndefined, z.enum(Object.values(PAYMENT_RECORD_STATUS)).optional()),
  method: optionalTrimmedString(40),
  ...paginationQuery,
});

export const adminReviewsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  rating: z.preprocess((value) => {
    if (value === "" || value === null || value === undefined) return undefined;
    return Number(value);
  }, z.number().int().min(1).max(5).optional()),
  ...paginationQuery,
});
