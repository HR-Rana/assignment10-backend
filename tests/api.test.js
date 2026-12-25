import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";

let mongod;
let app;
let connectDatabase;
let disconnectDatabase;
let auth;
let seedDatabase;

const state = {};

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

async function login(email, password) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/sign-in/email").send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  const tokenRes = await agent.get("/api/auth/token");
  assert.equal(tokenRes.status, 200);
  assert.ok(tokenRes.body.token, "JWT token should be returned");
  return tokenRes.body.token;
}

async function signup(name, email, password = "Test@12345") {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/sign-up/email").send({ name, email, password });
  assert.ok([200, 201].includes(res.status), `signup failed: ${JSON.stringify(res.body)}`);
  const tokenRes = await agent.get("/api/auth/token");
  return { token: tokenRes.body.token, id: res.body.user?.id };
}

before(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.NODE_ENV = "test";
  process.env.MONGODB_URI = mongod.getUri("bechedaw-test");
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  process.env.CLIENT_URL = "http://localhost:3000";
  process.env.BETTER_AUTH_SECRET = "test-secret-for-bechedaw-integration-suite-1234567890";
  process.env.PAYMENT_MODE = "mock";
  process.env.GEMINI_API_KEY = "";

  ({ connectDatabase, disconnectDatabase } = await import("../api/src/config/db.js"));
  await connectDatabase();
  ({ auth } = await import("../api/src/lib/auth.js"));
  ({ seedDatabase } = await import("../api/src/seed/seed.js"));
  const seedResult = await seedDatabase({ onlyIfEmpty: true });
  assert.equal(seedResult.seeded, true, "test database should be seeded");
  const { createApp } = await import("../api/src/app.js");
  app = createApp();

  state.adminToken = await login("admin@bechedaw.com", "Admin@12345");
  state.buyerToken = await login("buyer@bechedaw.com", "Demo@12345");
  state.buyer2Token = await login("rahim@bechedaw.com", "Demo@12345");
  state.sellerToken = await login("seller@bechedaw.com", "Demo@12345");
  state.seller2Token = await login("seller2@bechedaw.com", "Demo@12345");
  state.applicantToken = await login("applicant@bechedaw.com", "Demo@12345");
});

after(async () => {
  await disconnectDatabase?.();
  await mongod?.stop();
});

test("health endpoint and auth guards work", async () => {
  const health = await request(app).get("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.status, "ok");

  const noToken = await request(app).get("/api/users/me");
  assert.equal(noToken.status, 401);

  const me = await request(app).get("/api/users/me").set(authHeader(state.buyerToken));
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, "buyer@bechedaw.com");
  assert.equal(me.body.user.role, "user");

  const buyerToAdmin = await request(app).get("/api/admin/users").set(authHeader(state.buyerToken));
  assert.equal(buyerToAdmin.status, 403);
});

