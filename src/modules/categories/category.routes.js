import { Router } from "express";
import { listPublicCategories, getPublicCategory } from "./category.controller.js";

const router = Router();

router.get("/", listPublicCategories);
router.get("/:slug", getPublicCategory);

export default router;
