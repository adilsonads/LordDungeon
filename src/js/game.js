/**
 * @fileoverview Nucleo principal da Arena Tatica (`game.html`).
 * Gerencia o loop de simulacao (120Hz Fixed Timestep), controles FPS (PointerLock,
 * teclado, mouse), sistema de 2 armas (Primaria + Secundaria com troca rapida 1/2/Q/Scroll),
 * balistica (Raycast AABB, pellets, recoil, spread), HUD e estado da partida.
 */

// ============================================================================
// Referencias de Elementos DOM (HUD & Menus)
// ============================================================================

const canvas = document.getElementById('glCanvas');
const overlay = document.getElementById('overlay');
const mainPanel = document.getElementById('main-panel');
const settingsPanel = document.getElementById('settings-panel');
const playBtn = document.getElementById('play-btn');
const fpsCounterEl = document.getElementById('fps-counter');
const ammoCurrentEl = document.getElementById('ammo-current');
const ammoReserveEl = document.getElementById('ammo-reserve');
const ammoBoxEl = document.querySelector('.ammo-box');
const weaponSlotBadgeEl = document.getElementById('weapon-slot-badge');
const weaponNameHudEl = document.getElementById('weapon-name-hud');
const hpCurrentEl = document.getElementById('hp-current');
const hpBoxEl = document.querySelector('.hp-box');
const damageVignetteEl = document.getElementById('damage-vignette');
const scopeOverlayEl = document.getElementById('scope-overlay');
const crosshairEl = document.getElementById('crosshair');
const reloadHintEl = document.getElementById('reload-hint');
const hitmarkerEl = document.getElementById('hitmarker');
const scorePlayerEl = document.getElementById('score-player');
const scoreBotEl = document.getElementById('score-bot');
const roundBannerEl = document.getElementById('round-banner');
const bannerTitleEl = document.getElementById('banner-title');
const bannerSubEl = document.getElementById('banner-sub');

const chTop = document.querySelector('.ch-top');
const chBottom = document.querySelector('.ch-bottom');
const chLeft = document.querySelector('.ch-left');
const chRight = document.querySelector('.ch-right');
const chLines = document.querySelectorAll('.ch-line');

const sensSlider = document.getElementById('sens-slider');
const sensValEl = document.getElementById('sens-val');
const chSizeSlider = document.getElementById('ch-size-slider');
const chSizeValEl = document.getElementById('ch-size-val');
const diffButtons = document.querySelectorAll('.diff-btn');
const colorButtons = document.querySelectorAll('.color-btn');

const openSettingsBtn = document.getElementById('open-settings-btn');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const applySettingsBtn = document.getElementById('apply-settings-btn');
const mapModeButtons = document.querySelectorAll('.map-mode-btn');
const customMapControls = document.getElementById('custom-map-controls');
const smallBlocksSlider = document.getElementById('small-blocks-slider');
const smallBlocksValEl = document.getElementById('small-blocks-val');
const largeBlocksSlider = document.getElementById('large-blocks-slider');
const largeBlocksValEl = document.getElementById('large-blocks-val');
const botCountSlider = document.getElementById('bot-count-slider');
const botCountValEl = document.getElementById('bot-count-val');

// ============================================================================
// Instancias e Estados Globais da Partida
// ============================================================================

/** @type {Renderer} Instancia do motor grafico WebGL. */
const renderer = new Renderer(canvas);

/** @type {Float32Array} Matriz base reutilizavel do viewmodel da arma. */
const WEAPON_BASE_MAT = Mat4.create();

/**
 * Estado geral da partida e placar.
 * @type {{mode: 'duel'|'horde', wave: number, playerScore: number, botScore: number, roundOver: boolean, roundTimer: number}}
 */
const match = {
    mode: 'duel',
    wave: 1,
    playerScore: 0,
    botScore: 0,
    roundOver: false,
    roundTimer: 0
};

/**
 * Estado fisico e controles do jogador em primeira pessoa.
 * @type {Object}
 */
const player = {
    team: 'blue',
    x: 0,
    y: 0,
    z: 18,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    hp: 100,
    alive: true,
    radius: 0.45,
    standHeight: 1.8,
    crouchHeight: 1.1,
    height: 1.8,
    eyeHeight: 1.6,
    speed: 9.0,
    crouchSpeed: 4.5,
    groundAccel: 85.0,
    airAccel: 18.0,
    friction: 11.0,
    jumpForce: 8.5,
    isGrounded: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    sensitivity: 0.0022,
    currentFov: 75,
    isAiming: false,
    stepTimer: 0
};

/**
 * Fabrica um objeto de estado balistico para um slot de arma.
 * @param {string} fallbackId - ID padrao caso GameData nao esteja disponivel.
 * @param {string} fallbackName - Nome padrao da arma.
 * @returns {Object} Estado independente do slot de arma.
 */
function createWeaponSlotState(fallbackId, fallbackName) {
    return {
        id: fallbackId,
        name: fallbackName,
        isSecondary: false,
        fireMode: 'auto',
        pellets: 1,
        damageBody: 25,
        damageHead: 100,
        magSize: 30,
        ammo: 30,
        reserveBase: 90,
        reserve: 90,
        fireRate: 0.1,
        reloadTime: 1.35,
        spreadBase: 0.004,
        spreadPerShot: 0.007,
        maxSpread: 0.06,
        recoilPitchStep: 0.014,
        knockback: 3.5,
        falloffStart: 20,
        falloffEnd: 45,
        minDamageMult: 0.72,
        adsStyle: 'iron_sight',
        adsFov: 56,
        adsSpreadMult: 0.38,
        adsMoveMult: 0.78,
        colorPrimary: COLORS.gunDark,
        colorAccent: COLORS.gunAccent,
        colorSight: COLORS.redHot
    };
}

/**
 * Gerenciador de Loadout (Slot 0 = Primaria, Slot 1 = Secundaria).
 * @type {{slots: Object[], activeSlot: number, switchTimer: number, switchDuration: number}}
 */
const loadout = {
    slots: [
        createWeaponSlotState('mk18_rifle', 'RIFLE TATICO MK-18'),
        createWeaponSlotState('viper_pistol', 'PISTOLA VIPER 9MM')
    ],
    activeSlot: 0,
    switchTimer: 0,
    switchDuration: 0.24
};

/**
 * Ponteiro ativo para o slot de arma em uso (mantem 100% de compatibilidade com todos os sistemas).
 * @type {Object}
 */
let weapon = loadout.slots[0];

/**
 * Estado transitorio de animacao, disparo e recuo da arma em maos.
 * @type {Object}
 */
const weaponAnim = {
    fireTimer: 0,
    isFiring: false,
    semiTriggerReleased: true,
    isReloading: false,
    reloadTimer: 0,
    recoilKick: 0,
    recoilPitch: 0,
    spread: 0.004,
    swayX: 0,
    swayY: 0,
    bobTimer: 0,
    muzzleFlash: 0,
    adsBlend: 0
};

/**
 * Converte um array RGB simples para `Float32Array`.
 * @param {number[]} arr - Array [r, g, b].
 * @param {Float32Array} fallback - Cor padrao caso `arr` seja invalido.
 * @returns {Float32Array} Vetor RGB de 3 elementos.
 */
function toWeaponColorFloat32(arr, fallback) {
    if (Array.isArray(arr) && arr.length >= 3) {
        return new Float32Array([arr[0], arr[1], arr[2]]);
    }
    return fallback;
}

/**
 * Popula um slot de arma a partir de um registro `WeaponData`.
 * @param {Object} slot - Objeto de destino em `loadout.slots`.
 * @param {WeaponData} w - Dados da arma do `GameData`.
 * @param {boolean} isSecondary - Indica se o slot e a pistola secundaria.
 */
