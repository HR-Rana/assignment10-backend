import { GoogleGenAI } from "@google/genai";
import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { Category } from "../categories/category.model.js";
import { Listing } from "../listings/listing.model.js";
import { escapeRegex } from "../../lib/pagination.js";

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "you", "your", "are", "can", "have", "want", "need", "looking", "find",
  "show", "please", "recommend", "suggest", "under", "below", "less", "than", "within", "budget", "about",
  "from", "this", "that", "some", "good", "best", "cheap", "affordable", "price", "taka", "bdt", "tk",
  "ami", "amar", "kono", "ekta", "valo", "bhalo", "chai", "khujchi", "kothay", "pabo", "kom", "moddhe",
  "কি", "কোন", "ভালো", "চাই", "খুঁজছি", "টাকা", "নিচে", "মধ্যে", "একটা", "আমি", "আমার",
]);

const CONDITION_HINTS = [
  { keys: ["brand new", "unused", "new", "নতুন"], value: "new" },
  { keys: ["like new", "like-new", "mint", "প্রায় নতুন"], value: "like-new" },
  { keys: ["refurbished", "renewed", "রিফারবিশড"], value: "refurbished" },
  { keys: ["used", "second hand", "second-hand", "purano", "পুরনো", "ব্যবহৃত"], value: "used" },
];

const CONDITION_LABELS = {
  new: "Brand New",
  "like-new": "Like New",
  used: "Used",
  refurbished: "Refurbished",
};

const SITE_GUIDE = `Bechedaw.com is a community buy-and-sell marketplace in Bangladesh.
- Buyers browse listings, add items to wishlist, checkout with shipping address, pay through the secure payment gateway, then confirm delivery once the item arrives. Buyers can review the seller after delivery.
- Sellers must apply from "Become a Seller" (or register as Sell). An admin reviews the application and uploads of a NID/document. Approved sellers can create listings; every new or edited listing is reviewed by an admin before going live.
- Only paid orders can be shipped. Sellers mark orders as shipped, buyers confirm delivery, then buyers can leave one review per order.
- All prices are in Bangladeshi Taka (BDT / ৳). Payment amounts are always calculated on the server from the listing price.`;

function parseBudget(message) {
  const text = message.toLowerCase().replace(/,/g, "");
  // Handles "under 5000", "below 12k", "৳ 15000", "budget 20,000 taka", "within 8 thousand"
  const shortK = text.match(/(?:under|below|less than|within|budget|max|upto|up to|around|~|৳|tk\.?|taka)\D{0,10}(\d+(?:\.\d+)?)\s*(k|thousand|হাজার)?/i);
  if (shortK) {
    let value = Number(shortK[1]);
    if (shortK[2]) value *= 1000;
    if (Number.isFinite(value) && value > 0) return Math.round(value);
  }
  const currency = text.match(/(\d+(?:\.\d+)?)\s*(?:k|thousand|taka|tk|bdt|৳)/i);
  if (currency) {
    let value = Number(currency[1]);
    if (/k|thousand/i.test(currency[0])) value *= 1000;
    if (Number.isFinite(value) && value > 0) return Math.round(value);
  }
  return null;
}

function extractKeywords(message) {
  const words = message
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 2 && !STOP_WORDS.has(word) && !/^\d+$/.test(word));
  const unique = [];
  for (const word of words) {
    if (!unique.includes(word)) unique.push(word);
  }
  return unique.slice(0, 6);
}

function detectCondition(message) {
  const lower = message.toLowerCase();
  // Longest hints first so "like new" is not matched as "new".
  const ordered = [...CONDITION_HINTS].sort((a, b) => Math.max(...b.keys.map((k) => k.length)) - Math.max(...a.keys.map((k) => k.length)));
  for (const hint of ordered) {
    if (hint.keys.some((key) => new RegExp(`(^|\\s)${escapeRegex(key)}(\\s|$|[,.!?])`, "i").test(lower))) {
      return hint.value;
    }
  }
  return null;
}

function shapeCard(listing) {
  return {
    id: String(listing.id || listing._id),
    title: listing.title,
    price: listing.price,
    condition: listing.condition,
    conditionLabel: CONDITION_LABELS[listing.condition] || listing.condition,
    location: listing.location,
    image: listing.images?.[0] || "",
    images: listing.images || [],
    category: listing.category || null,
    seller: listing.seller || null,
    views: listing.views || 0,
    createdAt: listing.createdAt,
  };
}

