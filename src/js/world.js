/**
 * @fileoverview Gerenciamento espacial da Arena 3D, Object Pooling de efeitos visuais
 * (decals, particulas, tracadores), geracao procedural de coberturas, fisica de colisao AABB
 * e verificacao de linha de visao (Line of Sight).
 */

/**
 * Paleta de cores padrao do cenario e efeitos em RGB normalizado (0.0 a 1.0).
 * @const {Object.<string, Float32Array>}
 */
const COLORS = {
    floor: new Float32Array([0.85, 0.86, 0.88]),
    wall: new Float32Array([0.95, 0.96, 0.97]),
    ceil: new Float32Array([0.90, 0.91, 0.93]),
    coverHigh: new Float32Array([0.98, 0.98, 0.99]),
    coverLow: new Float32Array([0.80, 0.82, 0.85]),
    gunDark: new Float32Array([0.08, 0.08, 0.09]),
    gunAccent: new Float32Array([0.22, 0.22, 0.24]),
    redHot: new Float32Array([1.0, 0.10, 0.10]),
    redDark: new Float32Array([0.75, 0.05, 0.05]),
    whiteFlash: new Float32Array([1.0, 1.0, 1.0]),
    bulletHole: new Float32Array([0.12, 0.12, 0.14])
};

/** @type {Float32Array} Matriz temporaria compartilhada para renderizacao de partes/tracadores. */
const PART_MAT = Mat4.create();

/** @type {RayHit} Estrutura temporaria reutilizada em testes de Raycast. */
const TEMP_HIT = createRayHit();

/** @type {RayHit} Armazena o impacto mais proximo contra paredes durante um disparo. */
const BEST_WALL_HIT = createRayHit();

// ============================================================================
// Object Pooling (Zero-Allocation em Runtime)
// ============================================================================

/** @const {number} Limite maximo simultaneo de marcas de tiro nas paredes. */
const MAX_DECALS = 64;
const decalPool = [];
let decalCursor = 0;
for (let i = 0; i < MAX_DECALS; i++) {
    decalPool.push({ active: false, x: 0, y: 0, z: 0, w: 0.1, h: 0.1, d: 0.1, color: COLORS.bulletHole, unlit: true });
}

/** @const {number} Limite maximo simultaneo de particulas fisicas (faiscas/estilhacos). */
const MAX_PARTICLES = 120;
const particlePool = [];
let particleCursor = 0;
for (let i = 0; i < MAX_PARTICLES; i++) {
    particlePool.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0.08, h: 0.08, d: 0.08, life: 0, color: COLORS.redHot, unlit: true });
}

/** @const {number} Limite maximo simultaneo de rastros luminosos de projeteis. */
const MAX_TRACERS = 24;
const tracerPool = [];
let tracerCursor = 0;
for (let i = 0; i < MAX_TRACERS; i++) {
    tracerPool.push({ active: false, x1: 0, y1: 0, z1: 0, x2: 0, y2: 0, z2: 0, life: 0, maxLife: 0.06, thickness: 0.018, color: COLORS.redHot });
}

// ============================================================================
// Dimensoes e Layout da Arena
// ============================================================================

/** @const {number} Largura e profundidade total da arena em metros. */
const ARENA_SIZE = 44;

/** @const {number} Altura do teto da arena em metros. */
const ARENA_HEIGHT = 22;

/** @const {number} Metade da largura/profundidade da arena (coordenada limite). */
const ARENA_HALF = ARENA_SIZE * 0.5;

/**
 * Layout competitivo simetrico padrao de coberturas altas e baixas.
 * @const {Array<Object>}
 */
