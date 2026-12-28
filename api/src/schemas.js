import { z } from "zod";
import { CONDITIONS, ORDER_STATUS, PAYMENT_RECORD_STATUS, PAYMENT_STATUS, ROLES } from "./constants.js";
import { isSupportedImageString } from "./utils.js";

/* ----------------------------- Common pieces ----------------------------- */
export const objectIdSchema = z.string({ error: "A valid id is required" }).regex(/^[a-f\d]{24}$/i, "Invalid id format");
export const idParamSchema = z.object({ id: objectIdSchema });

const emptyToUndefined = (value) => (typeof value === "string" && value.trim() === "" ? undefined : value);

const optionalTrimmedString = (max = 200) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max).optional());

const optionalNumber = (min = 0, max = Number.MAX_SAFE_INTEGER) =>
  z.preprocess((value) => {
    if (value === "" || value === null || value === undefined) return undefined;
    return Number(value);
  }, z.number().finite().min(min).max(max).optional());

const booleanQuery = z.preprocess((value) => {
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return undefined;
}, z.boolean().optional());

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
};

const phoneRegex = /^[+()\-\s\d]{6,20}$/;
const optionalDate = z.preprocess(
  emptyToUndefined,
  z.string().refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date value").optional(),
);
const enumQuery = (values) => z.preprocess(emptyToUndefined, z.enum(values).optional());
const conditionQuery = enumQuery(CONDITIONS);
const sortQuery = z.preprocess(emptyToUndefined, z.enum(["newest", "price_asc", "price_desc", "popular"]).default("newest"));

/* --------------------------------- Users --------------------------------- */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
    profileImage: z
      .string()
      .trim()
      .max(4_000_000, "Profile image is too large")
      .refine((value) => value === "" || isSupportedImageString(value), "Profile image must be a valid image")
      .optional(),
    phone: z
      .string()
      .trim()
      .refine((value) => value === "" || phoneRegex.test(value), "Enter a valid phone number")
      .optional(),
    address: z.string().trim().max(300, "Address is too long").optional(),
    businessName: z.string().trim().max(100).optional(),
    businessDescription: z.string().trim().max(1000).optional(),
  })
  .strict();

/* ---------------------------- Seller application --------------------------- */
export const sellerApplicationSchema = z.object({
  businessName: z.string({ error: "Business name is required" }).trim().min(2, "Business name must be at least 2 characters").max(100, "Business name is too long"),
  businessDescription: z
    .string({ error: "Business description is required" })
    .trim()
    .min(20, "Please describe your business in at least 20 characters")
    .max(1000, "Business description is too long"),
  nidOrDocument: z.string().trim().optional(),
});

/* ------------------------------- Categories ------------------------------ */
const categoryImage = z
  .string()
  .trim()
  .refine((value) => value === "" || isSupportedImageString(value), "Category image must be a valid image URL or upload")
  .optional();

export const createCategorySchema = z
  .object({
    name: z.string({ error: "Category name is required" }).trim().min(2, "Name must be at least 2 characters").max(60),
    description: z.string().trim().max(500, "Description is too long").optional().default(""),
    image: categoryImage,
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(60).optional(),
    description: z.string().trim().max(500, "Description is too long").optional(),
    image: categoryImage,
    isActive: z.boolean().optional(),
  })
  .strict();

/* -------------------------------- Listings ------------------------------- */
const parseImagesInput = (value) => {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [value];
    } catch {
      return [value];
    }
  }
  return value;
};

const imagesField = z.preprocess(
  parseImagesInput,
  z.array(z.string().trim().min(1, "Image cannot be empty")).max(5, "A listing can have at most 5 images").optional(),
);

const baseListingFields = {
  title: z.string({ error: "Title is required" }).trim().min(5, "Title must be at least 5 characters").max(120, "Title must be at most 120 characters"),
  description: z
    .string({ error: "Description is required" })
    .trim()
    .min(20, "Description must be at least 20 characters")
    .max(3000, "Description must be at most 3000 characters"),
  price: z.coerce
    .number({ error: "Price must be a number" })
    .finite("Price must be a valid number")
    .min(1, "Price must be at least 1 BDT")
    .max(100000000, "Price cannot exceed 10 crore BDT"),
  categoryId: objectIdSchema,
  condition: z.enum(CONDITIONS, { error: "Choose a valid condition" }),
  location: z.string({ error: "Location is required" }).trim().min(2, "Location must be at least 2 characters").max(80, "Location must be at most 80 characters"),
  images: imagesField,
};

export const createListingSchema = z.object(baseListingFields).strict();

export const updateListingSchema = z
  .object({
    title: baseListingFields.title.optional(),
    description: baseListingFields.description.optional(),
    price: baseListingFields.price.optional(),
    categoryId: baseListingFields.categoryId.optional(),
    condition: baseListingFields.condition.optional(),
    location: baseListingFields.location.optional(),
    images: imagesField,
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: "Provide at least one field to update." });

export const listingQuerySchema = z
  .object({
    search: optionalTrimmedString(100),
    category: optionalTrimmedString(80),
    minPrice: optionalNumber(0, 100000000),
    maxPrice: optionalNumber(0, 100000000),
    condition: conditionQuery,
    location: optionalTrimmedString(80),
    sort: sortQuery,
    featured: booleanQuery,
    ...paginationQuery,
  })
  .refine((data) => data.minPrice === undefined || data.maxPrice === undefined || data.minPrice <= data.maxPrice, {
    message: "Minimum price cannot be greater than maximum price.",
    path: ["minPrice"],
  });

