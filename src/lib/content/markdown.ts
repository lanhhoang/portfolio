import hljs from "highlight.js/lib/common";
import { Marked } from "marked";
import { markedHighlight } from "marked-highlight";
import sanitizeHtml from "sanitize-html";

// Admin save path and preview only. Public requests read stored HTML and never import this module.
const marked = new Marked(
  markedHighlight({
    emptyLangClass: "hljs",
    langPrefix: "hljs language-",
    highlight: (code, lang) =>
      hljs.highlight(code, {
        language: hljs.getLanguage(lang) ? lang : "plaintext",
      }).value,
  }),
  { gfm: true, renderer: { html: () => "" } },
);

const SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "h1", "h2", "del", "input", "span"],
  allowedAttributes: {
    a: ["href", "title"],
    img: ["src", "alt", "title"],
    code: ["class"],
    span: ["class"],
    th: ["align"],
    td: ["align"],
    ol: ["start"],
    input: ["type", "checked", "disabled"],
  },
  allowedClasses: {
    code: ["hljs", /^language-[\w-]+$/],
    span: [/^hljs-[\w-]+$/],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https"] },
  allowProtocolRelative: false,
  exclusiveFilter: (frame) =>
    (frame.tag === "input" && frame.attribs.type !== "checkbox") ||
    (frame.tag === "img" && !isAllowedImageSrc(frame.attribs.src ?? "")),
};

function isAllowedImageSrc(src: string): boolean {
  return /^https?:\/\//i.test(src) || src.startsWith("/media/");
}

export function renderMarkdown(md: string): string {
  return sanitizeHtml(marked.parse(md, { async: false }), SANITIZE);
}
