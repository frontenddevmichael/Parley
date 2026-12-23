/**
 * File text parsers (doc 06 section 10): PDF via unpdf, DOCX via mammoth,
 * plain text files decoded directly. Runs in Node (called from a "use node" action).
 */
import { extractText as extractPdfText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";
import { normalizeExtractedText } from "../lib/docText";

export type ParsedDocument = { text: string; pageCount: number };

const MIN_PDF_TEXT = 40;

export function decodePlainText(bytes: Uint8Array): string {
  return normalizeExtractedText(new TextDecoder().decode(bytes));
}

export async function parsePdf(bytes: Uint8Array): Promise<ParsedDocument> {
  let text = "";
  let pageCount = 1;
  try {
    const pdf = await getDocumentProxy(bytes);
    const result = await extractPdfText(pdf, { mergePages: true });
    text = normalizeExtractedText(Array.isArray(result.text) ? result.text.join("\n\n") : result.text);
    pageCount = Math.max(1, result.totalPages ?? 1);
  } catch {
    throw new Error("We could not read this PDF. It may be damaged or password-protected.");
  }
  if (text.length < MIN_PDF_TEXT) {
    throw new Error("This PDF has no selectable text. It may be a scan. Upload photos of its pages as images instead.");
  }
  return { text, pageCount };
}

export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  let text = "";
  try {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    text = normalizeExtractedText(result.value ?? "");
  } catch {
    throw new Error("We could not read this DOCX file. Save it again or upload a PDF.");
  }
  if (!text) throw new Error("This document has no text to learn from.");
  return { text, pageCount: Math.max(1, Math.ceil(text.length / 3000)) };
}
