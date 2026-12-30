import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APP_NAME } from "../../shared/app.ts";

it("is called the same thing in the files that can't take the name from the code", () => {
  const html = readFileSync("web/index.html", "utf8");
  const manifest = JSON.parse(readFileSync("web/public/manifest.webmanifest", "utf8"));
  expect(html).toContain(`<title>${APP_NAME}</title>`);
  expect(html).toContain(`name="apple-mobile-web-app-title" content="${APP_NAME}"`);
  expect([manifest.name, manifest.short_name]).toEqual([APP_NAME, APP_NAME]);
  expect(JSON.parse(readFileSync("phone/app.json", "utf8")).expo.name).toBe(APP_NAME);
});
