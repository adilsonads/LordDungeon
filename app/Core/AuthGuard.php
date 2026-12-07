<?php
declare(strict_types=1);
namespace LordDungeon\Core;
use PDO;
final class AuthGuard {
 public static function requireAdmin(PDO $pdo): void { if(session_status()!==PHP_SESSION_ACTIVE)session_start(); $id=(int)($_SESSION['account_id']??0); if(!$id)self::deny(401,'Sessão não autenticada.'); $q=$pdo->prepare('SELECT role FROM accounts WHERE id=?');$q->execute([$id]);if(($q->fetch()['role']??'')!=='admin')self::deny(403,'Apenas administradores podem alterar regras.');$_SESSION['role']='admin'; }
 private static function deny(int $s,string $m): never {http_response_code($s);echo json_encode(['success'=>false,'message'=>$m]);exit;}
}
