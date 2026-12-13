/**
 * @fileoverview Motor de Rulesets orientado a regras granulares combinaveis.
 * Permite configurar livremente respawn de inimigos, comportamento ao limpar onda,
 * respawn do jogador, modo de pontuacao e progressao por ondas via `modes.json`.
 */

const Rulesets = {
    /**
     * Resolve a lista de templates de inimigos permitidos pelo modo ativo.
     * @param {Object} modeCfg - Configuracao do modo em `modes.json`.
     * @returns {Array<EnemyData>} Lista de inimigos aplicaveis.
     */
    resolveEnemyPool(modeCfg) {
        if (typeof GameData === 'undefined' || !Array.isArray(GameData.enemies) || GameData.enemies.length === 0) {
            return [];
        }
        if (modeCfg && Array.isArray(modeCfg.enemyIds) && modeCfg.enemyIds.length > 0) {
            const matched = [];
            for (let i = 0; i < modeCfg.enemyIds.length; i++) {
                const found = GameData.getEnemyById(modeCfg.enemyIds[i]);
                if (found) matched.push(found);
            }
            if (matched.length > 0) return matched;
        }
        if (modeCfg && modeCfg.ruleset === 'horde') {
            const melee = GameData.enemies.filter((e) => e.aiType === 'melee_rush');
            if (melee.length > 0) return melee;
        } else {
            const ranged = GameData.enemies.filter((e) => e.aiType !== 'melee_rush');
            if (ranged.length > 0) return ranged;
        }
        return GameData.enemies;
    },

    /**
     * Normaliza as regras granulares de um modo (garantindo compatibilidade com presets antigos).
     * @param {Object} modeCfg - Configuracao do modo.
     * @returns {Object} Regras normalizadas.
     */
    normalizeRules(modeCfg) {
        const rs = (modeCfg && modeCfg.ruleset) || 'elimination';
        return {
            enemyRespawn: (modeCfg && modeCfg.enemyRespawn) || (rs === 'deathmatch' ? 'individual' : 'none'),
            onAllEnemiesDead: (modeCfg && modeCfg.onAllEnemiesDead) || (rs === 'horde' ? 'next_wave_inplace' : 'reset_round'),
            playerRespawn: (modeCfg && modeCfg.playerRespawn) || (rs === 'deathmatch' ? 'timed' : 'round_reset'),
            scoreMode: (modeCfg && modeCfg.scoreMode) || (rs === 'deathmatch' ? 'per_kill' : 'per_round'),
            waveProgression: (modeCfg && typeof modeCfg.waveProgression === 'boolean') ? modeCfg.waveProgression : (rs === 'horde'),
            respawnDelay: Math.max(0.4, Number(modeCfg && modeCfg.respawnDelay) || 2.0),
            scoreLimit: Number(modeCfg && modeCfg.scoreLimit) || 0
        };
    },

    unified: {
        init(ctx) {
            ctx.playerRespawnTimer = 0;
            ctx.botRespawnQueue = [];
        },

        buildSpawnList(ctx, modeCfg) {
            const pool = Rulesets.resolveEnemyPool(modeCfg);
            if (pool.length === 0) return null;
            const rules = Rulesets.normalizeRules(modeCfg);

            if (rules.waveProgression) {
                const baseCount = Number(modeCfg && modeCfg.waveBaseCount) || 2;
                const maxCount = Number(modeCfg && modeCfg.waveMaxCount) || 10;
                const total = Math.max(1, Math.min(maxCount, baseCount + ctx.match.wave));
                const runner = pool.find((e) => e.id === 'zombie_runner') || pool[0];
                const tank = pool.find((e) => e.id === 'zombie_tank') || pool[pool.length - 1];
                const list = [];
                for (let i = 0; i < total; i++) {
                    if (ctx.match.wave >= 2 && pool.length > 1 && (i + 1) % 3 === 0) {
                        list.push(tank);
                    } else {
                        list.push(runner);
                    }
                }
                return list;
            }

            const rawCount = (modeCfg && Number(modeCfg.botCount) > 0) ? Number(modeCfg.botCount) : ctx.getConfiguredBotCount();
            const total = Math.max(1, Math.min(10, rawCount));
            const list = [];
            for (let i = 0; i < total; i++) {
                list.push(pool[i % pool.length]);
            }
            return list;
        },

        update(ctx, modeCfg, dt) {
            if (ctx.match.roundOver) return;
            if (ctx.playerRespawnTimer > 0) {
                ctx.playerRespawnTimer -= dt;
                if (ctx.playerRespawnTimer <= 0) {
                    ctx.respawnPlayer();
                }
            }
            if (Array.isArray(ctx.botRespawnQueue) && ctx.botRespawnQueue.length > 0) {
                for (let i = ctx.botRespawnQueue.length - 1; i >= 0; i--) {
                    ctx.botRespawnQueue[i].timer -= dt;
                    if (ctx.botRespawnQueue[i].timer <= 0) {
                        const entry = ctx.botRespawnQueue.splice(i, 1)[0];
                        ctx.respawnBot(entry.botIndex);
                    }
                }
            }
        },

        onEntityKilled(ctx, modeCfg, payload) {
            if (!payload || ctx.match.roundOver) return;
            const rules = Rulesets.normalizeRules(modeCfg);

            if (payload.victim === ctx.player) {
                if (rules.playerRespawn === 'timed') {
                    ctx.match.botScore++;
                    ctx.updateHUD();
                    if (rules.scoreLimit > 0 && ctx.match.botScore >= rules.scoreLimit) {
                        ctx.endRound(false, 'LIMITE DE ABATES ATINGIDO');
                        ctx.match.playerScore = 0;
                        ctx.match.botScore = 0;
                    } else {
                        ctx.playerRespawnTimer = rules.respawnDelay;
                    }
                    return;
                }
                const reason = payload.cause === 'fall'
                    ? 'ELIMINADO POR QUEDA'
                    : (payload.isHeadshot ? 'ELIMINADO POR HEADSHOT' : 'VOCE FOI ABATIDO');
                ctx.endRound(false, reason);
                return;
            }

            // Inimigo eliminado
            if (rules.scoreMode === 'per_kill') {
                ctx.match.playerScore++;
                ctx.updateHUD();
                if (rules.scoreLimit > 0 && ctx.match.playerScore >= rules.scoreLimit) {
                    ctx.endRound(true, 'META DE ' + rules.scoreLimit + ' ABATES!');
                    ctx.match.playerScore = 0;
                    ctx.match.botScore = 0;
                    return;
                }
            }

            if (rules.enemyRespawn === 'individual') {
                if (payload.victim && typeof payload.victim.id === 'number') {
                    ctx.botRespawnQueue.push({ botIndex: payload.victim.id, timer: rules.respawnDelay });
                }
                return;
            }

            if (ctx.getAliveBotsCount() === 0) {
                if (rules.onAllEnemiesDead === 'next_wave_inplace') {
                    if (rules.scoreMode === 'per_round') ctx.match.playerScore++;
                    ctx.advanceWaveInPlace();
                } else {
                    const willWinMatch = rules.scoreLimit > 0 && (ctx.match.playerScore + 1) >= rules.scoreLimit;
                    ctx.endRound(true, willWinMatch ? 'VITORIA DA PARTIDA!' : (payload.isHeadshot ? 'HEADSHOT!' : 'INIMIGOS ELIMINADOS'));
                }
            }
        },

        getHudBotLabel(ctx, modeCfg, aliveCount) {
            const rules = Rulesets.normalizeRules(modeCfg);
            if (rules.waveProgression) {
                return 'ONDA ' + ctx.match.wave + ' • ' + aliveCount;
            }
            const prefix = rules.scoreLimit > 0 ? ('META ' + rules.scoreLimit + ' • ') : '';
            return prefix + aliveCount + ' BOTS (' + ctx.match.botScore + ')';
        }
    }
};

