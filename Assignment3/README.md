# Clinic Queue Demonstrator (Assignment 3)

A full-stack MERN rebuild of the clinic queue from Assignments 1 and 2: React on the front end, an Express REST API, and MongoDB.

**Assigned idea:** Clinic Queue Demonstrator. Token issuance, queue status, staff priority controls and wait-time estimates, with a clear demo-only notice.

**Idea number:** 28

![Patient view of a token that has been called](docs/screenshots/patient-called.png)

## What the app does

| Who | Can do |
| --- | --- |
| Anyone | Watch the **waiting-room display board** (`/board`): token numbers and counters only, no initials. |
| Patient (self-registered) | Take a number for a visit type. Follow their place in line and estimated wait live. Get alerted when called. Check any token by number. Cancel **their own** waiting token. |
| Staff (seeded accounts) | Pick a counter, call the next patient (priority first), mark visits done or no-show, toggle priority, issue walk-in tokens, delete closed tokens, change minutes per patient and open counters. See today's summary. |

### Carried forward from Assignments 1 and 2

- Token issuance with 2–3 letter initials and a fixed list of visit types.
- The status state machine: `waiting → called → done`, and `cancelled` from either active state.
- Priority tokens are served first. Estimates are based on position × average minutes.
- "Check my token", the status filter (saved in `localStorage`) and search by token or initials.
- Patients can only cancel their own token. Staff-only actions are checked on the server.
- Loading, empty, success and error states. Server-side validation. The demo-only notice.
- The six demo records (AK, MR, SH, BT, ZN, FA) are still in the seed data.

### New in Assignment 3

- **Real accounts and roles.** Registration and sign-in replace the shared staff PIN and the anonymous session id. Passwords are hashed with bcrypt.
- **REST API** with proper resources, verbs and status codes ([docs/API.md](docs/API.md)).
- **MongoDB** with schema validation, a unique partial index for one active token per patient, an atomic token sequence, and an audit history on every token.

**The new feature: service counters and a live display board.**
Staff call patients *to a specific counter*. The waiting-room board shows `A-117 → 2` on split-flap tiles, flashes new calls and can play a chime. The patient's phone turns yellow with "Go to counter 2". Every screen updates the moment something changes, through server-sent events, with no page refresh. Each counter serves one patient at a time, and estimates now take the number of open counters into account.

**Summary view: "Today at the clinic"** (staff). It shows tokens issued, visits done, the *measured* average wait and visit length, the cancel rate, arrivals per hour and a breakdown by visit type. It also compares the measured visit length with the configured minutes per patient and offers a one-click fix, so the estimates patients see stay honest.

### New for the semester project

Eight features on top of Assignment 3, using the same look and components:

1. **Patient feedback and ratings.** After a visit is marked done, the patient can rate it 1–5 stars with an optional comment (once per visit, own visits only). Staff see the average rating, a star breakdown and the latest comments on **Today**.
2. **My visits (patient history).** A new patient page (`/history`) lists every token the patient has taken, with date, wait, status, the full timeline and a "Rate visit" button for unrated visits. Tiles show visits done and their average wait.
3. **Clinic notices.** Staff post a short announcement (for example "Doctor delayed 15 min"). It appears on the waiting-room board and the patient page straight away, through the live event stream.
4. **Pause / resume intake.** Staff can stop patients from taking new numbers (end of day, emergencies). The board and the patient page say so, the button is disabled, and the server refuses new patient tokens with 409. Walk-ins from the front desk still work.
5. **Private staff notes.** Staff can add notes to any token from its expanded row on the front desk (for example "needs wheelchair"). Each note records who wrote it and when. Patients never receive them from the API.
6. **CSV export and per-counter report.** **Today** has a "Download CSV" button for today's tokens (spreadsheet-injection safe) and a table comparing counters: visits done, average visit length and average wait.
7. **Appointments.** Patients book a 30-minute slot up to 14 days ahead (`/appointments`), then check in from 15 minutes before to 15 minutes after the time. Checking in issues a priority token through the same code as "Take a number". Staff see each day's bookings (`/schedule`) and can check in or cancel for a patient. A slot holds two bookings and a patient has one upcoming booking; unique partial indexes enforce both, so simultaneous requests cannot overbook. Check-in still works while intake is paused, because the place was promised earlier.
8. **Step away.** A waiting patient can leave the waiting room for 10, 20 or 30 minutes and keep their place. They are skipped by **Call next** and left out of the estimates, then rejoin at their old place when they press "I am back" or the time runs out. Staff can end it from the front desk.

