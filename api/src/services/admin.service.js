import {
  APPLICATION_STATUS,
  NOTIFICATION_TYPES,
  ROLES,
  SELLER_STATUS,
} from "../constants.js";
import { User, Listing, Order, Payment, Review, SellerApplication } from "../models/index.js";
import {
  conflict,
  escapeRegex,
  getPagination,
  notFound,
  notifyUser,
  serializeOrder,
  serializeUser,
} from "../utils.js";
import { buildListingFilter, getShapedListingById, queryListings } from "./listing.service.js";
import { recalculateSellerRating } from "./review.service.js";

const ORDER_LISTING_POPULATE = { path: "listingId", select: "title images price condition location status isDeleted sellerId categoryId" };
const ORDER_BUYER_POPULATE = { path: "buyerId", select: "name email profileImage phone address role" };
const ORDER_SELLER_POPULATE = { path: "sellerId", select: "name email profileImage businessName sellerStatus ratingAverage ratingCount phone address" };

function shapeAdminUser(doc) {
  return {
    id: String(doc._id || doc.id),
    name: doc.name || "",
    email: doc.email || "",
    profileImage: doc.profileImage || "",
    phone: doc.phone || "",
    address: doc.address || "",
    role: doc.role,
    sellerStatus: doc.sellerStatus ?? null,
    businessName: doc.businessName || "",
    businessDescription: doc.businessDescription || "",
    isBanned: Boolean(doc.isBanned),
    ratingAverage: Number(doc.ratingAverage || 0),
    ratingCount: Number(doc.ratingCount || 0),
    ordersCount: Number(doc.ordersCount || 0),
    totalSpent: Number(doc.totalSpent || 0),
    listingsCount: Number(doc.listingsCount || 0),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function shapeApplication(app) {
  return {
    id: String(app._id),
    businessName: app.businessName,
    businessDescription: app.businessDescription,
    nidOrDocument: app.nidOrDocument,
    status: app.status,
    rejectionReason: app.rejectionReason || "",
    reviewedAt: app.reviewedAt,
    createdAt: app.createdAt,
  };
}

/* ---------------------------------- Users ---------------------------------- */

/** Searchable user accounts with order and listing aggregates. */
export async function listUsers(query) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });

  const match = {};
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search.trim()), "i");
    match.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }
  if (query.role) match.role = query.role;
  if (query.sellerStatus) match.sellerStatus = query.sellerStatus;
  if (query.banned !== undefined) match.isBanned = query.banned;

  const [result] = await User.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: "orders",
              let: { userId: "$_id" },
              pipeline: [
                { $match: { $expr: { $eq: ["$buyerId", "$$userId"] } } },
                {
                  $group: {
                    _id: null,
                    ordersCount: { $sum: 1 },
                    totalSpent: {
                      $sum: {
                        $cond: [
                          { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] }] },
                          "$amount",
                          0,
                        ],
                      },
                    },
                  },
                },
              ],
              as: "orderStats",
            },
          },
          {
            $lookup: {
              from: "listings",
              let: { userId: "$_id" },
              pipeline: [
                { $match: { $expr: { $and: [{ $eq: ["$sellerId", "$$userId"] }, { $eq: ["$isDeleted", false] }] } } },
                { $count: "count" },
              ],
              as: "listingStats",
            },
          },
          {
            $addFields: {
              ordersCount: { $ifNull: [{ $arrayElemAt: ["$orderStats.ordersCount", 0] }, 0] },
              totalSpent: { $ifNull: [{ $arrayElemAt: ["$orderStats.totalSpent", 0] }, 0] },
              listingsCount: { $ifNull: [{ $arrayElemAt: ["$listingStats.count", 0] }, 0] },
            },
          },
          { $project: { orderStats: 0, listingStats: 0, wishlist: 0, __v: 0 } },
        ],
        total: [{ $count: "count" }],
      },
    },
    { $project: { items: 1, total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] } } },
  ]);

  return {
    items: (result?.items || []).map(shapeAdminUser),
    pagination: buildMeta(result?.total || 0),
  };
}

