import mongoose from "mongoose";
import { User } from "../users/user.model.js";
import { Listing } from "../listings/listing.model.js";
import { Order } from "../orders/order.model.js";
import { Payment } from "../payments/payment.model.js";
import { Review } from "../reviews/review.model.js";
import { Notification } from "../notifications/notification.model.js";
import { SellerApplication } from "../seller/seller.model.js";

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

/** Return the last `count` month keys (YYYY-MM) in ascending order, including the current month. */
export function getMonthKeys(count = 6, from = new Date()) {
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function startOfMonthsAgo(count = 5, from = new Date()) {
  return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - count, 1));
}

/** Convert grouped status docs [{_id, count}] into an object with zero defaults. */
function toStatusMap(rows, keys) {
  const map = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of rows || []) {
    if (row._id) map[row._id] = row.count;
  }
  return map;
}

function fillMonthly(rows, months, fields) {
  const lookup = new Map((rows || []).map((row) => [row._id || row.month, row]));
  return months.map((month) => {
    const row = lookup.get(month) || {};
    const entry = { month };
    for (const field of fields) entry[field] = Number(row[field] || 0);
    return entry;
  });
}

/** BUYER DASHBOARD — aggregation pipelines for order totals, spending and trends. */
export async function getUserDashboard(userId, user) {
  const uid = toObjectId(userId);
  const months = getMonthKeys(6);
  const start = startOfMonthsAgo(5);

  const [orderAgg] = await Order.aggregate([
    { $match: { buyerId: uid } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              totalSpent: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$paymentStatus", "paid"] },
                        { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] },
                      ],
                    },
                    "$amount",
                    0,
                  ],
                },
              },
              activeOrders: { $sum: { $cond: [{ $in: ["$status", ["pending", "confirmed", "shipped"]] }, 1, 0] } },
              deliveredOrders: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
              totalTransactions: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } },
            },
          },
          {
            $project: {
              _id: 0,
              totalOrders: 1,
              totalSpent: 1,
              activeOrders: 1,
              deliveredOrders: 1,
              totalTransactions: 1,
            },
          },
        ],
        statusBreakdown: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        monthlySpending: [
          { $match: { paymentStatus: "paid", createdAt: { $gte: start } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
              amount: { $sum: "$amount" },
              orders: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
        recentOrders: [
          { $sort: { createdAt: -1 } },
          { $limit: 5 },
          {
            $project: {
              _id: 0,
              id: "$_id",
              amount: 1,
              status: 1,
              paymentStatus: 1,
              listingSnapshot: 1,
              createdAt: 1,
            },
          },
        ],
      },
    },
  ]);

  const [recentReviews, unreadNotifications] = await Promise.all([
    Review.find({ reviewerId: uid }).sort({ createdAt: -1 }).limit(3)
      .populate("listingId", "title images")
      .populate("sellerId", "name businessName")
      .lean(),
    Notification.countDocuments({ userId: uid, isRead: false }),
  ]);

  const summary = orderAgg?.summary?.[0] || {
    totalOrders: 0,
    totalSpent: 0,
    activeOrders: 0,
    deliveredOrders: 0,
    totalTransactions: 0,
  };

  return {
    overview: {
      ...summary,
      wishlistCount: Array.isArray(user?.wishlist) ? user.wishlist.length : 0,
    },
    statusBreakdown: toStatusMap(orderAgg?.statusBreakdown, [
      "pending",
      "confirmed",
      "shipped",
      "delivered",
      "cancelled",
      "refunded",
    ]),
    monthlySpending: fillMonthly(orderAgg?.monthlySpending, months, ["amount", "orders"]),
    recentOrders: orderAgg?.recentOrders || [],
    recentReviews: recentReviews.map((review) => ({
      id: String(review._id),
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      listingTitle: review.listingId?.title || "",
      sellerName: review.sellerId?.businessName || review.sellerId?.name || "Seller",
    })),
    unreadNotifications,
  };
}

