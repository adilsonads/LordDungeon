<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';

const RESOURCES = [
    'races' => 'rpg_races',
    'classes' => 'rpg_classes',
    'items' => 'rpg_items',
    'monsters' => 'rpg_monsters',
    'characters' => 'rpg_characters',
];

const ATTRIBUTE_KEYS = ['forca', 'inteligencia', 'destreza', 'sorte', 'armadura'];
const BASE_ATTRIBUTE_KEYS = ['forca', 'inteligencia', 'destreza', 'sorte'];
const EQUIPMENT_SLOTS = ['head', 'ring', 'weapon', 'chest', 'shield', 'gloves', 'legs', 'boots'];

try {
    $resource = (string) ($_GET['resource'] ?? '');
    if (!isset(RESOURCES[$resource])) {
        jsonResponse(['error' => 'Recurso inválido.'], 404);
    }

    match ($_SERVER['REQUEST_METHOD'] ?? 'GET') {
        'GET' => listRecords($resource),
        'POST' => saveRecord($resource, requestBody()),
        'DELETE' => deleteRecord($resource, (string) ($_GET['id'] ?? '')),
        default => jsonResponse(['error' => 'Método não permitido.'], 405),
    };
} catch (PDOException $exception) {
    error_log($exception->getMessage());
    $status = $exception->getCode() === '23000' ? 409 : 500;
    $message = $status === 409
        ? 'A operação não é permitida porque este registro ainda é usado por outro dado.'
        : 'Não foi possível acessar o banco de dados. Verifique o WAMP e api/config.php.';
    jsonResponse(['error' => $message], $status);
} catch (Throwable $exception) {
    error_log($exception->getMessage());
    jsonResponse(['error' => 'Ocorreu um erro inesperado ao processar a operação.'], 500);
}

function listRecords(string $resource): never
{
    $sql = 'SELECT * FROM ' . RESOURCES[$resource];
    if ($resource === 'characters' && ($_GET['active'] ?? '') === '1') {
        $sql .= ' WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1';
    } else {
        $sql .= ' ORDER BY created_at ASC';
    }

    $statement = database()->query($sql);
    $records = array_map(
        fn (array $record): array => hydrateRecord($resource, $record),
        $statement->fetchAll()
    );

    jsonResponse($records);
}

function saveRecord(string $resource, array $data): never
{
    match ($resource) {
        'races' => saveRace($data),
        'classes' => saveClass($data),
        'items' => saveItem($data),
        'monsters' => saveMonster($data),
        'characters' => saveCharacter($data),
    };
}

function saveRace(array $data): never
{
    assertOnlyKeys($data, ['id', 'nome', 'tipoUso', 'bonus']);
    $record = [
        'id' => requiredIdentifier($data, 'id'),
        'name' => requiredText($data, 'nome', 100),
        'usage_type' => usageType($data['tipoUso'] ?? null),
        'bonus' => jsonColumn(normalizeBonus(requiredArray($data, 'bonus'))),
    ];

    upsert('rpg_races', $record, ['name', 'usage_type', 'bonus']);
    returnSaved('races', $record['id']);
}

function saveClass(array $data): never
{
    assertOnlyKeys($data, ['id', 'nome', 'tipoUso', 'descricao', 'bonus', 'hpMod', 'mpMod']);
    $record = [
        'id' => requiredIdentifier($data, 'id'),
        'name' => requiredText($data, 'nome', 100),
        'usage_type' => usageType($data['tipoUso'] ?? null),
        'description' => optionalText($data, 'descricao', 500),
        'bonus' => jsonColumn(normalizeBonus(requiredArray($data, 'bonus'))),
        'hp_mod' => decimalInRange($data, 'hpMod', 0.1, 100),
        'mp_mod' => decimalInRange($data, 'mpMod', 0.1, 100),
    ];

    upsert('rpg_classes', $record, ['name', 'usage_type', 'description', 'bonus', 'hp_mod', 'mp_mod']);
    returnSaved('classes', $record['id']);
}