function hydrateWeaponSlot(slot, w, isSecondary) {
    if (!slot || !w) return;
    slot.id = w.id || (isSecondary ? 'viper_pistol' : 'mk18_rifle');
    slot.name = w.name || (isSecondary ? 'PISTOLA VIPER 9MM' : 'RIFLE TATICO MK-18');
    slot.isSecondary = isSecondary;
    slot.fireMode = w.fireMode || 'auto';
    slot.pellets = Math.max(1, parseInt(w.pellets, 10) || 1);
    slot.damageBody = Number(w.damageBody) || 25;
    slot.damageHead = Number(w.damageHead) || 100;
    slot.fireRate = Number(w.fireRate) || 0.1;
    slot.magSize = Math.max(1, parseInt(w.magSize, 10) || 30);
    slot.reserveBase = Math.max(0, parseInt(w.reserveAmmo, 10) || 90);
    slot.reloadTime = Number(w.reloadTime) || 1.35;
    slot.spreadBase = Number(w.spreadBase) || 0.004;
    slot.spreadPerShot = Number(w.spreadPerShot) || 0.007;
    slot.maxSpread = Number(w.maxSpread) || 0.06;
    slot.recoilPitchStep = Number(w.recoilPitch) || 0.014;
    slot.knockback = Number(w.knockback) || 3.5;
    slot.falloffStart = Number.isFinite(Number(w.falloffStart)) ? Number(w.falloffStart) : 20;
    slot.falloffEnd = Number.isFinite(Number(w.falloffEnd)) ? Number(w.falloffEnd) : 45;
    slot.minDamageMult = Number.isFinite(Number(w.minDamageMult)) ? Math.max(0.1, Math.min(1.0, Number(w.minDamageMult))) : 1.0;
    slot.adsStyle = (w.adsStyle === 'scope' || w.adsStyle === 'none') ? w.adsStyle : 'iron_sight';
    slot.adsFov = Number.isFinite(Number(w.adsFov)) ? Math.max(15, Math.min(75, Number(w.adsFov))) : 58;
    slot.adsSpreadMult = Number.isFinite(Number(w.adsSpreadMult)) ? Math.max(0.01, Math.min(1.0, Number(w.adsSpreadMult))) : 0.4;
    slot.adsMoveMult = Number.isFinite(Number(w.adsMoveMult)) ? Math.max(0.3, Math.min(1.0, Number(w.adsMoveMult))) : 0.8;

    slot.ammo = slot.magSize;
    slot.reserve = slot.reserveBase;

    if (w.colors) {
        slot.colorPrimary = toWeaponColorFloat32(w.colors.primary, COLORS.gunDark);
        slot.colorAccent = toWeaponColorFloat32(w.colors.accent, COLORS.gunAccent);
        slot.colorSight = toWeaponColorFloat32(w.colors.sight, COLORS.redHot);
    }
}

/**
 * Inicializa ambos os slots (Primaria + Secundaria) a partir do `GameData`.
 * Se o jogador equipou a pistola no Lobby, ela vai para o Slot 2 e o rifle padrao para o Slot 1.
 */
function applyLoadoutFromGameData() {
    if (typeof GameData === 'undefined') return;

    const primaryData = typeof GameData.getEquippedPrimary === 'function'
        ? GameData.getEquippedPrimary()
        : GameData.getEquippedWeapon();

    const secondaryData = typeof GameData.getEquippedSecondary === 'function'
        ? GameData.getEquippedSecondary()
        : (GameData.getWeaponById('viper_pistol') || primaryData);

    hydrateWeaponSlot(loadout.slots[0], primaryData, false);
    hydrateWeaponSlot(loadout.slots[1], secondaryData, true);

    loadout.activeSlot = 0;
    loadout.switchTimer = 0;
    weapon = loadout.slots[0];
    weaponAnim.spread = weapon.spreadBase;
    syncEquippedWeaponToGlobalState();
}

/**
 * Sincroniza a arma atualmente ativa com `GameData` para que as hitboxes dos bots
 * recebam imediatamente o dano da arma em maos.
 */
function syncEquippedWeaponToGlobalState() {
    if (typeof GameData !== 'undefined' && GameData.getWeaponById(weapon.id)) {
        GameData.equippedWeaponId = weapon.id;
    }
    if (Array.isArray(bots) && typeof updateBotHitboxes === 'function') {
        for (let i = 0; i < bots.length; i++) {
            updateBotHitboxes(bots[i]);
        }
    }
}

/**
 * Alterna entre o slot primario (0) e secundario (1), cancelando recarga em andamento.
 * @param {number} targetSlot - Indice do slot (`0` ou `1`).
 */
function switchWeaponSlot(targetSlot) {
    if (!player.alive) return;
    if (targetSlot < 0 || targetSlot >= loadout.slots.length) return;
    if (targetSlot === loadout.activeSlot) return;

    loadout.activeSlot = targetSlot;
    loadout.switchTimer = loadout.switchDuration;
    weapon = loadout.slots[targetSlot];

    // Cancela recarga anterior e reseta recuo/dispersao para a nova arma
    weaponAnim.isReloading = false;
    weaponAnim.reloadTimer = 0;
    weaponAnim.isFiring = false;
    weaponAnim.semiTriggerReleased = true;
    weaponAnim.fireTimer = 0.08;
    weaponAnim.recoilPitch = 0;
    weaponAnim.recoilKick = 0;
    weaponAnim.spread = weapon.spreadBase;

    if (reloadHintEl) reloadHintEl.classList.add('hidden');
    if (typeof AudioEngine !== 'undefined' && AudioEngine.playEmpty) {
        AudioEngine.playEmpty();
    }

    syncEquippedWeaponToGlobalState();
    updateHUD();
    updateWeaponSlotHUD();
}

/**
 * Alterna para o outro slot disponivel (usado pela tecla Q e Scroll do mouse).
 */
function toggleWeaponSlot() {
    const nextSlot = loadout.activeSlot === 0 ? 1 : 0;
    switchWeaponSlot(nextSlot);
}

/**
 * Cria dinamicamente e atualiza o indicador visual de slots [1] Primaria / [2] Secundaria no HUD.
 */
function updateWeaponSlotHUD() {
    if (weaponSlotBadgeEl) {
        weaponSlotBadgeEl.textContent = loadout.activeSlot === 0 ? '[1] PRIMÁRIA' : '[2] SECUNDÁRIA';
    }
    if (weaponNameHudEl) {
        weaponNameHudEl.textContent = weapon.name;
    }

    let slotHud = document.getElementById('weapon-slots-hud');
    if (!slotHud && ammoBoxEl && ammoBoxEl.parentElement) {
        slotHud = document.createElement('div');
        slotHud.id = 'weapon-slots-hud';
        slotHud.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin-bottom:8px;font-family:inherit;text-align:right;pointer-events:none;';
        ammoBoxEl.parentElement.insertBefore(slotHud, ammoBoxEl);
    }
    if (!slotHud) return;

    slotHud.innerHTML = '';
    for (let i = 0; i < loadout.slots.length; i++) {
        const s = loadout.slots[i];
        const isActive = (loadout.activeSlot === i);
        const row = document.createElement('div');
        row.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:1px;padding:3px 8px;border-radius:3px;color:#fff;background:'
            + (isActive ? 'rgba(255,30,30,0.9)' : 'rgba(17,19,21,0.55)')
            + ';border-right:3px solid ' + (isActive ? '#fff' : 'transparent') + ';';
        row.textContent = '[' + (i + 1) + '] ' + s.name + ' (' + s.ammo + '/' + s.reserve + ')';
        slotHud.appendChild(row);
    }
}


/**
 * Sincroniza o modo de jogo (`duel` ou `horde`) com a URL ou `GameData`.
 */
function syncModeFromGameData() {
    const params = new URLSearchParams(window.location.search);
    const urlMap = params.get('map');
    if (urlMap && typeof GameData !== 'undefined' && typeof GameData.setSelectedMap === 'function') {
        GameData.setSelectedMap(urlMap);
    }
    const urlMode = params.get('mode');
    if (urlMode && typeof GameData !== 'undefined' && GameData.getModeById(urlMode)) {
        match.mode = urlMode;
        GameData.setGameMode(urlMode);
        return;
    }
    if (typeof GameData !== 'undefined') {
        const candidate = GameData.gameMode || localStorage.getItem('arena_tatica_mode') || 'duel';
        match.mode = GameData.getModeById(candidate) ? candidate : ((GameData.modes[0] && GameData.modes[0].id) || 'duel');
    }
}

// ============================================================================
// Persistencia e Listeners de Interface (Mira, Sensibilidade e Partida)
// ============================================================================

/** @const {string} Chave de persistencia das configuracoes da Arena no localStorage. */
const ARENA_SETTINGS_KEY = 'arena_tatica_settings';

/**
 * Atualiza visualmente o tamanho dos segmentos da mira central.
 * @param {number} size - Tamanho em pixels (4 a 20).
 */
