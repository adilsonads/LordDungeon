<?php
// /api/auth.php
// Endpoint de Autenticação (Login e Registro) - Lord Dungeon

declare(strict_types=1);

session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/config/db.php';

function sendJson(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendJson(405, ['success' => false, 'message' => 'Método não permitido.']);
}

$rawBody = file_get_contents('php://input');
$data = json_decode($rawBody, true);

if (!is_array($data)) {
    sendJson(400, ['success' => false, 'message' => 'Payload JSON inválido.']);
}

$action   = trim((string)($data['action'] ?? ''));
$username = trim((string)($data['username'] ?? ''));
$password = (string)($data['password'] ?? '');

if (!in_array($action, ['login', 'register'], true)) {
    sendJson(400, ['success' => false, 'message' => 'Ação inválida.']);
}

if (strlen($username) < 3 || strlen($username) > 20 || !preg_match('/^[a-zA-Z0-9_]+$/', $username)) {
    sendJson(422, ['success' => false, 'message' => 'Usuário deve ter entre 3 e 20 caracteres (letras, números ou _).']);
}

if (strlen($password) < 4) {
    sendJson(422, ['success' => false, 'message' => 'A senha deve ter no mínimo 4 caracteres.']);
}

$pdo = getDbConnection();

// ==========================================
// FLUXO 1: CRIAR CONTA (REGISTER)
// ==========================================
if ($action === 'register') {
    // Verifica duplicidade (case-insensitive via collation utf8mb4_unicode_ci)
    $stmtCheck = $pdo->prepare('SELECT id FROM accounts WHERE username = :username LIMIT 1');
    $stmtCheck->execute([':username' => $username]);

    if ($stmtCheck->fetch()) {
        sendJson(409, ['success' => false, 'message' => 'Este nome de usuário já está em uso.']);
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);

    $stmtInsert = $pdo->prepare(
        'INSERT INTO accounts (username, password_hash, role, status, last_login_at)
         VALUES (:username, :password_hash, :role, :status, NOW())'
    );

    $stmtInsert->execute([
        ':username'      => $username,
        ':password_hash' => $passwordHash,
        ':role'          => 'player',
        ':status'        => 'active',
    ]);

    $accountId = (int)$pdo->lastInsertId();

    session_regenerate_id(true);
    $_SESSION['account_id'] = $accountId;
    $_SESSION['username']   = $username;
    $_SESSION['role']       = 'player';

    sendJson(201, [
        'success' => true,
        'message' => 'Conta criada com sucesso!',
        'user'    => [
            'id'       => $accountId,
            'username' => $username,
            'role'     => 'player',
            'mode'     => 'online_account'
        ]
    ]);
}

// ==========================================
// FLUXO 2: ENTRAR (LOGIN)
// ==========================================
if ($action === 'login') {
    $stmt = $pdo->prepare(
        'SELECT id, username, password_hash, role, status
         FROM accounts
         WHERE username = :username
         LIMIT 1'
    );
    $stmt->execute([':username' => $username]);
    $account = $stmt->fetch();

    if (!$account || !password_verify($password, $account['password_hash'])) {
        sendJson(401, ['success' => false, 'message' => 'Usuário ou senha inválidos.']);
    }

    if ($account['status'] !== 'active') {
        sendJson(403, ['success' => false, 'message' => 'Esta conta está suspensa.']);
    }

    // Atualiza último acesso
    $stmtUpdate = $pdo->prepare('UPDATE accounts SET last_login_at = NOW() WHERE id = :id');
    $stmtUpdate->execute([':id' => $account['id']]);

    session_regenerate_id(true);
    $_SESSION['account_id'] = (int)$account['id'];
    $_SESSION['username']   = $account['username'];
    $_SESSION['role']       = $account['role'];

    sendJson(200, [
        'success' => true,
        'message' => 'Autenticado com sucesso!',
        'user'    => [
            'id'       => (int)$account['id'],
            'username' => $account['username'],
            'role'     => $account['role'],
            'mode'     => 'online_account'
        ]
    ]);
}