function saveItem(array $data): never
{
    assertOnlyKeys($data, ['id', 'nome', 'imagem', 'tipo', 'raridade', 'valorOuro', 'bonus', 'efeito']);
    $type = itemType($data['tipo'] ?? null);
    $record = [
        'id' => requiredIdentifier($data, 'id'),
        'name' => requiredText($data, 'nome', 120),
        'image_url' => requiredText($data, 'imagem', 2048),
        'item_type' => $type,
        'rarity' => rarity($data['raridade'] ?? null),
        'gold_value' => integerInRange($data, 'valorOuro', 0, 2_000_000_000),
        'bonus' => jsonColumn(normalizeBonus(requiredArray($data, 'bonus'))),
        'effect' => jsonNullableColumn(normalizeItemEffect($data['efeito'] ?? null, $type)),
    ];

    upsert('rpg_items', $record, ['name', 'image_url', 'item_type', 'rarity', 'gold_value', 'bonus', 'effect']);
    returnSaved('items', $record['id']);
}

function saveMonster(array $data): never
{
    assertOnlyKeys($data, [
        'id', 'nome', 'racaId', 'classeId', 'nivel', 'idade', 'vidaMax',
        'manaMax', 'forca', 'inteligencia', 'destreza', 'sorte', 'armadura',
    ]);
    $raceId = requiredIdentifier($data, 'racaId');
    $classId = requiredIdentifier($data, 'classeId');
    assertReferenceUsage('rpg_races', $raceId, 'monstro', 'raça');
    assertReferenceUsage('rpg_classes', $classId, 'monstro', 'classe');

    $record = [
        'id' => requiredIdentifier($data, 'id'),
        'name' => requiredText($data, 'nome', 120),
        'race_id' => $raceId,
        'class_id' => $classId,
        'level' => integerInRange($data, 'nivel', 1, 999),
        'age' => integerInRange($data, 'idade', 0, 10_000),
        'max_health' => integerInRange($data, 'vidaMax', 1, 9_999_999),
        'max_mana' => integerInRange($data, 'manaMax', 0, 9_999_999),
        'strength' => integerInRange($data, 'forca', 0, 9_999),
        'intelligence' => integerInRange($data, 'inteligencia', 0, 9_999),
        'dexterity' => integerInRange($data, 'destreza', 0, 9_999),
        'luck' => integerInRange($data, 'sorte', 0, 9_999),
        'armor' => integerInRange($data, 'armadura', 0, 9_999),
    ];

    upsert('rpg_monsters', $record, array_keys(array_diff_key($record, ['id' => true])));
    returnSaved('monsters', $record['id']);
}

function saveCharacter(array $data): never
{
    assertOnlyKeys($data, [
        'id', 'nome', 'racaId', 'classeId', 'idade', 'nivel', 'gold',
        'experiencia', 'atributosBase', 'atributosFicha', 'equipamentos', 'bolsa',
    ]);
    $raceId = requiredIdentifier($data, 'racaId');
    $classId = requiredIdentifier($data, 'classeId');
    assertReferenceUsage('rpg_races', $raceId, 'player', 'raça');
    assertReferenceUsage('rpg_classes', $classId, 'player', 'classe');

    $record = [
        'id' => requiredIdentifier($data, 'id'),
        'name' => requiredText($data, 'nome', 100),
        'race_id' => $raceId,
        'class_id' => $classId,
        'age' => integerInRange($data, 'idade', 15, 500),
        'level' => integerInRange($data, 'nivel', 1, 999),
        'gold' => integerInRange($data, 'gold', 0, 2_000_000_000),
        'experience' => integerInRange($data, 'experiencia', 0, 2_000_000_000),
        'base_attributes' => jsonColumn(normalizeAttributes(requiredArray($data, 'atributosBase'), BASE_ATTRIBUTE_KEYS, 'atributosBase')),
        'attributes' => jsonColumn(normalizeAttributes(requiredArray($data, 'atributosFicha'), ATTRIBUTE_KEYS, 'atributosFicha')),
        'equipment' => jsonColumn(normalizeEquipment(requiredArray($data, 'equipamentos'))),
        'bag' => jsonColumn(normalizeBag(requiredArray($data, 'bolsa'))),
        'is_active' => 1,
    ];

    $pdo = database();
    $pdo->beginTransaction();
    try {
        $disableOtherCharacters = $pdo->prepare(
            'UPDATE rpg_characters SET is_active = 0 WHERE id <> :id'
        );
        $disableOtherCharacters->execute(['id' => $record['id']]);
        upsert('rpg_characters', $record, array_keys(array_diff_key($record, ['id' => true])));
        ensureEquipmentSlots($pdo, $record['id']);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    }

    returnSaved('characters', $record['id']);
}

