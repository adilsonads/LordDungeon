/**
 * @fileoverview Inteligencia Artificial Multi-Bot, navegacao tatica com sensores (whiskers),
 * flanqueamento dinamico, comunicacao de esquadrao e renderizacao articulada 3D em WebGL.
 */

/**
 * Configuracoes de dificuldade da IA.
 * @const {Object.<string, Object>}
 */
const BOT_DIFFICULTIES = {
    easy: {
        speed: 4.8,
        patrolSpeed: 3.4,
        reactionTime: 0.50,
        fireRate: 0.24,
        baseAccuracy: 0.34,
        aimSpread: 0.095,
        headshotChance: 0.06,
        fovCos: Math.cos((50 * Math.PI) / 180),
        memoryDuration: 4.5,
        flankIQ: 0.35
    },
    medium: {
        speed: 6.2,
        patrolSpeed: 4.4,
        reactionTime: 0.28,
        fireRate: 0.17,
        baseAccuracy: 0.52,
        aimSpread: 0.058,
        headshotChance: 0.15,
        fovCos: Math.cos((60 * Math.PI) / 180),
        memoryDuration: 6.5,
        flankIQ: 0.75
    },
    pro: {
        speed: 7.4,
        patrolSpeed: 5.2,
        reactionTime: 0.16,
        fireRate: 0.13,
        baseAccuracy: 0.70,
        aimSpread: 0.036,
        headshotChance: 0.28,
        fovCos: Math.cos((68 * Math.PI) / 180),
        memoryDuration: 8.5,
        flankIQ: 1.0
    }
};

/**
 * Pontos estrategicos de patrulha espalhados pela arena.
 * @const {Array<{x: number, z: number}>}
 */
const PATROL_WAYPOINTS = [
    { x: -14.5, z: 14.5 },
    { x: 14.5, z: 14.5 },
    { x: -14.5, z: -14.5 },
    { x: 14.5, z: -14.5 },
    { x: -5.2, z: 0.0 },
    { x: 5.2, z: 0.0 },
    { x: 0.0, z: 8.5 },
    { x: 0.0, z: -8.5 },
    { x: -14.5, z: 0.0 },
    { x: 14.5, z: 0.0 }
];

/**
 * Posicoes iniciais de spawn dos bots na extremidade norte da arena.
 * @const {Array<{x: number, z: number}>}
 */
const BOT_SPAWN_SLOTS = [
    { x: 0.0, z: -18.0 },
    { x: -7.5, z: -18.0 },
    { x: 7.5, z: -18.0 },
    { x: -14.5, z: -17.0 },
    { x: 14.5, z: -17.0 }
];

/** @type {Float32Array} Matriz raiz reutilizavel do corpo do bot. */
const BOT_ROOT_MAT = Mat4.create();

/** @type {Float32Array} Matriz reutilizavel do torso articulado. */
const BOT_TORSO_MAT = Mat4.create();

/** @type {Float32Array} Matriz reutilizavel de articulacoes (membros/cabeca). */
const JOINT_MAT = Mat4.create();

/** @type {Float32Array} Vetor 2D de desvio retornado pelos sensores (whiskers). */
const WHISKER_VECTOR = new Float32Array(2);

/** @type {AABBBox} Caixa expandida pelo raio do bot para raycast de navegacao. */
const EXPANDED_BOX = { x: 0, y: 0, z: 0, w: 0, h: 0, d: 0 };

/** @type {AABBBox} Hitbox reutilizavel do torso do jogador para raycast de disparo dos bots. */
const PLAYER_BODY_BOX = { x: 0, y: 0, z: 0, w: 0, h: 0, d: 0 };

/** @type {AABBBox} Hitbox reutilizavel da cabeca do jogador para raycast de disparo dos bots. */
const PLAYER_HEAD_BOX = { x: 0, y: 0, z: 0, w: 0, h: 0, d: 0 };

/** @type {RayHit} Resultado reutilizavel de impacto em parede para disparo dos bots. */
const BOT_WALL_HIT = createRayHit();

/**
 * Configuracao ativa dos inimigos na partida atual.
 * @type {{difficulty: 'easy'|'medium'|'pro', count: number, enemyId: string|null}}
 */
const botConfig = {
    difficulty: 'medium',
    count: 1,
    enemyId: null
};

/** @type {Array<Object>} Lista global de instancias ativas dos bots na partida. */
let bots = [];

/**
 * Obtem o pool de templates de inimigos do `GameData` filtrado pelo modo de jogo ativo.
 * @returns {Array<EnemyData>} Lista de templates aplicaveis.
 */
function getEnemyTemplatesPool() {
    if (typeof GameData !== 'undefined' && Array.isArray(GameData.enemies) && GameData.enemies.length > 0) {
        if (botConfig.enemyId) {
            const specific = GameData.getEnemyById(botConfig.enemyId);
            if (specific) return [specific];
        }
        if (typeof Rulesets !== 'undefined' && typeof GameData.getActiveMode === 'function') {
            const activeMode = GameData.getActiveMode();
            const resolved = Rulesets.resolveEnemyPool(activeMode);
            if (resolved.length > 0) return resolved;
        }
        const mode = GameData.gameMode || localStorage.getItem('arena_tatica_mode') || 'duel';
        if (mode === 'horde') {
            const meleeEnemies = GameData.enemies.filter((e) => e.aiType === 'melee_rush');
            if (meleeEnemies.length > 0) return meleeEnemies;
        } else {
            const rangedEnemies = GameData.enemies.filter((e) => e.aiType !== 'melee_rush');
            if (rangedEnemies.length > 0) return rangedEnemies;
        }
        return GameData.enemies;
    }
    return [
        {
            id: 'tactical_soldier',
            name: 'Soldado Tatico',
            aiType: 'ranged_tactical',
            hp: 100,
            speed: 6.2,
            scale: { width: 1.0, height: 1.0 },
            attackRange: 35.0,
            attackCooldown: 0.17,
            damageBody: 15,
            damageHead: 40,
            scoreReward: 100,
            colors: { main: [1.0, 0.1, 0.1], dark: [0.75, 0.05, 0.05], visor: [0.08, 0.08, 0.09] }
        }
    ];
}

/**
 * Consulta os danos atuais da arma equipada pelo jogador para atualizar as hitboxes.
 * @returns {{head: number, body: number}} Valores de dano na cabeca e no corpo.
 */
function getEquippedWeaponDamages() {
    if (typeof GameData !== 'undefined' && typeof GameData.getEquippedWeapon === 'function') {
        const w = GameData.getEquippedWeapon();
        if (w) {
            return {
                head: Number(w.damageHead) || 100,
                body: Number(w.damageBody) || 25
            };
        }
    }
    return { head: 100, body: 25 };
}

/**
 * Converte um array RGB simples para `Float32Array` compativel com WebGL.
 * @param {number[]} arr - Array RGB [r, g, b].
 * @param {Float32Array} fallback - Cor padrao caso `arr` seja invalido.
 * @returns {Float32Array} Vetor RGB de 3 elementos.
 */
function toColorFloat32(arr, fallback) {
    if (Array.isArray(arr) && arr.length >= 3) {
        return new Float32Array([arr[0], arr[1], arr[2]]);
    }
    return fallback;
}

/**
 * Fabrica uma instancia completa de bot com estado de IA, fisica e hitboxes 3D.
 * @param {number} index - Indice unico do bot na partida.
 * @param {number} spawnX - Coordenada X inicial.
 * @param {number} spawnZ - Coordenada Z inicial.
 * @param {EnemyData} [template] - Template opcional de atributos do inimigo.
 * @returns {Object} Instancia inicializada do bot.
 */
