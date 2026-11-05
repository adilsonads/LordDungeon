const assert = require('node:assert/strict');
const test = require('node:test');
const GameEngine = require('../src/js/core/game-engine.js');

const baseAttributes = { forca: 6, inteligencia: 4, destreza: 7, sorte: 5 };
const humanBonus = { forca: 3, inteligencia: 3, destreza: 3, sorte: 3, armadura: 0 };
const warriorBonus = { forca: 5, inteligencia: 0, destreza: 2, sorte: 1, armadura: 2 };

test('calcula atributos finais e recursos conforme o GDD', () => {
    const attributes = GameEngine.calculateFinalAttributes({
        base: baseAttributes,
        raceBonus: humanBonus,
        classBonus: warriorBonus,
        equipmentBonuses: [{ forca: 1, armadura: 4 }]
    });

    assert.deepEqual(attributes, {
        forca: 15,
        inteligencia: 7,
        destreza: 12,
        sorte: 9,
        armadura: 6
    });
    assert.deepEqual(GameEngine.calculateResources(attributes), { maxHp: 55, maxMp: 34 });
});

test('resolve ataque crítico com armadura percentual antes do dano final', () => {
    const result = GameEngine.resolveAttack({
        attacker: { attributes: { forca: 15, inteligencia: 7, destreza: 12, sorte: 9, armadura: 2 } },
        defender: { attributes: { forca: 5, inteligencia: 3, destreza: 6, sorte: 4, armadura: 10 } },
        weaponDamage: 5,
        random: (() => {
            const rolls = [0, 0];
            return () => rolls.shift();
        })()
    });

    assert.equal(result.hit, true);
    assert.equal(result.critical, true);
    assert.equal(result.baseDamage, 20);
    assert.equal(result.rawDamage, 30);
    assert.equal(result.finalDamage, 20);
});

test('defender reduz mais dano enquanto está defendendo', () => {
    const result = GameEngine.resolveAttack({
        attacker: { attributes: { forca: 15, inteligencia: 7, destreza: 12, sorte: 9, armadura: 2 } },
        defender: { attributes: { forca: 5, inteligencia: 3, destreza: 6, sorte: 4, armadura: 10 } },
        weaponDamage: 5,
        defenderIsDefending: true,
        random: (() => {
            const rolls = [0, 0.99];
            return () => rolls.shift();
        })()
    });

    assert.equal(result.critical, false);
    assert.equal(result.armor, 20);
    assert.equal(result.finalDamage, 10);
});

test('consumível cura sem ultrapassar HP máximo e usa ação rápida', () => {
    const potion = {
        nome: 'Poção de Vida',
        imagem: 'assets/items/pocao-vida.png',
        tipo: 'consumable',
        efeito: { tipo: 'cura_hp', valor: 30 }
    };
    const result = GameEngine.useConsumable(potion, { hp: 80, maxHp: 100, mp: 5, maxMp: 20 });

    assert.equal(result.resources.hp, 100);
    assert.equal(result.restored.hp, 20);
    assert.deepEqual(
        GameEngine.useQuickAction(GameEngine.createTurnState()),
        { mainActionAvailable: true, quickActionAvailable: false, defending: false }
    );
});

test('prepara dados de tooltip e menu para item com imagem', () => {
    const presentation = GameEngine.getItemPresentation({
        nome: 'Poção de Vida',
        imagem: 'assets/items/pocao-vida.png',
        tipo: 'consumable',
        raridade: 'comum',
        bonus: { forca: 0, inteligencia: 0, destreza: 0, sorte: 0, armadura: 0 },
        efeito: { tipo: 'cura_hp', valor: 30 }
    });

    assert.equal(presentation.actionLabel, 'Beber');
    assert.equal(presentation.imageUrl, 'assets/items/pocao-vida.png');
});
