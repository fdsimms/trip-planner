import type { News } from "./news.ts";
import type { Change } from "./changes.ts";
import type { PayWays } from "./pay.ts";
import type { SentIn } from "./sent.ts";
import type { CancelPolicy } from "./refunds.ts";
import type { Owes } from "./costs.ts";
import type { OwnLine } from "./off.ts";
// What the server sends and the web app shows.

/** What money can be in. What people owe is settled in each by itself, since nobody agreed on a rate. Only a rough total is in one (shared/total.ts). */
export const CURRENCIES = [
  "CAD", "USD", "MXN", "THB", "EUR", "GBP", "JPY", "AED", "AUD", "BRL", "CHF", "COP", "CRC", "CZK", "DKK", "HKD", "HUF", "IDR", "INR", "ISK", "KRW", "MAD", "MYR", "NOK", "NZD", "PEN", "PHP", "PLN", "SEK", "SGD", "TRY",
  "TWD", "VND", "ZAR",
] as const;
export type Currency = (typeof CURRENCIES)[number];
export const CURRENCY_NAMES: Record<Currency, string> = { CAD: "Canadian dollars", USD: "US dollars", MXN: "Mexican pesos", THB: "Thai baht", EUR: "Euros", GBP: "British pounds", JPY: "Japanese yen",
  AED: "Emirati dirhams", AUD: "Australian dollars", BRL: "Brazilian reais", CHF: "Swiss francs", COP: "Colombian pesos", CRC: "Costa Rican colones", CZK: "Czech crowns", DKK: "Danish crowns", HKD: "Hong Kong dollars",
  HUF: "Hungarian forints", IDR: "Indonesian rupiah", INR: "Indian rupees", ISK: "Icelandic crowns", KRW: "South Korean won", MAD: "Moroccan dirhams", MYR: "Malaysian ringgit", NOK: "Norwegian crowns",
  NZD: "New Zealand dollars", PEN: "Peruvian soles", PHP: "Philippine pesos", PLN: "Polish zlotys", SEK: "Swedish crowns", SGD: "Singapore dollars", TRY: "Turkish lira", TWD: "New Taiwan dollars", VND: "Vietnamese dong",
  ZAR: "South African rand",
};
/** The ones with nothing smaller than one of them. */
export const WHOLE_ONLY: readonly string[] = ["JPY", "KRW", "VND", "ISK"];

/** The parts of a house people look at, one at a time, in this order. What's around it is always first. Only whoever is bringing a pet has "pets" (`partsFor`,
 *  shared/rules.ts). */
export const PARTS = ["around", "room", "stairs", "nearby", "pets", "cost"] as const;
export type Part = (typeof PARTS)[number];

export type Answer = "works" | "unsure" | "no";

/** What someone wants from a house. Every house is checked against it (parts.ts). */
export interface Wants {
  around: "nature" | "town" | "either";
  neighbors: "far" | "fine";
  stairs: "few" | "fine";
  shower: "own" | "fine";
  more: string;
  /** What they can spend on one (shared/spend.ts). Not there until they've been asked. */
  spend?: Spend;
  /** The planner who said what they can spend, for somebody who said the rest themselves. */
  spendBy?: string;
  /** What's different at one stop, by the stop's id, and only what's different (shared/wants.ts). */
  at?: Record<string, StopWants>;
}
export type StopWants = Partial<Omit<Wants, "more" | "at" | "spendBy">>;
/** The most someone can spend, a night, for their own part. */
export interface Max { max: number; currency: Currency }
/** "private" is that they'd rather not say, which is an answer: they aren't asked again. */
export type Spend = "any" | "private" | Max;

export interface Nearby {
  what: string;
  minutes: number;
  how: "walk" | "drive";
}

export const KINDS = ["house", "apartment", "cabin", "hotel", "campsite", "unknown"] as const;