/** Retrieve real, approved listings from MongoDB matching lightweight intent signals. */
async function retrieveCandidates(message) {
  const budget = parseBudget(message);
  const condition = detectCondition(message);
  const keywords = extractKeywords(message);

  const categories = await Category.find({ isActive: true }).select("name slug").lean();
  const filter = { status: "approved", isDeleted: false };

  const or = [];
  for (const keyword of keywords) {
    const regex = new RegExp(escapeRegex(keyword), "i");
    or.push({ title: regex }, { description: regex }, { location: regex }, { condition: regex });
  }
  const matchedCategoryIds = categories
    .filter((category) => keywords.some((keyword) => category.name.toLowerCase().includes(keyword) || keyword.includes(category.name.toLowerCase()) || category.slug.includes(keyword)))
    .map((category) => category._id);
  if (matchedCategoryIds.length) or.push({ categoryId: { $in: matchedCategoryIds } });
  if (or.length) filter.$or = or;
  if (condition) filter.condition = condition;
  if (budget) filter.price = { $lte: budget };

  let matched = await Listing.find(filter).sort({ isFeatured: -1, views: -1, createdAt: -1 }).limit(10).lean();

  // If the budget/condition filter with keywords is too narrow, relax keywords once while keeping
  // the explicit budget, so the assistant can still offer genuinely related items.
  if (!matched.length && (or.length || condition) && (budget || keywords.length)) {
    const relaxed = { status: "approved", isDeleted: false };
    if (budget) relaxed.price = { $lte: budget };
    matched = await Listing.find(relaxed).sort({ isFeatured: -1, views: -1, createdAt: -1 }).limit(10).lean();
  }

  const categoryById = new Map(categories.map((category) => [String(category._id), category]));
  const sellerIds = [...new Set(matched.map((listing) => String(listing.sellerId)))];
  const sellers = await mongoose.model("User").find({ _id: { $in: sellerIds } }).select("name businessName profileImage ratingAverage ratingCount").lean();
  const sellerById = new Map(sellers.map((seller) => [String(seller._id), seller]));

  const candidates = matched.map((listing) => {
    const category = categoryById.get(String(listing.categoryId));
    const seller = sellerById.get(String(listing.sellerId));
    return {
      id: String(listing._id),
      title: listing.title,
      description: listing.description,
      price: listing.price,
      condition: listing.condition,
      location: listing.location,
      images: listing.images || [],
      views: listing.views || 0,
      createdAt: listing.createdAt,
      category: category ? { name: category.name, slug: category.slug } : null,
      seller: seller
        ? {
            name: seller.name,
            businessName: seller.businessName || "",
            profileImage: seller.profileImage || "",
            ratingAverage: Number(seller.ratingAverage || 0),
            ratingCount: Number(seller.ratingCount || 0),
          }
        : null,
    };
  });

  return { candidates, budget, condition, keywords };
}

function buildFallbackReply({ message, candidates, budget, condition, keywords, totalListings }) {
  const intro =
    "I'm running in smart local mode right now (no Gemini API key is configured on the server), so here is a quick answer from the live Bechedaw catalogue.";

  const wantsHowTo = /(seller|sell|বিক্রি|বিক্রেতা|apply|payment|pay|checkout|deliver|review|refund|wishlist|register|account)/i.test(message);
  const guideLine = wantsHowTo
    ? "\n\nQuick guide: to sell, submit a seller application with your business details and NID/document from the Become a Seller page. An admin reviews it, then you can post listings which are checked before going live. Payments are verified on the server before an order is confirmed."
    : "";

  if (!candidates.length) {
    return `${intro}\n\nI couldn't find any approved listing matching that request${budget ? ` under ৳${budget.toLocaleString("en-BD")}` : ""}${
      keywords.length ? ` for "${keywords.join(", ")}"` : ""
    }. Bechedaw currently has ${totalListings} live listing${totalListings === 1 ? "" : "s"}. Try a different keyword, remove the budget filter, or browse all listings.${guideLine}`;
  }

  const lines = candidates
    .slice(0, 4)
    .map(
      (item) =>
        `• ${item.title} — ৳${Number(item.price).toLocaleString("en-BD")} (${CONDITION_LABELS[item.condition] || item.condition}, ${item.location})`,
    )
    .join("\n");

  return `${intro}\n\nHere are real live listings from Bechedaw${budget ? ` within ৳${budget.toLocaleString("en-BD")}` : ""}:\n${lines}\n\nOpen any card below to see full details and seller ratings.${guideLine}`;
}

