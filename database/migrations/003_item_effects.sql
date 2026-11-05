-- Efeitos estruturados permitem consumíveis como poções de cura sem misturar
-- a regra do item com a interface da bolsa.
SET @effect_column_exists = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'rpg_items'
      AND column_name = 'effect'
);

SET @effect_migration_sql = IF(
    @effect_column_exists = 0,
    'ALTER TABLE rpg_items ADD COLUMN effect JSON NULL AFTER bonus',
    'SELECT 1'
);

PREPARE effect_migration_statement FROM @effect_migration_sql;
EXECUTE effect_migration_statement;
DEALLOCATE PREPARE effect_migration_statement;