export const myListingsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: enumQuery(["pending", "approved", "rejected", "sold"]),
  sort: sortQuery,
  ...paginationQuery,
});

/* --------------------------------- Orders -------------------------------- */
const shippingAddressSchema = z
  .object({
    fullName: z.string({ error: "Full name is required" }).trim().min(2, "Full name must be at least 2 characters").max(100),
    phone: z.string({ error: "Phone number is required" }).trim().regex(phoneRegex, "Enter a valid phone number (6-20 digits)"),
    address: z.string({ error: "Address is required" }).trim().min(5, "Address must be at least 5 characters").max(300),
    city: z.string({ error: "City is required" }).trim().min(2, "City must be at least 2 characters").max(80),
    postcode: z.string().trim().max(20, "Postcode is too long").optional().default(""),
  })
  .strict();

export const createOrderSchema = z
  .object({
    listingId: objectIdSchema,
    shippingAddress: shippingAddressSchema,
    notes: z.string().trim().max(500, "Notes are too long").optional().default(""),
  })
  .strict();

export const myOrdersQuerySchema = z.object({
  status: enumQuery(Object.values(ORDER_STATUS)),
  paymentStatus: enumQuery(Object.values(PAYMENT_STATUS)),
  ...paginationQuery,
});

export const sellerOrderStatusSchema = z
  .object({
    status: z.enum(["shipped", "delivered"], { error: "Status must be shipped or delivered" }),
    note: z.string().trim().max(300).optional().default(""),
  })
  .strict();

/* -------------------------------- Payments ------------------------------- */
export const checkoutSchema = z.object({ orderId: objectIdSchema }).strict();

/* --------------------------------- Reviews ------------------------------- */
export const createReviewSchema = z
  .object({
    orderId: objectIdSchema,
    rating: z.coerce.number({ error: "Rating is required" }).int("Rating must be a whole number").min(1, "Rating must be between 1 and 5").max(5, "Rating must be between 1 and 5"),
    comment: z.string({ error: "Review comment is required" }).trim().min(3, "Please write at least 3 characters").max(1000, "Review comment must be at most 1000 characters"),
  })
  .strict();

export const reviewListQuerySchema = z.object({ ...paginationQuery });
export const sellerIdParamSchema = z.object({ sellerId: objectIdSchema });

/* --------------------------------- Admin --------------------------------- */
const adminUsersQuerySchema = z.object({
  search: optionalTrimmedString(100),
  role: enumQuery(Object.values(ROLES)),
  sellerStatus: enumQuery(["pending", "approved", "rejected"]),
  banned: booleanQuery,
  ...paginationQuery,
});

export const setBanSchema = z.object({ isBanned: z.boolean({ error: "isBanned must be true or false" }) }).strict();

const adminSellersQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: enumQuery(["pending", "approved", "rejected"]),
  ...paginationQuery,
});

export const reviewApplicationSchema = z
  .object({
    status: z.enum(["approved", "rejected"], { error: "Decision must be approved or rejected" }),
    rejectionReason: z.string().trim().max(500).optional().default(""),
  })
  .strict();

const adminListingsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  category: optionalTrimmedString(80),
  minPrice: optionalNumber(0, 100000000),
  maxPrice: optionalNumber(0, 100000000),
  condition: conditionQuery,
  location: optionalTrimmedString(80),
  featured: booleanQuery,
  includeDeleted: booleanQuery,
  status: enumQuery(["pending", "approved", "rejected", "sold"]),
  sellerId: z.preprocess(emptyToUndefined, objectIdSchema.optional()),
  sort: sortQuery,
  ...paginationQuery,
});

export const rejectListingSchema = z
  .object({
    reason: z.string({ error: "A rejection reason is required" }).trim().min(3, "Please provide at least 3 characters").max(500, "Reason is too long"),
  })
  .strict();

export const featureListingSchema = z.object({ isFeatured: z.boolean() }).strict();

const adminOrdersQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: enumQuery(Object.values(ORDER_STATUS)),
  paymentStatus: enumQuery(Object.values(PAYMENT_STATUS)),
  dateFrom: optionalDate,
  dateTo: optionalDate,
  ...paginationQuery,
});

export const refundOrderSchema = z
  .object({ reason: z.string().trim().max(500, "Reason is too long").optional().default("Refund processed by admin") })
  .strict();

const adminTransactionsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: enumQuery(Object.values(PAYMENT_RECORD_STATUS)),
  method: optionalTrimmedString(40),
  ...paginationQuery,
});

const adminReviewsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  rating: z.preprocess((value) => {
    if (value === "" || value === null || value === undefined) return undefined;
    return Number(value);
  }, z.number().int().min(1).max(5).optional()),
  ...paginationQuery,
});

export {
  adminListingsQuerySchema,
  adminOrdersQuerySchema,
  adminReviewsQuerySchema,
  adminSellersQuerySchema,
  adminTransactionsQuerySchema,
  adminUsersQuerySchema,
};

/* -------------------------------- Assistant ------------------------------ */
export const assistantChatSchema = z
  .object({
    message: z.string({ error: "Message is required" }).trim().min(2, "Please write at least 2 characters").max(700, "Message must be at most 700 characters"),
    history: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }).strict())
      .max(12, "Conversation history is too long")
      .optional()
      .default([]),
  })
  .strict();