function createBotInstance(index, spawnX, spawnZ, template) {
    const diffCfg = BOT_DIFFICULTIES[botConfig.difficulty] || BOT_DIFFICULTIES.medium;
    const pool = getEnemyTemplatesPool();
    const tpl = template || pool[index % pool.length];

    const scaleW = (tpl.scale && Number(tpl.scale.width)) || 1.0;
    const scaleH = (tpl.scale && Number(tpl.scale.height)) || 1.0;
    const baseSpeed = Number(tpl.speed) || diffCfg.speed;
    const diffSpeedMult = diffCfg.speed / 6.2;
    const finalSpeed = baseSpeed * diffSpeedMult;
    const finalPatrolSpeed = finalSpeed * 0.72;
    const aiType = tpl.aiType || 'ranged_tactical';
    const maxHp = Number(tpl.hp) || 100;
    const weaponDmg = getEquippedWeaponDamages();

    const mainCol = toColorFloat32(tpl.colors && tpl.colors.main, COLORS.redHot);
    const darkCol = toColorFloat32(tpl.colors && tpl.colors.dark, COLORS.redDark);
    const visorCol = toColorFloat32(tpl.colors && tpl.colors.visor, COLORS.gunDark);

    const b = {
        id: index,
        team: tpl.team || 'red',
        targetEntity: null,
        objectivePos: null,
        templateId: tpl.id || 'tactical_soldier',
        name: tpl.name || 'Soldado Tatico',
        aiType: aiType,
        scoreReward: Number(tpl.scoreReward) || 100,
        scaleW: scaleW,
        scaleH: scaleH,
        speed: finalSpeed,
        patrolSpeed: finalPatrolSpeed,
        attackRange: Number(tpl.attackRange) || (aiType === 'melee_rush' ? 1.55 : 35.0),
        attackCooldown: Number(tpl.attackCooldown) || diffCfg.fireRate,
        damageBody: Number(tpl.damageBody) || 15,
        damageHead: Number(tpl.damageHead) || 40,
        mainColor: mainCol,
        darkColor: darkCol,
        visorColor: visorCol,
        x: spawnX,
        y: 0,
        z: spawnZ,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: Math.PI,
        headPitch: 0,
        hp: maxHp,
        maxHp: maxHp,
        alive: true,
        isGrounded: true,
        radius: 0.45 * scaleW,
        height: 1.8 * scaleH,
        state: 'PATROL',
        strafeDir: index % 2 === 0 ? 1 : -1,
        strafeTimer: 1.0 + Math.random() * 0.8,
        avoidLockTimer: 0,
        stuckTimer: 0,
        canSeePlayer: false,
        wasSeeingPlayer: false,
        memoryTimer: 0,
        lastKnownX: 0,
        lastKnownZ: 0,
        lastKnownVx: 0,
        lastKnownVz: 0,
        flankX: 0,
        flankZ: 0,
        hasFlankGoal: false,
        searchPhase: 0,
        searchTimer: 0,
        scanPhase: Math.random() * 6.28,
        patrolX: 0,
        patrolZ: 0,
        patrolWaitTimer: 0,
        coverX: 0,
        coverZ: 0,
        repathTimer: 0,
        reactionTimer: aiType === 'melee_rush' ? 0.1 : diffCfg.reactionTime,
        fireTimer: Math.random() * 0.2,
        stepTimer: Math.random() * 0.3,
        walkCycle: Math.random() * 6.28,
        idleTime: Math.random() * 4.0,
        moveBlend: 0,
        aimBlend: 0,
        leanX: 0,
        leanZ: 0,
        recoilKick: 0,
        muzzleFlash: 0,
        flashTimer: 0,
        hitboxes: [
            {
                type: 'head',
                damage: weaponDmg.head,
                x: spawnX,
                y: 1.58 * scaleH,
                z: spawnZ,
                w: 0.34 * scaleW,
                h: 0.34 * scaleH,
                d: 0.34 * scaleW
            },
            {
                type: 'body',
                damage: weaponDmg.body,
                x: spawnX,
                y: 0.72 * scaleH,
                z: spawnZ,
                w: 0.62 * scaleW,
                h: 1.38 * scaleH,
                d: 0.42 * scaleW
            }
        ]
    };
    pickNextPatrolPoint(b);
    return b;
}

/**
 * Gera todas as instancias de bots para o inicio do round ou onda.
 * @param {Array<EnemyData>} [customList] - Lista explicita de inimigos (usada no Modo Horda).
 */
function spawnAllBots(customList) {
    bots = [];
    const pool = getEnemyTemplatesPool();
    const spawnSlots = (typeof getMapSpawns === 'function') ? getMapSpawns('red') : BOT_SPAWN_SLOTS;

    if (Array.isArray(customList) && customList.length > 0) {
        for (let i = 0; i < customList.length; i++) {
            const slot = spawnSlots[i % spawnSlots.length];
            const jitterX = i >= spawnSlots.length ? (Math.random() - 0.5) * 4.0 : 0;
            const jitterZ = i >= spawnSlots.length ? (Math.random() - 0.5) * 3.0 : 0;
            const inst = createBotInstance(i, slot.x + jitterX, slot.z + jitterZ, customList[i]);
            if (typeof slot.yaw === 'number') inst.yaw = slot.yaw;
            bots.push(inst);
        }
        return;
    }

    const total = Math.max(1, Math.min(10, botConfig.count));
    for (let i = 0; i < total; i++) {
        const slot = spawnSlots[i % spawnSlots.length];
        const tpl = pool[i % pool.length];
        const inst = createBotInstance(i, slot.x, slot.z, tpl);
        if (typeof slot.yaw === 'number') inst.yaw = slot.yaw;
        bots.push(inst);
    }
}

/**
 * Reposiciona e revive um bot individual em um slot de spawn (usado em modos com respawn).
 * @param {number} botIndex - Indice do bot em `bots`.
 */
function respawnSingleBot(botIndex) {
    if (!Array.isArray(bots) || botIndex < 0 || botIndex >= bots.length) return;
    const oldBot = bots[botIndex];
    const team = (oldBot && oldBot.team) || 'red';
    const spawnSlots = (typeof getMapSpawns === 'function') ? getMapSpawns(team) : BOT_SPAWN_SLOTS;
    const slot = spawnSlots[botIndex % spawnSlots.length];
    const pool = getEnemyTemplatesPool();
    const tpl = (typeof GameData !== 'undefined' && oldBot && oldBot.templateId)
        ? (GameData.getEnemyById(oldBot.templateId) || pool[botIndex % pool.length])
        : pool[botIndex % pool.length];
    const inst = createBotInstance(botIndex, slot.x, slot.z, tpl);
    if (typeof slot.yaw === 'number') inst.yaw = slot.yaw;
    bots[botIndex] = inst;
}
/**
 * Conta quantos bots inimigos (de time diferente do jogador) ainda estao vivos.
 * @returns {number} Quantidade de bots inimigos vivos.
 */
function getAliveBotsCount() {
    const playerTeam = (typeof player !== 'undefined' && player.team) ? player.team : 'blue';
    let alive = 0;
    for (let i = 0; i < bots.length; i++) {
        if (bots[i].alive && bots[i].team !== playerTeam) alive++;
    }
    return alive;
}

/**
 * Seleciona o combatente inimigo vivo mais proximo para o bot `b`.
 * Suporta tanto jogador quanto bots de times opostos.
 * @param {Object} b - Instancia do bot.
 * @returns {Object|null} Alvo mais proximo ou `null`.
 */
function findNearestEnemyTarget(b) {
    let best = null;
    let bestDistSq = Infinity;
    const bTeam = b.team || 'red';

    if (typeof player !== 'undefined' && player && player.alive && (player.team || 'blue') !== bTeam) {
        const dx = player.x - b.x;
        const dz = player.z - b.z;
        bestDistSq = dx * dx + dz * dz;
        best = player;
    }

    for (let i = 0; i < bots.length; i++) {
        const other = bots[i];
        if (other === b || !other.alive || (other.team || 'red') === bTeam) continue;
        const dx = other.x - b.x;
        const dz = other.z - b.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = other;
        }
    }
    return best;
}

/**
 * Define um ponto de objetivo abstrato (ex.: bandeira, zona de captura) para o bot navegar
 * quando nao estiver em combate direto.
 * @param {Object} b - Instancia do bot.
 * @param {number} x - Coordenada X do objetivo.
 * @param {number} z - Coordenada Z do objetivo.
 */
