// /src/js/voxelStudio.js
// Editor Voxel 16x16x16 WebGL exclusivo para administradores (role === 'admin')

const SESSION_KEY = 'lord_dungeon_session_v1';
const API_ASSETS_URL = new URL('../../api/assets.php', import.meta.url).href;
const LOBBY_URL = new URL('../../lobby.html', import.meta.url).href;

const GRID_SIZE = 16;

// --- 1. VERIFICAÇÃO DE SEGURANÇA (SOMENTE ADMIN) ---
async function verifyAdminAccess() {
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        const session = raw ? JSON.parse(raw) : null;

        if (!session || session.mode !== 'online_account' || session.role !== 'admin') {
            window.location.href = LOBBY_URL;
            return false;
        }

        // Valida também no servidor PHP ($_SESSION['role'] === 'admin' no banco)
        const res = await fetch(`${API_ASSETS_URL}?check_admin=1`, {
            credentials: 'same-origin'
        });
        if (!res.ok) {
            window.location.href = LOBBY_URL;
            return false;
        }

        document.getElementById('admin-user-label').textContent = `🛡 Admin: ${session.username}`;
        return true;
    } catch {
        window.location.href = LOBBY_URL;
        return false;
    }
}

// --- 2. ESTADO DO EDITOR ---
const voxels = new Map(); // chave "x,y,z" -> { x, y, z, cor: [r,g,b] }
let currentTool = 'add'; // 'add' | 'erase' | 'paint' | 'pick'
let currentColorHex = '#8b5a2b';
let mirrorX = false;
let showGrid = true;
const TEXTURE_SIZE = 16;
const textureFaces = {
    topo: document.createElement('canvas'),
    lado: document.createElement('canvas'),
    base: document.createElement('canvas')
};
Object.values(textureFaces).forEach(face => { face.width = face.height = TEXTURE_SIZE; });
let activeTextureFace = 'topo';

function isTextureCategory() {
    return ['bloco', 'minerio'].includes(document.getElementById('asset-category').value);
}

function fillTextureFace(face, hex = currentColorHex) {
    const ctx = textureFaces[face].getContext('2d');
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
}

function renderTextureEditor() {
    const output = document.getElementById('textureCanvas');
    const ctx = output.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, output.width, output.height);
    ctx.drawImage(textureFaces[activeTextureFace], 0, 0, output.width, output.height);
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i <= TEXTURE_SIZE; i++) {
        const p = i * output.width / TEXTURE_SIZE;
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, output.height); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(output.width, p); ctx.stroke();
    }
}

function setStudioMode() {
    const textureMode = isTextureCategory();
    document.getElementById('texture-editor').classList.toggle('hidden', !textureMode);
    document.querySelector('.tool-grid').classList.toggle('hidden', textureMode);
    document.querySelector('.preset-btns').parentElement.classList.toggle('hidden', textureMode);
    document.querySelectorAll('.checkbox-label').forEach(el => el.closest('.control-group').classList.toggle('hidden', textureMode));
    if (textureMode) renderTextureEditor();
}

function paintTexturePixel(event) {
    const output = document.getElementById('textureCanvas');
    const rect = output.getBoundingClientRect();
    const x = Math.max(0, Math.min(15, Math.floor((event.clientX - rect.left) * TEXTURE_SIZE / rect.width)));
    const y = Math.max(0, Math.min(15, Math.floor((event.clientY - rect.top) * TEXTURE_SIZE / rect.height)));
    const ctx = textureFaces[activeTextureFace].getContext('2d');
    if (currentTool === 'pick') {
        const pixel = ctx.getImageData(x, y, 1, 1).data;
        setColorHex(rgbFloatToHex([pixel[0] / 255, pixel[1] / 255, pixel[2] / 255]));
    } else if (currentTool === 'erase') {
        ctx.clearRect(x, y, 1, 1);
    } else {
        ctx.fillStyle = currentColorHex;
        ctx.fillRect(x, y, 1, 1);
    }
    renderTextureEditor();
}

function textureFaceData(face) {
    return textureFaces[face].toDataURL('image/png');
}