/** What the planner knows about a house. "unknown" and null mean nobody knows yet, and the app says so. */
export interface StayFacts {
  title: string;
  town: string;
  url: string;
  kind: (typeof KINDS)[number];
  /** Where it's booked or listed, when the link doesn't say (bookedOn, shared/parts.ts). */
  via: string;
  address: string;
  lat: number | null;
  lng: number | null;
  /** Whether the address is the real one. Airbnb gives it only after booking. */
  spot: "exact" | "rough";
  around: "town" | "edge" | "alone" | "unknown";
  neighbors: "next" | "near" | "far" | "unknown";
  aroundNote: string;
  doorSteps: number | null;
  stairsNote: string;
  nearby: Nearby[];
  nearbyNote: string;
  totalCents: number | null;
  currency: Currency;
  /** Which refund policy it has (shared/refunds.ts). A named one sets the three fields under it from the first night. */
  cancelPolicy: CancelPolicy;
  /** The last day to cancel and get everything back. */
  cancelBy: string | null;
  /** The last day to get part of it back, and how much of it. */
  partBy: string | null;
  partPercent: number | null;
  costNote: string;
  /** Whether pets can stay, by what the rules are about (`petKey`, shared/pets.ts). One that isn't here isn't known. */
  pets: Record<string, "yes" | "no">;
  /** What the place asks for pets, on top of its price. 0 is no fee, and null isn't known. */
  petFeeCents: number | null;
  /** The most each pet can weigh, when the place has a limit. */
  petLimit: Weight | null;
  petRules: string;
  /** The code for the door or the lockbox. */
  doorCode: string;
  /** What people need once they're there: when to arrive, the Wi-Fi. */
  arriveNote: string;
  /** The earliest to check in and the latest to check out, "16:00", on the clock where the place is. "" when nobody knows. */
  checkInFrom: string;
  checkOutBy: string;
  /** What to do on the way out: where the keys go, the trash. */
  leaveNote: string;
  confirmation: string;
  /** The hotel's number or the host's, or "". A copy kept on a phone from before doesn't have it. */
  phone?: string;
  checkIn: string | null;
  checkOut: string | null;
  answerBy: string | null;
  booked: boolean;
  /** Who's staying there, by id, when the group is split. Empty is everyone. */
  who: string[];
  /** Off while the planner is still filling it in: nobody else sees it. */
  shown: boolean;
}

export interface Room {
  id: string;
  name: string;
  bed: string;
  /** Steps from the front door's floor up to it. */
  steps: number | null;
  shower: "own" | "shared" | "unknown";
  note: string;
  people: string[];
}