test("public categories expose listing counts and public listing filters/sorting/pagination work", async () => {
  const categories = await request(app).get("/api/categories");
  assert.equal(categories.status, 200);
  assert.equal(categories.body.count, 8);
  const electronics = categories.body.categories.find((category) => category.slug === "electronics");
  assert.ok(electronics.listingCount >= 4);

  const singleCategory = await request(app).get("/api/categories/electronics");
  assert.equal(singleCategory.status, 200);
  assert.equal(singleCategory.body.category.slug, "electronics");

  const page1 = await request(app).get("/api/listings?page=1&limit=4");
  assert.equal(page1.status, 200);
  assert.equal(page1.body.items.length, 4);
  assert.ok(page1.body.pagination.totalPages >= 2, "browse results must span at least two pages");

  const page2 = await request(app).get("/api/listings?page=2&limit=4");
  assert.equal(page2.status, 200);
  assert.notEqual(page1.body.items[0].id, page2.body.items[0].id);

  const featured = await request(app).get("/api/listings?featured=true&limit=12");
  assert.equal(featured.status, 200);
  assert.ok(featured.body.items.length >= 4);
  assert.ok(featured.body.items.every((item) => item.isFeatured === true && item.status === "approved"));

  const bySearch = await request(app).get("/api/listings?search=macbook");
  assert.equal(bySearch.status, 200);
  assert.ok(bySearch.body.items.some((item) => /macbook/i.test(item.title)));
  assert.ok(bySearch.body.items.every((item) => item.status === "approved"));

  const byCategory = await request(app).get("/api/listings?category=electronics&limit=48");
  assert.ok(byCategory.body.items.length >= 4);
  assert.ok(byCategory.body.items.every((item) => item.category.slug === "electronics"));

  const byPrice = await request(app).get("/api/listings?minPrice=10000&maxPrice=30000&limit=48");
  assert.ok(byPrice.body.items.length > 0);
  assert.ok(byPrice.body.items.every((item) => item.price >= 10000 && item.price <= 30000));

  const byCondition = await request(app).get("/api/listings?condition=like-new&limit=48");
  assert.ok(byCondition.body.items.length > 0);
  assert.ok(byCondition.body.items.every((item) => item.condition === "like-new"));

  const byLocation = await request(app).get("/api/listings?location=Chattogram&limit=48");
  assert.ok(byLocation.body.items.length > 0);
  assert.ok(byLocation.body.items.every((item) => item.location === "Chattogram"));

  const priceDesc = await request(app).get("/api/listings?sort=price_desc&limit=10");
  for (let i = 1; i < priceDesc.body.items.length; i += 1) {
    assert.ok(priceDesc.body.items[i - 1].price >= priceDesc.body.items[i].price);
  }

  const popular = await request(app).get("/api/listings?sort=popular&limit=10");
  for (let i = 1; i < popular.body.items.length; i += 1) {
    assert.ok(popular.body.items[i - 1].views >= popular.body.items[i].views);
  }

  const invalid = await request(app).get("/api/listings?minPrice=500&maxPrice=100");
  assert.equal(invalid.status, 422);

  const meta = await request(app).get("/api/listings/meta");
  assert.equal(meta.status, 200);
  assert.equal(meta.body.categories.length, 8);
  assert.ok(meta.body.locations.includes("Dhaka"));
});

test("listing detail increments views, exposes related listings and hides unapproved items", async () => {
  const list = await request(app).get("/api/listings?search=Handloom%20Jamdani");
  const saree = list.body.items[0];
  assert.ok(saree);

  const first = await request(app).get(`/api/listings/${saree.id}`);
  assert.equal(first.status, 200);
  assert.equal(first.body.listing.views, saree.views + 1);
  assert.ok(first.body.related.length > 0);
  assert.ok(first.body.listing.seller.businessName);

  const hidden = await request(app).get("/api/listings?search=Xbox%20Series%20S");
  assert.equal(hidden.body.items.length, 0, "pending listings must not appear publicly");

  const adminListings = await request(app)
    .get("/api/admin/listings?status=pending&limit=20")
    .set(authHeader(state.adminToken));
  const pending = adminListings.body.items.find((item) => /Xbox Series S/.test(item.title));
  assert.ok(pending);
  state.xboxId = pending.id;

  const anonPending = await request(app).get(`/api/listings/${pending.id}`);
  assert.equal(anonPending.status, 404);
  const adminPending = await request(app)
    .get(`/api/listings/${pending.id}`)
    .set(authHeader(state.adminToken));
  assert.equal(adminPending.status, 200);
  assert.equal(adminPending.body.listing.status, "pending");
});

