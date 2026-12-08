import { CHUNK_SIZE, buildChunkMesh, createAssetGeometryCache } from './mesher.js?v=22';
import { gerarMundoPlano, carregarMundoOficial, exportarMapaJSON } from './worldManager.js?v=22';
import { particles, drops, spawnBreakParticles, spawnDrop, updateEntities } from './entities.js?v=22';
import { initUI, isInventoryOpen, activeHotbarSlot, setActiveHotbarSlot, toggleInventory, addItemToInventory, consumeActiveItem, inventory, renderInventoryUI, equipCreativeAsset } from './ui.js?v=22';
import { RulesEngine } from './services/RulesEngine.js?v=22';
import { ZoneEditorController } from './controllers/ZoneEditorController.js?v=22';
import { ZoneOverlayView } from './views/ZoneOverlayView.js?v=22';
import { dataStore } from './services/DataStoreService.js?v=22';

const ACTIVE_LAUNCH_KEY = 'lord_dungeon_active_session_v1';
const CHARS_STORAGE_KEY = 'lord_dungeon_chars_preview_v1';
const API_CHARACTERS_URL = new URL('../../api/characters.php', import.meta.url).href;
const API_WORLD_URL = new URL('../../api/world.php', import.meta.url).href;
const API_BOOTSTRAP_URL = new URL('../../api/bootstrap.php', import.meta.url).href;
const API_ZONES_URL = new URL('../../api/zones.php', import.meta.url).href;
const LOBBY_URL = new URL('../../lobby.html', import.meta.url).href;

const canvas = document.getElementById('gameCanvas');
const gl = canvas.getContext('webgl');

// --- 1. SHADERS ---
const vsSource = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    attribute float aAo;
    attribute float aSpecular;
    attribute vec2 aUV;
    attribute float aHasTex;
    uniform mat4 uProj;
    uniform mat4 uView;
    uniform vec3 uOffset;
    uniform float uScale;
    uniform float uRotY;
    uniform vec3 uColor;
    uniform float uUseVertexColor;
    varying float vAo;
    varying float vSpecular;
    varying vec2 vUV;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying float vHasTex;
    varying vec2 vCrackUV;
    void main() {
        vec3 p = aPos - 0.5;
        float c = cos(uRotY);
        float s = sin(uRotY);
        vec3 rotatedPos = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
        vec3 scaledPos = rotatedPos * uScale + 0.5;

        vWorldPos = scaledPos + uOffset;
        gl_Position = uProj * uView * vec4(vWorldPos, 1.0);
        
        vec3 rotatedNormal = vec3(aNormal.x * c - aNormal.z * s, aNormal.y, aNormal.x * s + aNormal.z * c);
        vNormal = rotatedNormal;
        vAo = aAo;
        vSpecular = aSpecular;
        vHasTex = aHasTex;

        vColor = mix(uColor, aColor, uUseVertexColor);

        vUV = aUV;
        if (abs(aNormal.x) > 0.5) vCrackUV = aPos.zy;
        else if (abs(aNormal.y) > 0.5) vCrackUV = aPos.xz;
        else vCrackUV = aPos.xy;
    }
`;

const fsSource = `
    precision mediump float;
    uniform float uUnlit;
    uniform float uCracking;
    uniform sampler2D uCrackTex;
    uniform sampler2D uAtlasTex;
    uniform vec3 uCameraPos;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    varying float vAo;
    varying float vSpecular;
    varying vec2 vUV;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying float vHasTex;
    varying vec2 vCrackUV;
    void main() {
        vec3 normal = normalize(vNormal);
        vec3 sunDir = normalize(vec3(-0.45, 0.78, 0.36));
        vec3 viewDir = normalize(uCameraPos - vWorldPos);
        float sun = max(dot(normal, sunDir), 0.0);
        float hemisphere = normal.y * 0.5 + 0.5;
        float diffuse = 0.27 + hemisphere * 0.28 + sun * 0.52;
        float specular = pow(max(dot(reflect(-sunDir, normal), viewDir), 0.0), 22.0) * vSpecular * sun;
        float light = mix((0.60 + vAo * 0.40) * diffuse, 1.0, uUnlit);
        vec3 textureColor = texture2D(uAtlasTex, vUV).rgb;
        vec3 baseColor = mix(vColor, vColor * textureColor, vHasTex);
        vec3 finalColor = baseColor * light + vec3(specular);
        
        if (uCracking > 0.5) {
            vec4 crack = texture2D(uCrackTex, vCrackUV);
            if (crack.a < 0.05) discard;
            gl_FragColor = vec4(crack.rgb, crack.a);
            return;
        }
        float distanceToCamera = length(vWorldPos - uCameraPos);
        float fog = 1.0 - exp(-pow(distanceToCamera * uFogDensity, 2.0));
        gl_FragColor = vec4(mix(finalColor, uFogColor, fog), 1.0);
    }
