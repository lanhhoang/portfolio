import { expect, test } from "vitest";
import { visitorCountry } from "../../src/lib/server/visitor";

const request = (headers: Record<string, string> = {}, cf?: { country: string }) =>
  Object.assign(new Request("http://localhost/", { headers }), cf && { cf });

test("the country comes from the header in any case, then from request.cf, else it is unknown", () => {
  expect(visitorCountry(request({ "cf-ipcountry": "vn" }))).toBe("VN");
  expect(visitorCountry(request({}, { country: "FR" }))).toBe("FR");
  expect(visitorCountry(request({ "cf-ipcountry": "VN" }, { country: "FR" }))).toBe("VN");
  expect(visitorCountry(request())).toBeNull();
});
