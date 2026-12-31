// Taxis and rideshares: which apps people use where, and how each is opened from here (the owner's choice, 31 December 2026: this list to start with and what
// the group adds, over only what the group adds). It has to be checked again about once a year, because these apps come and go. A country is here only when the
// app's own site says it runs there, and one that isn't here is said to be unknown, never guessed. What a ride is and who's in it is `shared/taxis.ts`.
import type { Drop } from "./types.ts";

/** When every line below was last checked. Change it only after checking all of them. */
export const CHECKED = "December 2026";

export const APP_IDS = ["uber", "lyft", "bolt", "grab", "gojek", "freenow", "cabify", "careem", "didi"] as const;
export type AppId = (typeof APP_IDS)[number];
export interface RideApp {
  id: AppId;
  name: string;
  /** Its number in the App Store, and its name in Google Play. */
  ios: number;
  android: string;
  site: string;
  /** How many days ahead it takes a booking. Left out where its site doesn't say. */
  ahead?: number;
}
export const RIDE_APPS: Record<AppId, RideApp> = {
  uber: { id: "uber", name: "Uber", ios: 368677368, android: "com.ubercab", site: "https://m.uber.com/", ahead: 90 },
  lyft: { id: "lyft", name: "Lyft", ios: 529379082, android: "me.lyft.android", site: "https://www.lyft.com/", ahead: 90 },
  bolt: { id: "bolt", name: "Bolt", ios: 675033630, android: "ee.mtakso.client", site: "https://bolt.eu/en/rides/", ahead: 90 },
  grab: { id: "grab", name: "Grab", ios: 647268330, android: "com.grabtaxi.passenger", site: "https://www.grab.com/global/download/", ahead: 90 },
  gojek: { id: "gojek", name: "Gojek", ios: 944875099, android: "com.gojek.app", site: "https://www.gojek.com/" },
  freenow: { id: "freenow", name: "Freenow", ios: 357852748, android: "taxi.android.client", site: "https://www.free-now.com/", ahead: 90 },
  cabify: { id: "cabify", name: "Cabify", ios: 476087442, android: "com.cabify.rider", site: "https://cabify.com/en" },
  careem: { id: "careem", name: "Careem", ios: 592978487, android: "com.careem.acma", site: "https://www.careem.com/" },
  didi: { id: "didi", name: "DiDi", ios: 1362398401, android: "com.didiglobal.passenger", site: "https://web.didiglobal.com/" },
};

/** By country, the most widely used first, with what it's called after "in". */
const WHERE: Record<string, [name: string, ...apps: AppId[]]> = {
  CA: ["Canada", "uber", "lyft"],
  US: ["the United States", "uber", "lyft"],
  MX: ["Mexico", "uber", "didi"],
  AR: ["Argentina", "uber", "cabify"],
  BB: ["Barbados", "uber"],
  BO: ["Bolivia", "uber"],
  BR: ["Brazil", "uber"],
  CL: ["Chile", "uber", "cabify", "didi"],
  CO: ["Colombia", "uber", "didi", "cabify"],
  CR: ["Costa Rica", "uber", "didi"],
  DO: ["the Dominican Republic", "uber", "didi"],
  EC: ["Ecuador", "uber", "didi"],
  GT: ["Guatemala", "uber"],
  JM: ["Jamaica", "uber"],
  PA: ["Panama", "uber", "didi"],
  PE: ["Peru", "uber", "cabify", "didi"],
  UY: ["Uruguay", "uber", "cabify"],
  AT: ["Austria", "uber", "bolt", "freenow"],
  BE: ["Belgium", "uber", "bolt"],
  CH: ["Switzerland", "uber", "bolt"],
  CZ: ["Czechia", "bolt", "uber"],
  DE: ["Germany", "uber", "freenow", "bolt"],
  DK: ["Denmark", "uber", "bolt"],
  EE: ["Estonia", "bolt", "uber"],
  ES: ["Spain", "uber", "cabify", "bolt", "freenow"],
  FI: ["Finland", "uber", "bolt"],
  FR: ["France", "uber", "bolt", "freenow"],
  GB: ["the United Kingdom", "uber", "bolt", "freenow"],
  GR: ["Greece", "uber", "freenow", "bolt"],
  HR: ["Croatia", "uber", "bolt"],
  HU: ["Hungary", "bolt", "uber"],
  IE: ["Ireland", "freenow", "uber", "bolt"],
  IT: ["Italy", "uber", "freenow", "bolt"],
  LT: ["Lithuania", "bolt", "uber"],
  LU: ["Luxembourg", "uber"],
  LV: ["Latvia", "bolt"],
  MT: ["Malta", "bolt", "uber"],
  NL: ["the Netherlands", "uber", "bolt"],
  NO: ["Norway", "uber", "bolt"],
  PL: ["Poland", "uber", "bolt", "freenow"],
  PT: ["Portugal", "uber", "bolt"],
  RO: ["Romania", "uber", "bolt"],
  SE: ["Sweden", "uber", "bolt"],
  SI: ["Slovenia", "bolt", "uber"],
  SK: ["Slovakia", "bolt", "uber"],
  TR: ["Turkey", "uber"],
  EG: ["Egypt", "uber", "careem"],
  KE: ["Kenya", "uber", "bolt"],
  MA: ["Morocco", "careem"],
  ZA: ["South Africa", "uber", "bolt"],
  AE: ["the United Arab Emirates", "careem", "uber"],
  BH: ["Bahrain", "careem", "uber"],
  JO: ["Jordan", "careem", "uber"],
  KW: ["Kuwait", "careem", "uber"],
  QA: ["Qatar", "uber"],
  SA: ["Saudi Arabia", "careem", "uber"],
  HK: ["Hong Kong", "uber"],
  IN: ["India", "uber"],
  JP: ["Japan", "uber"],
  KR: ["South Korea", "uber"],
  LK: ["Sri Lanka", "uber"],
  TW: ["Taiwan", "uber"],
  ID: ["Indonesia", "grab", "gojek"],
  KH: ["Cambodia", "grab"],
  MY: ["Malaysia", "grab", "bolt"],
  PH: ["the Philippines", "grab"],
  SG: ["Singapore", "grab", "gojek"],
  TH: ["Thailand", "grab", "bolt"],
  VN: ["Vietnam", "grab"],
  AU: ["Australia", "uber", "didi"],
  NZ: ["New Zealand", "uber", "didi"],
};
/** Where people look for Uber out of habit and it isn't there: Grab took over its business in all of these. */
const NO_UBER = ["ID", "KH", "MY", "PH", "SG", "TH", "VN"];
/** Where an app takes bookings for less time ahead than elsewhere. */
const SHORTER: Record<string, Partial<Record<AppId, number>>> = { DO: { uber: 30 } };

