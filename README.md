# Wanderment

Plan a trip together, each in your own time, and then use the plan while you're on it. One person does most of the planning.
Everyone else opens a link: no account, no password, nothing to install.

## What it does

- **Home** says the one thing that's waiting for you. During the trip it's today's plan, tonight's address, door code and Wi-Fi,
  and tomorrow. Everyone is a house along the harbor, and your lights come on when nothing is waiting for you.
- **Houses** are looked at one part at a time: what's around it, your bedroom, stairs and showers, what's nearby, what it costs. Each part
  gets its own answer. Pictures from the road and from above come first and have to be seen, because listing photos leave the
  neighbors out. What you said you want is checked against every house, and what nobody knows is said out loud.
  If a part changes after you answered, you're asked again.
- **Choosing dates.** A trip can start before anyone knows when it is. A planner adds sets of dates of any length, or has every weekend between two days
  listed, and everyone says which ones work, which they could make work and which they can't. Everyone sees the answers, best dates first, and a
  planner picks. Until then this is what the Days tab shows.
- **Days** is the plan: flights, the car, drives, meals and things to do, with times, directions and confirmation numbers. It goes into any
  calendar app as a file.
- **Ideas** come from anyone, and people say which ones they're in for. A planner puts them on a day.
- **Still to book**, on a planner's Home, is whatever on the plan or in Ideas isn't booked yet, soonest first.
- **Remind** (More, Who's coming) writes one text with everything someone still has to do. The planner sends it from their own phone.
- **More** has questions with a few choices, good-to-know notes, lists (to bring, to buy, and your own), who paid for what and who owes whom,
  and who's coming.
- **Use it from Claude** (More) gives an address to add to Claude as a connector. Then Claude can add a flight from its confirmation email, fill in a
  house from its listing, add dates to choose from, say what's left to do and draft reminders, as whoever connected it. It can't answer about a house or dates, say what's around one,
  show one to everyone or see anyone's link.

With no signal, the last copy of the trip and the pictures you've seen still open. You can check off the lists, add to them, add a cost and say
you're in for something, and it's sent once there's a connection. Other changes need one.

People see their own wishes and what they answered about houses, and planners see everyone's. Which dates work for whom is there for everyone to see.

## Running it on a computer

Needs Node 22.18 or later.

```bash
npm install
npm run sample       # a made-up trip, and a link for each person on it ("-- today" for one that's happening now)
npm run dev:api      # the server on :8787
npm run dev:web      # the app at http://localhost:5173
npm run verify       # tsc, the tests in your zone and in UTC+14, the build, git status: before every commit
```

Delete the `data` folder to start over.

## Putting it online

It runs on [Fly.io](https://fly.io) as one small machine with a volume for the database. It sleeps when nobody has it open.

1. The address is the `app` line in `fly.toml`: `https://wanderment.fly.dev`. Every address on Fly.io has to be different from everyone else's, so if
   `fly apps create` says that one is taken, use another there and in the commands below. The app is still called Wanderment.
2. Create it, with a code of your own for starting trips, so strangers can't:

   ```bash
   fly apps create wanderment
   fly volumes create trips_data --region iad --size 1
   fly secrets set START_CODE="something only you know"
   fly deploy --ha=false
   ```

   `--ha=false` matters: the database is one file on one volume, so there must be one machine.
3. Open the address, press "Start a new trip" and type the code. Then More, Who's coming has a link to send each person.

To put every merge to `main` online by itself, add an Actions secret called `FLY_API_TOKEN` with what `fly tokens create deploy` prints.

**Copies.** Fly copies the volume every day and keeps 30 (`fly volumes snapshots list`). For one of your own:

```bash
fly ssh console -C "node /app/server/src/copy.ts"
fly ssh sftp get /data/trips-copy.db
```

## How it's built

`shared/` is the rules and the words both sides use, `server/` is Hono over SQLite, and `web/` is React with no router or state library.

**Links are the way in.** Everyone has their own, which signs in any phone or computer that opens it. The group's link asks which name is
yours, and never offers a planner's. A link's secret is after the `#`, so browsers don't send it in an address or tell other sites, and it's taken out of the address
once it's used. "Make a new link" (More, Who's coming) stops an old one and signs out whoever used it.

**Claude connects over MCP** at `/mcp`, with OAuth (`server/src/connect.ts`, `oauth.ts`; the tools are `mcp.ts`). A connection is one more device that has
opened someone's link, with a key of its own, so it sees and changes what they can, and a new link cuts it off too.
