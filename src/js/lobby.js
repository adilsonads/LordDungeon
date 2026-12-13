/**
 * @fileoverview Controlador do Estudio de Dados (`editor.html`).
 * Permite criar, editar, remover, restaurar e exportar registros JSON de
 * armas (`weapons.json`) e inimigos (`enemies.json`) com sincronizacao imediata.
 */

/** @type {'weapons'|'enemies'|'modes'|'maps'} Aba ativa no editor. */
let currentTab = 'weapons';

/** @type {number} Indice do registro selecionado na lista lateral. */
let selectedIndex = 0;

const itemListEl = document.getElementById('item-list');
const formEl = document.getElementById('editor-form');
const sidebarTitleEl = document.getElementById('sidebar-title');
const editorTitleEl = document.getElementById('editor-title');
const toastEl = document.getElementById('toast');
const mapEditorPanelEl = document.getElementById('map-editor-panel');
const mapCanvasEl = document.getElementById('map-canvas');
const mapToolSelectEl = document.getElementById('map-tool-select');
const mapBlockColorEl = document.getElementById('map-block-color');
const mapBlockYEl = document.getElementById('map-block-y');
const btnTestMapEl = document.getElementById('btn-test-map');

let mapDragStart = null;
let mapDragCurrent = null;

/** @type {number|null} Timer do toast atual. */
let toastTimeout = null;

/**
 * Exibe uma notificacao temporaria (toast) no canto da tela.
 * @param {string} msg - Mensagem a exibir.
 * @param {boolean} [isError=false] - Se `true`, destaca a borda em vermelho de erro.
 */
function showToast(msg, isError = false) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.borderLeftColor = isError ? '#ff1e1e' : '#00ff66';
    toastEl.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

/**
 * Escapa caracteres especiais para interpolacao segura em atributos/HTML.
 * @param {*} str - Valor textual a escapar.
 * @returns {string} Texto escapado.
 */
function escapeHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Converte string numerica preservando `0` quando valido.
 * @param {*} raw - Valor bruto vindo do FormData.
 * @param {number} fallback - Valor padrao caso invalido/NaN.
 * @param {boolean} [isInt=false] - Se `true`, converte para inteiro.
 * @returns {number} Numero convertido.
 */
function parseNum(raw, fallback, isInt = false) {
    const n = isInt ? parseInt(raw, 10) : parseFloat(raw);
    return Number.isFinite(n) ? n : fallback;
}

/**
 * Retorna a lista ativa (armas ou inimigos) com base na aba selecionada.
 * @returns {Array<WeaponData|EnemyData>} Lista de registros.
 */
function getActiveList() {
    if (currentTab === 'weapons') return GameData.weapons;
    if (currentTab === 'enemies') return GameData.enemies;
    if (currentTab === 'modes') return GameData.modes;
    return GameData.maps;
}

/**
 * Renderiza a lista lateral de registros cadastrados na aba atual.
 */
function renderList() {
    const list = getActiveList();
    if (currentTab === 'weapons') sidebarTitleEl.textContent = 'ARMAS CADASTRADAS';
    else if (currentTab === 'enemies') sidebarTitleEl.textContent = 'INIMIGOS & ZUMBIS';
    else if (currentTab === 'modes') sidebarTitleEl.textContent = 'MODOS DE JOGO';
    else sidebarTitleEl.textContent = 'MAPAS DA ARENA';
    itemListEl.innerHTML = '';

    list.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = 'list-item' + (idx === selectedIndex ? ' active' : '');
        const slotTag = item.category === 'secondary' ? 'SECUNDÁRIA' : 'PRIMÁRIA';
        let sub = '';
        if (currentTab === 'weapons') {
            sub = `${slotTag} • ${(item.fireMode || 'auto').toUpperCase()} • Dano: ${item.damageBody}/${item.damageHead} • Pente: ${item.magSize}`;
        } else if (currentTab === 'enemies') {
            sub = `${item.aiType === 'melee_rush' ? 'ZUMBI / MELEE' : 'TATICO / RANGED'} • HP: ${item.hp} • Vel: ${item.speed}`;
        } else if (currentTab === 'modes') {
            sub = `${(item.ruleset || 'elimination').toUpperCase()} • Meta: ${item.scoreLimit || '∞'} • HP: ${item.playerMaxHp || 100}`;
        } else {
            const boxCount = Array.isArray(item.boxes) ? item.boxes.length : 0;
            sub = `${item.size || 44}x${item.size || 44}m • ${boxCount} blocos • Modo: ${item.defaultModeId || 'duel'}`;
        }
        div.innerHTML = `<strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(sub)}</span>`;
        div.addEventListener('click', () => {
            selectedIndex = idx;
            renderList();
            renderForm();
        });
        itemListEl.appendChild(div);
    });
}

/**
 * Renderiza o formulario de edicao correspondente ao item selecionado.
 */
