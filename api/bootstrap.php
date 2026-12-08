<?php
declare(strict_types=1);session_start();header('Content-Type: application/json; charset=utf-8');
require_once __DIR__.'/../app/Core/JsonRepository.php';require_once __DIR__.'/../app/Controllers/BootstrapController.php';
(new LordDungeon\Controllers\BootstrapController(dirname(__DIR__).'/data'))->handle();