function applyCrosshairSize(size) {
    if (chSizeValEl) chSizeValEl.textContent = size + 'px';
    if (chTop) {
        chTop.style.height = size + 'px';
        chTop.style.top = (-size - 4) + 'px';
    }
    if (chBottom) chBottom.style.height = size + 'px';
    if (chLeft) {
        chLeft.style.width = size + 'px';
        chLeft.style.left = (-size - 4) + 'px';
    }
    if (chRight) chRight.style.width = size + 'px';
}

/**
 * Atualiza a cor da mira central e sincroniza o botao ativo.
 * @param {string} color - Cor CSS hexadecimal.
 */
function applyCrosshairColor(color) {
    chLines.forEach((line) => { line.style.backgroundColor = color; });
    colorButtons.forEach((b) => {
        b.classList.toggle('active', b.dataset.color === color);
    });
}

/**
 * Salva as preferencias atuais da Arena (mira, sensibilidade, bots e mapa) no `localStorage`.
 */
function saveArenaPreferences() {
    const activeColorBtn = document.querySelector('.color-btn.active');
    const prefs = {
        sensitivity: sensSlider ? parseFloat(sensSlider.value) : Number((player.sensitivity * 1000).toFixed(1)),
        crosshairSize: chSizeSlider ? parseInt(chSizeSlider.value, 10) : 8,
        crosshairColor: activeColorBtn ? activeColorBtn.dataset.color : '#ff1e1e',
        difficulty: (typeof botConfig !== 'undefined' && botConfig.difficulty) ? botConfig.difficulty : 'medium',
        botCount: (typeof botConfig !== 'undefined' && Number.isFinite(botConfig.count)) ? botConfig.count : 1,
        mapMode: (typeof mapConfig !== 'undefined' && mapConfig.mode) ? mapConfig.mode : 'default',
        smallBlocks: (typeof mapConfig !== 'undefined' && Number.isFinite(mapConfig.smallBlocks)) ? mapConfig.smallBlocks : 6,
        largeBlocks: (typeof mapConfig !== 'undefined' && Number.isFinite(mapConfig.largeBlocks)) ? mapConfig.largeBlocks : 7
    };
    try {
        localStorage.setItem(ARENA_SETTINGS_KEY, JSON.stringify(prefs));
    } catch (e) {
        // Ignora falhas de quota/privacidade do navegador
    }
}

/**
 * Restaura as preferencias salvas no `localStorage` e sincroniza estado e controles da UI.
 */
function loadArenaPreferences() {
    let prefs = null;
    try {
        const raw = localStorage.getItem(ARENA_SETTINGS_KEY);
        if (raw) prefs = JSON.parse(raw);
    } catch (e) {
        prefs = null;
    }
    if (!prefs || typeof prefs !== 'object') return;

    const sens = Number(prefs.sensitivity);
    if (Number.isFinite(sens)) {
        const clampedSens = Math.max(0.5, Math.min(6.0, sens));
        player.sensitivity = clampedSens * 0.001;
        if (sensSlider) sensSlider.value = clampedSens.toFixed(1);
        if (sensValEl) sensValEl.textContent = clampedSens.toFixed(1);
    }

    const chSize = parseInt(prefs.crosshairSize, 10);
    if (Number.isFinite(chSize)) {
        const clampedSize = Math.max(4, Math.min(20, chSize));
        if (chSizeSlider) chSizeSlider.value = clampedSize;
        applyCrosshairSize(clampedSize);
    }

    if (typeof prefs.crosshairColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(prefs.crosshairColor)) {
        applyCrosshairColor(prefs.crosshairColor);
    }

    if (typeof botConfig !== 'undefined') {
        if (prefs.difficulty === 'easy' || prefs.difficulty === 'medium' || prefs.difficulty === 'pro') {
            botConfig.difficulty = prefs.difficulty;
            diffButtons.forEach((b) => b.classList.toggle('active', b.dataset.diff === prefs.difficulty));
        }
        const count = parseInt(prefs.botCount, 10);
        if (Number.isFinite(count)) {
            const clampedCount = Math.max(1, Math.min(5, count));
            botConfig.count = clampedCount;
            if (botCountSlider) botCountSlider.value = clampedCount;
            if (botCountValEl) botCountValEl.textContent = clampedCount;
        }
    }

    if (typeof mapConfig !== 'undefined') {
        const mode = prefs.mapMode === 'custom' ? 'custom' : 'default';
        mapConfig.mode = mode;
        mapModeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
        if (customMapControls) {
            customMapControls.classList.toggle('disabled-area', mode !== 'custom');
        }

        const small = parseInt(prefs.smallBlocks, 10);
        if (Number.isFinite(small)) {
            const clampedSmall = Math.max(0, Math.min(14, small));
            mapConfig.smallBlocks = clampedSmall;
            if (smallBlocksSlider) smallBlocksSlider.value = clampedSmall;
            if (smallBlocksValEl) smallBlocksValEl.textContent = clampedSmall;
        }

        const large = parseInt(prefs.largeBlocks, 10);
        if (Number.isFinite(large)) {
            const clampedLarge = Math.max(0, Math.min(12, large));
            mapConfig.largeBlocks = clampedLarge;
            if (largeBlocksSlider) largeBlocksSlider.value = clampedLarge;
            if (largeBlocksValEl) largeBlocksValEl.textContent = clampedLarge;
        }

        if (typeof buildArenaMap === 'function') {
            buildArenaMap();
        }
    }
}

if (sensSlider) {
    sensSlider.addEventListener('input', () => {
        const val = parseFloat(sensSlider.value);
        if (sensValEl) sensValEl.textContent = val.toFixed(1);
        player.sensitivity = val * 0.001;
        saveArenaPreferences();
    });
}

if (chSizeSlider) {
    chSizeSlider.addEventListener('input', () => {
        const size = parseInt(chSizeSlider.value, 10);
        applyCrosshairSize(size);
        saveArenaPreferences();
    });
}

diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
        diffButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        if (typeof botConfig !== 'undefined') {
            botConfig.difficulty = btn.dataset.diff;
        }
        saveArenaPreferences();
    });
});

colorButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
        applyCrosshairColor(btn.dataset.color);
        saveArenaPreferences();
    });
});

if (openSettingsBtn && mainPanel && settingsPanel) {
    openSettingsBtn.addEventListener('click', () => {
        mainPanel.classList.add('hidden');
        settingsPanel.classList.remove('hidden');
    });
}

if (closeSettingsBtn && mainPanel && settingsPanel) {
    closeSettingsBtn.addEventListener('click', () => {
        settingsPanel.classList.add('hidden');
        mainPanel.classList.remove('hidden');
    });
}

mapModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
        mapModeButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.mode || 'default';
        if (typeof mapConfig !== 'undefined') {
            mapConfig.mode = mode;
        }
        if (customMapControls) {
            customMapControls.classList.toggle('disabled-area', mode !== 'custom');
        }
        saveArenaPreferences();
    });
});

if (smallBlocksSlider) {
    smallBlocksSlider.addEventListener('input', () => {
        const val = parseInt(smallBlocksSlider.value, 10);
        if (smallBlocksValEl) smallBlocksValEl.textContent = val;
        if (typeof mapConfig !== 'undefined') mapConfig.smallBlocks = val;
        saveArenaPreferences();
    });
}

if (largeBlocksSlider) {
    largeBlocksSlider.addEventListener('input', () => {
        const val = parseInt(largeBlocksSlider.value, 10);
        if (largeBlocksValEl) largeBlocksValEl.textContent = val;
        if (typeof mapConfig !== 'undefined') mapConfig.largeBlocks = val;
        saveArenaPreferences();
    });
}

if (botCountSlider) {
    botCountSlider.addEventListener('input', () => {
        const val = parseInt(botCountSlider.value, 10);
        if (botCountValEl) botCountValEl.textContent = val;
        if (typeof botConfig !== 'undefined') botConfig.count = val;
        saveArenaPreferences();
    });
}

if (applySettingsBtn) {
    applySettingsBtn.addEventListener('click', () => {
        saveArenaPreferences();
        if (typeof buildArenaMap === 'function') buildArenaMap();
        match.wave = 1;
        resetRound();
        if (settingsPanel) settingsPanel.classList.add('hidden');
        if (mainPanel) mainPanel.classList.remove('hidden');
    });
}