function renderForm() {
    if (mapEditorPanelEl) {
        mapEditorPanelEl.style.display = currentTab === 'maps' ? 'block' : 'none';
    }
    const list = getActiveList();
    if (list.length === 0) {
        formEl.innerHTML = '<p style="margin-top:16px;color:#6c737d;">Nenhum item. Clique em + NOVO.</p>';
        return;
    }
    if (selectedIndex >= list.length) selectedIndex = 0;
    const item = list[selectedIndex];
    editorTitleEl.textContent = `EDITANDO: ${item.name}`;

    if (currentTab === 'weapons') {
        const cat = item.category === 'secondary' ? 'secondary' : 'primary';
        const wColors = item.colors || {};
        const hexPrimary = rgbToHex(wColors.primary || [0.08, 0.08, 0.09]);
        const hexAccent = rgbToHex(wColors.accent || [0.22, 0.22, 0.24]);
        const hexSight = rgbToHex(wColors.sight || [1.0, 0.1, 0.1]);

        formEl.innerHTML = `
            <div class="form-grid">
                <div class="field"><label>ID UNICO</label><input name="id" value="${escapeHtml(item.id)}" required></div>
                <div class="field"><label>NOME DA ARMA</label><input name="name" value="${escapeHtml(item.name)}" required></div>
                <div class="field">
                    <label>CATEGORIA (SLOT)</label>
                    <select name="category">
                        <option value="primary" ${cat === 'primary' ? 'selected' : ''}>Primária (Slot 1)</option>
                        <option value="secondary" ${cat === 'secondary' ? 'selected' : ''}>Secundária (Slot 2)</option>
                    </select>
                </div>
                <div class="field"><label>DESCRICAO / CALIBRE</label><input name="role" value="${escapeHtml(item.role || '')}"></div>
                <div class="field">
                    <label>MODO DE DISPARO</label>
                    <select name="fireMode">
                        <option value="auto" ${item.fireMode === 'auto' ? 'selected' : ''}>Automatico (Segurar)</option>
                        <option value="semi" ${item.fireMode === 'semi' ? 'selected' : ''}>Semiautomatico (Clique)</option>
                    </select>
                </div>
                <div class="field"><label>PROJETEIS POR TIRO (Pellets)</label><input type="number" step="1" min="1" max="20" name="pellets" value="${item.pellets}"></div>
                <div class="field"><label>DANO NO CORPO</label><input type="number" step="1" min="0" name="damageBody" value="${item.damageBody}"></div>
                <div class="field"><label>DANO NA CABECA (Headshot)</label><input type="number" step="1" min="0" name="damageHead" value="${item.damageHead}"></div>
                <div class="field"><label>INTERVALO ENTRE TIROS (seg)</label><input type="number" step="0.01" min="0.02" name="fireRate" value="${item.fireRate}"></div>
                <div class="field"><label>TAMANHO DO PENTE</label><input type="number" step="1" min="1" name="magSize" value="${item.magSize}"></div>
                <div class="field"><label>MUNICAO RESERVA</label><input type="number" step="1" min="0" name="reserveAmmo" value="${item.reserveAmmo}"></div>
                <div class="field"><label>TEMPO DE RECARGA (seg)</label><input type="number" step="0.05" min="0.1" name="reloadTime" value="${item.reloadTime}"></div>
                <div class="field"><label>DISPERSAO BASE (Spread)</label><input type="number" step="0.001" min="0" name="spreadBase" value="${item.spreadBase}"></div>
                <div class="field"><label>DISPERSAO POR TIRO (Spread/Shot)</label><input type="number" step="0.001" min="0" name="spreadPerShot" value="${item.spreadPerShot ?? 0.007}"></div>
                <div class="field"><label>DISPERSAO MAXIMA (Max Spread)</label><input type="number" step="0.001" min="0" name="maxSpread" value="${item.maxSpread ?? 0.06}"></div>
                <div class="field"><label>RECUO VERTICAL (Recoil Pitch)</label><input type="number" step="0.001" min="0" name="recoilPitch" value="${item.recoilPitch ?? 0.014}"></div>
                <div class="field"><label>EMPURRAO / KNOCKBACK</label><input type="number" step="0.5" min="0" name="knockback" value="${item.knockback ?? 3.5}"></div>
                <div class="field"><label>COR PRIMARIA DO MODELO</label><input type="color" name="colorPrimary" value="${hexPrimary}" style="height:38px;padding:2px;"></div>
                <div class="field"><label>COR SECUNDARIA / DETALHE</label><input type="color" name="colorAccent" value="${hexAccent}" style="height:38px;padding:2px;"></div>
                <div class="field"><label>COR DA MIRA / TRACADOR</label><input type="color" name="colorSight" value="${hexSight}" style="height:38px;padding:2px;"></div>
            </div>
        `;
    } else if (currentTab === 'enemies') {
        const eColors = item.colors || {};
        const eScale = item.scale || { width: 1.0, height: 1.0 };
        const hexMain = rgbToHex(eColors.main || [1.0, 0.1, 0.1]);
        const hexVisor = rgbToHex(eColors.visor || [0.08, 0.08, 0.09]);
        formEl.innerHTML = `
            <div class="form-grid">
                <div class="field"><label>ID UNICO</label><input name="id" value="${escapeHtml(item.id)}" required></div>
                <div class="field"><label>NOME DO INIMIGO</label><input name="name" value="${escapeHtml(item.name)}" required></div>
                <div class="field full"><label>DESCRICAO TATICA</label><input name="description" value="${escapeHtml(item.description || '')}"></div>
                <div class="field">
                    <label>COMPORTAMENTO DE IA</label>
                    <select name="aiType">
                        <option value="ranged_tactical" ${item.aiType === 'ranged_tactical' ? 'selected' : ''}>Soldado Tatico (Atira e Flanqueia)</option>
                        <option value="melee_rush" ${item.aiType === 'melee_rush' ? 'selected' : ''}>Zumbi / Monstro (Corre e Morde)</option>
                    </select>
                </div>
                <div class="field"><label>PONTUACAO / RECOMPENSA</label><input type="number" step="5" min="0" name="scoreReward" value="${item.scoreReward ?? 100}"></div>
                <div class="field"><label>PONTOS DE VIDA (HP)</label><input type="number" step="5" min="1" name="hp" value="${item.hp}"></div>
                <div class="field"><label>VELOCIDADE DE MOVIMENTO</label><input type="number" step="0.2" min="0.5" name="speed" value="${item.speed}"></div>
                <div class="field"><label>ALCANCE DE ATAQUE (metros)</label><input type="number" step="0.1" min="0.5" name="attackRange" value="${item.attackRange}"></div>
                <div class="field"><label>CADENCIA DE ATAQUE (seg)</label><input type="number" step="0.05" min="0.05" name="attackCooldown" value="${item.attackCooldown}"></div>
                <div class="field"><label>DANO NO CORPO</label><input type="number" step="1" min="0" name="damageBody" value="${item.damageBody}"></div>
                <div class="field"><label>DANO CRITICO / HEADSHOT</label><input type="number" step="1" min="0" name="damageHead" value="${item.damageHead}"></div>
                <div class="field"><label>ESCALA LARGURA (ex: 1.0)</label><input type="number" step="0.05" min="0.3" name="scaleW" value="${eScale.width ?? 1.0}"></div>
                <div class="field"><label>ESCALA ALTURA (ex: 1.0)</label><input type="number" step="0.05" min="0.3" name="scaleH" value="${eScale.height ?? 1.0}"></div>
                <div class="field"><label>COR PRINCIPAL DO MODELO</label><input type="color" name="colorMain" value="${hexMain}" style="height:38px;padding:2px;"></div>
                <div class="field"><label>COR DO VISOR / OLHOS</label><input type="color" name="colorVisor" value="${hexVisor}" style="height:38px;padding:2px;"></div>
            </div>
        `;
    } else if (currentTab === 'modes') {
        const rs = item.ruleset || 'elimination';
        const enemyRespawn = item.enemyRespawn || (rs === 'deathmatch' ? 'individual' : 'none');
        const onAllEnemiesDead = item.onAllEnemiesDead || (rs === 'horde' ? 'next_wave_inplace' : 'reset_round');
        const playerRespawn = item.playerRespawn || (rs === 'deathmatch' ? 'timed' : 'round_reset');
        const scoreMode = item.scoreMode || (rs === 'deathmatch' ? 'per_kill' : 'per_round');
        const waveProg = typeof item.waveProgression === 'boolean' ? item.waveProgression : (rs === 'horde');
        const selectedEnemies = Array.isArray(item.enemyIds) ? item.enemyIds : [];
        const enemyCheckboxes = (GameData.enemies || []).map((en) => {
            const checked = selectedEnemies.includes(en.id) ? 'checked' : '';
            return `<label style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-weight:700;font-size:12px;"><input type="checkbox" name="enemyIds" value="${escapeHtml(en.id)}" ${checked}> ${escapeHtml(en.name)}</label>`;
        }).join('');

        formEl.innerHTML = `
            <div class="form-grid">
                <div class="field"><label>ID UNICO</label><input name="id" value="${escapeHtml(item.id)}" required></div>
                <div class="field"><label>NOME DO MODO</label><input name="name" value="${escapeHtml(item.name)}" required></div>
                <div class="field full"><label>DESCRICAO NO LOBBY</label><input name="description" value="${escapeHtml(item.description || '')}"></div>
                <div class="field"><label>ETIQUETA (BADGE)</label><input name="badge" value="${escapeHtml(item.badge || 'CUSTOM')}"></div>
                <div class="field">
                    <label>PRESET BASE</label>
                    <select name="ruleset">
                        <option value="elimination" ${rs === 'elimination' ? 'selected' : ''}>Duelo / Eliminacao</option>
                        <option value="horde" ${rs === 'horde' ? 'selected' : ''}>Horda / Ondas</option>
                        <option value="deathmatch" ${rs === 'deathmatch' ? 'selected' : ''}>Mata-Mata / Respawn</option>
                    </select>
                </div>
                <div class="field">
                    <label>AO ELIMINAR INIMIGO</label>
                    <select name="enemyRespawn">
                        <option value="none" ${enemyRespawn === 'none' ? 'selected' : ''}>Nao renasce (aguarda fim do round/onda)</option>
                        <option value="individual" ${enemyRespawn === 'individual' ? 'selected' : ''}>Renasce individualmente em outro ponto</option>
                    </select>
                </div>
                <div class="field">
                    <label>AO LIMPAR TODOS OS INIMIGOS</label>
                    <select name="onAllEnemiesDead">
                        <option value="reset_round" ${onAllEnemiesDead === 'reset_round' ? 'selected' : ''}>Encerrar round e resetar posicoes</option>
                        <option value="next_wave_inplace" ${onAllEnemiesDead === 'next_wave_inplace' ? 'selected' : ''}>Proxima onda sem resetar o jogador</option>
                    </select>
                </div>
                <div class="field">
                    <label>AO JOGADOR MORRER</label>
                    <select name="playerRespawn">
                        <option value="round_reset" ${playerRespawn === 'round_reset' ? 'selected' : ''}>Encerrar round / resetar onda</option>
                        <option value="timed" ${playerRespawn === 'timed' ? 'selected' : ''}>Respawn automatico mantendo a partida</option>
                    </select>
                </div>
                <div class="field">
                    <label>SISTEMA DE PONTUACAO</label>
                    <select name="scoreMode">
                        <option value="per_round" ${scoreMode === 'per_round' ? 'selected' : ''}>1 ponto por round/onda vencida</option>
                        <option value="per_kill" ${scoreMode === 'per_kill' ? 'selected' : ''}>1 ponto por inimigo abatido</option>
                    </select>
                </div>
                <div class="field">
                    <label>PROGRESSAO POR ONDAS</label>
                    <select name="waveProgression">
                        <option value="false" ${!waveProg ? 'selected' : ''}>Quantidade fixa de inimigos</option>
                        <option value="true" ${waveProg ? 'selected' : ''}>Escala por onda (Base -> Maximo)</option>
                    </select>
                </div>
                <div class="field">
                    <label>MANTER HP/MUNICAO ENTRE ONDAS</label>
                    <select name="keepResourcesBetweenWaves">
                        <option value="false" ${!item.keepResourcesBetweenWaves ? 'selected' : ''}>Nao (Restaurar a cada onda)</option>
                        <option value="true" ${item.keepResourcesBetweenWaves ? 'selected' : ''}>Sim (Sobrevivencia continua)</option>
                    </select>
                </div>
                <div class="field full">
                    <label>INIMIGOS PERMITIDOS NO MODO</label>
                    <div style="padding:8px 10px;background:#f9fafb;border:1px solid #d4d8df;border-radius:4px;">${enemyCheckboxes || 'Nenhum inimigo cadastrado.'}</div>
                </div>
                <div class="field"><label>BOTS FIXOS (0 = usar config Arena)</label><input type="number" step="1" min="0" max="10" name="botCount" value="${item.botCount || 0}"></div>
                <div class="field"><label>META DE PONTOS (0 = infinito)</label><input type="number" step="1" min="0" name="scoreLimit" value="${item.scoreLimit ?? 0}"></div>
                <div class="field"><label>TEMPO DE RESPAWN (seg)</label><input type="number" step="0.2" min="0.4" name="respawnDelay" value="${item.respawnDelay || 2.0}"></div>
                <div class="field"><label>HP MAXIMO DO JOGADOR</label><input type="number" step="5" min="10" name="playerMaxHp" value="${item.playerMaxHp ?? 100}"></div>
                <div class="field"><label>BASE INICIAL DE ONDA</label><input type="number" step="1" min="1" name="waveBaseCount" value="${item.waveBaseCount ?? 2}"></div>
                <div class="field"><label>LIMITE MAXIMO POR ONDA</label><input type="number" step="1" min="1" max="20" name="waveMaxCount" value="${item.waveMaxCount ?? 10}"></div>
            </div>
        `;
    } else {
        const modeOptions = (GameData.modes || []).map((m) =>
            `<option value="${escapeHtml(m.id)}" ${item.defaultModeId === m.id ? 'selected' : ''}>${escapeHtml(m.name)}</option>`
        ).join('');
        const sup = Array.isArray(item.supportedModes) ? item.supportedModes : [];
        const ov = item.ruleOverrides || {};
        const supCheckboxes = (GameData.modes || []).map((m) => {
            const checked = sup.includes(m.id) ? 'checked' : '';
            return `<label style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-weight:700;font-size:12px;"><input type="checkbox" name="supportedModes" value="${escapeHtml(m.id)}" ${checked}> ${escapeHtml(m.name)}</label>`;
        }).join('');

        formEl.innerHTML = `
            <div class="form-grid">
                <div class="field"><label>ID UNICO DO MAPA</label><input name="id" value="${escapeHtml(item.id)}" required></div>
                <div class="field"><label>NOME DO MAPA</label><input name="name" value="${escapeHtml(item.name)}" required></div>
                <div class="field full"><label>DESCRICAO</label><input name="description" value="${escapeHtml(item.description || '')}"></div>
                <div class="field"><label>TAMANHO DA ARENA (metros, 24..100)</label><input type="number" step="2" min="24" max="100" name="size" value="${item.size || 44}"></div>
                <div class="field"><label>MODO PADRAO VINCULADO</label><select name="defaultModeId">${modeOptions}</select></div>
                <div class="field"><label>OVERRIDE HP JOGADOR (0 = padrão)</label><input type="number" step="5" min="0" name="overridePlayerMaxHp" value="${ov.playerMaxHp || 0}"></div>
                <div class="field"><label>OVERRIDE META PONTOS (0 = padrão)</label><input type="number" step="1" min="0" name="overrideScoreLimit" value="${ov.scoreLimit || 0}"></div>
                <div class="field"><label>OVERRIDE QTD. BOTS (0 = padrão)</label><input type="number" step="1" min="0" max="10" name="overrideBotCount" value="${ov.botCount || 0}"></div>
                <div class="field full">
                    <label>MODOS COMPATIVEIS</label>
                    <div style="padding:8px 10px;background:#f9fafb;border:1px solid #d4d8df;border-radius:4px;">${supCheckboxes || 'Nenhum modo.'}</div>
                </div>
            </div>
        `;
        renderMapCanvas();
    }
}