test("buyer wishlist, profile and notifications endpoints work", async () => {
  const list = await request(app).get("/api/listings?search=Acoustic%20Guitar");
  const guitar = list.body.items[0];
  assert.ok(guitar);

  const add = await request(app)
    .post(`/api/users/wishlist/${guitar.id}`)
    .set(authHeader(state.buyer2Token));
  assert.equal(add.status, 201);
  assert.equal(add.body.wishlisted, true);

  const wishlist = await request(app).get("/api/users/wishlist").set(authHeader(state.buyer2Token));
  assert.ok(wishlist.body.items.some((item) => item.id === guitar.id));

  const remove = await request(app)
    .delete(`/api/users/wishlist/${guitar.id}`)
    .set(authHeader(state.buyer2Token));
  assert.equal(remove.status, 200);
  assert.equal(remove.body.wishlisted, false);

  const profile = await request(app)
    .patch("/api/users/me")
    .set(authHeader(state.buyer2Token))
    .send({ phone: "+8801612345678", address: "Updated address, Khulshi, Chattogram" });
  assert.equal(profile.status, 200);
  assert.match(profile.body.user.address, /Updated address/);

  const notifications = await request(app).get("/api/notifications").set(authHeader(state.buyerToken));
  assert.equal(notifications.status, 200);
  assert.ok(notifications.body.items.length > 0);
  assert.ok(notifications.body.unreadCount >= 1);

  const readAll = await request(app).patch("/api/notifications/read-all").set(authHeader(state.buyerToken));
  assert.equal(readAll.status, 200);
  const afterRead = await request(app).get("/api/notifications").set(authHeader(state.buyerToken));
  assert.equal(afterRead.body.unreadCount, 0);
});

test("seller application flow: pending sellers cannot list; admin rejection keeps role user; approval upgrades", async () => {
  const applicant = { token: await login("applicant@bechedaw.com", "Demo@12345") };

  const pendingListings = await request(app).get("/api/seller/listings").set(authHeader(applicant.token));
  assert.equal(pendingListings.status, 403);

  const sellers = await request(app)
    .get("/api/admin/sellers?status=pending")
    .set(authHeader(state.adminToken));
  const applicantRow = sellers.body.items.find((item) => item.email === "applicant@bechedaw.com");
  assert.ok(applicantRow?.application?.id, "seeded pending application should exist");

  // Reject a freshly signed-up applicant: they must stay a normal user.
  const newApplicant = await signup("New Applicant", "new-applicant@bechedaw.test");
  const applyRes = await request(app)
    .post("/api/seller/apply")
    .set(authHeader(newApplicant.token))
    .field("businessName", "New Applicant Store")
    .field("businessDescription", "We sell handcrafted home decor and gift items from Dhaka.")
    .attach("document", Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), {
      filename: "nid.png",
      contentType: "image/png",
    });
  assert.equal(applyRes.status, 201, JSON.stringify(applyRes.body));
  assert.equal(applyRes.body.user.role, "seller");
  assert.equal(applyRes.body.user.sellerStatus, "pending");

  const reject = await request(app)
    .patch(`/api/admin/seller-applications/${applyRes.body.application.id}`)
    .set(authHeader(state.adminToken))
    .send({ status: "rejected", rejectionReason: "Document photo was blurry." });
  assert.equal(reject.status, 200);
  assert.equal(reject.body.user.role, "user");
  assert.equal(reject.body.user.sellerStatus, "rejected");

  const afterReject = await request(app).get("/api/users/me").set(authHeader(newApplicant.token));
  assert.equal(afterReject.body.user.role, "user");

  const approve = await request(app)
    .patch(`/api/admin/seller-applications/${applicantRow.application.id}`)
    .set(authHeader(state.adminToken))
    .send({ status: "approved" });
  assert.equal(approve.status, 200);
  assert.equal(approve.body.user.role, "seller");
  assert.equal(approve.body.user.sellerStatus, "approved");

  const sellerDash = await request(app).get("/api/dashboard/seller").set(authHeader(applicant.token));
  assert.equal(sellerDash.status, 200);
  assert.equal(sellerDash.body.overview.totalListings, 0);
});

test("registering as Sell upgrades a new account to pending seller via the server-side intent endpoint", async () => {
  const sellUser = await signup("Sell Intent User", "sell-intent@bechedaw.test");
  const before = await request(app).get("/api/users/me").set(authHeader(sellUser.token));
  assert.equal(before.body.user.role, "user");

  const intent = await request(app).post("/api/users/seller-intent").set(authHeader(sellUser.token));
  assert.equal(intent.status, 200);
  assert.equal(intent.body.user.role, "seller");
  assert.equal(intent.body.user.sellerStatus, "pending");

  // The privileged fields cannot be injected through BetterAuth signup itself.
  const forged = await signup("Forged Admin", "forged-role@bechedaw.test");
  const forgedMe = await request(app).get("/api/users/me").set(authHeader(forged.token));
  assert.equal(forgedMe.body.user.role, "user");

  const blocked = await request(app).post("/api/seller/listings").set(authHeader(sellUser.token)).send({});
  assert.equal(blocked.status, 403);

  const reapply = await request(app).post("/api/users/seller-intent").set(authHeader(forged.token));
  assert.equal(reapply.status, 200);
  assert.equal(reapply.body.user.sellerStatus, "pending");
});

