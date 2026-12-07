<?php
declare(strict_types=1);
namespace LordDungeon\Controllers;
use LordDungeon\Core\AuthGuard;use LordDungeon\Models\ZoneModel;use PDO;
final class ZoneController { public function __construct(private PDO $pdo,private ZoneModel $model){} public function handle():never{$m=$_SERVER['REQUEST_METHOD']??'GET';try{if($m==='GET')$this->out(200,['success'=>true,'zones'=>$this->model->all()]);AuthGuard::requireAdmin($this->pdo);$d=json_decode(file_get_contents('php://input'),true)?:[];if($m==='POST')$this->out(201,['success'=>true,'zone'=>$this->model->save($d)]);if($m==='PUT')$this->out(200,['success'=>true,'zone'=>$this->model->save($d,(int)($d['id']??0))]);if($m==='DELETE')$this->out(200,['success'=>$this->model->delete((int)($d['id']??0))]);$this->out(405,['success'=>false]);}catch(\Throwable$e){$this->out(422,['success'=>false,'message'=>$e->getMessage()]);}}private function out(int$s,array$p):never{http_response_code($s);echo json_encode($p,JSON_UNESCAPED_UNICODE);exit;}}
