import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";

export type DB = DatabaseSync;

// Each entry runs once, in order; PRAGMA user_version records how many have run. Once the app is online, never edit
// one: add another at the end, and its hash at the end of SHIPPED in server/test/migrations.test.ts.
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE trips (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    starts_on TEXT NOT NULL,
    ends_on TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE TABLE people (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color INTEGER NOT NULL,
    planner INTEGER NOT NULL DEFAULT 0,
    token TEXT NOT NULL UNIQUE,
    wants TEXT,
    joined_at TEXT
  );
  CREATE INDEX people_trip ON people(trip_id);
  -- A browser that has opened someone's link. The key itself is only in its cookie.
  CREATE TABLE devices (
    key_hash TEXT NOT NULL,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (key_hash, trip_id)
  );
  -- facts is StayFacts (shared/types.ts) as JSON, checked by stays.ts on the way in.
  CREATE TABLE stays (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    facts TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX stays_trip ON stays(trip_id);
  CREATE TABLE rooms (
    id TEXT PRIMARY KEY,
    stay_id TEXT NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    bed TEXT NOT NULL,
    steps INTEGER,
    shower TEXT NOT NULL,
    note TEXT NOT NULL,
    sort INTEGER NOT NULL
  );
  CREATE TABLE room_people (
    stay_id TEXT NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    PRIMARY KEY (stay_id, person_id)
  );
  CREATE TABLE photos (
    id TEXT PRIMARY KEY,
    stay_id TEXT NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    bytes BLOB NOT NULL
  );
  CREATE INDEX photos_stay ON photos(stay_id);
  -- seen_key is what the part said when they answered. When it says something else now, the answer doesn't count.
  CREATE TABLE answers (
    stay_id TEXT NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    part TEXT NOT NULL,
    answer TEXT NOT NULL,
    note TEXT NOT NULL,
    seen_key TEXT NOT NULL,
    PRIMARY KEY (stay_id, person_id, part)
  );
  CREATE TABLE items (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    day TEXT,
    at TEXT,
    until TEXT,
    place TEXT NOT NULL,
    note TEXT NOT NULL,
    url TEXT NOT NULL,
    confirmation TEXT NOT NULL,
    drive_minutes INTEGER,
    added_by TEXT REFERENCES people(id) ON DELETE SET NULL
  );
  CREATE INDEX items_trip ON items(trip_id);
  CREATE TABLE item_people (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    coming INTEGER NOT NULL,
    PRIMARY KEY (item_id, person_id)
  );
  CREATE TABLE questions (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    options TEXT NOT NULL,
    answer_by TEXT,
    settled INTEGER
  );
  CREATE TABLE votes (
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    option INTEGER NOT NULL,
    PRIMARY KEY (question_id, person_id)
  );
  -- owner_id set: someone's own list, which nobody else is sent. Otherwise it's for everyone.
  CREATE TABLE packing (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    owner_id TEXT REFERENCES people(id) ON DELETE CASCADE,
    buy INTEGER NOT NULL DEFAULT 0,
    brought_by TEXT REFERENCES people(id) ON DELETE SET NULL,
    packed INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE costs (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    cents INTEGER NOT NULL,
    currency TEXT NOT NULL,
    paid_by TEXT NOT NULL REFERENCES people(id),
    split TEXT NOT NULL,
    payback INTEGER NOT NULL DEFAULT 0,
    added_by TEXT REFERENCES people(id) ON DELETE SET NULL
  );
  `,
  `
  ALTER TABLE items ADD COLUMN book INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE items ADD COLUMN book_by TEXT;
  `,
  // Claude (or another MCP client) let in by someone (oauth.ts). key_hash is its own row in devices. Codes and tokens are only kept as hashes.
  `
  CREATE TABLE oauth_clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    redirect_uris TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE oauth_codes (
    code_hash TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    challenge TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE oauth_grants (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );
  CREATE TABLE oauth_tokens (
    token_hash TEXT PRIMARY KEY,
    grant_id TEXT NOT NULL REFERENCES oauth_grants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX oauth_tokens_grant ON oauth_tokens(grant_id);
  `,
  // Agreeing on when to go (dates.ts). A trip with no dates yet has '' for starts_on and ends_on, which can't be null.
  `
  ALTER TABLE trips ADD COLUMN asking INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE trips ADD COLUMN dates_by TEXT;
  ALTER TABLE people ADD COLUMN dates_note TEXT NOT NULL DEFAULT '';
  CREATE TABLE date_choices (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    starts_on TEXT NOT NULL,
    ends_on TEXT NOT NULL,
    UNIQUE (trip_id, starts_on, ends_on)
  );
  CREATE TABLE date_answers (
    choice_id TEXT NOT NULL REFERENCES date_choices(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    answer TEXT NOT NULL,
    PRIMARY KEY (choice_id, person_id)
  );
  `,
  // Signing in by email (accounts.ts). A person on a trip is somebody's once account_id says whose.
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );
  -- A browser that has signed in. The key itself is only in its cookie, as in devices.
  CREATE TABLE sessions (
    key_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  -- An email that was sent and hasn't been used. person_id is whose place on a trip it's being added to.
  CREATE TABLE sign_ins (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    person_id TEXT REFERENCES people(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0
  );
  ALTER TABLE people ADD COLUMN account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL;
  CREATE UNIQUE INDEX people_account ON people(trip_id, account_id);
  -- Who a browser (or a connected app) is on each trip. A link it opened comes before the email it's signed in with, so two
  -- people can share a computer.
  CREATE VIEW places AS
    SELECT key_hash, trip_id, person_id FROM devices
    UNION ALL
    SELECT s.key_hash, p.trip_id, p.id FROM sessions s JOIN people p ON p.account_id = s.account_id
    WHERE NOT EXISTS (SELECT 1 FROM devices d WHERE d.key_hash = s.key_hash AND d.trip_id = p.trip_id);
  `,
  // The drawing at the top of a trip. Trips from before there was a choice keep the harbor they had.
  `
  ALTER TABLE trips ADD COLUMN scene TEXT NOT NULL DEFAULT 'harbor';
  `,
  // What some people owe of a cost when it isn't the same each: {person id: cents}.
  `ALTER TABLE costs ADD COLUMN amounts TEXT NOT NULL DEFAULT '{}';`,
  // A day-by-day draft from before there are dates (trips.draft_days is how many, items.draft_day which), and what the
  // trip is expected to cost (planned.ts). split '[]' is everyone.
  `
  ALTER TABLE trips ADD COLUMN draft_days INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE items ADD COLUMN draft_day INTEGER;
  CREATE TABLE planned (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    cents INTEGER NOT NULL,
    each INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL,
    split TEXT NOT NULL DEFAULT '[]'
  );
  `,
  // The days someone is there for, when it isn't the whole trip.
  `ALTER TABLE people ADD COLUMN arrives TEXT; ALTER TABLE people ADD COLUMN leaves TEXT;`,
  // Who's going to book something that isn't booked yet.
  `ALTER TABLE items ADD COLUMN booker TEXT REFERENCES people(id) ON DELETE SET NULL;`,
  // What people said about a place or something on the plan (comments.ts), and how far each person has read. seq is never
  // used twice, so a deleted comment's can't make a new one look read.
  `
  CREATE TABLE comments (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    stay_id TEXT REFERENCES stays(id) ON DELETE CASCADE,
    item_id TEXT REFERENCES items(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    at TEXT NOT NULL,
    CHECK ((stay_id IS NULL) != (item_id IS NULL))
  );
  CREATE INDEX comments_trip ON comments(trip_id);
  CREATE TABLE comment_seen (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    thing_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    PRIMARY KEY (person_id, thing_id)
  );
  `,
  // How firm something on the plan is: STATUSES (shared/types.ts).
  `ALTER TABLE items ADD COLUMN status TEXT NOT NULL DEFAULT 'firm';`,
  // How to pay someone back (shared/pay.ts), as they typed it about themselves.
  `ALTER TABLE people ADD COLUMN pay TEXT;`,
  // Telling planners what's new (news.ts): when each answer was given, what each planner has seen, and the emails already sent.
  `
  ALTER TABLE answers ADD COLUMN at TEXT;
  ALTER TABLE date_answers ADD COLUMN at TEXT;
  ALTER TABLE people ADD COLUMN no_alerts INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE news_seen (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    thing_id TEXT NOT NULL,
    at TEXT NOT NULL,
    PRIMARY KEY (person_id, thing_id)
  );
  CREATE TABLE alerts_sent (
    planner_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    stay_id TEXT NOT NULL REFERENCES stays(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    PRIMARY KEY (planner_id, person_id, stay_id)
  );
  `,
  // Where the trip's clock is, such as America/Halifax. '' uses each phone's own.
  `ALTER TABLE trips ADD COLUMN time_zone TEXT NOT NULL DEFAULT '';`,
  // How each person gets there and home, and the cars people are in (travel.ts). seats counts the driver's.
  `
  CREATE TABLE travel (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    way TEXT NOT NULL,
    how TEXT NOT NULL,
    at TEXT,
    note TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (person_id, way)
  );
  CREATE TABLE cars (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    driver_id TEXT REFERENCES people(id) ON DELETE SET NULL,
    seats INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    added_by TEXT REFERENCES people(id) ON DELETE SET NULL
  );
  CREATE INDEX cars_trip ON cars(trip_id);
  CREATE TABLE car_people (
    car_id TEXT NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (car_id, person_id)
  );
  `,
  // Sending things in by email (inbox.ts). inbox is the start of someone's own address. A row that's been dealt with
  // keeps only email_id, so the same email delivered again isn't taken twice. drafts is null until it's been read.
  `
  ALTER TABLE people ADD COLUMN inbox TEXT;
  CREATE UNIQUE INDEX people_inbox ON people(inbox);
  CREATE TABLE sent (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    email_id TEXT NOT NULL,
    at TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    drafts TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    UNIQUE (person_id, email_id)
  );
  CREATE INDEX sent_trip ON sent(trip_id);
  CREATE TABLE sent_files (
    id TEXT PRIMARY KEY,
    sent_id TEXT NOT NULL REFERENCES sent(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    bytes BLOB NOT NULL
  );
  `,
  // A flight's own details, and the currencies a trip's money forms offer. A flight already landing earlier on the clock than it
  // left was taken to land the next day, so it says so now.
  `
  ALTER TABLE items ADD COLUMN from_place TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN to_place TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN airline TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN flight_number TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN days_later INTEGER NOT NULL DEFAULT 0;
  UPDATE items SET days_later = 1 WHERE kind = 'flight' AND until IS NOT NULL AND at IS NOT NULL AND until <= at;
  ALTER TABLE trips ADD COLUMN currencies TEXT NOT NULL DEFAULT '["CAD","USD"]';
  `,
  // Someone's own to-dos on a trip (todos.ts), and where the to-do app they connected keeps each thing. Nobody else is sent either.
  `
  CREATE TABLE todos (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    ref TEXT,
    title TEXT NOT NULL,
    due TEXT,
    done INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX todos_person ON todos(person_id);
  CREATE TABLE task_links (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    ref TEXT NOT NULL,
    PRIMARY KEY (person_id, key)
  );
  ALTER TABLE people ADD COLUMN todo_rev INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE people ADD COLUMN todo_project TEXT;
  `,
  // Where the clock changes partway through a trip: [{ from, zone }] in order of day.
  `ALTER TABLE trips ADD COLUMN time_changes TEXT NOT NULL DEFAULT '[]';`,
  // 1 when something sent in was handed to Claude, which is what the daily limits count (inbox.ts).
  `ALTER TABLE sent ADD COLUMN asked INTEGER NOT NULL DEFAULT 0;`,
  // Things that run several days, a note on a day, and the stops of a trip that moves around.
  `
  ALTER TABLE items ADD COLUMN last_day TEXT;
  CREATE TABLE day_notes (
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    note TEXT NOT NULL,
    PRIMARY KEY (trip_id, day)
  );
  CREATE TABLE stops (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    first_day TEXT NOT NULL,
    last_day TEXT NOT NULL
  );
  CREATE INDEX stops_trip ON stops(trip_id);
  `,
  // Addresses now start with the trip's name, so everyone is given a new one. inbox_was keeps taking what's sent to the
  // old one, which people may have saved in their contacts or a mail rule.
  `
  ALTER TABLE people ADD COLUMN inbox_was TEXT;
  CREATE INDEX people_inbox_was ON people(inbox_was);
  UPDATE people SET inbox_was = inbox, inbox = NULL;
  `,
  // Whether someone uses the app (yes, no or child), and which planner answered for them (answering.ts). NULL is their own answer. It isn't tied to
  // people: when that planner is taken off the trip, it still wasn't their own.
  `
  ALTER TABLE people ADD COLUMN app TEXT NOT NULL DEFAULT 'yes';
  ALTER TABLE people ADD COLUMN wants_by TEXT;
  ALTER TABLE answers ADD COLUMN by TEXT;
  ALTER TABLE date_answers ADD COLUMN by TEXT;
  ALTER TABLE votes ADD COLUMN by TEXT;
  `,
  // When a planner sent someone their link, or said they had. It only matters until they've opened the trip.
  `
  ALTER TABLE people ADD COLUMN link_sent_at TEXT;
  `,
  // Someone who isn't coming anymore (off.ts). off_at is when a planner took them off: they're kept for the costs, and for if they come after all.
  // leaving is what they said themselves before that, '' when they said nothing more. left_by is who was driving a car, or bringing something, until then.
  `
  ALTER TABLE people ADD COLUMN off_at TEXT;
  ALTER TABLE people ADD COLUMN leaving TEXT;
  ALTER TABLE cars ADD COLUMN left_by TEXT;
  ALTER TABLE packing ADD COLUMN left_by TEXT;
  `,
  // What changed on a trip, from the day this went online: each thing as it was and as it is, as JSON (shared/changes.ts). told: when the group was last
  // sent a text about it.
  `
  CREATE TABLE changes (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    what TEXT NOT NULL,
    thing_id TEXT NOT NULL,
    who TEXT,
    before TEXT,
    after TEXT,
    by TEXT REFERENCES people(id) ON DELETE SET NULL,
    at TEXT NOT NULL
  );
  CREATE INDEX changes_trip ON changes (trip_id, at);
  ALTER TABLE trips ADD COLUMN told TEXT;
  `,
  // People who share money have the same purse. A calendar link is for reading one person's calendar, and nothing else.
  `
  ALTER TABLE costs ADD COLUMN stay_id TEXT REFERENCES stays(id) ON DELETE SET NULL;
  ALTER TABLE people ADD COLUMN purse TEXT;
  ALTER TABLE people ADD COLUMN calendar TEXT;
  CREATE UNIQUE INDEX people_calendar ON people (calendar) WHERE calendar IS NOT NULL;
  `,
  // Tickets and PDFs (tickets.ts), each for one thing on the plan or one place. person_id is who one is for, null for everyone. shown_in is the currency
  // someone sees the trip's total in. looked_up keeps what other services answered, so they aren't asked again: exchange rates and where a town is.
  `
  CREATE TABLE tickets (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    item_id TEXT REFERENCES items(id) ON DELETE CASCADE,
    stay_id TEXT REFERENCES stays(id) ON DELETE CASCADE,
    person_id TEXT REFERENCES people(id) ON DELETE CASCADE,
    added_by TEXT REFERENCES people(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    bytes BLOB NOT NULL,
    CHECK ((item_id IS NULL) <> (stay_id IS NULL))
  );
  CREATE INDEX tickets_trip ON tickets (trip_id);
  ALTER TABLE people ADD COLUMN shown_in TEXT;
  CREATE TABLE looked_up (
    what TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    at TEXT NOT NULL,
    PRIMARY KEY (what, key)
  );
  `,
  // The planners' own picture for the top of the trip. at is which part of it shows, from the top (0) to the bottom (100).
  `
  CREATE TABLE trip_photos (
    trip_id TEXT PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
    id TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
    bytes BLOB NOT NULL,
    at INTEGER NOT NULL
  );
  `,
  // The icon somebody picked for an activity. Without one it follows the name (shared/activities.ts).
  `ALTER TABLE items ADD COLUMN activity TEXT;`,
  // Presents and keepsakes (souvenirs.ts). owner_id is whose own one is, null for the group's. get_by is who's getting one of the group's,
  // and left_by who was until they weren't coming anymore.
  `
  CREATE TABLE souvenirs (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    owner_id TEXT REFERENCES people(id) ON DELETE CASCADE,
    who TEXT NOT NULL DEFAULT '',
    what TEXT NOT NULL DEFAULT '',
    stop_id TEXT REFERENCES stops(id) ON DELETE SET NULL,
    cents INTEGER,
    currency TEXT,
    got INTEGER NOT NULL DEFAULT 0,
    get_by TEXT REFERENCES people(id) ON DELETE SET NULL,
    left_by TEXT
  );
  CREATE INDEX souvenirs_trip ON souvenirs (trip_id);
  `,
  // What a planner said is fine, out of what looked like a mistake (shared/warnings.ts). The key names everything the warning was about.
  `
  CREATE TABLE fine (
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    PRIMARY KEY (trip_id, key)
  );
  `,
  // Pets, and who's bringing each. An item's `pets` says which of them can come to it, by id, and `pet_fee` is a cost that pays a place's pet fee.
  `
  CREATE TABLE pets (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    color INTEGER NOT NULL,
    weight REAL,
    weight_unit TEXT NOT NULL,
    note TEXT NOT NULL,
    good INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX pets_trip ON pets (trip_id);
  CREATE TABLE pet_people (
    pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (pet_id, person_id)
  );
  ALTER TABLE items ADD COLUMN pets TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE costs ADD COLUMN pet_fee INTEGER NOT NULL DEFAULT 0;
  `,
  // Taxis and apps the group added, and the exact spot a ride on the plan goes to, when somebody picked one.
  `
  CREATE TABLE taxis (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    url TEXT NOT NULL,
    note TEXT NOT NULL,
    added_by TEXT REFERENCES people(id) ON DELETE SET NULL
  );
  CREATE INDEX taxis_trip ON taxis (trip_id);
  ALTER TABLE items ADD COLUMN lat REAL;
  ALTER TABLE items ADD COLUMN lng REAL;
  `,
  // What somebody has to do for the others. Anyone can be down to book something too, so whether they've seen it and that they can't is kept there as well.
  `
  CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    day TEXT,
    at TEXT,
    note TEXT NOT NULL,
    who TEXT REFERENCES people(id) ON DELETE SET NULL,
    done INTEGER NOT NULL DEFAULT 0,
    added_by TEXT REFERENCES people(id) ON DELETE SET NULL,
    given_by TEXT REFERENCES people(id) ON DELETE SET NULL,
    given_at TEXT,
    seen INTEGER NOT NULL DEFAULT 1,
    left_by TEXT,
    cant TEXT
  );
  CREATE INDEX jobs_trip ON jobs (trip_id);
  ALTER TABLE items ADD COLUMN booker_seen INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE items ADD COLUMN cant TEXT;
  `,
  // Notifications (push.ts, notify.ts). A browser is on them once, whoever it's open as, and the iPhone app has Apple's address for that phone in endpoint and
  // no keys. off is the kinds it doesn't want. told is what each person has been told and what's waiting to be, by notification or by email.
  `
  CREATE TABLE push_devices (
    key_hash TEXT PRIMARY KEY,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT,
    auth TEXT,
    test INTEGER NOT NULL DEFAULT 0,
    zone TEXT NOT NULL,
    off TEXT NOT NULL DEFAULT '[]',
    at TEXT NOT NULL
  );
  CREATE TABLE told (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    how TEXT NOT NULL,
    key TEXT NOT NULL,
    at TEXT NOT NULL,
    sent INTEGER NOT NULL DEFAULT 0,
    once INTEGER NOT NULL DEFAULT 0,
    tries INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (person_id, how, key)
  ) WITHOUT ROWID;
  ALTER TABLE people ADD COLUMN no_daily INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE accounts ADD COLUMN zone TEXT;
  ALTER TABLE accounts ADD COLUMN mail_day TEXT;
  -- What this server made for itself once and has to keep: the pair of keys that browsers know its notifications by.
  CREATE TABLE own_keys (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  // Phone numbers. A place's is in its facts. phone_by and phone_at are the planner who put somebody else's in, and when: null once it's that person's own.
  `
  ALTER TABLE people ADD COLUMN phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE people ADD COLUMN phone_by TEXT REFERENCES people(id) ON DELETE SET NULL;
  ALTER TABLE people ADD COLUMN phone_at TEXT;
  ALTER TABLE items ADD COLUMN phone TEXT NOT NULL DEFAULT '';
  `,
  // Where someone sets out from, in their own words. Only they are ever sent it.
  `ALTER TABLE people ADD COLUMN home TEXT NOT NULL DEFAULT '';`,
  // What an iPhone's share button sends things in with (sharing.ts), and whose browser it came from.
  `CREATE TABLE share_keys (token_hash TEXT PRIMARY KEY, key_hash TEXT NOT NULL);`,
  // Things to bring that everyone brings their own of, and who has packed theirs.
  `
  ALTER TABLE packing ADD COLUMN everyone INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE packed_own (
    packing_id TEXT NOT NULL REFERENCES packing(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (packing_id, person_id)
  );
  `,
];

export function openDb(path: string): DB {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  const ran = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let i = ran; i < MIGRATIONS.length; i++) tx(db, () => { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version = ${i + 1}`); });
  return db;
}
export function tx<T>(db: DB, fn: () => T): T {
  // Inside another one, it's saved or undone with that one.
  if (db.isTransaction) return fn();
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const newId = () => randomBytes(9).toString("base64url");
/** Long enough that nobody guesses one: links and cookies are the only thing that lets someone in. */
export const newToken = () => randomBytes(18).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
