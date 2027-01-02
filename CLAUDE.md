# CLAUDE.md

Wanderment (the repo is `trip-planner`): a trip planner for a family or a group of friends. README.md says what it does and how it's put online.

**The name is the owner's choice**, theirs over Tripple, Trippl, Journi, Travelry, Wanderful and Wandrous (29 December 2026). Never suggest another: the owner doesn't use names an AI
came up with. Code takes it from `APP_NAME` (`shared/app.ts`), and `server/test/name.test.ts` fails when a file that has to repeat it says something else.

## Commands

```bash
npm install
npm run sample       # a made-up trip in data/, and everyone's links
npm run dev:api      # the server on :8787
npm run dev:web      # the app at http://localhost:5173
npm run build:ios    # the iPhone app for TestFlight, on the owner's Mac (README.md, "The iPhone app")
npm run verify       # tsc, vitest (also in UTC+14), vite build, removed decision marks, git status: before every commit
```

## Why it exists

A group can agree on a place to stay without everyone having looked at what they're agreeing to. These are what prevent that, so don't weaken one
without asking the owner:

- **There's no way to say yes to a whole house.** Each part is shown and answered by itself (`web/src/screens/Look.tsx`). A hotel is the one exception (`shared/hotel.ts`,
  `web/src/screens/HotelLook.tsx`; the owner's choice, 31 December 2026, over a page and an answer for each part): everything about it is on one page, with one answer after it, and anyone it doesn't
  work for says what bothers them. Only `kind: "hotel"`, so an apartment, a cabin and a place nobody has said the kind of are still one part at a time. It's kept by part all the same.
- **What isn't known is said**, never left out or guessed (`shared/facts.ts`).
- **What's around a place is one fact like any other** (the owner's choice, 29 December 2026, over requiring it before a place is shown to
  everyone, and requiring road and aerial pictures to be viewed before answering). Don't add either back, or copy that stresses it.
- **An answer only counts for what that person saw.** `partKey` (`server/src/seen.ts`) names everything a part shows them, and `hotelKey` a hotel's page, so anything new
  that's shown goes in there, or a changed fact would keep an old yes. What's named is the sentences each part was first shown in (`firstSaid`), which nobody reads now:
  change a word of them and everyone is asked again. `server/test/looking.test.ts`, `hotel.test.ts`.
- **Nothing floats over a warning.** The answer buttons come after everything they're about.

## Rules

- **`tripView` (`server/src/trips.ts`) is the only place that decides who sees what**: answers and wants go to their person and the planners,
  links to planners only, your own list to you only, votes once you've voted, and answers about dates to everyone. Anything new gets a case in `server/test/visibility.test.ts`.
- **A planner can see what somebody who isn't planning sees** (`lookingAs`, `server/src/trips.ts`; the owner's choice, 2 January 2027, over opening their link and over one view for anyone who isn't
  planning). It's that person's `tripView` without what's theirs alone, so anything new that goes to its person alone is left out there too (`on.preview`), with a line saying so (`LeftOut`). It only reads: the app
  refuses every save in one place (`web/src/looking.ts`), and a new read under a trip either has a route under `/as/` or is refused there. `server/test/looking_as.test.ts`.