async function askGemini({ message, history, candidates, budget, condition }) {
  const ai = new GoogleGenAI({ apiKey: env.gemini.apiKey });

  const candidateText = candidates.length
    ? candidates
        .map(
          (item, index) =>
            `${index + 1}. id=${item.id} | title="${item.title}" | price=৳${item.price} | condition=${item.condition} | location=${item.location} | category=${item.category?.name || "Uncategorised"} | seller="${item.seller?.businessName || item.seller?.name || "Seller"}" | rating=${item.seller?.ratingAverage ?? 0} (${item.seller?.ratingCount ?? 0} reviews) | description="${item.description.slice(0, 180)}"`,
        )
        .join("\n")
    : "(No matching approved listings were found in the database for this request.)";

  const systemInstruction = `You are "Bechedaw Assistant", the friendly shopping helper for Bechedaw.com, a community buy-and-sell marketplace in Bangladesh.
Rules you must never break:
1. Recommend ONLY listings from the CANDIDATE LISTINGS below. Never invent a listing, title, seller, price, discount or availability.
2. Always quote prices in Bangladeshi Taka (৳) exactly as given in the candidate list. Never estimate, convert or discount prices.
3. If no candidate fits, say so honestly and suggest browsing or adjusting the budget. You may still answer general marketplace questions using the SITE GUIDE.
4. Keep replies concise (max 120 words), warm and helpful. Respond in the user's language (English or Bangla).
5. Return STRICT JSON: {"reply": string, "listingIds": string[]}. listingIds must contain only ids copied from candidates, ordered by relevance, maximum 4. Use [] if none fit.

SITE GUIDE:
${SITE_GUIDE}

CANDIDATE LISTINGS (retrieved live from MongoDB):
${candidateText}
${budget ? `\nDetected buyer budget: up to ৳${budget}.` : ""}${condition ? `\nDetected condition preference: ${condition}.` : ""}`;

  const contents = [
    ...history.slice(-8).map((entry) => ({
      role: entry.role === "assistant" ? "model" : "user",
      parts: [{ text: entry.content }],
    })),
    { role: "user", parts: [{ text: message }] },
  ];

  const response = await ai.models.generateContent({
    model: env.gemini.model,
    contents,
    config: {
      systemInstruction,
      temperature: 0.35,
      maxOutputTokens: 600,
      responseMimeType: "application/json",
    },
  });

  const text = response.text || "";
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = null;
      }
    }
  }
  if (!parsed || typeof parsed.reply !== "string") {
    throw new Error("Gemini returned an unexpected response shape.");
  }
  return {
    reply: parsed.reply.trim().slice(0, 1800),
    listingIds: Array.isArray(parsed.listingIds) ? parsed.listingIds.map(String) : [],
  };
}

/** Main chat entry point. Always answers with real database listings for recommendation cards. */
export async function chatWithAssistant({ message, history = [] }) {
  const [{ candidates, budget, condition, keywords }, totalListings] = await Promise.all([
    retrieveCandidates(message),
    Listing.countDocuments({ status: "approved", isDeleted: false }),
  ]);

  const byId = new Map(candidates.map((item) => [item.id, item]));
  const fallback = () =>
    buildFallbackReply({ message, candidates, budget, condition, keywords, totalListings });

  if (!env.gemini.apiKey) {
    const top = candidates.slice(0, 4);
    return {
      reply: fallback(),
      recommendations: top.map(shapeCard),
      provider: "local",
      aiConfigured: false,
    };
  }

  try {
    const result = await askGemini({ message, history, candidates, budget, condition });
    const ids = [...new Set(result.listingIds)].filter((id) => byId.has(id)).slice(0, 4);
    // If the model forgot to attach cards but did shortlist relevant candidates, keep the reply honest
    // and only attach cards it explicitly picked. Otherwise, when there are candidates but the model
    // returned none, we still return an empty list rather than guessing.
    let reply = result.reply;
    if (!reply) reply = fallback();
    return {
      reply,
      recommendations: ids.map((id) => shapeCard(byId.get(id))),
      provider: "gemini",
      aiConfigured: true,
    };
  } catch (error) {
    console.error("[assistant] Gemini error, using local fallback:", error.message);
    const top = candidates.slice(0, 4);
    return {
      reply: fallback(),
      recommendations: top.map(shapeCard),
      provider: "local-fallback",
      aiConfigured: true,
      warning: "The AI service is temporarily unavailable, so this answer came from the local catalogue search.",
    };
  }
}

