/** Same-origin crawl helpers (doc 06 section 9). Pure functions so tests can drive them. */

export const MAX_CRAWL_PAGES = 10;

const PRIORITY_PATHS = [
  "price",
  "pricing",
  "shop",
  "product",
  "delivery",
  "shipping",
  "return",
  "refund",
  "faq",
  "about",
  "contact",
  "policy",
];

const SKIP_EXTENSIONS =
  /\.(pdf|docx?|xlsx?|csv|jpe?g|png|gif|webp|svg|zip|rar|mp4|mp3|wav|ico|css|js|json|xml)$/i;

/** Same-origin links from a page's HTML, unique and without binary or asset paths. */
export function extractSameOriginLinks(html: string, baseUrl: string): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  const pattern = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!raw || raw.startsWith("#") || /^(mailto|tel|javascript|data):/i.test(raw)) continue;
    let url: URL;
    try {
      url = new URL(raw, base);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.origin !== base.origin) continue;
    url.hash = "";
    if (SKIP_EXTENSIONS.test(url.pathname)) continue;
    const key = url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/** Lower is more useful to a shop owner: delivery, pricing, and policy pages come first. */
export function pathPriority(url: string): number {
  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return PRIORITY_PATHS.length;
  }
  const index = PRIORITY_PATHS.findIndex((word) => path.includes(word));
  return index === -1 ? PRIORITY_PATHS.length : index;
}

/** Disallow rules for every crawler (`User-agent: *`) in a robots.txt body. */
export function parseRobotsDisallow(robots: string): string[] {
  const rules: string[] = [];
  let applies = false;
  for (const line of robots.split(/\r?\n/)) {
    const clean = line.replace(/#.*$/, "").trim();
    if (!clean) continue;
    const colon = clean.indexOf(":");
    if (colon === -1) continue;
    const key = clean.slice(0, colon).trim().toLowerCase();
    const value = clean.slice(colon + 1).trim();
    if (key === "user-agent") applies = value === "*";
    else if (key === "disallow" && applies && value) rules.push(value);
  }
  return rules;
}

export function isAllowedByRobots(url: string, disallow: string[]): boolean {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return false;
  }
  return !disallow.some((rule) => path.startsWith(rule));
}
