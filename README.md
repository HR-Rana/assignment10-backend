# Bechedaw.com - Backend API (`bechedaw-server`)

Express 5 + MongoDB (Mongoose) + BetterAuth API for the **Bechedaw.com** community buy & sell marketplace.

This is a **plain, long-running Node.js server** (`node index.js`). There is no serverless handler, no Vercel configuration and no `vercel.json` here. All application data lives in the MongoDB database configured through `MONGODB_URI` in `backend/.env`.

---

## 1. Project structure

```text
backend/
├── index.js                  # Entry point: connect DB -> optional seed -> app.listen()
├── package.json
├── render.yaml               # Render.com Blueprint (optional deployment)
├── scripts/
│   └── check.js              # Syntax check for every server file (npm run build)
├── tests/
│   └── api.test.js           # 14 end-to-end API tests (mongodb-memory-server + supertest)
└── api/
    └── src/                  # ALL API source lives here
        ├── app.js            # Express app (security, CORS, BetterAuth mount, routes, errors)
        ├── auth.js           # BetterAuth config + JWT verification + role guards
        ├── config.js         # Loads backend/.env, exports env + DB connection helpers
        ├── constants.js      # Roles, statuses, conditions, notification types, slugify
        ├── models.js         # Mongoose models (8 collections)
        ├── schemas.js        # Zod request validation schemas
        ├── utils.js          # ApiError, asyncHandler, validate(), serializers, notify, uploads
        ├── routes/           # Express routers (one file per area)
        │   ├── index.js      # Mounts every router under /api
        │   ├── users.js
        │   ├── seller.js
        │   ├── categories.js
        │   ├── listings.js
        │   ├── orders.js
        │   ├── payments.js
        │   ├── reviews.js
        │   ├── notifications.js
        │   ├── dashboard.js
        │   ├── admin.js
        │   └── assistant.js
        ├── services/         # Business logic / database work
        │   ├── users.js
        │   ├── seller.js
        │   ├── categories.js
        │   ├── listings.js
        │   ├── orders.js
        │   ├── payments.js
        │   ├── reviews.js
        │   ├── notifications.js
        │   ├── dashboard.js
        │   ├── adminUsers.js
        │   ├── adminListings.js
        │   ├── adminOrders.js
        │   └── assistant.js
        ├── seed.js           # Demo data seeder (safe: only-if-empty by default)
        └── run-seed.js       # `npm run seed` entry point
```

Rule of thumb: everything API-related stays under `api/src/`; entry point, scripts and tests live at their own top-level places.

---

## 2. Collections

| Collection | Model | Purpose |
|---|---|---|
| `users` | `User` | BetterAuth identity + app profile (`role`, `sellerStatus`, `wishlist`, business info, rating) |
| `categories` | `Category` | Marketplace categories (name, slug, icon, isActive) |
| `listings` | `Listing` | Items for sale (pending → approved / rejected / sold) |
| `orders` | `Order` | Buyer orders with listing snapshot, shipping address and status history |
| `payments` | `Payment` | Payment attempts (mock or SSLCommerz) with gateway response |
| `reviews` | `Review` | One review per delivered, paid order |
| `sellerApplications` | `SellerApplication` | Become-a-seller applications with NID/document |
| `notifications` | `Notification` | In-app notifications |

BetterAuth also keeps its own `session`, `account` and `verification` collections in the same database.

---

## 3. Authentication & access control

- **BetterAuth** handles signup, sign-in, sign-out and sessions at `/api/auth/*` (mounted before `express.json()`).
- The BetterAuth **JWT plugin** exposes short-lived (1 hour) tokens at `GET /api/auth/token`. The frontend sends them as `Authorization: Bearer <token>`.
- `requireAuth` verifies the token and loads the user fresh from MongoDB, so bans take effect immediately.
- `requireApprovedSeller` = `role: "seller"` **and** `sellerStatus: "approved"`.
- `requireAdmin` = `role: "admin"`.
- Privileged fields (`role`, `sellerStatus`, `isBanned`, `businessName`, `businessDescription`) are `input: false` in BetterAuth, so users can never escalate through signup payloads.

---

## 4. API overview (all under `/api`)

### Health
| Method | Path | Access |
|---|---|---|
| GET | `/health` | Public |
| GET | `/stats/public` | Public homepage stats |

