/** Shape a user document for API responses without leaking auth/session internals. */
export function serializeUser(user, { includeWishlist = false } = {}) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject({ virtuals: false }) : user;
  const data = {
    id: String(obj._id),
    name: obj.name || "",
    email: obj.email || "",
    profileImage: obj.profileImage || "",
    phone: obj.phone || "",
    address: obj.address || "",
    role: obj.role || "user",
    sellerStatus: obj.sellerStatus ?? null,
    businessName: obj.businessName || "",
    businessDescription: obj.businessDescription || "",
    isBanned: Boolean(obj.isBanned),
    ratingAverage: Number(obj.ratingAverage || 0),
    ratingCount: Number(obj.ratingCount || 0),
    wishlistCount: Array.isArray(obj.wishlist) ? obj.wishlist.length : 0,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
  if (includeWishlist) data.wishlist = (obj.wishlist || []).map((id) => String(id));
  return data;
}

/** Compact public seller card embedded in listings and order details. */
export function serializeSellerCard(user) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject({ virtuals: false }) : user;
  return {
    id: String(obj._id),
    name: obj.name || "",
    profileImage: obj.profileImage || "",
    businessName: obj.businessName || "",
    businessDescription: obj.businessDescription || "",
    role: obj.role,
    sellerStatus: obj.sellerStatus ?? null,
    ratingAverage: Number(obj.ratingAverage || 0),
    ratingCount: Number(obj.ratingCount || 0),
    createdAt: obj.createdAt,
  };
}

/** Buyer/seller contact card for order pages. */
export function serializeContact(user) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject({ virtuals: false }) : user;
  return {
    id: String(obj._id),
    name: obj.name || "",
    email: obj.email || "",
    profileImage: obj.profileImage || "",
    phone: obj.phone || "",
    address: obj.address || "",
    role: obj.role,
    businessName: obj.businessName || "",
    sellerStatus: obj.sellerStatus ?? null,
    ratingAverage: Number(obj.ratingAverage || 0),
    ratingCount: Number(obj.ratingCount || 0),
  };
}

/** Full order response with populated buyer, seller and listing (falls back to IDs). */
export function serializeOrder(order) {
  if (!order) return null;
  const obj = typeof order.toObject === "function" ? order.toObject({ virtuals: false }) : order;

  const buyer = obj.buyerId && obj.buyerId._id ? serializeContact(obj.buyerId) : null;
  const seller = obj.sellerId && obj.sellerId._id ? serializeContact(obj.sellerId) : null;
  const listingDoc = obj.listingId && obj.listingId._id ? obj.listingId : null;
  const listing = listingDoc
    ? {
        id: String(listingDoc._id),
        title: listingDoc.title,
        images: listingDoc.images || [],
        price: listingDoc.price,
        condition: listingDoc.condition || "",
        location: listingDoc.location || "",
        status: listingDoc.status || "",
        isDeleted: Boolean(listingDoc.isDeleted),
        sellerId: String(listingDoc.sellerId?._id || listingDoc.sellerId || ""),
        categoryId: listingDoc.categoryId?._id ? String(listingDoc.categoryId._id) : String(listingDoc.categoryId || ""),
      }
    : null;

  return {
    id: String(obj._id),
    amount: obj.amount,
    status: obj.status,
    paymentStatus: obj.paymentStatus,
    shippingAddress: obj.shippingAddress,
    listingSnapshot: obj.listingSnapshot,
    statusHistory: (obj.statusHistory || []).map((entry) => ({
      status: entry.status,
      at: entry.at,
      by: entry.by ? String(entry.by._id || entry.by) : null,
      note: entry.note || "",
    })),
    notes: obj.notes || "",
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    buyerId: buyer?.id || String(obj.buyerId || ""),
    sellerId: seller?.id || String(obj.sellerId || ""),
    listingId: listing?.id || String(obj.listingId || ""),
    buyer,
    seller,
    listing,
  };
}
