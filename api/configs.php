<?php
declare(strict_types=1);session_start();header('Content-Type: application/json; charset=utf-8');
require_once __DIR__.'/../app/Core/Database.php';require_once __DIR__.'/../app/Core/AuthGuard.php';require_once __DIR__.'/../app/Models/GameConfigModel.php';require_once __DIR__.'/../app/Controllers/ConfigController.php';
(new LordDungeon\Controllers\ConfigController(LordDungeon\Core\Database::connection(),new LordDungeon\Models\GameConfigModel(LordDungeon\Core\Database::connection())))->handle();