/** Full account detail with orders, listings and seller applications. */
export async function getUserDetail(userId) {
  const user = await User.findById(userId);
  if (!user) throw notFound("User not found.");

  const [orders, listingsResult, applications, reviews] = await Promise.all([
    Order.find({ buyerId: user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("buyerId", "name email profileImage")
      .populate("sellerId", "name email businessName profileImage")
      .populate("listingId", "title images price condition location status isDeleted sellerId categoryId")
      .lean(),
    user.role === ROLES.SELLER
      ? queryListings({ filter: { sellerId: user._id, isDeleted: false }, sort: "newest", page: 1, limit: 12, mode: "admin" })
      : Promise.resolve({ items: [], total: 0 }),
    SellerApplication.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
    Review.find({ reviewerId: user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate("listingId", "title images")
      .populate("sellerId", "name businessName")
      .lean(),
  ]);

  return {
    user: shapeAdminUser({ ...serializeUser(user), _id: user._id, ordersCount: orders.length }),
    orders: orders.map(serializeOrder),
    listings: listingsResult.items,
    applications: applications.map(shapeApplication),
    reviews: reviews.map((review) => ({
      id: String(review._id),
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      listingTitle: review.listingId?.title || "",
      sellerName: review.sellerId?.businessName || review.sellerId?.name || "",
    })),
  };
}

/** Ban or unban a user/seller account (admin accounts are protected). */
export async function setBanStatus({ targetId, isBanned, actorId }) {
  const target = await User.findById(targetId);
  if (!target) throw notFound("User not found.");
  if (String(target._id) === String(actorId)) {
    throw conflict("You cannot suspend your own admin account.");
  }
  if (target.role === ROLES.ADMIN) {
    throw conflict("Admin accounts cannot be banned from here.");
  }

  target.isBanned = isBanned;
  await target.save();

  if (isBanned) {
    await notifyUser(target._id, {
      type: NOTIFICATION_TYPES.SYSTEM,
      title: "Account suspended",
      message: "Your Bechedaw account has been suspended by an administrator. Contact support for assistance.",
    });
  }

  return {
    message: isBanned ? "Account banned successfully." : "Account access restored.",
    user: serializeUser(target),
  };
}

/** Promote an existing user straight to approved seller. */
export async function promoteUser({ targetId, actorId }) {
  const target = await User.findById(targetId);
  if (!target) throw notFound("User not found.");
  if (target.role === ROLES.ADMIN) throw conflict("Admin accounts cannot be promoted to seller.");
  if (target.role === ROLES.SELLER && target.sellerStatus === SELLER_STATUS.APPROVED) {
    throw conflict("This account is already an approved seller.");
  }
  if (target.isBanned) throw conflict("Unban this account before promoting it to seller.");

  target.role = ROLES.SELLER;
  target.sellerStatus = SELLER_STATUS.APPROVED;
  target.businessName = target.businessName || target.name;
  target.businessDescription =
    target.businessDescription || "Verified and promoted to seller by the Bechedaw admin team.";
  await target.save();

  const latest = await SellerApplication.findOne({ userId: target._id }).sort({ createdAt: -1 });
  if (latest) {
    latest.set({
      status: APPLICATION_STATUS.APPROVED,
      reviewedBy: actorId,
      reviewedAt: new Date(),
      rejectionReason: "",
      businessName: target.businessName,
      businessDescription: target.businessDescription,
    });
    await latest.save();
  } else {
    await SellerApplication.create({
      userId: target._id,
      businessName: target.businessName,
      businessDescription: target.businessDescription,
      nidOrDocument: "Admin-verified promotion",
      status: APPLICATION_STATUS.APPROVED,
      reviewedBy: actorId,
      reviewedAt: new Date(),
    });
  }

  await notifyUser(target._id, {
    type: NOTIFICATION_TYPES.SELLER_APPLICATION,
    title: "You are now an approved seller",
    message: "An administrator promoted your account to seller. You can start creating listings right away.",
    link: "/dashboard/seller",
  });

  return { message: `${target.name} is now an approved seller.`, user: serializeUser(target) };
}

/* -------------------------- Sellers & applications ------------------------- */

/** Seller accounts plus rejected applications, with sales and listings aggregates. */
export async function listSellers(query) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });

  const match = { $or: [{ role: ROLES.SELLER }, { sellerStatus: SELLER_STATUS.REJECTED }] };
  if (query.status) match.sellerStatus = query.status;
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search.trim()), "i");
    match.$and = [{ $or: [{ name: regex }, { email: regex }, { businessName: regex }, { phone: regex }] }];
  }

  const [result] = await User.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: "sellerApplications",
              let: { userId: "$_id" },
              pipeline: [
                { $match: { $expr: { $eq: ["$userId", "$$userId"] } } },
                { $sort: { createdAt: -1 } },
                { $limit: 1 },
              ],
              as: "applicationDocs",
            },
          },
          {
            $lookup: {
              from: "listings",
              let: { userId: "$_id" },
              pipeline: [
                { $match: { $expr: { $and: [{ $eq: ["$sellerId", "$$userId"] }, { $eq: ["$isDeleted", false] }] } } },
                { $group: { _id: null, total: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } }, sold: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } } } },
              ],
              as: "listingStats",
            },
          },
          {
            $lookup: {
              from: "orders",
              let: { userId: "$_id" },
              pipeline: [
                { $match: { $expr: { $eq: ["$sellerId", "$$userId"] } } },
                {
                  $group: {
                    _id: null,
                    orders: { $sum: 1 },
                    revenue: { $sum: { $cond: [{ $and: [{ $eq: ["$paymentStatus", "paid"] }, { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] }] }, "$amount", 0] } },
                  },
                },
              ],
              as: "salesStats",
            },
          },
          {
            $addFields: {
              application: { $arrayElemAt: ["$applicationDocs", 0] },
              listingsCount: { $ifNull: [{ $arrayElemAt: ["$listingStats.total", 0] }, 0] },
              activeListingsCount: { $ifNull: [{ $arrayElemAt: ["$listingStats.approved", 0] }, 0] },
              soldListingsCount: { $ifNull: [{ $arrayElemAt: ["$listingStats.sold", 0] }, 0] },
              salesCount: { $ifNull: [{ $arrayElemAt: ["$salesStats.orders", 0] }, 0] },
              revenue: { $ifNull: [{ $arrayElemAt: ["$salesStats.revenue", 0] }, 0] },
            },
          },
          { $project: { applicationDocs: 0, listingStats: 0, salesStats: 0, wishlist: 0, __v: 0 } },
        ],
        total: [{ $count: "count" }],
      },
    },
    { $project: { items: 1, total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] } } },
  ]);

  const items = (result?.items || []).map((doc) => ({
    ...shapeAdminUser(doc),
    activeListingsCount: Number(doc.activeListingsCount || 0),
    soldListingsCount: Number(doc.soldListingsCount || 0),
    salesCount: Number(doc.salesCount || 0),
    revenue: Number(doc.revenue || 0),
    application: doc.application
      ? {
          id: String(doc.application._id),
          businessName: doc.application.businessName,
          businessDescription: doc.application.businessDescription,
          nidOrDocument: doc.application.nidOrDocument,
          status: doc.application.status,
          rejectionReason: doc.application.rejectionReason || "",
          reviewedAt: doc.application.reviewedAt,
          createdAt: doc.application.createdAt,
        }
      : null,
  }));

  return { items, pagination: buildMeta(result?.total || 0) };
}

