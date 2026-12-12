// entities.js — IA Tática / Horda, Hitboxes 3D, Renderização WebGL do Bot e Integração com GameData

const BOT_DIFFICULTIES = {
    easy: {
        reactionTime: 0.45,
        aimError: 0.085,
        memoryDuration: 3.0,
        patrolSpeedMult: 0.75,
        combatSpeedMult: 0.80
    },
    medium: {
        reactionTime: 0.26,
        aimError: 0.048,
        memoryDuration: 5.0,
        patrolSpeedMult: 0.85,
        combatSpeedMult: 0.95
    },
    hard: {
        reactionTime: 0.14,
        aimError: 0.022,
        memoryDuration: 7.5,
        patrolSpeedMult: 0.95,
        combatSpeedMult: 1.05
    }
};

const PATROL_WAYPOINTS = [
    { x: -13.0, z: -15.0 },
    { x: 13.0, z: -15.0 },
    { x: -13.5, z: -6.0 },
    { x: 13.5, z: -6.0 },
    { x: -13.5, z: 6.0 },
    { x: 13.5, z: 6.0 },
    { x: 0.0, z: -9.0 },
    { x: 0.0, z: 9.0 },
    { x: -12.0, z: 15.0 },
    { x: 12.0, z: 15.0 }
];

const BOT_MAT = Mat4.create();
const BOT_PART_MAT = Mat4.create();

const bot = {
    x: 0,
    y: 0,
    z: -18,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI,
    headPitch: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    difficulty: 'medium',

    // Atributos carregados do GameData
    templateId: 'tactical_soldier',
    name: 'Soldado Tático',
    aiType: 'ranged_tactical',
    baseSpeed: 6.2,
    radius: 0.45,
    height: 1.8,
    scaleWidth: 1.0,
    scaleHeight: 1.0,
    attackRange: 35.0,
    attackCooldown: 0.17,
    damageBody: 15,
    damageHead: 40,
    scoreReward: 100,
    colorMain: new Float32Array([1.0, 0.1, 0.1]),
    colorDark: new Float32Array([0.75, 0.05, 0.05]),
    colorVisor: new Float32Array([0.08, 0.08, 0.09]),

    // Estados de Física & IA
    isGrounded: false,
    canSeePlayer: false,
    state: 'PATROL',
    patrolTargetX: 0,
    patrolTargetZ: -10,
    lastKnownX: 0,
    lastKnownZ: 0,
    memoryTimer: 0,
    searchTimer: 0,
    repathTimer: 0,
    reactionTimer: 0.26,
    attackTimer: 0,
    strafeDir: 1,
    strafeTimer: 1.2,
    avoidLockTimer: 0,
    avoidDirX: 0,
    avoidDirZ: 0,
    stuckTimer: 0,
    lastCheckX: 0,
    lastCheckZ: -18,

    // Animação Procedural
    walkCycle: 0,
    leanX: 0,
    leanZ: 0,
    recoilKick: 0,
    muzzleFlash: 0,
    flashTimer: 0
};

const botHitboxes = [
    { type: 'body', x: 0, y: 0.65, z: 0, w: 0.65, h: 1.30, d: 0.45, damage: 25 },
    { type: 'head', x: 0, y: 1.55, z: 0, w: 0.42, h: 0.44, d: 0.42, damage: 100 }
];

