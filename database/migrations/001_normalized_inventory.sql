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
