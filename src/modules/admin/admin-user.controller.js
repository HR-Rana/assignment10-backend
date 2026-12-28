import { User } from "../users/user.model.js";
import { Listing } from "../listings/listing.model.js";
import { Order } from "../orders/order.model.js";
import { Review } from "../reviews/review.model.js";
import { SellerApplication } from "../seller/seller.model.js";
import { APPLICATION_STATUS, NOTIFICATION_TYPES, ROLES, SELLER_STATUS } from "../../config/constants.js";
import { conflict, notFound } from "../../lib/api-error.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { escapeRegex, getPagination } from "../../lib/pagination.js";
import { notifyUser } from "../../lib/notify.js";
import { serializeOrder, serializeUser } from "../../utils/serializers.js";
import { queryListings } from "../listings/listing.service.js";
import { recalculateSellerRating } from "../reviews/review.service.js";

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

/** GET /api/admin/users — searchable user accounts with order aggregates. */
export const listUsers = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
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

  res.json({
    success: true,
    items: (result?.items || []).map(shapeAdminUser),
    pagination: buildMeta(result?.total || 0),
  });
});

/** GET /api/admin/users/:id — full account detail with orders, listings and applications. */
export const getUserDetail = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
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

  res.json({
    success: true,
    user: shapeAdminUser({ ...serializeUser(user), _id: user._id, ordersCount: orders.length }),
    orders: orders.map(serializeOrder),
    listings: listingsResult.items,
    applications: applications.map((app) => ({
      id: String(app._id),
      businessName: app.businessName,
      businessDescription: app.businessDescription,
      nidOrDocument: app.nidOrDocument,
      status: app.status,
      rejectionReason: app.rejectionReason || "",
      reviewedAt: app.reviewedAt,
      createdAt: app.createdAt,
    })),
    reviews: reviews.map((review) => ({
      id: String(review._id),
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      listingTitle: review.listingId?.title || "",
      sellerName: review.sellerId?.businessName || review.sellerId?.name || "",
    })),
  });
});

/** PATCH /api/admin/users/:id/ban — ban or unban a user/seller (admins are protected). */
export const setBanStatus = asyncHandler(async (req, res) => {
  const { isBanned } = req.body;
  const target = await User.findById(req.params.id);
  if (!target) throw notFound("User not found.");
  if (String(target._id) === String(req.user._id)) {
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

  res.json({
    success: true,
    message: isBanned ? "Account banned successfully." : "Account access restored.",
    user: serializeUser(target),
  });
});

/** PATCH /api/admin/users/:id/promote — promote an existing user straight to approved seller. */
export const promoteUser = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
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
      reviewedBy: req.user._id,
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
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    });
  }

  await notifyUser(target._id, {
    type: NOTIFICATION_TYPES.SELLER_APPLICATION,
    title: "You are now an approved seller",
    message: "An administrator promoted your account to seller. You can start creating listings right away.",
    link: "/dashboard/seller",
  });

  res.json({ success: true, message: `${target.name} is now an approved seller.`, user: serializeUser(target) });
});

/** GET /api/admin/sellers — seller accounts plus rejected applications, with sales + listings aggregates. */
export const listSellers = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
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

  res.json({ success: true, items, pagination: buildMeta(result?.total || 0) });
});

/** PATCH /api/admin/seller-applications/:id — approve or reject a pending seller application. */
export const reviewSellerApplication = asyncHandler(async (req, res) => {
  const { status, rejectionReason } = req.body;
  const application = await SellerApplication.findById(req.params.id);
  if (!application) throw notFound("Seller application not found.");
  if (application.status !== APPLICATION_STATUS.PENDING) {
    throw conflict("This seller application has already been reviewed.");
  }
  const applicant = await User.findById(application.userId);
  if (!applicant) throw notFound("The applicant account no longer exists.");

  application.status = status;
  application.reviewedBy = req.user._id;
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

  res.json({
    success: true,
    message: status === APPLICATION_STATUS.APPROVED ? "Seller application approved." : "Seller application rejected.",
    application: application.toJSON(),
    user: serializeUser(applicant),
  });
});

/** GET /api/admin/sellers/:id — one seller with listings and sales for moderation. */
export const getSellerDetail = asyncHandler(async (req, res) => {
  const seller = await User.findById(req.params.id);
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

  res.json({
    success: true,
    seller: shapeAdminUser(serializeUser(seller)),
    application: application
      ? { ...application, id: String(application._id), userId: String(application.userId) }
      : null,
    listings: listingsResult.items,
    sales: sales.map(serializeOrder),
  });
});

/** GET /api/admin/reviews — moderation list lives here; delete handler is in finance controller. */
export const listReviews = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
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

  res.json({
    success: true,
    items: result?.items || [],
    pagination: buildMeta(result?.total || 0),
  });
});
