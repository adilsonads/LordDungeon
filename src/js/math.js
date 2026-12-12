/**
 * @fileoverview Biblioteca de algebra linear (matrizes 4x4 column-major) e deteccao
 * de colisao raio-caixa (Raycast AABB) sem dependencias externas.
 */

/**
 * Conjunto de operacoes estaticas de matriz 4x4 compativeis com WebGL (Float32Array).
 * Todas as funcoes evitam alocacoes internas quando recebem um buffer `out`.
 * @namespace Mat4
 */
const Mat4 = {
    /**
     * Cria uma nova matriz identidade 4x4.
     * @returns {Float32Array} Nova matriz identidade de 16 elementos.
     */
    create() {
        const out = new Float32Array(16);
        out[0] = 1;
        out[5] = 1;
        out[10] = 1;
        out[15] = 1;
        return out;
    },

    /**
     * Redefine uma matriz existente para a identidade.
     * @param {Float32Array} out - Matriz de destino.
     * @returns {Float32Array} A matriz `out` redefinida.
     */
    identity(out) {
        out.fill(0);
        out[0] = 1;
        out[5] = 1;
        out[10] = 1;
        out[15] = 1;
        return out;
    },

    /**
     * Copia os valores da matriz `a` para `out`.
     * @param {Float32Array} out - Matriz de destino.
     * @param {Float32Array} a - Matriz de origem.
     * @returns {Float32Array} A matriz `out` atualizada.
     */
    copy(out, a) {
        out.set(a);
        return out;
    },

    /**
     * Gera uma matriz de projecao perspectiva.
     * @param {Float32Array} out - Matriz de destino.
     * @param {number} fovy - Campo de visao vertical em radianos.
     * @param {number} aspect - Proporcao de tela (largura / altura).
     * @param {number} near - Plano de corte proximo (> 0).
     * @param {number} far - Plano de corte distante.
     * @returns {Float32Array} A matriz de projecao resultante.
     */
    perspective(out, fovy, aspect, near, far) {
        const f = 1.0 / Math.tan(fovy / 2);
        const nf = 1 / (near - far);
        out.fill(0);
        out[0] = f / aspect;
        out[5] = f;
        out[10] = (far + near) * nf;
        out[11] = -1;
        out[14] = 2 * far * near * nf;
        return out;
    },

    /**
     * Aplica uma translacao (x, y, z) a matriz `a`.
     * @param {Float32Array} out - Matriz de destino.
     * @param {Float32Array} a - Matriz base.
     * @param {number} x - Deslocamento no eixo X.
     * @param {number} y - Deslocamento no eixo Y.
     * @param {number} z - Deslocamento no eixo Z.
     * @returns {Float32Array} A matriz transladada.
     */
    translate(out, a, x, y, z) {
        if (out !== a) out.set(a);
        out[12] = a[0] * x + a[4] * y + a[8] * z + a[12];
        out[13] = a[1] * x + a[5] * y + a[9] * z + a[13];
        out[14] = a[2] * x + a[6] * y + a[10] * z + a[14];
        out[15] = a[3] * x + a[7] * y + a[11] * z + a[15];
        return out;
    },

    /**
     * Rotaciona a matriz `a` em torno do eixo Y (Yaw).
     * @param {Float32Array} out - Matriz de destino.
     * @param {Float32Array} a - Matriz base.
     * @param {number} rad - Angulo em radianos.
     * @returns {Float32Array} A matriz rotacionada.
     */
    rotateY(out, a, rad) {
        const s = Math.sin(rad);
        const c = Math.cos(rad);
        const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
        const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
        if (out !== a) out.set(a);
        out[0] = a00 * c - a20 * s;
        out[1] = a01 * c - a21 * s;
        out[2] = a02 * c - a22 * s;
        out[3] = a03 * c - a23 * s;
        out[8] = a00 * s + a20 * c;
        out[9] = a01 * s + a21 * c;
        out[10] = a02 * s + a22 * c;
        out[11] = a03 * s + a23 * c;
        return out;
    },

    /**
     * Rotaciona a matriz `a` em torno do eixo X (Pitch).
     * @param {Float32Array} out - Matriz de destino.
     * @param {Float32Array} a - Matriz base.
     * @param {number} rad - Angulo em radianos.
     * @returns {Float32Array} A matriz rotacionada.
     */
    rotateX(out, a, rad) {
        const s = Math.sin(rad);
        const c = Math.cos(rad);
        const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
        const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
        if (out !== a) out.set(a);
        out[4] = a10 * c + a20 * s;
        out[5] = a11 * c + a21 * s;
        out[6] = a12 * c + a22 * s;
        out[7] = a13 * c + a23 * s;
        out[8] = a20 * c - a10 * s;
        out[9] = a21 * c - a11 * s;
        out[10] = a22 * c - a12 * s;
        out[11] = a23 * c - a13 * s;
        return out;
    },

    /**
     * Rotaciona a matriz `a` em torno do eixo Z (Roll).
     * @param {Float32Array} out - Matriz de destino.
     * @param {Float32Array} a - Matriz base.
     * @param {number} rad - Angulo em radianos.
     * @returns {Float32Array} A matriz rotacionada.
     */
    rotateZ(out, a, rad) {
        const s = Math.sin(rad);
        const c = Math.cos(rad);
        const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
        const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
        if (out !== a) out.set(a);
        out[0] = a00 * c + a10 * s;
        out[1] = a01 * c + a11 * s;
        out[2] = a02 * c + a12 * s;
        out[3] = a03 * c + a13 * s;
        out[4] = a10 * c - a00 * s;
        out[5] = a11 * c - a01 * s;
        out[6] = a12 * c - a02 * s;
        out[7] = a13 * c - a03 * s;
        return out;
    },

    /**
     * Aplica escala nao-uniforme (x, y, z) a matriz `a`.
     * @param {Float32Array} out - Matriz de destino.
     * @param {Float32Array} a - Matriz base.
     * @param {number} x - Fator de escala em X.
     * @param {number} y - Fator de escala em Y.
     * @param {number} z - Fator de escala em Z.
     * @returns {Float32Array} A matriz escalada.
     */
    scale(out, a, x, y, z) {
        out[0] = a[0] * x; out[1] = a[1] * x; out[2] = a[2] * x; out[3] = a[3] * x;
        out[4] = a[4] * y; out[5] = a[5] * y; out[6] = a[6] * y; out[7] = a[7] * y;
        out[8] = a[8] * z; out[9] = a[9] * z; out[10] = a[10] * z; out[11] = a[11] * z;
        out[12] = a[12]; out[13] = a[13]; out[14] = a[14]; out[15] = a[15];
        return out;
    },

    /**
     * Constroi diretamente uma matriz de modelo combinando posicao e escala (sem rotacao).
     * Ideal para caixas estaticas do cenario.
     * @param {Float32Array} out - Matriz de destino.
     * @param {number} px - Posicao X.
     * @param {number} py - Posicao Y.
     * @param {number} pz - Posicao Z.
     * @param {number} sx - Largura (escala X).
     * @param {number} sy - Altura (escala Y).
     * @param {number} sz - Profundidade (escala Z).
     * @returns {Float32Array} A matriz de transformacao resultante.
     */
    fromTranslationScaling(out, px, py, pz, sx, sy, sz) {
        out.fill(0);
        out[0] = sx;
        out[5] = sy;
        out[10] = sz;
        out[12] = px;
        out[13] = py;
        out[14] = pz;
        out[15] = 1;
        return out;
    },

    /**
     * Constroi uma matriz orientada entre dois pontos 3D (usada para tracadores de projeteis).
     * @param {Float32Array} out - Matriz de destino.
     * @param {number} x1 - X inicial.
     * @param {number} y1 - Y inicial.
     * @param {number} z1 - Z inicial.
     * @param {number} x2 - X final.
     * @param {number} y2 - Y final.
     * @param {number} z2 - Z final.
     * @param {number} thickness - Espessura do segmento.
     * @returns {Float32Array} A matriz orientada do segmento.
     */
    fromSegment(out, x1, y1, z1, x2, y2, z2, thickness) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-5) {
            out.fill(0);
            return out;
        }

        const fx = dx / len, fy = dy / len, fz = dz / len;
        let ux = 0, uy = 1, uz = 0;
        if (Math.abs(fy) > 0.99) {
            ux = 1; uy = 0; uz = 0;
        }

        let rx = uy * fz - uz * fy;
        let ry = uz * fx - ux * fz;
        let rz = ux * fy - uy * fx;
        const rLen = Math.hypot(rx, ry, rz);
        rx /= rLen; ry /= rLen; rz /= rLen;

        ux = fy * rz - fz * ry;
        uy = fz * rx - fx * rz;
        uz = fx * ry - fy * rx;

        out[0] = rx * thickness; out[1] = ry * thickness; out[2] = rz * thickness; out[3] = 0;
        out[4] = ux * thickness; out[5] = uy * thickness; out[6] = uz * thickness; out[7] = 0;
        out[8] = fx * len;       out[9] = fy * len;       out[10] = fz * len;      out[11] = 0;
        out[12] = (x1 + x2) * 0.5;
        out[13] = (y1 + y2) * 0.5;
        out[14] = (z1 + z2) * 0.5;
        out[15] = 1;
        return out;
    },

    /**
     * Gera a matriz de visualizacao (View Matrix) para camera em primeira pessoa (FPS).
     * @param {Float32Array} out - Matriz de destino.
     * @param {number} ex - Posicao X dos olhos da camera.
     * @param {number} ey - Posicao Y dos olhos da camera.
     * @param {number} ez - Posicao Z dos olhos da camera.
     * @param {number} yaw - Rotacao horizontal em radianos.
     * @param {number} pitch - Inclinacao vertical em radianos.
     * @returns {Float32Array} A matriz View resultante.
     */
    lookFPS(out, ex, ey, ez, yaw, pitch) {
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);

        const xx = cosYaw, xy = 0, xz = -sinYaw;
        const yx = sinYaw * sinPitch, yy = cosPitch, yz = cosYaw * sinPitch;
        const zx = sinYaw * cosPitch, zy = -sinPitch, zz = cosPitch * cosYaw;

        out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
        out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
        out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
        out[12] = -(xx * ex + xy * ey + xz * ez);
        out[13] = -(yx * ex + yy * ey + yz * ez);
        out[14] = -(zx * ex + zy * ey + zz * ez);
        out[15] = 1;
        return out;
    }
};

