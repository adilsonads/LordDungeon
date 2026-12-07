// /src/js/lobby.js
// Gerencia o Lobby conectado ao backend PHP (/api/characters.php) para contas online
// e mantém fallback localStorage automático para o modo Convidado Offline.

const SESSION_KEY = 'lord_dungeon_session_v1';
const CHARS_STORAGE_KEY = 'lord_dungeon_chars_preview_v1';
const ACTIVE_LAUNCH_KEY = 'lord_dungeon_active_session_v1';

const API_CHARACTERS_URL = new URL('../../api/characters.php', import.meta.url).href;
const LOGIN_URL = new URL('../../index.html', import.meta.url).href;
const GAME_URL = new URL('../../game.html', import.meta.url).href;
const STUDIO_URL = new URL('../../studio.html', import.meta.url).href;

const MAX_CHARACTERS = 3;

const CLASS_CATALOG = {
    warrior: {
        label: 'Guerreiro',
        icon: '⚔️',
        bonus: 'Vigor & Espadas',
        baseStats: { hp: 120, maxHp: 120, stamina: 100, attack: 12, defense: 8 }
    },
    miner_smith: {
        label: 'Minerador / Ferreiro',
        icon: '⛏️',
        bonus: 'Extração & Forja',
        baseStats: { hp: 105, maxHp: 105, stamina: 120, attack: 10, defense: 7 }
    },
    ranger: {
        label: 'Explorador',
        icon: '🏹',
        bonus: 'Agilidade & Arcos',
        baseStats: { hp: 100, maxHp: 100, stamina: 115, attack: 11, defense: 6 }
    }
};

// Elementos do DOM
const userBadgeEl = document.getElementById('lobby-user-badge');
const btnOpenEditor = document.getElementById('btn-open-editor');
const btnOpenStudio = document.getElementById('btn-open-studio');
const btnLogout = document.getElementById('btn-logout');

const charCountEl = document.getElementById('char-count');
const charListEl = document.getElementById('character-list');
const btnShowCreate = document.getElementById('btn-show-create-char');
const formCreateChar = document.getElementById('form-create-char');
const btnCancelCreate = document.getElementById('btn-cancel-create');
const btnConfirmCreate = document.getElementById('btn-confirm-create');

const worldCards = document.querySelectorAll('.ld-world-card');
const selectedSummaryEl = document.getElementById('selected-summary');
const btnEnterWorld = document.getElementById('btn-enter-world');
const statusEl = document.getElementById('lobby-status');

// Estado local do Lobby
let currentSession = null;
let characters = [];
let selectedCharId = null;
let selectedWorldId = 'world_main_01';

/**
 * Feedback visual
 */
function setStatus(message, type = 'error') {
    statusEl.textContent = message;
    statusEl.className = `mc-status ${type}`;
}

/**
 * Verifica se a sessão atual usa banco de dados online
 */
function isOnlineAccount() {
    return currentSession && currentSession.mode === 'online_account';
}

/**
 * Valida sessão ativa
 */