- **A planner can answer for anyone who hasn't** (the owner's choice, 30 December 2026, over only for people marked as not using the app), about houses too. It counts, and
  says who gave it (`by`). Someone who uses the app is still asked, and their own answer replaces it, never the other way round. Every answer starts at `answeringFor`
  (`server/src/answering.ts`), and what's still asked of whoever is looking is their own answers only (`theirOwn`, `shared/asked.ts`). It's done on one page for each
  person (`web/src/screens/Answer.tsx`, the owner's pick, the same day, over a switch on every screen), and a house still one part at a time, a hotel on its one page.
- **A child isn't asked anything, isn't waited for and isn't in a new cost** (`asked`, `payers`, `shared/asked.ts`). Anything that counts people or splits money starts from those.
- **Someone who has gone home early** (`hasLeft`, `shared/rules.ts`) isn't in a new cost unless they're picked (`newSplit`, `shared/costs.ts`), and their seat in a car is free (`seatsLeft`, `shared/travel.ts`).
  Which day it is comes from `there` in the app. The server doesn't know the phone's day, so it's lenient, and never refuses a seat the page offered.
- **Someone who isn't coming anymore is kept, not deleted** (`people.off_at`, `server/src/off.ts`): `Me.people` is who's coming, and what every rule counts. `Me.off` is the rest,
  for their names, what they paid and putting them back. `onTrip` refuses them everything but what they owe, and `tripView` gives them that alone (`offView`). Something new
  that a person can be down for goes in `isPartOfIt`, in `takeOff` if somebody else could need it, and in `whatElse` (`shared/off.ts`), which tells the planner first.
  Their costs are settled one at a time, over one answer for all of them, and they can say it themselves while a planner finishes it, over only planners starting it
  (the owner's choices, 30 December 2026).
- **What changed comes from comparing the trip before and after** (`tracked`, `server/src/changes.ts`), which every route made with `change()` and every MCP tool
  goes through, so a new one needs nothing. A new kind of thing, or a new field people should hear about, goes in `statesOf` and `same` (`shared/changes.ts`), with words in `changeWords.ts`.
  Everyone hears what affects them (`affects`), a planner everything, and nobody what they did. Opening the thing clears it (`useSawNews`). `server/test/changes.test.ts`.
- **Every change checks permission on the server**, starting from `onTrip` and `planning`. The app only hides buttons.
- **A screen that shows what a rule decides calls it** (`shared/rules.ts`, `shared/costs.ts`), never a second copy.
- **Days are "2027-07-10"** and go through `shared/dates.ts`. Never cut one out of `toISOString()` (UTC). Times on the plan have no zone: 9:00 is
  9:00 wherever they are. Only the calendar file turns one into a moment, where the trip's time zone is known (`zonesOf`, `server/src/calendar.ts`).
- **Money is whole cents**, and different currencies are never added together, except in the one rough total at the top of Costs (`shared/total.ts`; the owner's choice, 30 December
  2026, over a line under each sum), which says "About" and which day its rates are from. Nothing anybody owes ever goes through a rate. Checking a place against what somebody can spend (below) is the only other use of one. There are no coins smaller than a yen (`unitOf`, `shared/costs.ts`).
  Money that came back is a cost below zero, typed amounts included, so shares and balances need nothing extra, but words do ("got back $50", never "paid −$50"). A cost with a `stayId` pays for
  that place, and what's left of its price is `leftToPay`. Whoever shares money (`Person.purse`) settles as one, so `settleUp` and `alreadyPaid` always take `pursesOf`, and a screen gets
  who owes whom from `settled` (`web/src/settled.ts`).
- **A ticket or PDF is on the thing it's for**, an item or a place (the owner's choice, 30 December 2026, over a page of tickets as well). `mayOpen` (`shared/tickets.ts`) is who can open
  one, and `tripView` and the file's own route both ask it. Claude, calendars and printed plans never get the file. Which ones a phone keeps for when there's no signal is `isCarried`
  (`web/src/carried.ts`), and only say one is saved once it is. A PDF is drawn by `web/src/pdf.ts`, which is loaded with `import()` and nowhere else, since it's bigger than the app.
- **What someone wants in a place is asked through `wantsAt`** (`shared/wants.ts`), never `Person.wants` alone: it can be different at one stop (the owner's choice, 30 December 2026,
  over answering one stop at a time).
- **What someone can spend on a place is part of what they want** (`Wants.spend`, `shared/spend.ts`): the most for their own part, a night, which they type (the owner's choice, 31 December 2026, over picking from a few amounts).
  They and the planners see it, and planners see who said what, over only the amount that works for everyone (the owner's choice, the same day; `shared/spending.ts`). Nobody else is told that a place is more than somebody can
  spend: not on its page, in a notification or in a text. Comparing it with a place in another currency goes through a rate, says "About", and is never guessed without one. Somebody who said the rest before this was part of it
  is asked only this, on Home, and never in a notification or an email (the owner's choice, the same day, over leaving it until they change something), so `noticesFor` leaves it out. `server/test/spend.test.ts`.
- **Places are looked for by the server** (`server/src/places.ts`), with Geoapify (the owner's choice, 30 December 2026: Google doesn't allow keeping names and addresses, and Apple doesn't
  allow keeping results or showing them without its map). Its credit and OpenStreetMap's stay under the suggestions. It isn't told who's asking, and without a key nothing is offered.
- **When to leave and what looks like a mistake about getting around is `travelChecks`** (`shared/warnings.ts`), a pure rule over places and drives that `server/src/drives.ts` looks up and
  keeps (Geoapify again, with both credits wherever a driving time shows: `web/src/Credit.tsx`). When to leave goes to everyone, from what that person is sent. Warnings go to planners alone.
  What isn't known never makes a warning, and nobody waits for a drive: the page asks again (`looking`). A warning's `key` holds everything it was about, so one a planner said is fine
  (`fine`) comes back when that changes: put a new input in its key. Airports come from a list (`server/src/airports.txt`, made by `scripts/airports.mjs`), because Geoapify doesn't
  know their codes. `server/test/warnings.test.ts`.
- **The day before is `shared/tomorrow.ts`**, for Home, the text to everyone and Claude. It's at the top of Home only before a day somebody travels or changes places: all day before the trip, and from 5 PM during it
  (`dayAhead`; the owner's choices, 31 December 2026, over a page of its own and over every evening). It has one yellow card, so what else is waiting goes under it as rows. What isn't known is on a list
  (`notKnown`), and the text (`groupMessage`) never has a door code, a confirmation number or what someone wants. `server/test/tomorrow.test.ts`.
- **A ride is an item of kind `taxi`** (`shared/taxis.ts`), and always somebody's: anyone can add one, whoever is in it can change it, and one with nobody in it isn't everyone's the way a flight is.
  Which apps are used where is `shared/rideApps.ts`, from each app's own site, with what the group adds beside it (the owner's choice, 31 December 2026, over only what the group adds). A country that isn't
  there is said to be unknown. Change `CHECKED` only after checking every line. An app is given only where a ride is going (`openLink`), only once somebody opens it and only until it's booked.
  `server/test/taxis.test.ts`, `rideApps.test.ts`.
- **When the trip's first day changes, a planner is asked what happens to the plan, before they save** (`movedTo`, `shared/moving.ts`, `web/src/MovePlan.tsx`; the owner's choice, 1 January 2027, over always leaving it where it was and over asking
  after they've saved). The page and the server both ask `movedTo`, so what's said is what happens. Something new that has a day of the trip goes in there. What's booked keeps its days: every place to stay, and whatever on the plan has a
  confirmation number or a ticket. A page that doesn't send `movePlan` moves nothing. `server/test/moving.test.ts`.
- **Where somebody sets out from is theirs alone** (`people.home`, `TripView.home`; the owner's choice, 1 January 2027): each person puts in their own, for one trip, and it's never sent to planners, Claude, the group's text or a printed
  plan (`withoutHome`, `shared/leaving.ts`), so it has no tool. It only says when to leave for the first thing they travel on (`leavesHome`), and it's offered on Home the day before (`askHome`; the owner's pick, over a row under Travel
  from the start), then changed under Travel. `server/test/home.test.ts`.
- **A pet belongs to the people bringing it, and their days and places are its own** (`shared/pets.ts`): it's never counted as a person, in a cost, a car or a room. Whether it can stay is a part
  of its own that only they are asked about (`partsFor`), so never write how many parts there are, and the pet fee goes to them alone (`feePayers`; a cost for one has `petFee`). Pets have their own list
  under the people, and something on the plan can say if one can come, which is only a note and never a warning (the owner's choices, 31 December 2026, over a line in "What it costs", a
  line under whoever is bringing one, and leaving pets off the plan). A missing answer or weight is said, never guessed. `server/test/pets.test.ts`.
- **What's shared from another app on an iPhone waits with what's emailed in** (`server/src/sharing.ts`, `shared/sharing.ts`): whoever shares it picks the trip and presses Send (the owner's choice, 1 January 2027, over
  sending it to the next trip right away, where the wrong trip's planners could see it first). The card is a program of its own on the phone, and its key (`share_keys`) can only list their trips and send
  something in. Never let it read more of a trip. What can't be kept is refused with the reason, never left out, and a link alone isn't read, because nothing opens links. The card is `phone/targets/share`, and a phone keeps an old one for months, so what it
  sends and reads can't be renamed. `server/test/sharing.test.ts`.
- **What can be changed with no signal is `canHold`** (`shared/held.ts`), and `withHeld` shows it until it's sent. Add only what can't be wrong by the
  time it arrives, never an answer about a house, and make sending it twice harmless. Getting into a car is held though the seat can go first: the refusal says so (the owner's choice, 29 December 2026). `server/test/held.test.ts` checks both against the server.
- **A form sends only what was changed on it** (`useOpened`, `web/src/unsaved.ts`, and `changed`, `shared/edits.ts`), because somebody else may have changed the rest since
  it was opened. Fields that mean nothing apart go together, and a list goes with what it `was`, so the server keeps what others added. An old page and Claude still send
  everything, so the server fills in what's missing and takes the rest as it comes. `server/test/edits.test.ts`.
- **Nothing somebody typed is thrown away without asking**: a `Sheet` says whether it has something `unsaved`, and a page calls `useUnsaved`. What has no Save button of its
  own to press, like an answer about a house, is sent when they leave (`useLeaving`).
- **What someone still has to answer is `waitingOn`** (`shared/remind.ts`), for the list, the text and Home. Nobody is asked about a place once the trip has started, or about a booked hotel once
  cancelling it gets nothing back (`stillAsked`, `shared/rules.ts`; the owner's choice, 31 December 2026, over asking until everyone has answered). They can still answer on its page. While nobody knows
  whether the money comes back, they're asked.
- **A place's price starts in what's used where it is** (`priceStarts`, `shared/countries.ts`; the owner's choice, the same day), with the reason under it, and whoever types the price can change it.
- **A person's phone number goes to everyone who's coming** (`shared/calling.ts`; the owner's choice, 31 December 2026, over only planners seeing them all), and is in the app and on paper alone: never in a notification, an
  email, a calendar, the group's text or an answer to Claude. A planner can put one in for somebody (the owner's choice, the same day, over each person only their own), who alone is told (`phoneBy`), and nobody replaces one that its person gave
  (`setNumber`). `changes` says that it happened, never the number. Someone who isn't coming sees nobody's, and nobody sees theirs. A place's own number goes wherever the place does. `server/test/calling.test.ts`, `mcp.test.ts`.
- **A job is one person's, or nobody's** (`shared/jobs.ts`, `server/src/jobs.ts`), and so is a booking (`setBooker`), which anyone but a child can be given (the owner's choice, 31 December 2026, over only planners).
  It's theirs right away and they can say they can't, over being asked first, and they're on Home as a list to check off, over the yellow card (the owner's choices, the same day). Everyone sees who does what, but whether
  they've seen it goes to them and the planners, and why they can't to planners alone, Claude included. Planners give them out, and anyone can take one nobody is doing. What somebody has left is `workLeft`
  (`shared/remind.ts`), apart from `waitingOn`: nobody is waited for because of a job. A planner's own bookings stay in "Still to book". `server/test/jobs.test.ts`, `booker.test.ts`.
- **What someone is notified about is `noticesFor`** (`shared/notify.ts`), worked out from their own `tripView`, so it can't say what they can't see, and sent by one loop a minute (`server/src/notify.ts`). A route never
  sends one. A notice's `key` is what's kept for each phone, so put in it only what should be said again when it changes. It never has a door code, a confirmation number, what someone wants or why something doesn't work
  for them, and comments, costs, lists and your own changes don't send one. Everyone is asked once, on Home, and picks which kinds they get. Whoever has an email and no notifications gets one email a day at most, about
  what needs them and never about changes (the owner's choices, 31 December 2026, over asking after they've answered or been given a job, over only on or off, and over no email). Safari takes notifications away from a
  site that gets one and shows nothing, so `web/public/sw.js` always shows one. `server/test/notify.test.ts`.
- **A trip may have no dates yet** (`startsOn` and `endsOn` are null), so anything about days has to work without them. Which dates to ask about, how
  they're ranked and what a pick disturbs is `shared/when.ts`. Silence is never a yes, and a planner sees who can't come before picking.
- **Claude acts as the person who connected it** (`server/src/mcp.ts`): every tool goes through `onTripAs`, `tripView` and the functions the app's
  routes call. It does what that person can do in the app, so something new in the app gets a tool or a field there too (the owner's choice, 29 December
  2026). That includes answers about dates, votes and wants, their own or for somebody a planner has asked, only as they were said, and a planner's calls: picking the dates, showing a place to
  everyone and taking someone off. Never anyone's link, and never an answer about a house (the owner's choice, the same day). It may say
  what's around a place (the owner's choice, 29 December 2026). Something new for planners to fill in gets a field in `save_house` or
  `save_plan_item`, unless somebody has to have looked first.
- **Who a browser is on a trip comes from the `places` view** (`server/src/db.ts`): a link it opened, or the email it's signed in with. Ask it, never `devices` or
  `sessions` alone. `server/src/accounts.ts` has the rest: an email is seen by its person and the planners and never by Claude, asking for a code says the same thing to
  everyone, and only someone signed in with a trip's email can move it to another. A link has to keep working without an email. A planner stays themselves
  whoever's link is opened there (`plannerHere`, the owner's choice, 30 December 2026). `server/test/accounts.test.ts`.
- **Links to a person's own place go in a request's body, never its address**, so they don't end up in a log. The one exception is somebody's calendar link
  (`people.calendar`), because an address is all a calendar can read. It shows their days and nothing else, leaves out what gets anyone in (door codes, arrival notes, confirmation numbers), and
  only its person is sent it. `server/test/calendar.test.ts`.
- **Migrations** (`server/src/db.ts`) are append-only once the app is online: add yours at the end and its hash at the end of `SHIPPED` in
  `server/test/migrations.test.ts`.
- **Node runs the server's TypeScript directly**: `.ts` in imports, `import type` for types, no enums or parameter properties.
- **Never define a component inside another one's render.** It's a new component every time, so it forgets what it was doing (an upload under way).
- **A page can be a day old, and offline** (`web/public/sw.js`), so don't rename what an open page sends or reads while one could still need it.
- **This repo is public.** No real names, emails, addresses, stories or trip details in code, tests, docs, commits or PRs. Use made-up ones.

## Screens

- White, ink, one gray, and paint for people and buildings. Yellow means "for you" or "not what you asked for". Colors and sizes come from the top of
  `web/src/styles.css`, never a literal in a screen.
- **Show facts as labels and values, not sentences** (the owner's choice, 31 December 2026): "Full refund until" and "May 7", never "You can cancel for free until May 7". `Rows` and `FactSet` (`web/src/Facts.tsx`)
  draw them, and `shared/facts.ts` works out what a place's are. What nobody knows is a row that says "Don't know yet". Only what somebody typed stays in their own words, under the rows.
- Adding a place starts with what kind it is, and a hotel's form is short (`web/src/screens/NewPlace.tsx`; the owner's choice, the same day, over a page that asks "A hotel" or "A house or somewhere else"
  first). What's typed is kept when the kind changes, and sent even when its field isn't there anymore.
- A screen has one main action. Something new goes under More or in a sheet before it gets a tab.
- People are a circle with their initial in their own color (`Face`, `web/src/art.tsx`). Who's waiting is said in words.
- A name that labels something (a row, a list, a button that picks them) has that circle before it: `Who` and `Whos` (`web/src/Who.tsx`). A name inside a sentence, a heading or a button that does something is the
  word alone (the owner's choice, 31 December 2026).
- The decoration is the trip's scene (`Banner`, picked by a planner). Its buildings are scenery: never one per person, and every window is lit
  (the owner's choice, 29 December 2026, over a house each whose lights showed who was waiting). Something new about a person goes beside their initial.
- The logo is `Mark` (`web/src/Logo.tsx`), a W drawn as a route (the owner's pick, 29 December 2026). `web/public/icon.svg`, both PNG icons and
  `phone/assets/icon.png` are the same drawing, so change them together.
- There are no tests for screens. Check a change at 320px, 390px and 1280px, dark, and with large text (`html { font-size: 24px }`).
- Mock up a new screen or a layout change and let the owner pick before building it. The PR says `Mock: <shown and picked>` or `Mock: skipped, <why>`.
- "The owner's choice" in a comment marks a decision: ask before changing what it describes.

## The iPhone app

- **It's the site, with only what a page can't do by itself in an app** (`phone/App.tsx`; the owner's choice, 30 December 2026, over building every screen again). A new screen goes in `web/`,
  and nothing in it should depend on the app: `inApp` (`web/src/phone.ts`) is for what's different there.
- **An app from months ago shows today's site.** So the site asks the app only for what that version can do, and what an old one doesn't know about needs another way.
- **What works with no signal in Safari needs two things in the app**: the address in `WKAppBoundDomains` (`phone/app.json`), and `limitsNavigationsToAppBoundDomains`. Nothing from another
  address can load inside it.
- **The card in the share sheet is a program of its own** (`phone/targets/share`, put into the project by `phone/plugins/withShareExtension.js`), with no page, cookie or JavaScript. What it knows is in `ShareKey.swift`,
  which the app and the card both compile. `phone/plugins/lib/nativeTarget.js` is the same file as in the owner's other apps, so fix a problem in it there too.
- **A link to a file starts with `/api/`**, which is how the app knows to open it over the page. Anything else that leaves the site opens in its own app.
- **Nothing in Test compiles the Swift.** The iPhone app workflow does, and presses through the app in a simulator, on Macs at GitHub that are slow and often taken.
- **Open a PR that changes `phone/` once `npm run verify` passes, without waiting for that workflow** (the owner's choice, 31 December 2026, over waiting for it: that took three hours, and nothing was
  wrong with the app). Say in the PR that it hasn't finished, and what only a real iPhone can show. Look at its pictures when it ends (`phone/check/pictures.sh`).
- **When it fails because of the Mac or the check, fix that once and run it once more, then say where it stands.** Go back to the owner when it's the app that's broken. Try a change to `phone/check/`
  here first, with stand-ins for `xcrun` and `maestro`.
- **When something changes both the site and the app, the site gets a PR of its own, first.**
- **A simulator at GitHub can't turn notifications on**: Apple gives it no address (iOS's log says "Client is not supported").

## Copy

Plain enough for someone who doesn't like apps. Say what happened, then what to do. Buttons say what they do. American English, no em dashes, no
emoji, one fact per line and never joined with a dot. An optional field says "(optional)", and its placeholder is only an example ("e.g. ...").

## Pull requests

Open every PR against `main`, never against another PR's branch. Merge `origin/main` into your branch and run `npm run verify` before every push.
`.githooks/pre-push` refuses a push to a branch whose PR has already merged.