### Users
| Method | Path | Access |
|---|---|---|
| GET | `/users/me` | Auth |
| PATCH | `/users/me` | Auth (business fields: approved sellers only) |
| POST | `/users/seller-intent` | Auth ("Register as Seller" account upgrade) |
| GET | `/users/wishlist` | Auth |
| POST | `/users/wishlist/:id` | Auth |
| DELETE | `/users/wishlist/:id` | Auth |

### Categories
| Method | Path | Access |
|---|---|---|
| GET | `/categories` | Public |
| GET | `/categories/:slug` | Public |
| GET/POST | `/admin/categories` | Admin |
| PATCH/DELETE | `/admin/categories/:id` | Admin |

### Listings
| Method | Path | Access |
|---|---|---|
| GET | `/listings` | Public (search, category, condition, location, minPrice, maxPrice, featured, sort, page, limit) |
| GET | `/listings/meta` | Public (filter options) |
| GET | `/listings/:id` | Public (increments views, returns related + seller reviews + wishlist state) |
| GET | `/seller/listings` | Approved seller |
| POST | `/seller/listings` | Approved seller (multipart `images`, or `images` data URLs) |
| GET | `/seller/listings/:id` | Approved seller |
| PATCH | `/seller/listings/:id` | Approved seller (re-submits for approval) |
| DELETE | `/seller/listings/:id` | Approved seller (soft delete if orders exist) |

### Seller onboarding & sales
| Method | Path | Access |
|---|---|---|
| POST | `/seller/apply` | Auth (multipart `document` or `nidOrDocument`) |
| GET | `/seller/application` | Auth |
| GET | `/seller/orders` | Approved seller |
| PATCH | `/seller/orders/:id/status` | Approved seller (`shipped` / `delivered` on paid orders) |

### Orders
| Method | Path | Access |
|---|---|---|
| POST | `/orders` | Auth (DB-priced; resumes existing unpaid order) |
| GET | `/orders/mine` | Auth |
| GET | `/orders/:id` | Buyer, seller or admin |
| POST | `/orders/:id/cancel` | Buyer (unpaid pending only) |
| POST | `/orders/:id/deliver` | Buyer (after seller ships) |