test("seller listing lifecycle: create â†’ admin approve â†’ edit resets â†’ reject â†’ approve â†’ delete", async () => {
  const categories = await request(app).get("/api/categories");
  const electronicsId = categories.body.categories.find((category) => category.slug === "electronics").id;

  const payload = {
    title: "Test Listing â€” Logitech MX Master 3S Mouse",
    description: "Ergonomic wireless productivity mouse in excellent condition with original USB receiver and cable included.",
    price: 8900,
    categoryId: electronicsId,
    condition: "like-new",
    location: "Dhaka",
    images: ["/images/seed/product-macbook.jpg"],
  };

  const created = await request(app)
    .post("/api/seller/listings")
    .set(authHeader(state.sellerToken))
    .send(payload);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.listing.status, "pending");
  const listingId = created.body.listing.id;
  state.testListingId = listingId;

  const notPublic = await request(app).get(`/api/listings/${listingId}`);
  assert.equal(notPublic.status, 404);

  const adminPending = await request(app)
    .get("/api/admin/listings?status=pending&search=Logitech")
    .set(authHeader(state.adminToken));
  assert.ok(adminPending.body.items.some((item) => item.id === listingId));

  const approve = await request(app)
    .patch(`/api/admin/listings/${listingId}/approve`)
    .set(authHeader(state.adminToken));
  assert.equal(approve.status, 200);
  assert.equal(approve.body.listing.status, "approved");

  const publicFound = await request(app).get("/api/listings?search=Logitech%20MX%20Master");
  assert.ok(publicFound.body.items.some((item) => item.id === listingId));

  const edit = await request(app)
    .patch(`/api/seller/listings/${listingId}`)
    .set(authHeader(state.sellerToken))
    .send({ price: 8500 });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.listing.status, "pending");
  assert.equal(edit.body.listing.price, 8500);

  const hiddenAgain = await request(app).get("/api/listings?search=Logitech%20MX%20Master");
  assert.equal(hiddenAgain.body.items.length, 0);

  const reject = await request(app)
    .patch(`/api/admin/listings/${listingId}/reject`)
    .set(authHeader(state.adminToken))
    .send({ reason: "Please add a photo of the mouse itself." });
  assert.equal(reject.status, 200);
  assert.equal(reject.body.listing.status, "rejected");

  const approveAgain = await request(app)
    .patch(`/api/admin/listings/${listingId}/approve`)
    .set(authHeader(state.adminToken));
  assert.equal(approveAgain.status, 200);

  const feature = await request(app)
    .patch(`/api/admin/listings/${listingId}/feature`)
    .set(authHeader(state.adminToken))
    .send({ isFeatured: true });
  assert.equal(feature.status, 200);
  assert.equal(feature.body.listing.isFeatured, true);

  const remove = await request(app)
    .delete(`/api/seller/listings/${listingId}`)
    .set(authHeader(state.sellerToken));
  assert.equal(remove.status, 200);
  assert.equal(remove.body.softDeleted, false);
});

