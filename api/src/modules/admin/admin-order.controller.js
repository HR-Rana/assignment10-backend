import { Order } from "../orders/order.model.js";
import { Payment } from "../payments/payment.model.js";
import { Listing } from "../listings/listing.model.js";
import { Review } from "../reviews/review.model.js";
import { NOTIFICATION_TYPES } from "../../config/constants.js";
import { conflict, notFound } from "../../lib/api-error.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { escapeRegex, getPagination } from "../../lib/pagination.js";
import { notifyUser } from "../../lib/notify.js";
import { serializeOrder } from "../../utils/serializers.js";
import { recalculateSellerRating } from "../reviews/review.service.js";

const ORDER_LISTING_POPULATE = { path: "listingId", select: "title images price condition location status isDeleted sellerId categoryId" };
const ORDER_BUYER_POPULATE = { path: "buyerId", select: "name email profileImage phone address role" };
const ORDER_SELLER_POPULATE = { path: "sellerId", select: "name email profileImage businessName sellerStatus ratingAverage ratingCount phone address" };

/** GET /api/admin/orders — filterable platform order list across buyers and sellers. */
export const listAdminOrders = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });

  const match = {};
  if (query.status) match.status = query.status;
  if (query.paymentStatus) match.paymentStatus = query.paymentStatus;
  if (query.dateFrom || query.dateTo) {
    match.createdAt = {};
    if (query.dateFrom) match.createdAt.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      end.setUTCHours(23, 59, 59, 999);
      match.createdAt.$lte = end;
    }
  }

  const [result] = await Order.aggregate([
    { $match: match },
    {
      $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" },
    },
    { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
    {
      $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" },
    },
    { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
    {
      $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" },
    },
    { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
    ...(query.search
      ? [
          {
            $match: {
              $or: [
                { "listingSnapshot.title": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "buyer.name": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "buyer.email": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "seller.name": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "seller.businessName": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
              ],
            },
          },
        ]
      : []),
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: "$_id",
              amount: 1,
              status: 1,
              paymentStatus: 1,
              shippingAddress: 1,
              listingSnapshot: 1,
              statusHistory: 1,
              notes: 1,
              createdAt: 1,
              updatedAt: 1,
              buyer: { id: "$buyer._id", name: "$buyer.name", email: "$buyer.email", profileImage: "$buyer.profileImage", phone: "$buyer.phone" },
              seller: {
                id: "$seller._id",
                name: "$seller.name",
                email: "$seller.email",
                businessName: "$seller.businessName",
                profileImage: "$seller.profileImage",
              },
              listing: {
                id: "$listing._id",
                title: "$listing.title",
                images: "$listing.images",
                price: "$listing.price",
                status: "$listing.status",
                isDeleted: "$listing.isDeleted",
              },
            },
          },
        ],
        total: [{ $count: "count" }],
      },
    },
    { $project: { items: 1, total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] } } },
  ]);

  res.json({
    success: true,
    items: result?.items || [],
    pagination: buildMeta(result?.total || 0),
  });
});

/** GET /api/admin/orders/:id — full order detail with buyer, seller, listing, payments and timeline. */
export const getAdminOrderDetail = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate(ORDER_BUYER_POPULATE)
    .populate(ORDER_SELLER_POPULATE)
    .populate(ORDER_LISTING_POPULATE)
    .populate({ path: "statusHistory.by", select: "name role" });
  if (!order) throw notFound("Order not found.");

  const [payments, review] = await Promise.all([
    Payment.find({ orderId: order._id }).sort({ createdAt: -1 }).lean(),
    Review.findOne({ orderId: order._id }).populate("reviewerId", "name profileImage").lean(),
  ]);

  const data = serializeOrder(order);
  data.payments = payments.map((payment) => ({
    id: String(payment._id),
    transactionId: payment.transactionId,
    amount: payment.amount,
    method: payment.method,
    status: payment.status,
    paidAt: payment.paidAt,
    refundedAt: payment.refundedAt,
    gatewayResponse: payment.gatewayResponse || {},
    createdAt: payment.createdAt,
  }));
  data.review = review
    ? {
        id: String(review._id),
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
        reviewer: review.reviewerId ? { id: String(review.reviewerId._id), name: review.reviewerId.name } : null,
      }
    : null;

  res.json({ success: true, order: data });
});

/**
 * POST /api/admin/orders/:id/refund — refund a paid order.
 * Marks the successful payment(s) as refunded, records the timeline entry, restores the
 * listing to the marketplace when nobody else has bought it, and notifies both parties.
 */
