import { SellerApplication } from "./seller.model.js";
import { APPLICATION_STATUS, NOTIFICATION_TYPES, ROLES, SELLER_STATUS } from "../../config/constants.js";
import { ApiError, conflict, notFound } from "../../lib/api-error.js";
import { fileToDataUrl, isSupportedDocumentString } from "../../lib/upload.js";
import { notifyAdmins, notifyUser } from "../../lib/notify.js";

/** Latest seller application for an account (or null when the user never applied). */
export async function getLatestApplication(userId) {
  return SellerApplication.findOne({ userId }).sort({ createdAt: -1 });
}

/**
 * Submit (or re-submit after rejection) a seller application with business details
 * and an NID/document image or PDF. The account becomes a pending seller.
 */
export async function submitSellerApplication({ user, body, file }) {
  if (user.role === ROLES.SELLER && user.sellerStatus === SELLER_STATUS.APPROVED) {
    throw conflict("You are already an approved seller.");
  }

  const existingPending = await SellerApplication.findOne({
    userId: user._id,
    status: APPLICATION_STATUS.PENDING,
  });
  if (existingPending) {
    throw conflict("You already have a seller application awaiting admin review.");
  }

  const documentData = file ? fileToDataUrl(file) : String(body.nidOrDocument || "").trim();
  if (!documentData || !isSupportedDocumentString(documentData)) {
    throw new ApiError(422, "Please upload a valid NID/document image or PDF.", [
      { field: "document", message: "A valid image or PDF document is required." },
    ]);
  }

  const { businessName, businessDescription } = body;
  let application = await SellerApplication.findOne({ userId: user._id }).sort({ createdAt: -1 });

  if (application) {
    application.set({
      businessName,
      businessDescription,
      nidOrDocument: documentData,
      status: APPLICATION_STATUS.PENDING,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
    });
    await application.save();
  } else {
    application = await SellerApplication.create({
      userId: user._id,
      businessName,
      businessDescription,
      nidOrDocument: documentData,
    });
  }

  user.role = ROLES.SELLER;
  user.sellerStatus = SELLER_STATUS.PENDING;
  user.businessName = businessName;
  user.businessDescription = businessDescription;
  await user.save();

  await notifyUser(user._id, {
    type: NOTIFICATION_TYPES.SELLER_APPLICATION,
    title: "Seller application submitted",
    message: `Your application for "${businessName}" is pending admin review. We will notify you as soon as it is reviewed.`,
    link: "/dashboard/user/become-seller",
  });
  await notifyAdmins({
    type: NOTIFICATION_TYPES.SELLER_APPLICATION,
    title: "New seller application",
    message: `${user.name} (${user.email}) applied to become a seller as "${businessName}".`,
    link: "/dashboard/admin/sellers",
  });

  return { application, user };
}

/** Used by tests and the admin module to load one application with its applicant. */
export async function findApplicationOrThrow(id) {
  const application = await SellerApplication.findById(id).populate("userId", "name email profileImage");
  if (!application) throw notFound("Seller application not found.");
  return application;
}