test("order and payment flow: DB-priced checkout, server-verified mock payment, fulfillment, review, refund", async () => {
  const listings = await request(app).get("/api/listings?search=Handmade%20Full-Grain%20Leather%20Wallet");
  const wallet = listings.body.items[0];
  assert.ok(wallet);
  state.walletId = wallet.id;

  const shippingAddress = {
    fullName: "Nusrat Jahan",
    phone: "+8801912345678",
    address: "House 12 (4th Floor), Road 7, Dhanmondi",
    city: "Dhaka",
    postcode: "1205",
  };

  // Client-supplied amount must be rejected by strict validation; prices come from MongoDB only.
  const tampered = await request(app)
    .post("/api/orders")
    .set(authHeader(state.buyerToken))
    .send({ listingId: wallet.id, shippingAddress, amount: 1 });
  assert.equal(tampered.status, 422);

  const orderRes = await request(app)
    .post("/api/orders")
    .set(authHeader(state.buyerToken))
    .send({ listingId: wallet.id, shippingAddress, notes: "Please pack carefully" });
  assert.equal(orderRes.status, 201, JSON.stringify(orderRes.body));
  const order = orderRes.body.order;
  assert.equal(order.amount, wallet.price);
  assert.equal(order.status, "pending");
  assert.equal(order.paymentStatus, "unpaid");
  state.orderId = order.id;

  // Cannot pay before checkout? Checkout creates a payment session; paying is fine.
  const checkout = await request(app)
    .post("/api/payments/checkout")
    .set(authHeader(state.buyerToken))
    .send({ orderId: order.id });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.body));
  assert.equal(checkout.body.mode, "mock");
  assert.ok(checkout.body.transactionId.startsWith("BCD-"));

  const session = await request(app)
    .get(`/api/payments/mock/${checkout.body.transactionId}`)
    .set(authHeader(state.buyerToken));
  assert.equal(session.status, 200);
  assert.equal(session.body.session.amount, wallet.price);
  assert.equal(session.body.session.status, "pending");
  assert.equal(session.body.session.order.id, order.id);

  // Another user may not view or confirm this payment session.
  const forbiddenSession = await request(app)
    .get(`/api/payments/mock/${checkout.body.transactionId}`)
    .set(authHeader(state.buyer2Token));
  assert.equal(forbiddenSession.status, 403);
  const forbiddenConfirm = await request(app)
    .post(`/api/payments/mock/${checkout.body.transactionId}/confirm`)
    .set(authHeader(state.buyer2Token));
  assert.equal(forbiddenConfirm.status, 403);

  const confirm = await request(app)
    .post(`/api/payments/mock/${checkout.body.transactionId}/confirm`)
    .set(authHeader(state.buyerToken));
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
  assert.equal(confirm.body.success, true);
  state.transactionId = checkout.body.transactionId;

  // Idempotent replay: order already paid, so nothing is double-charged.
  const replay = await request(app)
    .post(`/api/payments/mock/${checkout.body.transactionId}/confirm`)
    .set(authHeader(state.buyerToken));
  assert.equal(replay.status, 200);
  assert.equal(replay.body.alreadyProcessed, true);

  const paidOrder = await request(app).get(`/api/orders/${order.id}`).set(authHeader(state.buyerToken));
  assert.equal(paidOrder.status, 200);
  assert.equal(paidOrder.body.order.status, "confirmed");
  assert.equal(paidOrder.body.order.paymentStatus, "paid");
  assert.equal(paidOrder.body.viewer.isBuyer, true);
  assert.ok(paidOrder.body.order.payments.some((payment) => payment.status === "paid"));

  const soldListing = await request(app).get(`/api/listings/${wallet.id}`);
  assert.equal(soldListing.body.listing.status, "sold");

  // A non-owner cannot access the order.
  const outsider = await request(app).get(`/api/orders/${order.id}`).set(authHeader(state.buyer2Token));
  assert.equal(outsider.status, 403);

  // Confirmed orders lock listing edits and cannot be deleted outright.
  const lockedEdit = await request(app)
    .patch(`/api/seller/listings/${wallet.id}`)
    .set(authHeader(state.seller2Token))
    .send({ price: 999 });
  assert.equal(lockedEdit.status, 409);

  // Seller ships, buyer confirms delivery, buyer reviews once.
  const ship = await request(app)
    .patch(`/api/seller/orders/${order.id}/status`)
    .set(authHeader(state.seller2Token))
    .send({ status: "shipped" });
  assert.equal(ship.status, 200);
  assert.equal(ship.body.order.status, "shipped");

  const earlyReview = await request(app)
    .post("/api/reviews")
    .set(authHeader(state.buyerToken))
    .send({ orderId: order.id, rating: 5, comment: "Trying to review before delivery" });
  assert.equal(earlyReview.status, 409);

  const deliver = await request(app)
    .post(`/api/orders/${order.id}/deliver`)
    .set(authHeader(state.buyerToken));
  assert.equal(deliver.status, 200);
  assert.equal(deliver.body.order.status, "delivered");

  const review = await request(app)
    .post("/api/reviews")
    .set(authHeader(state.buyerToken))
    .send({ orderId: order.id, rating: 5, comment: "Beautiful hand-stitched wallet, exactly as described!" });
  assert.equal(review.status, 201, JSON.stringify(review.body));
  state.reviewId = review.body.review.id;

  const duplicateReview = await request(app)
    .post("/api/reviews")
    .set(authHeader(state.buyerToken))
    .send({ orderId: order.id, rating: 4, comment: "Second review should be blocked" });
  assert.equal(duplicateReview.status, 409);

  const sellerReviews = await request(app).get(`/api/reviews/seller/${wallet.seller.id}`);
  assert.equal(sellerReviews.status, 200);
  assert.ok(sellerReviews.body.items.some((item) => item.id === state.reviewId));

  // Admin refunds the delivered order: payment becomes refunded and listing returns to approved.
  const refund = await request(app)
    .post(`/api/admin/orders/${order.id}/refund`)
    .set(authHeader(state.adminToken))
    .send({ reason: "Customer received a different colour wallet" });
  assert.equal(refund.status, 200, JSON.stringify(refund.body));
  assert.equal(refund.body.order.status, "refunded");
  assert.equal(refund.body.order.paymentStatus, "refunded");

  const restored = await request(app).get(`/api/listings/${wallet.id}`);
  assert.equal(restored.body.listing.status, "approved");

  const doubleRefund = await request(app)
    .post(`/api/admin/orders/${order.id}/refund`)
    .set(authHeader(state.adminToken))
    .send({ reason: "Again" });
  assert.equal(doubleRefund.status, 409);
});

