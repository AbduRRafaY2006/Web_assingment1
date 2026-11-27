-- Clinic Queue Demonstrator schema (SQLite)

CREATE TABLE IF NOT EXISTS tickets (
  number    INTEGER PRIMARY KEY AUTOINCREMENT,
  initials  TEXT    NOT NULL,
  visit     TEXT    NOT NULL CHECK (visit IN ('General', 'Follow-up', 'Vaccination')),
  status    TEXT    NOT NULL DEFAULT 'waiting'
            CHECK (status IN ('waiting', 'called', 'done', 'cancelled')),
  priority  INTEGER NOT NULL DEFAULT 0,
  issued_at TEXT    NOT NULL,
  owner     TEXT                -- random id of the browser session that created it
);

CREATE TABLE IF NOT EXISTS settings (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
