import { z } from "zod";
import { ORDER_STATUS, PAYMENT_STATUS } from "../../config/constants.js";
import { emptyToUndefined, objectIdSchema, paginationQuery, phoneRegex } from "../../validators/common.schema.js";

export const shippingAddressSchema = z
  .object({
    fullName: z.string({ error: "Full name is required" }).trim().min(2, "Full name must be at least 2 characters").max(100),
    phone: z
      .string({ error: "Phone number is required" })
      .trim()
      .regex(phoneRegex, "Enter a valid phone number (6-20 digits)"),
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
  status: z.preprocess(emptyToUndefined, z.enum(Object.values(ORDER_STATUS)).optional()),
  paymentStatus: z.preprocess(emptyToUndefined, z.enum(Object.values(PAYMENT_STATUS)).optional()),
  ...paginationQuery,
});

export const sellerOrderStatusSchema = z
  .object({
    status: z.enum(["shipped", "delivered"], { error: "Status must be shipped or delivered" }),
    note: z.string().trim().max(300).optional().default(""),
  })
  .strict();
