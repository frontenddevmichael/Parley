/** Shared rules for uploaded documents and images (doc 06 section 10). */

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 10;

export type DocumentKind = "pdf" | "docx" | "text" | "image";

const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp"];
const TEXT_MIMES = ["text/plain", "text/markdown", "text/csv"];

function extensionOf(title: string): string {
  const match = title.trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

export function isSupportedImageMime(mime: string): boolean {
  return IMAGE_MIMES.includes(mime.toLowerCase().split(";")[0].trim());
}

/** Returns the image MIME type to send to the vision model, from the declared type or the file name. */
export function imageMimeFor(mime: string, title = ""): string | null {
  const clean = mime.toLowerCase().split(";")[0].trim();
  if (isSupportedImageMime(clean)) return clean;
  const ext = extensionOf(title);
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  return null;
}

/** Classifies an upload from its MIME type, falling back to the file extension when the browser sends none. */
export function detectDocumentKind(mime: string, title = ""): DocumentKind | null {
  const clean = mime.toLowerCase().split(";")[0].trim();
  if (clean === "application/pdf") return "pdf";
  if (clean === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (TEXT_MIMES.includes(clean) || clean === "application/octet-stream") {
    const ext = extensionOf(title);
    if (["txt", "md", "markdown", "csv"].includes(ext)) return "text";
  }
  if (TEXT_MIMES.includes(clean)) return "text";
  if (isSupportedImageMime(clean)) return "image";
  const ext = extensionOf(title);
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (["txt", "md", "markdown", "csv"].includes(ext)) return "text";
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return "image";
  return null;
}

export function normalizeExtractedText(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
