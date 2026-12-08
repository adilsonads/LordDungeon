<?php
declare(strict_types=1);
namespace LordDungeon\Controllers;
use LordDungeon\Core\JsonRepository;
final class BootstrapController { public function __construct(private string $dataDir){} public function handle():never{$read=fn($f,$d)=>(new JsonRepository($this->dataDir.'/'.$f,$d))->read();$rules=$read('rules.json',['drops'=>[],'recipes'=>[],'monsters'=>[],'configs'=>[]]);$world=$read('world_main.json',['exists'=>false,'slug'=>'main','spawn'=>['x'=>.5,'y'=>3,'z'=>.5],'blocks'=>[]]);$assetDoc=$read('assets.json',['assets'=>[]]);$assets=array_is_list($assetDoc)?$assetDoc:($assetDoc['assets']??[]);echo json_encode(['success'=>true,'assets'=>$assets,'world'=>$world,'zones'=>$read('zones.json',['zones'=>[]])['zones']??[],'drops'=>$rules['drops']??[],'recipes'=>$rules['recipes']??[],'monsters'=>$rules['monsters']??[],'configs'=>$rules['configs']??[]],JSON_UNESCAPED_UNICODE);exit;} }