/** Approve or reject a pending seller application. */
export async function reviewSellerApplication({ applicationId, status, rejectionReason, actorId }) {
  const application = await SellerApplication.findById(applicationId);
  if (!application) throw notFound("Seller application not found.");
  if (application.status !== APPLICATION_STATUS.PENDING) {
    throw conflict("This seller application has already been reviewed.");
  }
  const applicant = await User.findById(application.userId);
  if (!applicant) throw notFound("The applicant account no longer exists.");

  application.status = status;
  application.reviewedBy = actorId;
  application.reviewedAt = new Date();

  if (status === APPLICATION_STATUS.APPROVED) {
    application.rejectionReason = "";
    applicant.role = ROLES.SELLER;
    applicant.sellerStatus = SELLER_STATUS.APPROVED;
    applicant.businessName = application.businessName;
    applicant.businessDescription = application.businessDescription;
    await Promise.all([application.save(), applicant.save()]);

    await notifyUser(applicant._id, {
      type: NOTIFICATION_TYPES.SELLER_APPLICATION,
      title: "Seller application approved",
      message: `Congratulations! "${application.businessName}" is verified. You can now create listings from your seller dashboard.`,
      link: "/dashboard/seller",
    });
  } else {
    const reason = rejectionReason?.trim() || "Your application did not meet our current seller requirements.";
    application.rejectionReason = reason;
    applicant.role = ROLES.USER;
    applicant.sellerStatus = SELLER_STATUS.REJECTED;
    await Promise.all([application.save(), applicant.save()]);

    await notifyUser(applicant._id, {
      type: NOTIFICATION_TYPES.SELLER_APPLICATION,
      title: "Seller application needs attention",
      message: `Your seller application was not approved. Reason: ${reason}`,
      link: "/dashboard/user/become-seller",
    });
  }

  return {
    message: status === APPLICATION_STATUS.APPROVED ? "Seller application approved." : "Seller application rejected.",
    application: application.toJSON(),
    user: serializeUser(applicant),
  };
}

