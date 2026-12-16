import { expect, test } from "@playwright/test";
import { login, resetAuthState } from "./fixtures";

test.beforeEach(async () => {
  await resetAuthState();
});

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(56),
]);
const PDF = Buffer.from("%PDF-1.7\n%e2e\n");

test("tags are created in English and named in French", async ({ page }) => {
  await login(page);
  await page.goto("/admin/tags");
  await page.getByLabel("New tag (English name)").fill("Accessibility");
  await page.getByRole("button", { name: "Create tag" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: "Accessibility" });
  await card.getByRole("textbox", { name: "Français" }).fill("Accessibilité");
  await card.getByRole("button", { name: "Save Français name" }).click();
  await expect(card.getByRole("textbox", { name: "Français" })).toHaveValue("Accessibilité");
  await page.goto("/admin/tags");
  await page.getByLabel("New tag (English name)").fill("   ");
  await page.getByRole("button", { name: "Create tag" }).click();
  await expect(page.getByText("Enter a tag name.")).toBeVisible();
});

test("experience: add, translate, reorder and delete", async ({ page }) => {
  await login(page);
  await page.goto("/admin/experience");
  for (const [organization, role] of [
    ["Acme", "Engineer"],
    ["Globex", "Lead"],
  ]) {
    await page.getByLabel("Organization").fill(organization);
    await page.getByLabel("Role (English)").fill(role);
    await page.getByLabel("Started (YYYY-MM)").fill("2021-03");
    await page.getByRole("button", { name: "Add experience" }).click();
    await expect(page).toHaveURL(/\/admin\/experience\/\d+$/);
    await page.goto("/admin/experience");
  }
  await page.getByRole("button", { name: "Move Globex up" }).click();
  await expect(page.getByRole("listitem").first()).toContainText("Globex");
  await page.getByRole("link", { name: /Engineer · Acme/ }).click();
  await page.locator('nav[aria-label="Language"] a[data-locale="fr"]').click();
  await page.getByLabel("Role", { exact: true }).fill("Ingénieur");
  await page.getByRole("button", { name: "Save FR text" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.locator('nav[aria-label="Language"] a[data-locale="fr"]')).toContainText(
    "Saved",
  );
  await page.getByText("Delete experience", { exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete experience" }).click();
  await expect(page).toHaveURL(/\/admin\/experience$/);
  await expect(page.getByText("Engineer · Acme")).toHaveCount(0);
});

test("skills: group, skill, French name and reorder", async ({ page }) => {
  await login(page);
  await page.goto("/admin/skills");
  await page.getByLabel("Group name (English)").last().fill("Languages");
  await page.getByRole("button", { name: "Add group" }).click();
  await page.getByLabel("Add a skill").first().fill("TypeScript");
  await page.getByRole("button", { name: "Add skill" }).first().click();
  await page.getByLabel("Add a skill").first().fill("Go");
  await page.getByRole("button", { name: "Add skill" }).first().click();
  await page.getByRole("button", { name: "Move Go up" }).click();
  await expect(page.getByLabel(/^Skill name/).first()).toHaveValue("Go");
  await page.getByRole("textbox", { name: "Group name (Français)" }).fill("Langages");
  await page.getByRole("button", { name: "Save Français group name" }).click();
  await expect(page.getByRole("textbox", { name: "Group name (Français)" })).toHaveValue(
    "Langages",
  );
});

test("résumé: a French PDF uploads and can be removed", async ({ page }) => {
  await login(page);
  await page.goto("/admin/resume?locale=fr");
  await page.getByLabel("Title").fill("CV");
  await page.locator('input[name="pdf"]').setInputFiles({
    name: "cv.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await page.getByRole("button", { name: "Save FR résumé" }).click();
  const link = page.getByRole("link", { name: "open PDF" });
  await expect(link).toBeVisible();
  const response = await page.request.get((await link.getAttribute("href")) as string);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(response.headers()["content-disposition"]).toBe("inline");
  await page.getByRole("button", { name: "Remove the FR PDF" }).click();
  await expect(page.getByRole("link", { name: "open PDF" })).toHaveCount(0);
});

test("a project gets details, a tag, a gallery image and a featured position", async ({ page }) => {
  await login(page);
  await page.goto("/admin/tags");
  await page.getByLabel("New tag (English name)").fill("Web");
  await page.getByRole("button", { name: "Create tag" }).click();
  await page.goto("/admin/projects/new");
  await page.getByLabel("English title of the new project").fill("Portfolio v5");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/admin\/projects\/\d+$/);
  await page.getByLabel("Role").fill("Lead");
  await page.getByLabel("Started (YYYY-MM)").fill("2026-12");
  await page.getByLabel("Live URL").fill("ftp://example.test");
  await page.getByLabel("Web").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Enter a full URL starting with http:// or https://.")).toBeVisible();
  await expect(page.getByLabel("Role")).toHaveValue("Lead");
  await page.getByLabel("Live URL").fill("https://example.test");
  await page.getByLabel("Featured position").selectOption("1");
  await page.getByLabel("Web").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByLabel("Featured position")).toHaveValue("1");
  await expect(page.getByLabel("Web")).toBeChecked();

  for (const name of ["one.png", "two.png"]) {
    const buffer = Buffer.concat([PNG, Buffer.from(name)]);
    await page
      .locator('input[name="image"]')
      .setInputFiles({ name, mimeType: "image/png", buffer });
    await page.getByRole("button", { name: "Add image" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Move image up" })).toHaveCount(2);
  await page.getByRole("button", { name: "Move image up" }).last().click();
  await page.getByLabel("Alt text").first().fill("Home page");
  await page.getByRole("button", { name: "Save alt text" }).first().click();
  await expect(page.getByLabel("Alt text").first()).toHaveValue("Home page");
  await page.getByText("Remove image", { exact: true }).first().click();
  await page.getByRole("button", { name: "Yes, remove image" }).click();
  await expect(page.getByRole("button", { name: "Save alt text" })).toHaveCount(1);

  await page.goto("/admin/projects");
  const row = page.getByRole("listitem").filter({ hasText: "Portfolio v5" }).first();
  await expect(row).toContainText("Featured #1");
  await expect(row.locator('[data-locale="en"]')).toContainText("Draft");
});
