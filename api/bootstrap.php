<?php
declare(strict_types=1);session_start();header('Content-Type: application/json; charset=utf-8');
require_once __DIR__.'/../app/Core/Database.php';require_once __DIR__.'/../app/Models/ZoneModel.php';require_once __DIR__.'/../app/Models/GameConfigModel.php';require_once __DIR__.'/../app/Controllers/BootstrapController.php';
$pdo=LordDungeon\Core\Database::connection();(new LordDungeon\Controllers\BootstrapController($pdo,new LordDungeon\Models\ZoneModel($pdo),new LordDungeon\Models\GameConfigModel($pdo)))->handle();