The new endpoints are documented at the end of [docs/API.md](docs/API.md) and covered by 22 extra server tests.

## Screenshots

| | |
| --- | --- |
| ![Sign in](docs/screenshots/signin.png) Sign in (shows the live "now serving" number) | ![Take a number](docs/screenshots/patient-take.png) Patient taking a number |
| ![Waiting](docs/screenshots/patient-waiting.png) Patient waiting, place in line and estimate | ![Front desk](docs/screenshots/desk.png) Staff front desk |
| ![Insights](docs/screenshots/insights.png) Today's summary | ![Board](docs/screenshots/board.png) Waiting-room display board |
| ![Board, new call](docs/screenshots/board-new-call.png) Board flashing a new call | ![Mobile](docs/screenshots/m-patient.png) Mobile layout |
| ![Feedback](docs/screenshots/patient-feedback.png) Rating a finished visit | ![My visits](docs/screenshots/patient-history.png) Patient visit history |
| ![Staff notes](docs/screenshots/desk-notes.png) Staff notes, clinic notice and intake switch | ![Paused](docs/screenshots/board-paused.png) Board with notice and paused intake |
| ![Stepped away](docs/screenshots/patient-away.png) Patient who has stepped away | ![Appointments](docs/screenshots/patient-appointment.png) Appointment ready for check-in |
| ![Paused patient](docs/screenshots/patient-paused.png) Patient view while intake is paused | ![Mobile desk](docs/screenshots/m-desk.png) Mobile front desk |

## Setup and running

**Requirements:** Node.js 22 or newer and MongoDB 6 or newer. A local `mongod` works, and so does a free MongoDB Atlas cluster.

```bash
cd Assignment3        # on main; on the assignment-3 branch the project is at the root
npm run setup                          # installs root, server and client packages
cp server/.env.example server/.env     # then edit server/.env
```

In `server/.env`, set `JWT_SECRET` to a long random string. One way to make one:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Change `MONGO_URI` if your database is not at `mongodb://127.0.0.1:27017/clinic_queue`.

```bash
npm run seed     # resets the database: 6 users, 18 tokens, settings
npm run dev      # API on http://localhost:4000, React app on http://localhost:5173
```

Open **http://localhost:5173**. The Vite dev server forwards `/api` to the API.

**Single-port mode (what you would deploy):**

```bash
npm run build    # builds the React app into client/dist
npm start        # Express serves the API and the built app on http://localhost:4000
```

### Deploying to Railway

One Railway service runs the `Dockerfile` in this folder: it builds the React app, then Express serves it and the API from the same origin. A second service runs MongoDB.

