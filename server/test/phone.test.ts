import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { pageOf } from "../../phone/links.ts";
import { APP_ID, appLinks } from "../src/appLinks.ts";
import { setup } from "./helpers.ts";

const { ios, scheme } = JSON.parse(readFileSync("phone/app.json", "utf8")).expo;
const web = /WEB_URL = "([^"]+)"/.exec(readFileSync("fly.toml", "utf8"))![1]!;

it("tells iOS which links are the app's, without signing in", async () => {
  const { app } = setup();
  const res = await app.request("/.well-known/apple-app-site-association");
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toContain("application/json");
  expect(await res.json()).toEqual(appLinks);
});
it("is the same app, at the same address, on both sides", () => {
  const { host } = new URL(web);
  expect(APP_ID.slice(APP_ID.indexOf(".") + 1)).toBe(ios.bundleIdentifier);
  expect(ios.associatedDomains).toEqual([`applinks:${host}`]);
  // Without this one the trip doesn't open with no signal.
  expect(ios.infoPlist.WKAppBoundDomains).toEqual([host]);
  expect(readFileSync("phone/App.tsx", "utf8")).toContain(`"${web}"`);
});
it("opens every link that iOS hands to the app", () => {
  for (const { "#": at } of appLinks.applinks.details[0]!.components) {
    const page = at.replace("*", "a_B-9");
    expect(pageOf(`${web}/#${page}`, web)).toBe(`/#${page}`);
    expect(pageOf(`${scheme}:/${page}`, web)).toBe(`/#${page}`);
  }
  expect(pageOf(`${web}/#/t/a1/house/b2/show`, web)).toBe("/#/t/a1/house/b2/show");
});
it("opens nothing else in the app", () => {
  for (const url of [null, "", web, `${web}/`, `${web}/#/`, `${web}/#/connect?state=1`, `${web}/oauth/authorize?x=1`, `${web}.example.com/#/t/a1`, "https://example.com/#/t/a1", `${scheme}://`, `${scheme}://t/a1");alert(1)//`, `${scheme}://t/../../x`]) expect(pageOf(url, web)).toBeNull();
});
it("says what the site listens for about notifications", () => {
  const [phone, web] = ["phone/App.tsx", "web/src/phone.ts"].map((f) => readFileSync(f, "utf8"));
  for (const word of ["wandermentNotifies", "wanderment-notify"]) { expect(phone).toContain(word); expect(web).toContain(word); }
  expect(ios.entitlements["aps-environment"]).toBe("development");
});