async function loadTextureFaces(asset) {
    const root = new URL('../../', import.meta.url);
    // Cada face começa válida; se uma imagem antiga estiver ausente, o submit ainda
    // enviará três PNGs 16x16 completos em vez de zerar uma coluna no banco.
    ['topo', 'lado', 'base'].forEach(face => fillTextureFace(face));
    await Promise.all(['topo', 'lado', 'base'].map(face => new Promise(resolve => {
        const path = asset[`tex_${face}`] || asset.tex_topo;
        if (!path) { resolve(); return; }
        const image = new Image();
        image.onload = () => {
            const ctx = textureFaces[face].getContext('2d');
            ctx.clearRect(0, 0, 16, 16);
            ctx.drawImage(image, 0, 0, 16, 16);
            resolve();
        };
        image.onerror = () => resolve();
        if (/^data:image\//i.test(path) || /^https?:\/\//i.test(path)) {
            image.src = path;
        } else {
            const imageUrl = new URL(path, root);
            imageUrl.searchParams.set('t', String(Date.now()));
            image.src = imageUrl.href;
        }
    })));
    renderTextureEditor();
}

// Câmera Orbital em torno do centro (8, 6, 8)
const camera = {
    targetX: 8,
    targetY: 6,
    targetZ: 8,
    yaw: 0.65,
    pitch: 0.45,
    distance: 26
};

// --- 3. UTILITÁRIOS DE COR ---
function hexToRgbFloat(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return [
        ((num >> 16) & 255) / 255,
        ((num >> 8) & 255) / 255,
        (num & 255) / 255
    ];
}

function rgbFloatToHex([r, g, b]) {
    const toHex = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function setColorHex(hex) {
    currentColorHex = hex.toLowerCase();
    document.getElementById('color-picker').value = currentColorHex;
    document.getElementById('color-hex').textContent = currentColorHex.toUpperCase();
}

// --- 4. MANIPULAÇÃO DE VOXELS ---
function updateVoxelCounter() {
    document.getElementById('voxel-counter').textContent = `Voxels: ${voxels.size}`;
}

function setVoxel(x, y, z, colorFloat) {
    if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE || z < 0 || z >= GRID_SIZE) return;
    const key = `${x},${y},${z}`;
    if (!colorFloat) {
        voxels.delete(key);
    } else {
        voxels.set(key, { x, y, z, cor: [...colorFloat] });
    }
    isMeshDirty = true;
    updateVoxelCounter();
}

function applyToolAt(hit, prev) {
    const color = hexToRgbFloat(currentColorHex);

    if (currentTool === 'add' && prev) {
        setVoxel(prev.x, prev.y, prev.z, color);
        if (mirrorX) {
            setVoxel(GRID_SIZE - 1 - prev.x, prev.y, prev.z, color);
        }
    } else if (currentTool === 'erase' && hit && hit.y >= 0) {
        setVoxel(hit.x, hit.y, hit.z, null);
        if (mirrorX) {
            setVoxel(GRID_SIZE - 1 - hit.x, hit.y, hit.z, null);
        }
    } else if (currentTool === 'paint' && hit && hit.y >= 0) {
        setVoxel(hit.x, hit.y, hit.z, color);
        if (mirrorX) {
            setVoxel(GRID_SIZE - 1 - hit.x, hit.y, hit.z, color);
        }
    } else if (currentTool === 'pick' && hit && hit.y >= 0) {
        const v = voxels.get(`${hit.x},${hit.y},${hit.z}`);
        if (v) {
            setColorHex(rgbFloatToHex(v.cor));
            selectTool('add');
        }
    }
}

// --- 5. SETUP WEBGL ---
const canvas = document.getElementById('studioCanvas');
const gl = canvas.getContext('webgl');

const vsSource = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    uniform mat4 uProj;
    uniform mat4 uView;
    uniform vec3 uOffset;
    uniform float uScale;
    uniform vec3 uColor;
    uniform float uUseVertexColor;
    varying float vLight;
    varying vec3 vColor;
    void main() {
        vec3 pos = aPos * uScale + uOffset;
        gl_Position = uProj * uView * vec4(pos, 1.0);
        vec3 lightDir = normalize(vec3(0.45, 1.0, 0.35));
        vLight = 0.52 + 0.48 * max(dot(aNormal, lightDir), 0.0);
        vColor = mix(uColor, aColor, uUseVertexColor);
    }
