import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScrollReveal } from "../components/ScrollReveal";

describe("ScrollReveal component", () => {
  it("exports a valid React functional component", () => {
    expect(typeof ScrollReveal).toBe("function");
  });

  it("renders children visibly in non-browser environments so content is never permanently hidden", () => {
    const html = renderToStaticMarkup(
      React.createElement(ScrollReveal, {
        className: "test-reveal",
        children: "OceanSense Ghana",
      })
    );
    expect(html).toContain("OceanSense Ghana");
    expect(html).toContain('class="test-reveal"');
    expect(html.startsWith("<div")).toBe(true);
  });

  it("supports custom semantic container tags and fade variant", () => {
    const html = renderToStaticMarkup(
      React.createElement(ScrollReveal, {
        as: "section",
        variant: "fade",
        delay: 120,
        children: "Chart Panel",
      })
    );
    expect(html).toContain("Chart Panel");
    expect(html.startsWith("<section")).toBe(true);
  });
});