export interface AppsThere { country: string; apps: RideApp[]; /** One people might look for that doesn't run there. */ missing: string | null }
/** What people use in a country, by its two letters. Null is that we don't know. */
export function appsIn(code: string | null | undefined): AppsThere | null {
  const here = code ? WHERE[code] : undefined;
  if (!here) return null;
  const [country, ...apps] = here;
  return { country, apps: apps.map((id) => ({ ...RIDE_APPS[id], ...(SHORTER[code!]?.[id] ? { ahead: SHORTER[code!]![id] } : {}) })), missing: NO_UBER.includes(code!) ? RIDE_APPS.uber.name : null };
}
export const KNOWN_COUNTRIES: readonly string[] = Object.keys(WHERE);

/** Which country a time zone is in, old names included. An airport, a place that was looked up and the trip itself all have one, so nothing more is looked up. */
const ZONES: Record<string, string> = {
  CA: "America/Atikokan America/Blanc-Sablon America/Cambridge_Bay America/Coral_Harbour America/Creston America/Dawson America/Dawson_Creek America/Edmonton America/Fort_Nelson America/Glace_Bay America/Goose_Bay America/Halifax America/Inuvik America/Iqaluit America/Moncton America/Montreal America/Rankin_Inlet America/Regina America/Resolute America/St_Johns America/Swift_Current America/Thunder_Bay America/Toronto America/Vancouver America/Whitehorse America/Winnipeg America/Yellowknife",
  US: "America/Adak America/Anchorage America/Boise America/Chicago America/Denver America/Detroit America/Indiana/Indianapolis America/Indiana/Knox America/Indiana/Marengo America/Indiana/Petersburg America/Indiana/Tell_City America/Indiana/Vevay America/Indiana/Vincennes America/Indiana/Winamac America/Indianapolis America/Juneau America/Kentucky/Louisville America/Kentucky/Monticello America/Los_Angeles America/Louisville America/Menominee America/Metlakatla America/New_York America/Nome America/North_Dakota/Beulah America/North_Dakota/Center America/North_Dakota/New_Salem America/Phoenix America/Sitka America/Yakutat Pacific/Honolulu",
  MX: "America/Bahia_Banderas America/Cancun America/Chihuahua America/Ciudad_Juarez America/Hermosillo America/Matamoros America/Mazatlan America/Merida America/Mexico_City America/Monterrey America/Ojinaga America/Tijuana",
  AR: "America/Argentina/Buenos_Aires America/Argentina/Catamarca America/Argentina/Cordoba America/Argentina/Jujuy America/Argentina/La_Rioja America/Argentina/Mendoza America/Argentina/Rio_Gallegos America/Argentina/Salta America/Argentina/San_Juan America/Argentina/San_Luis America/Argentina/Tucuman America/Argentina/Ushuaia America/Buenos_Aires America/Catamarca America/Cordoba America/Jujuy America/Mendoza",
  BB: "America/Barbados",
  BO: "America/La_Paz",
  BR: "America/Araguaina America/Bahia America/Belem America/Boa_Vista America/Campo_Grande America/Cuiaba America/Eirunepe America/Fortaleza America/Maceio America/Manaus America/Noronha America/Porto_Velho America/Recife America/Rio_Branco America/Santarem America/Sao_Paulo",
  CL: "America/Coyhaique America/Punta_Arenas America/Santiago Pacific/Easter",
  CO: "America/Bogota",
  CR: "America/Costa_Rica",
  DO: "America/Santo_Domingo",
  EC: "America/Guayaquil Pacific/Galapagos",
  GT: "America/Guatemala",
  JM: "America/Jamaica",
  PA: "America/Panama",
  PE: "America/Lima",
  UY: "America/Montevideo",
  AT: "Europe/Vienna",
  BE: "Europe/Brussels",
  CH: "Europe/Zurich",
  CZ: "Europe/Prague",
  DE: "Europe/Berlin Europe/Busingen",
  DK: "Europe/Copenhagen",
  EE: "Europe/Tallinn",
  ES: "Africa/Ceuta Atlantic/Canary Europe/Madrid",
  FI: "Europe/Helsinki",
  FR: "Europe/Paris",
  GB: "Europe/London",
  GR: "Europe/Athens",
  HR: "Europe/Zagreb",
  HU: "Europe/Budapest",
  IE: "Europe/Dublin",
  IT: "Europe/Rome",
  LT: "Europe/Vilnius",
  LU: "Europe/Luxembourg",
  LV: "Europe/Riga",
  MT: "Europe/Malta",
  NL: "Europe/Amsterdam",
  NO: "Europe/Oslo",
  PL: "Europe/Warsaw",
  PT: "Atlantic/Azores Atlantic/Madeira Europe/Lisbon",
  RO: "Europe/Bucharest",
  SE: "Europe/Stockholm",
  SI: "Europe/Ljubljana",
  SK: "Europe/Bratislava",
  TR: "Europe/Istanbul",
  EG: "Africa/Cairo",
  KE: "Africa/Nairobi",
  MA: "Africa/Casablanca",
  ZA: "Africa/Johannesburg",
  AE: "Asia/Dubai",
  BH: "Asia/Bahrain",
  JO: "Asia/Amman",
  KW: "Asia/Kuwait",
  QA: "Asia/Qatar",
  SA: "Asia/Riyadh",
  HK: "Asia/Hong_Kong",
  IN: "Asia/Calcutta Asia/Kolkata",
  JP: "Asia/Tokyo",
  KR: "Asia/Seoul",
  LK: "Asia/Colombo",
  TW: "Asia/Taipei",
  ID: "Asia/Jakarta Asia/Jayapura Asia/Makassar Asia/Pontianak",
  KH: "Asia/Phnom_Penh",
  MY: "Asia/Kuala_Lumpur Asia/Kuching",
  PH: "Asia/Manila",
  SG: "Asia/Singapore",
  TH: "Asia/Bangkok",
  VN: "Asia/Ho_Chi_Minh Asia/Saigon",
  AU: "Antarctica/Macquarie Australia/Adelaide Australia/Brisbane Australia/Broken_Hill Australia/Darwin Australia/Eucla Australia/Hobart Australia/Lindeman Australia/Lord_Howe Australia/Melbourne Australia/Perth Australia/Sydney",
  NZ: "Pacific/Auckland Pacific/Chatham",
};
const COUNTRY_OF = new Map(Object.entries(ZONES).flatMap(([code, zones]) => zones.split(" ").map((z) => [z, code] as const)));
/** A country's two letters, or null for one that isn't in this list. */
export const countryOf = (zone: string | null | undefined): string | null => (zone && COUNTRY_OF.get(zone)) || null;

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The app that somebody means: "Uber", "uber" or "Free Now". What isn't one of these is a taxi or something of their own. */
export const appNamed = (words: string): RideApp | undefined => Object.values(RIDE_APPS).find((a) => plain(a.name) === plain(words));