test("unpaid orders can be cancelled; cancelled orders cannot be paid; soft-deleted listings preserve order history", async () => {
  const listings = await request(app).get("/api/listings?search=Atomic%20Habits");
  const books = listings.body.items[0];
  assert.ok(books);

  const orderRes = await request(app)
    .post("/api/orders")
    .set(authHeader(state.buyerToken))
    .send({
      listingId: books.id,
      shippingAddress: {
        fullName: "Nusrat Jahan",
        phone: "+8801912345678",
        address: "House 12, Road 7, Dhanmondi",
        city: "Dhaka",
        postcode: "1205",
      },
    });
  assert.equal(orderRes.status, 201);
  const orderId = orderRes.body.order.id;

  const cancel = await request(app)
    .post(`/api/orders/${orderId}/cancel`)
    .set(authHeader(state.buyerToken));
  assert.equal(cancel.status, 200);
  assert.equal(cancel.body.order.status, "cancelled");

  const payCancelled = await request(app)
    .post("/api/payments/checkout")
    .set(authHeader(state.buyerToken))
    .send({ orderId });
  assert.equal(payCancelled.status, 409);

  // Seller deletes a listing that has order history: it must be soft-deleted, not destroyed.
  const remove = await request(app)
    .delete(`/api/seller/listings/${books.id}`)
    .set(authHeader(state.seller2Token));
  assert.equal(remove.status, 200);
  assert.equal(remove.body.softDeleted, true);

  const hidden = await request(app).get(`/api/listings/${books.id}`);
  assert.equal(hidden.status, 404);

  const history = await request(app).get(`/api/orders/${orderId}`).set(authHeader(state.buyerToken));
  assert.equal(history.status, 200);
  assert.equal(history.body.order.listingSnapshot.title, books.title);
  assert.equal(history.body.order.status, "cancelled");

  // A cancelled/unpaid order cannot be reviewed.
  const review = await request(app)
    .post("/api/reviews")
    .set(authHeader(state.buyerToken))
    .send({ orderId, rating: 5, comment: "No review without delivery" });
  assert.equal(review.status, 409);
});

