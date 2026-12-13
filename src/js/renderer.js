/**
 * @fileoverview Motor de renderizacao WebGL 1.0 minimalista baseado em instanciacao
 * de cubo unitario, iluminacao direcional + ambiente, neblina e passagem de viewmodel.
 */

/**
 * Gerencia o contexto WebGL, shaders, buffers de geometria e draw calls da cena.
 */
class Renderer {
    /**
     * Inicializa o contexto WebGL e prepara os recursos graficos.
     * @param {HTMLCanvasElement} canvas - Elemento canvas alvo da renderizacao.
     */
    constructor(canvas) {
        this.canvas = canvas;
        this.gl = canvas.getContext('webgl', { antialias: true, powerPreference: 'high-performance' });
        if (!this.gl) {
            alert('Seu navegador nao suporta WebGL.');
            return;
        }

        this.cameraPosBuffer = new Float32Array(3);
        this.lastUnlitState = -1;
        this.lastColor = null;

        this.initShaders();
        this.initCubeBuffers();
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    /**
     * Ajusta a resolucao interna do framebuffer respeitando o devicePixelRatio (limitado a 2x).
     */
    resize() {
        if (!this.gl) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = window.innerWidth * dpr;
        this.canvas.height = window.innerHeight * dpr;
        this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    /**
     * Compila e linka o par Vertex/Fragment Shader e obtem localizacoes de atributos/uniforms.
     */
    initShaders() {
        const gl = this.gl;

        const vsSource = `
            attribute vec3 aPosition;
            attribute vec3 aNormal;

            uniform mat4 uProjection;
            uniform mat4 uView;
            uniform mat4 uModel;

            varying vec3 vNormal;
            varying vec3 vWorldPos;

            void main() {
                vec4 worldPos = uModel * vec4(aPosition, 1.0);
                vWorldPos = worldPos.xyz;
                vec3 axisX = normalize(uModel[0].xyz);
                vec3 axisY = normalize(uModel[1].xyz);
                vec3 axisZ = normalize(uModel[2].xyz);
                vNormal = mat3(axisX, axisY, axisZ) * aNormal;
                gl_Position = uProjection * uView * worldPos;
            }
        `;

        const fsSource = `
            precision mediump float;

            varying vec3 vNormal;
            varying vec3 vWorldPos;

            uniform vec3 uColor;
            uniform vec3 uCameraPos;
            uniform float uUnlit;

            void main() {
                if (uUnlit > 0.5) {
                    gl_FragColor = vec4(uColor, 1.0);
                    return;
                }

                vec3 lightDir = normalize(vec3(0.45, 0.85, 0.35));
                float diff = max(dot(normalize(vNormal), lightDir), 0.0);
                
                float ambient = 0.68;
                vec3 litColor = uColor * (ambient + diff * 0.32);

                float dist = distance(uCameraPos, vWorldPos);
                float fogFactor = clamp((dist - 15.0) / 75.0, 0.0, 0.35);
                vec3 fogColor = vec3(0.88, 0.89, 0.91);

                vec3 finalColor = mix(litColor, fogColor, fogFactor);
                gl_FragColor = vec4(finalColor, 1.0);
            }
        `;

        const vs = this.compileShader(gl.VERTEX_SHADER, vsSource);
        const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSource);

        this.program = gl.createProgram();
        gl.attachShader(this.program, vs);
        gl.attachShader(this.program, fs);
        gl.linkProgram(this.program);
        gl.useProgram(this.program);

        this.attribs = {
            position: gl.getAttribLocation(this.program, 'aPosition'),
            normal: gl.getAttribLocation(this.program, 'aNormal')
        };

        this.uniforms = {
            projection: gl.getUniformLocation(this.program, 'uProjection'),
            view: gl.getUniformLocation(this.program, 'uView'),
            model: gl.getUniformLocation(this.program, 'uModel'),
            color: gl.getUniformLocation(this.program, 'uColor'),
            cameraPos: gl.getUniformLocation(this.program, 'uCameraPos'),
            unlit: gl.getUniformLocation(this.program, 'uUnlit')
        };

        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
    }

    /**
     * Compila um shader WebGL individual e exibe erros no console caso falhe.
     * @param {number} type - `gl.VERTEX_SHADER` ou `gl.FRAGMENT_SHADER`.
     * @param {string} source - Codigo-fonte GLSL.
     * @returns {WebGLShader} Shader compilado.
     */
    compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error(gl.getShaderInfoLog(shader));
        }
        return shader;
    }

    /**
     * Cria os Vertex Buffers estaticos de um cubo unitario (1x1x1 centrado na origem).
     */
    initCubeBuffers() {
        const gl = this.gl;

        const vertices = new Float32Array([
            -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,
             0.5, -0.5, -0.5,  -0.5, -0.5, -0.5,  -0.5,  0.5, -0.5,   0.5,  0.5, -0.5,
            -0.5,  0.5,  0.5,   0.5,  0.5,  0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5,
            -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5, -0.5,  0.5,  -0.5, -0.5,  0.5,
             0.5, -0.5,  0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,   0.5,  0.5,  0.5,
            -0.5, -0.5, -0.5,  -0.5, -0.5,  0.5,  -0.5,  0.5,  0.5,  -0.5,  0.5, -0.5,
        ]);

        const normals = new Float32Array([
             0,  0,  1,   0,  0,  1,   0,  0,  1,   0,  0,  1,
             0,  0, -1,   0,  0, -1,   0,  0, -1,   0,  0, -1,
             0,  1,  0,   0,  1,  0,   0,  1,  0,   0,  1,  0,
             0, -1,  0,   0, -1,  0,   0, -1,  0,   0, -1,  0,
             1,  0,  0,   1,  0,  0,   1,  0,  0,   1,  0,  0,
            -1,  0,  0,  -1,  0,  0,  -1,  0,  0,  -1,  0,  0,
        ]);

        const indices = new Uint16Array([
             0,  1,  2,   0,  2,  3,
             4,  5,  6,   4,  6,  7,
             8,  9, 10,   8, 10, 11,
            12, 13, 14,  12, 14, 15,
            16, 17, 18,  16, 18, 19,
            20, 21, 22,  20, 22, 23
        ]);

        this.posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

        this.normBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.normBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);

        this.indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

        this.modelMatrix = Mat4.create();
        this.projMatrix = Mat4.create();
        this.viewMatrix = Mat4.create();
    }

    /**
     * Alterna o modo emissivo (sem iluminacao/neblina) com cache de estado para evitar chamadas redundantes.
     * @param {boolean} unlit - Se `true`, renderiza a cor pura sem sombreamento.
     */
    setUnlit(unlit) {
        const val = unlit ? 1.0 : 0.0;
        if (this.lastUnlitState !== val) {
            this.gl.uniform1f(this.uniforms.unlit, val);
            this.lastUnlitState = val;
        }
    }

    /**
     * Atualiza o uniform `uColor` apenas quando a referencia da cor mudar.
     * @param {Float32Array} color - Vetor RGB normalizado [r, g, b].
     */
    setColor(color) {
        if (this.lastColor !== color) {
            this.gl.uniform3fv(this.uniforms.color, color);
            this.lastColor = color;
        }
    }

    /**
     * Prepara o quadro atual: limpa buffers, configura camera FPS e vincula atributos do cubo.
     * @param {Object} player - Estado do jogador contendo `x`, `y`, `z`, `eyeHeight` e `yaw`.
     * @param {number} renderPitch - Pitch da camera somado ao recuo visual da arma.
     * @param {number} [fovDeg=75] - Campo de visao vertical em graus (reduzido durante ADS).
     */
    beginFrame(player, renderPitch, fovDeg = 75) {
        const gl = this.gl;
        gl.clearColor(0.92, 0.93, 0.95, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        this.lastColor = null;

        const aspect = this.canvas.width / this.canvas.height;
        const fovRad = ((fovDeg || 75) * Math.PI) / 180;
        Mat4.perspective(this.projMatrix, fovRad, aspect, 0.05, 200.0);

        const eyeY = player.y + player.eyeHeight;
        this.cameraPosBuffer[0] = player.x;
        this.cameraPosBuffer[1] = eyeY;
        this.cameraPosBuffer[2] = player.z;

        Mat4.lookFPS(this.viewMatrix, player.x, eyeY, player.z, player.yaw, renderPitch);

        gl.uniformMatrix4fv(this.uniforms.projection, false, this.projMatrix);
        gl.uniformMatrix4fv(this.uniforms.view, false, this.viewMatrix);
        gl.uniform3fv(this.uniforms.cameraPos, this.cameraPosBuffer);
        this.setUnlit(false);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.vertexAttribPointer(this.attribs.position, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.attribs.position);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.normBuffer);
        gl.vertexAttribPointer(this.attribs.normal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(this.attribs.normal);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    }

    /**
     * Renderiza uma caixa alinhada aos eixos (cenario, particulas ou decals).
     * @param {Object} box - Dados da caixa (`x`, `y`, `z`, `w`, `h`, `d`, `color`, `unlit`).
     */
    drawBox(box) {
        const gl = this.gl;
        Mat4.fromTranslationScaling(
            this.modelMatrix,
            box.x, box.y, box.z,
            box.w, box.h, box.d
        );
        this.setUnlit(box.unlit);
        this.setColor(box.color);
        gl.uniformMatrix4fv(this.uniforms.model, false, this.modelMatrix);
        gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
    }

    /**
     * Inicia a passagem de renderizacao do Viewmodel (arma em primeira pessoa),
     * limpando o buffer de profundidade para evitar clipping com paredes.
     */
    beginViewmodel() {
        const gl = this.gl;
        gl.clear(gl.DEPTH_BUFFER_BIT);
        Mat4.identity(this.viewMatrix);
        gl.uniformMatrix4fv(this.uniforms.view, false, this.viewMatrix);
        this.setUnlit(false);
    }

    /**
     * Renderiza um cubo transformado por uma matriz arbitraria (partes de bots, arma ou tracadores).
     * @param {Float32Array} matrix - Matriz de transformacao 4x4.
     * @param {Float32Array} color - Cor RGB normalizada.
     * @param {boolean} [unlit=false] - Se `true`, ignora iluminacao e neblina.
     */
    drawMatrixBox(matrix, color, unlit = false) {
        const gl = this.gl;
        this.setUnlit(unlit);
        this.setColor(color);
        gl.uniformMatrix4fv(this.uniforms.model, false, matrix);
        gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
    }
}