/** SELLER DASHBOARD — listing/order facets, monthly revenue and top listings. */
export async function getSellerDashboard(sellerId, seller) {
  const sid = toObjectId(sellerId);
  const months = getMonthKeys(6);
  const start = startOfMonthsAgo(5);

  const [listingAgg] = await Listing.aggregate([
    { $match: { sellerId: sid, isDeleted: false } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalListings: { $sum: 1 },
              totalViews: { $sum: "$views" },
              featuredListings: { $sum: { $cond: ["$isFeatured", 1, 0] } },
            },
          },
          { $project: { _id: 0, totalListings: 1, totalViews: 1, featuredListings: 1 } },
        ],
        statusBreakdown: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        topListings: [
          { $sort: { views: -1, createdAt: -1 } },
          { $limit: 5 },
          {
            $project: {
              _id: 0,
              id: "$_id",
              title: 1,
              price: 1,
              views: 1,
              status: 1,
              image: { $arrayElemAt: ["$images", 0] },
            },
          },
        ],
      },
    },
  ]);

  const [orderAgg] = await Order.aggregate([
    { $match: { sellerId: sid } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              totalRevenue: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$paymentStatus", "paid"] },
                        { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] },
                      ],
                    },
                    "$amount",
                    0,
                  ],
                },
              },
              pendingShipments: {
                $sum: { $cond: [{ $and: [{ $eq: ["$paymentStatus", "paid"] }, { $eq: ["$status", "confirmed"] }] }, 1, 0] },
              },
              deliveredOrders: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
              paidOrders: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } },
            },
          },
          {
            $project: {
              _id: 0,
              totalOrders: 1,
              totalRevenue: 1,
              pendingShipments: 1,
              deliveredOrders: 1,
              paidOrders: 1,
            },
          },
        ],
        monthlySales: [
          { $match: { paymentStatus: "paid", createdAt: { $gte: start } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
              revenue: { $sum: "$amount" },
              orders: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
        orderStatusBreakdown: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        recentOrders: [
          { $sort: { createdAt: -1 } },
          { $limit: 5 },
          {
            $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" },
          },
          { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              id: "$_id",
              amount: 1,
              status: 1,
              paymentStatus: 1,
              listingSnapshot: 1,
              createdAt: 1,
              buyerName: "$buyer.name",
            },
          },
        ],
      },
    },
  ]);

  const [purchaseAgg] = await Order.aggregate([
    { $match: { buyerId: sid } },
    {
      $group: {
        _id: null,
        totalPurchases: { $sum: 1 },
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
    { $project: { _id: 0, totalPurchases: 1, totalSpent: 1 } },
  ]);

  const listingSummary = listingAgg?.summary?.[0] || { totalListings: 0, totalViews: 0, featuredListings: 0 };
  const listingStatus = toStatusMap(listingAgg?.statusBreakdown, ["pending", "approved", "rejected", "sold"]);
  const orderSummary = orderAgg?.summary?.[0] || {
    totalOrders: 0,
    totalRevenue: 0,
    pendingShipments: 0,
    deliveredOrders: 0,
    paidOrders: 0,
  };
  const purchaseSummary = purchaseAgg || { totalPurchases: 0, totalSpent: 0 };

  return {
    overview: {
      ...listingSummary,
      activeListings: listingStatus.approved,
      pendingListings: listingStatus.pending,
      soldListings: listingStatus.sold,
      rejectedListings: listingStatus.rejected,
      ...orderSummary,
      totalPurchases: purchaseSummary.totalPurchases,
      totalSpent: purchaseSummary.totalSpent,
      ratingAverage: Number(seller?.ratingAverage || 0),
      ratingCount: Number(seller?.ratingCount || 0),
      businessName: seller?.businessName || "",
    },
    listingStatusBreakdown: listingStatus,
    orderStatusBreakdown: toStatusMap(orderAgg?.orderStatusBreakdown, [
      "pending",
      "confirmed",
      "shipped",
      "delivered",
      "cancelled",
      "refunded",
    ]),
    monthlySales: fillMonthly(orderAgg?.monthlySales, months, ["revenue", "orders"]),
    topListings: listingAgg?.topListings || [],
    recentOrders: orderAgg?.recentOrders || [],
  };
}

/** ADMIN DASHBOARD — platform-wide aggregations across users, listings, orders, payments and applications. */
export async function getAdminDashboard() {
  const months = getMonthKeys(6);
  const start = startOfMonthsAgo(5);

  const [userAgg] = await User.aggregate([
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalUsers: { $sum: 1 },
              bannedUsers: { $sum: { $cond: ["$isBanned", 1, 0] } },
              adminCount: { $sum: { $cond: [{ $eq: ["$role", "admin"] }, 1, 0] } },
              sellerAccounts: { $sum: { $cond: [{ $eq: ["$role", "seller"] }, 1, 0] } },
              approvedSellers: {
                $sum: {
                  $cond: [
                    { $and: [{ $eq: ["$role", "seller"] }, { $eq: ["$sellerStatus", "approved"] }] },
                    1,
                    0,
                  ],
                },
              },
              pendingSellers: {
                $sum: {
                  $cond: [
                    { $and: [{ $eq: ["$role", "seller"] }, { $eq: ["$sellerStatus", "pending"] }] },
                    1,
                    0,
                  ],
                },
              },
              buyers: { $sum: { $cond: [{ $eq: ["$role", "user"] }, 1, 0] } },
            },
          },
          {
            $project: {
              _id: 0,
              totalUsers: 1,
              bannedUsers: 1,
              adminCount: 1,
              sellerAccounts: 1,
              approvedSellers: 1,
              pendingSellers: 1,
              buyers: 1,
            },
          },
        ],
        monthlyUsers: [
          { $match: { createdAt: { $gte: start } } },
          { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);

  const [listingAgg] = await Listing.aggregate([
    {
      $facet: {
        statusBreakdown: [{ $match: { isDeleted: false } }, { $group: { _id: "$status", count: { $sum: 1 } } }],
        featuredCount: [{ $match: { isDeleted: false, isFeatured: true, status: "approved" } }, { $count: "count" }],
        totalViews: [{ $match: { isDeleted: false } }, { $group: { _id: null, views: { $sum: "$views" } } }],
        monthlyListings: [
          { $match: { isDeleted: false, createdAt: { $gte: start } } },
          { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        popularCategories: [
          { $match: { isDeleted: false, status: "approved" } },
          { $group: { _id: "$categoryId", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 6 },
          { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              categoryId: "$_id",
              name: { $ifNull: ["$category.name", "Uncategorised"] },
              slug: { $ifNull: ["$category.slug", "uncategorised"] },
              count: 1,
            },
          },
        ],
      },
    },
  ]);

  const [orderAgg] = await Order.aggregate([
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              totalRevenue: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$paymentStatus", "paid"] },
                        { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] },
                      ],
                    },
                    "$amount",
                    0,
                  ],
                },
              },
              paidOrders: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } },
              refundedOrders: { $sum: { $cond: [{ $eq: ["$paymentStatus", "refunded"] }, 1, 0] } },
              activeOrders: {
                $sum: { $cond: [{ $in: ["$status", ["pending", "confirmed", "shipped"]] }, 1, 0] },
              },
            },
          },
          {
            $project: {
              _id: 0,
              totalOrders: 1,
              totalRevenue: 1,
              paidOrders: 1,
              refundedOrders: 1,
              activeOrders: 1,
            },
          },
        ],
        monthlyOrders: [
          { $match: { createdAt: { $gte: start } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
              orders: { $sum: 1 },
              revenue: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ["$paymentStatus", "paid"] },
                        { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] },
                      ],
                    },
                    "$amount",
                    0,
                  ],
                },
              },
            },
          },
          { $sort: { _id: 1 } },
        ],
        statusBreakdown: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
      },
    },
  ]);

  const [applicationAgg] = await SellerApplication.aggregate([
    {
      $facet: {
        statusBreakdown: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        approvalTrend: [
          { $match: { status: { $in: ["approved", "rejected"] }, reviewedAt: { $gte: start } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$reviewedAt" } },
              approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
              rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);

  const [paymentAgg] = await Payment.aggregate([
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalTransactions: { $sum: 1 },
              paidTransactions: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] } },
              failedTransactions: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
              refundedTransactions: { $sum: { $cond: [{ $eq: ["$status", "refunded"] }, 1, 0] } },
              collected: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$amount", 0] } },
            },
          },
          { $project: { _id: 0, totalTransactions: 1, paidTransactions: 1, failedTransactions: 1, refundedTransactions: 1, collected: 1 } },
        ],
      },
    },
  ]);

  const userSummary = userAgg?.summary?.[0] || {
    totalUsers: 0,
    bannedUsers: 0,
    adminCount: 0,
    sellerAccounts: 0,
    approvedSellers: 0,
    pendingSellers: 0,
    buyers: 0,
  };
  const orderSummary = orderAgg?.summary?.[0] || {
    totalOrders: 0,
    totalRevenue: 0,
    paidOrders: 0,
    refundedOrders: 0,
    activeOrders: 0,
  };
  const listingStatus = toStatusMap(listingAgg?.statusBreakdown, ["pending", "approved", "rejected", "sold"]);
  const applicationStatus = toStatusMap(applicationAgg?.statusBreakdown, ["pending", "approved", "rejected"]);

  const monthlyListings = fillMonthly(listingAgg?.monthlyListings, months, ["count"]);
  const monthlyOrders = fillMonthly(orderAgg?.monthlyOrders, months, ["orders", "revenue"]);
  const monthlyUsers = fillMonthly(userAgg?.monthlyUsers, months, ["count"]);
  const approvalTrend = fillMonthly(applicationAgg?.approvalTrend, months, ["approved", "rejected"]);

  return {
    users: {
      ...userSummary,
      totalSellers: userSummary.approvedSellers + userSummary.pendingSellers,
    },
    listings: {
      total: Object.values(listingStatus).reduce((sum, value) => sum + value, 0),
      byStatus: listingStatus,
      active: listingStatus.approved,
      pending: listingStatus.pending,
      sold: listingStatus.sold,
      rejected: listingStatus.rejected,
      featured: listingAgg?.featuredCount?.[0]?.count || 0,
      totalViews: listingAgg?.totalViews?.[0]?.views || 0,
    },
    orders: {
      ...orderSummary,
      byStatus: toStatusMap(orderAgg?.statusBreakdown, [
        "pending",
        "confirmed",
        "shipped",
        "delivered",
        "cancelled",
        "refunded",
      ]),
    },
    payments: paymentAgg?.summary?.[0] || {
      totalTransactions: 0,
      paidTransactions: 0,
      failedTransactions: 0,
      refundedTransactions: 0,
      collected: 0,
    },
    applications: {
      ...applicationStatus,
      pending: applicationStatus.pending,
    },
    popularCategories: listingAgg?.popularCategories || [],
    trends: {
      months,
      listings: monthlyListings,
      orders: monthlyOrders,
      revenue: monthlyOrders.map(({ month, revenue, orders }) => ({ month, revenue, orders })),
      users: monthlyUsers,
      applications: approvalTrend,
    },
  };
}

/** PUBLIC STATS — small trust strip for the homepage. */
export async function getPublicStats() {
  const [approvedSellers, liveListings, completedOrders, reviews] = await Promise.all([
    User.countDocuments({ role: "seller", sellerStatus: "approved", isBanned: false }),
    Listing.countDocuments({ status: "approved", isDeleted: false }),
    Order.countDocuments({ status: "delivered" }),
    Review.countDocuments(),
  ]);
  return { approvedSellers, liveListings, completedOrders, reviews };
}
