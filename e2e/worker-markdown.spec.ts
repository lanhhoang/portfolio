import { expect, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";
import { PARITY_HTML, PARITY_SAMPLE } from "./markdown-parity";

test.skip(process.env.E2E_TARGET !== "cloudflare", "Worker parity applies only to Cloudflare");

test.beforeEach(async () => {
  await resetAuthState();
});

test("the Worker preview matches Node's normalized DOM", async ({ page }) => {
  await login(page);
  await page.goto("/admin/posts/new");
  await page.getByLabel("English title of the new post").fill("Parity probe");
  await page.getByRole("button", { name: "Create post" }).click();
  await page.getByLabel("Body (Markdown)").fill(PARITY_SAMPLE);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  // "Rendering…" is not empty, so wait for the rendered heading.
  await expect(page.getByTestId("md-preview").locator("h1")).toBeVisible();
  const same = await page.evaluate((html) => {
    const template = document.createElement("template");
    template.innerHTML = html;
    const preview = document.querySelector('[data-testid="md-preview"]')?.cloneNode(true);
    if (!(preview instanceof Element)) return false;
    // Svelte's {@html} leaves comment anchors that renderMarkdown never emits.
    const walker = document.createTreeWalker(preview, NodeFilter.SHOW_COMMENT);
    const comments: Node[] = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    for (const c of comments) c.parentNode?.removeChild(c);
    return template.innerHTML === preview.innerHTML;
  }, PARITY_HTML);
  expect(same).toBe(true);
});