function deleteRecord(string $resource, string $id): never
{
    $safeId = validateIdentifier($id, 'id');
    $statement = database()->prepare('DELETE FROM ' . RESOURCES[$resource] . ' WHERE id = :id');
    $statement->execute(['id' => $safeId]);
    jsonResponse(['deleted' => $statement->rowCount() > 0]);
}

function ensureEquipmentSlots(PDO $pdo, string $characterId): void
{
    $statement = $pdo->prepare(
        'INSERT IGNORE INTO rpg_character_equipment (character_id, slot, character_item_id)
         VALUES (:character_id, :slot, NULL)'
    );
    foreach (EQUIPMENT_SLOTS as $slot) {
        $statement->execute(['character_id' => $characterId, 'slot' => $slot]);
    }
}

function upsert(string $table, array $record, array $updateFields): void
{
    $columns = array_keys($record);
    $updates = implode(', ', array_map(
        fn (string $field): string => "{$field} = VALUES({$field})",
        $updateFields
    ));
    $sql = sprintf(
        'INSERT INTO %s (%s) VALUES (%s) ON DUPLICATE KEY UPDATE %s, updated_at = CURRENT_TIMESTAMP',
        $table,
        implode(', ', $columns),
        implode(', ', array_map(fn (string $field): string => ':' . $field, $columns)),
        $updates
    );
    database()->prepare($sql)->execute($record);
}

function returnSaved(string $resource, string $id): never
{
    $statement = database()->prepare('SELECT * FROM ' . RESOURCES[$resource] . ' WHERE id = :id');
    $statement->execute(['id' => $id]);
    jsonResponse(hydrateRecord($resource, $statement->fetch()));
}

function hydrateRecord(string $resource, array $record): array
{
    $record['id'] = (string) $record['id'];
    return match ($resource) {
        'races' => [
            'id' => $record['id'], 'nome' => $record['name'],
            'tipoUso' => $record['usage_type'], 'bonus' => decodeJsonColumn($record['bonus']),
        ],
        'classes' => [
            'id' => $record['id'], 'nome' => $record['name'],
            'tipoUso' => $record['usage_type'], 'descricao' => $record['description'],
            'bonus' => decodeJsonColumn($record['bonus']),
            'hpMod' => (float) $record['hp_mod'], 'mpMod' => (float) $record['mp_mod'],
        ],
        'items' => [
            'id' => $record['id'], 'nome' => $record['name'],
            'imagem' => $record['image_url'], 'tipo' => $record['item_type'],
            'raridade' => $record['rarity'], 'valorOuro' => (int) $record['gold_value'],
            'bonus' => decodeJsonColumn($record['bonus']),
            'efeito' => $record['effect'] === null ? null : decodeJsonColumn($record['effect']),
        ],
        'monsters' => [
            'id' => $record['id'], 'nome' => $record['name'], 'racaId' => $record['race_id'],
            'classeId' => $record['class_id'], 'nivel' => (int) $record['level'],
            'idade' => (int) $record['age'], 'vidaMax' => (int) $record['max_health'],
            'manaMax' => (int) $record['max_mana'], 'forca' => (int) $record['strength'],
            'inteligencia' => (int) $record['intelligence'],
            'destreza' => (int) $record['dexterity'], 'sorte' => (int) $record['luck'],
            'armadura' => (int) $record['armor'],
        ],
        'characters' => [
            'id' => $record['id'], 'nome' => $record['name'], 'racaId' => $record['race_id'],
            'classeId' => $record['class_id'], 'idade' => (int) $record['age'],
            'nivel' => (int) $record['level'], 'gold' => (int) $record['gold'],
            'experiencia' => (int) $record['experience'],
            'atributosBase' => decodeJsonColumn($record['base_attributes']),
            'atributosFicha' => decodeJsonColumn($record['attributes']),
            'equipamentos' => decodeJsonColumn($record['equipment']),
            'bolsa' => decodeJsonColumn($record['bag']),
            'ativo' => (bool) $record['is_active'],
        ],
    };
}

