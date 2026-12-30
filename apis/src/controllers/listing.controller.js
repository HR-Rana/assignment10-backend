import { asyncHandler } from "../utils.js";
import * as listingService from "../services/listing.service.js";

/** GET /api/listings - public, backend-powered search/filter/sort/pagination. */
export const listListings = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
  const filter = await listingService.buildListingFilter(query, { publicView: true });
  const data = await listingService.paginatedListingResponse({
    query,
    filter,
    mode: "public",
    defaultLimit: 12,
  });
  res.json({ success: true, ...data });
});

/** GET /api/listings/meta - filter options for the browse page. */
export const getListingMeta = asyncHandler(async (_req, res) => {
  const data = await listingService.getListingMeta();
  res.json({ success: true, ...data });
});

/** GET /api/listings/:id - public detail with view counter, trust signals and related items. */
export const getListingDetail = asyncHandler(async (req, res) => {
  const data = await listingService.getPublicListingDetail(req.params.id, req.user);
  res.json({ success: true, ...data });
});