export const refundOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) throw notFound("Order not found.");
  if (order.status === "refunded" || order.paymentStatus === "refunded") {
    throw conflict("This order has already been refunded.");
  }
  if (order.paymentStatus !== "paid") {
    throw conflict("Only paid orders can be refunded.");
  }

  const reason = req.body?.reason?.trim() || "Refund processed by admin";
  const now = new Date();

  const payments = await Payment.find({ orderId: order._id, status: "paid" });
  if (payments.length) {
    await Payment.updateMany(
      { _id: { $in: payments.map((payment) => payment._id) }, status: "paid" },
      { $set: { status: "refunded", refundedAt: now } },
    );
  }

  order.status = "refunded";
  order.paymentStatus = "refunded";
  order.statusHistory.push({ status: "refunded", at: now, by: req.user._id, note: reason });
  await order.save();

  // Restore the listing only when it is still marked sold and no other paid order exists.
  const listing = await Listing.findById(order.listingId);
  if (listing && !listing.isDeleted && listing.status === "sold") {
    const otherPaid = await Order.exists({
      _id: { $ne: order._id },
      listingId: order.listingId,
      paymentStatus: "paid",
      status: { $nin: ["cancelled", "refunded"] },
    });
    if (!otherPaid) {
      listing.status = "approved";
      await listing.save();
    }
  }

  await notifyUser(order.buyerId, {
    type: NOTIFICATION_TYPES.PAYMENT,
    title: "Order refunded",
    message: `Your order #${String(order._id).slice(-6).toUpperCase()} for "${order.listingSnapshot.title}" was refunded. Reason: ${reason}`,
    link: `/dashboard/user/orders/${order._id}`,
  });
  await notifyUser(order.sellerId, {
    type: NOTIFICATION_TYPES.ORDER,
    title: "Order refunded by admin",
    message: `Order #${String(order._id).slice(-6).toUpperCase()} for "${order.listingSnapshot.title}" was refunded. Reason: ${reason}`,
    link: "/dashboard/seller/sales",
  });

  const populated = await Order.findById(order._id)
    .populate(ORDER_BUYER_POPULATE)
    .populate(ORDER_SELLER_POPULATE)
    .populate(ORDER_LISTING_POPULATE);
  res.json({
    success: true,
    message: "Order refunded. The buyer and seller have been notified.",
    order: serializeOrder(populated),
  });
});

/** GET /api/admin/transactions — payment records across all gateways for reconciliation. */
export const listAdminTransactions = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });
  const match = {};
  if (query.status) match.status = query.status;
  if (query.method) match.method = query.method;

  const [result] = await Payment.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "orders",
        localField: "orderId",
        foreignField: "_id",
        as: "order",
      },
    },
    { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
    {
      $lookup: { from: "users", localField: "order.buyerId", foreignField: "_id", as: "buyer" },
    },
    { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
    ...(query.search
      ? [
          {
            $match: {
              $or: [
                { transactionId: { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "buyer.name": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "buyer.email": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
                { "order.listingSnapshot.title": { $regex: new RegExp(escapeRegex(query.search.trim()), "i") } },
              ],
            },
          },
        ]
      : []),
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: "$_id",
              orderId: "$orderId",
              transactionId: 1,
              amount: 1,
              method: 1,
              status: 1,
              paidAt: 1,
              refundedAt: 1,
              createdAt: 1,
              buyer: { id: "$buyer._id", name: "$buyer.name", email: "$buyer.email", profileImage: "$buyer.profileImage" },
              order: {
                id: "$order._id",
                status: "$order.status",
                paymentStatus: "$order.paymentStatus",
                listingTitle: "$order.listingSnapshot.title",
              },
            },
          },
        ],
        total: [{ $count: "count" }],
        totals: [
          {
            $group: {
              _id: null,
              totalAmount: { $sum: "$amount" },
              paidAmount: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$amount", 0] } },
              refundedAmount: { $sum: { $cond: [{ $eq: ["$status", "refunded"] }, "$amount", 0] } },
            },
          },
        ],
      },
    },
    {
      $project: {
        items: 1,
        total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] },
        totals: { $ifNull: [{ $arrayElemAt: ["$totals", 0] }, { totalAmount: 0, paidAmount: 0, refundedAmount: 0 }] },
      },
    },
  ]);

  res.json({
    success: true,
    items: result?.items || [],
    totals: {
      totalAmount: result?.totals?.totalAmount || 0,
      paidAmount: result?.totals?.paidAmount || 0,
      refundedAmount: result?.totals?.refundedAmount || 0,
    },
    pagination: buildMeta(result?.total || 0),
  });
});

/** DELETE /api/admin/reviews/:id — remove an abusive review and recompute the seller's rating. */
export const deleteReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw notFound("Review not found.");

  const sellerId = review.sellerId;
  await review.deleteOne();
  await recalculateSellerRating(sellerId);

  await notifyUser(review.reviewerId, {
    type: NOTIFICATION_TYPES.REVIEW,
    title: "Review removed",
    message: "One of your reviews was removed by moderation for violating our community guidelines.",
  });

  res.json({ success: true, message: "Review removed and seller rating recalculated." });
});
