<?php
// Persistência do mapa oficial. O editor administra este recurso; jogadores só o leem.
declare(strict_types=1);

session_start();
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/config/db.php';

function worldJson(int $status, array $payload): void { http_response_code($status); echo json_encode($payload, JSON_UNESCAPED_UNICODE); exit; }
function requireWorldAdmin(PDO $pdo): void {
    if (empty($_SESSION['account_id'])) worldJson(401, ['success' => false, 'message' => 'Sessão não autenticada.']);
    $stmt = $pdo->prepare('SELECT role FROM accounts WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => (int)$_SESSION['account_id']]);
    if (($stmt->fetch()['role'] ?? null) !== 'admin') worldJson(403, ['success' => false, 'message' => 'Apenas administradores podem salvar o mapa oficial.']);
    $_SESSION['role'] = 'admin';
}

$pdo = getDbConnection();
$pdo->exec('CREATE TABLE IF NOT EXISTS world_maps (
    slug VARCHAR(48) NOT NULL PRIMARY KEY, nome VARCHAR(100) NOT NULL,
    spawn_x DECIMAL(10,2) NOT NULL DEFAULT 0.50, spawn_y DECIMAL(10,2) NOT NULL DEFAULT 3.00, spawn_z DECIMAL(10,2) NOT NULL DEFAULT 0.50,
    blocks_json LONGTEXT NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$slug = (string)($_GET['slug'] ?? 'main');
if ($slug !== 'main') worldJson(422, ['success' => false, 'message' => 'Mapa inválido.']);
if ($method === 'GET') {
    $stmt = $pdo->prepare('SELECT slug, nome, spawn_x, spawn_y, spawn_z, blocks_json, updated_at FROM world_maps WHERE slug = :slug LIMIT 1');
    $stmt->execute([':slug' => 'main']); $row = $stmt->fetch();
    if (!$row) worldJson(200, ['success' => true, 'exists' => false]);
    worldJson(200, ['success' => true, 'exists' => true, 'slug' => $row['slug'], 'nome' => $row['nome'],
        'spawn' => ['x' => (float)$row['spawn_x'], 'y' => (float)$row['spawn_y'], 'z' => (float)$row['spawn_z']],
        'blocks' => json_decode($row['blocks_json'], true) ?: [], 'updated_at' => $row['updated_at']]);
}
if ($method !== 'POST') worldJson(405, ['success' => false, 'message' => 'Método HTTP não suportado.']);
requireWorldAdmin($pdo);
$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data) || ($data['slug'] ?? '') !== 'main' || !is_array($data['blocks'] ?? null)) worldJson(422, ['success' => false, 'message' => 'Payload de mapa inválido.']);
$blocks = $data['blocks'];
if (count($blocks) > 150000) worldJson(422, ['success' => false, 'message' => 'O mapa excede o limite de blocos.']);
$compact = [];
$assetIds = [];
foreach ($blocks as $block) {
    if (!is_array($block) || count($block) !== 4) worldJson(422, ['success' => false, 'message' => 'Bloco inválido.']);
    [$x, $y, $z, $assetId] = array_values($block);
    if (!is_numeric($x) || !is_numeric($y) || !is_numeric($z) || !is_numeric($assetId) || (int)$x != $x || (int)$y != $y || (int)$z != $z || (int)$assetId < 1 || abs((int)$x) > 4096 || abs((int)$y) > 512 || abs((int)$z) > 4096) worldJson(422, ['success' => false, 'message' => 'Coordenada ou asset inválido.']);
    $compact[] = [(int)$x, (int)$y, (int)$z, (int)$assetId];
    $assetIds[(int)$assetId] = true;
}
if ($assetIds) {
    $ids = array_keys($assetIds);
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $assets = $pdo->prepare("SELECT id FROM game_assets WHERE id IN ($marks)");
    $assets->execute($ids);
    if (count($assets->fetchAll(PDO::FETCH_COLUMN)) !== count($ids)) worldJson(422, ['success' => false, 'message' => 'O mapa contém um asset que não existe no catálogo.']);
}
$spawn = $data['spawn'] ?? [];
foreach (['x', 'y', 'z'] as $axis) if (!isset($spawn[$axis]) || !is_numeric($spawn[$axis]) || abs((float)$spawn[$axis]) > 4096) worldJson(422, ['success' => false, 'message' => 'Spawn inválido.']);
$nome = trim((string)($data['nome'] ?? 'Mapa Principal'));
if ($nome === '' || mb_strlen($nome) > 100) $nome = 'Mapa Principal';
$payload = ['success' => true, 'exists' => true, 'slug' => 'main', 'nome' => $nome, 'spawn' => ['x' => (float)$spawn['x'], 'y' => (float)$spawn['y'], 'z' => (float)$spawn['z']], 'blocks' => $compact, 'updated_at' => gmdate('c')];
$stmt = $pdo->prepare('INSERT INTO world_maps (slug, nome, spawn_x, spawn_y, spawn_z, blocks_json) VALUES (:slug, :nome, :x, :y, :z, :blocks) ON DUPLICATE KEY UPDATE nome = VALUES(nome), spawn_x = VALUES(spawn_x), spawn_y = VALUES(spawn_y), spawn_z = VALUES(spawn_z), blocks_json = VALUES(blocks_json), updated_at = CURRENT_TIMESTAMP');
$stmt->execute([':slug' => 'main', ':nome' => $nome, ':x' => $payload['spawn']['x'], ':y' => $payload['spawn']['y'], ':z' => $payload['spawn']['z'], ':blocks' => json_encode($compact)]);
$directory = dirname(__DIR__) . '/data';
if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) worldJson(500, ['success' => false, 'message' => 'Não foi possível criar o diretório do mapa.']);
if (file_put_contents($directory . '/world_main.json', json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX) === false) worldJson(500, ['success' => false, 'message' => 'Mapa salvo no banco, mas falhou ao exportar JSON.']);
worldJson(200, $payload + ['message' => 'Mapa oficial salvo com sucesso.']);
