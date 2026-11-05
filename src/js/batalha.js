/**
 * LORDDUNGEON - Batalha 1x1 (Parte 4)
 * O estado de combate é temporário nesta fase. Nenhuma ação altera o banco.
 */
document.addEventListener('DOMContentLoaded', async () => {
    const slots = [
        ['head', 'Elmo'], ['ring', 'Anel'], ['weapon', 'Arma'], ['chest', 'Peito'],
        ['shield', 'Escudo'], ['gloves', 'Luva'], ['legs', 'Calça'], ['boots', 'Bota']
    ];
    const state = {
        sourcePlayer: null,
        monsters: [],
        itemsById: new Map(),
        racesById: new Map(),
        classesById: new Map(),
        player: null,
        monster: null,
        currentTurn: null,
        finished: false,
        selectedBagIndex: null,
        timeoutId: null
    };

    const feedback = document.getElementById('battle-feedback');
    const monsterSelect = document.getElementById('monster-select');
    const tooltip = document.getElementById('item-tooltip');
    const attackButton = document.getElementById('attack-button');
    const defendButton = document.getElementById('defend-button');
    const restartButton = document.getElementById('restart-battle-button');
    const turnIndicator = document.getElementById('turn-indicator');
    const combatLog = document.getElementById('combat-log');
    const monsterStateMessage = document.getElementById('monster-state-message');
    const itemDialog = document.getElementById('item-action-dialog');
    const itemDialogTitle = document.getElementById('item-action-title');
    const itemDialogDescription = document.getElementById('item-action-description');
    const consumeItemButton = document.getElementById('consume-item-button');
    const closeItemDialogButton = document.getElementById('close-item-dialog-button');

    attackButton.addEventListener('click', playerAttack);
    defendButton.addEventListener('click', playerDefend);
    restartButton.addEventListener('click', () => startBattle(monsterSelect.value));
    monsterSelect.addEventListener('change', () => startBattle(monsterSelect.value));
    consumeItemButton.addEventListener('click', consumeSelectedItem);
    closeItemDialogButton.addEventListener('click', () => itemDialog.close());

    try {
        const results = await Promise.all([
            StorageService.obterPersonagemAtivo(),
            StorageService.obterTodos('MONSTROS'),
            StorageService.obterTodos('ITENS'),
            StorageService.obterTodos('RACAS'),
            StorageService.obterTodos('CLASSES')
        ]);
        const [player, monsters, items, races, classes] = results;
        state.sourcePlayer = player;
        state.monsters = monsters;
        state.itemsById = new Map(items.map(item => [item.id, item]));
        state.racesById = new Map(races.map(race => [race.id, race]));
        state.classesById = new Map(classes.map(characterClass => [characterClass.id, characterClass]));

        if (!state.sourcePlayer) {
            throw new Error('Nenhum herói ativo foi encontrado. Crie um personagem antes de abrir a batalha.');
        }
        if (state.monsters.length === 0) {
            throw new Error('Nenhum monstro foi encontrado. Cadastre um monstro no Bestiário antes de iniciar a batalha.');
        }

        populateMonsterSelect();
        startBattle(state.monsters[0].id);
    } catch (error) {
        console.error(error);
        feedback.textContent = error.message || 'Não foi possível carregar a batalha.';
        feedback.className = 'battle-feedback error';
        monsterSelect.innerHTML = '<option>Indisponível</option>';
        turnIndicator.textContent = 'Combate indisponível.';
    }

    function populateMonsterSelect() {
        monsterSelect.replaceChildren();
        state.monsters.forEach(monster => {
            monsterSelect.add(new Option(monster.nome + ' — Nível ' + monster.nivel, monster.id));
        });
        monsterSelect.disabled = false;
    }

    function startBattle(monsterId) {
        const monsterSource = state.monsters.find(candidate => candidate.id === monsterId);
        if (!monsterSource) return;

        clearPendingMonsterTurn();
        itemDialog.close();
        combatLog.replaceChildren();
        state.finished = false;
        state.selectedBagIndex = null;
        state.player = createPlayerCombatant();
        state.monster = createMonsterCombatant(monsterSource);
        renderBattle();

        const first = GameEngine.decideFirstTurn(state.player, state.monster);
        appendLog('Batalha iniciada: ' + state.player.name + ' enfrenta ' + state.monster.name + '.');
        if (first.id === state.player.id) {
            beginPlayerTurn();
        } else {
            state.currentTurn = 'monster';
            appendLog(state.monster.name + ' venceu a iniciativa.');
            renderBattle();
            scheduleMonsterTurn();
        }
    }

    function createPlayerCombatant() {
        const player = state.sourcePlayer;
        const race = state.racesById.get(player.racaId);
        const characterClass = state.classesById.get(player.classeId);
        if (!race || !characterClass) {
            throw new Error('A raça ou classe do herói não está mais disponível no banco.');
        }

        const equippedItems = slots
            .map(([slot]) => state.itemsById.get(player.equipamentos?.[slot]))
            .filter(Boolean);
        const attributes = GameEngine.calculateFinalAttributes({
            base: player.atributosBase,
            raceBonus: race.bonus,
            classBonus: characterClass.bonus,
            equipmentBonuses: equippedItems.map(item => item.bonus)
        });
        const resources = GameEngine.calculateResources(attributes);

        return {
            id: player.id,
            name: player.nome,
            level: player.nivel,
            age: player.idade,
            raceName: race.nome,
            className: characterClass.nome,
            attributes,
            baseAttributes: player.atributosBase,
            hp: resources.maxHp,
            maxHp: resources.maxHp,
            mp: resources.maxMp,
            maxMp: resources.maxMp,
            equipment: { ...(player.equipamentos || {}) },
            bag: Array.from({ length: 30 }, (_, index) => player.bolsa?.[index] || null),
            turnState: GameEngine.createTurnState(),
            defending: false
        };
    }

    function createMonsterCombatant(monster) {
        return {
            id: monster.id,
            name: monster.nome,
            level: monster.nivel,
            age: monster.idade,
            raceName: state.racesById.get(monster.racaId)?.nome || 'Raça removida',
            className: state.classesById.get(monster.classeId)?.nome || 'Classe removida',
            attributes: {
                forca: monster.forca,
                inteligencia: monster.inteligencia,
                destreza: monster.destreza,
                sorte: monster.sorte,
                armadura: monster.armadura
            },
            baseAttributes: {
                forca: monster.forca,
                inteligencia: monster.inteligencia,
                destreza: monster.destreza,
                sorte: monster.sorte
            },
            hp: monster.vidaMax,
            maxHp: monster.vidaMax,
            mp: monster.manaMax,
            maxMp: monster.manaMax,
            turnState: GameEngine.createTurnState(),
            defending: false
        };
    }

    function beginPlayerTurn() {
        if (state.finished) return;
        state.currentTurn = 'player';
        state.player.defending = false;
        state.player.turnState = GameEngine.createTurnState();
        appendLog('Seu turno: escolha uma ação principal e, se necessário, um consumível.');
        renderBattle();
    }

    function playerAttack() {
        if (!canPlayerAct()) return;
        state.player.turnState = GameEngine.useMainAction(state.player.turnState, 'attack');
        resolveAndApplyAttack(state.player, state.monster, false);
        finishPlayerAction();
    }

    function playerDefend() {
        if (!canPlayerAct()) return;
        state.player.turnState = GameEngine.useMainAction(state.player.turnState, 'defend');
        state.player.defending = true;
        appendLog(state.player.name + ' assume uma postura defensiva. A armadura será dobrada até o próximo turno.');
        finishPlayerAction();
    }

    function finishPlayerAction() {
        renderBattle();
        if (checkBattleEnd()) return;

        state.currentTurn = 'monster';
        renderBattle();
        scheduleMonsterTurn();
    }

    function scheduleMonsterTurn() {
        clearPendingMonsterTurn();
        state.timeoutId = window.setTimeout(monsterTurn, 650);
    }

    function monsterTurn() {
        state.timeoutId = null;
        if (state.finished) return;

        state.monster.defending = false;
        state.monster.turnState = GameEngine.createTurnState();
        state.monster.turnState = GameEngine.useMainAction(state.monster.turnState, 'attack');
        appendLog('Turno de ' + state.monster.name + '.');
        resolveAndApplyAttack(state.monster, state.player, state.player.defending);
        renderBattle();
        if (checkBattleEnd()) return;

        beginPlayerTurn();
    }

    function resolveAndApplyAttack(attacker, defender, defenderIsDefending) {
        const result = GameEngine.resolveAttack({
            attacker,
            defender,
            defenderIsDefending
        });

        if (!result.hit) {
            appendLog(attacker.name + ' tentou atacar, mas errou.');
            return;
        }

        defender.hp = GameEngine.applyDamage(defender.hp, defender.maxHp, result.finalDamage);
        const criticalText = result.critical ? ' CRÍTICO!' : '';
        const defendText = defenderIsDefending ? ' (defendendo)' : '';
        appendLog(
            attacker.name + ' causou ' + result.finalDamage + ' de dano em ' + defender.name
            + defendText + '.' + criticalText
        );
    }

    function openItemAction(item, index) {
        if (!canPlayerUseItem()) {
            feedback.textContent = 'Consumíveis só podem ser usados no seu turno, enquanto a ação rápida estiver disponível.';
            feedback.className = 'battle-feedback warning';
            return;
        }
        if (item.tipo !== 'consumable') {
            feedback.textContent = 'Equipar e desequipar itens será implementado na Parte 5.';
            feedback.className = 'battle-feedback warning';
            return;
        }

        const presentation = GameEngine.getItemPresentation(item);
        state.selectedBagIndex = index;
        itemDialogTitle.textContent = presentation.title;
        itemDialogDescription.textContent = presentation.effect.tipo === 'cura_hp'
            ? 'Beber para recuperar ' + presentation.effect.valor + ' de Vida. Esta é uma ação rápida.'
            : 'Consumir para recuperar ' + presentation.effect.valor + ' de Mana. Esta é uma ação rápida.';
        consumeItemButton.textContent = presentation.actionLabel || 'Usar';
        consumeItemButton.disabled = false;
        itemDialog.showModal();
    }

    function consumeSelectedItem() {
        const index = state.selectedBagIndex;
        const item = state.itemsById.get(state.player?.bag[index]);
        if (!item || !canPlayerUseItem()) {
            itemDialog.close();
            return;
        }

        const result = GameEngine.useConsumable(item, state.player);
        state.player.hp = result.resources.hp;
        state.player.mp = result.resources.mp;
        state.player.turnState = GameEngine.useQuickAction(state.player.turnState);
        state.player.bag[index] = null;
        state.selectedBagIndex = null;
        itemDialog.close();

        const restored = result.restored.hp > 0
            ? result.restored.hp + ' de Vida'
            : result.restored.mp + ' de Mana';
        appendLog(state.player.name + ' usou ' + item.nome + ' e recuperou ' + restored + '.');
        renderBattle();
    }

    function checkBattleEnd() {
        if (state.monster.hp <= 0) {
            finishBattle('Vitória! ' + state.monster.name + ' foi derrotado.');
            return true;
        }
        if (state.player.hp <= 0) {
            finishBattle('Derrota. ' + state.player.name + ' caiu em batalha.');
            return true;
        }
        return false;
    }

    function finishBattle(message) {
        state.finished = true;
        state.currentTurn = null;
        clearPendingMonsterTurn();
        feedback.textContent = message + ' Recompensas e salvamento de resultado serão implementados na Parte 5.';
        feedback.className = 'battle-feedback success';
        appendLog(message);
        renderBattle();
    }

    function renderBattle() {
        if (!state.player || !state.monster) return;
        renderCombatant('player', state.player);
        renderCombatant('monster', state.monster);
        renderEquipment(document.getElementById('player-equipment'), state.player.equipment);
        renderBag(document.getElementById('player-bag'), state.player.bag);
        renderControls();
    }

    function renderCombatant(prefix, combatant) {
        renderStatus(prefix, combatant.level, combatant.hp, combatant.maxHp, combatant.mp, combatant.maxMp);
        renderAttributes(prefix + '-attributes', [
            ['Nome', combatant.name],
            ['Classe', combatant.className],
            ['Raça', combatant.raceName],
            ['Idade', combatant.age],
            ['Força', combatant.attributes.forca],
            ['Inteligência', combatant.attributes.inteligencia],
            ['Destreza', combatant.attributes.destreza],
            ['Sorte', combatant.attributes.sorte],
            ['Armadura', combatant.attributes.armadura + (combatant.defending ? ' (x2)' : '')],
            ['Iniciativa', GameEngine.calculateInitiative(combatant.attributes).toFixed(1)]
        ]);
    }

    function renderStatus(prefix, level, hp, maxHp, mp, maxMp) {
        document.getElementById(prefix + '-level').textContent = 'Nível: ' + level;
        document.getElementById(prefix + '-hp-bar').style.width = percent(hp, maxHp) + '%';
        document.getElementById(prefix + '-mp-bar').style.width = percent(mp, maxMp) + '%';
        document.getElementById(prefix + '-hp-text').textContent = hp + ' / ' + maxHp;
        document.getElementById(prefix + '-mp-text').textContent = mp + ' / ' + maxMp;
    }

    function renderAttributes(containerId, entries) {
        const container = document.getElementById(containerId);
        container.replaceChildren();
        entries.forEach(([label, value]) => {
            const item = document.createElement('div');
            item.className = 'attribute-item';
            item.append(label + ': ');
            const valueElement = document.createElement('span');
            valueElement.textContent = String(value);
            item.append(valueElement);
            container.append(item);
        });
    }

    function renderEquipment(container, equipment) {
        container.replaceChildren();
        slots.forEach(([slot, label]) => {
            const item = state.itemsById.get(equipment[slot]);
            const button = createItemSlot(item, 'equip-slot slot-' + slot, label, null);
            container.append(button);
        });
    }

    function renderBag(container, bag) {
        container.replaceChildren();
        Array.from({ length: 30 }, (_, index) => {
            const item = state.itemsById.get(bag[index]);
            const button = createItemSlot(item, 'bag-slot', 'Espaço ' + (index + 1), index);
            container.append(button);
        });
    }

    function createItemSlot(item, className, emptyLabel, bagIndex) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;

        if (!item) {
            button.classList.add('empty-slot');
            button.textContent = emptyLabel;
            button.title = emptyLabel;
            button.disabled = true;
            return button;
        }

        const presentation = GameEngine.getItemPresentation(item);
        button.classList.add('item-slot', 'rarity-' + presentation.rarity);
        button.style.backgroundImage = 'url("' + presentation.imageUrl.replace(/"/g, '%22') + '")';
        button.setAttribute('aria-label', presentation.title);
        button.addEventListener('mouseenter', event => showTooltip(event.currentTarget, presentation));
        button.addEventListener('mouseleave', hideTooltip);
        button.addEventListener('focus', event => showTooltip(event.currentTarget, presentation));
        button.addEventListener('blur', hideTooltip);
        if (bagIndex !== null) {
            button.addEventListener('click', () => openItemAction(item, bagIndex));
        } else {
            button.disabled = true;
        }
        return button;
    }

    function renderControls() {
        const playerTurn = state.currentTurn === 'player' && !state.finished;
        attackButton.disabled = !playerTurn || !state.player.turnState.mainActionAvailable;
        defendButton.disabled = !playerTurn || !state.player.turnState.mainActionAvailable;
        restartButton.disabled = !state.monster;
        turnIndicator.textContent = state.finished
            ? 'Combate encerrado. Você pode reiniciar o encontro.'
            : state.currentTurn === 'player'
                ? 'Seu turno. Ação principal disponível: ' + (state.player.turnState.mainActionAvailable ? 'sim' : 'não')
                    + '. Ação rápida disponível: ' + (state.player.turnState.quickActionAvailable ? 'sim' : 'não') + '.'
                : 'Turno de ' + state.monster.name + '.';
        monsterStateMessage.textContent = state.monster.defending
            ? state.monster.name + ' está defendendo.'
            : state.finished ? 'Batalha encerrada.' : 'Aguardando a próxima ação.';
    }

    function appendLog(message) {
        const entry = document.createElement('li');
        entry.textContent = message;
        combatLog.append(entry);
        combatLog.scrollTop = combatLog.scrollHeight;
    }

    function canPlayerAct() {
        return !state.finished && state.currentTurn === 'player' && state.player.turnState.mainActionAvailable;
    }

    function canPlayerUseItem() {
        return !state.finished && state.currentTurn === 'player' && state.player.turnState.quickActionAvailable;
    }

    function clearPendingMonsterTurn() {
        if (state.timeoutId !== null) {
            window.clearTimeout(state.timeoutId);
            state.timeoutId = null;
        }
    }

    function showTooltip(target, presentation) {
        tooltip.replaceChildren();
        const title = document.createElement('strong');
        title.textContent = presentation.title;
        tooltip.append(title);

        const type = document.createElement('span');
        type.className = 'tooltip-type';
        type.textContent = presentation.rarity + ' · ' + presentation.type;
        tooltip.append(type);
        presentation.bonusLines.forEach(line => {
            const bonus = document.createElement('span');
            bonus.textContent = '+' + line.value + ' ' + translateAttribute(line.attribute);
            tooltip.append(bonus);
        });
        if (presentation.effect) {
            const effect = document.createElement('span');
            effect.textContent = presentation.effect.tipo === 'cura_hp'
                ? 'Restaura ' + presentation.effect.valor + ' de Vida'
                : 'Restaura ' + presentation.effect.valor + ' de Mana';
            tooltip.append(effect);
        }
        if (presentation.actionLabel) {
            const action = document.createElement('em');
            action.textContent = 'Clique: ' + presentation.actionLabel;
            tooltip.append(action);
        }

        const rect = target.getBoundingClientRect();
        tooltip.style.left = Math.min(window.innerWidth - 230, Math.max(8, rect.left)) + 'px';
        tooltip.style.top = Math.min(window.innerHeight - 120, rect.bottom + 8) + 'px';
        tooltip.hidden = false;
    }

    function hideTooltip() {
        tooltip.hidden = true;
    }

    function percent(current, maximum) {
        return maximum > 0 ? Math.max(0, Math.min(100, (current / maximum) * 100)) : 0;
    }

    function translateAttribute(attribute) {
        return {
            forca: 'Força',
            inteligencia: 'Inteligência',
            destreza: 'Destreza',
            sorte: 'Sorte',
            armadura: 'Armadura'
        }[attribute] || attribute;
    }
});