/** What a phone is, for where an app is opened from. */
export type Phone = "ios" | "android" | null;
/** An iPad says it's a Mac, and is told apart by being touched. */
export const phoneOf = (agent: string, touches: number): Phone => (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touches > 1) ? "ios" : /Android/.test(agent) ? "android" : null);

/** Only Uber says how a link can carry where someone is going (https://developer.uber.com/docs/riders/ride-requests/tutorials/deep-links/introduction). It needs
 *  the spot, and shows it only with a name or an address. */
export const takesPlace = (app: Pick<RideApp, "id">): boolean => app.id === "uber";
/**
 * What opens an app. Uber's own link opens it with where they're going filled in, and nothing else about the trip or who's going. The others say nothing about
 * a link that opens them, so on a phone it's their page in the store, which has an Open button once it's there.
 */
export function openLink(app: RideApp, drop: Drop | null, phone: Phone): string {
  if (app.id === "uber") return `https://m.uber.com/ul/?action=setPickup&pickup=my_location${drop ? `&dropoff[latitude]=${drop.lat}&dropoff[longitude]=${drop.lng}&dropoff[nickname]=${encodeURIComponent(drop.name)}&dropoff[formatted_address]=${encodeURIComponent(drop.name)}` : ""}`;
  return phone === "ios" ? `https://apps.apple.com/app/id${app.ios}` : phone === "android" ? `https://play.google.com/store/apps/details?id=${app.android}` : app.site;
}
