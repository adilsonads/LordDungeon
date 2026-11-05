/**
 * LORDDUNGEON - Motor de regras de jogo
 *
 * Este módulo não acessa DOM, banco, fetch ou localStorage. Ele recebe dados
 * simples e retorna novos valores, para que as regras possam ser testadas e
 * usadas tanto pela batalha quanto por futuras rotas do servidor.
 */
(function registerGameEngine(root, factory) {
    const engine = factory();

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = engine;
    }

    if (root) {
        root.GameEngine = engine;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function createGameEngine() {
    const ATTRIBUTE_KEYS = ['forca', 'inteligencia', 'destreza', 'sorte', 'armadura'];
    const BASE_ATTRIBUTE_KEYS = ['forca', 'inteligencia', 'destreza', 'sorte'];

    function calculateFinalAttributes({ base, raceBonus = {}, classBonus = {}, equipmentBonuses = [] }) {
        const equipment = Array.isArray(equipmentBonuses) ? equipmentBonuses : [equipmentBonuses];
        const attributes = {};

        ATTRIBUTE_KEYS.forEach((key) => {
            const baseValue = key === 'armadura' ? 0 : requiredNumber(base?.[key], 'base.' + key);
            const raceValue = optionalNumber(raceBonus[key], 'raceBonus.' + key);
            const classValue = optionalNumber(classBonus[key], 'classBonus.' + key);
            const equipmentValue = equipment.reduce(
                (total, bonus, index) => total + optionalNumber(bonus?.[key], 'equipmentBonuses[' + index + '].' + key),
                0
            );

            attributes[key] = baseValue + raceValue + classValue + equipmentValue;
        });

        return attributes;
    }

    function calculateResources(attributes, resourceBonus = {}) {
        const strength = requiredNumber(attributes?.forca, 'attributes.forca');
        const intelligence = requiredNumber(attributes?.inteligencia, 'attributes.inteligencia');
        const hpBonus = optionalNumber(resourceBonus.hp, 'resourceBonus.hp');
        const mpBonus = optionalNumber(resourceBonus.mp, 'resourceBonus.mp');

        return {
            maxHp: Math.max(1, Math.floor(25 + (strength * 2) + hpBonus)),
            maxMp: Math.max(0, Math.floor(20 + (intelligence * 2) + mpBonus))
        };
    }

    function calculateInitiative(attributes) {
        return requiredNumber(attributes?.destreza, 'attributes.destreza') * 1.2;
    }

    function decideFirstTurn(first, second, random = Math.random) {
        const firstInitiative = calculateInitiative(first.attributes);
        const secondInitiative = calculateInitiative(second.attributes);

        if (firstInitiative !== secondInitiative) {
            return firstInitiative > secondInitiative ? first : second;
        }

        const firstBaseDexterity = requiredNumber(first.baseAttributes?.destreza, 'first.baseAttributes.destreza');
        const secondBaseDexterity = requiredNumber(second.baseAttributes?.destreza, 'second.baseAttributes.destreza');

        if (firstBaseDexterity !== secondBaseDexterity) {
            return firstBaseDexterity > secondBaseDexterity ? first : second;
        }

        return random() < 0.5 ? first : second;
    }

    function calculateHitChance(attackerAttributes, defenderAttributes, equipmentEvasion = 0) {
        const chance = 90
            + requiredNumber(attackerAttributes?.destreza, 'attackerAttributes.destreza')
            - requiredNumber(defenderAttributes?.sorte, 'defenderAttributes.sorte')
            - optionalNumber(equipmentEvasion, 'equipmentEvasion');

        return clamp(chance, 1, 100);
    }

    // Retorna porcentagem: 16.5 representa 16,5% de chance crítica.
    function calculateCriticalChancePercent(attributes) {
        const chance = requiredNumber(attributes?.destreza, 'attributes.destreza')
            + (requiredNumber(attributes?.sorte, 'attributes.sorte') * 0.5);

        return clamp(chance, 0, 100);
    }

    function calculateArmorReduction(armor) {
        const safeArmor = Math.max(0, optionalNumber(armor, 'armor'));
        return safeArmor / (safeArmor + 20);
    }

    function calculatePhysicalBaseDamage(attributes, weaponDamage = 0) {
        return Math.max(0, requiredNumber(attributes?.forca, 'attributes.forca')
            + optionalNumber(weaponDamage, 'weaponDamage'));
    }

    function calculateMagicBaseDamage(attributes, focusPower = 0) {
        return Math.max(0, requiredNumber(attributes?.inteligencia, 'attributes.inteligencia')
            + optionalNumber(focusPower, 'focusPower'));
    }

    function resolveAttack({
        attacker,
        defender,
        kind = 'physical',
        weaponDamage = 0,
        focusPower = 0,
        defenderEvasion = 0,
        defenderIsDefending = false,
        random = Math.random
    }) {
        if (!['physical', 'magic'].includes(kind)) {
            throw new TypeError('kind deve ser physical ou magic.');
        }

        const hitChance = calculateHitChance(attacker.attributes, defender.attributes, defenderEvasion);
        const hitRoll = rollPercent(random);

        if (hitRoll > hitChance) {
            return {
                hit: false,
                critical: false,
                hitRoll,
                hitChance,
                criticalRoll: null,
                criticalChance: calculateCriticalChancePercent(attacker.attributes),
                baseDamage: 0,
                rawDamage: 0,
                armor: defenderIsDefending ? defender.attributes.armadura * 2 : defender.attributes.armadura,
                reduction: 0,
                finalDamage: 0
            };
        }

        const baseDamage = kind === 'physical'
            ? calculatePhysicalBaseDamage(attacker.attributes, weaponDamage)
            : calculateMagicBaseDamage(attacker.attributes, focusPower);
        const criticalChance = calculateCriticalChancePercent(attacker.attributes);
        const criticalRoll = rollPercent(random);
        const critical = criticalRoll <= criticalChance;
        const rawDamage = baseDamage * (critical ? 1.5 : 1);
        const armor = Math.max(
            0,
            requiredNumber(defender.attributes?.armadura, 'defender.attributes.armadura')
                * (defenderIsDefending ? 2 : 1)
        );
        const reduction = calculateArmorReduction(armor);
        const finalDamage = Math.max(1, Math.round(rawDamage * (1 - reduction)));

        return {
            hit: true,
            critical,
            hitRoll,
            hitChance,
            criticalRoll,
            criticalChance,
            baseDamage,
            rawDamage,
            armor,
            reduction,
            finalDamage
        };
    }

    function applyDamage(currentHp, maxHp, damage) {
        const safeMaxHp = Math.max(1, requiredNumber(maxHp, 'maxHp'));
        const safeCurrentHp = clamp(requiredNumber(currentHp, 'currentHp'), 0, safeMaxHp);
        const safeDamage = Math.max(0, requiredNumber(damage, 'damage'));
        return Math.max(0, safeCurrentHp - safeDamage);
    }

    function createTurnState() {
        return {
            mainActionAvailable: true,
            quickActionAvailable: true,
            defending: false
        };
    }

    function useMainAction(turnState, action) {
        if (!turnState?.mainActionAvailable) {
            throw new Error('A ação principal deste turno já foi usada.');
        }
        if (!['attack', 'ability', 'defend'].includes(action)) {
            throw new TypeError('Ação principal inválida.');
        }

        return {
            ...turnState,
            mainActionAvailable: false,
            defending: action === 'defend'
        };
    }

    function useConsumable(item, resources) {
        if (item?.tipo !== 'consumable') {
            throw new TypeError('Somente itens consumíveis podem ser usados desta forma.');
        }
        if (!item.efeito || !['cura_hp', 'cura_mp'].includes(item.efeito.tipo)) {
            throw new TypeError('O consumível não possui um efeito de uso válido.');
        }

        const value = Math.max(0, requiredNumber(item.efeito.valor, 'item.efeito.valor'));
        const maxHp = requiredNumber(resources?.maxHp, 'resources.maxHp');
        const maxMp = requiredNumber(resources?.maxMp, 'resources.maxMp');
        const nextResources = {
            hp: clamp(requiredNumber(resources?.hp, 'resources.hp'), 0, maxHp),
            maxHp,
            mp: clamp(requiredNumber(resources?.mp, 'resources.mp'), 0, maxMp),
            maxMp
        };
        const restored = { hp: 0, mp: 0 };

        if (item.efeito.tipo === 'cura_hp') {
            const nextHp = Math.min(nextResources.maxHp, nextResources.hp + value);
            restored.hp = nextHp - nextResources.hp;
            nextResources.hp = nextHp;
        } else {
            const nextMp = Math.min(nextResources.maxMp, nextResources.mp + value);
            restored.mp = nextMp - nextResources.mp;
            nextResources.mp = nextMp;
        }

        return { resources: nextResources, restored };
    }

    function useQuickAction(turnState) {
        if (!turnState?.quickActionAvailable) {
            throw new Error('A ação rápida deste turno já foi usada.');
        }
        return { ...turnState, quickActionAvailable: false };
    }

    // Retorna dados para o futuro tooltip e menu de clique, sem criar HTML.
    function getItemPresentation(item) {
        if (!item?.imagem || typeof item.imagem !== 'string') {
            throw new TypeError('Todo item precisa de uma imagem válida.');
        }

        const bonus = item.bonus || {};
        const bonusLines = ATTRIBUTE_KEYS
            .filter((key) => optionalNumber(bonus[key], 'item.bonus.' + key) !== 0)
            .map((key) => ({
                attribute: key,
                value: optionalNumber(bonus[key], 'item.bonus.' + key)
            }));
        const effect = item.efeito || null;
        const actionLabel = item.tipo === 'consumable' && effect?.tipo === 'cura_hp'
            ? 'Beber'
            : item.tipo === 'consumable' && effect?.tipo === 'cura_mp'
                ? 'Consumir'
                : null;

        return {
            title: item.nome || 'Item sem nome',
            imageUrl: item.imagem,
            type: item.tipo,
            rarity: item.raridade || 'comum',
            bonusLines,
            effect,
            actionLabel
        };
    }

    function rollPercent(random) {
        const value = random();
        if (typeof value !== 'number' || value < 0 || value >= 1) {
            throw new RangeError('A função de aleatoriedade deve retornar um número entre 0 e 1.');
        }
        return Math.floor(value * 100) + 1;
    }

    function requiredNumber(value, field) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new TypeError(field + ' deve ser um número finito.');
        }
        return value;
    }

    function optionalNumber(value, field) {
        return value === undefined || value === null ? 0 : requiredNumber(value, field);
    }

    function clamp(value, minimum, maximum) {
        return Math.min(maximum, Math.max(minimum, value));
    }

    return Object.freeze({
        ATTRIBUTE_KEYS,
        BASE_ATTRIBUTE_KEYS,
        calculateFinalAttributes,
        calculateResources,
        calculateInitiative,
        decideFirstTurn,
        calculateHitChance,
        calculateCriticalChancePercent,
        calculateArmorReduction,
        calculatePhysicalBaseDamage,
        calculateMagicBaseDamage,
        resolveAttack,
        applyDamage,
        createTurnState,
        useMainAction,
        useQuickAction,
        useConsumable,
        getItemPresentation
    });
}));