const DEFAULT_COVER_LAYOUT = [
    { x: 0, y: 2.0, z: 0, w: 4.5, h: 4.0, d: 3.0, color: COLORS.coverHigh },
    { x: -9.5, y: 1.5, z: 0, w: 3.5, h: 3.0, d: 3.5, color: COLORS.coverHigh },
    { x: 9.5, y: 1.5, z: 0, w: 3.5, h: 3.0, d: 3.5, color: COLORS.coverHigh },

    { x: -4.5, y: 0.65, z: 4.5, w: 2.2, h: 1.3, d: 1.4, color: COLORS.coverLow },
    { x: 4.5, y: 0.65, z: 4.5, w: 2.2, h: 1.3, d: 1.4, color: COLORS.coverLow },
    { x: -4.5, y: 0.65, z: -4.5, w: 2.2, h: 1.3, d: 1.4, color: COLORS.coverLow },
    { x: 4.5, y: 0.65, z: -4.5, w: 2.2, h: 1.3, d: 1.4, color: COLORS.coverLow },

    { x: -6.0, y: 1.4, z: 12.5, w: 3.5, h: 2.8, d: 2.0, color: COLORS.coverHigh },
    { x: 6.0, y: 1.4, z: 12.5, w: 3.5, h: 2.8, d: 2.0, color: COLORS.coverHigh },
    { x: -6.0, y: 1.4, z: -12.5, w: 3.5, h: 2.8, d: 2.0, color: COLORS.coverHigh },
    { x: 6.0, y: 1.4, z: -12.5, w: 3.5, h: 2.8, d: 2.0, color: COLORS.coverHigh },

    { x: -16.0, y: 0.6, z: 7.0, w: 2.5, h: 1.2, d: 2.5, color: COLORS.coverLow },
    { x: 16.0, y: 0.6, z: -7.0, w: 2.5, h: 1.2, d: 2.5, color: COLORS.coverLow }
];

/**
 * Configuracao ativa de geracao do mapa (alteravel pelo menu de configuracoes).
 * @type {{mode: 'default'|'custom', smallBlocks: number, largeBlocks: number}}
 */
const mapConfig = {
    mode: 'default',
    smallBlocks: 6,
    largeBlocks: 7
};

/**
 * Lista global de caixas de colisao e geometria estatica da arena.
 * Indices 0..5 representam chao, teto e as 4 paredes externas.
 * @type {Array<Object>}
 */
let mapBoxes = [];

/**
 * Valida se uma cobertura procedural pode ser posicionada sem invadir areas de spawn
 * ou sobrepor blocos existentes.
 * @param {number} x - Centro X proposto.
 * @param {number} z - Centro Z proposto.
 * @param {number} w - Largura proposta.
 * @param {number} d - Profundidade proposta.
 * @returns {boolean} `true` se a posicao for valida e livre.
 */
function canPlaceCoverBox(x, z, w, d) {
    // Protege zonas de spawn do player (z > 13.5) e dos bots (z < -13.5)
    if (z + d * 0.5 > 13.5) return false;
    if (z - d * 0.5 < -13.5) return false;
    if (Math.abs(x) + w * 0.5 > ARENA_HALF - 1.5) return false;

    const pad = 1.6;
    for (let i = 6; i < mapBoxes.length; i++) {
        const b = mapBoxes[i];
        const overlapX = Math.abs(x - b.x) < (w + b.w) * 0.5 + pad;
        const overlapZ = Math.abs(z - b.z) < (d + b.d) * 0.5 + pad;
        if (overlapX && overlapZ) return false;
    }
    return true;
}

/**
 * Reconstroi a geometria completa da arena (`mapBoxes`) no modo padrao ou customizado procedural.
 */
