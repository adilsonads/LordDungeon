<?php
declare(strict_types=1);session_start();header('Content-Type: application/json; charset=utf-8');
require_once __DIR__.'/../app/Core/Database.php';require_once __DIR__.'/../app/Core/AuthGuard.php';require_once __DIR__.'/../app/Models/ZoneModel.php';require_once __DIR__.'/../app/Controllers/ZoneController.php';
(new LordDungeon\Controllers\ZoneController(LordDungeon\Core\Database::connection(),new LordDungeon\Models\ZoneModel(LordDungeon\Core\Database::connection())))->handle();