/**
 * Desenha a planta baixa 2D do mapa selecionado no `<canvas id="map-canvas">`.
 */
function renderMapCanvas() {
    if (!mapCanvasEl || currentTab !== 'maps') return;
    const list = GameData.maps || [];
    const mapObj = list[selectedIndex];
    if (!mapObj) return;
    const ctx = mapCanvasEl.getContext('2d');
    if (!ctx) return;

    const W = mapCanvasEl.width;
    const H = mapCanvasEl.height;
    const size = Math.max(24, Number(mapObj.size) || 44);
    const half = size * 0.5;
    const toPxX = (wx) => ((wx + half) / size) * W;
    const toPxZ = (wz) => ((wz + half) / size) * H;
    const scale = W / size;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, W, H);

    // Grade de 2m
    ctx.strokeStyle = 'rgba(17, 19, 21, 0.08)';
    ctx.lineWidth = 1;
    for (let g = -half; g <= half; g += 2) {
        const px = toPxX(g);
        const pz = toPxZ(g);
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, pz); ctx.lineTo(W, pz); ctx.stroke();
    }

    // Blocos
    const boxes = Array.isArray(mapObj.boxes) ? mapObj.boxes : [];
    boxes.forEach((b) => {
        const col = Array.isArray(b.color) ? rgbToHex(b.color) : '#cfd4dc';
        ctx.fillStyle = col;
        ctx.strokeStyle = '#111315';
        ctx.lineWidth = 1.5;
        const rx = toPxX(b.x - b.w * 0.5);
        const rz = toPxZ(b.z - b.d * 0.5);
        const rw = b.w * scale;
        const rd = b.d * scale;
        ctx.fillRect(rx, rz, rw, rd);
        ctx.strokeRect(rx, rz, rw, rd);
    });

    // Preview do bloco sendo arrastado
    if (mapDragStart && mapDragCurrent) {
        const minX = Math.min(mapDragStart.x, mapDragCurrent.x);
        const maxX = Math.max(mapDragStart.x, mapDragCurrent.x);
        const minZ = Math.min(mapDragStart.z, mapDragCurrent.z);
        const maxZ = Math.max(mapDragStart.z, mapDragCurrent.z);
        ctx.fillStyle = 'rgba(255, 30, 30, 0.25)';
        ctx.strokeStyle = '#ff1e1e';
        ctx.fillRect(toPxX(minX), toPxZ(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale);
        ctx.strokeRect(toPxX(minX), toPxZ(minZ), (maxX - minX) * scale, (maxZ - minZ) * scale);
    }

    // Marcadores / Zonas
    const markers = Array.isArray(mapObj.markers) ? mapObj.markers : [];
    markers.forEach((m) => {
        const mx = toPxX(m.x);
        const mz = toPxZ(m.z);
        ctx.beginPath();
        ctx.arc(mx, mz, (Number(m.radius) || 1.5) * scale, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#d97706';
        ctx.stroke();
    });

    // Spawns
    const drawSpawns = (arr, color) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((sp) => {
            ctx.beginPath();
            ctx.arc(toPxX(sp.x), toPxZ(sp.z), 6, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
        });
    };
    if (mapObj.spawns) {
        drawSpawns(mapObj.spawns.blue, '#2563eb');
        drawSpawns(mapObj.spawns.red, '#ff1e1e');
    }
}

if (mapCanvasEl) {
    const getWorldCoord = (e) => {
        const mapObj = (GameData.maps || [])[selectedIndex];
        const size = Math.max(24, Number(mapObj && mapObj.size) || 44);
        const half = size * 0.5;
        const rect = mapCanvasEl.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width;
        const nz = (e.clientY - rect.top) / rect.height;
        const snap = (v) => Math.round(v * 2) / 2;
        return {
            x: snap(nx * size - half),
            z: snap(nz * size - half)
        };
    };

    mapCanvasEl.addEventListener('mousedown', (e) => {
        if (currentTab !== 'maps') return;
        const mapObj = (GameData.maps || [])[selectedIndex];
        if (!mapObj) return;
        const tool = mapToolSelectEl ? mapToolSelectEl.value : 'block_low';
        const pt = getWorldCoord(e);

        if (tool.startsWith('block_')) {
            mapDragStart = pt;
            mapDragCurrent = pt;
            renderMapCanvas();
            return;
        }

        if (!mapObj.spawns) mapObj.spawns = { blue: [], red: [] };
        if (!Array.isArray(mapObj.markers)) mapObj.markers = [];
        if (!Array.isArray(mapObj.boxes)) mapObj.boxes = [];

        if (tool === 'spawn_blue') {
            mapObj.spawns.blue.push({ x: pt.x, z: pt.z, yaw: 0 });
        } else if (tool === 'spawn_red') {
            mapObj.spawns.red.push({ x: pt.x, z: pt.z, yaw: Math.PI });
        } else if (tool === 'marker_zone') {
            mapObj.markers.push({ id: 'zone_' + Date.now(), type: 'capture_zone', x: pt.x, y: 0, z: pt.z, radius: 2.0 });
        } else if (tool === 'erase') {
            mapObj.boxes = mapObj.boxes.filter((b) => !(Math.abs(pt.x - b.x) <= b.w * 0.5 + 0.3 && Math.abs(pt.z - b.z) <= b.d * 0.5 + 0.3));
            mapObj.markers = mapObj.markers.filter((m) => Math.hypot(pt.x - m.x, pt.z - m.z) > (m.radius || 1.5));
            mapObj.spawns.blue = mapObj.spawns.blue.filter((s) => Math.hypot(pt.x - s.x, pt.z - s.z) > 1.2);
            mapObj.spawns.red = mapObj.spawns.red.filter((s) => Math.hypot(pt.x - s.x, pt.z - s.z) > 1.2);
        }
        GameData.saveMaps(GameData.maps);
        renderList();
        renderMapCanvas();
    });

    mapCanvasEl.addEventListener('mousemove', (e) => {
        if (!mapDragStart) return;
        mapDragCurrent = getWorldCoord(e);
        renderMapCanvas();
    });

    window.addEventListener('mouseup', () => {
        if (!mapDragStart || !mapDragCurrent) return;
        const mapObj = (GameData.maps || [])[selectedIndex];
        const tool = mapToolSelectEl ? mapToolSelectEl.value : 'block_low';
        if (mapObj && tool.startsWith('block_')) {
            const w = Math.max(1.0, Math.abs(mapDragCurrent.x - mapDragStart.x));
            const d = Math.max(1.0, Math.abs(mapDragCurrent.z - mapDragStart.z));
            const cx = (mapDragStart.x + mapDragCurrent.x) * 0.5;
            const cz = (mapDragStart.z + mapDragCurrent.z) * 0.5;
            const h = tool === 'block_high' ? 3.2 : (tool === 'block_step' ? 0.3 : 1.3);
            const baseY = parseNum(mapBlockYEl ? mapBlockYEl.value : 0, 0);
            const col = hexToRgb((mapBlockColorEl && mapBlockColorEl.value) || '#cfd4dc');
            if (!Array.isArray(mapObj.boxes)) mapObj.boxes = [];
            mapObj.boxes.push({ x: cx, y: baseY + h * 0.5, z: cz, w, h, d, color: col });
            GameData.saveMaps(GameData.maps);
            renderList();
        }
        mapDragStart = null;
        mapDragCurrent = null;
        renderMapCanvas();
    });
}

if (btnTestMapEl) {
    btnTestMapEl.addEventListener('click', () => {
        const mapObj = (GameData.maps || [])[selectedIndex];
        if (!mapObj) return;
        GameData.saveMaps(GameData.maps);
        GameData.setSelectedMap(mapObj.id);
        const mode = mapObj.defaultModeId || GameData.gameMode || 'duel';
        window.location.href = `game.html?map=${encodeURIComponent(mapObj.id)}&mode=${encodeURIComponent(mode)}`;
    });
}

/**
 * Converte um array RGB normalizado [0..1] para string hexadecimal `#RRGGBB`.
 * @param {number[]} arr - Array [r, g, b].
 * @returns {string} Cor hexadecimal.
 */
function rgbToHex(arr) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
    return '#' + toHex(arr[0]) + toHex(arr[1]) + toHex(arr[2]);
}

