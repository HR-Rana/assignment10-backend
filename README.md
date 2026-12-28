# Bechedaw.com — Backend API (`bechedaw-server`)

**Bechedaw.com** (বেচে দাও — “sell it”) is a community buy & sell marketplace for Bangladesh where verified sellers list pre-loved and new items, buyers pay through a server-verified checkout, and admins moderate users, listings, orders, payments and reviews.

This repository contains the **Express.js + MongoDB REST API** that powers the platform. The Next.js frontend lives in a separate repository: [`HR-Rana/assignment10-frontend`](https://github.com/HR-Rana/assignment10-frontend).

| | |
|---|---|
| **Project** | Bechedaw.com — Community Buy & Sell Marketplace |
| **Backend repo** | https://github.com/HR-Rana/assignment10-backend |
| **Frontend repo** | https://github.com/HR-Rana/assignment10-frontend |
| **Live API URL** | _Not deployed yet — placeholder: `https://bechedaw-api.onrender.com` (replace after deploying with `render.yaml`)_ |
| **Live site URL** | _See the frontend README / root README_ |
| **Runtime** | Node.js 20+ (tested on Node 26), JavaScript ESM (`"type": "module"`) — no TypeScript |

---

## 1. Purpose

Bechedaw needs a trustworthy backend that enforces every business rule, no matter what the browser sends:

- **BetterAuth** (email + password) with the MongoDB adapter, custom JWT plugin (EdDSA) and **role-based access control** (`user`, `seller`, `admin`).
- **Seller onboarding**: a buyer applies with business details + a verification document; an admin approves or rejects. Only approved sellers can create listings.
- **Moderation**: new and edited listings stay `pending` until an admin approves them. Admins can reject with a reason, feature approved listings, and soft-remove policy violations.
- **Orders & payments**: checkout prices come from the database, payments are verified server-side (SSLCommerz), duplicate/failed payments are contained and only paid orders can be shipped.
- **Reviews & trust**: only buyers of delivered orders can review once; seller ratings are recomputed with aggregation pipelines.
- **Analytics**: every dashboard number (buyer, seller, admin) comes from MongoDB aggregation pipelines.
- **AI shopping assistant**: Gemini is called **only** from this backend, grounded on real listings fetched from MongoDB, with a deterministic local fallback.

---

## 2. Tech stack & npm packages

| Package | Why it is used |
|---|---|
| `express` (v5) | HTTP server, routing, middleware |
| `mongoose` + `mongodb` | Schemas, validation and aggregation pipelines for MongoDB |
| `better-auth` + `@better-auth/mongo-adapter` | Sign-up / sign-in, sessions, JWT plugin (EdDSA + JWKS) |
| `jose` | Verifies BetterAuth-issued JWTs in Express middleware using the JWKS |
| `zod` | Request validation (body, query, params) with field-level errors |
| `multer` | Memory uploads (listing photos, seller documents) stored as data URLs |
| `cors`, `helmet`, `compression`, `morgan`, `cookie-parser` | Security headers, CORS for the client origin, logging |
| `express-rate-limit` | Rate limits on auth and assistant endpoints |
| `dotenv` | `.env` loading |
| `@google/genai` | Server-side Gemini calls for **Bechedaw Assistant** |
| `mongodb-memory-server` (dev) | Zero-config local MongoDB for development and tests |
| `supertest` (dev) | Integration tests against the real Express app |

Client-side packages (Next.js, Tailwind, DaisyUI, Motion, Recharts, BetterAuth React client, `lucide-react`, `sonner`, `react-hook-form`, `zod`) are listed in the frontend repository README.

---

## 3. Collections (8)

| Collection | Model | Notes |
|---|---|---|
| `users` | `User.js` | BetterAuth-managed accounts (ObjectId `_id`), `role`, `sellerStatus`, `isBanned`, business profile, `wishlist`, rating counters. Privileged fields (`role`, `sellerStatus`, `isBanned`, business fields) are `input: false` so clients cannot self-assign them. Passwords live in BetterAuth's `account` collection. |
| `categories` | `Category.js` | Name, unique slug, description, image (URL / data URL), `isActive`. |
| `listings` | `Listing.js` | Title, description, price, `categoryId`, `sellerId`, `condition` (`new`, `like-new`, `used`, `refurbished`), location, `images[]`, `status` (`pending`, `approved`, `rejected`, `sold`), `isFeatured`, `isDeleted` (soft delete), `views`, `rejectionReason`. |
| `orders` | `Order.js` | `buyerId`, `sellerId`, `listingId`, `amount`, `shippingAddress`, `listingSnapshot`, `status` (`pending`, `confirmed`, `shipped`, `delivered`, `cancelled`, `refunded`), `paymentStatus` (`unpaid`, `paid`, `failed`, `refunded`), `statusHistory[]` (`status`, `at`, `by`, `note`), `notes`. |
| `payments` | `Payment.js` | Unique `transactionId`, `orderId`, `amount`, `method`, `status` (`pending`, `paid`, `failed`, `refunded`), `paidAt`, `refundedAt`, `gatewayResponse`. |
| `reviews` | `Review.js` | One review per delivered order, `rating` 1–5, `comment`, reviewer/seller/listing/order references. |
| `sellerApplications` | `SellerApplication.js` | `userId`, `businessName`, `businessDescription`, `nidOrDocument` (image/PDF data URL), `status` (`pending`, `approved`, `rejected`), `rejectionReason`, review metadata. |
| `notifications` | `Notification.js` | Per-user in-app notifications (`type`, `title`, `message`, `link`, `isRead`) created by `notifyUser()` for every important state change. |

---

## 4. Authentication & RBAC

1. BetterAuth is mounted at **`/api/auth/*`** *before* `express.json()` so it can read the raw request stream.
2. On sign-up, the client sends only `name`, `email`, `password` and an intent. Intent is applied through `POST /api/users/seller-intent`:
   - **Buy** → `role: "user"`.
   - **Sell** → `role: "seller"`, `sellerStatus: "pending"`. The account can browse and buy immediately but must submit a seller application before listing.
3. The client obtains a short-lived **JWT** from `GET /api/auth/token` (BetterAuth JWT plugin, EdDSA, issuer & audience = `BETTER_AUTH_URL`, which is the public client origin so browser calls stay same-origin through Next.js rewrites).
4. Every protected Express route uses `Authorization: Bearer <jwt>`. Middleware verifies the signature with `jose` against BetterAuth's JWKS (fetched directly or via `JWKS_URL`), then **loads the user fresh from MongoDB** on each request.
5. Guards:
   - `requireAuth` — valid, existing and **not banned** user.
   - `requireRole("seller")` — role check.
   - `requireApprovedSeller` — `role === "seller" && sellerStatus === "approved"`.
   - `requireAdmin` — `role === "admin"` (loaded from DB, never trusted from the token claims alone).
6. Banned users are rejected on every request; the client signs them out automatically.

---

## 5. API overview

Base URL locally: `http://localhost:5000/api`

### Auth & profile
| Method | Path | Access | Description |
|---|---|---|---|
| `*` | `/auth/*` | public | BetterAuth handlers (sign-up, sign-in, session, token, JWKS) |
| `GET` | `/users/me` | auth | Current user profile (includes `wishlist`) |
| `PATCH` | `/users/me` | auth | Update name, phone, address, `profileImage`; approved sellers can update `businessName` / `businessDescription` |
| `POST` | `/users/seller-intent` | auth | Sets role at sign-up (`buy` → user, `sell` → seller pending) |
| `GET` | `/users/wishlist` | auth | Populated wishlist listings |
| `POST` / `DELETE` | `/users/wishlist/:listingId` | auth | Add / remove a listing from the wishlist |

### Public marketplace
| Method | Path | Description |
|---|---|---|
| `GET` | `/categories`, `/categories/:slug` | Active categories with live listing counts |
| `GET` | `/listings` | Search by title/description, filter by `category`, `minPrice`, `maxPrice`, `condition`, `location`; sort `newest`, `price_asc`, `price_desc`, `popular` (views); paginated (default page size keeps results multi-page) |
| `GET` | `/listings/meta` | Categories + distinct locations for filter UIs |
| `GET` | `/listings/:id` | Listing detail (increments views for non-owners) |
| `GET` | `/stats/public` | Trust-strip counters for the homepage |
| `GET` | `/reviews/listing/:listingId` | Reviews for a listing |

### Seller onboarding & selling
| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/seller/application` | auth | Latest application + seller status |
| `POST` | `/seller/apply` | auth | Multipart application (`businessName`, `businessDescription`, `document` file **or** `nidOrDocument` string). Re-uses/updates a rejected application; `409` if approved or already pending |
| `POST` | `/seller/listings` | approved seller | Create listing (multipart, 1–5 images ≤ 3 MB) → `pending` |
| `GET` | `/seller/listings` | approved seller | Own listings (`search`, `status`, `sort`, `page`, `limit`) |
| `GET` | `/seller/listings/:id` | approved seller | Own listing for editing |
| `PATCH` | `/seller/listings/:id` | approved seller | Edit listing (re-submits for approval, clears featured). Blocked for sold listings and listings locked by confirmed orders |
| `DELETE` | `/seller/listings/:id` | approved seller | Hard-deletes when no orders exist, otherwise **soft-deletes** (`isDeleted: true`) so historical orders stay intact |
| `GET` | `/seller/orders` | approved seller | Sales list (`status`, `paymentStatus`, paginated) |
| `PATCH` | `/seller/orders/:id/status` | approved seller | `shipped` / `delivered` (paid orders only, optional note) |

### Orders, payments, reviews
| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/orders` | auth | Create order for an approved listing. **Amount is read from the listing in MongoDB**; listing snapshot stored |
| `GET` | `/orders/mine` | auth | Buyer orders (`status`, `paymentStatus`, paginated) with `hasReview` |
| `GET` | `/orders/:id` | buyer / seller / admin | Order detail with timeline, payments, review and `viewer` flags |
| `POST` | `/orders/:id/cancel` | buyer | Cancel only while `pending` and `unpaid` |
| `POST` | `/orders/:id/deliver` | buyer | Buyer confirms delivery when order is `shipped` |
| `POST` | `/payments/checkout` | buyer | Creates (or reuses) a pending payment with a unique transaction ID + gateway URL |
| `GET` / `POST` | `/payments/mock/:transactionId` and `/confirm` / `/cancel` | buyer | Local **mock** gateway (disabled in production) |
| `POST` | `/payments/sslcommerz/ipn` | public (verified) | SSLCommerz IPN listener → server-side verification |
| `GET` | `/payments/sslcommerz/success`, `/fail`, `/cancel` | public | Browser return URLs; success is **re-verified server-side** with SSLCommerz `val_id` before marking paid |
| `POST` | `/reviews` | buyer | Review a delivered order once (`rating` 1–5, `comment` 3–1000) |
| `GET` | `/reviews/mine` | auth | Reviews written by the current user |

**Payment safety rules implemented in the backend**

- Amount always comes from the `Order` document, never from the client or the gateway redirect.
- One active payment per order; repeated checkout attempts while a payment is `pending`/`paid` are rejected or reuse the pending transaction — no duplicate charges.
- Cancelled or non-pending/unpaid orders cannot start payment.
- Status changes are atomic (`findOneAndUpdate` guards) so an IPN and a browser success callback cannot double-apply.
- Mock mode (`PAYMENT_MODE=mock`) is only allowed when `NODE_ENV !== "production"`; production falls back to SSLCommerz only.

### Notifications, dashboards & analytics
| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/notifications` | auth | Paginated notifications + `unreadCount` |
| `PATCH` | `/notifications/:id/read`, `/notifications/read-all` | auth | Mark read |
| `DELETE` | `/notifications/:id` | auth | Delete one |
| `GET` | `/dashboard/user` | auth | Buyer overview: totals, status breakdown, monthly spending, recent orders/reviews |
| `GET` | `/dashboard/seller` | approved seller | Seller overview: listings, views, revenue, monthly sales, top listings, recent orders, pipeline |
| `GET` | `/dashboard/admin` | admin | Platform overview: users, listings, orders, payments, applications, popular categories and 6-month trends |

All three dashboards are built with **MongoDB aggregation pipelines** (`$facet`, `$lookup`, `$group`, `$cond`, `$dateToString`, …) in `src/modules/dashboard/dashboard.service.js` - no in-memory aggregation over loaded documents.

### Admin
| Method | Path | Description |
|---|---|---|
| `GET` | `/admin/users` | Search / filter (`role`, `sellerStatus`, `banned`) + pagination with order/listing aggregates |
| `GET` | `/admin/users/:id` | Account detail with orders, listings, applications and reviews |
| `PATCH` | `/admin/users/:id/ban` | Ban / unban (`{ isBanned }`) — admins and self are protected |
| `PATCH` | `/admin/users/:id/promote` | Promote a buyer straight to approved seller |
| `GET` | `/admin/sellers` | Seller accounts + applications (`status`, `search`) with sales/listing stats and document |
| `GET` | `/admin/sellers/:id` | One seller with listings and sales |
| `PATCH` | `/admin/seller-applications/:id` | Approve or reject (`{ status, rejectionReason? }`); rejection returns the account to `user` and notifies the applicant |
| `GET` | `/admin/listings` | All listings with filters (`search`, `category`, `condition`, `status`, `featured`, `includeDeleted`, `sellerId`, `sort`) |
| `PATCH` | `/admin/listings/:id/approve` | Publish a pending/rejected listing |
| `PATCH` | `/admin/listings/:id/reject` | Reject with `reason` (3–500 chars) |
| `PATCH` | `/admin/listings/:id/feature` | Feature / unfeature an approved listing |
| `DELETE` | `/admin/listings/:id` | Soft-remove (preserves order history) |
| `GET` | `/admin/categories` | All categories with live + total listing counts |
| `POST` / `PATCH` / `DELETE` | `/admin/categories(/:id)` | Category CRUD. **Delete is blocked with `409` when any listing references the category** — deactivate instead |
| `GET` | `/admin/orders` | All orders (`search`, `status`, `paymentStatus`, `dateFrom`, `dateTo`) |
| `GET` | `/admin/orders/:id` | Full order detail with gateway responses and review |
| `POST` | `/admin/orders/:id/refund` | Refund a **paid** order (optional `reason`), marks payments refunded, restores listing when no other paid order exists, notifies buyer + seller |
| `GET` | `/admin/transactions` | Payment records (`search`, `status`, `method`) with filtered totals |
| `GET` | `/admin/reviews` | Review moderation list (`search`, `rating`) |
| `DELETE` | `/admin/reviews/:id` | Delete an abusive review and recompute seller rating |

### AI Assistant — Bechedaw Assistant
| Method | Path | Description |
|---|---|---|
| `GET` | `/assistant/status` | `{ configured }` — whether a Gemini key is present (no keys are ever exposed) |
| `POST` | `/assistant/chat` | `{ message, history? }` → `{ reply, listings, provider, aiConfigured, warning? }` |

- Gemini (`@google/genai`, `GEMINI_MODEL`, default `gemini-2.5-flash`) is called **only on the server**.
- The server first retrieves **real approved listings** from MongoDB using budget/condition/category keyword heuristics, passes those candidates + safety instructions to Gemini, and expects strict JSON `{ reply, listingIds }`.
- Listing cards returned to the browser are **always re-fetched from the database** by id — the AI can never invent a listing, price or seller.
- Without `GEMINI_API_KEY` the endpoint gracefully returns a deterministic local recommendation with `provider: "local"` so the feature is always demo-able.

---

## 6. Project structure

```
backend/
├─ index.js                  # Express entry: default-exports the app for Vercel (one function); also listens on PORT locally/Render
├─ dev.js                    # Dev entry: uses MONGODB_URI from backend/.env (or falls back to local MongoDB in backend/.mongo-memory) + auto seed
├─ src/
│  ├─ app.js                 # Express app assembly (BetterAuth mounted before express.json, lazy DB connect middleware)
│  ├─ config/                # env, db connection, constants
│  ├─ lib/                   # BetterAuth instance, upload (multer), pagination, notifications, errors
│  ├─ middlewares/           # JWT + RBAC auth, Zod validate, error handler
│  ├─ routes/index.js        # Wires every module router under /api
│  ├─ validators/            # Shared Zod schemas (ObjectId params, phone…)
│  ├─ utils/                 # serializers, slug
│  ├─ seed/                  # Demo seed data + `npm run seed`
│  └─ modules/               # One folder per domain, each with its own files:
│     ├─ users/              # user.{routes,controller,service,model,validation}.js
│     ├─ seller/             # seller application flow (seller.*)
│     ├─ categories/         # category.* + admin-category.routes.js
│     ├─ listings/           # listing.* + seller-listing.{routes,controller}.js
│     ├─ orders/             # order.* + seller-order.routes.js
│     ├─ payments/           # payment.* (SSLCommerz verify + gated mock)
│     ├─ reviews/            # review.*
│     ├─ notifications/      # notification.*
│     ├─ dashboard/          # dashboard.{routes,controller,service}.js
│     ├─ admin/              # admin.routes.js, admin.validation.js, admin-* controllers
│     └─ assistant/          # assistant.* (Gemini only called here, server-side)
├─ tests/api.test.js         # 14 integration tests (node:test + supertest + memory MongoDB)
├─ scripts/build-check.js    # Syntax/import build check
├─ vercel.json               # Forces the Express preset (whole API = one Vercel Function)
└─ render.yaml               # Render.com blueprint
```

> **Vercel note:** all source files live in `src/`, **not** in `api/`. Vercel turns every file under `api/` into a separate Serverless Function, which exceeded the Hobby plan limit of 12 before. Now `index.js` is the single Express entry point, so the whole API deploys as **1 function**.

---

## 7. Running locally

```bash
# from the server repo root
npm install

# Option A — your own MongoDB (Atlas or local) via backend/.env
# create backend/.env with MONGODB_URI and secrets (see section 8)
npm run dev                 # node dev.js — uses MONGODB_URI from backend/.env and seeds when empty
# or seed explicitly first:
npm run seed                # seed demo accounts, categories, listings, orders…

# Option B — zero-config fallback (no MONGODB_URI in backend/.env)
npm run dev:memory          # local MongoDB on port 27099, data persisted in backend/.mongo-memory, auto-seeded
```

Health check: `GET http://localhost:5000/api/health`

> **Database selection:** when `MONGODB_URI` is set in `backend/.env`, `npm run dev` and `npm run dev:memory` connect to that database and never start the local MongoDB. Only when `MONGODB_URI` is empty do they fall back to the local database in `backend/.mongo-memory/mongodb` (gitignored, seeded when empty; delete that folder to reset).

> **Note for Windows dev machines:** `mongodb-memory-server` needs the MongoDB binary in
> `node_modules/.cache/mongodb-memory-server/`. If the binary fails to start due to missing VC++ runtime
> DLLs, copy `vcruntime140.dll`, `vcruntime140_1.dll` and `msvcp140.dll` next to the cached `mongod.exe`.

The Next.js client (separate repo) runs on `http://localhost:3000` and proxies `/api/*` to this server, so BetterAuth cookies stay first-party.

---

## 8. Environment variables

Create `backend/.env` locally (never committed) or set these in the hosting dashboard. Summary:

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | prod | `production` on live deploys (disables mock payments & dev logs) |
| `PORT` | no | API port (default `5000`) |
| `MONGODB_URI` | **yes (prod)** | MongoDB connection string (Atlas) |
| `CLIENT_URL` | prod | Public URL of the Next.js client (CORS origin) |
| `BETTER_AUTH_URL` | prod | JWT issuer/audience — the public client URL (`https://bechedaw.com`) |
| `BETTER_AUTH_SECRET` | **yes (prod)** | Long random secret (≥ 32 chars) |
| `BETTER_AUTH_TRUSTED_ORIGINS` | prod | Comma-separated trusted origins |
| `JWKS_URL` | no | Override for direct JWKS fetching (default: `${BETTER_AUTH_URL}/api/auth/jwks`) |
| `SERVER_URL` | prod | Public URL of this API (used to build SSLCommerz callback URLs) |
| `PAYMENT_MODE` | prod | `sslcommerz` in production; `mock` is rejected when `NODE_ENV=production` |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE` | prod | SSLCommerz credentials (sandbox while `IS_LIVE=false`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Enables live Bechedaw Assistant (falls back to local recommendations) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD` | no | Seed credentials |

---

## 9. Seeded test credentials

| Role | Email | Password | Notes |
|---|---|---|---|
| **Admin** | `admin@bechedaw.com` | `Admin@12345` | Full moderation, analytics, refunds, categories |
| **Buyer** | `buyer@bechedaw.com` | `Demo@12345` | Orders, wishlist, reviews |
| **Buyer 2** | `rahim@bechedaw.com` | `Demo@12345` | Another buyer with order history |
| **Seller (approved)** | `seller@bechedaw.com` | `Demo@12345` | Approved seller with listings & sales |
| **Seller 2 (approved)** | `seller2@bechedaw.com` | `Demo@12345` | Approved seller (second shop) |
| **Applicant (pending)** | `applicant@bechedaw.com` | `Demo@12345` | Seller account with a pending application |
| **Rejected applicant** | `rejected@bechedaw.com` | `Demo@12345` | Buyer whose application was rejected and can re-apply |

Seed contents: 7 users, 8 categories, 42 listings (27 live), 14 orders across every status, 12 payments, 6 reviews, 4 seller applications — spread over the last 6 months so the dashboard charts show real trends.

---

## 10. Tests & checks

```bash
npm test        # 14 integration tests (node:test + supertest + in-memory MongoDB)
npm run build   # syntax/import check of every source file
```

The test suite covers registration + role intent, RBAC (401/403), seller application flow, listing moderation, order + mock payment + shipping lifecycle, review rules, search/filter/sort/pagination, admin moderation, refunds, category delete protection, notifications and analytics endpoints.

---

## 11. Payment modes

| Mode | When | Behaviour |
|---|---|---|
| `mock` | Local development and tests only | Server creates a `pending` payment and a mock gateway page (`/checkout/mock/:transactionId` on the client). Buyer confirms or cancels; the server marks the payment `paid`/`failed` and confirms the order, marks the listing `sold` and notifies the seller. |
| `sslcommerz` | Production | Server creates a payment and calls SSLCommerz `init` with an amount read from the order in MongoDB. On return/IPN the server calls SSLCommerz `validate`/`verify` for the `val_id`; only a verified, amount-matching, unapplied payment is marked paid. |

> Real SSLCommerz callback testing needs a public HTTPS URL (the store's success/fail/cancel/IPN URLs are built from `SERVER_URL`). Use a tunnel (ngrok/Cloudflare Tunnel) or a staging deployment.

---

## 12. Deployment guidelines

### Backend — Option A: Vercel (single Express Function)

1. Push this repo to GitHub (`HR-Rana/assignment10-backend`).
2. In Vercel: **Add New → Project → Import** this repo. Keep Root Directory as the repository root (`./`). `vercel.json` sets `"framework": "express"` and `index.js` default-exports the Express app, so Vercel deploys the whole API as **one** Vercel Function (no `api/` folder exists, so no per-file functions and no Hobby 12-function limit error).
3. Add these environment variables (Production + Preview):

| Variable | Value |
|---|---|
| `MONGODB_URI` | Atlas SRV string |
| `BETTER_AUTH_SECRET` | long random secret (32+ chars) |
| `CLIENT_URL` | public frontend URL, e.g. `https://<frontend>.vercel.app` |
| `BETTER_AUTH_URL` | same as `CLIENT_URL` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | same as `CLIENT_URL` |
| `SERVER_URL` | this API's public Vercel URL, e.g. `https://<backend>.vercel.app` |
| `PAYMENT_MODE` | `sslcommerz` (mock is blocked when `NODE_ENV=production`) |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE` | SSLCommerz credentials (`false` for sandbox) |
| `GEMINI_API_KEY` | optional — enables live Bechedaw Assistant |

`NODE_ENV=production` is set by Vercel automatically. No build command or output directory is needed.
4. If the Vercel project still shows Framework Preset **Other** from an older failed import, either redeploy with this commit (which includes `vercel.json`) or change **Project Settings → Build & Deployment → Framework Preset → Express** (or delete the old Vercel project and re-import the repo).
5. Seed the production database once from your machine (`npm run seed` with `MONGODB_URI` pointing to Atlas; the seed is idempotent when data exists). **Change the seeded passwords for a real launch.**
6. Verify `GET https://<api-host>/api/health` → `{ "success": true, "status": "ok" }`.

### Backend — Option B: Render (blueprint included)

1. Push this repo to GitHub (already at `HR-Rana/assignment10-backend`).
2. In Render: **New → Blueprint** → pick the repo → Render reads `render.yaml`.
   - Or create a Web Service manually: build `npm ci`, start `npm start`, health check path `/api/health`.
3. Set environment variables: `NODE_ENV=production`, `MONGODB_URI` (MongoDB Atlas), `BETTER_AUTH_SECRET`, `CLIENT_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`, `SERVER_URL`, `PAYMENT_MODE=sslcommerz`, `SSLCOMMERZ_*`, optionally `GEMINI_API_KEY`.
4. Seed the production database once: `npm run seed` with the production `MONGODB_URI` (or create the admin manually). **Change the seeded passwords for a real launch.**
5. Verify `GET https://<api-host>/api/health`.

### MongoDB Atlas

- Create a free M0 cluster, a database user and allow hosting outbound IPs (`0.0.0.0/0` for simplicity on free tier — works for both Vercel and Render).
- Use the SRV connection string as `MONGODB_URI` (`.../bechedaw?retryWrites=true&w=majority&appName=Cluster0`).

### Auth in production

- `BETTER_AUTH_URL` and `CLIENT_URL` must be the **public client origin** (e.g. `https://bechedaw.vercel.app`) because the browser talks to `/api/auth/*` through Next.js rewrites; BetterAuth signs JWTs with that issuer/audience and the backend verifies them via `https://<client-origin>/api/auth/jwks` (or `JWKS_URL=http://<api-host>/api/auth/jwks` if the API is reachable directly).
- Set a strong `BETTER_AUTH_SECRET` and never commit `.env`.

### Frontend (Vercel — see the frontend repo)

- Set `BACKEND_URL=https://<api-host>` so Next.js rewrites `/api/*` to this API.
- SPA refresh safety is handled by Next.js App Router routing and dynamic routes for detail pages.

---

## 13. Notes & limitations

- **Uploads** are stored as base64 data URLs in MongoDB (no third-party bucket required). Listing photos accept 1–5 files up to 3 MB each; edit requests send kept images back as a JSON string, so multer's `fieldSize` limit is raised to 30 MB in `src/lib/upload.js`. For very large catalogues, swap in S3/Cloudinary behind the same `images[]` field.
- **Refunds** are recorded in the payment/order records (status `refunded`, timestamps, timeline entry, notifications). For real SSLCommerz refunds, use the gateway's refund API/dashboard alongside this record — automatic gateway refund calls are intentionally not automated without live credentials.
- **Mock payments are impossible in production** (`isMockPaymentAllowed()` returns false when `NODE_ENV=production`).
- No live deployment URL is included yet because no hosting/Atlas/SSLCommerz/Gemini credentials were available while building this assignment; `render.yaml` and the steps above make deployment a 10-minute job.