/**
 * @typedef {Object} RayHit
 * @property {number} distance - Distancia da origem do raio ate o ponto de impacto.
 * @property {number} px - Coordenada X do impacto.
 * @property {number} py - Coordenada Y do impacto.
 * @property {number} pz - Coordenada Z do impacto.
 * @property {number} nx - Componente X da normal da face atingida (-1, 0 ou 1).
 * @property {number} ny - Componente Y da normal da face atingida (-1, 0 ou 1).
 * @property {number} nz - Componente Z da normal da face atingida (-1, 0 ou 1).
 */

/**
 * Cria uma estrutura reutilizavel para armazenar resultados de Raycast.
 * @returns {RayHit} Estrutura inicializada.
 */
function createRayHit() {
    return {
        distance: 0,
        px: 0, py: 0, pz: 0,
        nx: 0, ny: 1, nz: 0
    };
}

/**
 * @typedef {Object} AABBBox
 * @property {number} x - Centro X da caixa.
 * @property {number} y - Centro Y da caixa.
 * @property {number} z - Centro Z da caixa.
 * @property {number} w - Largura total (eixo X).
 * @property {number} h - Altura total (eixo Y).
 * @property {number} d - Profundidade total (eixo Z).
 */

/**
 * Testa intersecao entre um raio 3D e uma caixa alinhada aos eixos (Slab Method).
 * @param {number} ox - Origem X do raio.
 * @param {number} oy - Origem Y do raio.
 * @param {number} oz - Origem Z do raio.
 * @param {number} dx - Direcao normalizada X do raio.
 * @param {number} dy - Direcao normalizada Y do raio.
 * @param {number} dz - Direcao normalizada Z do raio.
 * @param {AABBBox} box - Caixa delimitadora alvo.
 * @param {RayHit} outHit - Objeto pre-alocado para gravar os dados da colisao.
 * @returns {boolean} `true` se o raio atingir a caixa a frente da origem.
 */