`;

const fsSource = `
    precision mediump float;
    uniform float uUnlit;
    varying float vLight;
    varying vec3 vColor;
    void main() {
        float light = mix(vLight, 1.0, uUnlit);
        gl_FragColor = vec4(vColor * light, 1.0);
    }
`;

function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
}

const program = gl.createProgram();
gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vsSource));
gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fsSource));
gl.linkProgram(program);
gl.useProgram(program);

const aPos = gl.getAttribLocation(program, 'aPos');
const aNormal = gl.getAttribLocation(program, 'aNormal');
const aColor = gl.getAttribLocation(program, 'aColor');
gl.enableVertexAttribArray(aPos);
gl.enableVertexAttribArray(aNormal);

const uProj = gl.getUniformLocation(program, 'uProj');
const uView = gl.getUniformLocation(program, 'uView');
const uOffset = gl.getUniformLocation(program, 'uOffset');
const uScale = gl.getUniformLocation(program, 'uScale');
const uColor = gl.getUniformLocation(program, 'uColor');
const uUseVertexColor = gl.getUniformLocation(program, 'uUseVertexColor');
const uUnlit = gl.getUniformLocation(program, 'uUnlit');

// Contorno do voxel apontado
const outlineData = new Float32Array([
    0,0,0, 0,1,0, 1,0,0, 0,1,0, 1,0,0, 0,1,0, 1,0,1, 0,1,0, 1,0,1, 0,1,0, 0,0,1, 0,1,0, 0,0,1, 0,1,0, 0,0,0, 0,1,0,
    0,1,0, 0,1,0, 1,1,0, 0,1,0, 1,1,0, 0,1,0, 1,1,1, 0,1,0, 1,1,1, 0,1,0, 0,1,1, 0,1,0, 0,1,1, 0,1,0, 0,1,0, 0,1,0,
    0,0,0, 0,1,0, 0,1,0, 0,1,0, 1,0,0, 0,1,0, 1,1,0, 0,1,0, 1,0,1, 0,1,0, 1,1,1, 0,1,0, 0,0,1, 0,1,0, 0,1,1, 0,1,0
]);
const outlineBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, outlineBuffer);
gl.bufferData(gl.ARRAY_BUFFER, outlineData, gl.STATIC_DRAW);

// Grade 16x16 no plano Y=0
const gridVerts = [];
for (let i = 0; i <= GRID_SIZE; i++) {
    gridVerts.push(i, 0, 0, 0, 1, 0, i, 0, GRID_SIZE, 0, 1, 0);
    gridVerts.push(0, 0, i, 0, 1, 0, GRID_SIZE, 0, i, 0, 1, 0);
}
const gridBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gridVerts), gl.STATIC_DRAW);
const gridVertexCount = gridVerts.length / 6;

// Malha otimizada dos sub-voxels
const FACES = [
    { dir: [0, 0, 1],  normal: [0, 0, 1],  verts: [[0,0,1],[1,0,1],[1,1,1],[0,0,1],[1,1,1],[0,1,1]] },
    { dir: [0, 0, -1], normal: [0, 0, -1], verts: [[1,0,0],[0,0,0],[0,1,0],[1,0,0],[0,1,0],[1,1,0]] },
    { dir: [0, 1, 0],  normal: [0, 1, 0],  verts: [[0,1,1],[1,1,1],[1,1,0],[0,1,1],[1,1,0],[0,1,0]] },
    { dir: [0, -1, 0], normal: [0, -1, 0], verts: [[0,0,0],[1,0,0],[1,0,1],[0,0,0],[1,0,1],[0,0,1]] },
    { dir: [1, 0, 0],  normal: [1, 0, 0],  verts: [[1,0,1],[1,0,0],[1,1,0],[1,0,1],[1,1,0],[1,1,1]] },
    { dir: [-1, 0, 0], normal: [-1, 0, 0], verts: [[0,0,0],[0,0,1],[0,1,1],[0,0,0],[0,1,1],[0,1,0]] }
];

const meshBuffer = gl.createBuffer();
let meshVertexCount = 0;
let isMeshDirty = true;

function rebuildStudioMesh() {
    const data = [];
    for (const v of voxels.values()) {
        const [r, g, b] = v.cor;
        for (const f of FACES) {
            const nx = v.x + f.dir[0];
            const ny = v.y + f.dir[1];
            const nz = v.z + f.dir[2];
            if (voxels.has(`${nx},${ny},${nz}`)) continue;
            for (const p of f.verts) {
                data.push(v.x + p[0], v.y + p[1], v.z + p[2], f.normal[0], f.normal[1], f.normal[2], r, g, b);
            }
        }
    }
    const arr = new Float32Array(data);
    meshVertexCount = arr.length / 9;
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    isMeshDirty = false;
}

// --- 6. MATRIZES & RAYCAST COM O MOUSE ---
function getCameraEye() {
    const cp = Math.cos(camera.pitch);
    return [
        camera.targetX + camera.distance * Math.sin(camera.yaw) * cp,
        camera.targetY + camera.distance * Math.sin(camera.pitch),
        camera.targetZ + camera.distance * Math.cos(camera.yaw) * cp
    ];
}

function getProjMatrix(aspect) {
    const fov = Math.PI / 3.5;
    const near = 0.1, far = 200;
    const f = 1.0 / Math.tan(fov / 2);
    return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) / (near - far), -1,
        0, 0, (2 * far * near) / (near - far), 0
    ]);
}

function getViewMatrix() {
    const eye = getCameraEye();
    const target = [camera.targetX, camera.targetY, camera.targetZ];
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz);
    zx /= len; zy /= len; zz /= len;

    let xx = zz, xy = 0, xz = -zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
        xx, yx, zx, 0,
        xy, yy, zy, 0,
        xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
        1
    ]);
}

function screenToRay(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;

    const eye = getCameraEye();
    const target = [camera.targetX, camera.targetY, camera.targetZ];
    let fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
    let fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;

    let rx = -fz, ry = 0, rz = fx;
    let rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; rz /= rl;

    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const fov = Math.PI / 3.5;
    const tanHalf = Math.tan(fov / 2);
    const aspect = rect.width / rect.height;

    const dx = fx + rx * ndcX * tanHalf * aspect + ux * ndcY * tanHalf;
    const dy = fy + ry * ndcX * tanHalf * aspect + uy * ndcY * tanHalf;
    const dz = fz + rz * ndcX * tanHalf * aspect + uz * ndcY * tanHalf;
    const dl = Math.hypot(dx, dy, dz);

    return { origin: eye, dir: [dx / dl, dy / dl, dz / dl] };
}

function raycastStudio(clientX, clientY) {
    const { origin, dir } = screenToRay(clientX, clientY);
    let x = Math.floor(origin[0]);
    let y = Math.floor(origin[1]);
    let z = Math.floor(origin[2]);

    const stepX = Math.sign(dir[0]), stepY = Math.sign(dir[1]), stepZ = Math.sign(dir[2]);
    const tDeltaX = stepX !== 0 ? Math.abs(1 / dir[0]) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / dir[1]) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir[2]) : Infinity;

    let tMaxX = stepX > 0 ? (x + 1 - origin[0]) * tDeltaX : (origin[0] - x) * tDeltaX;
    let tMaxY = stepY > 0 ? (y + 1 - origin[1]) * tDeltaY : (origin[1] - y) * tDeltaY;
    let tMaxZ = stepZ > 0 ? (z + 1 - origin[2]) * tDeltaZ : (origin[2] - z) * tDeltaZ;

    let prev = null;
    let dist = 0;

    while (dist < 80) {
        // Verifica colisão com voxel existente ou com o chão base (y === -1 dentro de 0..15)
        const inBoundsXZ = x >= 0 && x < GRID_SIZE && z >= 0 && z < GRID_SIZE;
        if (inBoundsXZ && y >= 0 && y < GRID_SIZE && voxels.has(`${x},${y},${z}`)) {
            return { hit: { x, y, z }, prev };
        }
        if (inBoundsXZ && y === -1 && prev && prev.y === 0) {
            return { hit: { x, y: -1, z }, prev };
        }

        prev = { x, y, z };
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

// --- 7. CONTROLES DE MOUSE E TECLADO NO VIEWPORT ---
let isOrbiting = false;
let lastMouseX = 0, lastMouseY = 0;
let hoverTarget = null;

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
    if (e.button === 1) {
        isOrbiting = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    } else if (e.button === 0 && hoverTarget) {
        applyToolAt(hoverTarget.hit, hoverTarget.prev);
        hoverTarget = raycastStudio(e.clientX, e.clientY);
    }
});

window.addEventListener('mousemove', (e) => {
    if (isOrbiting) {
        camera.yaw -= (e.clientX - lastMouseX) * 0.008;
        camera.pitch = Math.max(-1.4, Math.min(1.4, camera.pitch + (e.clientY - lastMouseY) * 0.008));
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        return;
    }
    if (e.target === canvas) {
        hoverTarget = raycastStudio(e.clientX, e.clientY);
    }
});

window.addEventListener('mouseup', () => { isOrbiting = false; });

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camera.distance = Math.max(6, Math.min(55, camera.distance + e.deltaY * 0.02));
}, { passive: false });

window.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT') return;
    if (e.code === 'KeyW') camera.targetY = Math.min(16, camera.targetY + 1);
    if (e.code === 'KeyS') camera.targetY = Math.max(0, camera.targetY - 1);
});

// --- 8. RENDER LOOP ---
gl.enable(gl.DEPTH_TEST);
gl.enable(gl.CULL_FACE);

function render() {
    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
    }

    if (isMeshDirty) rebuildStudioMesh();

    gl.clearColor(0.08, 0.1, 0.13, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uProj, false, getProjMatrix(canvas.width / canvas.height));
    gl.uniformMatrix4fv(uView, false, getViewMatrix());

    // Grade base
    if (showGrid) {
        gl.disableVertexAttribArray(aColor);
        gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 24, 12);
        gl.uniform1f(uUseVertexColor, 0.0);
        gl.uniform1f(uUnlit, 1.0);
        gl.uniform1f(uScale, 1.0);
        gl.uniform3f(uOffset, 0, 0, 0);
        gl.uniform3f(uColor, 0.25, 0.3, 0.38);
        gl.drawArrays(gl.LINES, 0, gridVertexCount);
    }

    // Modelo Voxel
    if (meshVertexCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 36, 0);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 36, 12);
        gl.enableVertexAttribArray(aColor);
        gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 36, 24);
        gl.uniform1f(uUseVertexColor, 1.0);
        gl.uniform1f(uUnlit, 0.0);
        gl.uniform1f(uScale, 1.0);
        gl.uniform3f(uOffset, 0, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, meshVertexCount);
    }

    // Preview do cursor 3D
    if (hoverTarget) {
        const targetPos = (currentTool === 'add' && hoverTarget.prev) ? hoverTarget.prev : hoverTarget.hit;
        if (targetPos && targetPos.x >= 0 && targetPos.x < GRID_SIZE && targetPos.y >= 0 && targetPos.y < GRID_SIZE && targetPos.z >= 0 && targetPos.z < GRID_SIZE) {
            gl.disableVertexAttribArray(aColor);
            gl.bindBuffer(gl.ARRAY_BUFFER, outlineBuffer);
            gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
            gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 24, 12);
            gl.uniform1f(uUseVertexColor, 0.0);
            gl.uniform1f(uUnlit, 1.0);
            gl.uniform1f(uScale, 1.01);
            gl.uniform3f(uOffset, targetPos.x, targetPos.y, targetPos.z);
            gl.uniform3f(uColor, 1.0, 1.0, 0.3);
            gl.drawArrays(gl.LINES, 0, 24);
        }
    }

    requestAnimationFrame(render);
}

// --- 9. UI, PALETA, PRESETS E SALVAMENTO ---
const PALETTE_COLORS = [
    '#8b5a2b', '#5c3a1a', '#c29b61', '#4d7c3f', '#2f5226', '#7d7d7d', '#4a4a4a', '#b8b8b8',
    '#b83227', '#e06d24', '#e8c538', '#368cbf', '#264b8a', '#7c43bd', '#f4f4f4', '#1c1c1c'
];

function selectTool(tool) {
    currentTool = tool;
    document.querySelectorAll('.tool-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.tool === tool);
    });
}

function buildPresets() {
    document.getElementById('btn-preset-clear').addEventListener('click', () => {
        voxels.clear();
        isMeshDirty = true;
        updateVoxelCounter();
    });

    document.getElementById('btn-preset-floor').addEventListener('click', () => {
        voxels.clear();
        const c = hexToRgbFloat(currentColorHex);
        for (let x = 0; x < GRID_SIZE; x++) {
            for (let z = 0; z < GRID_SIZE; z++) setVoxel(x, 0, z, c);
        }
    });

    document.getElementById('btn-preset-sword').addEventListener('click', () => {
        voxels.clear();
        const wood = hexToRgbFloat('#6b4423');
        const gold = hexToRgbFloat('#e8c538');
        const steel = hexToRgbFloat('#cbd5e1');
        // Cabo e guarda
        for (let i = 1; i <= 3; i++) setVoxel(i, i, 8, wood);
        for (let i = 3; i <= 6; i++) setVoxel(i, 7 - i, 8, gold);
        // Lâmina diagonal
        for (let i = 5; i <= 13; i++) {
            setVoxel(i, i, 8, steel);
            if (i < 13) { setVoxel(i + 1, i, 8, steel); setVoxel(i, i + 1, 8, steel); }
        }
    });

    document.getElementById('btn-preset-anvil').addEventListener('click', () => {
        voxels.clear();
        const darkIron = hexToRgbFloat('#3b3f46');
        const topIron = hexToRgbFloat('#646b75');
        for (let x = 3; x <= 12; x++) for (let z = 5; z <= 10; z++) setVoxel(x, 0, z, darkIron);
        for (let x = 5; x <= 10; x++) for (let z = 6; z <= 9; z++) for (let y = 1; y <= 3; y++) setVoxel(x, y, z, darkIron);
        for (let x = 2; x <= 14; x++) for (let z = 4; z <= 11; z++) for (let y = 4; y <= 6; y++) setVoxel(x, y, z, topIron);
    });
}

async function loadSavedAssetsList() {
    const listEl = document.getElementById('saved-assets-list');
    try {
        const res = await fetch(API_ASSETS_URL, { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.success) {
            throw new Error(data?.message || `Falha ao carregar catálogo (HTTP ${res.status}).`);
        }
        const assets = data.assets || [];

        if (assets.length === 0) {
            listEl.innerHTML = '<p class="empty-note">Nenhum asset customizado salvo ainda.</p>';
            return;
        }

        listEl.innerHTML = assets.map(a => `
            <div class="saved-item">
                <div class="saved-item-info" data-load-id="${a.id}">
                    <strong>#${a.id} • ${a.nome}</strong>
                    <small>${a.categoria.toUpperCase()} • ${(Array.isArray(a.voxels) ? a.voxels.length : 0)} voxels</small>
                </div>
                <button type="button" class="btn-del-asset" data-del-id="${a.id}" title="Excluir">🗑</button>
            </div>
        `).join('');

        listEl.querySelectorAll('[data-load-id]').forEach(el => {
            el.addEventListener('click', async () => {
                const found = assets.find(x => x.id === Number(el.dataset.loadId));
                if (!found) return;
                document.getElementById('asset-id').value = found.id;
                document.getElementById('asset-name').value = found.nome;
                document.getElementById('asset-category').value = found.categoria;
                document.getElementById('asset-hardness').value = found.dureza;
                voxels.clear();
                for (const v of (Array.isArray(found.voxels) ? found.voxels : [])) {
                    if (Number.isInteger(Number(v?.x)) && Number.isInteger(Number(v?.y)) && Number.isInteger(Number(v?.z)) && Array.isArray(v?.cor)) {
                        setVoxel(Number(v.x), Number(v.y), Number(v.z), v.cor);
                    }
                }
                if (['bloco', 'minerio'].includes(found.categoria)) {
                    await loadTextureFaces(found);
                }
                setStudioMode();
            });
        });

        listEl.querySelectorAll('[data-del-id]').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('Excluir este asset do jogo?')) return;
                await fetch(API_ASSETS_URL, {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({ id: Number(btn.dataset.delId) })
                });
                loadSavedAssetsList();
            });
        });
    } catch {
        listEl.innerHTML = '<p class="empty-note">Erro ao carregar catálogo.</p>';
    }
}

async function initStudio() {
    const allowed = await verifyAdminAccess();
    if (!allowed) return;

    // Paleta
    const swatchesEl = document.getElementById('color-swatches');
    PALETTE_COLORS.forEach(hex => {
        const div = document.createElement('div');
        div.className = 'swatch';
        div.style.background = hex;
        div.addEventListener('click', () => setColorHex(hex));
        swatchesEl.appendChild(div);
    });

    document.getElementById('color-picker').addEventListener('input', e => setColorHex(e.target.value));
    document.getElementById('asset-category').addEventListener('change', setStudioMode);
    document.querySelectorAll('.face-tab').forEach(tab => tab.addEventListener('click', () => {
        activeTextureFace = tab.dataset.face;
        document.querySelectorAll('.face-tab').forEach(button => button.classList.toggle('active', button === tab));
        renderTextureEditor();
    }));
    document.getElementById('textureCanvas').addEventListener('mousedown', paintTexturePixel);
    document.getElementById('btn-fill-texture').addEventListener('click', () => { fillTextureFace(activeTextureFace); renderTextureEditor(); });
    document.getElementById('btn-copy-top-all').addEventListener('click', () => {
        ['lado', 'base'].forEach(face => textureFaces[face].getContext('2d').drawImage(textureFaces.topo, 0, 0));
        renderTextureEditor();
    });
    document.getElementById('btn-copy-side-base').addEventListener('click', () => {
        textureFaces.base.getContext('2d').drawImage(textureFaces.lado, 0, 0); renderTextureEditor();
    });
    document.getElementById('btn-organic-variation').addEventListener('click', () => {
        const ctx = textureFaces[activeTextureFace].getContext('2d');
        const base = hexToRgbFloat(currentColorHex);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            const tone = (Math.random() - .5) * .12;
            ctx.fillStyle = rgbFloatToHex(base.map(channel => Math.max(0, Math.min(1, channel + tone))));
            ctx.fillRect(x, y, 1, 1);
        }
        renderTextureEditor();
    });
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.addEventListener('click', () => selectTool(btn.dataset.tool));
    });
    document.getElementById('chk-mirror-x').addEventListener('change', e => { mirrorX = e.target.checked; });
    document.getElementById('chk-show-grid').addEventListener('change', e => { showGrid = e.target.checked; });

    document.getElementById('btn-new-asset').addEventListener('click', () => {
        document.getElementById('asset-id').value = '0';
        document.getElementById('form-save-asset').reset();
        voxels.clear();
        Object.keys(textureFaces).forEach(face => fillTextureFace(face, '#000000'));
        isMeshDirty = true;
        updateVoxelCounter();
        setStudioMode();
    });

    document.getElementById('form-save-asset').addEventListener('submit', async (e) => {
        e.preventDefault();
        const statusEl = document.getElementById('studio-status');
        statusEl.textContent = 'Salvando...';
        statusEl.className = 'mc-status';

        const payload = {
            id: Number(document.getElementById('asset-id').value),
            nome: document.getElementById('asset-name').value.trim(),
            categoria: document.getElementById('asset-category').value,
            dureza: Number(document.getElementById('asset-hardness').value),
            voxels: isTextureCategory() ? null : Array.from(voxels.values()),
            tex_topo_data: isTextureCategory() ? textureFaceData('topo') : null,
            tex_lado_data: isTextureCategory() ? textureFaceData('lado') : null,
            tex_base_data: isTextureCategory() ? textureFaceData('base') : null
        };

        try {
            const res = await fetch(API_ASSETS_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.message || 'Erro ao salvar.');

            document.getElementById('asset-id').value = data.asset.id;
            statusEl.textContent = data.message;
            statusEl.className = 'mc-status success';
            loadSavedAssetsList();
        } catch (err) {
            statusEl.textContent = err.message;
            statusEl.className = 'mc-status';
        }
    });

    document.getElementById('btn-back-lobby').addEventListener('click', () => {
        window.location.href = LOBBY_URL;
    });

    buildPresets();
    Object.keys(textureFaces).forEach(face => fillTextureFace(face));
    setStudioMode();
    await loadSavedAssetsList();
    requestAnimationFrame(render);
}

initStudio();
