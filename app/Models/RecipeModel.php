<?php namespace LordDungeon\Models; final class RecipeModel extends JsonCollectionModel { public function __construct(\LordDungeon\Core\JsonRepository $r){parent::__construct($r,'recipes');} }