`;

function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
}

const program = gl.createProgram();
gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vsSource));
gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fsSource));
gl.linkProgram(program);
gl.useProgram(program);

// --- 2. GEOMETRIA DO CUBO E DO CONTORNO ---
const cubeData = new Float32Array([
    0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1,
    1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, -1, 0, 1, 0, 0, 0, -1, 1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 0, -1, 1, 1, 0, 0, 0, -1,
    0, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, 0, 0, 0, -1, 0, 1, 0, 0, 0, -1, 0, 1, 0, 1, 0, -1, 0, 0, 0, 0, 0, -1, 0, 1, 0, 1, 0, -1, 0, 0, 0, 1, 0, -1, 0,
    1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0,
    0, 0, 0, -1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 1, 1, -1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 1, 1, -1, 0, 0, 0, 1, 0, -1, 0, 0
]);

const outlineData = new Float32Array([
    0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0,
    0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0
]);

const cubeBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, cubeBuffer);
gl.bufferData(gl.ARRAY_BUFFER, cubeData, gl.STATIC_DRAW);

const outlineBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, outlineBuffer);
gl.bufferData(gl.ARRAY_BUFFER, outlineData, gl.STATIC_DRAW);
const zoneLineBuffer = gl.createBuffer();

const aPos = gl.getAttribLocation(program, 'aPos');
const aNormal = gl.getAttribLocation(program, 'aNormal');
const aColor = gl.getAttribLocation(program, 'aColor');
const aAo = gl.getAttribLocation(program, 'aAo');
const aSpecular = gl.getAttribLocation(program, 'aSpecular');
const aUV = gl.getAttribLocation(program, 'aUV');
const aHasTex = gl.getAttribLocation(program, 'aHasTex');
gl.enableVertexAttribArray(aPos);
gl.enableVertexAttribArray(aNormal);

function bindUnitBuffer(buf) {
    gl.disableVertexAttribArray(aColor);
    gl.disableVertexAttribArray(aAo);
    gl.disableVertexAttribArray(aSpecular);
    gl.disableVertexAttribArray(aUV);
    gl.disableVertexAttribArray(aHasTex);
    gl.vertexAttrib1f(aAo, 1.0);
    gl.vertexAttrib1f(aSpecular, 0.08);
    gl.vertexAttrib2f(aUV, 0, 0);
    gl.vertexAttrib1f(aHasTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 24, 12);
}

function bindChunkBuffer(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 56, 0);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 56, 12);
    gl.enableVertexAttribArray(aColor);
    gl.enableVertexAttribArray(aAo);
    gl.enableVertexAttribArray(aSpecular);
    gl.enableVertexAttribArray(aUV);
    gl.enableVertexAttribArray(aHasTex);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 56, 24);
    gl.vertexAttribPointer(aAo, 1, gl.FLOAT, false, 56, 36);
    gl.vertexAttribPointer(aSpecular, 1, gl.FLOAT, false, 56, 40);
    gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, 56, 44);
    gl.vertexAttribPointer(aHasTex, 1, gl.FLOAT, false, 56, 52);
}

const uProj = gl.getUniformLocation(program, 'uProj');
const uView = gl.getUniformLocation(program, 'uView');
const uOffset = gl.getUniformLocation(program, 'uOffset');
const uColor = gl.getUniformLocation(program, 'uColor');
const uScale = gl.getUniformLocation(program, 'uScale');
const uUnlit = gl.getUniformLocation(program, 'uUnlit');
const uCracking = gl.getUniformLocation(program, 'uCracking');
const uCrackTex = gl.getUniformLocation(program, 'uCrackTex');
const uAtlasTex = gl.getUniformLocation(program, 'uAtlasTex');
const uRotY = gl.getUniformLocation(program, 'uRotY');
const uUseVertexColor = gl.getUniformLocation(program, 'uUseVertexColor');
const uCameraPos = gl.getUniformLocation(program, 'uCameraPos');
const uFogColor = gl.getUniformLocation(program, 'uFogColor');
const uFogDensity = gl.getUniformLocation(program, 'uFogDensity');

const crackTextures = [];
(function gerarTexturasRachadura() {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 16;
    const ctx = c.getContext('2d');

    const trincas = [
        [[7, 7], [8, 8]],
        [[6, 7], [8, 7], [7, 8], [9, 8]],
        [[5, 6], [6, 8], [9, 7], [8, 9], [7, 6]],
        [[4, 6], [5, 9], [10, 7], [9, 10], [7, 5], [8, 10]],
        [[3, 5], [4, 9], [11, 6], [10, 11], [6, 4], [9, 11], [5, 7]],
        [[2, 5], [4, 10], [12, 6], [11, 12], [6, 3], [9, 12], [4, 8], [10, 8]],
        [[2, 4], [3, 11], [13, 5], [12, 12], [5, 2], [10, 13], [3, 7], [11, 9], [7, 3]],
        [[1, 4], [3, 12], [14, 5], [12, 13], [5, 1], [10, 14], [2, 8], [12, 9], [7, 2], [8, 13]],
        [[1, 3], [2, 12], [14, 4], [13, 13], [4, 1], [11, 14], [2, 9], [13, 10], [6, 1], [8, 14], [3, 6], [12, 7]],
        [[0, 3], [2, 13], [15, 4], [13, 14], [4, 0], [11, 15], [1, 9], [14, 10], [6, 0], [9, 15], [2, 6], [13, 7], [1, 11], [14, 2]]
    ];

    ctx.clearRect(0, 0, 16, 16);
    for (let stage = 0; stage < 10; stage++) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        for (const [px, py] of trincas[stage]) {
            ctx.fillRect(px, py, 1, 1);
        }

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        crackTextures.push(tex);
    }
})();

// --- 3. DADOS DOS BLOCOS ---
const BLOCK_TYPES = {};
let selectedBlock = null;
const world = new Map();
const worldChunks = new Map();
let assetGeometryCache = new Map();
let rebuildScheduled = false;
let textureAtlas = null;

function texturePath(def, face) {
    const top = typeof def.tex_topo === 'string' ? def.tex_topo : '';
    if (face === 'top') return top;
    if (face === 'base') return typeof def.tex_base === 'string' && def.tex_base ? def.tex_base : top;
    return typeof def.tex_lado === 'string' && def.tex_lado ? def.tex_lado : top;
}

function loadAtlasImage(path) {
    return new Promise((resolve) => {
        if (typeof path !== 'string' || path.trim() === '') { resolve(null); return; }
        const image = new Image();
        image.onload = () => resolve({ path, image });
        image.onerror = () => resolve(null);
        // Data URLs não recebem prefixo nem cache-busting: qualquer alteração
        // no base64 altera a própria URL. URLs HTTP também são preservadas.
        if (/^data:image\//i.test(path) || /^https?:\/\//i.test(path)) {
            image.src = path;
            return;
        }
        const imageUrl = new URL(`../../${path.replace(/^\.?\//, '')}`, import.meta.url);
        imageUrl.searchParams.set('v', String(Date.now()));
        image.src = imageUrl.href;
    });
}

// Atlas único no carregamento: texturas ausentes simplesmente mantêm o fallback de cor.
async function buildTextureAtlas(blockTypes) {
    const paths = new Set();
    for (const def of Object.values(blockTypes)) {
        if (!['bloco', 'minerio'].includes(def.categoria)) continue;
        for (const face of ['top', 'side', 'base']) {
            const path = texturePath(def, face);
            if (path) paths.add(path);
        }
    }
    const loaded = (await Promise.all([...paths].map(loadAtlasImage))).filter(Boolean);
    const blank = document.createElement('canvas');
    blank.width = blank.height = 1;
    blank.getContext('2d').fillStyle = '#ffffff';
    blank.getContext('2d').fillRect(0, 0, 1, 1);

    const tileSize = 32;
    const columns = Math.max(1, Math.ceil(Math.sqrt(loaded.length || 1)));
    const atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = atlasCanvas.height = columns * tileSize;
    const ctx = atlasCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const rects = new Map();
    loaded.forEach(({ path, image }, index) => {
        const x = (index % columns) * tileSize, y = Math.floor(index / columns) * tileSize;
        ctx.drawImage(image, x, y, tileSize, tileSize);
        rects.set(path, { u0: x / atlasCanvas.width, v0: y / atlasCanvas.height, u1: (x + tileSize) / atlasCanvas.width, v1: (y + tileSize) / atlasCanvas.height });
    });

    for (const def of Object.values(blockTypes)) {
        def.atlasTop = rects.get(texturePath(def, 'top')) || null;
        def.atlasSide = rects.get(texturePath(def, 'side')) || null;
        def.atlasBase = rects.get(texturePath(def, 'base')) || null;
    }

    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, loaded.length ? atlasCanvas : blank);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
}

