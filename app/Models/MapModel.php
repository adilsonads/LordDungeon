<?php
declare(strict_types=1);
namespace LordDungeon\Models;
use LordDungeon\Core\JsonRepository;
final class MapModel { public function __construct(private JsonRepository $repo){} public function get():array{return $this->repo->read();} public function save(array $map):array{$map['slug']='main';$this->repo->write($map);return$map;} }
