# Clinic Queue Demonstrator (Assignment 2)

Assignment 2: the Assignment 1 app extended with PHP, a SQLite database, a JSON API and Fetch.

**Assigned idea:** Clinic Queue Demonstrator. Token issuance, queue status, staff priority controls and wait-time estimates, with a clear demo-only notice.

**Extra rule / data variant from instructor:** _(write it here, and say how the app handles it)_

> Demo only. This is a classroom prototype, not a real clinic system. All records are made up and only use initials.

## What's new since Assignment 1

- Tokens and settings are stored in **SQLite** using **PDO** (`schema.sql`, `seed.php`).
- **`api.php`** is a JSON endpoint. The page calls it with `fetch()` and `async/await`, with no page reloads.
- Full CRUD workflow:
  - **Create:** a patient gets a token.
  - **Read:** the queue is loaded and polled every 10 seconds.
  - **Update:** staff call a token, mark it done, toggle priority or change the average minutes.
  - **Delete:** staff delete done or cancelled tokens.
- **Loading, success, empty and error states:** "Loading queue...", green and red messages, and "No tokens match".
- **Server validation:** initials (2–3 letters), visit type (from a fixed list), minutes (1–60) and status changes (state machine). Browser checks are only for convenience.
- **Prepared statements** for every query that contains user input.
- **Output encoding:** all data is shown with `textContent`. The CSRF token is printed with `htmlspecialchars`.
- **Session ownership:** each browser session gets a random owner id. A patient can only cancel *their own* waiting token. Staff actions need a staff sign-in (session).
- **CSRF protection:** every POST must send the session's token in the `X-CSRF-Token` header.
- **Browser storage:** only the queue status filter is saved, in `localStorage`. It is a non-sensitive preference.

## Setup

Requirements: PHP 8.5 with the `pdo_sqlite` extension.

1. Clone the repository and open the `prot2` folder in a terminal.
2. Create and seed the database:
   ```
   php seed.php
   ```
3. Start the server:
   ```
   php -S localhost:8000
   ```
4. Open http://localhost:8000 in a browser.

If PHP says `could not find driver`, `pdo_sqlite` is not enabled. You can either:
- enable `extension=pdo_sqlite` in `php.ini`, or
- add the extension on the command line, for example:
  ```
  php -d extension_dir="C:/path/to/php/ext" -d extension=pdo_sqlite -S localhost:8000
  ```

**Staff sign-in:** the demo PIN is `1234`. Set the `STAFF_PIN` environment variable to use a different one.

## Tests

Run `php tests.php`. It uses an in-memory database, so the real data is not changed.

| # | Case | Expected |
| --- | --- | --- |
| 1 | Invalid initials (`A1`), missing visit type, minutes out of range | Rejected with a message |
| 2 | Staff call a waiting token | Status saved as `called` |
| 3 | Patient tries to call a token, or cancel someone else's | `Not allowed.` (HTTP 403 from the API) |
| 4 | Cancelled token moved back to called, unknown token | Rejected |

These cases were also tested by hand against the running API with curl:
- a POST without a CSRF token returns 403;
- a patient calling `delete` returns 403 "Staff only.";
- a wrong staff PIN returns 401.

## Files

| File | Purpose |
| --- | --- |
| `index.php` | Page structure, creates the CSRF token |
| `api.php` | JSON endpoint (CRUD, login, CSRF and role checks) |
| `lib.php` | PDO connection, validation, queue rules |
| `schema.sql` | Database tables |
| `seed.php` | Resets the database with 6 demo tokens |
| `tests.php` | Server-side test cases |
| `script.js` | Fetch calls, rendering, states, polling |
| `style.css` | Same styles as Assignment 1 plus small additions |




## Screenshots
Patient Window:
![Patient view](Patient.png)
Staff Window:
![Staff view](Stuff.png)


## AI assistance disclosure

An AI assistant (Claude) helped with this assignment. Its work was reviewed, tested and then integrated.

## Reused code and assets

None. No libraries, frameworks, templates or external assets are used.