// ============================================================================
// Entrada (Teclado, Mouse, Scroll & PointerLock)
// ============================================================================

/** @type {Object.<string, boolean>} Mapa de teclas pressionadas no momento. */
const keys = {};

/**
 * Quadro de entrada desacoplado (InputFrame) lido pela simulacao fisica.
 * Prepara a engine para bots/replays/multiplayer sem acoplar simulacao ao DOM.
 */
const inputFrame = {
    forward: 0,
    right: 0,
    crouch: false,
    fire: false,
    aim: false
};

/**
 * Atualiza o `inputFrame` a partir do estado atual do teclado.
 */
function syncKeyboardInputFrame() {
    inputFrame.forward = (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0);
    inputFrame.right = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
    inputFrame.crouch = !!(keys['ShiftLeft'] || keys['ControlLeft']);
}

/** @type {boolean} Indica se o cursor esta capturado na arena. */
let isLocked = false;
let hitmarkerTimeout = null;
let hurtTimeout = null;
let lastGap = -1;
let lastWheelTime = 0;

window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    syncKeyboardInputFrame();
    if (!isLocked) return;

    if (e.code === 'KeyR') startReload();
    if (e.code === 'Space' && !e.repeat) {
        player.jumpBufferTimer = 0.12;
    }
    if ((e.code === 'Digit1' || e.code === 'Numpad1') && !e.repeat) {
        switchWeaponSlot(0);
    }
    if ((e.code === 'Digit2' || e.code === 'Numpad2') && !e.repeat) {
        switchWeaponSlot(1);
    }
    if (e.code === 'KeyQ' && !e.repeat) {
        toggleWeaponSlot();
    }
});

window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    syncKeyboardInputFrame();
});

window.addEventListener('wheel', (e) => {
    if (!isLocked || !player.alive) return;
    if (Math.abs(e.deltaY) < 4) return;
    const now = performance.now();
    if (now - lastWheelTime < 140) return;
    lastWheelTime = now;
    toggleWeaponSlot();
}, { passive: true });

window.addEventListener('mousedown', (e) => {
    if (!isLocked) return;
    if (e.button === 0) {
        weaponAnim.isFiring = true;
        inputFrame.fire = true;
    } else if (e.button === 2) {
        inputFrame.aim = true;
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
        weaponAnim.isFiring = false;
        weaponAnim.semiTriggerReleased = true;
        inputFrame.fire = false;
    } else if (e.button === 2) {
        inputFrame.aim = false;
    }
});

window.addEventListener('contextmenu', (e) => {
    if (isLocked) e.preventDefault();
});

/**
 * Inicializa o audio e solicita captura do ponteiro (PointerLock) para entrar na partida.
 */
function enterArena() {
    if (typeof AudioEngine !== 'undefined' && AudioEngine.init) {
        AudioEngine.init();
    }

    if (canvas && canvas.requestPointerLock) {
        try {
            const lockPromise = canvas.requestPointerLock();
            if (lockPromise && typeof lockPromise.catch === 'function') {
                lockPromise.catch(() => {
                    isLocked = true;
                    if (overlay) overlay.classList.add('hidden');
                });
            }
        } catch (err) {
            isLocked = true;
            if (overlay) overlay.classList.add('hidden');
        }
    } else {
        isLocked = true;
        if (overlay) overlay.classList.add('hidden');
    }
}

if (playBtn) {
    playBtn.addEventListener('click', enterArena);
}

if (canvas) {
    canvas.addEventListener('click', () => {
        if (isLocked && document.pointerLockElement !== canvas && canvas.requestPointerLock) {
            try {
                const p = canvas.requestPointerLock();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (e) {}
        }
    });
}

document.addEventListener('pointerlockchange', () => {
    const lockedNow = (document.pointerLockElement === canvas);
    if (lockedNow) {
        isLocked = true;
        if (overlay) overlay.classList.add('hidden');
    } else if (isLocked) {
        isLocked = false;
        if (overlay) overlay.classList.remove('hidden');
        if (settingsPanel) settingsPanel.classList.add('hidden');
        if (mainPanel) mainPanel.classList.remove('hidden');
        weaponAnim.isFiring = false;
        weaponAnim.semiTriggerReleased = true;
        inputFrame.fire = false;
        inputFrame.aim = false;
        if (playBtn) playBtn.textContent = 'CONTINUAR PARTIDA';
    }
});

document.addEventListener('mousemove', (e) => {
    if (!isLocked || !player.alive) return;
    const zoomSensScale = Math.max(0.2, (player.currentFov || 75) / 75);
    const effSens = player.sensitivity * zoomSensScale;
    player.yaw -= e.movementX * effSens;
    player.pitch -= e.movementY * effSens;

    const maxPitch = (89 * Math.PI) / 180;
    player.pitch = Math.max(-maxPitch, Math.min(maxPitch, player.pitch));

    weaponAnim.swayX = Math.max(-0.03, Math.min(0.03, weaponAnim.swayX - e.movementX * 0.00015));
    weaponAnim.swayY = Math.max(-0.03, Math.min(0.03, weaponAnim.swayY + e.movementY * 0.00015));
});

// ============================================================================
// HUD, Feedback Visual & Controle de Rounds
// ============================================================================

/**
 * Atualiza os contadores de municao, slots de armas, vida e placar na interface HUD.
 */
function updateHUD() {
    if (ammoCurrentEl) ammoCurrentEl.textContent = weapon.ammo;
    if (ammoReserveEl) ammoReserveEl.textContent = weapon.reserve;
    const lowAmmoThreshold = Math.max(1, Math.ceil(weapon.magSize * 0.25));
    if (ammoBoxEl) ammoBoxEl.classList.toggle('low-ammo', weapon.ammo <= lowAmmoThreshold);

    updateWeaponSlotHUD();

    if (hpCurrentEl) hpCurrentEl.textContent = Math.max(0, player.hp);
    if (hpBoxEl) hpBoxEl.classList.toggle('low-hp', player.hp <= 30);

    if (scorePlayerEl) scorePlayerEl.textContent = match.playerScore;
    if (scoreBotEl) {
        const aliveCount = typeof getAliveBotsCount === 'function' ? getAliveBotsCount() : 0;
        if (typeof RulesetRunner !== 'undefined' && RulesetRunner.ctx) {
            scoreBotEl.textContent = RulesetRunner.getHudBotLabel(aliveCount);
        } else {
            scoreBotEl.textContent = aliveCount + ' BOTS (' + match.botScore + ')';
        }
    }
}

/**
 * Exibe brevemente o indicador visual de acerto (hitmarker) no centro da mira.
 */
function showHitmarker() {
    if (!hitmarkerEl) return;
    hitmarkerEl.classList.add('active');
    clearTimeout(hitmarkerTimeout);
    hitmarkerTimeout = setTimeout(() => hitmarkerEl.classList.remove('active'), 110);
}

/**
 * Ativa o pulso vermelho nas bordas da tela quando o jogador recebe dano.
 */
function triggerHurtEffect() {
    if (!damageVignetteEl) return;
    damageVignetteEl.classList.add('hurt');
    clearTimeout(hurtTimeout);
    hurtTimeout = setTimeout(() => damageVignetteEl.classList.remove('hurt'), 180);
}

/**
 * Reposiciona e revive o jogador em um modo com respawn continuo (ex.: Mata-Mata).
 */
function respawnPlayer() {
    const modeCfg = (typeof RulesetRunner !== 'undefined' && RulesetRunner.modeCfg) ? RulesetRunner.modeCfg : null;
    const maxHp = (modeCfg && Number(modeCfg.playerMaxHp) > 0) ? Number(modeCfg.playerMaxHp) : 100;
    const blueSpawns = (typeof getMapSpawns === 'function') ? getMapSpawns(player.team || 'blue') : [{ x: 0, z: 18, yaw: 0 }];
    const sp = blueSpawns[Math.floor(Math.random() * blueSpawns.length)];
    player.x = sp.x;
    player.y = 0;
    player.z = sp.z;
    player.vx = player.vy = player.vz = 0;
    player.yaw = typeof sp.yaw === 'number' ? sp.yaw : 0;
    player.pitch = 0;
    player.hp = maxHp;
    player.alive = true;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    weaponAnim.isReloading = false;
    weaponAnim.reloadTimer = 0;
    weaponAnim.recoilPitch = 0;
    weaponAnim.recoilKick = 0;
    weaponAnim.adsBlend = 0;
    player.currentFov = 75;
    player.isAiming = false;
    inputFrame.aim = false;
    if (scopeOverlayEl) scopeOverlayEl.classList.add('hidden');
    if (crosshairEl) crosshairEl.classList.remove('hidden');
    if (reloadHintEl) reloadHintEl.classList.add('hidden');
    updateHUD();
}

function advanceWaveInPlace() {
    match.wave++;
    const modeCfg = (typeof RulesetRunner !== 'undefined' && RulesetRunner.modeCfg) ? RulesetRunner.modeCfg : null;
    const keepResources = !!(modeCfg && modeCfg.keepResourcesBetweenWaves);
    const maxHp = (modeCfg && Number(modeCfg.playerMaxHp) > 0) ? Number(modeCfg.playerMaxHp) : 100;
    if (!keepResources) {
        player.hp = maxHp;
        applyLoadoutFromGameData();
    }
    if (typeof spawnAllBots === 'function' && typeof RulesetRunner !== 'undefined') {
        const customList = RulesetRunner.buildSpawnList();
        spawnAllBots(customList);
    }
    updateHUD();
    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('round:started', { mode: match.mode, wave: match.wave });
    }
}

