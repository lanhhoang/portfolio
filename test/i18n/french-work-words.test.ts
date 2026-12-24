import { expect, test } from "vitest";
import { fr } from "../../src/lib/i18n/dictionaries/fr";

// "Réalisations" is too long for the phone header and pushes the home link to a second line.
test("French calls the work section Projets everywhere", () => {
  expect(fr.nav.work).toBe("Projets");
  expect(fr.work.title).toBe("Projets");
  expect(fr.home.workHeading).toBe("Projets choisis");
  expect(fr.home.allWork).toBe("Tous les projets");
  expect(fr.work.back).toBe("Tous les projets");
  expect(fr.opening.note).toBe("Je prépare encore les projets à présenter ici.");
  // The hidden heading over the list must not repeat the page title.
  expect(fr.work.results).toBe("Liste des projets");
  expect(JSON.stringify(fr)).not.toMatch(/réalisation/i);
});