// Aliases de compatibilidade para presets antigos
Rulesets.elimination = Rulesets.unified;
Rulesets.horde = Rulesets.unified;
Rulesets.deathmatch = Rulesets.unified;

/**
 * Controlador de partida ativo que conecta o modo selecionado em `GameData` ao `Rulesets`.
 * @namespace RulesetRunner
 */
const RulesetRunner = {
    modeCfg: null,
    ruleset: Rulesets.unified,
    playerRespawnTimer: 0,
    botRespawnQueue: [],

    /**
     * Carrega o modo ativo e inicializa o ruleset correspondente.
     * @param {Object} ctx - Contexto de acesso ao estado de partida em `game.js`.
     */
    activate(ctx) {
        this.ctx = ctx;
        this.match = ctx.match;
        this.player = ctx.player;
        this.endRound = ctx.endRound;
        this.getAliveBotsCount = ctx.getAliveBotsCount;
        this.getConfiguredBotCount = ctx.getConfiguredBotCount;
        this.updateHUD = ctx.updateHUD;
        this.respawnPlayer = ctx.respawnPlayer;
        this.respawnBot = ctx.respawnBot;
        this.advanceWaveInPlace = ctx.advanceWaveInPlace;

        const modeId = ctx.match.mode;
        const baseModeCfg = (typeof GameData !== 'undefined' && typeof GameData.getModeById === 'function')
            ? (GameData.getModeById(modeId) || GameData.getActiveMode())
            : null;
        const activeMap = (typeof GameData !== 'undefined' && typeof GameData.getSelectedMap === 'function')
            ? GameData.getSelectedMap()
            : null;
        if (baseModeCfg && activeMap && activeMap.ruleOverrides && typeof activeMap.ruleOverrides === 'object') {
            this.modeCfg = Object.assign({}, baseModeCfg, activeMap.ruleOverrides);
        } else {
            this.modeCfg = baseModeCfg;
        }
        this.ruleset = Rulesets.unified;
        this.ruleset.init(this, this.modeCfg);
    },

    buildSpawnList() {
        return this.ruleset.buildSpawnList(this, this.modeCfg);
    },

    update(dt) {
        this.ruleset.update(this, this.modeCfg, dt);
    },

    onEntityKilled(payload) {
        this.ruleset.onEntityKilled(this, this.modeCfg, payload);
    },

    getHudBotLabel(aliveCount) {
        return this.ruleset.getHudBotLabel(this, this.modeCfg, aliveCount);
    }
};