function applyBotTemplateFromGameData(templateId) {
    if (typeof GameData === 'undefined' || !Array.isArray(GameData.enemies) || GameData.enemies.length === 0) {
        return;
    }

    let tpl = null;
    if (templateId) {
        tpl = GameData.getEnemyById(templateId);
    }
    if (!tpl) {
        const params = new URLSearchParams(window.location.search);
        const mode = params.get('mode') || localStorage.getItem('arena_tatica_mode') || 'duel';
        if (mode === 'horde') {
            const hordePool = GameData.enemies.filter((e) => e.aiType === 'melee_rush');
            const pool = hordePool.length > 0 ? hordePool : GameData.enemies;
            tpl = pool[Math.floor(Math.random() * pool.length)];
        } else {
            tpl = GameData.getEnemyById('tactical_soldier') || GameData.enemies[0];
        }
    }

    if (!tpl) return;

    bot.templateId = tpl.id || 'tactical_soldier';
    bot.name = tpl.name || 'Inimigo';
    bot.aiType = tpl.aiType || 'ranged_tactical';
    bot.maxHp = Number(tpl.hp) || 100;
    bot.hp = bot.maxHp;
    bot.baseSpeed = Number(tpl.speed) || 6.2;

    const sw = tpl.scale && Number(tpl.scale.width) ? Number(tpl.scale.width) : 1.0;
    const sh = tpl.scale && Number(tpl.scale.height) ? Number(tpl.scale.height) : 1.0;
    bot.scaleWidth = sw;
    bot.scaleHeight = sh;
    bot.radius = 0.45 * sw;
    bot.height = 1.8 * sh;

    bot.attackRange = Number(tpl.attackRange) || (bot.aiType === 'melee_rush' ? 1.65 : 35.0);
    bot.attackCooldown = Number(tpl.attackCooldown) || 0.2;
    bot.damageBody = Number(tpl.damageBody) || 15;
    bot.damageHead = Number(tpl.damageHead) || bot.damageBody;
    bot.scoreReward = Number(tpl.scoreReward) || 100;

    if (tpl.colors) {
        if (Array.isArray(tpl.colors.main)) bot.colorMain = new Float32Array(tpl.colors.main);
        if (Array.isArray(tpl.colors.dark)) bot.colorDark = new Float32Array(tpl.colors.dark);
        if (Array.isArray(tpl.colors.visor)) bot.colorVisor = new Float32Array(tpl.colors.visor);
    }
}

function updateBotHitboxes() {
    const sw = bot.scaleWidth;
    const sh = bot.scaleHeight;

    // Dano dinâmico vindo da arma equipada no GameData (ou fallback do game.js)
    let dmgBody = 25;
    let dmgHead = 100;
    if (typeof GameData !== 'undefined' && typeof GameData.getEquippedWeapon === 'function') {
        const eq = GameData.getEquippedWeapon();
        if (eq) {
            dmgBody = Number(eq.damageBody) || dmgBody;
            dmgHead = Number(eq.damageHead) || dmgHead;
        }
    }

    // Torso / Pernas
    botHitboxes[0].x = bot.x;
    botHitboxes[0].y = bot.y + 0.66 * sh;
    botHitboxes[0].z = bot.z;
    botHitboxes[0].w = 0.68 * sw;
    botHitboxes[0].h = 1.32 * sh;
    botHitboxes[0].d = 0.50 * sw;
    botHitboxes[0].damage = dmgBody;

    // Cabeça
    botHitboxes[1].x = bot.x;
    botHitboxes[1].y = bot.y + 1.56 * sh;
    botHitboxes[1].z = bot.z;
    botHitboxes[1].w = 0.44 * sw;
    botHitboxes[1].h = 0.44 * sh;
    botHitboxes[1].d = 0.44 * sw;
    botHitboxes[1].damage = dmgHead;
}

function pickNextPatrolPoint() {
    let bestWp = PATROL_WAYPOINTS[0];
    let bestScore = -Infinity;

    for (let i = 0; i < PATROL_WAYPOINTS.length; i++) {
        const wp = PATROL_WAYPOINTS[i];
        const distFromBot = Math.hypot(wp.x - bot.x, wp.z - bot.z);
        if (distFromBot < 4.0) continue;

        const score = distFromBot * 0.4 + Math.random() * 14.0;
        if (score > bestScore) {
            bestScore = score;
            bestWp = wp;
        }
    }

    bot.patrolTargetX = bestWp.x;
    bot.patrolTargetZ = bestWp.z;
}

