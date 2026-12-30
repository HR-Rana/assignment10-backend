import mongoose from "mongoose";
import { slugify } from "../constants.js";
import { jsonOptions } from "./model.helper.js";

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Category name is required"], trim: true, unique: true, minlength: 2, maxlength: 60 },
    slug: { type: String, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    image: { type: String, default: "" },
    isActive: { type: Boolean, default: true, index: true },
  },
  jsonOptions("categories"),
);
categorySchema.pre("validate", function setSlug() {
  if (!this.slug && this.name) this.slug = slugify(this.name);
});

export const Category = mongoose.models.Category || mongoose.model("Category", categorySchema);