function setBotObjective(b, x, z) {
    if (!b) return;
    b.objectivePos = { x: Number(x) || 0, z: Number(z) || 0 };
}

/**
 * Remove o objetivo abstrato do bot, retornando a patrulha padrao.
 * @param {Object} b - Instancia do bot.
 */
function clearBotObjective(b) {
    if (!b) return;
    b.objectivePos = null;
}
/**
• Interpola dois angulos em radianos pelo menor arco (-PI a +PI).
• @param {number} current - Angulo atual.
• @param {number} target - Angulo desejado.
• @param {number} t - Fator de interpolacao (0.0 a 1.0).
• @returns {number} Angulo interpolado.
*/
function lerpAngle(current, target, t) {
    let diff = target - current;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    return current + diff * t;
}
/**
• Limita uma coordenada para permanecer dentro dos limites seguros da arena.
• @param {number} val - Coordenada X ou Z.
• @returns {number} Coordenada restrita.
*/
function clampArenaCoord(val) {
    const limit = ARENA_HALF - 1.2;
    if (val > limit) return limit;
    if (val < -limit) return -limit;
    return val;
}
/**
• Sincroniza as posicoes e dimensoes das hitboxes (cabeca e tronco) de um bot.
• @param {Object} b - Instancia do bot.
*/
function updateBotHitboxes(b) {
    if (!b && bots.length > 0) b = bots[0];
    if (!b || !b.hitboxes) return;
    const weaponDmg = getEquippedWeaponDamages();
    const sW = b.scaleW || 1.0;
    const sH = b.scaleH || 1.0; const head = b.hitboxes[0];
    const body = b.hitboxes[1]; head.damage = weaponDmg.head;
    head.x = b.x;
    head.y = b.y + 1.58 * sH;
    head.z = b.z;
    head.w = 0.34 * sW;
    head.h = 0.34 * sH;
    head.d = 0.34 * sW; body.damage = weaponDmg.body;
    body.x = b.x;
    body.y = b.y + 0.72 * sH;
    body.z = b.z;
    body.w = 0.62 * sW;
    body.h = 1.38 * sH;
    body.d = 0.42 * sW;
}
/**
• Seleciona um novo ponto de patrulha distante e desobstruido para o bot.
• @param {Object} [b] - Instancia do bot (se omitido, atualiza todos).
*/
function pickNextPatrolPoint(b) {
    if (!b) {
        if (!Array.isArray(bots) || bots.length === 0) {
            spawnAllBots();
            return;
        }
        for (let i = 0; i < bots.length; i++) {
            pickNextPatrolPoint(bots[i]);
        }
        return;
    } let chosen = PATROL_WAYPOINTS[0];
    for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = PATROL_WAYPOINTS[Math.floor(Math.random() * PATROL_WAYPOINTS.length)];
        if (Math.hypot(candidate.x - b.x, candidate.z - b.z) > 7.5 &&
            !checkCollision(candidate.x, 0, candidate.z, b.radius + 0.1, b.height)) {
            chosen = candidate;
            break;
        }
    }
    b.patrolX = chosen.x;
    b.patrolZ = chosen.z;
}
/**
• Calcula uma rota de flanqueamento contornando coberturas quando o bot perde contato visual.
• @param {Object} b - Instancia do bot.
*/
function planFlankAroundCover(b) {
    const diffCfg = BOT_DIFFICULTIES[botConfig.difficulty] || BOT_DIFFICULTIES.medium; const predX = clampArenaCoord(b.lastKnownX + b.lastKnownVx * 0.45);
    const predZ = clampArenaCoord(b.lastKnownZ + b.lastKnownVz * 0.45); const tx = predX - b.x;
    const tz = predZ - b.z;
    const dist = Math.hypot(tx, tz); if (dist < 1.5 || Math.random() > diffCfg.flankIQ) {
        b.flankX = predX;
        b.flankZ = predZ;
        b.hasFlankGoal = true;
        b.searchPhase = 0;
        return;
    } const dx = tx / dist;
    const dz = tz / dist; let blockingBox = null;
    let closestBoxDist = dist; for (let i = 6; i < mapBoxes.length; i++) {
        const box = mapBoxes[i];
        if (intersectRayAABB(b.x, 1.2, b.z, dx, 0, dz, box, TEMP_HIT)) {
            if (closestBoxDist > TEMP_HIT.distance) {
                closestBoxDist = TEMP_HIT.distance;
                blockingBox = box;
            }
        }
    } if (blockingBox !== null) {
        const perpX = -dz;
        const perpZ = dx;
        const sideOffset = Math.max(blockingBox.w, blockingBox.d) * 0.5 + 1.65; const velSide = b.lastKnownVx * perpX + b.lastKnownVz * perpZ;
        const preferredSign = Math.abs(velSide) > 0.8 ? (velSide > 0 ? 1 : -1) : b.strafeDir; const cand1X = clampArenaCoord(blockingBox.x + perpX * sideOffset * preferredSign);
        const cand1Z = clampArenaCoord(blockingBox.z + perpZ * sideOffset * preferredSign); const cand2X = clampArenaCoord(blockingBox.x - perpX * sideOffset * preferredSign);
        const cand2Z = clampArenaCoord(blockingBox.z - perpZ * sideOffset * preferredSign); if (!checkCollision(cand1X, 0, cand1Z, b.radius + 0.15, b.height)) {
            b.flankX = cand1X;
            b.flankZ = cand1Z;
        } else if (!checkCollision(cand2X, 0, cand2Z, b.radius + 0.15, b.height)) {
            b.flankX = cand2X;
            b.flankZ = cand2Z;
        } else {
            b.flankX = predX;
            b.flankZ = predZ;
        }
    } else {
        b.flankX = predX;
        b.flankZ = predZ;
    } b.hasFlankGoal = true;
    b.searchPhase = 0;
}
/**
• Alerta todos os bots dentro de um raio sonoro (disparos ou passos em corrida).
• @param {number} nx - Coordenada X da fonte sonora.
• @param {number} nz - Coordenada Z da fonte sonora.
• @param {number} range - Raio de propagacao do som em metros.
*/
function alertAllBotsNoise(nx, nz, range, sourceTeam = 'blue') {
    const diffCfg = BOT_DIFFICULTIES[botConfig.difficulty] || BOT_DIFFICULTIES.medium;
    for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (!b.alive || b.canSeePlayer || (b.team || 'red') === sourceTeam) continue;
        const dist = Math.hypot(nx - b.x, nz - b.z);
        if (dist <= range) {
            b.lastKnownX = nx;
            b.lastKnownZ = nz;
            b.lastKnownVx = 0;
            b.lastKnownVz = 0;
            b.memoryTimer = diffCfg.memoryDuration;
            b.searchTimer = 3.5;
            planFlankAroundCover(b);
            if (b.state === 'PATROL') {
                b.state = 'SEARCH';
            }
        }
    }
}
/**
• Alias de compatibilidade para alerta sonoro.
• @param {number} nx - Coordenada X.
• @param {number} nz - Coordenada Z.
• @param {number} range - Raio de alcance.
*/
function alertBotNoise(nx, nz, range) {
    alertAllBotsNoise(nx, nz, range);
}
/**
• Comunica a posicao do jogador para aliados proximos quando um bot entra em combate.
• @param {Object} sourceBot - Bot que avistou o jogador.
• @param {number} px - Coordenada X do jogador.
• @param {number} pz - Coordenada Z do jogador.
*/
function alertSquadCombat(sourceBot, px, pz) {
    const diffCfg = BOT_DIFFICULTIES[botConfig.difficulty] || BOT_DIFFICULTIES.medium;
    const srcTeam = sourceBot.team || 'red';
    for (let i = 0; i < bots.length; i++) {
        const ally = bots[i];
        if (ally === sourceBot || !ally.alive || ally.canSeePlayer || (ally.team || 'red') !== srcTeam) continue;
        const dist = Math.hypot(ally.x - sourceBot.x, ally.z - sourceBot.z);
        if (dist <= 26.0) {
            ally.lastKnownX = px;
            ally.lastKnownZ = pz;
            ally.memoryTimer = diffCfg.memoryDuration;
            ally.searchTimer = 4.0;
            planFlankAroundCover(ally);
            ally.state = 'SEARCH';
        }
    }
}
/**
• Avalia se o bot enxerga o jogador (cone de visao + linha de visao livre).
• @param {Object} b - Instancia do bot.
• @param {Object} diffCfg - Parametros da dificuldade ativa.
• @returns {boolean} true se o jogador estiver visivel.
*/
function checkBotVision(b, diffCfg, target) {
    const tgt = target || player;
    if (!tgt || !tgt.alive) return false;
    const sH = b.scaleH || 1.0;
    const bex = b.x, bey = b.y + 1.55 * sH, bez = b.z;
    const tgtEye = Number.isFinite(tgt.eyeHeight) ? tgt.eyeHeight : (tgt.height * 0.86);
    const px = tgt.x, py = tgt.y + tgtEye - 0.15, pz = tgt.z;
    const dx = px - bex;
    const dz = pz - bez;
    const horizDist = Math.hypot(dx, dz);
    if (horizDist < 0.1) return true;
    // Zumbis melee possuem percepcao/faro em 360 graus dentro de 30m
    if (b.aiType === 'melee_rush') {
        if (horizDist <= 30.0) return hasLineOfSight(bex, bey, bez, px, py, pz);
    }
    const dirX = dx / horizDist;
    const dirZ = dz / horizDist;
    const lookX = -Math.sin(b.yaw);
    const lookZ = -Math.cos(b.yaw);
    const dot = lookX * dirX + lookZ * dirZ;
    const effectiveFov = b.memoryTimer > 0 ? Math.min(diffCfg.fovCos, 0.15) : diffCfg.fovCos;
    if (dot < effectiveFov) return false;
    return hasLineOfSight(bex, bey, bez, px, py, pz);
}
/**
 * Seleciona a cobertura alta mais proxima que bloqueie a linha de visao do alvo.
 * @param {Object} b - Instancia do bot.
 * @param {Object} [target] - Alvo atual do bot.
 */
