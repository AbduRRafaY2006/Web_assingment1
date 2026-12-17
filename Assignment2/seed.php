<?php
// Reset the database and add the six demo records from Assignment 1.
// Run from this folder:  php seed.php
require __DIR__ . '/lib.php';

$pdo = db();
$pdo->exec('DELETE FROM tickets');
$pdo->exec("DELETE FROM sqlite_sequence WHERE name = 'tickets'");

function minutes_ago(int $m): string
{
    return date('c', time() - $m * 60);
}

// Initials only, no real names (privacy-safe demo data).
$rows = [
    [101, 'AK', 'General',     'done',      0, minutes_ago(55)],
    [102, 'MR', 'Follow-up',   'called',    0, minutes_ago(40)],
    [103, 'SH', 'Vaccination', 'waiting',   0, minutes_ago(30)],
    [104, 'BT', 'General',     'waiting',   1, minutes_ago(20)],
    [105, 'ZN', 'General',     'waiting',   0, minutes_ago(12)],
    [106, 'FA', 'Follow-up',   'cancelled', 0, minutes_ago(5)],
];

$stmt = $pdo->prepare(
    'INSERT INTO tickets (number, initials, visit, status, priority, issued_at) VALUES (?, ?, ?, ?, ?, ?)'
);
foreach ($rows as $row) {
    $stmt->execute($row);
}
set_avg_minutes($pdo, 8);

echo "Database seeded with " . count($rows) . " tickets.\n";
