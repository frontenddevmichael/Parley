/**
 * Wrap untrusted text in a delimited data block for model prompts.
 * Any opening or closing tag with the same name is stripped first so the
 * text cannot break out of the block and pose as instructions.
 */
export function wrapDataBlock(tag: string, content: string): string {
  const escapedTag = tag.replace(/[^a-zA-Z0-9_-]/g, "");
  const cleaned = content.replace(new RegExp(`<\\/?${escapedTag}\\b[^>]*>`, "gi"), "");
  return `<${escapedTag}>\n${cleaned}\n</${escapedTag}>`;
}
