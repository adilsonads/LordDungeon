<?php
// Catálogo administrativo de blocos, móveis e armas criados no Voxel Studio.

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

function decodeTextureData(string $dataUrl): string
{
    if (!preg_match('#^data:image/png;base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $match)) {
        sendJson(422, ['success' => false, 'message' => 'Textura PNG inválida.']);
    }
    $binary = base64_decode($match[1], true);
    if ($binary === false || strlen($binary) === 0 || strlen($binary) > 1024 * 1024) {
        sendJson(422, ['success' => false, 'message' => 'Textura PNG inválida ou muito grande.']);
    }
    return $binary;
}

/** Grava as três faces novas sem tocar em arquivos anteriores. */
function saveTextureSet(array $binaries, int $id): array
{
    $directory = dirname(__DIR__) . '/assets/textures/blocos';
    if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
        throw new RuntimeException('Não foi possível criar o diretório de texturas.');
    }
    $revision = (string)round(microtime(true) * 1000) . '_' . bin2hex(random_bytes(3));
    $paths = [];
    foreach (['topo', 'lado', 'base'] as $face) {
        $fileName = "bloco_{$id}_{$face}_{$revision}.png";
        $absolutePath = $directory . '/' . $fileName;
        $written = file_put_contents($absolutePath, $binaries[$face]);
        if ($written === false || $written <= 0) {
            foreach ($paths as $path) deleteTextureFile($path);
            if (is_file($absolutePath)) unlink($absolutePath);
            throw new RuntimeException('Não foi possível salvar as novas texturas.');
        }
        $paths[$face] = 'assets/textures/blocos/' . $fileName;
    }
    return $paths;
}

function deleteTextureFile(?string $path): void
{
    if (!$path || !str_starts_with($path, 'assets/textures/blocos/')) return;
    $file = dirname(__DIR__) . '/' . $path;
    if (is_file($file)) unlink($file);
}

$pdo = getDbConnection();

// Valida se a sessão atual pertence a um administrador diretamente no banco
function requireAdmin(PDO $pdo): int
{
    if (empty($_SESSION['account_id'])) {
        sendJson(401, ['success' => false, 'message' => 'Sessão não autenticada.']);
    }

    $accountId = (int)$_SESSION['account_id'];
    $stmt = $pdo->prepare('SELECT role FROM accounts WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $accountId]);
    $row = $stmt->fetch();

    if (!$row || $row['role'] !== 'admin') {
        sendJson(403, ['success' => false, 'message' => 'Apenas administradores podem acessar o Voxel Studio.']);
    }

    $_SESSION['role'] = 'admin';
    return $accountId;
}

$pdo->exec(
    'CREATE TABLE IF NOT EXISTS game_assets (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        account_id INT UNSIGNED NOT NULL,
        nome VARCHAR(40) NOT NULL,
        categoria VARCHAR(16) NOT NULL,
        dureza DECIMAL(5,1) NOT NULL DEFAULT 1.5,
        tex_topo VARCHAR(255) NULL,
        tex_lado VARCHAR(255) NULL,
        tex_base VARCHAR(255) NULL,
        voxels_json JSON NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
);
$columns = $pdo->query('SHOW COLUMNS FROM game_assets')->fetchAll(PDO::FETCH_COLUMN);
if (!in_array('tex_topo', $columns, true)) {
    $pdo->exec('ALTER TABLE game_assets ADD COLUMN tex_topo VARCHAR(255) NULL, ADD COLUMN tex_lado VARCHAR(255) NULL, ADD COLUMN tex_base VARCHAR(255) NULL');
}
$pdo->exec('ALTER TABLE game_assets MODIFY categoria VARCHAR(16) NOT NULL');
$pdo->exec('ALTER TABLE game_assets MODIFY voxels_json JSON NULL');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && isset($_GET['check_admin'])) {
    requireAdmin($pdo);
    sendJson(200, ['success' => true]);
}

if ($method === 'GET') {
    $rows = $pdo->query('SELECT id, nome, categoria, dureza, tex_topo, tex_lado, tex_base, voxels_json FROM game_assets ORDER BY updated_at DESC, id DESC')->fetchAll();
    $assets = array_map(static function (array $row): array {
        return [
            'id' => (int)$row['id'],
            'nome' => $row['nome'],
            'categoria' => $row['categoria'],
            'dureza' => (float)$row['dureza'],
            'tex_topo' => $row['tex_topo'] ?? '',
            'tex_lado' => $row['tex_lado'] ?? '',
            'tex_base' => $row['tex_base'] ?? '',
            'voxels' => $row['voxels_json'] ? (json_decode($row['voxels_json'], true) ?: []) : [],
        ];
    }, $rows);
    sendJson(200, ['success' => true, 'assets' => $assets]);
}

// A partir daqui (POST e DELETE), exige permissão de administrador
$adminId = requireAdmin($pdo);

$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) {
    sendJson(400, ['success' => false, 'message' => 'Payload JSON inválido.']);
}

