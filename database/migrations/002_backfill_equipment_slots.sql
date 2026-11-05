-- Preserva personagens criados antes do inventário relacional. Cada herói
-- recebe os oito slots vazios; INSERT IGNORE não altera slots já existentes.
INSERT IGNORE INTO rpg_character_equipment (character_id, slot, character_item_id)
SELECT characters.id, slots.slot, NULL
FROM rpg_characters AS characters
CROSS JOIN (
    SELECT 'head' AS slot
    UNION ALL SELECT 'ring'
    UNION ALL SELECT 'weapon'
    UNION ALL SELECT 'chest'
    UNION ALL SELECT 'shield'
    UNION ALL SELECT 'gloves'
    UNION ALL SELECT 'legs'
    UNION ALL SELECT 'boots'
) AS slots;
