<?php
// Shared code: database connection, validation and queue rules.

const VISITS = ['General', 'Follow-up', 'Vaccination'];

// Allowed status changes (same state machine as Assignment 1).
const TRANSITIONS = [
    'waiting'   => ['called', 'cancelled'],
    'called'    => ['done', 'cancelled'],
    'done'      => [],
    'cancelled' => [],
];

// Open (and create if needed) the SQLite database.
function db(string $file = __DIR__ . '/data/clinic.sqlite'): PDO
{
    if ($file !== ':memory:' && !is_dir(dirname($file))) {
        mkdir(dirname($file));
    }
    $pdo = new PDO('sqlite:' . $file);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec(file_get_contents(__DIR__ . '/schema.sql'));
    return $pdo;
}

// ---------- Validation ----------

// Returns an error message, or null when the input is valid.
function validate_ticket(string $initials, string $visit): ?string
{
    if (!preg_match('/^[A-Za-z]{2,3}$/', $initials)) {
        return 'Initials must be 2 or 3 letters.';
    }
    if (!in_array($visit, VISITS, true)) {
        return 'Choose a valid visit type.';
    }
    return null;
}

function validate_minutes($value): ?string
{
    if (filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 60]]) === false) {
        return 'Enter a whole number from 1 to 60.';
    }
    return null;
}

// ---------- Queries (prepared statements for all user input) ----------

function get_avg_minutes(PDO $pdo): int
{
    $value = $pdo->query("SELECT value FROM settings WHERE name = 'avg_minutes'")->fetchColumn();
    return $value === false ? 8 : (int) $value;
}

function set_avg_minutes(PDO $pdo, int $minutes): void
{
    $stmt = $pdo->prepare("INSERT OR REPLACE INTO settings (name, value) VALUES ('avg_minutes', ?)");
    $stmt->execute([$minutes]);
}

function find_ticket(PDO $pdo, int $number): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM tickets WHERE number = ?');
    $stmt->execute([$number]);
    return $stmt->fetch() ?: null;
}

function create_ticket(PDO $pdo, string $initials, string $visit, string $owner): int
{
    $stmt = $pdo->prepare(
        'INSERT INTO tickets (initials, visit, status, priority, issued_at, owner)
         VALUES (?, ?, \'waiting\', 0, ?, ?)'
    );
    $stmt->execute([strtoupper($initials), $visit, date('c'), $owner]);
    return (int) $pdo->lastInsertId();
}

// Change a ticket's status. Staff can make any allowed change;
// a patient can only cancel their own waiting ticket.
// Returns an error message, or null on success.
function change_status(PDO $pdo, int $number, string $newStatus, bool $isStaff, string $owner): ?string
{
    $ticket = find_ticket($pdo, $number);
    if (!$ticket) {
        return 'Token not found.';
    }
    if (!$isStaff && !($newStatus === 'cancelled' && $ticket['owner'] === $owner)) {
        return 'Not allowed.';
    }
    if (!in_array($newStatus, TRANSITIONS[$ticket['status']] ?? [], true)) {
        return 'Cannot change a ' . $ticket['status'] . ' token to ' . $newStatus . '.';
    }
    $stmt = $pdo->prepare('UPDATE tickets SET status = ? WHERE number = ?');
    $stmt->execute([$newStatus, $number]);
    return null;
}