function buildArenaMap() {
    mapBoxes = [
        { x: 0, y: -0.5, z: 0, w: ARENA_SIZE, h: 1, d: ARENA_SIZE, color: COLORS.floor },
        { x: 0, y: ARENA_HEIGHT + 0.5, z: 0, w: ARENA_SIZE, h: 1, d: ARENA_SIZE, color: COLORS.ceil },

        { x: 0, y: ARENA_HEIGHT / 2, z: -ARENA_HALF - 0.5, w: ARENA_SIZE, h: ARENA_HEIGHT, d: 1, color: COLORS.wall },
        { x: 0, y: ARENA_HEIGHT / 2, z: ARENA_HALF + 0.5, w: ARENA_SIZE, h: ARENA_HEIGHT, d: 1, color: COLORS.wall },
        { x: -ARENA_HALF - 0.5, y: ARENA_HEIGHT / 2, z: 0, w: 1, h: ARENA_HEIGHT, d: ARENA_SIZE, color: COLORS.wall },
        { x: ARENA_HALF + 0.5, y: ARENA_HEIGHT / 2, z: 0, w: 1, h: ARENA_HEIGHT, d: ARENA_SIZE, color: COLORS.wall }
    ];

    if (mapConfig.mode === 'default') {
        for (let i = 0; i < DEFAULT_COVER_LAYOUT.length; i++) {
            mapBoxes.push(DEFAULT_COVER_LAYOUT[i]);
        }
        return;
    }

    // 1. Gera Blocos Grandes (Pilares Altos)
    for (let i = 0; i < mapConfig.largeBlocks; i++) {
        for (let attempt = 0; attempt < 35; attempt++) {
            const w = 2.8 + Math.random() * 1.6;
            const d = 2.4 + Math.random() * 1.6;
            const h = 2.8 + Math.random() * 1.4;
            const x = (Math.random() - 0.5) * 34;
            const z = (Math.random() - 0.5) * 24;

            if (canPlaceCoverBox(x, z, w, d)) {
                mapBoxes.push({ x: x, y: h * 0.5, z: z, w: w, h: h, d: d, color: COLORS.coverHigh });
                break;
            }
        }
    }

    // 2. Gera Blocos Pequenos (Cobertura Baixa / Pulavel)
    for (let i = 0; i < mapConfig.smallBlocks; i++) {
        for (let attempt = 0; attempt < 35; attempt++) {
            const w = 1.8 + Math.random() * 1.0;
            const d = 1.4 + Math.random() * 1.0;
            const h = 1.15 + Math.random() * 0.25;
            const x = (Math.random() - 0.5) * 36;
            const z = (Math.random() - 0.5) * 25;

            if (canPlaceCoverBox(x, z, w, d)) {
                mapBoxes.push({ x: x, y: h * 0.5, z: z, w: w, h: h, d: d, color: COLORS.coverLow });
                break;
            }
        }
    }
}

buildArenaMap();

// ============================================================================
// Emissores de Efeitos Visuais (Pooling)
// ============================================================================

/**
 * Ativa um rastro luminoso de projetil entre a boca do cano e o ponto de impacto.
 * @param {number} x1 - X inicial.
 * @param {number} y1 - Y inicial.
 * @param {number} z1 - Z inicial.
 * @param {number} x2 - X final.
 * @param {number} y2 - Y final.
 * @param {number} z2 - Z final.
 * @param {number} [thickness=0.016] - Espessura do tracador em metros.
 * @param {Float32Array} [color=COLORS.redHot] - Cor RGB normalizada do tracador.
 */
function spawnTracer(x1, y1, z1, x2, y2, z2, thickness = 0.016, color = COLORS.redHot) {
    const t = tracerPool[tracerCursor];
    tracerCursor = (tracerCursor + 1) % MAX_TRACERS;
    t.active = true;
    t.x1 = x1; t.y1 = y1; t.z1 = z1;
    t.x2 = x2; t.y2 = y2; t.z2 = z2;
    t.life = 0.055;
    t.maxLife = 0.055;
    t.thickness = thickness;
    t.color = color || COLORS.redHot;
}

/**
 * Gera uma marca de impacto (decal) e faiscas na superficie atingida por um tiro.
 * @param {number} px - Coordenada X do impacto.
 * @param {number} py - Coordenada Y do impacto.
 * @param {number} pz - Coordenada Z do impacto.
 * @param {number} nx - Normal X da superficie.
 * @param {number} ny - Normal Y da superficie.
 * @param {number} nz - Normal Z da superficie.
 */
