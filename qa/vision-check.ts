// Live check of the vision path used for price-list photos (T1.9).
// Run with OPENROUTER_API_KEY / OPENROUTER_BASE_URL set, e.g.
//   OPENROUTER_API_KEY=... npx vite-node qa/vision-check.ts
import { readFileSync } from "node:fs";
import { completeVision } from "../convex/lib/ai";

const model = process.env.EXTRACT_MODEL ?? "nvidia/nemotron-3.5-super-vl:free";
const image = readFileSync("public/icons/icon-192.png");
const imageDataUrl = `data:image/png;base64,${image.toString("base64")}`;

const result = await completeVision({
  model,
  prompt:
    "This is a test image. Reply with one short sentence: what letter or shape is in the image, and what background colour is it on?",
  imageDataUrl,
});
console.log("model:", model);
console.log("text:", result.text.slice(0, 300));
