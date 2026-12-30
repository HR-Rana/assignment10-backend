export const ROLES = Object.freeze({ ADMIN: "admin", USER: "user", SELLER: "seller" });

export const SELLER_STATUS = Object.freeze({ PENDING: "pending", APPROVED: "approved", REJECTED: "rejected" });

export const LISTING_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  SOLD: "sold",
});

export const CONDITIONS = Object.freeze(["new", "like-new", "used", "refurbished"]);

export const CONDITION_LABELS = Object.freeze({
  new: "Brand New",
  "like-new": "Like New",
  used: "Used",
  refurbished: "Refurbished",
});

export const ORDER_STATUS = Object.freeze({
  PENDING: "pending",
  CONFIRMED: "confirmed",
  SHIPPED: "shipped",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
});

export const PAYMENT_STATUS = Object.freeze({
  UNPAID: "unpaid",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
});

export const PAYMENT_RECORD_STATUS = Object.freeze({
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
});

export const APPLICATION_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
});

export const NOTIFICATION_TYPES = Object.freeze({
  SELLER_APPLICATION: "seller_application",
  LISTING: "listing",
  ORDER: "order",
  PAYMENT: "payment",
  ORDER_STATUS: "order_status",
  REVIEW: "review",
  SYSTEM: "system",
});

export function slugify(value = "") {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