async function carregarBlocos() {
    const arquivos = ['./data/naturais.json', './data/minerios.json'];
    const respostas = await Promise.all(arquivos.map(async (url) => {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Não foi possível carregar ${url}.`);
        return response.json();
    }));

    for (const lista of respostas) {
        for (const bloco of lista) {
            BLOCK_TYPES[bloco.id] = bloco;
        }
    }
}

// Converte RGB float [0..1] em string CSS "rgb(r,g,b)" para o ícone na hotbar/inventário
function rgbFloatToCss([r, g, b]) {
    return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

// Busca os assets criados no Voxel Studio (MySQL -> api/assets.php) e registra no jogo
async function carregarAssetsCustomizados() {
    try {
        const data = await dataStore.bootstrap();
        const assets = data.assets || [];

        for (const asset of assets) {
            const gameBlockId = 1000 + Number(asset.id); // IDs >= 1001 para não colidir com naturais/minérios
            // Assets micro-voxel não precisam de textura. Descarta somente voxels
            // inválidos para impedir que uma entrada legada quebre a malha inteira.
            const voxels = (Array.isArray(asset.voxels) ? asset.voxels : []).filter((voxel) =>
                Number.isInteger(Number(voxel?.x)) && Number.isInteger(Number(voxel?.y)) &&
                Number.isInteger(Number(voxel?.z)) && Array.isArray(voxel?.cor) && voxel.cor.length === 3
            ).map((voxel) => ({ ...voxel, x: Number(voxel.x), y: Number(voxel.y), z: Number(voxel.z) }));
            const isTerrainAsset = ['bloco', 'minerio'].includes(asset.categoria);
            if (!isTerrainAsset && voxels.length === 0) continue;

            // Calcula a cor média dos sub-voxels para cor de ícone e partículas
            let sr = 0, sg = 0, sb = 0;
            for (const v of voxels) {
                sr += v.cor[0];
                sg += v.cor[1];
                sb += v.cor[2];
            }
            const definedColor = Array.isArray(asset.cor) && asset.cor.length === 3 ? asset.cor : null;
            const avgColor = voxels.length ? [sr / voxels.length, sg / voxels.length, sb / voxels.length] : (definedColor || [0.48, 0.62, 0.38]);

            BLOCK_TYPES[gameBlockId] = {
                id: gameBlockId,
                dbId: Number(asset.id),
                nome: asset.nome,
                categoria: asset.categoria, // 'bloco' | 'movel' | 'arma'
                dureza: Number(asset.dureza) || 1.5,
                tex_topo: typeof asset.tex_topo === 'string' ? asset.tex_topo : '',
                tex_lado: typeof asset.tex_lado === 'string' ? asset.tex_lado : '',
                tex_base: typeof asset.tex_base === 'string' ? asset.tex_base : '',
                cor: avgColor,
                corHex: rgbFloatToCss(avgColor),
                solido: asset.categoria !== 'arma',
                isCustomVoxel: !isTerrainAsset,
                voxels
            };
        }

        if (!assets.some(asset => Number(asset.id) === 2)) {
            throw new Error('O asset obrigatório de grama (ID 2) não existe no catálogo.');
        }
        return assets.map(a => 1000 + Number(a.id));
    } catch (erro) {
        console.warn('Não foi possível carregar assets customizados:', erro);
        return [];
    }
}

function setBlock(x, y, z, type) {
    const key = `${x},${y},${z}`;
    if (type === 0) world.delete(key);
    else world.set(key, { x, y, z, type });
    markChunkAndBordersDirty(x, z);
    scheduleChunkRebuild();
}

function getBlock(x, y, z) {
    return world.get(`${x},${y},${z}`);
}

function getChunkKey(cx, cz) {
    return `${cx},${cz}`;
}

function ensureChunk(cx, cz) {
    const key = getChunkKey(cx, cz);
    let chunk = worldChunks.get(key);
    if (!chunk) {
        chunk = { cx, cz, buffer: gl.createBuffer(), vertexCount: 0, dirty: true };
        worldChunks.set(key, chunk);
    }
    return chunk;
}

function markChunkAndBordersDirty(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    ensureChunk(cx, cz).dirty = true;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    if (localX === 0) ensureChunk(cx - 1, cz).dirty = true;
    if (localX === CHUNK_SIZE - 1) ensureChunk(cx + 1, cz).dirty = true;
    if (localZ === 0) ensureChunk(cx, cz - 1).dirty = true;
    if (localZ === CHUNK_SIZE - 1) ensureChunk(cx, cz + 1).dirty = true;
}

function initializeWorldChunks() {
    for (const chunk of worldChunks.values()) gl.deleteBuffer(chunk.buffer);
    worldChunks.clear();
    for (const block of world.values()) {
        ensureChunk(Math.floor(block.x / CHUNK_SIZE), Math.floor(block.z / CHUNK_SIZE)).dirty = true;
    }
}

function rebuildDirtyChunkMeshes() {
    for (const chunk of worldChunks.values()) {
        if (!chunk.dirty) continue;
        const meshData = buildChunkMesh(world, getBlock, BLOCK_TYPES, assetGeometryCache, chunk.cx, chunk.cz);
        chunk.vertexCount = meshData.length / 14;
        gl.bindBuffer(gl.ARRAY_BUFFER, chunk.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, meshData, gl.STATIC_DRAW);
        chunk.dirty = false;
    }
}

function scheduleChunkRebuild() {
    if (rebuildScheduled) return;
    rebuildScheduled = true;
    queueMicrotask(() => {
        rebuildScheduled = false;
        rebuildDirtyChunkMeshes();
    });
}

// --- 4. PLAYER, FÍSICA E COLISÃO ---
const player = {
    x: 0.5, y: 6, z: 0.5, vy: 0,
    yaw: 0, pitch: -0.2,
    width: 0.6, height: 1.7, eyeHeight: 1.5,
    onGround: false
};

function checkCollision(px, py, pz) {
    const hw = player.width / 2;
    const minX = Math.floor(px - hw), maxX = Math.floor(px + hw);
    const minY = Math.floor(py), maxY = Math.floor(py + player.height);
    const minZ = Math.floor(pz - hw), maxZ = Math.floor(pz + hw);

    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            for (let z = minZ; z <= maxZ; z++) {
                if (getBlock(x, y, z)) return true;
            }
        }
    }
    return false;
}

// Evita que uma posição salva antiga (por exemplo, y = 0) deixe a câmera
// dentro da camada de grama ou de qualquer bloco do mapa.
function posicionarJogadorEmLocalSeguro(savedPosition) {
    const savedX = Number(savedPosition?.x);
    const savedY = Number(savedPosition?.y);
    const savedZ = Number(savedPosition?.z);
    const x = Number.isFinite(savedX) ? savedX : 0.5;
    const z = Number.isFinite(savedZ) ? savedZ : 0.5;
    let y = Number.isFinite(savedY) && savedY >= 1.1 ? savedY : 3;

    for (let attempts = 0; attempts < 32; attempts += 1, y += 1) {
        if (!checkCollision(x, y, z)) {
            player.x = x;
            player.y = y;
            player.z = z;
            player.vy = 0;
            player.onGround = false;
            return;
        }
    }

    player.x = 0.5;
    player.y = 35;
    player.z = 0.5;
    player.vy = 0;
    player.onGround = false;
}

function selecionarSlotHotbar(index) {
    const blockIdNaMao = setActiveHotbarSlot(index);
    selectedBlock = blockIdNaMao;

    const hudEl = document.getElementById('blockType');
    if (hudEl) {
        hudEl.textContent = (blockIdNaMao && BLOCK_TYPES[blockIdNaMao])
            ? `${BLOCK_TYPES[blockIdNaMao].nome} (${index + 1})`
            : 'Mão Vazia';
    }
}

function zoneColor(type, selected = false) {
    if (selected) return [1.0, 0.92, 0.18];
    return ({ safe:[0.25,0.8,1], build:[0.3,1,0.45], mine_portal:[0.7,0.35,1], dungeon_entrance:[1,0.45,0.2], pvp:[1,0.18,0.18], npc_hub:[1,0.78,0.2] })[type] || [1,1,1];
}

// Desenha caixas de zona em WebGL com o buffer de linhas já usado pelo alvo.
function renderZoneWireframes() {
    if (gameMode !== 'test' || !zoneEditor) return;
    const zones = [...zoneEditor.zones];
    const selection = zoneEditor.selection();
    if (selection) zones.push(selection);
    if (!zones.length) return;
    bindUnitBuffer(zoneLineBuffer);
    gl.uniform1f(uUnlit, 1.0);
    gl.uniform1f(uCracking, 0.0);
    gl.uniform1f(uRotY, 0.0);
    for (const zone of zones) {
        const x0=zone.minX, y0=zone.minY, z0=zone.minZ, x1=zone.maxX+1, y1=zone.maxY+1, z1=zone.maxZ+1;
        const p=[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]];
        const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
        const data=[];
        for(const [a,b] of edges) for(const point of [p[a],p[b]]) data.push(...point,0,1,0);
        gl.bindBuffer(gl.ARRAY_BUFFER, zoneLineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
        gl.uniform1f(uScale, 1.0);
        gl.uniform3f(uOffset, 0, 0, 0);
        gl.uniform3fv(uColor, zoneColor(zone.tipo, zone === selection));
        gl.drawArrays(gl.LINES, 0, 24);
    }
}

// Sincroniza a mão do jogador quando um item é escolhido diretamente no catálogo criativo.
window.addEventListener('lord-dungeon-hotbar-change', (event) => {
    const { id, index } = event.detail;
    selectedBlock = id;
    const hudEl = document.getElementById('blockType');
    if (hudEl) {
        hudEl.textContent = (id && BLOCK_TYPES[id])
            ? `${BLOCK_TYPES[id].nome} (${index + 1})`
            : 'Mão Vazia';
    }
});

const keys = {};
let gameMode = null; // 'prod' ou 'test'
let brushSize = 1;
let activeLaunch = null;
let rulesEngine = new RulesEngine();
let zoneEditor = null;
let editorBuildMode = true;
let editorFlying = true;
let fillTool = false;
let fillPointA = null;
let officialSpawn = null;
const editorHistory = [];

// Elementos da nova HUD e Menu de Pausa
const editorHud = document.getElementById('editor-hud');
function getRequiredElement(id) {
    const element = document.getElementById(id);
    if (!element) {
        throw new Error(`Elemento obrigatório não encontrado: #${id}. Abra a versão atual de game.html.`);
    }
    return element;
}

const pauseMenu = getRequiredElement('pause-menu');
const pauseSubtitle = document.getElementById('pause-subtitle');
const pauseStatus = document.getElementById('pause-status');
const editorMapStatus = document.getElementById('editor-map-status');
const btnResumeGame = getRequiredElement('btn-resume-game');
const btnSaveGame = getRequiredElement('btn-save-game');
const btnResetTest = getRequiredElement('btn-reset-test');
const btnBackLobby = getRequiredElement('btn-back-lobby');
const btnSaveOfficialMap = getRequiredElement('btn-save-official-map');
const btnReloadOfficialMap = getRequiredElement('btn-reload-official-map');
const btnZoneTool = getRequiredElement('btn-zone-tool');
const btnZoneSave = getRequiredElement('btn-zone-save');
const btnEditorMode = getRequiredElement('btn-editor-mode');
const btnFly = getRequiredElement('btn-fly');
const btnFillTool = getRequiredElement('btn-fill-tool');
const btnSetSpawn = getRequiredElement('btn-set-spawn');
const btnCatalog = getRequiredElement('btn-catalog');
const zoneHud = document.getElementById('zone-hud');

async function carregarRegras() { const d=await dataStore.bootstrap(); if(d.success) rulesEngine=new RulesEngine(d.zones,d.configs,d.drops,d.recipes,d.monsters); return d.zones||[]; }

const hudCharName = document.getElementById('hud-char-name');
const hudCharLevel = document.getElementById('hud-char-level');
const hudCharHp = document.getElementById('hud-char-hp');

function setPauseStatus(msg, type = 'error') {
    if (pauseStatus) {
        pauseStatus.textContent = msg;
        pauseStatus.className = `mc-status ${type}`;
    }
    if (editorMapStatus) {
        editorMapStatus.textContent = msg;
        editorMapStatus.className = type;
    }
}

function serializarMapaOficial() {
    return Array.from(world.values()).flatMap((block) => {
        const dbId = BLOCK_TYPES[block.type]?.dbId;
        return dbId ? [[block.x, block.y, block.z, dbId]] : [];
    });
}

function updateEditorHud() {
    document.getElementById('editor-mode-label').textContent = editorBuildMode ? 'EDITAR MUNDO' : 'TESTAR COMO JOGADOR';
    btnEditorMode.textContent = `Modo Editor: ${editorBuildMode ? 'ON' : 'OFF'}`;
    btnFly.textContent = `Voo: ${editorFlying ? 'ON' : 'OFF'}`;
    btnFillTool.classList.toggle('active', fillTool);
}
function pushHistory(changes) { if (changes.length) { editorHistory.push(changes); if (editorHistory.length > 20) editorHistory.shift(); } }
function editorSetBlock(x, y, z, type, changes) { const before=getBlock(x,y,z); changes.push({x,y,z,before:before?{...before}:null}); setBlock(x,y,z,type); }
function undoEditor() { const changes=editorHistory.pop(); if(!changes) return; for(const change of changes.reverse()) { if(change.before) world.set(`${change.x},${change.y},${change.z}`,change.before); else world.delete(`${change.x},${change.y},${change.z}`); markChunkAndBordersDirty(change.x,change.z); } scheduleChunkRebuild(); setPauseStatus('Última alteração desfeita.','success'); }

async function recarregarMapaOficial() {
    btnReloadOfficialMap.disabled = true;
    try {
        const oficial = await carregarMundoOficial(world, BLOCK_TYPES);
        const spawn = oficial.exists ? oficial.spawn : gerarMundoPlano(world, BLOCK_TYPES);
        officialSpawn = spawn;
        initializeWorldChunks();
        rebuildDirtyChunkMeshes();
        if (spawn) posicionarJogadorEmLocalSeguro(spawn);
        setPauseStatus(oficial.exists ? 'Mapa oficial recarregado.' : 'Ainda não há mapa oficial: terreno padrão carregado.', 'success');
    } catch (error) {
        setPauseStatus(error.message || 'Não foi possível recarregar o mapa oficial.', 'error');
    } finally {
        btnReloadOfficialMap.disabled = false;
    }
}

async function salvarMapaOficial() {
    btnSaveOfficialMap.disabled = true;
    try {
        const payload = {
            slug: 'main', nome: 'Mapa Principal',
            spawn: officialSpawn || { x: Number(player.x.toFixed(2)), y: Number(player.y.toFixed(2)), z: Number(player.z.toFixed(2)) },
            blocks: serializarMapaOficial()
        };
        if (dataStore.offline) {
            await dataStore.saveWorld({ success:true, exists:true, ...payload, updated_at:new Date().toISOString() });
            dataStore.export('world_main', { exists:true, ...payload });
            setPauseStatus(`Mapa salvo localmente (${payload.blocks.length} blocos).`, 'success');
            return;
        }
        const data = await dataStore.saveWorld(payload);
        setPauseStatus(`Mapa oficial salvo (${data.blocks.length} blocos).`, 'success');
    } catch (error) {
        setPauseStatus(error.message || 'Não foi possível salvar o mapa oficial.', 'error');
    } finally {
        btnSaveOfficialMap.disabled = false;
    }
}

function loadLaunchSession() {
    try {
        const raw = sessionStorage.getItem(ACTIVE_LAUNCH_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (!locked && !isInventoryOpen && gameMode) {
        pauseMenu.classList.remove('hidden');
        isMouseDownLeft = false;
    } else if (locked) {
        pauseMenu.classList.add('hidden');
        setPauseStatus('');
    }
});

document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas) {
        player.yaw -= e.movementX * 0.0025;
        player.pitch -= e.movementY * 0.0025;
        player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, player.pitch));
    }
});

