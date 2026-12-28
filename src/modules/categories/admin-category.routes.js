import { Router } from "express";
import { requireAdmin } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
import { createCategorySchema, updateCategorySchema } from "./category.validation.js";
import * as categoryController from "./category.controller.js";

const router = Router();

router.use(...requireAdmin);

router.get("/", categoryController.listAdminCategories);
router.post("/", validate(createCategorySchema), categoryController.createCategory);
router.patch("/:id", validate(idParamSchema, "params"), validate(updateCategorySchema), categoryController.updateCategory);
router.delete("/:id", validate(idParamSchema, "params"), categoryController.deleteCategory);

export default router;
