import mongoose from "mongoose";
import { slugify } from "../../utils/slug.js";

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Category name is required"], trim: true, unique: true, minlength: 2, maxlength: 60 },
    slug: { type: String, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    image: { type: String, default: "" },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: "categories",
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

// Mongoose 9 middleware runs promise-based: no `next` callback is passed here.
categorySchema.pre("validate", function setSlug() {
  if (!this.slug && this.name) this.slug = slugify(this.name);
});

export const Category = mongoose.models.Category || mongoose.model("Category", categorySchema);