document.addEventListener('keydown', (e) => {
    if (gameMode === 'test' && (e.code === 'Tab' || e.code === 'F2')) {
        e.preventDefault(); editorBuildMode = !editorBuildMode; updateEditorHud(); return;
    }
    if (gameMode === 'test' && e.code === 'KeyF') { editorFlying = !editorFlying; updateEditorHud(); return; }
    if (gameMode === 'test' && e.ctrlKey && e.code === 'KeyZ') { e.preventDefault(); undoEditor(); return; }
    if (gameMode === 'test' && e.code === 'KeyQ' && targetBlock) { const b=getBlock(targetBlock.hit.x,targetBlock.hit.y,targetBlock.hit.z); if(b){ selectedBlock=equipCreativeAsset(b.type)||b.type; selecionarSlotHotbar(activeHotbarSlot); } return; }
    if (e.code === 'KeyE' && pauseMenu.classList.contains('hidden')) {
        toggleInventory(canvas);
        selecionarSlotHotbar(activeHotbarSlot);
        return;
    }

    if (gameMode === 'test') {
        if (e.code === 'KeyB') {
            const tamanhos = [1, 3, 6, 9];
            const idxAtual = tamanhos.indexOf(brushSize);
            brushSize = tamanhos[(idxAtual + 1) % tamanhos.length];
            document.getElementById('brushSize').textContent = `${brushSize}x${brushSize}`;
        }
        if (e.code === 'F9') {
            exportarMapaJSON(world, BLOCK_TYPES);
        }
    }

    if (isInventoryOpen || !pauseMenu.classList.contains('hidden')) return;

    keys[e.code] = true;
    if (e.code.startsWith('Digit')) {
        const num = Number(e.code.replace('Digit', ''));
        if (num >= 1 && num <= 9) {
            selecionarSlotHotbar(num - 1);
        }
    }
});