function intersectRayAABB(ox, oy, oz, dx, dy, dz, box, outHit) {
    const halfW = box.w * 0.5;
    const halfH = box.h * 0.5;
    const halfD = box.d * 0.5;

    const minX = box.x - halfW, maxX = box.x + halfW;
    const minY = box.y - halfH, maxY = box.y + halfH;
    const minZ = box.z - halfD, maxZ = box.z + halfD;

    const invX = 1.0 / (dx || 1e-8);
    const invY = 1.0 / (dy || 1e-8);
    const invZ = 1.0 / (dz || 1e-8);

    const t1 = (minX - ox) * invX;
    const t2 = (maxX - ox) * invX;
    const t3 = (minY - oy) * invY;
    const t4 = (maxY - oy) * invY;
    const t5 = (minZ - oz) * invZ;
    const t6 = (maxZ - oz) * invZ;

    const tmin = Math.max(Math.max(Math.min(t1, t2), Math.min(t3, t4)), Math.min(t5, t6));
    const tmax = Math.min(Math.min(Math.max(t1, t2), Math.max(t3, t4)), Math.max(t5, t6));

    if (tmax < 0 || tmin > tmax || tmin < 0) return false;

    outHit.distance = tmin;
    outHit.px = ox + dx * tmin;
    outHit.py = oy + dy * tmin;
    outHit.pz = oz + dz * tmin;

    outHit.nx = 0;
    outHit.ny = 0;
    outHit.nz = 0;

    if (tmin === t1) outHit.nx = -1;
    else if (tmin === t2) outHit.nx = 1;
    else if (tmin === t3) outHit.ny = -1;
    else if (tmin === t4) outHit.ny = 1;
    else if (tmin === t5) outHit.nz = -1;
    else if (tmin === t6) outHit.nz = 1;

    return true;
}
