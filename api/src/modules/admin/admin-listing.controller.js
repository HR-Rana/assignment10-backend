import { Listing } from "../listings/listing.model.js";
import { NOTIFICATION_TYPES } from "../../config/constants.js";
import { conflict, notFound } from "../../lib/api-error.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { getPagination } from "../../lib/pagination.js";
import { notifyUser } from "../../lib/notify.js";
import {
  buildListingFilter,
  getShapedListingById,
  queryListings,
} from "../listings/listing.service.js";

/** GET /api/admin/listings — search, filter, sort and paginate every listing on the platform. */
export const listAdminListings = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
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

  res.json({ success: true, items, pagination: buildMeta(total) });
});

export const approveListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.params.id, isDeleted: false });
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

  res.json({
    success: true,
    message: "Listing approved and published.",
    listing: await getShapedListingById(listing._id, { mode: "admin" }),
  });
});

export const rejectListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.params.id, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (listing.status === "sold") throw conflict("Sold listings cannot be rejected.");

  listing.status = "rejected";
  listing.isFeatured = false;
  listing.rejectionReason = req.body.reason;
  await listing.save();

  await notifyUser(listing.sellerId, {
    type: NOTIFICATION_TYPES.LISTING,
    title: "Listing needs changes",
    message: `"${listing.title}" was not approved. Reason: ${listing.rejectionReason}`,
    link: "/dashboard/seller/listings",
  });

  res.json({
    success: true,
    message: "Listing rejected. The seller has been notified.",
    listing: await getShapedListingById(listing._id, { mode: "admin" }),
  });
});

export const featureListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.params.id, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (listing.status !== "approved") throw conflict("Only approved listings can be featured.");
  if (listing.isFeatured === req.body.isFeatured) {
    return res.json({
      success: true,
      message: req.body.isFeatured ? "Listing is already featured." : "Listing is not featured.",
      listing: await getShapedListingById(listing._id, { mode: "admin" }),
    });
  }

  listing.isFeatured = req.body.isFeatured;
  await listing.save();

  if (listing.isFeatured) {
    await notifyUser(listing.sellerId, {
      type: NOTIFICATION_TYPES.LISTING,
      title: "Your listing is featured",
      message: `"${listing.title}" was chosen as a featured listing on the Bechedaw homepage.`,
      link: `/listings/${listing._id}`,
    });
  }

  res.json({
    success: true,
    message: listing.isFeatured ? "Listing featured on the homepage." : "Listing removed from featured.",
    listing: await getShapedListingById(listing._id, { mode: "admin" }),
  });
});

/** DELETE /api/admin/listings/:id — soft-remove inappropriate content while preserving order history. */
export const removeListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) throw notFound("Listing not found.");
  if (listing.isDeleted) {
    return res.json({ success: true, message: "Listing was already removed.", softDeleted: true });
  }

  listing.isDeleted = true;
  listing.isFeatured = false;
  listing.status = "rejected";
  listing.rejectionReason = req.body?.reason || "Removed by admin moderation";
  await listing.save();

  await notifyUser(listing.sellerId, {
    type: NOTIFICATION_TYPES.LISTING,
    title: "Listing removed",
    message: `"${listing.title}" was removed by moderation. Reason: ${listing.rejectionReason}`,
    link: "/dashboard/seller/listings",
  });

  res.json({
    success: true,
    message: "Listing removed from the marketplace. Historical orders remain intact.",
    softDeleted: true,
  });
});