window.addEventListener('wheel', (e) => {
    if (isInventoryOpen || document.pointerLockElement !== canvas) return;

    const slots = document.querySelectorAll('#hotbar .mc-slot');
    let currentIndex = 0;
    slots.forEach((el, i) => {
        if (el.classList.contains('active')) currentIndex = i;
    });

    const dir = e.deltaY > 0 ? 1 : -1;
    const nextIndex = (currentIndex + dir + 9) % 9;
    selecionarSlotHotbar(nextIndex);
}, { passive: true });

document.addEventListener('keyup', (e) => keys[e.code] = false);

// --- 5. RAYCASTING ---
function raycast() {
    let x = Math.floor(player.x);
    let y = Math.floor(player.y + player.eyeHeight);
    let z = Math.floor(player.z);

    const dx = -Math.sin(player.yaw) * Math.cos(player.pitch);
    const dy = Math.sin(player.pitch);
    const dz = -Math.cos(player.yaw) * Math.cos(player.pitch);

    const stepX = Math.sign(dx);
    const stepY = Math.sign(dy);
    const stepZ = Math.sign(dz);

    const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

    let tMaxX = stepX > 0 ? (x + 1 - player.x) * tDeltaX : (player.x - x) * tDeltaX;
    let tMaxY = stepY > 0 ? (y + 1 - (player.y + player.eyeHeight)) * tDeltaY : ((player.y + player.eyeHeight) - y) * tDeltaY;
    let tMaxZ = stepZ > 0 ? (z + 1 - player.z) * tDeltaZ : (player.z - z) * tDeltaZ;

    let lastPos = null;
    let dist = 0;

    while (dist <= 5.5) {
        if (getBlock(x, y, z)) {
            return { hit: { x, y, z }, prev: lastPos };
        }
        lastPos = { x, y, z };

        if (tMaxX < tMaxY) {
            if (tMaxX < tMaxZ) { dist = tMaxX; x += stepX; tMaxX += tDeltaX; }
            else { dist = tMaxZ; z += stepZ; tMaxZ += tDeltaZ; }
        } else {
            if (tMaxY < tMaxZ) { dist = tMaxY; y += stepY; tMaxY += tDeltaY; }
            else { dist = tMaxZ; z += stepZ; tMaxZ += tDeltaZ; }
        }
    }
    return null;
}

// --- 6. QUEBRA E COLOCAÇÃO ---
let isMouseDownLeft = false;
let targetBlock = null;
let breakProgress = 0;

function aplicarPincelEditor(cx, cy, cz, typeId) {
    const inicio = -Math.floor(brushSize / 2);
    const fim = inicio + brushSize - 1;

    const changes=[];
    for (let dx = inicio; dx <= fim; dx++) {
        for (let dz = inicio; dz <= fim; dz++) {
            editorSetBlock(cx + dx, cy, cz + dz, typeId, changes);
        }
    }
    pushHistory(changes);
}