function alertBotNoise(nx, nz, radius) {
    if (!bot.alive) return;
    const dist = Math.hypot(nx - bot.x, nz - bot.z);
    if (dist <= radius) {
        bot.lastKnownX = nx;
        bot.lastKnownZ = nz;
        const diffCfg = BOT_DIFFICULTIES[bot.difficulty] || BOT_DIFFICULTIES.medium;
        bot.memoryTimer = Math.max(bot.memoryTimer, diffCfg.memoryDuration * 0.85);
        if (!bot.canSeePlayer) {
            bot.state = 'SEARCH';
            bot.searchTimer = 2.5;
        }
    }
}

function botFireAtPlayer(diffCfg) {
    const eyeY = bot.y + 1.52 * bot.scaleHeight;
    const targetY = player.y + player.eyeHeight * 0.88;

    const rawDx = player.x - bot.x;
    const rawDy = targetY - eyeY;
    const rawDz = player.z - bot.z;
    const dist = Math.hypot(rawDx, rawDy, rawDz) || 1;

    const err = diffCfg.aimError;
    const rdx = rawDx / dist + (Math.random() - 0.5) * err;
    const rdy = rawDy / dist + (Math.random() - 0.5) * err;
    const rdz = rawDz / dist + (Math.random() - 0.5) * err;
    const inv = 1.0 / Math.hypot(rdx, rdy, rdz);

    const dirX = rdx * inv;
    const dirY = rdy * inv;
    const dirZ = rdz * inv;

    const rightX = Math.cos(bot.yaw);
    const rightZ = -Math.sin(bot.yaw);
    const muzzleX = bot.x + rightX * 0.24 * bot.scaleWidth + dirX * 0.65;
    const muzzleY = eyeY - 0.16 * bot.scaleHeight + dirY * 0.65;
    const muzzleZ = bot.z + rightZ * 0.24 * bot.scaleWidth + dirZ * 0.65;

    bot.recoilKick = 0.08;
    bot.muzzleFlash = 0.04;

    if (typeof AudioEngine !== 'undefined' && AudioEngine.playBotShoot) {
        AudioEngine.playBotShoot();
    } else if (typeof AudioEngine !== 'undefined' && AudioEngine.playShoot) {
        AudioEngine.playShoot();
    }

    // Verifica parede no caminho do tiro do bot
    let wallDist = Infinity;
    for (let i = 0; i < mapBoxes.length; i++) {
        if (intersectRayAABB(bot.x, eyeY, bot.z, dirX, dirY, dirZ, mapBoxes[i], TEMP_HIT)) {
            if (TEMP_HIT.distance < wallDist) {
                wallDist = TEMP_HIT.distance;
            }
        }
    }

    // Hitbox aproximada do jogador
    const playerBox = {
        x: player.x,
        y: player.y + player.height * 0.5,
        z: player.z,
        w: player.radius * 2.0,
        h: player.height,
        d: player.radius * 2.0
    };

    let hitPlayer = false;
    let endDist = Math.min(wallDist, 60);

    if (intersectRayAABB(bot.x, eyeY, bot.z, dirX, dirY, dirZ, playerBox, TEMP_HIT)) {
        if (TEMP_HIT.distance < wallDist) {
            hitPlayer = true;
            endDist = TEMP_HIT.distance;
        }
    }

    spawnTracer(
        muzzleX, muzzleY, muzzleZ,
        bot.x + dirX * endDist,
        eyeY + dirY * endDist,
        bot.z + dirZ * endDist,
        0.015
    );

    if (hitPlayer && player.alive) {
        const isHead = (eyeY + dirY * endDist) >= (player.y + player.height * 0.78);
        const dmg = isHead ? bot.damageHead : bot.damageBody;
        player.hp -= dmg;
        if (typeof triggerHurtEffect === 'function') triggerHurtEffect();
        if (typeof updateHUD === 'function') updateHUD();

        if (player.hp <= 0 && player.alive) {
            player.alive = false;
            if (typeof endRound === 'function') {
                endRound(false, isHead ? 'ELIMINADO POR HEADSHOT' : 'ELIMINADO EM COMBATE');
            }
        }
    }
}

