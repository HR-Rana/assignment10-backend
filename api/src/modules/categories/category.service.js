import mongoose from "mongoose";
import { Category } from "./category.model.js";
import { Listing } from "../listings/listing.model.js";
import { conflict, notFound } from "../../lib/api-error.js";
import { slugify } from "../../utils/slug.js";

export function shapeCategory(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    description: doc.description || "",
    image: doc.image || "",
    isActive: Boolean(doc.isActive),
    listingCount: Number(doc.listingCount || 0),
    totalListingCount: Number(doc.totalListingCount || 0),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function aggregateCategories(match, { activeListingsOnly = true } = {}) {
  const listingMatch = activeListingsOnly
    ? { $and: [{ $eq: ["$categoryId", "$$categoryId"] }, { $eq: ["$isDeleted", false] }, { $eq: ["$status", "approved"] }] }
    : { $eq: ["$categoryId", "$$categoryId"] };

  const docs = await Category.aggregate([
    { $match: match },
    {
      $lookup: {
        from: "listings",
        let: { categoryId: "$_id" },
        pipeline: [{ $match: { $expr: listingMatch } }, { $count: "count" }],
        as: "listingStats",
      },
    },
    {
      $lookup: {
        from: "listings",
        let: { categoryId: "$_id" },
        pipeline: [{ $match: { $expr: { $eq: ["$categoryId", "$$categoryId"] } } }, { $count: "count" }],
        as: "allListingStats",
      },
    },
    {
      $addFields: {
        listingCount: { $ifNull: [{ $arrayElemAt: ["$listingStats.count", 0] }, 0] },
        totalListingCount: { $ifNull: [{ $arrayElemAt: ["$allListingStats.count", 0] }, 0] },
      },
    },
    { $project: { listingStats: 0, allListingStats: 0, __v: 0 } },
    { $sort: { listingCount: -1, name: 1 } },
  ]);
  return docs.map(shapeCategory);
}

/** Active categories with the number of approved listings in each. */
export async function listPublicCategories() {
  return aggregateCategories({ isActive: true });
}

export async function getPublicCategory(slug) {
  const match = mongoose.isValidObjectId(slug)
    ? { _id: new mongoose.Types.ObjectId(slug), isActive: true }
    : { slug, isActive: true };
  const categories = await aggregateCategories(match);
  if (!categories.length) throw notFound("Category not found.");
  return categories[0];
}

/** Every category, including inactive, with total attached listing counts. */
export async function listAdminCategories() {
  return aggregateCategories({}, { activeListingsOnly: false });
}

export async function createCategory({ name, description = "", image = "", isActive = true }) {
  const slug = slugify(name);
  if (!slug) throw conflict("Category name must contain letters or numbers.");
  const existing = await Category.findOne({ $or: [{ name }, { slug }] });
  if (existing) throw conflict("A category with this name already exists.");
  return Category.create({ name, slug, description, image, isActive });
}

export async function updateCategory(id, body) {
  const category = await Category.findById(id);
  if (!category) throw notFound("Category not found.");

  const updates = { ...body };
  if (updates.name && updates.name !== category.name) {
    const slug = slugify(updates.name);
    if (!slug) throw conflict("Category name must contain letters or numbers.");
    const clash = await Category.findOne({ _id: { $ne: category._id }, $or: [{ name: updates.name }, { slug }] });
    if (clash) throw conflict("Another category already uses this name.");
    updates.slug = slug;
  }

  category.set(updates);
  await category.save();
  return category;
}

export async function deleteCategory(id) {
  const category = await Category.findById(id);
  if (!category) throw notFound("Category not found.");

  const listingCount = await Listing.countDocuments({ categoryId: category._id });
  if (listingCount > 0) {
    throw conflict(
      `This category has ${listingCount} listing${listingCount === 1 ? "" : "s"} attached and cannot be deleted. Deactivate it instead.`,
    );
  }

  await category.deleteOne();
}