function preencherCaixa(a,b,type) { const changes=[]; for(let x=Math.min(a.x,b.x);x<=Math.max(a.x,b.x);x++)for(let y=Math.min(a.y,b.y);y<=Math.max(a.y,b.y);y++)for(let z=Math.min(a.z,b.z);z<=Math.max(a.z,b.z);z++)editorSetBlock(x,y,z,type,changes); pushHistory(changes); }

window.addEventListener('mousedown', (e) => {
    if (document.pointerLockElement !== canvas) return;

    if (e.button === 1 && gameMode === 'test' && targetBlock) {
        const block=getBlock(targetBlock.hit.x,targetBlock.hit.y,targetBlock.hit.z); if(block){selectedBlock=equipCreativeAsset(block.type)||block.type;selecionarSlotHotbar(activeHotbarSlot);} return;
    }
    if (gameMode === 'test' && zoneEditor?.enabled && targetBlock) {
        zoneEditor.mark(targetBlock.hit, e.button === 2);
        return;
    }

    if (gameMode === 'test' && fillTool && targetBlock && (e.button===0 || e.button===2)) { const point=e.button===0?targetBlock.hit:(targetBlock.prev||targetBlock.hit); if(!fillPointA){fillPointA=point;setPauseStatus('Posição 1 marcada. Clique direito para Posição 2.','success');}else{preencherCaixa(fillPointA,point,e.button===0?0:selectedBlock||0);fillPointA=null;setPauseStatus('Caixa preenchida. Ctrl+Z para desfazer.','success');} return; }

    if (e.button === 0) {
        isMouseDownLeft = true;

        if (gameMode === 'test' && editorBuildMode && targetBlock) {
            aplicarPincelEditor(targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z, 0);
            targetBlock = raycast();
        }
    } else if (e.button === 2 && selectedBlock && targetBlock && targetBlock.prev) {
        if (gameMode === 'test' && editorBuildMode) {
            aplicarPincelEditor(targetBlock.prev.x, targetBlock.prev.y, targetBlock.prev.z, selectedBlock);
            targetBlock = raycast();
        } else if (rulesEngine.canPlaceBlock({ x: targetBlock.prev.x, y: targetBlock.prev.y, z: targetBlock.prev.z, isEditor: false })) {
            setBlock(targetBlock.prev.x, targetBlock.prev.y, targetBlock.prev.z, selectedBlock);
            if (checkCollision(player.x, player.y, player.z)) {
                setBlock(targetBlock.prev.x, targetBlock.prev.y, targetBlock.prev.z, 0);
            } else {
                selectedBlock = consumeActiveItem();
            }
        }
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
        isMouseDownLeft = false;
        breakProgress = 0;
    }
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

// --- 7. MATRIZES 3D ---
function getProjectionMatrix(fov, aspect, near, far) {
    const f = 1.0 / Math.tan(fov / 2);
    return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) / (near - far), -1,
        0, 0, (2 * far * near) / (near - far), 0
    ]);
}

function getViewMatrix() {
    const cy = Math.cos(player.yaw), sy = Math.sin(player.yaw);
    const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);

    const xaxis = [cy, 0, -sy];
    const yaxis = [sy * sp, cp, cy * sp];
    const zaxis = [sy * cp, -sp, cy * cp];
    const camY = player.y + player.eyeHeight;

    return new Float32Array([
        xaxis[0], yaxis[0], zaxis[0], 0,
        xaxis[1], yaxis[1], zaxis[1], 0,
        xaxis[2], yaxis[2], zaxis[2], 0,
        -(xaxis[0] * player.x + xaxis[1] * camY + xaxis[2] * player.z),
        -(yaxis[0] * player.x + yaxis[1] * camY + yaxis[2] * player.z),
        -(zaxis[0] * player.x + zaxis[1] * camY + zaxis[2] * player.z),
        1
    ]);
}

// --- 8. LOOP PRINCIPAL ---
gl.enable(gl.DEPTH_TEST);
gl.enable(gl.CULL_FACE);
gl.cullFace(gl.BACK);
let GRAVITY = 24;
const JUMP_FORCE = 8.5;
let lastTime = performance.now();