function spawnImpact(px, py, pz, nx, ny, nz) {
    const d = decalPool[decalCursor];
    decalCursor = (decalCursor + 1) % MAX_DECALS;

    d.active = true;
    d.x = px + nx * 0.01;
    d.y = py + ny * 0.01;
    d.z = pz + nz * 0.01;
    d.w = nx !== 0 ? 0.02 : 0.14;
    d.h = ny !== 0 ? 0.02 : 0.14;
    d.d = nz !== 0 ? 0.02 : 0.14;

    for (let i = 0; i < 4; i++) {
        const p = particlePool[particleCursor];
        particleCursor = (particleCursor + 1) % MAX_PARTICLES;

        p.active = true;
        p.x = px + nx * 0.05;
        p.y = py + ny * 0.05;
        p.z = pz + nz * 0.05;
        p.vx = (nx * 2.5) + (Math.random() - 0.5) * 4;
        p.vy = (ny * 2.5) + Math.random() * 3.5;
        p.vz = (nz * 2.5) + (Math.random() - 0.5) * 4;
        const size = 0.06 + Math.random() * 0.04;
        p.w = p.h = p.d = size;
        p.life = 0.3 + Math.random() * 0.2;
        p.color = COLORS.redHot;
    }
}

/**
 * Emite uma explosao de fragmentos cubicos ao acertar ou eliminar um inimigo.
 * @param {number} ox - Centro X da explosao.
 * @param {number} oy - Centro Y da explosao.
 * @param {number} oz - Centro Z da explosao.
 * @param {number} count - Quantidade de fragmentos emitidos.
 */
function spawnShatter(ox, oy, oz, count) {
    for (let i = 0; i < count; i++) {
        const p = particlePool[particleCursor];
        particleCursor = (particleCursor + 1) % MAX_PARTICLES;

        p.active = true;
        p.x = ox + (Math.random() - 0.5) * 0.3;
        p.y = oy + (Math.random() - 0.5) * 0.3;
        p.z = oz + (Math.random() - 0.5) * 0.3;
        p.vx = (Math.random() - 0.5) * 8;
        p.vy = 1.5 + Math.random() * 6;
        p.vz = (Math.random() - 0.5) * 8;
        const size = 0.09 + Math.random() * 0.1;
        p.w = p.h = p.d = size;
        p.life = 0.55 + Math.random() * 0.35;
        p.color = i % 3 === 0 ? COLORS.redDark : COLORS.redHot;
    }
}

// ============================================================================
// Fisica AABB e Linha de Visao
// ============================================================================

/**
 * Verifica se um volume cilindrico/AABB (com base em `py`) colide com alguma caixa do mapa.
 * @param {number} px - Centro X.
 * @param {number} py - Base Y (pes).
 * @param {number} pz - Centro Z.
 * @param {number} radius - Raio horizontal da entidade.
 * @param {number} height - Altura total da entidade.
 * @returns {Object|null} Primeira caixa colidida ou `null` se livre.
 */
function checkCollision(px, py, pz, radius, height) {
    const pMinX = px - radius, pMaxX = px + radius;
    const pMinY = py, pMaxY = py + height;
    const pMinZ = pz - radius, pMaxZ = pz + radius;

    for (let i = 0; i < mapBoxes.length; i++) {
        const b = mapBoxes[i];
        const halfW = b.w * 0.5;
        const halfH = b.h * 0.5;
        const halfD = b.d * 0.5;

        if (pMaxX > b.x - halfW && b.x + halfW > pMinX &&
            pMaxY > b.y - halfH && b.y + halfH > pMinY &&
            pMaxZ > b.z - halfD && b.z + halfD > pMinZ) {
            return b;
        }
    }
    return null;
}

/**
 * Move uma entidade aplicando resolucao de colisao AABB separada por eixo (Y -> X -> Z),
 * permitindo deslizamento suave em paredes e degraus.
 * @param {Object} entity - Entidade fisica (`x`, `y`, `z`, `vx`, `vy`, `vz`, `radius`, `height`, `isGrounded`).
 * @param {number} dt - Passo de tempo fixo em segundos.
 * @returns {boolean} `true` se houve impacto contra obstaculo horizontal no passo atual.
 */
