import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestDb, days, makeExperience, makeProfile, makeSkillGroup } from "../helpers/db";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/server/context", () => ({
  getDb: () => holder.db,
  siteUrl: () => new URL("https://example.test"),
}));

import About from "../../src/pages/[locale]/about.astro";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(days(5));
});
afterEach(() => vi.useRealTimers());

async function html(locale: string) {
  const container = await AstroContainer.create();
  return container.renderToString(About, {
    params: { locale },
    request: new Request(`http://localhost/${locale}/about`),
  });
}

async function seed() {
  const db = await createTestDb();
  holder.db = db;
  await makeProfile(db, {
    email: "lan@example.test",
    portraitKey: `${"a".repeat(32)}.png`,
    links: [{ label: "GitHub", url: "https://github.com/lan" }],
    translations: [
      {
        locale: "en",
        displayName: "Lan",
        headline: "Product engineer",
        bioHtml: "<p>English bio</p>",
      },
      {
        locale: "fr",
        displayName: "Lan",
        headline: "Ingénieur produit",
        bioHtml: "<p>Bio française</p>",
      },
    ],
  });
  await makeExperience(db, {
    organization: "Acme",
    startedOn: "2022-03",
    translations: [
      { locale: "en", role: "Lead engineer", summaryHtml: "<p>Built things</p>" },
      { locale: "fr", role: "Ingénieur principal" },
    ],
  });
  await makeExperience(db, {
    organization: "Only English Ltd",
    startedOn: "2019-01",
    endedOn: "2021-12",
    translations: [{ locale: "en", role: "Engineer" }],
  });
  await makeSkillGroup(db, {
    position: 0,
    skills: ["Astro", "SQLite"],
    translations: [{ locale: "en", name: "Web" }],
  });
}

test("about shows bio, experience and skills in the page language with Person JSON-LD", async () => {
  await seed();
  const en = await html("en");
  expect(en).toContain("English bio");
  expect(en).toContain("Lead engineer");
  expect(en).toContain("Only English Ltd");
  expect(en).toContain("Astro · SQLite");
  expect(en).toContain("Mar 2022 – present");
  expect(en).toContain(`src="/media/${"a".repeat(32)}.png"`);
  expect(en).toContain('alt="Portrait of Lan"');
  expect(en).toContain('href="mailto:lan@example.test"');
  expect(en).toContain("Get in touch");
  expect(en).toContain('"@type":"Person"');
  expect(en).toContain('"sameAs":["https://github.com/lan"]');
  expect(en).toContain('<link rel="canonical" href="https://example.test/en/about">');
  expect(en).toContain('<link rel="alternate" hreflang="fr" href="https://example.test/fr/about"');
  expect(en).not.toContain('<link rel="alternate" hreflang="vi"');

  // French: experience rows without a French translation are omitted, so is the English-only skill group.
  const fr = await html("fr");
  expect(fr).toContain("Bio française");
  expect(fr).toContain("Ingénieur principal");
  expect(fr).not.toContain("Only English Ltd");
  expect(fr).not.toContain("English bio");
  expect(fr).not.toContain('data-testid="skills"');
});

test("about without a translated profile shows the notice and noindex and no English content", async () => {
  await seed();
  const viHtml = await html("vi");
  // The link to the English page is inside the notice (the switcher also links /en/about).
  expect(viHtml).toMatch(/data-missing-translation[\s\S]*?href="\/en\/about"[\s\S]*?<\/aside>/);
  expect(viHtml).toContain('content="noindex"');
  expect(viHtml).not.toContain('rel="canonical"');
  expect(viHtml).not.toContain('<link rel="alternate" hreflang="vi"');
  expect(viHtml).not.toContain("English bio");
  expect(viHtml).not.toContain("Product engineer");
  expect(viHtml).not.toContain("Lead engineer");
  expect(viHtml).not.toContain("ld+json");
});