function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
    }

    if (document.pointerLockElement === canvas) {
        const isEditor = gameMode === 'test' && editorBuildMode;
        const movement = rulesEngine.getMovementConfig();
        GRAVITY = movement.world_gravity;
        const speed = (isEditor ? 11.0 : movement.player_walk_speed) * dt;
        const forwardX = -Math.sin(player.yaw);
        const forwardZ = -Math.cos(player.yaw);
        const rightX = Math.cos(player.yaw);
        const rightZ = -Math.sin(player.yaw);

        let moveX = 0, moveZ = 0;
        if (keys['KeyW']) { moveX += forwardX; moveZ += forwardZ; }
        if (keys['KeyS']) { moveX -= forwardX; moveZ -= forwardZ; }
        if (keys['KeyA']) { moveX -= rightX; moveZ -= rightZ; }
        if (keys['KeyD']) { moveX += rightX; moveZ += rightZ; }

        const len = Math.hypot(moveX, moveZ);
        if (len > 0) {
            moveX = (moveX / len) * speed;
            moveZ = (moveZ / len) * speed;
        }

        if (isEditor && editorFlying) {
            player.x += moveX;
            player.z += moveZ;
            if (keys['Space']) player.y += speed;
            if (keys['ShiftLeft'] || keys['ShiftRight']) player.y -= speed;
            player.vy = 0;
        } else {
            if (!checkCollision(player.x + moveX, player.y, player.z)) player.x += moveX;
            if (!checkCollision(player.x, player.y, player.z + moveZ)) player.z += moveZ;

            if (keys['Space'] && player.onGround) {
                player.vy = JUMP_FORCE;
                player.onGround = false;
            }

            player.vy -= GRAVITY * dt;
            const nextY = player.y + player.vy * dt;

            if (checkCollision(player.x, nextY, player.z)) {
                if (player.vy < 0) player.onGround = true;
                player.vy = 0;
            } else {
                player.y = nextY;
                player.onGround = false;
            }

            if (player.y < -20) {
                player.x = 0.5; player.y = 8; player.z = 0.5; player.vy = 0;
            }
        }
    }

    const newTarget = raycast();
    if (!newTarget || !targetBlock ||
        newTarget.hit.x !== targetBlock.hit.x ||
        newTarget.hit.y !== targetBlock.hit.y ||
        newTarget.hit.z !== targetBlock.hit.z) {
        breakProgress = 0;
    }
    targetBlock = newTarget;

    if ((gameMode === 'prod' || (gameMode === 'test' && !editorBuildMode)) && isMouseDownLeft && targetBlock) {
        const block = getBlock(targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z);
        if (block && BLOCK_TYPES[block.type] && rulesEngine.canBreakBlock({ x:targetBlock.hit.x,y:targetBlock.hit.y,z:targetBlock.hit.z,block,isEditor:false })) {
            const hardness = BLOCK_TYPES[block.type].dureza;
            breakProgress += dt / hardness;
            if (breakProgress >= 1) {
                const info = BLOCK_TYPES[block.type];
                spawnBreakParticles(targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z, info.cor);
                const dbId = BLOCK_TYPES[block.type]?.dbId;
                for (const drop of rulesEngine.resolveBlockDrops(dbId)) {
                    const gameId = Object.values(BLOCK_TYPES).find(asset => Number(asset.dbId) === Number(drop.asset_id))?.id;
                    if (gameId) for(let i=0;i<drop.qtd;i++) spawnDrop(targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z, gameId, BLOCK_TYPES[gameId].cor);
                }

                setBlock(targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z, 0);
                breakProgress = 0;
                targetBlock = raycast();
            }
        }
    } else {
        breakProgress = 0;
    }

    updateEntities(dt, getBlock, player, (collectedId) => {
        const entrou = addItemToInventory(collectedId);
        if (entrou && !selectedBlock) {
            const slots = document.querySelectorAll('#hotbar .mc-slot');
            slots.forEach((el, i) => {
                if (el.classList.contains('active')) selecionarSlotHotbar(i);
            });
        }
        return entrou;
    });
    const activeZone = rulesEngine.getActiveZone(player.x, player.y, player.z);
    if (zoneHud) { zoneHud.classList.toggle('hidden', !activeZone); zoneHud.textContent = activeZone ? `${activeZone.tipo === 'safe' ? '🛡' : activeZone.tipo === 'build' ? '🔨' : '⚔️'} ${activeZone.nome}` : ''; }

    // Fundo transparente: o gradiente CSS do canvas funciona como céu leve.
    gl.clearColor(0.0, 0.0, 0.0, 0.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uProj, false, getProjectionMatrix(Math.PI / 3, canvas.width / canvas.height, 0.1, 150));
    gl.uniformMatrix4fv(uView, false, getViewMatrix());
    gl.uniform3f(uCameraPos, player.x, player.y + player.eyeHeight, player.z);
    gl.uniform3f(uFogColor, 0.62, 0.72, 0.80);
    gl.uniform1f(uFogDensity, 0.022);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textureAtlas);
    gl.uniform1i(uAtlasTex, 1);

    gl.uniform1f(uUseVertexColor, 1.0);
    gl.uniform1f(uUnlit, 0.0);
    gl.uniform1f(uCracking, 0.0);
    gl.uniform1f(uRotY, 0.0);
    gl.uniform1f(uScale, 1.0);
    gl.uniform3f(uOffset, 0, 0, 0);
    for (const chunk of worldChunks.values()) {
        if (chunk.vertexCount === 0) continue;
        bindChunkBuffer(chunk.buffer);
        gl.drawArrays(gl.TRIANGLES, 0, chunk.vertexCount);
    }

    bindUnitBuffer(cubeBuffer);
    gl.uniform1f(uUseVertexColor, 0.0);

    if (targetBlock && breakProgress > 0) {
        const block = getBlock(targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z);
        if (block && BLOCK_TYPES[block.type]) {
            const stage = Math.min(9, Math.floor(breakProgress * 10));
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, crackTextures[stage]);
            gl.uniform1i(uCrackTex, 0);
            gl.uniform1f(uCracking, 1.0);
            gl.uniform1f(uScale, 1.002);
            gl.uniform3f(uOffset, block.x, block.y, block.z);
            gl.uniform3fv(uColor, BLOCK_TYPES[block.type].cor);
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(-1, -1);
            gl.drawArrays(gl.TRIANGLES, 0, 36);
            gl.disable(gl.POLYGON_OFFSET_FILL);

            gl.depthMask(true);
            gl.disable(gl.BLEND);
        }
    }

    gl.uniform1f(uCracking, 0.0);

    for (const p of particles) {
        gl.uniform1f(uRotY, 0.0);
        gl.uniform1f(uScale, p.size);
        gl.uniform3f(uOffset, p.x - 0.5, p.y - 0.5, p.z - 0.5);
        gl.uniform3f(uColor, p.color[0] * 0.9, p.color[1] * 0.9, p.color[2] * 0.9);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
    }

    for (const d of drops) {
        const bobbing = Math.sin(d.age * 3.5) * 0.05;
        gl.uniform1f(uRotY, d.rotY);
        gl.uniform1f(uScale, 0.28);
        gl.uniform3f(uOffset, d.x - 0.5, d.y + bobbing - 0.5, d.z - 0.5);
        gl.uniform3fv(uColor, d.color);
        gl.drawArrays(gl.TRIANGLES, 0, 36);
    }
    gl.uniform1f(uRotY, 0.0);

    if (targetBlock) {
        bindUnitBuffer(outlineBuffer);
        gl.uniform1f(uUnlit, 1.0);
        gl.uniform1f(uScale, 1.004);
        gl.uniform3f(uOffset, targetBlock.hit.x, targetBlock.hit.y, targetBlock.hit.z);
        gl.uniform3f(uColor, 0.05, 0.05, 0.05);
        gl.drawArrays(gl.LINES, 0, 24);
    }
    renderZoneWireframes();

    requestAnimationFrame(loop);
}

// --- 9. SALVAMENTO DE PROGRESSO DO PERSONAGEM ---
async function salvarProgressoPersonagem() {
    if (gameMode === 'test') {
        await salvarMapaOficial();
        return;
    }

    if (!activeLaunch || !activeLaunch.character) return;

    const char = activeLaunch.character;
    char.position = {
        x: Number(player.x.toFixed(2)),
        y: Number(player.y.toFixed(2)),
        z: Number(player.z.toFixed(2))
    };
    char.inventory = inventory;

    // Atualiza na sessão atual
    sessionStorage.setItem(ACTIVE_LAUNCH_KEY, JSON.stringify(activeLaunch));

    // Modo Offline: salva no localStorage
    if (!activeLaunch.account || activeLaunch.account.mode !== 'online_account') {
        const key = `${CHARS_STORAGE_KEY}_guest_offline`;
        try {
            const list = JSON.parse(localStorage.getItem(key) || '[]');
            const idx = list.findIndex(c => String(c.id) === String(char.id));
            if (idx >= 0) list[idx] = char;
            localStorage.setItem(key, JSON.stringify(list));
            setPauseStatus('Progresso salvo localmente!', 'success');
        } catch {
            setPauseStatus('Erro ao salvar localmente.', 'error');
        }
        return;
    }

    // Conta Online: envia PUT para /api/characters.php
    btnSaveGame.disabled = true;
    btnSaveGame.textContent = 'Salvando...';
    try {
        const res = await fetch(API_CHARACTERS_URL, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
                id: char.id,
                position: char.position,
                stats: char.stats,
                professions: char.professions,
                inventory: char.inventory,
                equipment: char.equipment
            })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.success) {
            throw new Error(data?.message || 'Falha ao salvar no servidor.');
        }
        setPauseStatus('Progresso salvo no servidor!', 'success');
    } catch (err) {
        setPauseStatus(err.message, 'error');
    } finally {
        btnSaveGame.disabled = false;
        btnSaveGame.textContent = '💾 Salvar Progresso';
    }
}

