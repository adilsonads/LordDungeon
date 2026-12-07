<?php
declare(strict_types=1);
namespace LordDungeon\Controllers;
use LordDungeon\Models\ZoneModel;use LordDungeon\Models\GameConfigModel;use PDO;
final class BootstrapController { public function __construct(private PDO $pdo,private ZoneModel $zones,private GameConfigModel $configs){} public function handle():never{$assets=$this->pdo->query('SELECT id,nome,categoria,dureza,tex_topo,tex_lado,tex_base,voxels_json FROM game_assets ORDER BY id')->fetchAll();foreach($assets as&$a){$a['voxels']=$a['voxels_json']?json_decode($a['voxels_json'],true):[];unset($a['voxels_json']);}$map=$this->pdo->query("SELECT slug,nome,spawn_x,spawn_y,spawn_z,blocks_json,updated_at FROM world_maps WHERE slug='main'")->fetch()?:null;echo json_encode(['success'=>true,'assets'=>$assets,'world'=>$map,'zones'=>$this->zones->all(),'configs'=>$this->configs->all()],JSON_UNESCAPED_UNICODE);exit;}}