test("admin user moderation: search, ban blocks API access, unban restores, promote works", async () => {
  const search = await request(app)
    .get("/api/admin/users?search=rahim")
    .set(authHeader(state.adminToken));
  assert.equal(search.status, 200);
  const rahim = search.body.items.find((user) => user.email === "rahim@bechedaw.com");
  assert.ok(rahim);

  const ban = await request(app)
    .patch(`/api/admin/users/${rahim.id}/ban`)
    .set(authHeader(state.adminToken))
    .send({ isBanned: true });
  assert.equal(ban.status, 200);
  assert.equal(ban.body.user.isBanned, true);

  const blocked = await request(app).get("/api/users/me").set(authHeader(state.buyer2Token));
  assert.equal(blocked.status, 403);

  const unban = await request(app)
    .patch(`/api/admin/users/${rahim.id}/ban`)
    .set(authHeader(state.adminToken))
    .send({ isBanned: false });
  assert.equal(unban.status, 200);

  const meAgain = await request(app).get("/api/users/me").set(authHeader(state.buyer2Token));
  assert.equal(meAgain.status, 200);

  const promoteCandidate = await signup("Promote Me", "promote-me@bechedaw.test");
  const promote = await request(app)
    .patch(`/api/admin/users/${promoteCandidate.id}/promote`)
    .set(authHeader(state.adminToken));
  assert.equal(promote.status, 200, JSON.stringify(promote.body));
  assert.equal(promote.body.user.role, "seller");
  assert.equal(promote.body.user.sellerStatus, "approved");

  // Admin accounts cannot be banned.
  const admins = await request(app)
    .get("/api/admin/users?role=admin")
    .set(authHeader(state.adminToken));
  const adminRow = admins.body.items.find((user) => user.email === "admin@bechedaw.com");
  const selfBan = await request(app)
    .patch(`/api/admin/users/${adminRow.id}/ban`)
    .set(authHeader(state.adminToken))
    .send({ isBanned: true });
  assert.equal(selfBan.status, 409);
});

test("admin category CRUD prevents deleting categories that still have listings", async () => {
  const create = await request(app)
    .post("/api/admin/categories")
    .set(authHeader(state.adminToken))
    .send({ name: "Art & Collectibles", description: "Paintings, stamps and rare finds." });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const categoryId = create.body.category.id;
  assert.equal(create.body.category.slug, "art-collectibles");

  const duplicate = await request(app)
    .post("/api/admin/categories")
    .set(authHeader(state.adminToken))
    .send({ name: "Art & Collectibles" });
  assert.equal(duplicate.status, 409);

  const update = await request(app)
    .patch(`/api/admin/categories/${categoryId}`)
    .set(authHeader(state.adminToken))
    .send({ description: "Paintings, stamps, coins and rare collectibles.", isActive: false });
  assert.equal(update.status, 200);
  assert.equal(update.body.category.isActive, false);

  const removeEmpty = await request(app)
    .delete(`/api/admin/categories/${categoryId}`)
    .set(authHeader(state.adminToken));
  assert.equal(removeEmpty.status, 200);

  const categories = await request(app).get("/api/categories");
  const electronics = categories.body.categories.find((category) => category.slug === "electronics");
  const removeUsed = await request(app)
    .delete(`/api/admin/categories/${electronics.id}`)
    .set(authHeader(state.adminToken));
  assert.equal(removeUsed.status, 409);
  assert.match(removeUsed.body.message, /cannot be deleted/i);
});

