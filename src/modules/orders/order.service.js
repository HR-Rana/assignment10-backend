import { Order } from "./order.model.js";
import { Listing } from "../listings/listing.model.js";
import { Review } from "../reviews/review.model.js";
import { Payment } from "../payments/payment.model.js";
import { NOTIFICATION_TYPES, ROLES } from "../../config/constants.js";
import { conflict, forbidden, notFound } from "../../lib/api-error.js";
import { getPagination } from "../../lib/pagination.js";
import { notifyUser } from "../../lib/notify.js";
import { serializeOrder } from "../../utils/serializers.js";

const BUYER_POPULATE = { path: "buyerId", select: "name email profileImage phone address role" };
const SELLER_POPULATE = {
  path: "sellerId",
  select: "name email profileImage businessName sellerStatus ratingAverage ratingCount phone address",
};
const LISTING_POPULATE = { path: "listingId", select: "title images price condition location status isDeleted sellerId categoryId" };

export function timelineEntry(status, user, note = "") {
  return { status, at: new Date(), by: user?._id, note };
}

export function findOrderWithRelations(id) {
  return Order.findById(id)
    .populate(BUYER_POPULATE)
    .populate(SELLER_POPULATE)
    .populate(LISTING_POPULATE);
}

/**
 * POST /api/orders - start checkout for a listing.
 * The amount is ALWAYS taken from the listing in MongoDB, never from the request body.
 * Reuses an existing unpaid order for the same buyer+listing (idempotent checkout).
 */
export async function createOrderForBuyer(buyer, { listingId, shippingAddress, notes }) {
  const listing = await Listing.findOne({ _id: listingId, isDeleted: false });
  if (!listing || listing.status !== "approved") {
    throw notFound("This listing is not available for purchase.");
  }
  if (String(listing.sellerId) === String(buyer._id)) {
    throw conflict("You cannot buy your own listing.");
  }

  const snapshot = {
    title: listing.title,
    image: listing.images?.[0] || "",
    price: listing.price,
    condition: listing.condition,
    location: listing.location,
  };

  let order = await Order.findOne({
    buyerId: buyer._id,
    listingId: listing._id,
    status: "pending",
    paymentStatus: "unpaid",
  });

  let resumed = false;
  if (order) {
    order.shippingAddress = shippingAddress;
    order.notes = notes;
    order.amount = listing.price;
    order.listingSnapshot = snapshot;
    await order.save();
    resumed = true;
  } else {
    order = await Order.create({
      buyerId: buyer._id,
      sellerId: listing.sellerId,
      listingId: listing._id,
      amount: listing.price,
      status: "pending",
      paymentStatus: "unpaid",
      shippingAddress,
      notes,
      listingSnapshot: snapshot,
      statusHistory: [timelineEntry("pending", buyer, "Checkout started")],
    });
  }

  const populated = await findOrderWithRelations(order._id);
  return { order: populated, resumed };
}

/** GET /api/orders/mine - orders placed by the current user (buyers and sellers alike). */
export async function listBuyerOrders(buyerId, query) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 8, maxLimit: 50 });
  const filter = { buyerId };
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate({ path: "sellerId", select: "name profileImage businessName ratingAverage ratingCount" })
      .populate(LISTING_POPULATE)
      .populate({ path: "buyerId", select: "name email profileImage" })
      .lean(),
    Order.countDocuments(filter),
  ]);

  const orderIds = orders.map((order) => order._id);
  const reviewed = await Review.find({ orderId: { $in: orderIds } }).select("orderId").lean();
  const reviewedSet = new Set(reviewed.map((item) => String(item.orderId)));

  const items = orders.map((order) => ({
    ...serializeOrder(order),
    hasReview: reviewedSet.has(String(order._id)),
  }));

  return { items, pagination: buildMeta(total) };
}

/** GET /api/seller/orders - paid/pending sales received by the authenticated seller. */
export async function listSellerSales(sellerId, query) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 8, maxLimit: 50 });
  const filter = { sellerId };
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate(BUYER_POPULATE)
      .populate(LISTING_POPULATE)
      .populate(SELLER_POPULATE)
      .lean(),
    Order.countDocuments(filter),
  ]);

  return { items: orders.map(serializeOrder), pagination: buildMeta(total) };
}

