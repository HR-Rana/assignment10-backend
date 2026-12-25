import multer from "multer";
import { ApiError } from "./api-error.js";

const MB = 1024 * 1024;

/**
 * Files are kept in memory and persisted as data URLs in MongoDB. This keeps
 * uploads working on read-only/serverless hosts without a third-party bucket.
 */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * MB,
    files: 6,
    // Editing a listing sends its existing (already stored) base64 data-URL images
    // back as a JSON string in the `images` field. Five 3 MB images expand to ~20 MB
    // as base64, so the multipart text-field limit must be larger than multer's 1 MB default.
    fieldSize: 30 * MB,
  },
});

export const uploadListingImages = upload.array("images", 5);
export const uploadSingleImage = upload.single("image");
export const uploadDocument = upload.single("document");

export function fileToDataUrl(file) {
  if (!file?.buffer) return "";
  return `data:${file.mimetype};base64,${file.buffer.toString("base64")}`;
}

const IMAGE_DATA_URL = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
const DOCUMENT_DATA_URL = /^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,[A-Za-z0-9+/=\s]+$/;
const HTTP_URL = /^https?:\/\/[^\s]+$/i;
const PUBLIC_PATH = /^\/images\/[A-Za-z0-9/_\-.]+$/;

export function isSupportedImageString(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const v = value.trim();
  return HTTP_URL.test(v) || PUBLIC_PATH.test(v) || IMAGE_DATA_URL.test(v);
}

export function isSupportedDocumentString(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const v = value.trim();
  return HTTP_URL.test(v) || PUBLIC_PATH.test(v) || DOCUMENT_DATA_URL.test(v);
}

/** Accepts multiple images from multipart `images` files and/or JSON `images` strings. */
export function collectListingImages(req) {
  const fromFiles = (req.files || []).map(fileToDataUrl).filter(Boolean);
  let fromBody = [];
  if (Array.isArray(req.body?.images)) fromBody = req.body.images;
  else if (typeof req.body?.images === "string") {
    try {
      const parsed = JSON.parse(req.body.images);
      if (Array.isArray(parsed)) fromBody = parsed;
    } catch {
      fromBody = [req.body.images];
    }
  }
  return [...fromBody, ...fromFiles].map((item) => String(item).trim()).filter(Boolean);
}

export function assertSupportedImage(value, label = "Image") {
  if (!isSupportedImageString(value)) {
    throw new ApiError(422, `${label} must be an uploaded image, an http(s) URL, or a local /images path.`);
  }
}
