<?php
// /api/config/db.php
// Conexão PDO centralizada e preparada para alternar facilmente entre WampServer local e InfinityFree

declare(strict_types=1);

function getDbConnection(): PDO
{
    static $pdo = null;

    if ($pdo !== null) {
        return $pdo;
    }

    // Detecta se está rodando localmente no WAMP ou em produção (InfinityFree)
    $isLocal = in_array($_SERVER['HTTP_HOST'] ?? 'localhost', ['localhost', '127.0.0.1'], true);

    if ($isLocal) {
        $host = '127.0.0.1';
        $db   = 'lord_dungeon';
        $user = 'root';
        $pass = ''; // Padrão WampServer
    } else {
        // Preencher com as credenciais do painel InfinityFree no deploy
        $host = 'sqlXXX.infinityfree.com';
        $db   = 'if0_XXXXXXX_lord_dungeon';
        $user = 'if0_XXXXXXX';
        $pass = 'SUA_SENHA_INFINITYFREE';
    }

    $dsn = "mysql:host={$host};dbname={$db};charset=utf8mb4";

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];

    try {
        $pdo = new PDO($dsn, $user, $pass, $options);
        return $pdo;
    } catch (PDOException $e) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'message' => 'Erro ao conectar ao banco de dados.'
        ]);
        exit;
    }
}