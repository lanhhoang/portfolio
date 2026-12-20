import { describe, expect, test } from "vitest";
import { PARITY_HTML, PARITY_SAMPLE } from "../../e2e/markdown-parity";
import { renderMarkdown } from "../../src/lib/content/markdown";

describe("renderMarkdown", () => {
  test("markdown drops raw html, scripts and javascript links", () => {
    const html = renderMarkdown(
      [
        "# Title <script>alert(1)</script>",
        "",
        '<div onclick="alert(2)">raw block</div>',
        "",
        '<img src="x" onerror="alert(3)">',
        "",
        'Inline <b onmouseover="alert(4)">bold</b> and <iframe src="https://evil.test"></iframe>',
        "",
        "[click](javascript:alert(5)) [data](data:text/html;base64,PHNjcmlwdD4=) [vb](vbscript:x)",
        "",
        '![pic](javascript:alert(6)) ![pic2](data:image/png;base64,AAAA) ![ok](/media/abc.png "t")',
        "",
        "[JAVA](JaVaScRiPt:alert(7)) [entity](&#106;avascript:alert(8))",
      ].join("\n"),
    );
    expect(html).not.toMatch(/<script|<iframe|<div|onclick|onerror|onmouseover|<b\b/i);
    expect(html).not.toMatch(/javascript:|vbscript:|data:/i);
    // Inline tags are dropped; the text between them stays as inert text.
    expect(html).toContain("<h1>Title alert(1)</h1>");
    expect(html).toContain("<p><a>click</a> <a>data</a> <a>vb</a></p>");
    expect(html).toContain("<p><a>JAVA</a> <a>entity</a></p>");
    expect(html).toContain('<img src="/media/abc.png" alt="ok" title="t" />');
  });

  test("keeps safe links, code highlighting and GFM", () => {
    const html = renderMarkdown(
      [
        "[site](https://example.com) [mail](mailto:me@example.com)",
        "",
        "```ts",
        "const answer: number = 42;",
        "```",
        "",
        "```",
        "plain",
        "```",
        "",
        "| a | b |",
        "|---|---|",
        "| 1 | 2 |",
        "",
        "~~gone~~",
      ].join("\n"),
    );
    expect(html).toContain('<a href="https://example.com">site</a>');
    expect(html).toContain('<a href="mailto:me@example.com">mail</a>');
    expect(html).toContain('<code class="hljs language-ts">');
    expect(html).toContain('<span class="hljs-keyword">const</span>');
    expect(html).toContain('<code class="hljs">plain');
    expect(html).toContain("<table>");
    expect(html).toContain("<del>gone</del>");
  });

  test("escapes HTML inside code blocks instead of dropping it", () => {
    expect(renderMarkdown("`<script>`")).toBe("<p><code>&lt;script&gt;</code></p>\n");
  });
});

test("Node markdown output is pinned for Worker parity", () => {
  expect(renderMarkdown(PARITY_SAMPLE)).toBe(PARITY_HTML);
});
