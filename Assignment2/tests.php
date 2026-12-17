<?php
// Simple tests for the server rules. Run:  php tests.php
// Uses an in-memory database, so the real data is not touched.
require __DIR__ . '/lib.php';

$passed = 0;
$failed = 0;

function check(string $name, bool $result): void
{
    global $passed, $failed;
    echo ($result ? 'PASS' : 'FAIL') . "  $name\n";
    $result ? $passed++ : $failed++;
}

$pdo = db(':memory:');
$ticket = create_ticket($pdo, 'ab', 'General', 'owner-1');

// 1. Invalid / missing input is rejected
check('Invalid initials are rejected', validate_ticket('A1', 'General') !== null);
check('Missing visit type is rejected', validate_ticket('AB', '') !== null);
check('Average minutes out of range is rejected', validate_minutes('99') !== null);
check('Valid input is accepted', validate_ticket('AB', 'General') === null);

// 2. A successful update
check('Staff can call a waiting token', change_status($pdo, $ticket, 'called', true, 'staff') === null);
check('Status is saved in the database', find_ticket($pdo, $ticket)['status'] === 'called');

// 3. Unauthorized operations
$other = create_ticket($pdo, 'CD', 'Vaccination', 'owner-1');
check('Patient cannot call a token', change_status($pdo, $other, 'called', false, 'owner-1') === 'Not allowed.');
check("Patient cannot cancel someone else's token", change_status($pdo, $other, 'cancelled', false, 'owner-2') === 'Not allowed.');
check('Patient can cancel their own token', change_status($pdo, $other, 'cancelled', false, 'owner-1') === null);

// 4. Invalid operations
check('Cannot move a cancelled token back to called', change_status($pdo, $other, 'called', true, 'staff') !== null);
check('Unknown token is reported', change_status($pdo, 999, 'done', true, 'staff') === 'Token not found.');

echo "\n$passed passed, $failed failed\n";
exit($failed === 0 ? 0 : 1);