function findTacticalCover(b, target) {
    const tgt = target || b.targetEntity || player;
    const tgtEye = Number.isFinite(tgt.eyeHeight) ? tgt.eyeHeight : (tgt.height * 0.86);
    const limit = ARENA_HALF - 3.5;
    let bestScore = Infinity;
    let bestX = b.x;
    let bestZ = b.z;
    for (let i = 6; i < mapBoxes.length; i++) {
        const box = mapBoxes[i];
        if (box.h < 2.2) continue;
        const vx = box.x - tgt.x;
        const vz = box.z - tgt.z;
        const vLen = Math.hypot(vx, vz) || 1;
        const offset = Math.max(box.w, box.d) * 0.5 + 1.35;
        const cx = box.x + (vx / vLen) * offset;
        const cz = box.z + (vz / vLen) * offset;
        if (Math.abs(cx) > limit || Math.abs(cz) > limit) continue;
        if (checkCollision(cx, 0, cz, b.radius + 0.15, b.height)) continue;
        const isHidden = !hasLineOfSight(cx, 1.5, cz, tgt.x, tgt.y + tgtEye, tgt.z);
        const distBot = Math.hypot(cx - b.x, cz - b.z);
        const score = distBot + (isHidden ? 0 : 25);
        if (score < bestScore) {
            bestScore = score;
            bestX = cx;
            bestZ = cz;
        }
    }
    b.coverX = bestX;
    b.coverZ = bestZ;
}
/**
• Lanca um raio sensor expandido pelo raio do bot para antecipar colisoes com obstaculos.
• @param {Object} b - Instancia do bot.
• @param {number} ox - Origem X.
• @param {number} oz - Origem Z.
• @param {number} dirX - Direcao X.
• @param {number} dirZ - Direcao Z.
• @param {number} maxDist - Alcance maximo do sensor.
• @returns {number} Distancia ate o obstaculo mais proximo.
*/
function castExpandedWhisker(b, ox, oz, dirX, dirZ, maxDist) {
    let minHit = maxDist;
    const pad = (b.radius + 0.25) * 2.0;
    for (let i = 2; i < mapBoxes.length; i++) {
        const box = mapBoxes[i];
        EXPANDED_BOX.x = box.x;
        EXPANDED_BOX.y = box.y;
        EXPANDED_BOX.z = box.z;
        EXPANDED_BOX.w = box.w + pad;
        EXPANDED_BOX.h = box.h;
        EXPANDED_BOX.d = box.d + pad;
        if (intersectRayAABB(ox, 0.8, oz, dirX, 0, dirZ, EXPANDED_BOX, TEMP_HIT)) {
            if (TEMP_HIT.distance < minHit) {
                minHit = TEMP_HIT.distance;
            }
        }
    }
    return minHit;
}
/**
• Calcula vetor de desvio lateral usando 3 sensores frontais (whiskers).
• @param {Object} b - Instancia do bot.
• @param {number} dirX - Direcao desejada X.
• @param {number} dirZ - Direcao desejada Z.
• @param {Float32Array} outVec - Buffer de saida [steerX, steerZ].
*/
function computeAvoidanceSteering(b, dirX, dirZ, outVec) {
    outVec.fill(0);
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.01) return;
    const fx = dirX / len;
    const fz = dirZ / len;
    const rx = -fz;
    const rz = fx;
    const feelerDist = 2.2;
    const angle = 0.62;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const dCenter = castExpandedWhisker(b, b.x, b.z, fx, fz, feelerDist);
    const leftX = fx * cosA - fz * sinA;
    const leftZ = fx * sinA + fz * cosA;
    const dLeft = castExpandedWhisker(b, b.x, b.z, leftX, leftZ, feelerDist * 0.9);
    const rightX = fx * cosA + fz * sinA;
    const rightZ = -fx * sinA + fz * cosA;
    const dRight = castExpandedWhisker(b, b.x, b.z, rightX, rightZ, feelerDist * 0.9);
    if (dCenter < feelerDist || dLeft < feelerDist * 0.9 || dRight < feelerDist * 0.9) {
        if (b.avoidLockTimer <= 0) {
            b.strafeDir = dLeft > dRight ? -1 : 1;
            b.avoidLockTimer = 0.65;
        }
        const urgency = 1.0 - (Math.min(dCenter, dLeft, dRight) / feelerDist);
        const force = 1.1 + urgency * 1.8;
        outVec[0] = rx * b.strafeDir * force;
        outVec[1] = rz * b.strafeDir * force;
    }
}
/**
• Atualiza a logica de decisao, movimentacao, fisica, animacao e ataque de um bot.
• @param {Object} b - Instancia do bot.
• @param {number} dt - Passo de tempo fixo em segundos.
*/
function updateSingleBot(b, dt) {
    if (!b.alive) return;
    const diffCfg = BOT_DIFFICULTIES[botConfig.difficulty] || BOT_DIFFICULTIES.medium;
    const isMelee = b.aiType === 'melee_rush';
    const moveSpeed = b.speed || diffCfg.speed;
    const patrolSpeed = b.patrolSpeed || diffCfg.patrolSpeed; if (b.flashTimer > 0) b.flashTimer -= dt;
    if (b.fireTimer > 0) b.fireTimer -= dt;
    if (b.repathTimer > 0) b.repathTimer -= dt;
    if (b.muzzleFlash > 0) b.muzzleFlash -= dt;
    if (b.avoidLockTimer > 0) b.avoidLockTimer -= dt;
    b.recoilKick += (0 - b.recoilKick) * Math.min(1, dt * 16);
    b.idleTime += dt;
    const tgt = findNearestEnemyTarget(b);
    b.targetEntity = tgt;
    const seesNow = tgt ? checkBotVision(b, diffCfg, tgt) : false;
    b.canSeePlayer = seesNow;
    if (seesNow && tgt) {
        b.lastKnownX = tgt.x;
        b.lastKnownZ = tgt.z;
        b.lastKnownVx = tgt.vx || 0;
        b.lastKnownVz = tgt.vz || 0;
        b.memoryTimer = diffCfg.memoryDuration;
        b.searchTimer = 4.0;
        b.hasFlankGoal = false;
        b.searchPhase = 0;
        if (!b.wasSeeingPlayer) {
            alertSquadCombat(b, tgt.x, tgt.z);
        }
    } else {
        if (b.wasSeeingPlayer && b.memoryTimer > 0) {
            planFlankAroundCover(b);
        }
        if (b.memoryTimer > 0) {
            b.memoryTimer -= dt;
        }
    }
    b.wasSeeingPlayer = seesNow;
    if (!isMelee && b.hp <= 35 && seesNow && tgt) {
        if (b.state !== 'RETREAT' || b.repathTimer <= 0) {
            b.state = 'RETREAT';
            findTacticalCover(b, tgt);
            b.repathTimer = 1.2;
        }
    } else if (seesNow && tgt) {
        b.state = 'ENGAGE';
    } else if (b.memoryTimer > 0) {
        b.state = 'SEARCH';
    } else {
        if (b.state !== 'PATROL') {
            b.state = 'PATROL';
            pickNextPatrolPoint(b);
        }
    }
    b.strafeTimer -= dt;
    if (b.strafeTimer <= 0 && b.avoidLockTimer <= 0) {
        b.strafeDir *= -1;
        b.strafeTimer = 0.9 + Math.random() * 1.1;
    }
    let wishX = 0;
    let wishZ = 0;
    let desiredSpeed = moveSpeed;
    let targetYaw = b.yaw;
    let targetHeadPitch = 0;
    if (b.state === 'ENGAGE' && tgt) {
        const dx = tgt.x - b.x;
        const dz = tgt.z - b.z;
        const distToTarget = Math.hypot(dx, dz);
        targetYaw = Math.atan2(-dx, -dz);
        const tgtEye = Number.isFinite(tgt.eyeHeight) ? tgt.eyeHeight : (tgt.height * 0.86);
        const dyHead = (tgt.y + tgtEye) - (b.y + 1.55 * (b.scaleH || 1.0));
        targetHeadPitch = Math.atan2(dyHead, Math.max(0.5, distToTarget));
        const forwardX = -Math.sin(b.yaw);
        const forwardZ = -Math.cos(b.yaw);
        const rightX = Math.cos(b.yaw);
        const rightZ = -Math.sin(b.yaw);
        if (isMelee) {
            if (distToTarget > b.attackRange * 0.75) {
                wishX = forwardX + rightX * b.strafeDir * 0.18;
                wishZ = forwardZ + rightZ * b.strafeDir * 0.18;
            } else {
                desiredSpeed = 0;
            }
        } else {
            wishX = rightX * b.strafeDir;
            wishZ = rightZ * b.strafeDir;
            if (distToTarget > 17) {
                wishX += forwardX * 0.65;
                wishZ += forwardZ * 0.65;
            } else if (distToTarget < 7) {
                wishX -= forwardX * 0.65;
                wishZ -= forwardZ * 0.65;
            }
        }
    } else if (b.state === 'RETREAT') {
        const toCoverX = b.coverX - b.x;
        const toCoverZ = b.coverZ - b.z;
        const distCover = Math.hypot(toCoverX, toCoverZ);
        if (distCover > 0.6) {
            wishX = toCoverX / distCover;
            wishZ = toCoverZ / distCover;
            targetYaw = Math.atan2(-wishX, -wishZ);
        } else {
            desiredSpeed = 0;
            targetYaw = Math.atan2(-(b.lastKnownX - b.x), -(b.lastKnownZ - b.z));
        }
    } else if (b.state === 'SEARCH') {
        const goalX = (b.searchPhase === 0 && b.hasFlankGoal) ? b.flankX : b.lastKnownX;
        const goalZ = (b.searchPhase === 0 && b.hasFlankGoal) ? b.flankZ : b.lastKnownZ;
        const toGoalX = goalX - b.x;
        const toGoalZ = goalZ - b.z;
        const distGoal = Math.hypot(toGoalX, toGoalZ);
        if (b.searchPhase === 0) {
            if (distGoal > 1.1) {
                wishX = toGoalX / distGoal;
                wishZ = toGoalZ / distGoal;
                const aimX = b.lastKnownX - b.x;
                const aimZ = b.lastKnownZ - b.z;
                targetYaw = Math.atan2(-aimX, -aimZ);
            } else {
                b.searchPhase = 1;
            }
        } else if (b.searchPhase === 1) {
            if (distGoal > 1.2) {
                wishX = toGoalX / distGoal;
                wishZ = toGoalZ / distGoal;
                targetYaw = Math.atan2(-wishX, -wishZ);
            } else {
                b.searchPhase = 2;
            }
        } else {
            desiredSpeed = patrolSpeed * 0.45;
            b.scanPhase += dt * 3.8;
            const perpX = -Math.cos(b.yaw);
            const perpZ = Math.sin(b.yaw);
            wishX = perpX * Math.sin(b.scanPhase * 0.6);
            wishZ = perpZ * Math.sin(b.scanPhase * 0.6);
            const baseYaw = Math.atan2(-(b.lastKnownX - b.x), -(b.lastKnownZ - b.z));
            targetYaw = baseYaw + Math.sin(b.scanPhase) * 1.35;
            b.searchTimer -= dt;
            if (b.searchTimer <= 0) {
                b.memoryTimer = 0;
                b.state = 'PATROL';
                pickNextPatrolPoint(b);
            }
        }
    } else {
        desiredSpeed = patrolSpeed;
        const hasObj = b.objectivePos !== null && b.objectivePos !== undefined;
        const goalX = hasObj ? b.objectivePos.x : b.patrolX;
        const goalZ = hasObj ? b.objectivePos.z : b.patrolZ;
        const toPatrolX = goalX - b.x;
        const toPatrolZ = goalZ - b.z;
        const distPatrol = Math.hypot(toPatrolX, toPatrolZ);
        if (distPatrol > 1.3) {
            wishX = toPatrolX / distPatrol;
            wishZ = toPatrolZ / distPatrol;
            b.scanPhase += dt * 1.6;
            targetYaw = Math.atan2(-wishX, -wishZ) + Math.sin(b.scanPhase) * 0.35;
        } else {
            desiredSpeed = 0;
            b.patrolWaitTimer += dt;
            b.scanPhase += dt * 2.5;
            targetYaw = b.yaw + dt * 1.4;
            if (!hasObj && b.patrolWaitTimer >= 1.0) {
                b.patrolWaitTimer = 0;
                pickNextPatrolPoint(b);
            }
        }
    } if (desiredSpeed > 0.1 && (wishX !== 0 || wishZ !== 0)) {
        computeAvoidanceSteering(b, wishX, wishZ, WHISKER_VECTOR);
        wishX += WHISKER_VECTOR[0];
        wishZ += WHISKER_VECTOR[1];
    } for (let i = 0; i < bots.length; i++) {
        const other = bots[i];
        if (other === b || !other.alive) continue;
        const sepX = b.x - other.x;
        const sepZ = b.z - other.z;
        const sepDist = Math.hypot(sepX, sepZ);
        const minSep = 1.6 + ((b.scaleW || 1.0) * 0.5);
        if (sepDist < minSep && sepDist > 0.001) {
            const push = (minSep - sepDist) * 1.4;
            wishX += (sepX / sepDist) * push;
            wishZ += (sepZ / sepDist) * push;
            if (desiredSpeed < 0.2) desiredSpeed = patrolSpeed * 0.6;
        }
    } b.yaw = lerpAngle(b.yaw, targetYaw, Math.min(1, dt * 10.5));
    b.headPitch += (targetHeadPitch - b.headPitch) * Math.min(1, dt * 10); const wLen = Math.hypot(wishX, wishZ);
    let moveDirX = 0;
    let moveDirZ = 0;
    if (wLen > 0) {
        moveDirX = wishX / wLen;
        moveDirZ = wishZ / wLen;
        wishX = moveDirX * desiredSpeed;
        wishZ = moveDirZ * desiredSpeed;
    } const accelRate = Math.min(1, dt * 9.5);
    b.vx += (wishX - b.vx) * accelRate;
    b.vz += (wishZ - b.vz) * accelRate;
    b.vy -= 22.0 * dt;
    const hitWall = moveEntityWithCollision(b, dt);

    if (b.lastImpactVy > 0 && typeof computeFallDamage === 'function') {
        const fallDmg = computeFallDamage(b.lastImpactVy);
        if (fallDmg > 0) {
            b.hp -= fallDmg;
            b.flashTimer = 0.08;
            if (b.hp <= 0 && b.alive) {
                b.alive = false;
                spawnShatter(b.x, b.y + 1.0, b.z, 35);
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('entity:killed', { killer: null, victim: b, isHeadshot: false, cause: 'fall' });
                }
                return;
            }
        }
    }

    // Pulo automatico sobre coberturas baixas (coverLow) ou contorno anti-travamento
    if (hitWall && desiredSpeed > 0.5) {
        const aheadX = b.x + moveDirX * (b.radius + 0.55);
        const aheadZ = b.z + moveDirZ * (b.radius + 0.55);
        const blockedLow = checkCollision(aheadX, b.y + 0.1, aheadZ, b.radius * 0.8, 0.8);
        const clearAbove = !checkCollision(aheadX, b.y + 1.45, aheadZ, b.radius * 0.8, 1.2); if (b.isGrounded && blockedLow && clearAbove) {
            b.vy = 8.2;
            b.isGrounded = false;
            b.stuckTimer = 0;
        } else {
            b.stuckTimer += dt;
            if (b.stuckTimer > 0.35) {
                b.stuckTimer = 0;
                b.strafeDir *= -1;
                b.avoidLockTimer = 0.75;
                if (b.state === 'PATROL') {
                    pickNextPatrolPoint(b);
                } else if (b.state === 'SEARCH') {
                    if (b.searchPhase === 0) b.searchPhase = 1;
                    else b.searchPhase = 2;
                }
            }
        }
    } else {
        b.stuckTimer = 0;
    } const currentSpeed = Math.hypot(b.vx, b.vz);
    const speedRatio = Math.min(1.0, currentSpeed / Math.max(0.1, moveSpeed));
    if (b.isGrounded && currentSpeed > 0.45) {
        b.stepTimer -= dt;
        if (b.stepTimer <= 0) {
            b.stepTimer = Math.max(isMelee ? 0.30 : 0.34, (isMelee ? 2.5 : 3.0) / currentSpeed);
            if (typeof AudioEngine !== 'undefined' && AudioEngine.playFootstep) {
                const distance = Math.hypot(player.x - b.x, player.z - b.z);
                const hearing = Math.max(0, 1 - distance / (isMelee ? 26 : 22));
                if (hearing > 0) AudioEngine.playFootstep((isMelee ? 0.18 : 0.11) * hearing, isMelee);
            }
        }
    } else {
        b.stepTimer = 0.08;
    }
    if (currentSpeed > 0.25) {
        b.walkCycle += dt * (4.5 + speedRatio * 9.5);
    }
    b.moveBlend += (speedRatio - b.moveBlend) * Math.min(1, dt * 10); const inCombatAlert = (seesNow || b.state === 'SEARCH') && !match.roundOver;
    const targetAim = inCombatAlert ? 1.0 : 0.0;
    b.aimBlend += (targetAim - b.aimBlend) * Math.min(1, dt * 8); const forwardX = -Math.sin(b.yaw);
    const forwardZ = -Math.cos(b.yaw);
    const rightX = Math.cos(b.yaw);
    const rightZ = -Math.sin(b.yaw);
    const localForwardSpeed = (b.vx * forwardX + b.vz * forwardZ) / Math.max(0.1, moveSpeed);
    const localRightSpeed = (b.vx * rightX + b.vz * rightZ) / Math.max(0.1, moveSpeed);
    const targetLeanX = -localForwardSpeed * 0.14;
    const targetLeanZ = -localRightSpeed * 0.18;
    b.leanX += (targetLeanX - b.leanX) * Math.min(1, dt * 8);
    b.leanZ += (targetLeanZ - b.leanZ) * Math.min(1, dt * 8);// Ataque do Inimigo (Corpo-a-corpo para melee_rush OU Disparo para ranged_tactical)
    if (seesNow && !match.roundOver && tgt && tgt.alive) {
        const distToTarget = Math.hypot(tgt.x - b.x, tgt.z - b.z);
        b.reactionTimer -= dt;
        if (isMelee) {
            if (distToTarget <= b.attackRange && b.fireTimer <= 0) {
                b.fireTimer = b.attackCooldown || 0.75;
                b.recoilKick = 0.14;
                tgt.hp -= b.damageBody;
                if (tgt === player) {
                    if (typeof AudioEngine !== 'undefined' && AudioEngine.playHurt) AudioEngine.playHurt();
                    triggerHurtEffect();
                    updateHUD();
                } else {
                    tgt.flashTimer = 0.08;
                    spawnShatter(tgt.x, tgt.y + 1.0, tgt.z, 6);
                }
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('entity:damaged', { attacker: b, victim: tgt, damage: b.damageBody, isHeadshot: false, cause: 'melee' });
                }
                if (tgt.hp <= 0 && tgt.alive) {
                    tgt.alive = false;
                    if (tgt !== player) spawnShatter(tgt.x, tgt.y + 1.0, tgt.z, 35);
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('entity:killed', { killer: b, victim: tgt, isHeadshot: false, cause: 'melee' });
                    }
                    if (tgt === player && typeof RulesetRunner === 'undefined' && typeof endRound === 'function') {
                        endRound(false, 'ELIMINADO POR ' + b.name.toUpperCase());
                    }
                }
            }
        } else if (distToTarget <= b.attackRange && b.reactionTimer <= 0 && b.fireTimer <= 0) {
            fireBotWeapon(b, diffCfg, forwardX, forwardZ, rightX, rightZ, tgt);
        }
    } else {
        b.reactionTimer = b.memoryTimer > 0 ? diffCfg.reactionTime * 0.55 : diffCfg.reactionTime;
    }
}