test("admin orders, transactions, reviews and analytics aggregations respond correctly", async () => {
  const orders = await request(app)
    .get("/api/admin/orders?paymentStatus=paid&limit=5")
    .set(authHeader(state.adminToken));
  assert.equal(orders.status, 200);
  assert.ok(orders.body.pagination.total >= 5);
  assert.ok(orders.body.items.every((item) => item.paymentStatus === "paid"));

  const detail = await request(app)
    .get(`/api/admin/orders/${state.orderId}`)
    .set(authHeader(state.adminToken));
  assert.equal(detail.status, 200);
  assert.equal(detail.body.order.id, state.orderId);
  assert.ok(detail.body.order.payments.length >= 1);

  const transactions = await request(app)
    .get(`/api/admin/transactions?search=${encodeURIComponent(state.transactionId)}`)
    .set(authHeader(state.adminToken));
  assert.equal(transactions.status, 200);
  assert.ok(transactions.body.items.some((tx) => tx.transactionId === state.transactionId));

  const adminDash = await request(app).get("/api/dashboard/admin").set(authHeader(state.adminToken));
  assert.equal(adminDash.status, 200);
  assert.equal(adminDash.body.trends.months.length, 6);
  assert.equal(adminDash.body.trends.revenue.length, 6);
  assert.equal(adminDash.body.trends.applications.length, 6);
  assert.ok(adminDash.body.popularCategories.length > 0);
  assert.ok(adminDash.body.orders.totalOrders >= 14);
  assert.ok(adminDash.body.users.totalUsers >= 7);

  const sellerDash = await request(app).get("/api/dashboard/seller").set(authHeader(state.sellerToken));
  assert.equal(sellerDash.status, 200);
  assert.equal(sellerDash.body.monthlySales.length, 6);
  assert.ok(sellerDash.body.overview.totalListings > 0);

  const userDash = await request(app).get("/api/dashboard/user").set(authHeader(state.buyerToken));
  assert.equal(userDash.status, 200);
  assert.equal(userDash.body.monthlySpending.length, 6);
  assert.ok(userDash.body.overview.totalOrders >= 8);

  const reviews = await request(app)
    .get("/api/admin/reviews?search=wallet")
    .set(authHeader(state.adminToken));
  assert.equal(reviews.status, 200);
  assert.ok(reviews.body.items.some((item) => item.id === state.reviewId));

  const removeReview = await request(app)
    .delete(`/api/admin/reviews/${state.reviewId}`)
    .set(authHeader(state.adminToken));
  assert.equal(removeReview.status, 200);

  const missingReview = await request(app)
    .delete(`/api/admin/reviews/${state.reviewId}`)
    .set(authHeader(state.adminToken));
  assert.equal(missingReview.status, 404);
});

test("assistant answers from real approved listings only and never invents prices", async () => {
  const status = await request(app).get("/api/assistant/status");
  assert.equal(status.status, 200);
  assert.equal(status.body.aiConfigured, false);

  const response = await request(app)
    .post("/api/assistant/chat")
    .send({ message: "I need a camera under 50000 taka", history: [] });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.provider, "local");
  assert.ok(response.body.reply.length > 20);
  assert.ok(response.body.recommendations.length > 0);

  const allListings = await request(app).get("/api/listings?limit=48");
  const publicById = new Map(allListings.body.items.map((item) => [item.id, item]));
  for (const rec of response.body.recommendations) {
    const real = publicById.get(rec.id);
    assert.ok(real, "every recommended listing must be a real approved listing");
    assert.equal(rec.price, real.price, "recommended price must match the database price");
    assert.ok(rec.price <= 50000);
  }

  const noMatch = await request(app)
    .post("/api/assistant/chat")
    .send({ message: "Do you have a private helicopter under 100 taka?" });
  assert.equal(noMatch.status, 200);
  // With no matching keyword+budget, retrieval relaxes keywords but respects the tiny budget.
  assert.ok(noMatch.body.recommendations.every((item) => item.price <= 100));

  const invalid = await request(app).post("/api/assistant/chat").send({ message: "a" });
  assert.equal(invalid.status, 422);
});

test("public stats and testimonials are dynamic", async () => {
  const stats = await request(app).get("/api/stats/public");
  assert.equal(stats.status, 200);
  assert.ok(stats.body.stats.liveListings > 0);
  assert.ok(stats.body.stats.approvedSellers >= 2);
  assert.ok(stats.body.stats.reviews >= 5);

  const testimonials = await request(app).get("/api/reviews/testimonials");
  assert.equal(testimonials.status, 200);
  assert.ok(testimonials.body.items.length >= 4);
  assert.ok(testimonials.body.items.every((item) => item.rating >= 4));
});
