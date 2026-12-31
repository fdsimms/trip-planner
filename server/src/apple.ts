import { createHash, createPrivateKey, type KeyObject, sign } from "node:crypto";
import { type ClientHttp2Session, connect } from "node:http2";
import { APP_ID } from "./appLinks.ts";
import type { How, Iphone, Push } from "./push.ts";

// Sends notifications to the iPhone app, through Apple. It only takes HTTP/2, so `fetch` can't. One for a browser, or for the site on a Home Screen, goes another way
// (push.ts). https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns

/** The owner's team at Apple, and the iPhone app's bundle identifier. */
const [, TEAM, APP] = /^([^.]+)\.(.+)$/.exec(APP_ID)!;

/** Whether something could be an address from Apple. */
export const isToken = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{32,400}$/i.test(x);

/** Apple wants a new pass at least every hour, and no more often than every 20 minutes. */
const PASS_LASTS = 40 * 60_000;
/** A connection that's been quiet is closed, since one that has silently died would hold up the next one. */
const QUIET = 60_000;
const PATIENCE = 5000;

export class Apple {
  private key: KeyObject;
  private keyId: string;
  private hosts: { real: string; test: string };
  private open = new Map<string, ClientHttp2Session>();
  private pass = { text: "", at: 0 };

  /** `key` is what's in the .p8 file Apple gives out. */
  constructor(key: string, keyId: string, hosts = { real: "https://api.push.apple.com", test: "https://api.sandbox.push.apple.com" }) {
    this.key = createPrivateKey(key.replaceAll("\\n", "\n"));
    this.keyId = keyId;
    this.hosts = hosts;
  }

  /** Null when the app is gone from that phone, and otherwise where it was taken, which may be the other service than the one asked for. */
  notify(to: Iphone, { title, body, url, tag }: Push, { goodFor, urgent }: How): Promise<Iphone | null> {
    // It's sent again when Apple doesn't answer in time, and with one name for both, a phone that got both shows one.
    const headers = { "apns-topic": APP, "apns-push-type": "alert", "apns-priority": urgent ? "10" : "5", "apns-expiration": String(Math.floor(Date.now() / 1000) + goodFor), "apns-collapse-id": createHash("sha256").update(tag).digest("base64url") };
    // Expo gives the app what's in `body`, and nothing else (phone/App.tsx).
    return this.deliver(to, headers, { aps: { alert: { title, body }, sound: "default" }, body: { url } });
  }

  private async deliver(to: Iphone, headers: Record<string, string>, payload: object): Promise<Iphone | null> {
    // The phone doesn't say which service its address is from, and the wrong one answers that there's no such address. A key can be for only one
    // of them as well.
    let notOurs = "";
    for (const test of [to.test, !to.test]) {
      const { status, reason } = await this.post(test, to.token, headers, payload);
      if (status === 200) return { token: to.token, test };
      if (status === 410) return null;
      if (reason === "BadEnvironmentKeyIdInToken") notOurs = test ? "Sandbox" : "Production";
      else if (reason !== "BadDeviceToken") throw new Error(`Apple answered ${status} ${reason}`);
    }
    if (notOurs) throw new Error(`The key from Apple isn't for ${notOurs}, which this phone's app needs. Make one for ${notOurs} and set APPLE_KEY and APPLE_KEY_ID to it.`);
    return null;
  }

  private async post(test: boolean, token: string, headers: Record<string, string>, payload: object) {
    const host = test ? this.hosts.test : this.hosts.real;
    const on = this.connection(host);
    try {
      return await this.ask(on, token, headers, payload);
    } catch {
      // The connection may have been the problem, so once more on a new one.
      on.destroy();
      if (this.open.get(host) === on) this.open.delete(host);
      return this.ask(this.connection(host), token, headers, payload);
    }
  }

  private ask(on: ClientHttp2Session, token: string, headers: Record<string, string>, payload: object): Promise<{ status: number; reason: string }> {
    return new Promise((resolve, reject) => {
      const req = on.request({
        ":method": "POST",
        ":path": `/3/device/${token}`,
        authorization: `bearer ${this.passNow()}`,
        ...headers,
      });
      let status = 0;
      let body = "";
      req.setEncoding("utf8");
      req.setTimeout(PATIENCE, () => req.destroy(new Error("Apple didn't answer")));
      req.on("response", (h) => (status = Number(h[":status"])));
      req.on("data", (d: string) => (body += d));
      req.on("error", reject);
      req.on("close", () => {
        if (!status) return reject(new Error("The connection to Apple closed"));
        let reason = "";
        try {
          reason = body ? String((JSON.parse(body) as { reason?: unknown }).reason) : "";
        } catch {
          // Not from Apple itself. The status says enough.
        }
        resolve({ status, reason });
      });
      req.end(JSON.stringify(payload));
    });
  }

  private connection(host: string): ClientHttp2Session {
    const now = this.open.get(host);
    if (now && !now.closed && !now.destroyed) return now;
    const s = connect(host);
    const drop = () => this.open.get(host) === s && this.open.delete(host);
    // What was being sent on it hears about it too, and that's where it's dealt with.
    s.on("error", drop);
    s.on("goaway", drop);
    s.on("close", drop);
    s.setTimeout(QUIET, () => s.close());
    this.open.set(host, s);
    return s;
  }

  private passNow(): string {
    if (Date.now() - this.pass.at > PASS_LASTS) {
      const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
      const text = `${part({ alg: "ES256", kid: this.keyId })}.${part({ iss: TEAM, iat: Math.floor(Date.now() / 1000) })}`;
      this.pass = { text: `${text}.${sign("sha256", Buffer.from(text), { key: this.key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`, at: Date.now() };
    }
    return this.pass.text;
  }
}
