<?php
declare(strict_types=1);
namespace LordDungeon\Core;
final class JsonRepository {
 public function __construct(private string $file,private array $default=[]){$dir=dirname($file);if(!is_dir($dir))mkdir($dir,0755,true);if(!is_file($file))$this->write($default);}
 public function read():array{$raw=@file_get_contents($this->file);$data=is_string($raw)?json_decode($raw,true):null;return is_array($data)?$data:$this->default;}
 public function write(array $data):void{$json=json_encode($data,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE);if($json===false||file_put_contents($this->file,$json,LOCK_EX)===false)throw new \RuntimeException('Falha ao gravar JSON.');}
}
