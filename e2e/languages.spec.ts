import { expect, type Page, test } from "@playwright/test";
import { login, resetAuthState, sql } from "./fixtures";

const HEADLINES = { en: "Product engineer", fr: "Ingénieure produit", vi: "Kỹ sư sản phẩm" };

// The languages and the profile are global: a failed test must not leave them behind for other specs.
async function clean() {
  await sql("delete from site_settings");
  await sql("delete from contact_messages");
  await sql("delete from profile_translations");
  await sql("delete from profile");
}

test.beforeEach(async () => {
  await resetAuthState();
  await clean();
  await sql("insert into profile (id, updated_at) values (1, 1)");
  for (const [locale, headline] of Object.entries(HEADLINES)) {
    await sql(
      "insert into profile_translations (profile_id, locale, display_name, headline) values (1, ?, 'Ada', ?)",
      [locale, headline],
    );
  }
});
test.afterEach(clean);

const turnFrenchOff = (openingSoon = 0) =>
  sql(
    "insert or replace into site_settings (id, opening_soon, public_locales, updated_at) values (1, ?, ?, 1)",
    [openingSoon, '["en","vi"]'],
  );

test("with only English public, the theme button sits beside the name on phones", async ({
  page,
}) => {
  await sql(
    "insert or replace into site_settings (id, opening_soon, public_locales, updated_at) values (1, 0, ?, 1)",
    ['["en"]'],
  );
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/en");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("header a[data-language]")).toHaveCount(0);
    const contact = await page.locator('header a[href$="/contact"]').boundingBox();
    const theme = await page.locator("header [data-theme-toggle]").boundingBox();
    const name = await page.locator("header a").first().boundingBox();
    if (!contact || !theme || !name) throw new Error(`${width}px: a header element is missing`);
    expect(Math.abs(theme.y - name.y), `${width}px: level with the name`).toBeLessThanOrEqual(1);
    if (width < 768) {
      expect(contact.y, `${width}px: Contact below`).toBeGreaterThanOrEqual(theme.y + theme.height);
    } else {
      expect(Math.abs(theme.y - contact.y), `${width}px: one row`).toBeLessThanOrEqual(1);
      expect(theme.x, `${width}px: no overlap`).toBeGreaterThanOrEqual(contact.x + contact.width);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${width}px: no sideways scroll`).toBeLessThanOrEqual(0);
  }
});

/** Ticks exactly these languages in the admin and saves. */
async function choose(page: Page, on: { fr: boolean; vi: boolean }) {
  await page.goto("/admin/languages");
  await page.getByLabel("Français", { exact: true }).setChecked(on.fr);
  await page.getByLabel("Tiếng Việt", { exact: true }).setChecked(on.vi);
  await page.getByRole("button", { name: "Save languages" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByLabel("Français", { exact: true })).toBeChecked({ checked: on.fr });
  await expect(page.getByLabel("Tiếng Việt", { exact: true })).toBeChecked({ checked: on.vi });
}

test("the owner turns languages off and on, and the public site follows", async ({ page }) => {
  const button = page.locator("header a[data-language]");
  const french = page.locator('link[hreflang="fr"]');
  await login(page);
  await page.goto("/admin/languages");
  const english = page.getByLabel("English (default, always on)");
  await expect(english).toBeChecked();
  await expect(english).toBeDisabled();
  await page.goto("/en/about");
  await expect(french).toHaveCount(1);
  await expect(button).toHaveAttribute("data-language", "fr");

  await choose(page, { fr: false, vi: true });
  await page.goto("/fr/about");
  await expect(page).toHaveURL(/\/en\/about$/);
  await expect(french).toHaveCount(0);
  await button.click();
  await expect(page).toHaveURL(/\/vi\/about$/);

  await choose(page, { fr: false, vi: false });
  // The click above saved Vietnamese, which is off now.
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('header a[href="/en/contact"]')).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Language" })).toHaveCount(0);

  await choose(page, { fr: true, vi: true });
  await page.goto("/fr/about");
  await expect(page).toHaveURL(/\/fr\/about$/);
  await expect(button).toHaveAttribute("data-language", "vi");
});

test("a contact form left open in a language that is then turned off still sends", async ({
  page,
}) => {
  await page.goto("/fr/contact");
  await turnFrenchOff();
  await page.getByLabel("Nom", { exact: true }).fill("Ada Lovelace");
  await page.getByLabel("E-mail", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Objet", { exact: true }).fill("Formulaire ouvert");
  await page.getByLabel("Message", { exact: true }).fill("Bonjour !");
  await page.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(page).toHaveURL(/\/en\/contact\?sent=1$/);
  await expect(page.getByTestId("contact-sent")).toBeVisible();
  expect(await sql("select subject from contact_messages")).toMatchObject([
    { subject: "Formulaire ouvert" },
  ]);
});

test("while the opening page is on, a turned-off language opens a public opening page", async ({
  page,
}) => {
  await turnFrenchOff(1);
  await page.goto("/fr/blog/x");
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByText("This site opens soon.")).toBeVisible();
  await expect(page.locator("a[data-language]")).toHaveAttribute("data-language", "vi");
});
