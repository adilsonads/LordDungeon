<?php
declare(strict_types=1);
namespace LordDungeon\Core;
use PDO;
require_once __DIR__ . '/../../api/config/db.php';
final class Database { public static function connection(): PDO { return getDbConnection(); } }