// --- 10. INICIALIZAÇÃO ASSÍNCRONA ---
async function iniciarJogo() {
    activeLaunch = loadLaunchSession();

    // Se abrir game.html direto sem passar pelo Lobby, redireciona de volta
    if (!activeLaunch) {
        window.location.href = LOBBY_URL;
        return;
    }

    await carregarAssetsCustomizados();
    const bootstrapZones = await carregarRegras();
    textureAtlas = await buildTextureAtlas(BLOCK_TYPES);
    assetGeometryCache = createAssetGeometryCache(BLOCK_TYPES);

    const isEditor = activeLaunch.mode === 'editor' && activeLaunch.account?.role === 'admin';

    // A UI recebe explicitamente o modo: no editor ela usa uma hotbar temporária
    // e o catálogo vindo da API; no jogo normal, somente a bolsa do personagem.
    initUI(BLOCK_TYPES, { editorMode: isEditor });

    if (isEditor) {
        // --- MODO EDITOR ---
        gameMode = 'test';
        const oficial = await carregarMundoOficial(world, BLOCK_TYPES);
        const spawn = oficial.exists ? oficial.spawn : gerarMundoPlano(world, BLOCK_TYPES);
        officialSpawn = spawn;
        editorHud.classList.remove('hidden');
        btnResetTest.classList.remove('hidden');
        hudCharName.textContent = activeLaunch.account?.username || 'Admin';
        hudCharLevel.textContent = 'EDITOR';
        hudCharHp.textContent = 'Voo Livre';
        pauseSubtitle.textContent = 'Modo Editor de Mapa';

        posicionarJogadorEmLocalSeguro(spawn);
        updateEditorHud();
        zoneEditor = new ZoneEditorController({
            apiUrl: API_ZONES_URL,
            view: new ZoneOverlayView(document.getElementById('zone-overlay')),
            onChange: (zones) => { rulesEngine.zones = zones; }
        });
        zoneEditor.setZones(bootstrapZones);
    } else {
        // --- MODO JOGO (PRODUÇÃO) ---
        gameMode = 'prod';
        const oficial = await carregarMundoOficial(world, BLOCK_TYPES);
        const officialSpawn = oficial.exists ? oficial.spawn : gerarMundoPlano(world, BLOCK_TYPES);

        const char = activeLaunch.character;
        hudCharName.textContent = char?.name || 'Aventureiro';
        hudCharLevel.textContent = `Nv. ${char?.level || 1}`;
        hudCharHp.textContent = `HP: ${char?.stats?.hp ?? 100}/${char?.stats?.maxHp ?? 100}`;
        pauseSubtitle.textContent = `${char?.name || 'Aventureiro'} • Reino de Aethelgard`;

        // Restaura inventário salvo se o personagem já tiver itens
        if (Array.isArray(char?.inventory) && char.inventory.length === 36) {
            for (let i = 0; i < 36; i++) {
                const item = char.inventory[i];
                inventory[i] = item && BLOCK_TYPES[item.id] ? item : null;
            }
        }

        // Personagens recém-criados usam o spawn oficial; saves existentes preservam posição.
        const pos = char?.position;
        const isNewCharacter = !pos || (Number(pos.x) === 0 && Number(pos.y) === 10 && Number(pos.z) === 0);
        posicionarJogadorEmLocalSeguro(isNewCharacter ? officialSpawn : pos);
    }

    player.vy = 0;
    // O save é aplicado após a criação dos slots; redesenha a bolsa real agora.
    renderInventoryUI();
    initializeWorldChunks();
    rebuildDirtyChunkMeshes();
    selecionarSlotHotbar(0);

    // Eventos dos botões do Menu de Pausa
    btnResumeGame.addEventListener('click', () => {
        canvas.requestPointerLock();
    });

    btnSaveGame.addEventListener('click', salvarProgressoPersonagem);

    btnResetTest.addEventListener('click', recarregarMapaOficial);
    btnSaveOfficialMap.addEventListener('click', salvarMapaOficial);
    btnReloadOfficialMap.addEventListener('click', recarregarMapaOficial);
    btnEditorMode.addEventListener('click', () => { editorBuildMode=!editorBuildMode; updateEditorHud(); });
    btnFly.addEventListener('click', () => { editorFlying=!editorFlying; updateEditorHud(); });
    btnFillTool.addEventListener('click', () => { fillTool=!fillTool; fillPointA=null; updateEditorHud(); setPauseStatus(fillTool?'Preencher Caixa: esquerdo define Posição 1, direito define Posição 2.':'Ferramenta 1x1 ativa.','success'); });
    btnSetSpawn.addEventListener('click', () => { officialSpawn={x:Number(player.x.toFixed(2)),y:Number(player.y.toFixed(2)),z:Number(player.z.toFixed(2))}; setPauseStatus('Spawn global definido. Salve o mapa para publicar.','success'); });
    btnCatalog.addEventListener('click', () => toggleInventory(canvas));
    btnZoneTool.addEventListener('click', () => {
        if (!zoneEditor) return;
        const active = zoneEditor.toggle();
        btnZoneTool.textContent = active ? '▣ Modo Blocos' : '▦ Modo Zonas';
        setPauseStatus(active ? 'Zonas: clique esquerdo define A e direito define B.' : 'Modo de blocos ativo.', 'success');
    });
    btnZoneSave.addEventListener('click', async () => {
        if (!zoneEditor?.selection()) return setPauseStatus('Defina os pontos A e B primeiro.', 'error');
        const nome = prompt('Nome da zona:', 'Área de Construção');
        if (!nome) return;
        const tipo = prompt('Tipo: safe, build, mine_portal, dungeon_entrance, pvp, npc_hub', 'build');
        try {
            if (dataStore.offline) {
                const zone={...zoneEditor.selection(),id:Math.max(0,...zoneEditor.zones.map(z=>Number(z.id)||0))+1,nome,tipo,prioridade:0,regras:{}};
                zoneEditor.zones.push(zone); rulesEngine.zones=zoneEditor.zones; zoneEditor.draw();
                await dataStore.saveZones(zoneEditor.zones); dataStore.export('zones',{zones:zoneEditor.zones});
            } else await zoneEditor.save({ nome, tipo, prioridade: 0, regras: {} });
            setPauseStatus('Zonas salvas.', 'success');
        }
        catch (e) { setPauseStatus(e.message, 'error'); }
    });

    btnBackLobby.addEventListener('click', () => {
        window.location.href = LOBBY_URL;
    });

    // Inicia já exibindo o menu de pausa (clique em "Continuar Jogando" para travar o mouse na tela)
    pauseMenu.classList.remove('hidden');

    lastTime = performance.now();
    requestAnimationFrame(loop);
}

iniciarJogo();