/**
 * Reinicia o estado do jogador, slots de armas, pools visuais e inimigos para um novo round.
 */
function resetRound() {
    syncModeFromGameData();
    if (typeof buildArenaMap === 'function' && (typeof mapConfig === 'undefined' || mapConfig.mode === 'default')) {
        buildArenaMap();
    }

    const prevAlive = player.alive;
    const prevHp = player.hp;

    if (typeof RulesetRunner !== 'undefined') {
        RulesetRunner.activate({
            match,
            player,
            endRound,
            getAliveBotsCount: () => (typeof getAliveBotsCount === 'function' ? getAliveBotsCount() : 0),
            getConfiguredBotCount: () => (typeof botConfig !== 'undefined' ? botConfig.count : 1),
            updateHUD,
            respawnPlayer,
            advanceWaveInPlace,
            respawnBot: (idx) => {
                if (typeof respawnSingleBot === 'function') respawnSingleBot(idx);
                updateHUD();
            }
        });
    }

    const modeCfg = (typeof RulesetRunner !== 'undefined' && RulesetRunner.modeCfg) ? RulesetRunner.modeCfg : null;
    const keepResources = !!(modeCfg && modeCfg.keepResourcesBetweenWaves && match.wave > 1 && prevAlive);
    const maxHp = (modeCfg && Number(modeCfg.playerMaxHp) > 0) ? Number(modeCfg.playerMaxHp) : 100;

    if (!keepResources) {
        applyLoadoutFromGameData();
    }

    match.roundOver = false;
    if (roundBannerEl) roundBannerEl.classList.add('hidden');
    for (let i = 0; i < MAX_DECALS; i++) decalPool[i].active = false;
    for (let i = 0; i < MAX_TRACERS; i++) tracerPool[i].active = false;

    const blueSpawns = (typeof getMapSpawns === 'function') ? getMapSpawns(player.team || 'blue') : [{ x: 0, z: 18, yaw: 0 }];
    const sp = blueSpawns[Math.floor(Math.random() * blueSpawns.length)];
    player.x = sp.x;
    player.y = 0;
    player.z = sp.z;
    player.vx = player.vy = player.vz = 0;
    player.yaw = typeof sp.yaw === 'number' ? sp.yaw : 0;
    player.pitch = 0;
    player.hp = keepResources ? Math.max(1, prevHp) : maxHp;
    player.alive = true;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;

    weaponAnim.isReloading = false;
    weaponAnim.reloadTimer = 0;
    weaponAnim.recoilPitch = 0;
    weaponAnim.recoilKick = 0;
    weaponAnim.adsBlend = 0;
    weaponAnim.spread = weapon.spreadBase;
    player.currentFov = 75;
    player.isAiming = false;
    inputFrame.aim = false;
    if (scopeOverlayEl) scopeOverlayEl.classList.add('hidden');
    if (crosshairEl) crosshairEl.classList.remove('hidden');
    if (reloadHintEl) reloadHintEl.classList.add('hidden');

    if (typeof spawnAllBots === 'function') {
        const customList = (typeof RulesetRunner !== 'undefined') ? RulesetRunner.buildSpawnList() : null;
        spawnAllBots(customList);
    }

    updateHUD();
    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('round:started', { mode: match.mode, wave: match.wave });
    }
}

/**
 * Encerra o round atual, atualiza o placar/ondas e exibe o banner de resultado.
 * @param {boolean} playerWon - `true` se o jogador venceu o round/onda.
 * @param {string} reason - Motivo exibido no banner (ex: `"HEADSHOT!"`).
 */
function endRound(playerWon, reason) {
    if (match.roundOver) return;
    match.roundOver = true;
    match.roundTimer = 2.6;

    const modeCfg = (typeof RulesetRunner !== 'undefined' && RulesetRunner.modeCfg) ? RulesetRunner.modeCfg : null;
    const rulesetKey = modeCfg && modeCfg.ruleset ? modeCfg.ruleset : (match.mode === 'horde' ? 'horde' : 'elimination');
    const scoreLimit = Number(modeCfg && modeCfg.scoreLimit) || 0;

    if (playerWon) {
        if (rulesetKey !== 'deathmatch') match.playerScore++;
        if (rulesetKey === 'horde') {
            if (bannerTitleEl) {
                bannerTitleEl.textContent = 'ONDA ' + match.wave + ' CONCLUIDA';
                bannerTitleEl.style.color = '#ffffff';
            }
            match.wave++;
        } else if (bannerTitleEl) {
            bannerTitleEl.textContent = (scoreLimit > 0 && match.playerScore >= scoreLimit) ? 'PARTIDA VENCIDA!' : 'ROUND VENCIDO';
            bannerTitleEl.style.color = '#ffffff';
        }
        if (rulesetKey === 'elimination' && scoreLimit > 0 && match.playerScore >= scoreLimit) {
            match.playerScore = 0;
            match.botScore = 0;
        }
    } else {
        if (rulesetKey !== 'deathmatch') match.botScore++;
        if (rulesetKey === 'horde') {
            match.wave = 1;
        }
        if (bannerTitleEl) {
            bannerTitleEl.textContent = 'ELIMINADO';
            bannerTitleEl.style.color = '#ff1e1e';
        }
    }
    if (bannerSubEl) bannerSubEl.textContent = reason;
    if (roundBannerEl) roundBannerEl.classList.remove('hidden');
    updateHUD();
    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('round:ended', { playerWon, reason, mode: match.mode, wave: match.wave });
    }
}

// ============================================================================
// Balistica e Mecanica de Armas
// ============================================================================

/**
 * Inicia o ciclo de recarga da arma ativa caso haja municao reserva disponivel.
 */
function startReload() {
    if (loadout.switchTimer > 0) return;
    if (weaponAnim.isReloading || weapon.ammo === weapon.magSize || weapon.reserve <= 0) return;
    weaponAnim.isReloading = true;
    weaponAnim.reloadTimer = weapon.reloadTime;
    if (reloadHintEl) reloadHintEl.classList.remove('hidden');
    AudioEngine.playReload();
}

/**
 * Calcula o dano ajustado pela queda de dano por distancia (Damage Falloff).
 * @param {number} baseDamage - Dano base da arma (corpo ou cabeca).
 * @param {number} distance - Distancia ate o alvo em metros.
 * @param {Object} weaponSlot - Configuracao da arma ativa.
 * @returns {number} Dano final aplicado.
 */
function computeWeaponDamage(baseDamage, distance, weaponSlot) {
    const minMult = weaponSlot.minDamageMult;
    if (minMult >= 1.0 || distance <= weaponSlot.falloffStart) return baseDamage;
    const span = Math.max(0.01, weaponSlot.falloffEnd - weaponSlot.falloffStart);
    const t = Math.min(1.0, (distance - weaponSlot.falloffStart) / span);
    const mult = 1.0 - t * (1.0 - minMult);
    return Math.max(1, Math.round(baseDamage * mult));
}

/**
 * Executa um disparo completo da arma ativa: calcula dispersao dinamica (movimento/ar/ADS),
 * lanca raios por pellet contra paredes e hitboxes dos bots, aplica dano com falloff e knockback.
 */