/** One seller with listings and sales for moderation. */
export async function getSellerDetail(sellerId) {
  const seller = await User.findById(sellerId);
  if (!seller) throw notFound("Seller not found.");

  const [listingsResult, sales] = await Promise.all([
    queryListings({ filter: { sellerId: seller._id }, sort: "newest", page: 1, limit: 20, mode: "admin" }),
    Order.find({ sellerId: seller._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("buyerId", "name email profileImage")
      .populate("sellerId", "name email businessName profileImage")
      .populate("listingId", "title images price condition location status isDeleted sellerId categoryId")
      .lean(),
  ]);

  const application = await SellerApplication.findOne({ userId: seller._id }).sort({ createdAt: -1 }).lean();

  return {
    seller: shapeAdminUser(serializeUser(seller)),
    application: application
      ? { ...application, id: String(application._id), userId: String(application.userId) }
      : null,
    listings: listingsResult.items,
    sales: sales.map(serializeOrder),
  };
}

/* --------------------------------- Listings -------------------------------- */

/** Search, filter, sort and paginate every listing on the platform. */
export async function listAdminListings(query) {
  const { page, limit, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });

  const filter = await buildListingFilter(
    {
      search: query.search,
      category: query.category,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      condition: query.condition,
      location: query.location,
      featured: query.featured,
      status: query.status,
      sellerId: query.sellerId,
    },
    { publicView: false },
  );
  if (query.includeDeleted !== true) filter.isDeleted = false;

  const { items, total } = await queryListings({
    filter,
    sort: query.sort || "newest",
    page,
    limit,
    mode: "admin",
  });

  return { items, pagination: buildMeta(total) };
}

export async function approveListing(listingId) {
  const listing = await Listing.findOne({ _id: listingId, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (listing.status === "sold") throw conflict("Sold listings cannot be re-approved.");
  if (listing.status === "approved") throw conflict("This listing is already approved.");

  listing.status = "approved";
  listing.rejectionReason = "";
  await listing.save();

  await notifyUser(listing.sellerId, {
    type: NOTIFICATION_TYPES.LISTING,
    title: "Listing approved",
    message: `"${listing.title}" is now live on the Bechedaw marketplace.`,
    link: `/listings/${listing._id}`,
  });

  return {
    message: "Listing approved and published.",
    listing: await getShapedListingById(listing._id, { mode: "admin" }),
  };
}

export async function rejectListing({ listingId, reason }) {
  const listing = await Listing.findOne({ _id: listingId, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (listing.status === "sold") throw conflict("Sold listings cannot be rejected.");

  listing.status = "rejected";
  listing.isFeatured = false;
  listing.rejectionReason = reason;
  await listing.save();

  await notifyUser(listing.sellerId, {
    type: NOTIFICATION_TYPES.LISTING,
    title: "Listing needs changes",
    message: `"${listing.title}" was not approved. Reason: ${listing.rejectionReason}`,
    link: "/dashboard/seller/listings",
  });

  return {
    message: "Listing rejected. The seller has been notified.",
    listing: await getShapedListingById(listing._id, { mode: "admin" }),
  };
}

export async function featureListing({ listingId, isFeatured }) {
  const listing = await Listing.findOne({ _id: listingId, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (listing.status !== "approved") throw conflict("Only approved listings can be featured.");
  if (listing.isFeatured === isFeatured) {
    return {
      message: isFeatured ? "Listing is already featured." : "Listing is not featured.",
      listing: await getShapedListingById(listing._id, { mode: "admin" }),
    };
  }

  listing.isFeatured = isFeatured;
  await listing.save();

  if (listing.isFeatured) {
    await notifyUser(listing.sellerId, {
      type: NOTIFICATION_TYPES.LISTING,
      title: "Your listing is featured",
      message: `"${listing.title}" was chosen as a featured listing on the Bechedaw homepage.`,
      link: `/listings/${listing._id}`,
    });
  }

  return {
    message: listing.isFeatured ? "Listing featured on the homepage." : "Listing removed from featured.",
    listing: await getShapedListingById(listing._id, { mode: "admin" }),
  };
}

/** Soft-remove inappropriate content while preserving order history. */
export async function removeListing({ listingId, reason }) {
  const listing = await Listing.findById(listingId);
  if (!listing) throw notFound("Listing not found.");
  if (listing.isDeleted) {
    return { message: "Listing was already removed.", softDeleted: true };
  }

  listing.isDeleted = true;
  listing.isFeatured = false;
  listing.status = "rejected";
  listing.rejectionReason = reason || "Removed by admin moderation";
  await listing.save();

  await notifyUser(listing.sellerId, {
    type: NOTIFICATION_TYPES.LISTING,
    title: "Listing removed",
    message: `"${listing.title}" was removed by moderation. Reason: ${listing.rejectionReason}`,
    link: "/dashboard/seller/listings",
  });

  return {
    message: "Listing removed from the marketplace. Historical orders remain intact.",
    softDeleted: true,
  };
}

/* ----------------------------- Orders & payments ---------------------------- */

/** Filterable platform order list across buyers and sellers. */
export async function listAdminOrders(query) {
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

  return {
    items: result?.items || [],
    pagination: buildMeta(result?.total || 0),
  };
}

/** Full order detail with buyer, seller, listing, payments and timeline. */
export async function getAdminOrderDetail(orderId) {
  const order = await Order.findById(orderId)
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

  return { order: data };
}

/**
 * Refund a paid order.
 * Marks the successful payment(s) as refunded, records the timeline entry, restores the
 * listing to the marketplace when nobody else has bought it, and notifies both parties.
 */
export async function refundOrder({ orderId, reason, actorId }) {
  const order = await Order.findById(orderId);
  if (!order) throw notFound("Order not found.");
  if (order.status === "refunded" || order.paymentStatus === "refunded") {
    throw conflict("This order has already been refunded.");
  }
  if (order.paymentStatus !== "paid") {
    throw conflict("Only paid orders can be refunded.");
  }

  const refundReason = reason?.trim() || "Refund processed by admin";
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
  order.statusHistory.push({ status: "refunded", at: now, by: actorId, note: refundReason });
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
    message: `Your order #${String(order._id).slice(-6).toUpperCase()} for "${order.listingSnapshot.title}" was refunded. Reason: ${refundReason}`,
    link: `/dashboard/user/orders/${order._id}`,
  });
  await notifyUser(order.sellerId, {
    type: NOTIFICATION_TYPES.ORDER,
    title: "Order refunded by admin",
    message: `Order #${String(order._id).slice(-6).toUpperCase()} for "${order.listingSnapshot.title}" was refunded. Reason: ${refundReason}`,
    link: "/dashboard/seller/sales",
  });

  const populated = await Order.findById(order._id)
    .populate(ORDER_BUYER_POPULATE)
    .populate(ORDER_SELLER_POPULATE)
    .populate(ORDER_LISTING_POPULATE);
  return {
    message: "Order refunded. The buyer and seller have been notified.",
    order: serializeOrder(populated),
  };
}

/** Payment records across all gateways for reconciliation. */
export async function listAdminTransactions(query) {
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

  return {
    items: result?.items || [],
    totals: {
      totalAmount: result?.totals?.totalAmount || 0,
      paidAmount: result?.totals?.paidAmount || 0,
      refundedAmount: result?.totals?.refundedAmount || 0,
    },
    pagination: buildMeta(result?.total || 0),
  };
}

/* --------------------------------- Reviews --------------------------------- */

/** Moderation list of every review with reviewer, seller and listing details. */
export async function listReviews(query) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });
  const match = {};
  if (query.rating) match.rating = query.rating;
  const searchRegex = query.search ? new RegExp(escapeRegex(query.search.trim()), "i") : null;

  const [result] = await Review.aggregate([
    { $match: match },
    {
      $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" },
    },
    { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
    {
      $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" },
    },
    { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
    {
      $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" },
    },
    { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
    ...(searchRegex
      ? [
          {
            $match: {
              $or: [
                { "reviewer.name": searchRegex },
                { "reviewer.email": searchRegex },
                { "seller.name": searchRegex },
                { "listing.title": searchRegex },
                { comment: searchRegex },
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
              orderId: 1,
              rating: 1,
              comment: 1,
              createdAt: 1,
              reviewer: { id: "$reviewer._id", name: "$reviewer.name", email: "$reviewer.email", profileImage: "$reviewer.profileImage" },
              seller: { id: "$seller._id", name: "$seller.name", email: "$seller.email", businessName: "$seller.businessName" },
              listing: { id: "$listing._id", title: "$listing.title", images: "$listing.images" },
            },
          },
        ],
        total: [{ $count: "count" }],
      },
    },
    { $project: { items: 1, total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] } } },
  ]);

  return {
    items: result?.items || [],
    pagination: buildMeta(result?.total || 0),
  };
}

/** Remove an abusive review and recompute the seller's rating. */
export async function deleteReview(reviewId) {
  const review = await Review.findById(reviewId);
  if (!review) throw notFound("Review not found.");

  const sellerId = review.sellerId;
  await review.deleteOne();
  await recalculateSellerRating(sellerId);

  await notifyUser(review.reviewerId, {
    type: NOTIFICATION_TYPES.REVIEW,
    title: "Review removed",
    message: "One of your reviews was removed by moderation for violating our community guidelines.",
  });

  return { message: "Review removed and seller rating recalculated." };
}