if ($method === 'POST') {
    $id = (int)($data['id'] ?? 0);
    $nome = trim((string)($data['nome'] ?? ''));
    $categoria = (string)($data['categoria'] ?? '');
    $dureza = (float)($data['dureza'] ?? 0);
    $voxels = $data['voxels'] ?? null;

    $isTextureAsset = in_array($categoria, ['bloco', 'minerio'], true);
    $texTopoData = (string)($data['tex_topo_data'] ?? '');
    $texLadoData = (string)($data['tex_lado_data'] ?? '');
    $texBaseData = (string)($data['tex_base_data'] ?? '');
    if (mb_strlen($nome) < 2 || mb_strlen($nome) > 40 || !in_array($categoria, ['bloco', 'minerio', 'movel', 'arma', 'monstro'], true) || $dureza < 0.1 || $dureza > 30 || (!$isTextureAsset && (!is_array($voxels) || count($voxels) > 4096)) || ($isTextureAsset && (!$texTopoData || !$texLadoData || !$texBaseData))) {
        sendJson(422, ['success' => false, 'message' => 'Dados do asset inválidos.']);
    }

    // Decodifica tudo antes de criar/substituir qualquer arquivo ou coluna no banco.
    $textureBinaries = null;
    if ($isTextureAsset) {
        $textureBinaries = [
            'topo' => decodeTextureData($texTopoData),
            'lado' => decodeTextureData($texLadoData),
            'base' => decodeTextureData($texBaseData),
        ];
    }
    $voxelsJson = $isTextureAsset ? null : json_encode($voxels, JSON_UNESCAPED_UNICODE);
    $old = null;
    $newPaths = [];
    try {
        $pdo->beginTransaction();
        if ($id > 0) {
            $check = $pdo->prepare('SELECT id, tex_topo, tex_lado, tex_base FROM game_assets WHERE id = :id FOR UPDATE');
            $check->execute([':id' => $id]);
            $old = $check->fetch();
            if (!$old) {
                $pdo->rollBack();
                sendJson(404, ['success' => false, 'message' => 'Asset não encontrado.']);
            }
        } else {
            $stmt = $pdo->prepare('INSERT INTO game_assets (account_id, nome, categoria, dureza, voxels_json) VALUES (:account_id, :nome, :categoria, :dureza, :voxels)');
            $stmt->execute([':account_id' => $adminId, ':nome' => $nome, ':categoria' => $categoria, ':dureza' => $dureza, ':voxels' => $voxelsJson]);
            $id = (int)$pdo->lastInsertId();
        }

        $newPaths = $isTextureAsset ? saveTextureSet($textureBinaries, $id) : [];
        $stmt = $pdo->prepare('UPDATE game_assets SET nome = :nome, categoria = :categoria, dureza = :dureza, tex_topo = :tex_topo, tex_lado = :tex_lado, tex_base = :tex_base, voxels_json = :voxels WHERE id = :id');
        $stmt->execute([
            ':nome' => $nome, ':categoria' => $categoria, ':dureza' => $dureza,
            ':tex_topo' => $isTextureAsset ? $newPaths['topo'] : null,
            ':tex_lado' => $isTextureAsset ? $newPaths['lado'] : null,
            ':tex_base' => $isTextureAsset ? $newPaths['base'] : null,
            ':voxels' => $voxelsJson, ':id' => $id
        ]);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        foreach ($newPaths as $path) deleteTextureFile($path);
        sendJson(500, ['success' => false, 'message' => 'Não foi possível salvar o asset sem risco para as texturas anteriores.']);
    }
    // Somente após banco e os três novos PNGs estarem confirmados os antigos saem.
    if ($old) {
        deleteTextureFile($old['tex_topo']);
        deleteTextureFile($old['tex_lado']);
        deleteTextureFile($old['tex_base']);
    }

    sendJson(200, ['success' => true, 'message' => 'Asset salvo com sucesso.', 'asset' => ['id' => $id]]);
}

if ($method === 'DELETE') {
    $id = (int)($data['id'] ?? 0);
    if ($id <= 0) sendJson(400, ['success' => false, 'message' => 'ID do asset inválido.']);
    $find = $pdo->prepare('SELECT tex_topo, tex_lado, tex_base FROM game_assets WHERE id = :id');
    $find->execute([':id' => $id]);
    $asset = $find->fetch();
    if (!$asset) sendJson(404, ['success' => false, 'message' => 'Asset nao encontrado.']);
    $stmt = $pdo->prepare('DELETE FROM game_assets WHERE id = :id');
    $stmt->execute([':id' => $id]);
    deleteTextureFile($asset['tex_topo']);
    deleteTextureFile($asset['tex_lado']);
    deleteTextureFile($asset['tex_base']);
    if ($stmt->rowCount() === 0) sendJson(404, ['success' => false, 'message' => 'Asset não encontrado.']);
    sendJson(200, ['success' => true, 'message' => 'Asset excluído.']);
}

sendJson(405, ['success' => false, 'message' => 'Método HTTP não suportado.']);
