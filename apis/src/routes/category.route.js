import { Router } from "express";
import { requireAdmin } from "../auth.js";
import { validate } from "../utils.js";
import { createCategorySchema, idParamSchema, updateCategorySchema } from "../schemas.js";
import * as categoryController from "../controllers/category.controller.js";

/* ----------------------------- Public categories ---------------------------- */
const router = Router();

router.get("/", categoryController.listPublicCategories);
router.get("/:slug", categoryController.getPublicCategory);

export default router;

/* ------------------------------ Admin categories ---------------------------- */
export const adminCategoriesRouter = Router();

adminCategoriesRouter.use(...requireAdmin);

adminCategoriesRouter.get("/", categoryController.listAdminCategories);
adminCategoriesRouter.post("/", validate(createCategorySchema), categoryController.createCategory);
adminCategoriesRouter.patch(
  "/:id",
  validate(idParamSchema, "params"),
  validate(updateCategorySchema),
  categoryController.updateCategory,
);
adminCategoriesRouter.delete("/:id", validate(idParamSchema, "params"), categoryController.deleteCategory);