1. Create a Railway project and add a **MongoDB** database to it.
2. Add a service for the app and set these variables:

   | Variable | Value |
   | --- | --- |
   | `MONGO_URI` | `${{MongoDB.MONGO_URL}}` (use the database service's name) |
   | `JWT_SECRET` | a new random string of at least 32 characters, not the local one |
   | `CLINIC_TZ` | `Asia/Karachi`, so "today" starts at local midnight and not at UTC midnight |

   Railway sets `PORT`, and the `Dockerfile` sets `NODE_ENV=production`.
3. Deploy with `railway up` from this folder. To deploy from GitHub instead, set the service's root directory to `/Assignment3`.
4. Set the health check path to `/api/health` and generate a public domain.
5. Load the demo data once, inside the deployed service: `node src/seed.js`. **This deletes everything in the database first**, so don't run it again unless you want a reset.

Keep the service at one replica. Live updates are sent from memory, so a second replica would miss changes made on the first.

### Deploying to Vercel

`vercel.json` builds the React app as static files and runs the whole API as one function (`api/index.mjs`). In Vercel, import the repository, set **Root Directory** to `Assignment3`, and add `MONGO_URI` (MongoDB Atlas), `JWT_SECRET` and `CLINIC_TZ` (for example `Asia/Karachi`). Use the same `CLINIC_TZ` when seeding.

Differences from a normal server: screens refresh every 5 seconds instead of instantly, because functions share no memory for server-sent events, and the sign-in rate limit is counted per running copy of the function.

### Demo accounts

| Username | Password | Role | State after seeding |
| --- | --- | --- | --- |
| `staff1` | `staff-demo-2026` | staff | at counter 1 with A-114 |
| `staff2` | `staff-demo-2026` | staff | |
| `patient1` | `patient-demo-2026` | patient | waiting with A-115 |
| `patient2` | `patient-demo-2026` | patient | waiting with A-116 (priority) |
| `patient3` | `patient-demo-2026` | patient | waiting with A-117 |
| `patient4` | `patient-demo-2026` | patient | no token yet: use this one to take a number, or to check in for the appointment seeded a few minutes from now |

These are throwaway demo credentials, printed by the seed script. They can be changed with `SEED_STAFF_PASSWORD` and `SEED_PATIENT_PASSWORD`. Real secrets live only in `server/.env`, which is git-ignored.

### Suggested walkthrough

1. Open `/board` in one window, and sign in as `patient4` in another.
2. As `patient4`, take a number. The ticket stub shows your place in line and the estimate.
3. In a private window, sign in as `staff1`. Press **Visit done** for A-114, then **Call next patient** until A-119 is called.
4. Watch the board flash the new call and the patient's ticket turn yellow ("Go to counter 1"), with no refresh.
5. As staff, open **Today** and apply the suggested minutes per patient. The estimates on the board change at once.

## Tests

```bash
npm test
```

**Server** (`server/test/`): 51 tests with Node's built-in test runner and Supertest. They run against a throwaway in-memory MongoDB (`mongodb-memory-server`), so your data is never touched. The first run downloads a MongoDB binary. To use one you already have, set `MONGOMS_SYSTEM_BINARY=/path/to/mongod`.

| Group | Cases |
| --- | --- |
| Authentication | register hashes the password and sets an httpOnly cookie; a `role` in the body is ignored; invalid fields give 422 with per-field messages; duplicate username 409; wrong password 401; tampered cookie 401; logout |
| Patient workflow | take a token (201 + Location); invalid visit 422 without using up a number; second active token 409; cancel own token; other patients' initials hidden |
| Staff workflow | call next takes priority first and assigns the counter; one patient per counter (409); empty queue 409; walk-ins validated; settings change the estimates; out-of-range settings 422; illegal status change 409; only closed tokens can be deleted; today's summary |
| Unauthorized | signed-out users get 401 on read, create and call next; patients get 403 on call, priority, delete and call next; patients get 403 cancelling someone else's token (and the record is unchanged); patients get 403 on settings and stats; non-JSON writes get 415 |
| Privacy | the public board never contains initials |
| Semester features | feedback once per done visit, owner only, validated; staff notes hidden from patients; paused intake blocks patients but not walk-ins; announcements on the board; ratings and counters in the summary; CSV export staff-only and formula-safe |
| Appointments (`appointments.test.js`) | slot rules; no overbooking under simultaneous requests; one upcoming booking; missed bookings; check-in window, double click and paused intake; 401/403 and staff access |
| Step away (`hold.test.js`) | skipped by call next, board and estimates; old place on return; ends by itself; owner or staff only; invalid durations |

**Client** (`client/src/__tests__`): 20 tests with Vitest and Testing Library. They cover the ticket stub in its waiting and called states, the role-dependent table columns, the filter counts, and the API client: JSON writes, 422 field errors, 401 signing out locally, 403 not signing out, and network failures. They also cover booking, check-in timing, the staff schedule, stepping away and how durations are formatted.

## From the PHP/SQLite model to MongoDB

| Assignment 2 (SQLite, `schema.sql`) | Assignment 3 (MongoDB) | Notes |
| --- | --- | --- |
| `tickets` table | `tickets` collection | One document per token |
| `number INTEGER PRIMARY KEY AUTOINCREMENT` | `number` (unique index) + `sequences` collection `{ _id: "ticket", value }` | MongoDB has no autoincrement. `$inc` with `findOneAndUpdate` is atomic. |
| `initials TEXT` | `initials: String`, regex `^[A-Z]{2,3}$`, stored in upper case | Same rule as before, now in the schema |
| `visit TEXT CHECK (IN ...)` | `visit: String`, `enum` | |
| `status TEXT CHECK (IN ...)` | `status: String`, `enum` | Allowed transitions are checked in the route |
| `priority INTEGER 0/1` | `priority: Boolean` | |
| `issued_at TEXT` (ISO string) | `issuedAt: Date` | Real dates allow date maths in aggregations |
| `owner TEXT` (random session id) | `owner: ObjectId → users` (null for walk-ins) | Ownership is tied to an account, not a browser session |
| — | `counter`, `calledAt`, `closedAt` | New: counters and measured times |
| — | `history: [{ status, at, by → users, counter }]` (embedded) | New: audit trail, read with the token in one query |
| — | Unique partial index on `owner` where `status ∈ {waiting, called}` | One active token per patient, enforced by the database |
| `settings (name, value)` key/value rows | `settings` collection, single document `{ _id: "queue", avgMinutes, openCounters }` | Typed and validated (1–60, 1–6) instead of strings |
| Staff PIN in `STAFF_PIN` | `users` collection `{ username, passwordHash, role, initials }` | bcrypt (cost 12). Roles: `patient`, `staff` |

## Security

- Passwords are hashed with bcrypt (cost 12) and are never returned (`select: false`).
- The session is a JWT in an `httpOnly`, `SameSite=Strict` cookie (`Secure` in production). The app never stores it in `localStorage`.
- Every write must be JSON (otherwise 415). Together with SameSite cookies, this blocks cross-site form attacks.
- The server checks every rule again: roles, ownership, state transitions, counter range, and one active token per patient. The UI only hides buttons for convenience.
- `helmet` adds security headers. JSON bodies are limited to 10 kB. Sign-in and registration are rate-limited.
- Search input is reduced to digits or letters before it reaches a query, so there is no regex or operator injection.
- Patients never see other patients' initials. The public board and the event stream show token numbers only.
- `JWT_SECRET` must be set (at least 32 characters) or the server refuses to start. `.env` is git-ignored, and `.env.example` documents every variable.

## Project structure

```
Assignment3/
├── package.json            root scripts (setup, seed, dev, build, start, test)
├── vercel.json             Vercel build and routing
├── api/index.mjs           the Express API as one Vercel function
├── docs/API.md             REST API reference
├── docs/screenshots/
├── server/                 Express + Mongoose
│   ├── src/app.js          middleware, routes, serves client/dist in production
│   ├── src/models/         User, Ticket, Appointment, Settings, Sequence
│   ├── src/routes/         auth, tickets (+ queue/next), appointments, settings, stats, board (+ events)
│   ├── src/middleware/     authentication, roles, JSON-only writes, error mapping
│   ├── src/lib/queue.js    ordering, estimates, role-aware output
│   ├── src/lib/schedule.js appointment slots and check-in times
│   ├── src/seed.js
│   ├── test/               api, appointments, hold (step away), vercel
│   └── test-support/       shared test helpers
└── client/                 React 19 + React Router + Vite
    └── src/
        ├── pages/          Auth, PatientHome, Appointments, MyVisits, StaffDesk, Schedule, Insights, Board, NotFound
        ├── components/     TicketStub, QueueTable, NowServing, Timeline, Stepper, ...
        ├── context/        Auth, Live (server-sent events), Toast
        ├── lib/            api client, formatting, hooks
        └── styles/
```

## Stage history

Every stage has its own branch, and `main` holds all three side by side:

| Stage | Branch | Folder on `main` |
| --- | --- | --- |
| Assignment 1: static HTML, CSS and JS | `assignment-1` | `Assignment1/` |
| Assignment 2: PHP, SQLite, Fetch | `assignment-2` | `Assignment2/` |
| Assignment 3: React, Express, MongoDB | `assignment-3` | `Assignment3/` |

## Contributions

- **Patient feedback and ratings** and **My visits (patient history)** were created by `eisha07`. They were committed from the `AbduRRafaY2006` account in `9340b37`, so the Git history shows that account as the author.

## AI assistance disclosure

An AI assistant (Claude) helped design and write this assignment. I reviewed all of its output, ran it and tested it before including it.

## Reused code and assets

No templates or copied code. Open-source packages are listed in the `package.json` files: Express, Mongoose, bcryptjs, jsonwebtoken, helmet, express-rate-limit, cookie-parser, React, React Router and Vite; Supertest, mongodb-memory-server, Vitest and Testing Library for tests. Fonts: **Archivo** (Omnibus-Type) and **IBM Plex Mono** (IBM), both under the SIL Open Font License, bundled through Fontsource. The icons are hand-drawn inline SVG.