function updateBot(dt) {
    if (!bot.alive) return;

    const diffCfg = BOT_DIFFICULTIES[bot.difficulty] || BOT_DIFFICULTIES.medium;

    if (bot.flashTimer > 0) bot.flashTimer -= dt;
    if (bot.attackTimer > 0) bot.attackTimer -= dt;
    if (bot.muzzleFlash > 0) bot.muzzleFlash -= dt;
    bot.recoilKick += (0 - bot.recoilKick) * Math.min(1, dt * 16);

    const botEyeY = bot.y + 1.52 * bot.scaleHeight;
    const playerEyeY = player.y + player.eyeHeight;

    const toPlayerX = player.x - bot.x;
    const toPlayerZ = player.z - bot.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

    // Visão direta
    const los = player.alive && hasLineOfSight(bot.x, botEyeY, bot.z, player.x, playerEyeY, player.z);
    bot.canSeePlayer = los;

    if (los) {
        bot.lastKnownX = player.x;
        bot.lastKnownZ = player.z;
        bot.memoryTimer = diffCfg.memoryDuration;
        bot.state = 'COMBAT';
        bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
    } else {
        bot.reactionTimer = diffCfg.reactionTime;
        if (bot.memoryTimer > 0) {
            bot.memoryTimer -= dt;
            if (bot.state === 'COMBAT') {
                bot.state = 'SEARCH';
                bot.searchTimer = 2.5;
            }
        } else if (bot.state !== 'PATROL') {
            bot.state = 'PATROL';
            pickNextPatrolPoint();
        }
    }

    // Definição de destino e comportamento
    let goalX = bot.patrolTargetX;
    let goalZ = bot.patrolTargetZ;
    let desiredSpeed = bot.baseSpeed * diffCfg.patrolSpeedMult;

    const isMelee = bot.aiType === 'melee_rush';

    if (bot.state === 'COMBAT') {
        goalX = player.x;
        goalZ = player.z;
        desiredSpeed = bot.baseSpeed * diffCfg.combatSpeedMult;
    } else if (bot.state === 'SEARCH') {
        goalX = bot.lastKnownX;
        goalZ = bot.lastKnownZ;
        desiredSpeed = bot.baseSpeed * diffCfg.combatSpeedMult;

        if (Math.hypot(goalX - bot.x, goalZ - bot.z) < 1.2) {
            bot.searchTimer -= dt;
            if (bot.searchTimer <= 0) {
                bot.state = 'PATROL';
                pickNextPatrolPoint();
            }
        }
    } else {
        if (Math.hypot(goalX - bot.x, goalZ - bot.z) < 1.4) {
            pickNextPatrolPoint();
            goalX = bot.patrolTargetX;
            goalZ = bot.patrolTargetZ;
        }
    }

    const dirToGoalX = goalX - bot.x;
    const dirToGoalZ = goalZ - bot.z;
    const goalDist = Math.hypot(dirToGoalX, dirToGoalZ) || 1;
    let moveX = dirToGoalX / goalDist;
    let moveZ = dirToGoalZ / goalDist;

    // Strafe tático para inimigos armados em combate
    if (bot.state === 'COMBAT' && !isMelee) {
        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
            bot.strafeDir *= -1;
            bot.strafeTimer = 0.8 + Math.random() * 1.4;
        }

        const perpX = -moveZ * bot.strafeDir;
        const perpZ = moveX * bot.strafeDir;

        if (distToPlayer < 6.5) {
            moveX = -moveX * 0.55 + perpX * 0.85;
            moveZ = -moveZ * 0.55 + perpZ * 0.85;
        } else if (distToPlayer < 16.0) {
            moveX = perpX;
            moveZ = perpZ;
        } else {
            moveX = moveX * 0.7 + perpX * 0.5;
            moveZ = moveZ * 0.7 + perpZ * 0.5;
        }
    }

    // Desvio de obstáculos (anti-travamento)
    if (bot.avoidLockTimer > 0) {
        bot.avoidLockTimer -= dt;
        moveX = bot.avoidDirX;
        moveZ = bot.avoidDirZ;
    }

    const normLen = Math.hypot(moveX, moveZ) || 1;
    moveX /= normLen;
    moveZ /= normLen;

    // Aplica velocidade com inércia suave
    const targetVx = moveX * desiredSpeed;
    const targetVz = moveZ * desiredSpeed;
    const accel = Math.min(1, dt * 12.0);
    bot.vx += (targetVx - bot.vx) * accel;
    bot.vz += (targetVz - bot.vz) * accel;
    bot.vy -= 22.0 * dt;

    const hitWall = moveEntityWithCollision(bot, dt);

    // Pulo automático sobre coberturas baixas (coverLow) ou contorno lateral
    if (hitWall) {
        const aheadX = bot.x + moveX * (bot.radius + 0.55);
        const aheadZ = bot.z + moveZ * (bot.radius + 0.55);
        const blockedLow = checkCollision(aheadX, bot.y + 0.1, aheadZ, bot.radius * 0.8, 0.8);
        const clearAbove = !checkCollision(aheadX, bot.y + 1.45, aheadZ, bot.radius * 0.8, 1.2);

        if (bot.isGrounded && blockedLow && clearAbove) {
            bot.vy = 8.2;
            bot.isGrounded = false;
        } else if (bot.avoidLockTimer <= 0) {
            const side = Math.random() > 0.5 ? 1 : -1;
            bot.avoidDirX = -moveZ * side;
            bot.avoidDirZ = moveX * side;
            bot.avoidLockTimer = 0.42;
        }
    }

    // Rotação suave do corpo/cabeça
    const lookX = bot.canSeePlayer ? toPlayerX : bot.vx;
    const lookZ = bot.canSeePlayer ? toPlayerZ : bot.vz;
    if (Math.hypot(lookX, lookZ) > 0.05) {
        const targetYaw = Math.atan2(-lookX, -lookZ);
        let diffYaw = targetYaw - bot.yaw;
        while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
        while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
        bot.yaw += diffYaw * Math.min(1, dt * 12.0);
    }

    if (bot.canSeePlayer) {
        bot.headPitch = Math.atan2(playerEyeY - botEyeY, distToPlayer || 1);
    } else {
        bot.headPitch += (0 - bot.headPitch) * Math.min(1, dt * 8.0);
    }

    // Animação procedural de caminhada e inclinação
    const horizSpeed = Math.hypot(bot.vx, bot.vz);
    if (horizSpeed > 0.25 && bot.isGrounded) {
        bot.walkCycle += dt * horizSpeed * 2.1;
    } else {
        bot.walkCycle = 0;
    }

    const rightX = Math.cos(bot.yaw);
    const rightZ = -Math.sin(bot.yaw);
    const lateralSpeed = bot.vx * rightX + bot.vz * rightZ;
    const targetLean = Math.max(-0.14, Math.min(0.14, -lateralSpeed * 0.018));
    bot.leanZ += (targetLean - bot.leanZ) * Math.min(1, dt * 10.0);

    // Execução de Ataque (Melee Horda vs Ranged Tático)
    if (bot.canSeePlayer && bot.reactionTimer <= 0 && bot.attackTimer <= 0 && player.alive) {
        if (isMelee) {
            if (distToPlayer <= bot.attackRange + player.radius) {
                bot.attackTimer = bot.attackCooldown;
                bot.recoilKick = -0.18;
                player.hp -= bot.damageBody;
                if (typeof triggerHurtEffect === 'function') triggerHurtEffect();
                if (typeof updateHUD === 'function') updateHUD();

                if (player.hp <= 0 && player.alive) {
                    player.alive = false;
                    if (typeof endRound === 'function') {
                        endRound(false, 'DEVORADO PELA HORDA');
                    }
                }
            }
        } else if (distToPlayer <= bot.attackRange) {
            bot.attackTimer = bot.attackCooldown;
            botFireAtPlayer(diffCfg);
        }
    }
}