function assertOnlyKeys(array $data, array $allowed): void
{
    $unknown = array_diff(array_keys($data), $allowed);
    if ($unknown !== []) {
        jsonResponse(['error' => 'Campos não permitidos: ' . implode(', ', $unknown) . '.'], 422);
    }
}

function requiredIdentifier(array $data, string $field): string
{
    return validateIdentifier(requiredText($data, $field, 64), $field);
}

function validateIdentifier(string $value, string $field): string
{
    if (!preg_match('/^[a-z][a-z0-9_]{2,63}$/', $value)) {
        jsonResponse(['error' => "O campo {$field} possui um identificador inválido."], 422);
    }
    return $value;
}

function requiredText(array $data, string $field, int $maxLength): string
{
    if (!array_key_exists($field, $data) || !is_string($data[$field])) {
        jsonResponse(['error' => "O campo {$field} é obrigatório."], 422);
    }
    $value = trim($data[$field]);
    if ($value === '' || textLength($value) > $maxLength) {
        jsonResponse(['error' => "O campo {$field} deve ter entre 1 e {$maxLength} caracteres."], 422);
    }
    return $value;
}

function optionalText(array $data, string $field, int $maxLength): string
{
    if (!array_key_exists($field, $data) || $data[$field] === null) {
        return '';
    }
    if (!is_string($data[$field])) {
        jsonResponse(['error' => "O campo {$field} deve ser um texto."], 422);
    }
    $value = trim($data[$field]);
    if (textLength($value) > $maxLength) {
        jsonResponse(['error' => "O campo {$field} pode ter no máximo {$maxLength} caracteres."], 422);
    }
    return $value;
}

function textLength(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value) : strlen($value);
}

function requiredArray(array $data, string $field): array
{
    if (!array_key_exists($field, $data) || !is_array($data[$field])) {
        jsonResponse(['error' => "O campo {$field} deve ser um objeto ou lista JSON."], 422);
    }
    return $data[$field];
}

function integerInRange(array $data, string $field, int $minimum, int $maximum): int
{
    $value = $data[$field] ?? null;
    if (filter_var($value, FILTER_VALIDATE_INT) === false || $value < $minimum || $value > $maximum) {
        jsonResponse(['error' => "O campo {$field} deve ser um inteiro entre {$minimum} e {$maximum}."], 422);
    }
    return (int) $value;
}

function decimalInRange(array $data, string $field, float $minimum, float $maximum): float
{
    $value = $data[$field] ?? null;
    if (!is_numeric($value) || (float) $value < $minimum || (float) $value > $maximum) {
        jsonResponse(['error' => "O campo {$field} deve ser um número entre {$minimum} e {$maximum}."], 422);
    }
    return (float) $value;
}

function normalizeBonus(array $bonus): array
{
    assertOnlyKeys($bonus, ATTRIBUTE_KEYS);
    $normalized = [];
    foreach (ATTRIBUTE_KEYS as $attribute) {
        $normalized[$attribute] = integerFromValue($bonus[$attribute] ?? 0, "bonus.{$attribute}", -999, 999);
    }
    return $normalized;
}

function normalizeItemEffect(mixed $effect, string $itemType): ?array
{
    if ($effect === null) {
        if ($itemType === 'consumable') {
            jsonResponse(['error' => 'Todo consumível deve informar um efeito de uso.'], 422);
        }
        return null;
    }

    if ($itemType !== 'consumable') {
        jsonResponse(['error' => 'Apenas itens consumíveis podem possuir efeito de uso.'], 422);
    }
    if (!is_array($effect) || array_is_list($effect)) {
        jsonResponse(['error' => 'O efeito do item deve ser um objeto JSON.'], 422);
    }
    assertOnlyKeys($effect, ['tipo', 'valor']);
    if (!in_array($effect['tipo'] ?? null, ['cura_hp', 'cura_mp'], true)) {
        jsonResponse(['error' => 'Tipo de efeito de item inválido.'], 422);
    }

    return [
        'tipo' => $effect['tipo'],
        'valor' => integerFromValue($effect['valor'] ?? null, 'efeito.valor', 1, 9_999),
    ];
}