function moveEntityWithCollision(entity, dt) {
    const r = entity.radius;
    const h = entity.height;
    const eps = 0.001;

    // 1. Eixo Y (Gravidade / Chao / Teto)
    entity.y += entity.vy * dt;
    entity.isGrounded = false;

    for (let i = 0; i < mapBoxes.length; i++) {
        const b = mapBoxes[i];
        const halfW = b.w * 0.5;
        const halfH = b.h * 0.5;
        const halfD = b.d * 0.5;

        if (entity.x + r > b.x - halfW && b.x + halfW > entity.x - r &&
            entity.z + r > b.z - halfD && b.z + halfD > entity.z - r &&
            entity.y + h > b.y - halfH && b.y + halfH > entity.y) {

            if (entity.vy <= 0) {
                entity.y = b.y + halfH;
                entity.isGrounded = true;
            } else {
                entity.y = b.y - halfH - h;
            }
            entity.vy = 0;
        }
    }

    // 2. Eixo X
    let hitHoriz = false;
    entity.x += entity.vx * dt;

    for (let i = 2; i < mapBoxes.length; i++) {
        const b = mapBoxes[i];
        const halfW = b.w * 0.5;
        const halfH = b.h * 0.5;
        const halfD = b.d * 0.5;

        if (entity.y + h > b.y - halfH + 0.02 && b.y + halfH - 0.02 > entity.y &&
            entity.z + r > b.z - halfD && b.z + halfD > entity.z - r &&
            entity.x + r > b.x - halfW && b.x + halfW > entity.x - r) {

            hitHoriz = true;
            if (entity.x > b.x) {
                entity.x = b.x + halfW + r + eps;
            } else {
                entity.x = b.x - halfW - r - eps;
            }
            entity.vx = 0;
        }
    }

    // 3. Eixo Z
    entity.z += entity.vz * dt;

    for (let i = 2; i < mapBoxes.length; i++) {
        const b = mapBoxes[i];
        const halfW = b.w * 0.5;
        const halfH = b.h * 0.5;
        const halfD = b.d * 0.5;

        if (entity.y + h > b.y - halfH + 0.02 && b.y + halfH - 0.02 > entity.y &&
            entity.x + r > b.x - halfW && b.x + halfW > entity.x - r &&
            entity.z + r > b.z - halfD && b.z + halfD > entity.z - r) {
            hitHoriz = true;
            if (entity.z > b.z) {
                entity.z = b.z + halfD + r + eps;
            } else {
                entity.z = b.z - halfD - r - eps;
            }
            entity.vz = 0;
        }
    }

    // 4. Barreira de Seguranca Absoluta da Arena
    const maxBound = ARENA_HALF - r - eps;
    if (entity.x > maxBound) { entity.x = maxBound; entity.vx = 0; hitHoriz = true; }
    if (entity.x < -maxBound) { entity.x = -maxBound; entity.vx = 0; hitHoriz = true; }
    if (entity.z > maxBound) { entity.z = maxBound; entity.vz = 0; hitHoriz = true; }
    if (entity.z < -maxBound) { entity.z = -maxBound; entity.vz = 0; hitHoriz = true; }
    if (entity.y < 0) {
        entity.y = 0;
        entity.vy = 0;
        entity.isGrounded = true;
    }
    return hitHoriz;
}

/**
 * Testa se existe linha de visao desobstruida entre dois pontos 3D.
 * @param {number} x1 - X de origem.
 * @param {number} y1 - Y de origem.
 * @param {number} z1 - Z de origem.
 * @param {number} x2 - X de destino.
 * @param {number} y2 - Y de destino.
 * @param {number} z2 - Z de destino.
 * @returns {boolean} `true` se nenhuma caixa do cenario bloquear o segmento.
 */
function hasLineOfSight(x1, y1, z1, x2, y2, z2) {
    const tx = x2 - x1;
    const ty = y2 - y1;
    const tz = z2 - z1;
    const rayLen = Math.hypot(tx, ty, tz);
    if (rayLen < 0.01) return true;
    const invLen = 1.0 / rayLen;
    const dx = tx * invLen, dy = ty * invLen, dz = tz * invLen;
    for (let i = 0; i < mapBoxes.length; i++) {
        if (intersectRayAABB(x1, y1, z1, dx, dy, dz, mapBoxes[i], TEMP_HIT)) {
            if (rayLen > TEMP_HIT.distance) return false;
        }
    }
    return true;
}
