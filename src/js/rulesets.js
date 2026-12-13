/**
 * @fileoverview Motor de Rulesets plugaveis para modos de jogo.
 * Separa as regras de partida (vitoria, derrota, ondas, respawn, placar)
 * do nucleo universal de fisica, balistica e IA.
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

    elimination: {
        init(ctx) {
            ctx.playerRespawnTimer = 0;
            ctx.botRespawnQueue = [];
        },

        buildSpawnList(ctx, modeCfg) {
            const pool = Rulesets.resolveEnemyPool(modeCfg);
            if (pool.length === 0) return null;
            const rawCount = (modeCfg && Number(modeCfg.botCount) > 0) ? Number(modeCfg.botCount) : ctx.getConfiguredBotCount();
            const total = Math.max(1, Math.min(10, rawCount));
            const list = [];
            for (let i = 0; i < total; i++) {
                list.push(pool[i % pool.length]);
            }
            return list;
        },

        update() {},

        onEntityKilled(ctx, modeCfg, payload) {
            if (!payload || ctx.match.roundOver) return;
            if (payload.victim === ctx.player) {
                const reason = payload.cause === 'fall'
                    ? 'ELIMINADO POR QUEDA'
                    : (payload.isHeadshot ? 'ELIMINADO POR HEADSHOT' : 'VOCE FOI ABATIDO');
                ctx.endRound(false, reason);
                return;
            }
            if (ctx.getAliveBotsCount() === 0) {
                const scoreLimit = Number(modeCfg && modeCfg.scoreLimit) || 0;
                const willWinMatch = scoreLimit > 0 && (ctx.match.playerScore + 1) >= scoreLimit;
                ctx.endRound(true, willWinMatch ? 'VITORIA DA PARTIDA!' : (payload.isHeadshot ? 'HEADSHOT!' : 'INIMIGOS ELIMINADOS'));
            }
        },

        getHudBotLabel(ctx, modeCfg, aliveCount) {
            return aliveCount + ' BOTS (' + ctx.match.botScore + ')';
        }
    },

    horde: {
        init(ctx) {
            ctx.playerRespawnTimer = 0;
            ctx.botRespawnQueue = [];
        },

        buildSpawnList(ctx, modeCfg) {
            const pool = Rulesets.resolveEnemyPool(modeCfg);
            if (pool.length === 0) return null;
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
        },

        update() {},

        onEntityKilled(ctx, modeCfg, payload) {
            if (!payload || ctx.match.roundOver) return;
            if (payload.victim === ctx.player) {
                const reason = payload.cause === 'fall'
                    ? 'ELIMINADO POR QUEDA'
                    : (payload.killer && payload.killer.name ? 'ELIMINADO POR ' + payload.killer.name.toUpperCase() : 'DEVORADO PELA HORDA');
                ctx.endRound(false, reason);
                return;
            }
            if (ctx.getAliveBotsCount() === 0) {
                ctx.endRound(true, payload.isHeadshot ? 'HEADSHOT!' : 'ONDA LIMPA!');
            }
        },

        getHudBotLabel(ctx, modeCfg, aliveCount) {
            return 'ONDA ' + ctx.match.wave + ' • ' + aliveCount;
        }
    },

    deathmatch: {
        init(ctx) {
            ctx.playerRespawnTimer = 0;
            ctx.botRespawnQueue = [];
        },

        buildSpawnList(ctx, modeCfg) {
            return Rulesets.elimination.buildSpawnList(ctx, modeCfg);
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
            const delay = Math.max(0.4, Number(modeCfg && modeCfg.respawnDelay) || 2.0);
            const scoreLimit = Number(modeCfg && modeCfg.scoreLimit) || 0;

            if (payload.victim === ctx.player) {
                ctx.match.botScore++;
                ctx.updateHUD();
                if (scoreLimit > 0 && ctx.match.botScore >= scoreLimit) {
                    ctx.endRound(false, 'LIMITE DE ABATES ATINGIDO');
                    ctx.match.playerScore = 0;
                    ctx.match.botScore = 0;
                } else {
                    ctx.playerRespawnTimer = delay;
                }
                return;
            }

            ctx.match.playerScore++;
            ctx.updateHUD();
            if (scoreLimit > 0 && ctx.match.playerScore >= scoreLimit) {
                ctx.endRound(true, 'META DE ' + scoreLimit + ' ABATES!');
                ctx.match.playerScore = 0;
                ctx.match.botScore = 0;
            } else if (payload.victim && typeof payload.victim.id === 'number') {
                ctx.botRespawnQueue.push({ botIndex: payload.victim.id, timer: delay });
            }
        },

        getHudBotLabel(ctx, modeCfg, aliveCount) {
            const limit = Number(modeCfg && modeCfg.scoreLimit) || 0;
            const prefix = limit > 0 ? ('META ' + limit + ' • ') : '';
            return prefix + aliveCount + ' BOTS (' + ctx.match.botScore + ')';
        }
    }
};

/**
 * Controlador de partida ativo que conecta o modo selecionado em `GameData` ao `Rulesets`.
 * @namespace RulesetRunner
 */
const RulesetRunner = {
    modeCfg: null,
    ruleset: Rulesets.elimination,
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
        const rulesetKey = (this.modeCfg && this.modeCfg.ruleset && Rulesets[this.modeCfg.ruleset])
            ? this.modeCfg.ruleset
            : (modeId === 'horde' ? 'horde' : 'elimination');
        this.ruleset = Rulesets[rulesetKey];
        if (this.ruleset && typeof this.ruleset.init === 'function') {
            this.ruleset.init(this, this.modeCfg);
        }
    },

    buildSpawnList() {
        if (!this.ruleset || typeof this.ruleset.buildSpawnList !== 'function') return null;
        return this.ruleset.buildSpawnList(this, this.modeCfg);
    },

    update(dt) {
        if (this.ruleset && typeof this.ruleset.update === 'function') {
            this.ruleset.update(this, this.modeCfg, dt);
        }
    },

    onEntityKilled(payload) {
        if (this.ruleset && typeof this.ruleset.onEntityKilled === 'function') {
            this.ruleset.onEntityKilled(this, this.modeCfg, payload);
        }
    },

    getHudBotLabel(aliveCount) {
        if (this.ruleset && typeof this.ruleset.getHudBotLabel === 'function') {
            return this.ruleset.getHudBotLabel(this, this.modeCfg, aliveCount);
        }
        return aliveCount + ' BOTS (' + this.ctx.match.botScore + ')';
    }
};
