<?php
// /api/characters.php
// Endpoint CRUD de Personagens vinculado à sessão autenticada no MySQL (lord_dungeon)

declare(strict_types=1);

session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/config/db.php';

const MAX_CHARACTERS_PER_ACCOUNT = 3;

function sendJson(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

// Exige conta autenticada via $_SESSION (definida em /api/auth.php)
if (empty($_SESSION['account_id'])) {
    sendJson(401, [
        'success' => false,
        'message' => 'Sessão expirada ou modo offline. Faça login para salvar no servidor.'
    ]);
}

$accountId = (int)$_SESSION['account_id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDbConnection();

// Catálogo oficial de classes iniciais (servidor valida para evitar manipulação no cliente)
$classCatalog = [
    'warrior' => [
        'hp' => 120, 'maxHp' => 120, 'stamina' => 100, 'attack' => 12, 'defense' => 8
    ],
    'miner_smith' => [
        'hp' => 105, 'maxHp' => 105, 'stamina' => 120, 'attack' => 10, 'defense' => 7
    ],
    'ranger' => [
        'hp' => 100, 'maxHp' => 100, 'stamina' => 115, 'attack' => 11, 'defense' => 6
    ],
];

/**
 * Formata uma linha da tabela `characters` para o formato esperado pelo front-end
 */
function formatCharacterRow(array $row): array
{
    return [
        'id'          => (int)$row['id'],
        'account_id'  => (int)$row['account_id'],
        'name'        => $row['name'],
        'class_id'    => $row['class_id'],
        'level'       => (int)$row['level'],
        'xp'          => (int)$row['xp'],
        'world_id'    => $row['world_id'],
        'position'    => [
            'x' => (float)$row['pos_x'],
            'y' => (float)$row['pos_y'],
            'z' => (float)$row['pos_z'],
        ],
        'stats'       => json_decode($row['stats_json'], true) ?: [],
        'professions' => json_decode($row['professions_json'], true) ?: [],
        'inventory'   => json_decode($row['inventory_json'], true) ?: [],
        'equipment'   => json_decode($row['equipment_json'], true) ?: [],
        'last_played_at' => $row['last_played_at'],
    ];
}

// ==========================================
// GET: LISTAR PERSONAGENS DA CONTA
// ==========================================
if ($method === 'GET') {
    $stmt = $pdo->prepare(
        'SELECT id, account_id, name, class_id, level, xp, world_id,
                pos_x, pos_y, pos_z, stats_json, professions_json,
                inventory_json, equipment_json, last_played_at
         FROM characters
         WHERE account_id = :account_id
         ORDER BY id ASC'
    );
    $stmt->execute([':account_id' => $accountId]);
    $rows = $stmt->fetchAll();

    $characters = array_map('formatCharacterRow', $rows);

    sendJson(200, [
        'success'    => true,
        'characters' => $characters
    ]);
}

// ==========================================
// POST: CRIAR NOVO PERSONAGEM
// ==========================================
if ($method === 'POST') {
    $rawBody = file_get_contents('php://input');
    $data = json_decode($rawBody, true);

    if (!is_array($data)) {
        sendJson(400, ['success' => false, 'message' => 'Payload JSON inválido.']);
    }

    $name    = trim((string)($data['name'] ?? ''));
    $classId = trim((string)($data['class_id'] ?? 'warrior'));
    $worldId = trim((string)($data['world_id'] ?? 'world_main_01'));

    if (!preg_match('/^[a-zA-Z0-9_]{3,20}$/', $name)) {
        sendJson(422, ['success' => false, 'message' => 'Nome inválido: use 3 a 20 caracteres (letras, números ou _).']);
    }

    if (!array_key_exists($classId, $classCatalog)) {
        sendJson(422, ['success' => false, 'message' => 'Arquétipo de classe inválido.']);
    }

    // Verifica limite de personagens por conta
    $stmtCount = $pdo->prepare('SELECT COUNT(*) AS total FROM characters WHERE account_id = :account_id');
    $stmtCount->execute([':account_id' => $accountId]);
    $total = (int)$stmtCount->fetch()['total'];

    if ($total >= MAX_CHARACTERS_PER_ACCOUNT) {
        sendJson(409, ['success' => false, 'message' => 'Limite máximo de 3 personagens por conta atingido.']);
    }

    // Verifica unicidade global do nome (preparado para o MMORPG)
    $stmtName = $pdo->prepare('SELECT id FROM characters WHERE name = :name LIMIT 1');
    $stmtName->execute([':name' => $name]);
    if ($stmtName->fetch()) {
        sendJson(409, ['success' => false, 'message' => 'Já existe um aventureiro com esse nome no reino.']);
    }

    $initialStats = $classCatalog[$classId];
    $initialProfessions = [
        'mining'        => ['level' => 1, 'xp' => 0],
        'blacksmithing' => ['level' => 1, 'xp' => 0],
    ];
    $initialInventory = [];
    $initialEquipment = [
        'helmet'   => null,
        'chest'    => null,
        'legs'     => null,
        'boots'    => null,
        'mainHand' => null,
        'offHand'  => null,
    ];

    $stmtInsert = $pdo->prepare(
        'INSERT INTO characters
            (account_id, name, class_id, level, xp, world_id, pos_x, pos_y, pos_z,
             stats_json, professions_json, inventory_json, equipment_json)
         VALUES
            (:account_id, :name, :class_id, 1, 0, :world_id, 0, 10, 0,
             :stats_json, :professions_json, :inventory_json, :equipment_json)'
    );

    $stmtInsert->execute([
        ':account_id'       => $accountId,
        ':name'             => $name,
        ':class_id'         => $classId,
        ':world_id'         => $worldId ?: 'world_main_01',
        ':stats_json'       => json_encode($initialStats, JSON_UNESCAPED_UNICODE),
        ':professions_json' => json_encode($initialProfessions, JSON_UNESCAPED_UNICODE),
        ':inventory_json'   => json_encode($initialInventory, JSON_UNESCAPED_UNICODE),
        ':equipment_json'   => json_encode($initialEquipment, JSON_UNESCAPED_UNICODE),
    ]);

    $newId = (int)$pdo->lastInsertId();

    $stmtFetch = $pdo->prepare(
        'SELECT id, account_id, name, class_id, level, xp, world_id,
                pos_x, pos_y, pos_z, stats_json, professions_json,
                inventory_json, equipment_json, last_played_at
         FROM characters
         WHERE id = :id LIMIT 1'
    );
    $stmtFetch->execute([':id' => $newId]);
    $createdRow = $stmtFetch->fetch();

    sendJson(201, [
        'success'   => true,
        'message'   => 'Personagem criado e salvo no banco!',
        'character' => formatCharacterRow($createdRow)
    ]);
}
// ==========================================
// PUT: SALVAR PROGRESSO DO PERSONAGEM
// ==========================================
if ($method === 'PUT') {
    $rawBody = file_get_contents('php://input');
    $data = json_decode($rawBody, true);
    $charId = (int)($data['id'] ?? 0);

    if ($charId <= 0) {
        sendJson(400, ['success' => false, 'message' => 'ID de personagem inválido.']);
    }

    $pos = $data['position'] ?? ['x' => 0.5, 'y' => 3, 'z' => 0.5];
    $stats = $data['stats'] ?? [];
    $professions = $data['professions'] ?? [];
    $inventory = $data['inventory'] ?? [];
    $equipment = $data['equipment'] ?? [];

    $stmtUpd = $pdo->prepare(
        'UPDATE characters
         SET pos_x = :pos_x,
             pos_y = :pos_y,
             pos_z = :pos_z,
             stats_json = :stats_json,
             professions_json = :professions_json,
             inventory_json = :inventory_json,
             equipment_json = :equipment_json,
             last_played_at = CURRENT_TIMESTAMP
         WHERE id = :id AND account_id = :account_id'
    );

    $stmtUpd->execute([
        ':pos_x'            => (float)($pos['x'] ?? 0.5),
        ':pos_y'            => (float)($pos['y'] ?? 3),
        ':pos_z'            => (float)($pos['z'] ?? 0.5),
        ':stats_json'       => json_encode($stats, JSON_UNESCAPED_UNICODE),
        ':professions_json' => json_encode($professions, JSON_UNESCAPED_UNICODE),
        ':inventory_json'   => json_encode($inventory, JSON_UNESCAPED_UNICODE),
        ':equipment_json'   => json_encode($equipment, JSON_UNESCAPED_UNICODE),
        ':id'               => $charId,
        ':account_id'       => $accountId
    ]);

    sendJson(200, [
        'success' => true,
        'message' => 'Progresso salvo no banco de dados!'
    ]);
}

// ==========================================
// DELETE: EXCLUIR PERSONAGEM DA CONTA
// ==========================================
if ($method === 'DELETE') {
    $rawBody = file_get_contents('php://input');
    $data = json_decode($rawBody, true);
    $charId = (int)($data['id'] ?? $_GET['id'] ?? 0);

    if ($charId <= 0) {
        sendJson(400, ['success' => false, 'message' => 'ID de personagem inválido.']);
    }

    // Garante que o personagem pertence à conta logada
    $stmtDel = $pdo->prepare('DELETE FROM characters WHERE id = :id AND account_id = :account_id');
    $stmtDel->execute([
        ':id'         => $charId,
        ':account_id' => $accountId
    ]);

    if ($stmtDel->rowCount() === 0) {
        sendJson(404, ['success' => false, 'message' => 'Personagem não encontrado ou sem permissão.']);
    }

    sendJson(200, [
        'success' => true,
        'message' => 'Personagem removido com sucesso.'
    ]);
}

sendJson(405, ['success' => false, 'message' => 'Método HTTP não suportado.']);