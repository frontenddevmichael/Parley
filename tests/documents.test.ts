import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  detectDocumentKind,
  imageMimeFor,
  isSupportedImageMime,
  normalizeExtractedText,
} from "../convex/lib/docText";
import { completeVision, parseDataUrl } from "../convex/lib/ai";

const root = fileURLToPath(new URL("..", import.meta.url));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("T1.8 / T1.9 uploaded file rules", () => {
  test("limits follow doc 06: 15 MB per file and 10 files per upload", () => {
    expect(MAX_UPLOAD_BYTES).toBe(15 * 1024 * 1024);
    const uploads = readFileSync(`${root}/src/features/sources/AddSources.tsx`, "utf8");
    expect(uploads).toContain("10 files at a time or fewer");
    expect(uploads).toContain("15 MB");
    expect(uploads).not.toContain("Reading files and photos arrives with the AI pipeline keys");
    const extract = readFileSync(`${root}/convex/ingest/extract.ts`, "utf8");
    expect(extract).not.toContain("File and image reading is not connected yet");
    expect(extract).toContain("internal.ingest.documents.readDocument");
  });

  test("classifies MIME types and falls back to the file extension", () => {
    expect(detectDocumentKind("application/pdf", "price-list.pdf")).toBe("pdf");
    expect(
      detectDocumentKind("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "faq.docx"),
    ).toBe("docx");
    expect(detectDocumentKind("text/plain", "notes.txt")).toBe("text");
    expect(detectDocumentKind("text/markdown", "prices.md")).toBe("text");
    expect(detectDocumentKind("text/csv", "products.csv")).toBe("text");
    expect(detectDocumentKind("image/png", "board.png")).toBe("image");
    expect(detectDocumentKind("image/jpeg", "board.jpg")).toBe("image");
    expect(detectDocumentKind("", "price-list.pdf")).toBe("pdf");
    expect(detectDocumentKind("application/octet-stream", "FAQ.DOCX")).toBe("docx");
    expect(detectDocumentKind("", "prices.md")).toBe("text");
    expect(detectDocumentKind("application/octet-stream", "photo.webp")).toBe("image");
    expect(detectDocumentKind("application/zip", "archive.zip")).toBeNull();
    expect(detectDocumentKind("image/gif", "meme.gif")).toBeNull();
    expect(detectDocumentKind("application/msword", "old.doc")).toBeNull();
  });

  test("image MIME types come from the declared type or the extension", () => {
    expect(isSupportedImageMime("image/PNG")).toBe(true);
    expect(isSupportedImageMime("image/gif")).toBe(false);
    expect(imageMimeFor("image/webp", "x.webp")).toBe("image/webp");
    expect(imageMimeFor("", "photo.JPG")).toBe("image/jpeg");
    expect(imageMimeFor("application/octet-stream", "scan.png")).toBe("image/png");
    expect(imageMimeFor("image/gif", "anim.gif")).toBeNull();
  });

  test("normalizes extracted text", () => {
    expect(normalizeExtractedText("  Delivery  \r\n costs ₦2,500 \n\n\n\n Lagos  ")).toBe("Delivery\n costs ₦2,500\n\n Lagos");
  });
});

describe("T1.9 image transcription via the extract model", () => {
  test("parseDataUrl reads the MIME type and base64 body", () => {
    expect(parseDataUrl("data:image/png;base64,AAAA")).toEqual({ mime: "image/png", base64: "AAAA" });
    expect(parseDataUrl("not-a-data-url")).toBeNull();
  });

  test("OpenRouter vision call sends the image and returns the transcript", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.stubEnv("OPENROUTER_BASE_URL", "https://openrouter.test/v1");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "Rice 5kg ₦7,500" } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await completeVision({
      model: "extract-model",
      system: "transcribe",
      prompt: "Transcribe this image into plain text.",
      imageDataUrl: "data:image/png;base64,AAAA",
    });
    expect(result.text).toBe("Rice 5kg ₦7,500");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.test/v1/chat/completions");
    const body = JSON.parse(String(init.body)) as {
      model: string;
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(body.model).toBe("extract-model");
    const userContent = body.messages[1].content as Array<{ type: string; image_url?: { url: string } }>;
    expect(userContent[1]).toMatchObject({ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } });
  });

  test("Anthropic vision call sends a base64 image block", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ content: [{ type: "text", text: "Cut and sew ₦15,000" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await completeVision({
      model: "extract-model",
      prompt: "Transcribe this image.",
      imageDataUrl: "data:image/jpeg;base64,BBBB",
    });
    expect(result.text).toBe("Cut and sew ₦15,000");
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as {
      messages: Array<{ content: Array<{ type: string; source?: { media_type: string; data: string } }> }>;
    };
    expect(body.messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/jpeg", data: "BBBB" } });
  });

  test("a malformed image data URL is rejected before any call", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      completeVision({ model: "m", prompt: "p", imageDataUrl: "bad" }),
    ).rejects.toThrow(/image data could not be read/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("T7.6 landing page", () => {
  test("route / renders the landing page for signed-out visitors and links to the pricing page", () => {
    const app = readFileSync(`${root}/src/App.tsx`, "utf8");
    expect(app).toContain('import("./features/marketing/Landing")');
    expect(app).toContain('<Route path="/" element={<Landing />} />');
    expect(app).toContain('<Route path="/pricing" element={<PricingPublic />} />');
    const landing = readFileSync(`${root}/src/features/marketing/Landing.tsx`, "utf8");
    expect(landing).toContain('if (isAuthenticated) return <Navigate to="/app" replace />');
    const content = readFileSync(`${root}/src/features/marketing/LandingPublic.tsx`, "utf8");
    expect(content).toContain('to="/login"');
    expect(content).toContain('to="/pricing"');
    expect(content).not.toMatch(/testimonial|trusted by|seamless|AI-powered/i);
  });
});
