import { z } from "zod";
import { CONDITIONS } from "../../config/constants.js";
import {
  booleanQuery,
  emptyToUndefined,
  objectIdSchema,
  optionalNumber,
  optionalTrimmedString,
  paginationQuery,
} from "../../validators/common.schema.js";

const conditionQuery = z.preprocess(emptyToUndefined, z.enum(CONDITIONS).optional());
const sortQuery = z.preprocess(emptyToUndefined, z.enum(["newest", "price_asc", "price_desc", "popular"]).default("newest"));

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
  title: z
    .string({ error: "Title is required" })
    .trim()
    .min(5, "Title must be at least 5 characters")
    .max(120, "Title must be at most 120 characters"),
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
  location: z
    .string({ error: "Location is required" })
    .trim()
    .min(2, "Location must be at least 2 characters")
    .max(80, "Location must be at most 80 characters"),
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
