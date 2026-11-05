<?php
declare(strict_types=1);

/**
 * Executa migrations SQL pendentes em ordem de nome de arquivo.
 * Uso: php database/migrate.php
 */

require_once __DIR__ . '/../api/database.php';

$pdo = database();
$pdo->exec(
    'CREATE TABLE IF NOT EXISTS rpg_schema_migrations (
        version VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB'
);

$files = glob(__DIR__ . '/migrations/*.sql') ?: [];
sort($files, SORT_NATURAL);

foreach ($files as $file) {
    $version = basename($file);
    $alreadyApplied = $pdo->prepare('SELECT 1 FROM rpg_schema_migrations WHERE version = :version');
    $alreadyApplied->execute(['version' => $version]);

    if ($alreadyApplied->fetchColumn()) {
        echo "[ignorada] {$version}\n";
        continue;
    }

    $sql = trim((string) file_get_contents($file));
    if ($sql === '') {
        throw new RuntimeException("A migration {$version} está vazia.");
    }

    // DDL no MySQL realiza commit implícito. Por isso cada migration deve ser
    // idempotente (CREATE/ALTER seguro) e é registrada somente após terminar.
    $pdo->exec($sql);
    $saveVersion = $pdo->prepare('INSERT INTO rpg_schema_migrations (version) VALUES (:version)');
    $saveVersion->execute(['version' => $version]);
    echo "[aplicada] {$version}\n";
}
