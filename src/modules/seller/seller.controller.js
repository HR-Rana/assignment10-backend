import { asyncHandler } from "../../lib/async-handler.js";
import { serializeUser } from "../../utils/serializers.js";
import * as sellerService from "./seller.service.js";

/** POST /api/seller/apply - multipart seller application with NID/document upload. */
export const applyForSeller = asyncHandler(async (req, res) => {
  const { application, user } = await sellerService.submitSellerApplication({
    user: req.user,
    body: req.body,
    file: req.file,
  });

  res.status(201).json({
    success: true,
    message: "Seller application submitted. You can keep shopping while our team reviews it.",
    application: application.toJSON(),
    user: serializeUser(user, { includeWishlist: true }),
  });
});

/** GET /api/seller/application - latest application + current seller status. */
export const getMyApplication = asyncHandler(async (req, res) => {
  const application = await sellerService.getLatestApplication(req.user._id);
  res.json({
    success: true,
    application: application ? application.toJSON() : null,
    status: req.user.sellerStatus ?? null,
    role: req.user.role,
    businessName: req.user.businessName || "",
    businessDescription: req.user.businessDescription || "",
  });
});
