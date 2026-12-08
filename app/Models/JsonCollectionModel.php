<?php
declare(strict_types=1);
namespace LordDungeon\Models;
use LordDungeon\Core\JsonRepository;
abstract class JsonCollectionModel { public function __construct(protected JsonRepository $repo,protected string $key){} public function all():array{return $this->repo->read()[$this->key]??[];} public function save(array $item,?int$id=null):array{$doc=$this->repo->read();$items=$doc[$this->key]??[];$id=$id??(int)($item['id']??0);if($id){foreach($items as$i=>$_)if((int)$_['id']===$id){$item['id']=$id;$items[$i]=$item;$doc[$this->key]=$items;$this->repo->write($doc);return$item;}}$item['id']=max(array_column($items,'id')?:[0])+1;$items[]=$item;$doc[$this->key]=$items;$this->repo->write($doc);return$item;} public function delete(int$id):bool{$doc=$this->repo->read();$old=$doc[$this->key]??[];$doc[$this->key]=array_values(array_filter($old,fn($x)=>(int)($x['id']??0)!==$id));$this->repo->write($doc);return count($old)!==count($doc[$this->key]);}}