/**
 * Executa o disparo balistico real (Raycast AABB contra mapa e hitboxes do alvo)
 * de um bot `ranged_tactical`, respeitando coberturas parciais e cor do tracador.
 * @param {Object} b - Instancia do bot atirador.
 * @param {Object} diffCfg - Configuracao da dificuldade ativa.
 * @param {number} forwardX - Componente X do vetor frontal do bot.
 * @param {number} forwardZ - Componente Z do vetor frontal do bot.
 * @param {number} rightX - Componente X do vetor lateral direito do bot.
 * @param {number} rightZ - Componente Z do vetor lateral direito do bot.
 * @param {Object} [target] - Entidade alvo (padrao: `b.targetEntity || player`).
 */
function fireBotWeapon(b, diffCfg, forwardX, forwardZ, rightX, rightZ, target) {
    const tgt = target || b.targetEntity || player;
    if (!tgt || !tgt.alive) return;

    b.fireTimer = b.attackCooldown || diffCfg.fireRate;
    b.recoilKick = 0.08;
    b.muzzleFlash = 0.045;
    AudioEngine.playShoot(0.16, 0.9);

    const sW = b.scaleW || 1.0;
    const sH = b.scaleH || 1.0;
    const rayOx = b.x;
    const rayOy = b.y + 1.50 * sH;
    const rayOz = b.z;

    // Atualiza hitboxes reais do alvo (respeita agachamento e cobertura parcial)
    const tgtHeight = tgt.height || 1.8;
    const tgtRadius = tgt.radius || 0.45;
    const tgtEye = Number.isFinite(tgt.eyeHeight) ? tgt.eyeHeight : (tgtHeight * 0.86);
    const bodyH = tgtHeight * 0.74;
    const headH = tgtHeight * 0.26;
    PLAYER_BODY_BOX.x = tgt.x;
    PLAYER_BODY_BOX.y = tgt.y + bodyH * 0.5;
    PLAYER_BODY_BOX.z = tgt.z;
    PLAYER_BODY_BOX.w = tgtRadius * 1.55;
    PLAYER_BODY_BOX.h = bodyH;
    PLAYER_BODY_BOX.d = tgtRadius * 1.55;

    PLAYER_HEAD_BOX.x = tgt.x;
    PLAYER_HEAD_BOX.y = tgt.y + bodyH + headH * 0.5;
    PLAYER_HEAD_BOX.z = tgt.z;
    PLAYER_HEAD_BOX.w = 0.40;
    PLAYER_HEAD_BOX.h = headH;
    PLAYER_HEAD_BOX.d = 0.40;

    // Escolhe o alvo visivel: se o tronco estiver atras de cobertura baixa, mira na cabeca exposta
    const chestY = tgt.y + tgtHeight * 0.58;
    const headY = PLAYER_HEAD_BOX.y;
    const canSeeChest = hasLineOfSight(rayOx, rayOy, rayOz, tgt.x, chestY, tgt.z);
    const canSeeHead = hasLineOfSight(rayOx, rayOy, rayOz, tgt.x, headY, tgt.z);

    let targetY = tgt.y + tgtEye - 0.15;
    if (!canSeeChest && canSeeHead) {
        targetY = headY;
    } else if (canSeeChest) {
        targetY = (canSeeHead && Math.random() < diffCfg.headshotChance) ? headY : chestY;
    }

    const rawDx = tgt.x - rayOx;
    const rawDy = targetY - rayOy;
    const rawDz = tgt.z - rayOz;
    const horizDist = Math.hypot(rawDx, rawDz) || 0.001;

    const aimYaw = Math.atan2(-rawDx, -rawDz);
    const aimPitch = Math.atan2(rawDy, horizDist);

    const crowdPenalty = Math.max(0, bots.length - 1) * 0.006;
    const tgtSpeed = Math.hypot(tgt.vx || 0, tgt.vz || 0);
    const movePenalty = Math.min(0.018, tgtSpeed * 0.002);
    const totalSpread = (diffCfg.aimSpread || 0.058) + crowdPenalty + movePenalty;

    const spreadYaw = (Math.random() - 0.5) * 2 * totalSpread;
    const spreadPitch = (Math.random() - 0.5) * 2 * totalSpread;
    const shotYaw = aimYaw + spreadYaw;
    const shotPitch = Math.max(-1.45, Math.min(1.45, aimPitch + spreadPitch));

    const dirX = -Math.sin(shotYaw) * Math.cos(shotPitch);
    const dirY = Math.sin(shotPitch);
    const dirZ = -Math.cos(shotYaw) * Math.cos(shotPitch);
    const invLen = 1.0 / (Math.hypot(dirX, dirY, dirZ) || 1);
    const rdx = dirX * invLen;
    const rdy = dirY * invLen;
    const rdz = dirZ * invLen;

    // 1. Testa colisao contra paredes e coberturas do mapa
    let hasWallHit = false;
    BOT_WALL_HIT.distance = Infinity;
    for (let i = 0; i < mapBoxes.length; i++) {
        if (intersectRayAABB(rayOx, rayOy, rayOz, rdx, rdy, rdz, mapBoxes[i], TEMP_HIT)) {
            if (TEMP_HIT.distance < BOT_WALL_HIT.distance) {
                BOT_WALL_HIT.distance = TEMP_HIT.distance;
                BOT_WALL_HIT.px = TEMP_HIT.px;
                BOT_WALL_HIT.py = TEMP_HIT.py;
                BOT_WALL_HIT.pz = TEMP_HIT.pz;
                BOT_WALL_HIT.nx = TEMP_HIT.nx;
                BOT_WALL_HIT.ny = TEMP_HIT.ny;
                BOT_WALL_HIT.nz = TEMP_HIT.nz;
                hasWallHit = true;
            }
        }
    }

    // 2. Testa colisao contra as hitboxes do jogador antes de qualquer parede
    let hitPart = null;
    let bestPlayerDist = BOT_WALL_HIT.distance;

    if (intersectRayAABB(rayOx, rayOy, rayOz, rdx, rdy, rdz, PLAYER_HEAD_BOX, TEMP_HIT)) {
        if (TEMP_HIT.distance < bestPlayerDist) {
            bestPlayerDist = TEMP_HIT.distance;
            hitPart = 'head';
        }
    }
    if (intersectRayAABB(rayOx, rayOy, rayOz, rdx, rdy, rdz, PLAYER_BODY_BOX, TEMP_HIT)) {
        if (TEMP_HIT.distance < bestPlayerDist) {
            bestPlayerDist = TEMP_HIT.distance;
            hitPart = 'body';
        }
    }

    const endDist = hitPart !== null ? bestPlayerDist : (hasWallHit ? BOT_WALL_HIT.distance : 80);
    const muzzleForward = Math.min(0.55 * sW, endDist * 0.5);
    const muzzleX = b.x + rightX * (0.22 * sW) + forwardX * muzzleForward;
    const muzzleY = b.y + (1.28 * sH);
    const muzzleZ = b.z + rightZ * (0.22 * sW) + forwardZ * muzzleForward;

    spawnTracer(
        muzzleX, muzzleY, muzzleZ,
        rayOx + rdx * endDist,
        rayOy + rdy * endDist,
        rayOz + rdz * endDist,
        0.018,
        b.mainColor || COLORS.redHot
    );

    if (hitPart !== null) {
        const isHead = hitPart === 'head';
        const dmg = isHead ? b.damageHead : b.damageBody;
        tgt.hp -= dmg;
        if (tgt === player) {
            if (typeof AudioEngine !== 'undefined' && AudioEngine.playHurt) AudioEngine.playHurt();
            triggerHurtEffect();
            updateHUD();
        } else {
            tgt.flashTimer = 0.08;
            spawnShatter(tgt.x, tgt.y + 1.0, tgt.z, isHead ? 14 : 6);
        }
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('entity:damaged', { attacker: b, victim: tgt, damage: dmg, isHeadshot: isHead, cause: 'ranged' });
        }
        if (tgt.hp <= 0 && tgt.alive) {
            tgt.alive = false;
            if (tgt !== player) spawnShatter(tgt.x, tgt.y + 1.0, tgt.z, 35);
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('entity:killed', { killer: b, victim: tgt, isHeadshot: isHead, cause: 'ranged' });
            }
            if (tgt === player && typeof RulesetRunner === 'undefined' && typeof endRound === 'function') {
                endRound(false, isHead ? 'ELIMINADO POR HEADSHOT' : 'VOCE FOI ABATIDO');
            }
        }
    } else if (hasWallHit) {
        spawnImpact(
            BOT_WALL_HIT.px, BOT_WALL_HIT.py, BOT_WALL_HIT.pz,
            BOT_WALL_HIT.nx, BOT_WALL_HIT.ny, BOT_WALL_HIT.nz
        );
    }
}
/**
• Atualiza todos os bots ativos na partida.
• @param {number} dt - Passo de tempo fixo em segundos.
*/
function updateAllBots(dt) {
    if (!isLocked) return;
    if (!Array.isArray(bots) || bots.length === 0) {
        spawnAllBots();
    }
    for (let i = 0; i < bots.length; i++) {
        updateSingleBot(bots[i], dt);
    }
}
/**
• Alias de compatibilidade para atualizacao dos bots.
• @param {number} dt - Passo de tempo fixo em segundos.
*/
function updateBot(dt) {
    updateAllBots(dt);
}
/**
• Renderiza uma subparte hierarquica relativa a uma matriz pai.
• @param {Float32Array} parentMat - Matriz de transformacao pai.
• @param {number} ox - Offset local X.
• @param {number} oy - Offset local Y.
• @param {number} oz - Offset local Z.
• @param {number} sx - Largura da parte.
• @param {number} sy - Altura da parte.
• @param {number} sz - Profundidade da parte.
• @param {Float32Array} color - Cor RGB normalizada.
• @param {boolean} [unlit=false] - Se true, ignora iluminacao e neblina.
*/
function drawChildBox(parentMat, ox, oy, oz, sx, sy, sz, color, unlit = false) {
    Mat4.copy(PART_MAT, parentMat);
    Mat4.translate(PART_MAT, PART_MAT, ox, oy, oz);
    Mat4.scale(PART_MAT, PART_MAT, sx, sy, sz);
    renderer.drawMatrixBox(PART_MAT, color, unlit);
}
/**
• Renderiza o modelo articulado 3D de um unico bot (pernas, torso, cabeca, bracos e arma).
• @param {Object} b - Instancia do bot.
*/
function renderSingleBot(b) {
    if (!b.alive) return;
    const isMelee = b.aiType === 'melee_rush';
    const baseMain = b.mainColor || COLORS.redHot;
    const baseDark = b.darkColor || COLORS.redDark;
    const visorCol = b.visorColor || COLORS.gunDark; const mainColor = b.flashTimer > 0 ? COLORS.whiteFlash : baseMain;
    const darkColor = b.flashTimer > 0 ? COLORS.whiteFlash : baseDark; const strideSin = Math.sin(b.walkCycle);
    const strideCos = Math.cos(b.walkCycle);
    const move = b.moveBlend;
    const aim = b.aimBlend;
    const runBob = Math.abs(strideSin) * 0.065 * move;
    const idleBreath = Math.sin(b.idleTime * 2.6) * 0.015 * (1.0 - move);
    const hipY = 0.76 + runBob + idleBreath; const sW = b.scaleW || 1.0;
    const sH = b.scaleH || 1.0; Mat4.identity(BOT_ROOT_MAT);
    Mat4.translate(BOT_ROOT_MAT, BOT_ROOT_MAT, b.x, b.y, b.z);
    Mat4.rotateY(BOT_ROOT_MAT, BOT_ROOT_MAT, b.yaw);
    Mat4.scale(BOT_ROOT_MAT, BOT_ROOT_MAT, sW, sH, sW); const legAngle = strideSin * 0.58 * move;
    Mat4.copy(JOINT_MAT, BOT_ROOT_MAT);
    Mat4.translate(JOINT_MAT, JOINT_MAT, -0.14, hipY, 0);
    Mat4.rotateX(JOINT_MAT, JOINT_MAT, legAngle);
    drawChildBox(JOINT_MAT, 0, -0.38, 0, 0.17, 0.76, 0.18, darkColor); Mat4.copy(JOINT_MAT, BOT_ROOT_MAT);
    Mat4.translate(JOINT_MAT, JOINT_MAT, 0.14, hipY, 0);
    Mat4.rotateX(JOINT_MAT, JOINT_MAT, -legAngle);
    drawChildBox(JOINT_MAT, 0, -0.38, 0, 0.17, 0.76, 0.18, darkColor); const zombieHunch = isMelee ? 0.18 : 0;
    const torsoTwist = strideCos * 0.09 * move * (1.0 - aim * 0.5);
    Mat4.copy(BOT_TORSO_MAT, BOT_ROOT_MAT);
    Mat4.translate(BOT_TORSO_MAT, BOT_TORSO_MAT, 0, hipY, 0);
    Mat4.rotateX(BOT_TORSO_MAT, BOT_TORSO_MAT, b.leanX - b.recoilKick * 0.5 - zombieHunch);
    Mat4.rotateZ(BOT_TORSO_MAT, BOT_TORSO_MAT, b.leanZ);
    Mat4.rotateY(BOT_TORSO_MAT, BOT_TORSO_MAT, torsoTwist);
    drawChildBox(BOT_TORSO_MAT, 0, 0.32, 0, 0.48, 0.64, 0.26, mainColor); Mat4.copy(JOINT_MAT, BOT_TORSO_MAT);
    Mat4.translate(JOINT_MAT, JOINT_MAT, 0, 0.66, 0);
    Mat4.rotateZ(JOINT_MAT, JOINT_MAT, -b.leanZ * 0.6);
    Mat4.rotateX(JOINT_MAT, JOINT_MAT, b.headPitch * 0.75 - b.leanX * 0.5 + zombieHunch * 0.6);
    drawChildBox(JOINT_MAT, 0, 0.15, 0, 0.28, 0.30, 0.28, mainColor);
    drawChildBox(JOINT_MAT, 0, 0.17, -0.135, 0.20, 0.06, 0.03, visorCol, isMelee); if (isMelee) {
        const zombieSwing = Math.sin(b.walkCycle * 1.1) * 0.16;
        Mat4.copy(JOINT_MAT, BOT_TORSO_MAT);
        Mat4.translate(JOINT_MAT, JOINT_MAT, -0.31, 0.56, 0);
        Mat4.rotateX(JOINT_MAT, JOINT_MAT, 1.35 + zombieSwing - b.recoilKick * 2.5);
        drawChildBox(JOINT_MAT, 0, -0.24, 0, 0.14, 0.54, 0.15, darkColor); Mat4.copy(JOINT_MAT, BOT_TORSO_MAT);
        Mat4.translate(JOINT_MAT, JOINT_MAT, 0.31, 0.56, 0);
        Mat4.rotateX(JOINT_MAT, JOINT_MAT, 1.35 - zombieSwing - b.recoilKick * 2.5);
        drawChildBox(JOINT_MAT, 0, -0.24, 0, 0.14, 0.54, 0.15, darkColor);
    } else {
        const leftArmRunPitch = -legAngle * 0.85;
        const leftArmAimPitch = 0.95 - b.recoilKick * 2.2;
        const leftArmPitch = leftArmRunPitch * (1.0 - aim) + leftArmAimPitch * aim;
        Mat4.copy(JOINT_MAT, BOT_TORSO_MAT);
        Mat4.translate(JOINT_MAT, JOINT_MAT, -0.31, 0.56, 0);
        Mat4.rotateX(JOINT_MAT, JOINT_MAT, leftArmPitch);
        Mat4.rotateY(JOINT_MAT, JOINT_MAT, -0.35 * aim);
        Mat4.rotateZ(JOINT_MAT, JOINT_MAT, 0.08 * (1.0 - aim));
        drawChildBox(JOINT_MAT, 0, -0.24, 0, 0.14, 0.52, 0.15, darkColor); const rightArmRunPitch = legAngle * 0.65 + 0.35;
        const rightArmAimPitch = 1.28 + b.headPitch * 0.6 - b.recoilKick * 2.8;
        const rightArmPitch = rightArmRunPitch * (1.0 - aim) + rightArmAimPitch * aim;
        Mat4.copy(JOINT_MAT, BOT_TORSO_MAT);
        Mat4.translate(JOINT_MAT, JOINT_MAT, 0.31, 0.56, 0);
        Mat4.rotateX(JOINT_MAT, JOINT_MAT, rightArmPitch);
        Mat4.rotateY(JOINT_MAT, JOINT_MAT, 0.12 * aim);
        drawChildBox(JOINT_MAT, 0, -0.24, 0, 0.14, 0.52, 0.15, darkColor); const gunRecoilZ = b.recoilKick * 0.6;
        drawChildBox(JOINT_MAT, -0.05, -0.44 + gunRecoilZ, -0.18, 0.06, 0.56, 0.09, COLORS.gunDark);
        if (b.muzzleFlash > 0) {
            drawChildBox(JOINT_MAT, -0.05, -0.76 + gunRecoilZ, -0.18, 0.11, 0.11, 0.11, COLORS.redHot, true);
        }
    }
}
/**
• Renderiza todos os bots ativos na cena.
*/
function renderAllBots() {
    for (let i = 0; i < bots.length; i++) {
        renderSingleBot(bots[i]);
    }
}
/**
• Alias de compatibilidade para renderizacao dos bots.
*/
function renderBot() {
    renderAllBots();
}
spawnAllBots();
