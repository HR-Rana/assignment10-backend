import { asyncHandler } from "../utils.js";
import * as categoryService from "../services/category.service.js";

/* ----------------------------- Public categories ---------------------------- */

export const listPublicCategories = asyncHandler(async (_req, res) => {
  const list = await categoryService.listPublicCategories();
  res.json({ success: true, count: list.length, categories: list });
});

export const getPublicCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.getPublicCategory(req.params.slug);
  res.json({ success: true, category });
});

/* ------------------------------ Admin categories ---------------------------- */

export const listAdminCategories = asyncHandler(async (_req, res) => {
  const list = await categoryService.listAdminCategories();
  res.json({ success: true, count: list.length, categories: list });
});

export const createCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.createCategory(req.body);
  res.status(201).json({
    success: true,
    message: "Category created successfully.",
    category: categoryService.shapeCategory(category.toObject()),
  });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(req.params.id, req.body);
  res.json({
    success: true,
    message: "Category updated successfully.",
    category: categoryService.shapeCategory(category.toObject()),
  });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  await categoryService.deleteCategory(req.params.id);
  res.json({ success: true, message: "Category deleted successfully." });
});
