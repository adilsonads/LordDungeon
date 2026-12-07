<?php
declare(strict_types=1);
namespace LordDungeon\Controllers;
use LordDungeon\Core\AuthGuard;use LordDungeon\Models\GameConfigModel;use PDO;
final class ConfigController { public function __construct(private PDO $pdo,private GameConfigModel $model){} public function handle():never{$m=$_SERVER['REQUEST_METHOD']??'GET';if($m==='GET')$this->out(200,['success'=>true,'configs'=>$this->model->all()]);try{AuthGuard::requireAdmin($this->pdo);$d=json_decode(file_get_contents('php://input'),true)?:[];$this->out(200,['success'=>true,'config'=>$this->model->save((string)($d['key']??''),$d['value']??null)]);}catch(\Throwable$e){$this->out(422,['success'=>false,'message'=>$e->getMessage()]);}}private function out(int$s,array$p):never{http_response_code($s);echo json_encode($p,JSON_UNESCAPED_UNICODE);exit;}}
