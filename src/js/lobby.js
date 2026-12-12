/**
 * @fileoverview Controlador do Estudio de Dados (`editor.html`).
 * Permite criar, editar, remover, restaurar e exportar registros JSON de
 * armas (`weapons.json`) e inimigos (`enemies.json`) com sincronizacao imediata.
 */

/** @type {'weapons'|'enemies'} Aba ativa no editor. */
let currentTab = 'weapons';

/** @type {number} Indice do registro selecionado na lista lateral. */
let selectedIndex = 0;

const itemListEl = document.getElementById('item-list');
const formEl = document.getElementById('editor-form');
const sidebarTitleEl = document.getElementById('sidebar-title');
const editorTitleEl = document.getElementById('editor-title');
const toastEl = document.getElementById('toast');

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
    return currentTab === 'weapons' ? GameData.weapons : GameData.enemies;
}

/**
 * Renderiza a lista lateral de registros cadastrados na aba atual.
 */
function renderList() {
    const list = getActiveList();
    sidebarTitleEl.textContent = currentTab === 'weapons' ? 'ARMAS CADASTRADAS' : 'INIMIGOS & ZUMBIS';
    itemListEl.innerHTML = '';

    list.forEach((item, idx) => {
        const div = document.createElement('div');
        div.className = 'list-item' + (idx === selectedIndex ? ' active' : '');
        const slotTag = item.category === 'secondary' ? 'SECUNDÁRIA' : 'PRIMÁRIA';
        const sub = currentTab === 'weapons'
            ? `${slotTag} • ${(item.fireMode || 'auto').toUpperCase()} • Dano: ${item.damageBody}/${item.damageHead} • Pente: ${item.magSize}`
            : `${item.aiType === 'melee_rush' ? 'ZUMBI / MELEE' : 'TATICO / RANGED'} • HP: ${item.hp} • Vel: ${item.speed}`;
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
    } else {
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
    }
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
    } else {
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
    } else {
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
    else GameData.saveEnemies(list);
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
    const fileName = currentTab === 'weapons' ? 'weapons.json' : 'enemies.json';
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