function loadUserSession() {
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

/**
 * Camada de Persistência Híbrida (MySQL via PHP para Online | localStorage para Convidado)
 */
function getGuestStorageKey() {
    return `${CHARS_STORAGE_KEY}_guest_offline`;
}

async function fetchCharactersRepository() {
    if (!isOnlineAccount()) {
        try {
            const raw = localStorage.getItem(getGuestStorageKey());
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    }

    const response = await fetch(API_CHARACTERS_URL, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        credentials: 'same-origin'
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data || !data.success) {
        if (response.status === 401) {
            sessionStorage.removeItem(SESSION_KEY);
            window.location.href = LOGIN_URL;
            return [];
        }
        throw new Error(data?.message || 'Erro ao carregar personagens do servidor.');
    }

    return data.characters || [];
}

async function createCharacterRepository({ name, classId, worldId }) {
    if (!isOnlineAccount()) {
        const template = CLASS_CATALOG[classId] || CLASS_CATALOG.warrior;
        const newChar = {
            id: `char_${Date.now()}`,
            name,
            class_id: classId,
            level: 1,
            xp: 0,
            world_id: worldId,
            position: { x: 0, y: 10, z: 0 },
            stats: { ...template.baseStats },
            professions: {
                mining: { level: 1, xp: 0 },
                blacksmithing: { level: 1, xp: 0 }
            },
            inventory: [],
            equipment: { helmet: null, chest: null, legs: null, boots: null, mainHand: null, offHand: null }
        };
        const updated = [...characters, newChar];
        localStorage.setItem(getGuestStorageKey(), JSON.stringify(updated));
        return newChar;
    }

    const response = await fetch(API_CHARACTERS_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        credentials: 'same-origin',
        body: JSON.stringify({
            name,
            class_id: classId,
            world_id: worldId
        })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data || !data.success) {
        throw new Error(data?.message || 'Não foi possível criar o personagem.');
    }

    return data.character;
}

async function deleteCharacterRepository(charId) {
    if (!isOnlineAccount()) {
        const updated = characters.filter(c => String(c.id) !== String(charId));
        localStorage.setItem(getGuestStorageKey(), JSON.stringify(updated));
        return;
    }

    const response = await fetch(API_CHARACTERS_URL, {
        method: 'DELETE',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        credentials: 'same-origin',
        body: JSON.stringify({ id: Number(charId) })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data || !data.success) {
        throw new Error(data?.message || 'Não foi possível excluir o personagem.');
    }
}

/**
 * Renderiza a lista de personagens e atualiza contadores
 */
function renderCharacters() {
    charCountEl.textContent = `${characters.length} / ${MAX_CHARACTERS}`;
    btnShowCreate.disabled = characters.length >= MAX_CHARACTERS;
    btnShowCreate.textContent = characters.length >= MAX_CHARACTERS
        ? 'Limite de Personagens Atingido'
        : '+ Criar Novo Personagem';

    if (characters.length === 0) {
        charListEl.innerHTML = `
            <p class="ld-empty-msg">
                Nenhum aventureiro criado ainda.<br>
                Clique abaixo para forjar seu primeiro personagem.
            </p>
        `;
        selectedCharId = null;
        updateLaunchPanel();
        return;
    }

    if (!selectedCharId || !characters.some(c => String(c.id) === String(selectedCharId))) {
        selectedCharId = characters[0].id;
    }

    charListEl.innerHTML = characters.map(char => {
        const cls = CLASS_CATALOG[char.class_id] || CLASS_CATALOG.warrior;
        const isSelected = String(char.id) === String(selectedCharId);

        return `
            <div class="ld-char-card ${isSelected ? 'selected' : ''}" data-char-id="${char.id}">
                <div class="ld-char-main">
                    <div class="ld-char-avatar">${cls.icon}</div>
                    <div class="ld-char-details">
                        <strong>${escapeHtml(char.name)}</strong>
                        <small>Nível ${char.level} • ${cls.label}</small>
                    </div>
                </div>
                <button type="button" class="ld-char-delete" data-delete-id="${char.id}" title="Excluir personagem">🗑</button>
            </div>
        `;
    }).join('');

    updateLaunchPanel();
}

/**
 * Atualiza o painel de resumo e habilita o botão de entrada no mundo
 */
function updateLaunchPanel() {
    const char = characters.find(c => String(c.id) === String(selectedCharId));

    if (!char) {
        selectedSummaryEl.innerHTML = 'Selecione ou crie um personagem para entrar no mundo.';
        btnEnterWorld.disabled = true;
        return;
    }

    const cls = CLASS_CATALOG[char.class_id] || CLASS_CATALOG.warrior;
    selectedSummaryEl.innerHTML = `
        <strong>${escapeHtml(char.name)}</strong> (${cls.label} • Nv. ${char.level})<br>
        HP: ${char.stats.hp}/${char.stats.maxHp} | Vigor: ${char.stats.stamina} | Reino: <strong>Aethelgard</strong>
    `;
    btnEnterWorld.disabled = false;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Eventos de Interface
 */
btnShowCreate.addEventListener('click', () => {
    formCreateChar.classList.remove('hidden');
    btnShowCreate.classList.add('hidden');
    document.getElementById('char-name').focus();
    setStatus('');
});

btnCancelCreate.addEventListener('click', () => {
    formCreateChar.reset();
    formCreateChar.classList.add('hidden');
    btnShowCreate.classList.remove('hidden');
    setStatus('');
});

formCreateChar.addEventListener('submit', async (e) => {
    e.preventDefault();
    setStatus('');

    if (characters.length >= MAX_CHARACTERS) {
        setStatus('Você atingiu o limite máximo de 3 personagens.', 'error');
        return;
    }

    const name = document.getElementById('char-name').value.trim();
    const classId = document.getElementById('char-class').value;

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) {
        setStatus('Nome inválido: use 3 a 20 caracteres (letras, números ou _).', 'error');
        return;
    }

    btnConfirmCreate.disabled = true;
    btnConfirmCreate.textContent = 'Salvando...';

    try {
        const createdChar = await createCharacterRepository({
            name,
            classId,
            worldId: selectedWorldId
        });

        characters.push(createdChar);
        selectedCharId = createdChar.id;

        formCreateChar.reset();
        formCreateChar.classList.add('hidden');
        btnShowCreate.classList.remove('hidden');

        renderCharacters();
        setStatus(`Personagem "${createdChar.name}" salvo com sucesso!`, 'success');
    } catch (err) {
        setStatus(err.message, 'error');
    } finally {
        btnConfirmCreate.disabled = false;
        btnConfirmCreate.textContent = '✔ Criar';
    }
});

// Delegação de clique para selecionar ou excluir personagem
charListEl.addEventListener('click', async (e) => {
    const deleteBtn = e.target.closest('[data-delete-id]');
    if (deleteBtn) {
        e.stopPropagation();
        const targetId = deleteBtn.dataset.deleteId;
        const targetChar = characters.find(c => String(c.id) === String(targetId));
        if (!targetChar) return;

        if (!confirm(`Deseja realmente excluir "${targetChar.name}"? Esta ação não pode ser desfeita.`)) {
            return;
        }

        deleteBtn.disabled = true;
        try {
            await deleteCharacterRepository(targetId);
            characters = characters.filter(c => String(c.id) !== String(targetId));
            renderCharacters();
            setStatus(`Personagem "${targetChar.name}" removido.`, 'success');
        } catch (err) {
            deleteBtn.disabled = false;
            setStatus(err.message, 'error');
        }
        return;
    }

    const card = e.target.closest('[data-char-id]');
    if (card) {
        selectedCharId = card.dataset.charId;
        renderCharacters();
        setStatus('');
    }
});

// Seleção de mundo
worldCards.forEach(card => {
    card.addEventListener('click', () => {
        if (card.classList.contains('disabled')) return;
        worldCards.forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        const radio = card.querySelector('input[type="radio"]');
        if (radio) {
            radio.checked = true;
            selectedWorldId = radio.value;
        }
        updateLaunchPanel();
    });
});

// Botão Entrar no Jogo
btnEnterWorld.addEventListener('click', () => {
    const char = characters.find(c => String(c.id) === String(selectedCharId));
    if (!char) return;

    const launchPayload = {
        mode: 'play',
        account: currentSession,
        worldId: selectedWorldId,
        character: char,
        startedAt: new Date().toISOString()
    };

    sessionStorage.setItem(ACTIVE_LAUNCH_KEY, JSON.stringify(launchPayload));
    setStatus(`Carregando Reino de Aethelgard com ${char.name}...`, 'success');

    setTimeout(() => {
        window.location.href = GAME_URL;
    }, 350);
});

// Botão Modo Editor (visível apenas para role === 'admin')
btnOpenEditor.addEventListener('click', () => {
    const editorPayload = {
        mode: 'editor',
        account: currentSession,
        worldId: selectedWorldId,
        startedAt: new Date().toISOString()
    };

    sessionStorage.setItem(ACTIVE_LAUNCH_KEY, JSON.stringify(editorPayload));
    window.location.href = GAME_URL;
});
btnOpenStudio?.addEventListener('click', () => {
    window.location.href = STUDIO_URL;
});

// Logout
btnLogout.addEventListener('click', () => {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(ACTIVE_LAUNCH_KEY);
    window.location.href = LOGIN_URL;
});

// Inicialização da página
async function initLobby() {
    currentSession = loadUserSession();

    if (!currentSession) {
        window.location.href = LOGIN_URL;
        return;
    }

    const modeLabel = currentSession.mode === 'offline_guest' ? 'Modo Offline' : 'Conta Online';
    userBadgeEl.textContent = `👤 ${currentSession.username} (${modeLabel})`;

    if (currentSession.role === 'admin') {
        btnOpenEditor.classList.remove('hidden');
        btnOpenStudio?.classList.remove('hidden');
    }

    try {
        characters = await fetchCharactersRepository();
        renderCharacters();
    } catch (err) {
        charListEl.innerHTML = `<p class="ld-empty-msg">Falha ao carregar personagens.</p>`;
        setStatus(err.message, 'error');
    }
}

initLobby();
