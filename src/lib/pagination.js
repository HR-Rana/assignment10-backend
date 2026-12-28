export function getPagination(query, defaults = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(defaults.maxLimit || 48, Math.max(1, Number.parseInt(query.limit, 10) || defaults.limit || 12));
  const skip = (page - 1) * limit;

  const buildMeta = (total) => {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };
  };

  return { page, limit, skip, buildMeta };
}

export function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
