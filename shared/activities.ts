import type { Activity, Item, ItemKind } from "./types.ts";

// Which icon an activity gets. A meal, a flight and the rest each have one of their own.

export const ACTIVITY_NAMES: Record<Activity, string> = {
  hike: "Hike or walk", swim: "Swim", sail: "Out on a boat", bike: "Bike ride", snow: "Snow", animals: "Animals", sights: "Sights or museum", show: "Show or music", game: "Game or sport", shop: "Shopping",
  party: "Celebration", rest: "Beach or rest", star: "Something else",
};

/** The words in a name that say what it is. One is found with an "s" on the end as well. A word that could be several of these ("park", "tour") is in none. */
export const WORDS: Record<Exclude<Activity, "star">, string> = {
  hike: "hike hiking walk walking trail trailhead trek trekking climb climbing stroll backpacking summit canyon mountain",
  swim: "swim swimming snorkel snorkeling dive diving scuba surf surfing pool waterslide",
  sail: "boat kayak kayaking canoe canoeing sail sailing sailboat cruise raft rafting paddle paddling paddleboard paddleboarding fishing ferry",
  bike: "bike biking bicycle cycling",
  snow: "ski skiing snow snowboard snowboarding sled sledding snowshoe snowshoeing snowmobile skating",
  animals: "animal whale puffin dolphin turtle elephant zoo aquarium wildlife bird birding birdwatching horse horseback safari farm",
  sights: "museum gallery castle cathedral basilica temple shrine wat mosque church palace lighthouse tower monument memorial fort fortress ruins waterfall falls garden sightseeing",
  show: "concert show music musical theater theatre movie cinema opera ballet festival karaoke",
  game: "game hockey baseball softball basketball volleyball football soccer rugby cricket match golf tennis pickleball bowling arcade race",
  shop: "shop shopping store market mall outlet souvenir",
  party: "birthday wedding party anniversary graduation reunion fireworks",
  rest: "beach spa rest relax relaxing massage nap sauna onsen springs lounge",
};
const OF = new Map(Object.entries(WORDS).flatMap(([a, words]) => words.split(" ").map((w) => [w, a as Activity] as const)));

/** What comes after one of these is where it is, or who with. */
const THEN = /\b(?:to|at|in|on|by|near|of|with|from|for|into|up|over|around|along|through|before|after)\b/;
const said = (words: string) => words.split(/[^\p{L}]+/u).map((w) => OF.get(w) ?? OF.get(w.replace(/s$/, ""))).findLast((a) => !!a);
/** The first part of the name that says something, and the last word in it that does: a hike to the falls is a hike, and so is a lighthouse walk. */
const named = (title: string): Activity => title.toLowerCase().split(THEN).map(said).find((a) => !!a) ?? "star";

/**
 * The owner's choice, 30 December 2026: it follows the name until somebody picks another, over always having to pick one. So what was on a trip
 * before there were icons has them too.
 */
export const activityOf = (i: Pick<Item, "title"> & Partial<Pick<Item, "activity">>): Activity => i.activity ?? named(i.title);

/** The icon for anything on the plan, on every screen and on paper. */
export const iconOf = (i: Pick<Item, "kind" | "title"> & Partial<Pick<Item, "activity">>): Activity | Exclude<ItemKind, "do"> => (i.kind === "do" ? activityOf(i) : i.kind);