function shoot() {
    if (weaponAnim.isReloading || loadout.switchTimer > 0 || !player.alive) return;

    if (weapon.fireMode === 'semi' && !weaponAnim.semiTriggerReleased) {
        return;
    }

    if (weapon.ammo <= 0) {
        AudioEngine.playEmpty();
        weaponAnim.fireTimer = 0.25;
        startReload();
        return;
    }

    if (weapon.fireMode === 'semi') {
        weaponAnim.semiTriggerReleased = false;
    }

    weapon.ammo--;
    updateHUD();
    AudioEngine.playShoot(0.35, weapon.isSecondary ? 1.25 : 1.0);

    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('weapon:fired', { shooter: player, weaponId: weapon.id });
    }

    if (typeof alertAllBotsNoise === 'function') {
        alertAllBotsNoise(player.x, player.z, 34.0);
    }

    weaponAnim.fireTimer = weapon.fireRate;
    weaponAnim.recoilKick = Math.min(0.16, 0.06 + weapon.recoilPitchStep * 1.4);
    weaponAnim.muzzleFlash = 0.035;

    const horizSpeed = Math.hypot(player.vx, player.vz);
    const moveRatio = Math.min(1.0, horizSpeed / player.speed);
    const moveInaccuracy = moveRatio * 0.035;
    const airInaccuracy = !player.isGrounded ? 0.075 : 0;
    const crouchSpreadFactor = inputFrame.crouch ? 0.50 : 1.0;
    const adsSpreadFactor = 1.0 - weaponAnim.adsBlend * (1.0 - weapon.adsSpreadMult);
    const crouchAdsFactor = inputFrame.crouch && weaponAnim.adsBlend > 0.01 ? 0.65 : 1.0;
    const totalSpread = (weaponAnim.spread + moveInaccuracy + airInaccuracy) * crouchSpreadFactor * adsSpreadFactor * crouchAdsFactor;

    const totalPitch = player.pitch + weaponAnim.recoilPitch;
    const rox = player.x;
    const roy = player.y + player.eyeHeight;
    const roz = player.z;

    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    let anyHit = false;
    let anyHeadshot = false;
    let killedAny = false;

    for (let p = 0; p < weapon.pellets; p++) {
        const spreadX = (Math.random() - 0.5) * totalSpread;
        const spreadY = (Math.random() - 0.5) * totalSpread;

        const dirX = -Math.sin(player.yaw + spreadX) * Math.cos(totalPitch + spreadY);
        const dirY = Math.sin(totalPitch + spreadY);
        const dirZ = -Math.cos(player.yaw + spreadX) * Math.cos(totalPitch + spreadY);

        const invLen = 1.0 / Math.hypot(dirX, dirY, dirZ);
        const rdx = dirX * invLen;
        const rdy = dirY * invLen;
        const rdz = dirZ * invLen;

        const muzzleX = rox + rightX * 0.22 + rdx * 0.65;
        const muzzleY = roy - 0.14 + rdy * 0.65;
        const muzzleZ = roz + rightZ * 0.22 + rdz * 0.65;

        let hasWallHit = false;
        BEST_WALL_HIT.distance = Infinity;
        for (let i = 0; i < mapBoxes.length; i++) {
            if (intersectRayAABB(rox, roy, roz, rdx, rdy, rdz, mapBoxes[i], TEMP_HIT)) {
                if (BEST_WALL_HIT.distance > TEMP_HIT.distance) {
                    BEST_WALL_HIT.distance = TEMP_HIT.distance;
                    BEST_WALL_HIT.px = TEMP_HIT.px;
                    BEST_WALL_HIT.py = TEMP_HIT.py;
                    BEST_WALL_HIT.pz = TEMP_HIT.pz;
                    BEST_WALL_HIT.nx = TEMP_HIT.nx;
                    BEST_WALL_HIT.ny = TEMP_HIT.ny;
                    BEST_WALL_HIT.nz = TEMP_HIT.nz;
                    hasWallHit = true;
                }
            }
        }

        let hitBot = null;
        let hitHitbox = null;
        let bestBotDist = BEST_WALL_HIT.distance;
        let botHitX = 0, botHitY = 0, botHitZ = 0;

        if (Array.isArray(bots)) {
            for (let bIdx = 0; bIdx < bots.length; bIdx++) {
                const b = bots[bIdx];
                if (!b || !b.alive) continue;
                updateBotHitboxes(b);
                for (let hIdx = 0; hIdx < b.hitboxes.length; hIdx++) {
                    const hb = b.hitboxes[hIdx];
                    if (intersectRayAABB(rox, roy, roz, rdx, rdy, rdz, hb, TEMP_HIT)) {
                        if (bestBotDist > TEMP_HIT.distance) {
                            bestBotDist = TEMP_HIT.distance;
                            hitBot = b;
                            hitHitbox = hb;
                            botHitX = TEMP_HIT.px;
                            botHitY = TEMP_HIT.py;
                            botHitZ = TEMP_HIT.pz;
                        }
                    }
                }
            }
        }

        const endDist = hitBot !== null ? bestBotDist : (hasWallHit ? BEST_WALL_HIT.distance : 80);
        spawnTracer(muzzleX, muzzleY, muzzleZ, rox + rdx * endDist, roy + rdy * endDist, roz + rdz * endDist, 0.015, weapon.colorSight);

        if (hitBot !== null && hitHitbox !== null) {
            const isHead = hitHitbox.type === 'head';
            const rawDmg = isHead ? weapon.damageHead : weapon.damageBody;
            const dmg = computeWeaponDamage(rawDmg, bestBotDist, weapon);
            anyHit = true;
            if (isHead) anyHeadshot = true;

            hitBot.hp -= dmg;
            hitBot.flashTimer = 0.08;
            hitBot.lastKnownX = player.x;
            hitBot.lastKnownZ = player.z;

            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('entity:damaged', {
                    attacker: player,
                    victim: hitBot,
                    damage: dmg,
                    isHeadshot: isHead,
                    distance: bestBotDist,
                    weaponId: weapon.id
                });
            }

            const kb = weapon.knockback * (1.0 / Math.max(0.8, hitBot.scaleW || 1.0));
            hitBot.vx += rdx * kb;
            hitBot.vz += rdz * kb;

            const diffCfg = BOT_DIFFICULTIES[botConfig.difficulty] || BOT_DIFFICULTIES.medium;
            hitBot.memoryTimer = diffCfg.memoryDuration;
            if (!hitBot.canSeePlayer) {
                hitBot.state = 'SEARCH';
                hitBot.searchTimer = 2.0;
            }
            spawnShatter(botHitX, botHitY, botHitZ, isHead ? 14 : 6);

            if (hitBot.hp <= 0 && hitBot.alive) {
                hitBot.alive = false;
                killedAny = true;
                spawnShatter(hitBot.x, hitBot.y + 1.0, hitBot.z, 35);
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('entity:killed', {
                        killer: player,
                        victim: hitBot,
                        isHeadshot: isHead,
                        weaponId: weapon.id
                    });
                }
            }
        } else if (hasWallHit) {
            spawnImpact(
                BEST_WALL_HIT.px, BEST_WALL_HIT.py, BEST_WALL_HIT.pz,
                BEST_WALL_HIT.nx, BEST_WALL_HIT.ny, BEST_WALL_HIT.nz
            );
        }
    }

    const recoilControl = (inputFrame.crouch ? 0.72 : 1.0) * (1.0 - weaponAnim.adsBlend * 0.30);
    weaponAnim.recoilPitch = Math.min(0.22, weaponAnim.recoilPitch + weapon.recoilPitchStep * recoilControl);
    weaponAnim.spread = Math.min(weapon.maxSpread, weaponAnim.spread + weapon.spreadPerShot * crouchSpreadFactor * adsSpreadFactor * crouchAdsFactor);

    if (anyHit) {
        showHitmarker();
        AudioEngine.playHit(anyHeadshot);
    }

    if (killedAny) {
        updateHUD();
        if (typeof RulesetRunner === 'undefined' && getAliveBotsCount() === 0) {
            endRound(true, anyHeadshot ? 'HEADSHOT!' : 'INIMIGOS ELIMINADOS');
        }
    }

    if (weapon.ammo === 0 && weapon.reserve > 0) {
        startReload();
    }
}

// ============================================================================
// Simulacao Fisica Fixa (120 Hz) e Renderizacao
// ============================================================================

