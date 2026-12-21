import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Loader } from "../src/components/ui/Loader";
import { PageLoader } from "../src/components/ui/PageLoader";

const render = (props: Parameters<typeof Loader>[0] = {}) => renderToStaticMarkup(createElement(Loader, props));

describe("Loader", () => {
  test("is a status with the default label", () => {
    const html = render();
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading"');
  });

  test("uses a custom label", () => {
    expect(render({ label: "Reading source" })).toContain('aria-label="Reading source"');
  });

  test("swap is the default variant", () => {
    const html = render();
    expect(html).toContain("parley-swap-left");
    expect(html).toContain("parley-swap-right");
  });

  test("fill clamps progress to 0..1", () => {
    expect(render({ variant: "fill", progress: 0.5 })).toMatch(/y="30" height="30"/);
    expect(render({ variant: "fill", progress: 2 })).toMatch(/y="0" height="60"/);
    expect(render({ variant: "fill", progress: -1 })).toMatch(/y="60" height="0"/);
  });

  test("fill without progress falls back to swap", () => {
    const html = render({ variant: "fill" });
    expect(html).toContain("parley-swap-left");
    expect(html).not.toContain("clipPath");
  });

  test("talk animates both halves", () => {
    const html = render({ variant: "talk" });
    expect(html).toContain("parley-talk-left");
    expect(html).toContain("parley-talk-right");
  });
});

describe("PageLoader", () => {
  test("renders nothing during the first 300ms", () => {
    expect(renderToStaticMarkup(createElement(PageLoader))).toBe("");
  });
});