### Payments
| Method | Path | Access |
|---|---|---|
| POST | `/payments/checkout` | Auth (buyer's own order) |
| GET | `/payments/mock/:transactionId` | Auth (owner, mock mode only) |
| POST | `/payments/mock/:transactionId/confirm` | Auth (owner, mock mode only) |
| POST | `/payments/mock/:transactionId/cancel` | Auth (owner, mock mode only) |
| POST | `/payments/sslcommerz/success\|fail\|cancel\|ipn` | SSLCommerz callbacks |

### Reviews
| Method | Path | Access |
|---|---|---|
| POST | `/reviews` | Buyer of a delivered, paid order (one per order) |
| GET | `/reviews/mine` | Auth |
| GET | `/reviews/seller/:sellerId` | Public |
| GET | `/reviews/testimonials` | Public |

### Notifications
| Method | Path | Access |
|---|---|---|
| GET | `/notifications` | Auth |
| PATCH | `/notifications/read-all` | Auth |
| PATCH | `/notifications/:id/read` | Auth |
| DELETE | `/notifications/:id` | Auth |
| GET | `/dashboard/user` | Auth |
| GET | `/dashboard/seller` | Approved seller |
| GET | `/dashboard/admin` | Admin |

### Admin
| Method | Path | Access |
|---|---|---|
| GET | `/admin/users`, `/admin/users/:id` | Admin |
| PATCH | `/admin/users/:id/ban`, `/admin/users/:id/promote` | Admin |
| GET | `/admin/sellers`, `/admin/sellers/:id` | Admin |
| PATCH | `/admin/seller-applications/:id` | Admin (approve / reject) |
| GET | `/admin/listings` | Admin |
| PATCH | `/admin/listings/:id/approve`, `.../reject`, `.../feature` | Admin |
| DELETE | `/admin/listings/:id` | Admin (soft delete) |
| GET | `/admin/orders`, `/admin/orders/:id`, `/admin/transactions` | Admin |
| POST | `/admin/orders/:id/refund` | Admin |
| GET | `/admin/reviews`, DELETE `/admin/reviews/:id` | Admin |

### AI Assistant
| Method | Path | Access |
|---|---|---|
| GET | `/assistant/status` | Public |
| POST | `/assistant/chat` | Public (rate-limited, grounded in real approved listings) |

Errors always use `{ "success": false, "message": "...", "errors"?: [{ "field", "message" }] }`.

---

## 5. Environment variables (`backend/.env`)

`.env` is local-only and is never committed. Create `backend/.env` with:

```dotenv
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster-host>/bechedaw?retryWrites=true&w=majority
CLIENT_URL=http://localhost:3000
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=<random-long-secret>
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000
SERVER_URL=http://localhost:5000
PAYMENT_MODE=mock
SSLCOMMERZ_STORE_ID=
SSLCOMMERZ_STORE_PASSWORD=
SSLCOMMERZ_IS_LIVE=false
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
ADMIN_EMAIL=admin@bechedaw.com
ADMIN_PASSWORD=Admin@12345
SEED_DEMO_PASSWORD=Demo@12345
```

- `PAYMENT_MODE`: `mock` (local development only) or `sslcommerz` (requires store id/password).
- `GEMINI_API_KEY`: leave empty to use the built-in local fallback assistant.
- `NODE_ENV=production` requires `MONGODB_URI` and `BETTER_AUTH_SECRET`.

---

## 6. Running locally

```bash
npm install
npm run dev          # node index.js -> http://localhost:5000
```

On startup the server connects to MongoDB, and in non-production runs an **only-if-empty** seed (existing data is never overwritten). To seed manually:

```bash
npm run seed         # node api/src/run-seed.js
```

### Seeded demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@bechedaw.com` | `Admin@12345` |
| Buyer | `buyer@bechedaw.com` | `Demo@12345` |
| Second buyer | `rahim@bechedaw.com` | `Demo@12345` |
| Seller | `seller@bechedaw.com` | `Demo@12345` |
| Second seller | `seller2@bechedaw.com` | `Demo@12345` |
| Applicant buyer | `applicant@bechedaw.com` | `Demo@12345` |

Seeded data: 8 categories, 42 listings (27 live/approved), orders, payments, reviews, seller applications and notifications.

---

## 7. Checks & tests

```bash
npm run build        # syntax-check index.js + every api/src/**/*.js file
npm test             # 14 integration tests against in-memory MongoDB
```

The test suite covers health/auth guards, listing search/filter/sort, listing detail, seller onboarding, seller listing CRUD, the full order → mock payment → ship/deliver → review → refund flow, cancellation/soft delete, admin moderation (users, categories, listings, sellers), analytics/trends, the AI assistant, and public stats/testimonials.

---

## 8. Payments

- **Mock mode** (`PAYMENT_MODE=mock` and `NODE_ENV !== "production"`): checkout returns a local mock gateway URL; confirm/cancel are owner-only and verified server-side. Mock mode is always disabled in production.
- **SSLCommerz** (`PAYMENT_MODE=sslcommerz`): checkout creates a hosted session, callbacks/IPN re-validate the transaction with SSLCommerz's validator API and check transaction id, amount, currency, order binding and risk level before finalizing.
- Finalization is idempotent and race-safe: duplicate payments for an already-paid order and double-sale payments are marked `refunded` and flagged for admin follow-up.
- Amounts always come from the listing/order stored in MongoDB, never from the client request body.

---

## 9. Deployment

Deploy as a normal Node web service (Render Blueprint in `render.yaml`, Railway, VPS, etc.):

- Build: `npm ci --omit=dev` (or `npm install`)
- Start: `npm start` (`node index.js`)
- Health check: `GET /api/health`
- Set the environment variables from section 5 in the host dashboard, with `NODE_ENV=production`, `PAYMENT_MODE=sslcommerz`, and production `CLIENT_URL` / `BETTER_AUTH_URL` / `BETTER_AUTH_TRUSTED_ORIGINS` / `SERVER_URL`.
- The database is MongoDB Atlas (or any MongoDB) via `MONGODB_URI`.

The backend is **not** meant for Vercel's serverless functions; the Next.js frontend is deployed separately and proxies `/api/*` to this server.