export const PHOTO_KINDS = ["road", "above", "listing", "room", "stairs", "nearby"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export interface Photo {
  id: string;
  kind: PhotoKind;
  roomId: string | null;
}

export interface GivenAnswer {
  personId: string;
  part: Part;
  answer: Answer;
  note: string;
  /** What they looked at has changed since, so it doesn't count until they look again. */
  stale: boolean;
  /** The planner who answered for them. Null when they did it themselves. */
  by?: string | null;
}

export interface Comment {
  id: string;
  personId: string;
  text: string;
  at: string;
}

/** What's been said about one thing, as far as this person may see it. */
export interface Talk {
  count: number;
  /** Null for a place you're staying at and haven't answered all of yet. */
  comments: Comment[] | null;
  /** Who wrote each one you haven't been shown, oldest first. */
  unread: string[];
}

export interface Stay extends StayFacts {
  talk: Talk;
  id: string;
  rooms: Room[];
  photos: Photo[];
  /** Everyone's for the planner, and only your own for anyone else. */
  answers: GivenAnswer[];
  /** Who's bringing a pet there, by id. A copy kept on a phone from before doesn't have it. */
  petPeople: string[];
  /** Names what you're being shown of each part. It's sent back with an answer, so nobody answers about something else. */
  keys: Partial<Record<Part, string>>;
  /** For a planner: the same for each part they can answer for someone else, by person. What somebody answered themselves isn't there. */
  keysFor?: Record<string, Partial<Record<Part, string>>>;
  /** The same for a hotel's one page (shared/hotel.ts): yours, and for a planner, that of everyone they can answer for. */
  whole?: string;
  wholeFor?: Record<string, string>;
}

/** What the drawing at the top of a trip shows (web/src/art.tsx). A planner picks it. */
export const SCENES = ["harbor", "mountains", "beach", "city", "lake", "desert", "jungle"] as const;
export type Scene = (typeof SCENES)[number];

/** The days someone is there for, when it isn't the whole trip. Null means from the first day, or to the last. */
export interface Away {
  arrives: string | null;
  leaves: string | null;
}

/** Whether someone uses the app. A planner answers for whoever doesn't, and a child isn't asked anything (shared/asked.ts). */
export const USES_APP = ["yes", "no", "child"] as const;
export type UsesApp = (typeof USES_APP)[number];

export interface Person extends Away {
  id: string;
  name: string;
  /** Their color, behind their initial wherever they're shown (web/src/art.tsx). */
  color: number;
  planner: boolean;
  /** Has opened their link. */
  joined: boolean;
  /** A copy kept on a phone from before doesn't have it. */
  app?: UsesApp;
  /** What they sign in with, once they've added it. Only they and the planners are sent it. */
  email: string | null;
  /** Nothing is waiting for them. The web app no longer draws it, but a page that was already open still reads it. */
  ready: boolean;
  /** The same for everyone who shares their money (`pursesOf`, shared/purse.ts). */
  purse?: string | null;
  /** How to pay them back, for everyone on the trip. A copy kept on a phone from before doesn't have it. */
  pay?: PayWays;
  /** Their phone number, for everyone on the trip, or "" without one. A copy kept on a phone from before doesn't have it. */
  phone?: string;
  /** The planner who put it in for them, and when. Null once it's their own. Only they and the planners are sent it. */
  phoneBy?: PhoneBy | null;
  /** Only the planner is sent anyone else's. */
  wants: Wants | null;
  /** The planner who said it for them. Null when they did it themselves. */
  wantsBy?: string | null;
  /** How many open questions they haven't answered. Only the planner is sent it, and never what anyone picked. */
  unanswered?: number;
  /** Their own link, which signs them in. Only the planner is sent it. */
  token?: string;
  /** When their link was sent, or marked as sent. Only the planner is sent it. */
  linkSent?: string | null;
  /** What they said when they told the planners they're not coming anymore: "" when they said nothing more, null when they haven't. Only they and the planners are sent it. */
  leaving?: string | null;
  /** For a planner: taking them off keeps them under Not coming, because they're part of something. Without anything, they're just deleted. */
  kept?: boolean;
}
/** A pet that's coming. Everyone on the trip sees it. */
export const PET_KINDS = ["dog", "cat", "other"] as const;
export type PetKind = (typeof PET_KINDS)[number];
export const WEIGHT_UNITS = ["lb", "kg"] as const;
/** As it was typed, since a limit abroad can be in either. */
export interface Weight { amount: number; unit: (typeof WEIGHT_UNITS)[number] }
export interface Pet {
  id: string;
  name: string;
  kind: PetKind;
  /** Behind its head wherever it's shown, like a person's. */
  color: number;
  /** Many places have a limit. Null until somebody adds it. */
  weight: Weight | null;
  /** What else a host should know. */
  note: string;
  /** What somebody said when they were asked who's a good dog. It's only for fun. */
  good: boolean;
  /** Who's bringing it, of everyone who's coming. There's always somebody. */
  people: string[];
}
/** Someone who was coming and isn't anymore, for their name beside what they paid, said and owe. */
export type NotComing = Pick<Person, "id" | "name" | "color" | "pay">;

/** How someone is getting to the trip, or home from it. */
export const HOWS = ["fly", "drive", "ride", "train", "bus", "ferry", "other"] as const;
export type How = (typeof HOWS)[number];
export const WAYS = ["there", "home"] as const;
export type Way = (typeof WAYS)[number];
export interface Travel {
  personId: string;
  way: Way;
  how: How;
  /** When they get there, or when they leave for home. The day is the person's `arrives` or `leaves`. */
  at: string | null;
  note: string;
}
export interface Car {
  id: string;
  title: string;
  driver: string | null;
  /** The driver's included. */
  seats: number;
  note: string;
  /** Who was driving it, when they aren't coming anymore and nobody has taken over. */
  leftBy?: string | null;
  /** Everyone in it but the driver. */
  riders: string[];
  addedBy: string | null;
}

export const ITEM_KINDS = ["do", "eat", "drive", "flight", "train", "bus", "boat", "car", "other"] as const;
/** What the plan's own form, Claude's and an email's can be, and a taxi or rideshare, which has a form of its own (shared/taxis.ts). */
export type ItemKind = (typeof ITEM_KINDS)[number] | "taxi";

/** What an activity's icon can be (shared/activities.ts). */
export const ACTIVITIES = ["hike", "swim", "sail", "bike", "snow", "animals", "sights", "show", "game", "shop", "party", "rest", "star"] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** How firm something on the plan is. A skipped one stays on the plan, and nothing counts it (shared/rules.ts). */
export const STATUSES = ["firm", "optional", "probably_skipping", "skipped"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_NAMES: Record<Status, string> = { firm: "Firm", optional: "Optional", probably_skipping: "Probably skipping", skipped: "Skipped" };

/** Something to do. Without a day it's an idea; with one it's on the plan. */
export interface Item {
  id: string;
  kind: ItemKind;
  /** The icon somebody picked for an activity. Without one it follows the name, so ask `iconOf` (shared/activities.ts). */
  activity: Activity | null;
  title: string;
  /** Always "firm" for an idea. */
  status: Status;
  day: string | null;
  /** Which day of the draft it's on, from 1, while the trip has no dates. */
  draftDay: number | null;
  at: string | null;
  until: string | null;
  place: string;
  note: string;
  url: string;
  confirmation: string;
  /** Its phone number, or "". A copy kept on a phone from before doesn't have it. */
  phone?: string;
  driveMinutes: number | null;
  /** Only a flight has these four: where it's from and to, and who flies it. A taxi or rideshare has where it goes in `to`, such as "the airport", and which one it is in
   *  `airline`, such as "Uber". */
  from: string;
  to: string;
  airline: string;
  flightNumber: string;
  /** How many days after it leaves a flight lands (shared/flights.ts). */
  daysLater: number;
  /** It still has to be booked, and by when. */
  book: boolean;
  bookBy: string | null;
  /** The planner who's going to book it. */
  booker: string | null;
  /** Whether they've seen that they're down for it. Only they and the planners are sent it. */
  bookerSeen?: boolean;
  /** Whoever last said they can't book it, until somebody else is going to. Only planners are sent it. */
  cant?: Cant | null;
  addedBy: string | null;
  talk: Talk;
  /** Who's in, and who'd rather not. Anyone not here hasn't said. */
  in: string[];
  out: string[];
  /** The last of the days it runs over, when it's more than one. Travel says `daysLater` instead. */
  lastDay: string | null;
  /** Which pets can come to it, by the pet's id. One that isn't here hasn't been said, and a copy kept from before has none. */
  pets?: Record<string, "yes" | "no">;
  /** Only for a taxi or rideshare, once it's known: the exact spot it goes to, and what that's called, for an app that can be told. */
  drop?: Drop;
}
/** `by` is null once that planner isn't on the trip at all. */
export interface PhoneBy { by: string | null; at: string }
export interface Drop { lat: number; lng: number; name: string }

/** A taxi company, a driver or an app that somebody on the trip added for everyone. */
export interface LocalTaxi { id: string; name: string; phone: string; url: string; note: string; addedBy: string | null }

export interface Question {
  id: string;
  title: string;
  options: string[];
  answerBy: string | null;
  /** The option it was settled on. */
  settled: number | null;
  /** Your own answer. */
  mine: number | null;
  /** What a planner answered for you. You're still asked, and your own answer replaces it. */
  forYou?: { by: string; option: number } | null;
  /** Everyone's, once you've answered. Before that, only how many have. */
  votes: { personId: string; option: number; by?: string | null }[] | null;
  answered: number;
  /** For a planner: who has an answer and who gave it. What it was is only there for one they gave, or once `votes` is. */
  said?: { personId: string; by: string | null; option: number | null }[];
}

/** Something to bring or buy. `mine` ones are your own list, and nobody else is sent them. */
export interface PackItem {
  id: string;
  title: string;
  mine: boolean;
  /** On the shopping list, which anyone can check off. */
  buy: boolean;
  /** Everyone brings their own, so nobody is down for it and `packed` is whether whoever is looking has packed theirs. A copy kept on a phone from before doesn't have it. */
  everyone?: boolean;
  broughtBy: string | null;
  /** Who was bringing it, when they aren't coming anymore and nobody else is. */
  leftBy?: string | null;
  packed: boolean;
}

/** A present to bring home, or something to remember the trip by. */
export interface Souvenir {
  id: string;
  /** Only its own person sees it. Everyone sees the rest, which are for the group. */
  mine: boolean;
  /** Who a present is for, as typed. "" for something of their own, and for the group's. */
  who: string;
  what: string;
  /** The stop it has to come from. */
  stopId: string | null;
  /** What was paid. It's a note, and isn't one of the trip's costs. */
  cents: number | null;
  currency: Currency | null;
  got: boolean;
  /** Who's getting one of the group's. */
  getBy: string | null;
  /** Who was getting it, when they aren't coming anymore and nobody else is. */
  leftBy?: string | null;
}

export interface Cost {
  id: string;
  title: string;
  /** Below zero is money that came back, to `paidBy`, for everyone in `split`. The amounts typed for it are below zero too. */
  cents: number;
  currency: Currency;
  paidBy: string;
  /** Who it was for, the payer included when it was for them too. */
  split: string[];
  /** What some of them owe, in cents, when it isn't the same each. Whoever in `split` isn't here shares the rest evenly. */
  amounts: Record<string, number>;
  /** One person paying another back, rather than something bought. */
  payback: boolean;
  addedBy: string | null;
  /** The place to stay it pays for, all of it or a part. A copy kept from before doesn't say. */
  stayId?: string | null;
  /** It pays that place's pet fee, and not its price. */
  petFee?: boolean;
}

/** Something the trip is expected to cost. Nobody has paid it here, so nobody owes anything for it. */
export interface Planned {
  id: string;
  title: string;
  cents: number;
  /** cents is for each person, rather than all of it. */
  each: boolean;
  currency: Currency;
  /** Who it's for. Empty is everyone, whoever joins later included. */
  split: string[];
}

export type DateAnswer = "works" | "maybe" | "no";
/** One set of dates the trip could be. Everyone sees everyone's answers: that's how a group settles on one. */
export interface DateChoice { id: string; from: string; to: string; answers: { personId: string; answer: DateAnswer; /** The planner who answered for them. */ by?: string | null }[] }

/** A stretch of the trip's days in one place, such as a city. */
export interface Stop {
  id: string;
  name: string;
  firstDay: string;
  lastDay: string;
}

export interface TimeChange { from: string; zone: string }
/** A ticket, a pass or a confirmation: a PDF or a picture that goes with one thing on the plan, or one place to stay. The file is fetched by its id. */
export interface Ticket {
  id: string;
  itemId: string | null;
  stayId: string | null;
  title: string;
  /** Who it's for. Null is everyone. */
  personId: string | null;
  addedBy: string | null;
  type: string;
  /** What the file was called. */
  name: string;
  /** In bytes. */
  size: number;
}

/** at is which part of the picture shows, from the top (0) to the bottom (100). */
export interface TripPhoto { id: string; at: number }

/** `key` is what a browser needs to turn them on, and `app` whether the iPhone app can have them. `off` is the kinds that aren't wanted here. */
export interface PushHere { key: string; app: boolean; on: boolean; off: string[] }

/** When to leave for a flight, train, bus or boat, once the drive to it is known (shared/warnings.ts). */
export interface Leave {
  itemId: string;
  /** The day and time to leave by, on the clock where they're leaving from. */
  day: string;
  at: string;
  /** Where to and where from, in the words on the plan. */
  to: string;
  from: string;
  /** The place they slept, when that's where they're leaving from. */
  stayId: string | null;
  minutes: number;
  /** What to give a maps app for directions. */
  point: string;
  /** Who has to, by id. */
  who: string[];
  /** The time zone they're leaving from, whose clock `at` is on. */
  zone?: string;
  /** It's from where they set out from (`TripView.home`), so nobody else is told. */
  home?: true;
}
/** Something about getting around that looks like a mistake. Only planners are sent one, and any of them can say it's fine. */
export interface Warning {
  /** Names everything it's about, so one that was fine is asked about again when any of that changes. */
  key: string;
  /** Null when it isn't about one day. */
  day: string | null;
  title: string;
  /** What it's about, one to a line. */
  facts: string[];
  /** Who it's for, by id, when it isn't everyone. */
  who: string[];
  /** Why, one sentence to a line, and the one that says the most, for where there's room for one. */
  why: string[];
  brief: string;
  items: string[];
  stayId: string | null;
  personId: string | null;
  /** It goes by a driving time, whose source has to be named. */
  drive: boolean;
}
export interface TripView {
  /** When to leave for what's on the plan, for everyone. A copy kept on a phone from before has none. */
  leaves?: Leave[];
  /** For a planner: what looks like a mistake about getting around, without what they've said is fine. */
  warnings?: Warning[];
  /** For a planner: why it isn't known when to leave for something, by its id. */
  unsure?: Record<string, string>;
  /** Where you set out from, in your own words, or "" when you haven't said. Nobody else is sent it. Missing when drives can't be looked up here. */
  home?: string;
  /** Why it isn't known when to leave there, in one sentence, or "". */
  homeLost?: string;
  /** A planner is looking at this as somebody else gets it, and nothing on it can be changed. */
  preview?: boolean;
  /** Places or drives are still being looked up, so it's worth asking again in a moment. */
  looking?: boolean;
  /** Only the ones this person can open (shared/tickets.ts). A copy kept on a phone from before doesn't have them. */
  tickets?: Ticket[];
  /** Typing where something is suggests places here. */
  findsPlaces?: boolean;
  /** The currency you picked to see the trip's total in. Nobody else is sent it. */
  shownIn?: Currency | null;
  /** A copy of the trip kept from before there were these has neither. */
  stops?: Stop[];
  /** A note on a day, by the day. */
  dayNotes?: Record<string, string>;
  /** Things can be sent in by email here. */
  sendsIn?: boolean;
  /** What's been sent in and not dealt with: everyone's for a planner, your own otherwise. */
  sent?: SentIn[];
  /** For a planner: what they haven't seen (news.ts), newest first. */
  news?: News[];
  /** What others changed since they last looked, newest first, and only what they're told about (shared/changes.ts). */
  changes?: Change[];
  /** For a planner: whether they're emailed when someone isn't coming anymore, or something doesn't work for someone. */
  alerts?: boolean;
  /** Whether you're emailed when something needs you. Nobody else is sent it. */
  daily?: boolean;
  /** Notifications in this browser or app (shared/notify.ts). A copy kept on a phone from before has none, and neither does a server that can't send them. */
  push?: PushHere;
  id: string;
  title: string;
  scene: Scene;
  /** The planners' own picture, shown instead of the drawing. A copy of the trip kept from before has none. */
  photo?: TripPhoto | null;
  /** Both or neither: a trip can start before anyone knows when it is. */
  startsOn: string | null;
  endsOn: string | null;
  dates: {
    /** Whether people are being asked. It stops once dates are picked. */
    asking: boolean;
    answerBy: string | null;
    choices: DateChoice[];
    notes: { personId: string; text: string }[];
  };
  me: string;
  /** This browser is signed in with your email, rather than only having opened a link. */
  signedIn: boolean;
  /** Everyone who's coming. */
  people: Person[];
  /** Who isn't anymore. A copy kept on a phone from before doesn't have it. */
  off?: NotComing[];
  /** Pets that are coming, in the order they were added. A copy kept on a phone from before has none. */
  pets?: Pet[];
  /** Only for someone who isn't coming anymore, who's sent this and nearly nothing else: how what they owe adds up, and who pays whom. */
  notComing?: { lines: OwnLine[]; owes: Owes[] };
  /** The end of your own calendar link, once you've made one. Nobody else is sent it. */
  calendar?: string | null;
  stays: Stay[];
  /** The time zone where the trip is, such as "America/Halifax". "" uses each phone's own. */
  timeZone: string;
  /** Where the clock changes partway: from this day on it's that zone's. In order of day. */
  timeChanges: TimeChange[];
  /** Which currencies the planners picked for the trip (offeredCurrencies, shared/costs.ts). */
  currencies?: Currency[];
  /** Good to know: what everyone may need to look up. */
  notes: string;
  items: Item[];
  /** How many days the draft has. Only a trip with no dates has one. */
  draftDays: number;
  planned: Planned[];
  questions: Question[];
  travel: Travel[];
  cars: Car[];
  /** Taxis and apps the group added. A copy kept on a phone from before has neither of these. */
  taxis?: LocalTaxi[];
  /** The time zone of each place that's booked, by its id, and of a flight's two airports, by its id with ":from" and ":to". It says which country they're in (shared/taxis.ts). */
  zones?: Record<string, string>;
  packing: PackItem[];
  /** What somebody has to do for the others, in the order they were added. A copy kept on a phone from before has none. */
  jobs?: Job[];
  souvenirs: Souvenir[];
  costs: Cost[];
  /** The link for a group text. Only the planner is sent it. */
  token?: string;
  /** Your own to-dos, which nobody else is sent. A copy kept on a phone from before doesn't have them. */
  mine?: Mine;
}

/** Your own to-dos on a trip, and where the to-do app you connected keeps things. */
export interface Mine {
  todos: Todo[];
  /** Whether dundundun has sent this trip anything. */
  connected: boolean;
  /** The dundundun project for this trip. */
  project: string | null;
  /** The dundundun task for something on the trip, by its key (shared/tasks.ts). */
  links: Record<string, string>;
}
export interface Todo {
  id: string;
  /** Its task in dundundun, once it's there. */
  ref: string | null;
  title: string;
  due: string | null;
  done: boolean;
}

/** Someone said they can't do what they were down for, and why, if they said. */
export interface Cant { personId: string; note: string }

/** Something one person has to do for the others (shared/jobs.ts). */
export interface Job {
  id: string;
  title: string;
  /** On this day when it's one of the trip's, and otherwise by then. */
  day: string | null;
  at: string | null;
  note: string;
  who: string | null;
  done: boolean;
  addedBy: string | null;
  /** The planner who gave it to them, and when. Null when they took it themselves. */
  given: { by: string | null; at: string } | null;
  /** Who was doing it and isn't coming anymore, while nobody has taken over. */
  leftBy: string | null;
  /** Whether whoever it was given to has seen it. Only they and the planners are sent it. */
  seen?: boolean;
  /** Whoever last said they can't do it, until somebody else is going to. Only planners are sent it. */
  cant?: Cant | null;
}

/** An app someone has let in, such as Claude. */
export interface Connection {
  id: string;
  name: string;
  lastUsedAt: string | null;
}

/** What opens without a link: this browser's trips, and the email it's signed in with. */
export interface Front {
  trips: TripCard[];
  email: string | null;
  /** Starting a trip takes an email first. */
  asks: boolean;
}

export interface TripCard {
  id: string;
  title: string;
  startsOn: string | null;
  endsOn: string | null;
  name: string;
  /** Everyone who's coming. A copy kept on a phone from before doesn't have it, and neither does a trip they aren't coming on anymore. */
  people?: Pick<Person, "id" | "name" | "color">[];
  /** They aren't coming on it anymore. */
  off?: boolean;
}
