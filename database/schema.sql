CREATE DATABASE IF NOT EXISTS `LordDungeon`
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE `LordDungeon`;

CREATE TABLE IF NOT EXISTS rpg_races (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    usage_type ENUM('player', 'monstro') NOT NULL,
    bonus JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_races_name_usage (name, usage_type)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rpg_classes (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    usage_type ENUM('player', 'monstro') NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    bonus JSON NOT NULL,
    hp_mod DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    mp_mod DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_classes_name_usage (name, usage_type)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rpg_items (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    image_url VARCHAR(2048) NOT NULL DEFAULT '',
    item_type ENUM('weapon', 'shield', 'head', 'chest', 'legs', 'boots', 'ring', 'consumable') NOT NULL,
    rarity ENUM('comum', 'raro', 'epico', 'lendario') NOT NULL DEFAULT 'comum',
    gold_value INT UNSIGNED NOT NULL DEFAULT 0,
    bonus JSON NOT NULL,
    effect JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rpg_monsters (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    race_id VARCHAR(64) NOT NULL,
    class_id VARCHAR(64) NOT NULL,
    level INT UNSIGNED NOT NULL DEFAULT 1,
    age INT UNSIGNED NOT NULL DEFAULT 0,
    max_health INT UNSIGNED NOT NULL,
    max_mana INT UNSIGNED NOT NULL DEFAULT 0,
    strength INT UNSIGNED NOT NULL DEFAULT 0,
    intelligence INT UNSIGNED NOT NULL DEFAULT 0,
    dexterity INT UNSIGNED NOT NULL DEFAULT 0,
    luck INT UNSIGNED NOT NULL DEFAULT 0,
    armor INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_monsters_race FOREIGN KEY (race_id) REFERENCES rpg_races(id),
    CONSTRAINT fk_monsters_class FOREIGN KEY (class_id) REFERENCES rpg_classes(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rpg_characters (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    race_id VARCHAR(64) NOT NULL,
    class_id VARCHAR(64) NOT NULL,
    age INT UNSIGNED NOT NULL,
    level INT UNSIGNED NOT NULL DEFAULT 1,
    gold INT UNSIGNED NOT NULL DEFAULT 0,
    experience INT UNSIGNED NOT NULL DEFAULT 0,
    base_attributes JSON NOT NULL,
    attributes JSON NOT NULL,
    equipment JSON NOT NULL,
    bag JSON NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_characters_race FOREIGN KEY (race_id) REFERENCES rpg_races(id),
    CONSTRAINT fk_characters_class FOREIGN KEY (class_id) REFERENCES rpg_classes(id),
    INDEX idx_characters_active (is_active)
) ENGINE=InnoDB;

-- Estrutura normalizada para o inventário. Os campos JSON bag/equipment de
-- rpg_characters permanecem temporariamente para compatibilidade com as telas
-- atuais e serão migrados gradualmente nas próximas etapas.
CREATE TABLE IF NOT EXISTS rpg_character_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    character_id VARCHAR(64) NOT NULL,
    item_id VARCHAR(64) NOT NULL,
    quantity INT UNSIGNED NOT NULL DEFAULT 1,
    acquired_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_character_item (character_id, item_id),
    CONSTRAINT fk_character_items_character FOREIGN KEY (character_id) REFERENCES rpg_characters(id) ON DELETE CASCADE,
    CONSTRAINT fk_character_items_item FOREIGN KEY (item_id) REFERENCES rpg_items(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rpg_character_equipment (
    character_id VARCHAR(64) NOT NULL,
    slot ENUM('head', 'ring', 'weapon', 'chest', 'shield', 'gloves', 'legs', 'boots') NOT NULL,
    character_item_id BIGINT UNSIGNED NULL,
    equipped_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (character_id, slot),
    CONSTRAINT fk_character_equipment_character FOREIGN KEY (character_id) REFERENCES rpg_characters(id) ON DELETE CASCADE,
    CONSTRAINT fk_character_equipment_item FOREIGN KEY (character_item_id) REFERENCES rpg_character_items(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO rpg_races (id, name, usage_type, bonus) VALUES
    ('rc_humano_01', 'Humano', 'player', JSON_OBJECT('forca', 3, 'inteligencia', 3, 'destreza', 3, 'sorte', 3, 'armadura', 0)),
    ('rc_elfo_01', 'Elfo', 'player', JSON_OBJECT('forca', 2, 'inteligencia', 3, 'destreza', 3, 'sorte', 2, 'armadura', 0)),
    ('rc_orc_01', 'Orc', 'monstro', JSON_OBJECT('forca', 5, 'inteligencia', 0, 'destreza', 2, 'sorte', 1, 'armadura', 0)),
    ('rc_goblin_01', 'Goblin', 'monstro', JSON_OBJECT('forca', 2, 'inteligencia', 2, 'destreza', 4, 'sorte', 4, 'armadura', 0))
ON DUPLICATE KEY UPDATE name = VALUES(name), usage_type = VALUES(usage_type), bonus = VALUES(bonus);

INSERT INTO rpg_classes (id, name, usage_type, description, bonus, hp_mod, mp_mod) VALUES
    ('cls_guerreiro_01', 'Guerreiro', 'player', 'Especialista em combate corpo a corpo.', JSON_OBJECT('forca', 5, 'inteligencia', 0, 'destreza', 2, 'sorte', 1, 'armadura', 2), 1.50, 1.00),
    ('cls_mago_01', 'Mago', 'player', 'Canaliza energia espiritual em magias.', JSON_OBJECT('forca', 0, 'inteligencia', 5, 'destreza', 1, 'sorte', 2, 'armadura', 0), 0.90, 1.70),
    ('cls_barbaro_01', 'Bárbaro', 'monstro', 'Combatente feroz de alta resistência.', JSON_OBJECT('forca', 4, 'inteligencia', 0, 'destreza', 1, 'sorte', 0, 'armadura', 1), 1.40, 0.80),
    ('cls_saqueador_01', 'Saqueador', 'monstro', 'Criatura ágil que busca ouro e itens.', JSON_OBJECT('forca', 1, 'inteligencia', 1, 'destreza', 3, 'sorte', 2, 'armadura', 0), 1.00, 1.00)
ON DUPLICATE KEY UPDATE name = VALUES(name), usage_type = VALUES(usage_type), description = VALUES(description), bonus = VALUES(bonus), hp_mod = VALUES(hp_mod), mp_mod = VALUES(mp_mod);
