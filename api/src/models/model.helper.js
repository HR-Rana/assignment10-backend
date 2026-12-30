/** Shared schema options so every collection serializes `_id` as `id` and keeps timestamps. */
export const jsonOptions = (collection) => ({
  timestamps: true,
  collection,
  toJSON: {
    virtuals: true,
    transform(_doc, ret) {
      ret.id = ret._id;
      delete ret._id;
      delete ret.__v;
      return ret;
    },
  },
});