function drawBotPart(ox, oy, oz, sx, sy, sz, color, unlit = false) {
    Mat4.copy(BOT_PART_MAT, BOT_MAT);
    Mat4.translate(BOT_PART_MAT, BOT_PART_MAT, ox, oy, oz);
    Mat4.scale(BOT_PART_MAT, BOT_PART_MAT, sx, sy, sz);
    renderer.drawMatrixBox(BOT_PART_MAT, color, unlit);
}

function renderBot() {
    if (!bot.alive) return;

    const sw = bot.scaleWidth;
    const sh = bot.scaleHeight;
    const isHit = bot.flashTimer > 0;
    const mainCol = isHit ? COLORS.whiteFlash : bot.colorMain;
    const darkCol = isHit ? COLORS.whiteFlash : bot.colorDark;
    const visorCol = isHit ? COLORS.whiteFlash : bot.colorVisor;

    const legSwing = Math.sin(bot.walkCycle) * 0.24;
    const armSwing = Math.cos(bot.walkCycle) * 0.14;
    const bobOffset = Math.abs(Math.sin(bot.walkCycle)) * 0.04 * sh;

    Mat4.identity(BOT_MAT);
    Mat4.translate(BOT_MAT, BOT_MAT, bot.x, bot.y + bobOffset, bot.z);
    Mat4.rotateY(BOT_MAT, BOT_MAT, bot.yaw);
    Mat4.rotateZ(BOT_MAT, BOT_MAT, bot.leanZ);

    // Pernas (esquerda e direita com passada alternada)
    drawBotPart(-0.16 * sw, 0.38 * sh, legSwing * 0.45, 0.20 * sw, 0.76 * sh, 0.22 * sw, darkCol, false);
    drawBotPart(0.16 * sw, 0.38 * sh, -legSwing * 0.45, 0.20 * sw, 0.76 * sh, 0.22 * sw, darkCol, false);

    // Tronco / Colete Tático
    drawBotPart(0, 1.04 * sh, 0, 0.56 * sw, 0.62 * sh, 0.34 * sw, mainCol, false);
    drawBotPart(0, 1.06 * sh, -0.15 * sw, 0.44 * sw, 0.44 * sh, 0.10 * sw, darkCol, false);

    // Cabeça + Visor
    drawBotPart(0, 1.56 * sh, 0, 0.36 * sw, 0.36 * sh, 0.36 * sw, mainCol, false);
    drawBotPart(0, 1.58 * sh, -0.17 * sw, 0.28 * sw, 0.12 * sh, 0.06 * sw, visorCol, true);

    if (bot.aiType === 'melee_rush') {
        // Braços estendidos para frente (postura de zumbi/infectado)
        const lunge = bot.recoilKick;
        drawBotPart(-0.36 * sw, 1.16 * sh, -0.26 * sw + armSwing * 0.25 + lunge, 0.16 * sw, 0.16 * sh, 0.56 * sw, mainCol, false);
        drawBotPart(0.36 * sw, 1.16 * sh, -0.26 * sw - armSwing * 0.25 + lunge, 0.16 * sw, 0.16 * sh, 0.56 * sw, mainCol, false);
    } else {
        // Braços e Rifle Tático
        const recoil = bot.recoilKick;
        drawBotPart(-0.34 * sw, 1.08 * sh, -0.12 * sw + armSwing * 0.2, 0.15 * sw, 0.44 * sh, 0.16 * sw, darkCol, false);
        drawBotPart(0.30 * sw, 1.12 * sh, -0.22 * sw + recoil, 0.15 * sw, 0.16 * sh, 0.44 * sw, darkCol, false);

        // Arma do Bot
        drawBotPart(0.24 * sw, 1.16 * sh, -0.42 * sw + recoil, 0.07 * sw, 0.10 * sh, 0.58 * sw, COLORS.gunDark, false);
        drawBotPart(0.24 * sw, 1.18 * sh, -0.68 * sw + recoil, 0.03 * sw, 0.03 * sh, 0.26 * sw, COLORS.gunAccent, false);

        if (bot.muzzleFlash > 0) {
            drawBotPart(0.24 * sw, 1.18 * sh, -0.84 * sw + recoil, 0.11 * sw, 0.11 * sh, 0.11 * sw, COLORS.redHot, true);
        }
    }
}

// Inicializa template do bot assim que o entities.js carrega
applyBotTemplateFromGameData();