/**
 * Executa um passo fixo de simulacao fisica do jogador, arma, bots e particulas.
 * @param {number} dt - Passo de tempo fixo (`1 / 120` segundos).
 */
function updateFixedPhysics(dt) {
    if (!isLocked) return;
    if (match.roundOver) {
        match.roundTimer -= dt;
        if (match.roundTimer <= 0) {
            resetRound();
        }
    }
    if (typeof RulesetRunner !== 'undefined') {
        RulesetRunner.update(dt);
    }
    if (!player.alive) {
        if (typeof updateAllBots === 'function') updateAllBots(dt);
        return;
    }

    const isCrouching = inputFrame.crouch;
    const canAim = inputFrame.aim && !weaponAnim.isReloading && loadout.switchTimer <= 0 && weapon.adsStyle !== 'none';
    player.isAiming = canAim;
    const adsTarget = canAim ? 1.0 : 0.0;
    weaponAnim.adsBlend += (adsTarget - weaponAnim.adsBlend) * Math.min(1, dt * 14);
    const targetFov = 75 - (75 - weapon.adsFov) * weaponAnim.adsBlend;
    player.currentFov += (targetFov - player.currentFov) * Math.min(1, dt * 16);

    const scopedIn = weapon.adsStyle === 'scope' && weaponAnim.adsBlend > 0.72;
    if (scopeOverlayEl) scopeOverlayEl.classList.toggle('hidden', !scopedIn);
    if (crosshairEl) crosshairEl.classList.toggle('hidden', scopedIn);

    const targetHeight = isCrouching ? player.crouchHeight : player.standHeight;
    if (targetHeight > player.height) {
        if (!checkCollision(player.x, player.y, player.z, player.radius, targetHeight)) {
            player.height = targetHeight;
        }
    } else {
        player.height = targetHeight;
    }
    player.eyeHeight += ((player.height - 0.2) - player.eyeHeight) * Math.min(1, dt * 15);

    const forwardX = -Math.sin(player.yaw);
    const forwardZ = -Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    let wishX = forwardX * inputFrame.forward + rightX * inputFrame.right;
    let wishZ = forwardZ * inputFrame.forward + rightZ * inputFrame.right;

    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0) {
        wishX /= wishLen;
        wishZ /= wishLen;
    }

    const adsSpeedMult = 1.0 - weaponAnim.adsBlend * (1.0 - weapon.adsMoveMult);
    const maxSpeed = (isCrouching ? player.crouchSpeed : player.speed) * adsSpeedMult;
    const preMoveSpeed = Math.hypot(player.vx, player.vz);
    if (preMoveSpeed > maxSpeed) {
        const speedCap = maxSpeed / preMoveSpeed;
        player.vx *= speedCap;
        player.vz *= speedCap;
    }
    if (player.isGrounded) {
        const speed = Math.hypot(player.vx, player.vz);
        if (speed > 0.001) {
            const dot = (player.vx * wishX + player.vz * wishZ) / speed;
            const counterMult = (wishLen > 0 && dot < -0.2) ? 2.1 : 1.0;
            const drop = speed * player.friction * counterMult * dt;
            const newSpeed = Math.max(0, speed - drop);
            const ratio = newSpeed / speed;
            player.vx *= ratio;
            player.vz *= ratio;
        }
    }

    if (wishLen > 0) {
        const accel = player.isGrounded ? player.groundAccel : player.airAccel;
        const currentProj = player.vx * wishX + player.vz * wishZ;
        const addSpeed = maxSpeed - currentProj;
        if (addSpeed > 0) {
            const accelSpeed = Math.min(addSpeed, accel * maxSpeed * dt * 0.15);
            player.vx += wishX * accelSpeed;
            player.vz += wishZ * accelSpeed;
        }
    }

    const currentHorizSpeed = Math.hypot(player.vx, player.vz);
    if (player.isGrounded && currentHorizSpeed > 0.5) {
        weaponAnim.bobTimer += dt * (isCrouching ? 7 : 12) * (currentHorizSpeed / player.speed);
    }
    if (player.isGrounded && !isCrouching && currentHorizSpeed > 1.2) {
        player.stepTimer -= dt;
        if (player.stepTimer <= 0) {
            player.stepTimer = Math.max(0.26, 3.1 / currentHorizSpeed);
            if (typeof AudioEngine !== 'undefined' && AudioEngine.playFootstep) {
                AudioEngine.playFootstep(0.14, false);
            }
        }
    } else {
        player.stepTimer = 0.06;
    }
    if (player.isGrounded && !isCrouching && currentHorizSpeed > 6.5) {
        if (typeof alertAllBotsNoise === 'function') {
            alertAllBotsNoise(player.x, player.z, 6.5);
        }
    }

    if (player.isGrounded) {
        player.coyoteTimer = 0.10;
    } else {
        player.coyoteTimer -= dt;
    }
    if (player.jumpBufferTimer > 0) {
        player.jumpBufferTimer -= dt;
    }
    if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
        player.vy = player.jumpForce;
        player.isGrounded = false;
        player.coyoteTimer = 0;
        player.jumpBufferTimer = 0;
    }

    player.vy -= 22.0 * dt;
    moveEntityWithCollision(player, dt);

    if (player.lastImpactVy > 0 && typeof computeFallDamage === 'function') {
        const fallDmg = computeFallDamage(player.lastImpactVy);
        if (fallDmg > 0) {
            player.hp -= fallDmg;
            if (typeof AudioEngine !== 'undefined' && AudioEngine.playHurt) AudioEngine.playHurt();
            triggerHurtEffect();
            updateHUD();
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('entity:damaged', { attacker: null, victim: player, damage: fallDmg, isHeadshot: false, cause: 'fall' });
            }
            if (player.hp <= 0 && player.alive) {
                player.alive = false;
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('entity:killed', { killer: null, victim: player, isHeadshot: false, cause: 'fall' });
                }
                if (typeof RulesetRunner === 'undefined') {
                    endRound(false, 'ELIMINADO POR QUEDA');
                }
                return;
            }
        }
    }

    if (loadout.switchTimer > 0) {
        loadout.switchTimer = Math.max(0, loadout.switchTimer - dt);
    }
    if (weaponAnim.fireTimer > 0) weaponAnim.fireTimer -= dt;
    if (weaponAnim.muzzleFlash > 0) weaponAnim.muzzleFlash -= dt;

    if (weaponAnim.isReloading) {
        weaponAnim.reloadTimer -= dt;
        if (weaponAnim.reloadTimer <= 0) {
            const needed = weapon.magSize - weapon.ammo;
            const load = Math.min(needed, weapon.reserve);
            weapon.ammo += load;
            weapon.reserve -= load;
            weaponAnim.isReloading = false;
            if (reloadHintEl) reloadHintEl.classList.add('hidden');
            updateHUD();
        }
    } else if (weaponAnim.isFiring && weaponAnim.fireTimer <= 0 && loadout.switchTimer <= 0) {
        shoot();
    }

    weaponAnim.recoilKick += (0 - weaponAnim.recoilKick) * Math.min(1, dt * 18);
    weaponAnim.swayX += (0 - weaponAnim.swayX) * Math.min(1, dt * 10);
    weaponAnim.swayY += (0 - weaponAnim.swayY) * Math.min(1, dt * 10);
    if (!weaponAnim.isFiring) {
        weaponAnim.recoilPitch += (0 - weaponAnim.recoilPitch) * Math.min(1, dt * 8);
        weaponAnim.spread += (weapon.spreadBase - weaponAnim.spread) * Math.min(1, dt * 8);
    }

    const moveSpread = Math.min(8, (currentHorizSpeed / player.speed) * 8);
    const airSpread = !player.isGrounded ? 12 : 0;
    const shootSpread = weaponAnim.spread * 280;
    const visCrouch = isCrouching ? 0.60 : 1.0;
    const visAds = 1.0 - weaponAnim.adsBlend * (1.0 - weapon.adsSpreadMult);
    const visCrouchAds = isCrouching && weaponAnim.adsBlend > 0.01 ? 0.72 : 1.0;
    const gap = Math.max(2, Math.round((4 + moveSpread + airSpread + shootSpread) * visCrouch * visAds * visCrouchAds));
    if (gap !== lastGap) {
        lastGap = gap;
        if (chTop) chTop.style.transform = 'translateY(' + (-gap + 4) + 'px)';
        if (chBottom) chBottom.style.transform = 'translateY(' + (gap - 4) + 'px)';
        if (chLeft) chLeft.style.transform = 'translateX(' + (-gap + 4) + 'px)';
        if (chRight) chRight.style.transform = 'translateX(' + (gap - 4) + 'px)';
    }

    if (typeof updateAllBots === 'function') {
        updateAllBots(dt);
    }
    if (typeof resolveAllEntityCollisions === 'function' && typeof bots !== 'undefined') {
        resolveAllEntityCollisions(player, bots);
    }
    if (typeof checkZoneTriggers === 'function') {
        checkZoneTriggers(player);
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particlePool[i];
        if (!p.active) continue;
        p.vy -= 14.0 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.life -= dt;
        if (p.life <= 0) p.active = false;
    }
    for (let i = 0; i < MAX_TRACERS; i++) {
        const t = tracerPool[i];
        if (!t.active) continue;
        t.life -= dt;
        if (t.life <= 0) t.active = false;
    }
}

