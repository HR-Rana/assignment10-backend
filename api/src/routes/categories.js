import { Router } from "express";
import { requireAdmin } from "../auth.js";
import { asyncHandler, validate } from "../utils.js";
import { createCategorySchema, idParamSchema, updateCategorySchema } from "../schemas.js";
import * as categories from "../services/categories.js";

/* ----------------------------- Public categories ---------------------------- */
const router = Router();

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const list = await categories.listPublicCategories();
    res.json({ success: true, count: list.length, categories: list });
  }),
);

router.get(
  "/:slug",
  asyncHandler(async (req, res) => {
    const category = await categories.getPublicCategory(req.params.slug);
    res.json({ success: true, category });
  }),
);

export default router;

/* ------------------------------ Admin categories ---------------------------- */
export const adminCategoriesRouter = Router();

adminCategoriesRouter.use(...requireAdmin);

adminCategoriesRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const list = await categories.listAdminCategories();
    res.json({ success: true, count: list.length, categories: list });
  }),
);

adminCategoriesRouter.post(
  "/",
  validate(createCategorySchema),
  asyncHandler(async (req, res) => {
    const category = await categories.createCategory(req.body);
    res.status(201).json({
      success: true,
      message: "Category created successfully.",
      category: categories.shapeCategory(category.toObject()),
    });
  }),
);

adminCategoriesRouter.patch(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateCategorySchema),
  asyncHandler(async (req, res) => {
    const category = await categories.updateCategory(req.params.id, req.body);
    res.json({
      success: true,
      message: "Category updated successfully.",
      category: categories.shapeCategory(category.toObject()),
    });
  }),
);

adminCategoriesRouter.delete(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await categories.deleteCategory(req.params.id);
    res.json({ success: true, message: "Category deleted successfully." });
  }),
);
