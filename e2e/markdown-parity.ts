export const PARITY_SAMPLE = [
  "# Parity <script>alert(1)</script>",
  "",
  "<style>body { color: red }</style>",
  "",
  '<p onclick="alert(2)">click me</p>',
  "",
  "```ts",
  "const x: number = 1;",
  "```",
].join("\n");

export const PARITY_HTML =
  '<h1>Parity alert(1)</h1>\n<pre><code class="hljs language-ts"><span class="hljs-keyword">const</span> <span class="hljs-attr">x</span>: <span class="hljs-built_in">number</span> = <span class="hljs-number">1</span>;\n</code></pre>';