/**
 * Desenha uma peca do modelo 3D da arma em primeira pessoa relativa a `WEAPON_BASE_MAT`.
 * @param {number} ox - Offset X.
 * @param {number} oy - Offset Y.
 * @param {number} oz - Offset Z.
 * @param {number} sx - Largura.
 * @param {number} sy - Altura.
 * @param {number} sz - Profundidade.
 * @param {Float32Array} color - Cor RGB normalizada.
 * @param {boolean} [unlit=false] - Se `true`, ignora iluminacao.
 */
function drawWeaponPart(ox, oy, oz, sx, sy, sz, color, unlit = false) {
    Mat4.copy(PART_MAT, WEAPON_BASE_MAT);
    Mat4.translate(PART_MAT, PART_MAT, ox, oy, oz);
    Mat4.scale(PART_MAT, PART_MAT, sx, sy, sz);
    renderer.drawMatrixBox(PART_MAT, color, unlit);
}

/**
 * Renderiza o viewmodel da arma equipada (diferenciando modelo de rifle/escopeta/sniper
 * e modelo compacto de pistola secundaria) com animacao de saque, sway, bobbing e recuo.
 */
function renderWeapon() {
    if (!player.alive) return;
    if (weapon.adsStyle === 'scope' && weaponAnim.adsBlend > 0.72) return;
    renderer.beginViewmodel();

    const ads = weapon.adsStyle === 'none' ? 0 : weaponAnim.adsBlend;
    const bobX = Math.cos(weaponAnim.bobTimer) * 0.012 * (1 - ads * 0.75);
    const bobY = Math.abs(Math.sin(weaponAnim.bobTimer)) * 0.012 * (1 - ads * 0.75);
    const swayScale = 1 - ads * 0.65;
    const reloadTilt = weaponAnim.isReloading ? -0.45 : 0;
    const switchRatio = loadout.switchDuration > 0 ? (loadout.switchTimer / loadout.switchDuration) : 0;
    const drawDropY = -switchRatio * 0.22;
    const drawPitch = -switchRatio * 0.55;

    const adsOffsetY = weapon.isSecondary ? 0.145 : 0.125;
    Mat4.identity(WEAPON_BASE_MAT);
    Mat4.translate(
        WEAPON_BASE_MAT,
        WEAPON_BASE_MAT,
        0.28 * (1 - ads) + weaponAnim.swayX * swayScale + bobX,
        -0.25 + adsOffsetY * ads + weaponAnim.swayY * swayScale - bobY + (reloadTilt * 0.15) + drawDropY,
        -0.55 + 0.12 * ads + weaponAnim.recoilKick
    );
    Mat4.rotateX(WEAPON_BASE_MAT, WEAPON_BASE_MAT, weaponAnim.recoilKick * 1.6 + reloadTilt + drawPitch);
    Mat4.rotateY(WEAPON_BASE_MAT, WEAPON_BASE_MAT, -0.04 * (1 - ads));

    if (weapon.isSecondary) {
        // Modelo compacto de Pistola Secundaria (Viper 9mm)
        drawWeaponPart(0, 0.01, -0.02, 0.052, 0.072, 0.25, weapon.colorPrimary, false);
        drawWeaponPart(0, 0.032, -0.03, 0.046, 0.034, 0.24, weapon.colorAccent, false);
        drawWeaponPart(0, 0.025, -0.17, 0.018, 0.018, 0.07, weapon.colorAccent, false);
        drawWeaponPart(0, -0.075, 0.05, 0.044, 0.13, 0.062, weapon.colorPrimary, false);
        drawWeaponPart(0, 0.055, -0.13, 0.012, 0.012, 0.015, weapon.colorSight, true);
        if (weaponAnim.muzzleFlash > 0) {
            drawWeaponPart(0, 0.025, -0.25, 0.065, 0.065, 0.065, weapon.colorSight, true);
        }
    } else {
        // Modelo de Arma Primaria (Rifle / Escopeta / Sniper)
        drawWeaponPart(0, 0, 0, 0.065, 0.09, 0.34, weapon.colorPrimary, false);
        drawWeaponPart(0, 0.018, -0.32, 0.022, 0.022, 0.30, weapon.colorAccent, false);
        drawWeaponPart(0, 0.005, -0.22, 0.055, 0.065, 0.22, weapon.colorAccent, false);
        drawWeaponPart(0, -0.11, -0.04, 0.045, 0.16, 0.07, weapon.colorPrimary, false);
        drawWeaponPart(0, 0.065, 0.02, 0.045, 0.045, 0.09, weapon.colorAccent, false);
        drawWeaponPart(0, 0.065, 0.02, 0.015, 0.015, 0.095, weapon.colorSight, true);
        if (weaponAnim.muzzleFlash > 0) {
            drawWeaponPart(0, 0.018, -0.49, 0.08, 0.08, 0.08, weapon.colorSight, true);
        }
    }
}

/** @const {number} Passo de tempo fixo da simulacao fisica (120 Hz). */
const FIXED_DT = 1.0 / 120.0;
let accumulator = 0;
let lastTime = performance.now();
let frames = 0;
let fpsTimer = 0;

/**
 * Loop principal de renderizacao e acumulacao de fisica (requestAnimationFrame).
 * @param {number} now - Timestamp atual em milissegundos.
 */
function gameLoop(now) {
    const frameTime = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    frames++;
    fpsTimer += frameTime;
    if (fpsTimer >= 0.5) {
        if (fpsCounterEl) fpsCounterEl.textContent = Math.round(frames / fpsTimer) + ' FPS';
        frames = 0;
        fpsTimer = 0;
    }
    accumulator += frameTime;
    while (accumulator >= FIXED_DT) {
        updateFixedPhysics(FIXED_DT);
        accumulator -= FIXED_DT;
    }
    const renderPitch = Math.min((89 * Math.PI) / 180, player.pitch + weaponAnim.recoilPitch * 0.7);
    renderer.beginFrame(player, renderPitch, player.currentFov);
    for (let i = 0; i < mapBoxes.length; i++) {
        renderer.drawBox(mapBoxes[i]);
    }
    for (let i = 0; i < MAX_DECALS; i++) {
        if (decalPool[i].active) renderer.drawBox(decalPool[i]);
    }
    if (typeof renderAllBots === 'function') {
        renderAllBots();
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
        if (particlePool[i].active) renderer.drawBox(particlePool[i]);
    }
    for (let i = 0; i < MAX_TRACERS; i++) {
        const t = tracerPool[i];
        if (!t.active) continue;
        const scale = Math.max(0.1, t.life / t.maxLife);
        Mat4.fromSegment(PART_MAT, t.x1, t.y1, t.z1, t.x2, t.y2, t.z2, t.thickness * scale);
        renderer.drawMatrixBox(PART_MAT, t.color || COLORS.redHot, true);
    }
    renderWeapon();
    requestAnimationFrame(gameLoop);
}

if (typeof GameEvents !== 'undefined' && typeof RulesetRunner !== 'undefined') {
    GameEvents.on('entity:killed', (payload) => {
        RulesetRunner.onEntityKilled(payload);
    });
}

loadArenaPreferences();

if (typeof GameData !== 'undefined' && typeof GameData.whenReady === 'function') {
    GameData.whenReady(() => {
        resetRound();
        requestAnimationFrame(gameLoop);
    });
} else {
    resetRound();
    requestAnimationFrame(gameLoop);
}