/**
 * Converte uma string hexadecimal `#RRGGBB` para array RGB normalizado [0..1].
 * @param {string} hex - Cor hexadecimal.
 * @returns {number[]} Array [r, g, b].
 */
function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    return [
        parseInt(clean.substring(0, 2), 16) / 255,
        parseInt(clean.substring(2, 4), 16) / 255,
        parseInt(clean.substring(4, 6), 16) / 255
    ];
}

document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTab = btn.dataset.tab;
        selectedIndex = 0;
        renderList();
        renderForm();
    });
});

document.getElementById('btn-save-item').addEventListener('click', () => {
    const list = getActiveList();
    if (list.length === 0) return;
    const fd = new FormData(formEl);
    const item = list[selectedIndex];

    const newId = String(fd.get('id') || '').trim();
    const newName = String(fd.get('name') || '').trim();

    if (!newId || !newName) {
        showToast('ID e Nome sao obrigatorios.', true);
        return;
    }

    const hasDuplicateId = list.some((other, idx) => idx !== selectedIndex && other && other.id === newId);
    if (hasDuplicateId) {
        showToast(`ID "${newId}" ja existe! Escolha um ID unico.`, true);
        const idInput = formEl.querySelector('[name="id"]');
        if (idInput) idInput.focus();
        return;
    }

    if (currentTab === 'weapons') {
        item.id = newId;
        item.name = newName;
        item.category = fd.get('category') === 'secondary' ? 'secondary' : 'primary';
        item.role = String(fd.get('role') || '').trim();
        item.fireMode = fd.get('fireMode') === 'semi' ? 'semi' : 'auto';
        item.pellets = Math.max(1, parseNum(fd.get('pellets'), 1, true));
        item.damageBody = Math.max(0, parseNum(fd.get('damageBody'), 20));
        item.damageHead = Math.max(0, parseNum(fd.get('damageHead'), 50));
        item.fireRate = Math.max(0.02, parseNum(fd.get('fireRate'), 0.12));
        item.magSize = Math.max(1, parseNum(fd.get('magSize'), 30, true));
        item.reserveAmmo = Math.max(0, parseNum(fd.get('reserveAmmo'), 90, true));
        item.reloadTime = Math.max(0.1, parseNum(fd.get('reloadTime'), 1.3));
        item.spreadBase = Math.max(0, parseNum(fd.get('spreadBase'), 0.005));
        item.spreadPerShot = Math.max(0, parseNum(fd.get('spreadPerShot'), 0.007));
        item.maxSpread = Math.max(item.spreadBase, parseNum(fd.get('maxSpread'), 0.06));
        item.recoilPitch = Math.max(0, parseNum(fd.get('recoilPitch'), 0.014));
        item.knockback = Math.max(0, parseNum(fd.get('knockback'), 3.5));
        item.colors = {
            primary: hexToRgb(fd.get('colorPrimary') || '#141417'),
            accent: hexToRgb(fd.get('colorAccent') || '#38383d'),
            sight: hexToRgb(fd.get('colorSight') || '#ff1a1a')
        };
        item.statsBars = {
            damage: Math.min(100, Math.round((item.damageBody * item.pellets) * 0.9)),
            fireRate: Math.min(100, Math.max(10, Math.round((1.2 - item.fireRate) * 80))),
            accuracy: Math.min(100, Math.max(15, Math.round((0.08 - item.spreadBase) * 1250)))
        };
        GameData.saveWeapons(list);
    } else if (currentTab === 'enemies') {
        item.id = newId;
        item.name = newName;
        item.description = String(fd.get('description') || '').trim();
        item.aiType = fd.get('aiType') === 'melee_rush' ? 'melee_rush' : 'ranged_tactical';
        item.scoreReward = Math.max(0, parseNum(fd.get('scoreReward'), 100, true));
        item.hp = Math.max(1, parseNum(fd.get('hp'), 100));
        item.speed = Math.max(0.5, parseNum(fd.get('speed'), 6.0));
        item.attackRange = Math.max(0.5, parseNum(fd.get('attackRange'), 1.5));
        item.attackCooldown = Math.max(0.05, parseNum(fd.get('attackCooldown'), 0.5));
        item.damageBody = Math.max(0, parseNum(fd.get('damageBody'), 15));
        item.damageHead = Math.max(0, parseNum(fd.get('damageHead'), 30));
        item.scale = {
            width: Math.max(0.3, parseNum(fd.get('scaleW'), 1.0)),
            height: Math.max(0.3, parseNum(fd.get('scaleH'), 1.0))
        };
        const rgb = hexToRgb(fd.get('colorMain') || '#ff1a1a');
        const visorRgb = hexToRgb(fd.get('colorVisor') || '#141417');
        item.colors = {
            main: rgb,
            dark: [rgb[0] * 0.6, rgb[1] * 0.6, rgb[2] * 0.6],
            visor: visorRgb
        };
        GameData.saveEnemies(list);
    } else if (currentTab === 'modes') {
        const rs = fd.get('ruleset');
        const rawBotCount = parseNum(fd.get('botCount'), 0, true);
        item.id = newId;
        item.name = newName;
        item.description = String(fd.get('description') || '').trim();
        item.badge = String(fd.get('badge') || 'CUSTOM').trim();
        item.ruleset = (rs === 'horde' || rs === 'deathmatch') ? rs : 'elimination';
        item.enemyRespawn = fd.get('enemyRespawn') === 'individual' ? 'individual' : 'none';
        item.onAllEnemiesDead = fd.get('onAllEnemiesDead') === 'next_wave_inplace' ? 'next_wave_inplace' : 'reset_round';
        item.playerRespawn = fd.get('playerRespawn') === 'timed' ? 'timed' : 'round_reset';
        item.scoreMode = fd.get('scoreMode') === 'per_kill' ? 'per_kill' : 'per_round';
        item.waveProgression = fd.get('waveProgression') === 'true';
        item.enemyIds = fd.getAll('enemyIds').map((v) => String(v));
        item.botCount = rawBotCount > 0 ? rawBotCount : null;
        item.scoreLimit = Math.max(0, parseNum(fd.get('scoreLimit'), 0, true));
        item.respawnDelay = Math.max(0.4, parseNum(fd.get('respawnDelay'), 2.0));
        item.playerMaxHp = Math.max(10, parseNum(fd.get('playerMaxHp'), 100, true));
        item.waveBaseCount = Math.max(1, parseNum(fd.get('waveBaseCount'), 2, true));
        item.waveMaxCount = Math.max(item.waveBaseCount, parseNum(fd.get('waveMaxCount'), 10, true));
        item.keepResourcesBetweenWaves = fd.get('keepResourcesBetweenWaves') === 'true';
        GameData.saveModes(list);
    } else {
        item.id = newId;
        item.name = newName;
        item.description = String(fd.get('description') || '').trim();
        item.size = Math.max(24, Math.min(100, parseNum(fd.get('size'), 44, true)));
        item.defaultModeId = String(fd.get('defaultModeId') || 'duel');
        item.supportedModes = fd.getAll('supportedModes').map((v) => String(v));
        const ovHp = parseNum(fd.get('overridePlayerMaxHp'), 0, true);
        const ovScore = parseNum(fd.get('overrideScoreLimit'), 0, true);
        const ovBots = parseNum(fd.get('overrideBotCount'), 0, true);
        const overrides = {};
        if (ovHp > 0) overrides.playerMaxHp = ovHp;
        if (ovScore > 0) overrides.scoreLimit = ovScore;
        if (ovBots > 0) overrides.botCount = ovBots;
        item.ruleOverrides = Object.keys(overrides).length > 0 ? overrides : undefined;
        GameData.saveMaps(list);
    }
    renderList();
    renderForm();
    showToast('Salvo e sincronizado com o jogo!');
});
document.getElementById('btn-new-item').addEventListener('click', () => {
    const list = getActiveList();
    if (currentTab === 'weapons') {
        list.push({
            id: 'custom_weapon_' + Date.now(),
            name: 'NOVA ARMA CUSTOM',
            category: 'primary',
            role: 'Prototipo Experimental',
            fireMode: 'auto',
            pellets: 1,
            damageBody: 30,
            damageHead: 90,
            fireRate: 0.12,
            magSize: 25,
            reserveAmmo: 100,
            reloadTime: 1.3,
            spreadBase: 0.006,
            spreadPerShot: 0.008,
            maxSpread: 0.06,
            recoilPitch: 0.015,
            knockback: 4.0,
            statsBars: { damage: 70, fireRate: 75, accuracy: 75 },
            colors: { primary: [0.1, 0.1, 0.12], accent: [0.3, 0.3, 0.34], sight: [1.0, 0.1, 0.1] }
        });
        GameData.saveWeapons(list);
    } else if (currentTab === 'enemies') {
        list.push({
            id: 'custom_zombie_' + Date.now(),
            name: 'ZUMBI MUTANTE',
            description: 'Criatura customizada no editor JSON.',
            aiType: 'melee_rush',
            hp: 120,
            speed: 7.5,
            scale: { width: 1.05, height: 1.05 },
            attackRange: 1.5,
            attackCooldown: 0.8,
            damageBody: 22,
            damageHead: 22,
            scoreReward: 100,
            colors: { main: [0.2, 0.6, 0.3], dark: [0.1, 0.35, 0.18], visor: [1.0, 0.1, 0.1] }
        });
        GameData.saveEnemies(list);
    } else if (currentTab === 'modes') {
        const defaultEnemyId = (GameData.enemies && GameData.enemies[0]) ? GameData.enemies[0].id : 'tactical_soldier';
        list.push({
            id: 'custom_mode_' + Date.now(),
            name: 'NOVO MODO CUSTOM',
            badge: 'CUSTOM',
            description: 'Modo criado no Estudio de Dados.',
            ruleset: 'deathmatch',
            enemyIds: [defaultEnemyId],
            botCount: 3,
            scoreLimit: 10,
            respawnDelay: 2.0,
            keepResourcesBetweenWaves: false,
            waveBaseCount: 2,
            waveMaxCount: 10,
            playerMaxHp: 100
        });
        GameData.saveModes(list);
    } else {
        list.push({
            id: 'custom_map_' + Date.now(),
            name: 'NOVO MAPA CUSTOM',
            description: 'Mapa criado no Criador de Mapas.',
            size: 44,
            height: 22,
            defaultModeId: 'duel',
            supportedModes: ['duel', 'horde', 'deathmatch'],
            spawns: {
                blue: [{ x: 0, z: 18, yaw: 0 }],
                red: [{ x: 0, z: -18, yaw: Math.PI }]
            },
            markers: [],
            boxes: []
        });
        GameData.saveMaps(list);
    }
    selectedIndex = list.length - 1;
    renderList();
    renderForm();
    showToast('Novo registro criado!');
});
document.getElementById('btn-delete-item').addEventListener('click', () => {
    const list = getActiveList();
    if (list.length <= 1) {
        showToast('Mantenha pelo menos 1 item cadastrado.');
        return;
    }
    list.splice(selectedIndex, 1);
    selectedIndex = 0;
    if (currentTab === 'weapons') GameData.saveWeapons(list);
    else if (currentTab === 'enemies') GameData.saveEnemies(list);
    else if (currentTab === 'modes') GameData.saveModes(list);
    else GameData.saveMaps(list);
    renderList();
    renderForm();
    showToast('Registro removido.');
});
document.getElementById('btn-reset-defaults').addEventListener('click', async () => {
    await GameData.resetDefaults();
    selectedIndex = 0;
    renderList();
    renderForm();
    showToast('Valores recarregados de data/*.json!');
});
document.getElementById('btn-export-json').addEventListener('click', () => {
    const data = getActiveList();
    let fileName = 'weapons.json';
    if (currentTab === 'enemies') fileName = 'enemies.json';
    else if (currentTab === 'modes') fileName = 'modes.json';
    else if (currentTab === 'maps') fileName = 'maps.json';
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
});
GameData.whenReady(() => {
    renderList();
    renderForm();
});