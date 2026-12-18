import { expect, test } from "vitest";
import { formatDate, formatPeriod, formatYearMonth, isoDate } from "../../src/lib/i18n/format";

test("dates are formatted in UTC in the page language", () => {
  const date = new Date("2026-06-01T23:30:00Z");
  expect(formatDate(date, "en")).toBe("June 1, 2026");
  expect(formatDate(date, "fr")).toBe("1 juin 2026");
  expect(formatDate(date, "vi")).toBe("1 tháng 6, 2026");
  expect(isoDate(date)).toBe("2026-06-01");
});

test("calendar months and periods keep the open end as the localized word for present", () => {
  expect(formatYearMonth("2024-03", "en")).toBe("Mar 2024");
  expect(formatYearMonth("2024-03-15", "en")).toBe("Mar 2024");
  expect(formatPeriod("2022-03", null, "en", "present")).toBe("Mar 2022 – present");
  expect(formatPeriod("2019-01", "2021-12", "en", "present")).toBe("Jan 2019 – Dec 2021");
  expect(formatPeriod(null, null, "en", "present")).toBe("");
});
