<?php
// JSON endpoint for the clinic queue.
//   GET  api.php?action=list                 -> all tickets + settings
//   POST api.php?action=issue                -> create a ticket
//   POST api.php?action=status               -> change a ticket's status
//   POST api.php?action=priority             -> toggle priority (staff)
//   POST api.php?action=delete               -> delete a ticket (staff)
//   POST api.php?action=avg                  -> set average minutes (staff)
//   POST api.php?action=login / logout       -> staff sign in / out
// Every POST needs the X-CSRF-Token header.
require __DIR__ . '/lib.php';
session_start();
header('Content-Type: application/json');

// Each browser session gets a random owner id, so patients only control their own tokens.
$_SESSION['owner'] ??= bin2hex(random_bytes(8));
$owner = $_SESSION['owner'];
$isStaff = !empty($_SESSION['staff']);

function reply(int $code, array $data): never
{
    http_response_code($code);
    echo json_encode($data);
    exit;
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];
$input = json_decode(file_get_contents('php://input'), true) ?? [];

if ($method === 'POST') {
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $sent)) {
        reply(403, ['error' => 'Invalid CSRF token. Reload the page.']);
    }
}

// Staff-only actions
if (in_array($action, ['priority', 'delete', 'avg'], true) && !$isStaff) {
    reply(403, ['error' => 'Staff only.']);
}

try {
    $pdo = db();

    if ($action === 'list' && $method === 'GET') {
        $rows = $pdo->query('SELECT * FROM tickets ORDER BY number')->fetchAll();
        $tickets = array_map(function ($t) use ($owner) {
            return [
                'number'   => (int) $t['number'],
                'initials' => $t['initials'],
                'visit'    => $t['visit'],
                'status'   => $t['status'],
                'priority' => (bool) $t['priority'],
                'issuedAt' => $t['issued_at'],
                'mine'     => $t['owner'] === $owner, // never send the owner id itself
            ];
        }, $rows);
        reply(200, ['tickets' => $tickets, 'avgMinutes' => get_avg_minutes($pdo), 'isStaff' => $isStaff]);
    }

    if ($method !== 'POST') {
        reply(405, ['error' => 'Use POST for this action.']);
    }

    $number = (int) ($input['number'] ?? 0);

    switch ($action) {
        case 'issue':
            $initials = trim((string) ($input['initials'] ?? ''));
            $visit = (string) ($input['visit'] ?? '');
            $error = validate_ticket($initials, $visit);
            if ($error) {
                reply(422, ['error' => $error]);
            }
            reply(201, ['number' => create_ticket($pdo, $initials, $visit, $owner)]);

        case 'status':
            $error = change_status($pdo, $number, (string) ($input['status'] ?? ''), $isStaff, $owner);
            if ($error) {
                reply($error === 'Not allowed.' ? 403 : 422, ['error' => $error]);
            }
            reply(200, ['ok' => true]);

        case 'priority':
            $stmt = $pdo->prepare("UPDATE tickets SET priority = 1 - priority WHERE number = ? AND status = 'waiting'");
            $stmt->execute([$number]);
            if ($stmt->rowCount() === 0) {
                reply(422, ['error' => 'Only waiting tokens can change priority.']);
            }
            reply(200, ['ok' => true]);

        case 'delete':
            $stmt = $pdo->prepare('DELETE FROM tickets WHERE number = ?');
            $stmt->execute([$number]);
            if ($stmt->rowCount() === 0) {
                reply(404, ['error' => 'Token not found.']);
            }
            reply(200, ['ok' => true]);

        case 'avg':
            $minutes = $input['minutes'] ?? '';
            $error = validate_minutes($minutes);
            if ($error) {
                reply(422, ['error' => $error]);
            }
            set_avg_minutes($pdo, (int) $minutes);
            reply(200, ['ok' => true]);

        case 'login':
            $pin = getenv('STAFF_PIN') ?: '1234'; // demo PIN, set STAFF_PIN to change it
            if (!hash_equals($pin, (string) ($input['pin'] ?? ''))) {
                reply(401, ['error' => 'Wrong staff PIN.']);
            }
            session_regenerate_id(true);
            $_SESSION['staff'] = true;
            reply(200, ['ok' => true]);

        case 'logout':
            $_SESSION['staff'] = false;
            reply(200, ['ok' => true]);
    }

    reply(400, ['error' => 'Unknown action.']);
} catch (PDOException $e) {
    reply(500, ['error' => 'Database error. Try again.']);
}
