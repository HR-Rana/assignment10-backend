import { asyncHandler } from "../../lib/async-handler.js";
import * as categoryService from "./category.service.js";

/** GET /api/categories - public active categories. */
export const listPublicCategories = asyncHandler(async (_req, res) => {
  const categories = await categoryService.listPublicCategories();
  res.json({ success: true, count: categories.length, categories });
});

/** GET /api/categories/:slug - one public category with listing counts. */
export const getPublicCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.getPublicCategory(req.params.slug);
  res.json({ success: true, category });
});

/** GET /api/admin/categories - all categories, including inactive ones. */
export const listAdminCategories = asyncHandler(async (_req, res) => {
  const categories = await categoryService.listAdminCategories();
  res.json({ success: true, count: categories.length, categories });
});

/** POST /api/admin/categories */
export const createCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.createCategory(req.body);
  res.status(201).json({
    success: true,
    message: "Category created successfully.",
    category: categoryService.shapeCategory(category.toObject()),
  });
});

/** PATCH /api/admin/categories/:id */
export const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(req.params.id, req.body);
  res.json({
    success: true,
    message: "Category updated successfully.",
    category: categoryService.shapeCategory(category.toObject()),
  });
});

/** DELETE /api/admin/categories/:id - blocked while listings still reference it. */
export const deleteCategory = asyncHandler(async (req, res) => {
  await categoryService.deleteCategory(req.params.id);
  res.json({ success: true, message: "Category deleted successfully." });
});