/** GET /api/orders/:id - only the buyer, the seller or an admin may view an order. */
export async function getOrderForViewer(user, id) {
  const order = await findOrderWithRelations(id).populate({
    path: "statusHistory.by",
    select: "name role",
  });
  if (!order) throw notFound("Order not found.");

  const viewerId = String(user._id);
  const isBuyer = String(order.buyerId?._id || order.buyerId) === viewerId;
  const isSeller = String(order.sellerId?._id || order.sellerId) === viewerId;
  const isAdmin = user.role === ROLES.ADMIN;
  if (!isBuyer && !isSeller && !isAdmin) {
    throw forbidden("You do not have access to this order.");
  }

  const [review, payments] = await Promise.all([
    Review.findOne({ orderId: order._id }).populate("reviewerId", "name profileImage").lean(),
    Payment.find({ orderId: order._id }).sort({ createdAt: -1 }).lean(),
  ]);

  const data = serializeOrder(order);
  data.review = review
    ? {
        id: String(review._id),
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
        reviewer: review.reviewerId
          ? { id: String(review.reviewerId._id), name: review.reviewerId.name, profileImage: review.reviewerId.profileImage || "" }
          : null,
      }
    : null;
  data.payments = payments.map((payment) => ({
    id: String(payment._id),
    transactionId: payment.transactionId,
    amount: payment.amount,
    method: payment.method,
    status: payment.status,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
  }));

  return { order: data, viewer: { id: viewerId, isBuyer, isSeller, isAdmin } };
}

/** POST /api/orders/:id/cancel - buyer can cancel an unpaid order before payment. */
export async function cancelOrderForBuyer(user, id) {
  const order = await Order.findOne({ _id: id, buyerId: user._id });
  if (!order) throw notFound("Order not found.");
  if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
    throw conflict("Only unpaid pending orders can be cancelled.");
  }
  order.status = "cancelled";
  order.statusHistory.push(timelineEntry("cancelled", user, "Cancelled by buyer before payment"));
  await order.save();
  return findOrderWithRelations(order._id);
}

/** POST /api/orders/:id/deliver - buyer confirms receipt after the seller ships. */
export async function confirmDeliveryByBuyer(user, id) {
  const order = await Order.findOne({ _id: id, buyerId: user._id });
  if (!order) throw notFound("Order not found.");
  if (order.status !== "shipped") {
    throw conflict(
      order.status === "delivered"
        ? "This order is already marked as delivered."
        : "You can confirm delivery only after the seller marks the order as shipped.",
    );
  }
  order.status = "delivered";
  order.statusHistory.push(timelineEntry("delivered", user, "Delivery confirmed by buyer"));
  await order.save();

  await notifyUser(order.sellerId, {
    type: NOTIFICATION_TYPES.ORDER_STATUS,
    title: "Buyer confirmed delivery",
    message: `Order #${String(order._id).slice(-6).toUpperCase()} for "${order.listingSnapshot.title}" was marked as delivered.`,
    link: "/dashboard/seller/sales",
  });

  return findOrderWithRelations(order._id);
}

/** PATCH /api/seller/orders/:id/status - seller moves a paid order to shipped/delivered. */
export async function updateOrderStatusBySeller(user, id, body) {
  const order = await Order.findById(id);
  if (!order) throw notFound("Order not found.");
  if (String(order.sellerId) !== String(user._id)) {
    throw forbidden("You can only update orders for your own sales.");
  }
  if (order.paymentStatus !== "paid") {
    throw conflict("Only paid orders can be shipped or delivered.");
  }

  const target = body.status;
  const allowed = {
    confirmed: ["shipped", "delivered"],
    shipped: ["delivered"],
    delivered: [],
  };
  if (!(allowed[order.status] || []).includes(target)) {
    throw conflict(`An order with status "${order.status}" cannot be marked as "${target}".`);
  }

  order.status = target;
  order.statusHistory.push(
    timelineEntry(target, user, body.note || (target === "shipped" ? "Order shipped by seller" : "Order delivered by seller")),
  );
  await order.save();

  await notifyUser(order.buyerId, {
    type: NOTIFICATION_TYPES.ORDER_STATUS,
    title: target === "shipped" ? "Your order is on the way" : "Your order was marked delivered",
    message:
      target === "shipped"
        ? `"${order.listingSnapshot.title}" has been shipped. Confirm delivery once you receive it.`
        : `"${order.listingSnapshot.title}" was marked delivered. Please confirm receipt and leave a review.`,
    link: `/dashboard/user/orders/${order._id}`,
  });

  return findOrderWithRelations(order._id);
}