function normalizeAttributes(array $attributes, array $keys, string $field): array
{
    assertOnlyKeys($attributes, $keys);
    $normalized = [];
    foreach ($keys as $attribute) {
        if (!array_key_exists($attribute, $attributes)) {
            jsonResponse(['error' => "O campo {$field}.{$attribute} é obrigatório."], 422);
        }
        $normalized[$attribute] = integerFromValue($attributes[$attribute], "{$field}.{$attribute}", 0, 9_999);
    }
    return $normalized;
}

function integerFromValue(mixed $value, string $field, int $minimum, int $maximum): int
{
    if (filter_var($value, FILTER_VALIDATE_INT) === false || $value < $minimum || $value > $maximum) {
        jsonResponse(['error' => "O campo {$field} deve ser um inteiro entre {$minimum} e {$maximum}."], 422);
    }
    return (int) $value;
}

function normalizeEquipment(array $equipment): array
{
    if (array_is_list($equipment)) {
        jsonResponse(['error' => 'O campo equipamentos deve ser um objeto por slot.'], 422);
    }
    assertOnlyKeys($equipment, EQUIPMENT_SLOTS);
    $normalized = [];
    foreach (EQUIPMENT_SLOTS as $slot) {
        if (!array_key_exists($slot, $equipment)) {
            jsonResponse(['error' => "O slot de equipamento {$slot} é obrigatório."], 422);
        }
        $itemId = $equipment[$slot];
        if ($itemId !== null && !is_string($itemId)) {
            jsonResponse(['error' => "O slot {$slot} deve conter um ID de item ou null."], 422);
        }
        $normalized[$slot] = $itemId === null ? null : validateIdentifier($itemId, "equipamentos.{$slot}");
    }
    return $normalized;
}

function normalizeBag(array $bag): array
{
    if (!array_is_list($bag) || count($bag) > 30) {
        jsonResponse(['error' => 'A bolsa deve ser uma lista com no máximo 30 espaços.'], 422);
    }
    return array_map(function (mixed $itemId, int $index): ?string {
        if ($itemId === null) {
            return null;
        }
        if (!is_string($itemId)) {
            jsonResponse(['error' => "O espaço bolsa.{$index} deve conter um ID de item ou null."], 422);
        }
        return validateIdentifier($itemId, "bolsa.{$index}");
    }, $bag, array_keys($bag));
}

function assertReferenceUsage(string $table, string $id, string $usage, string $label): void
{
    $statement = database()->prepare("SELECT usage_type FROM {$table} WHERE id = :id");
    $statement->execute(['id' => $id]);
    $actualUsage = $statement->fetchColumn();
    if ($actualUsage === false) {
        jsonResponse(['error' => "A {$label} selecionada não existe."], 422);
    }
    if ($actualUsage !== $usage) {
        jsonResponse(['error' => "A {$label} selecionada não pode ser usada neste cadastro."], 422);
    }
}

function usageType(mixed $value): string
{
    if (!in_array($value, ['player', 'monstro'], true)) {
        jsonResponse(['error' => 'Tipo de uso inválido.'], 422);
    }
    return $value;
}

function itemType(mixed $value): string
{
    $allowed = ['weapon', 'shield', 'head', 'chest', 'legs', 'boots', 'ring', 'consumable'];
    if (!in_array($value, $allowed, true)) {
        jsonResponse(['error' => 'Tipo de item inválido.'], 422);
    }
    return $value;
}

function rarity(mixed $value): string
{
    if (!in_array($value, ['comum', 'raro', 'epico', 'lendario'], true)) {
        jsonResponse(['error' => 'Raridade inválida.'], 422);
    }
    return $value;
}

function decodeJsonColumn(string $value): array
{
    return json_decode($value, true, 512, JSON_THROW_ON_ERROR);
}
