// /src/js/auth.js
// Camada de autenticação conectada ao backend PHP (/api/auth.php)
// Mantém suporte ao modo Convidado Offline para testes rápidos sem banco.

// Caminhos relativos preservam o nome da pasta do projeto no Wamp
// (por exemplo: http://localhost/LordDungeon/).
// Calculado a partir deste módulo: funciona tanto em /LordDungeon/ quanto
// caso o projeto seja configurado como VirtualHost no Wamp.
const API_AUTH_URL = new URL('../../api/auth.php', import.meta.url).href;
const LOBBY_URL = 'lobby.html';
const SESSION_KEY = 'lord_dungeon_session_v1';

// Elementos do DOM
const tabs = document.querySelectorAll('.mc-tab');
const formLogin = document.getElementById('form-login');
const formRegister = document.getElementById('form-register');
const btnOffline = document.getElementById('btn-offline-play');
const statusEl = document.getElementById('auth-status');

/**
 * Exibe feedback visual para o jogador
 */
function setStatus(message, type = 'error') {
    statusEl.textContent = message;
    statusEl.className = `mc-status ${type}`;
}

/**
 * Habilita/Desabilita botões durante requisição HTTP para evitar duplo clique
 */
function setFormLoading(form, isLoading) {
    const btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.disabled = isLoading;
    btn.style.opacity = isLoading ? '0.65' : '1';
}

/**
 * Salva os metadados da sessão no navegador e redireciona para o Lobby
 */
function saveSessionAndRedirect(userPayload) {
    const session = {
        accountId: userPayload.id,
        username: userPayload.username,
        role: userPayload.role || 'player',
        mode: userPayload.mode, // 'online_account' | 'offline_guest'
        loggedAt: new Date().toISOString()
    };

    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    setStatus(`Bem-vindo a Lord Dungeon, ${session.username}! Carregando lobby...`, 'success');

    setTimeout(() => {
        window.location.href = LOBBY_URL;
    }, 450);
}

/**
 * Envia requisição JSON para o endpoint PHP
 */
async function sendAuthRequest(payload) {
    const response = await fetch(API_AUTH_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        credentials: 'same-origin', // Garante envio/recebimento do PHPSESSID
        body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || !data || !data.success) {
        const errorMsg = data?.message || `Erro no servidor (HTTP ${response.status}).`;
        throw new Error(errorMsg);
    }

    return data;
}

/**
 * Alternância entre as abas Entrar / Criar Conta
 */
tabs.forEach(tab => {
    tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        const targetId = tab.dataset.target;
        formLogin.classList.toggle('hidden', targetId !== 'form-login');
        formRegister.classList.toggle('hidden', targetId !== 'form-register');
        setStatus('');
    });
});

/**
 * Handler: Login via API PHP
 */
formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    setStatus('');

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    setFormLoading(formLogin, true);
    try {
        const result = await sendAuthRequest({
            action: 'login',
            username,
            password
        });
        saveSessionAndRedirect(result.user);
    } catch (err) {
        setStatus(err.message, 'error');
    } finally {
        setFormLoading(formLogin, false);
    }
});

/**
 * Handler: Registro via API PHP
 */
formRegister.addEventListener('submit', async (e) => {
    e.preventDefault();
    setStatus('');

    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirm = document.getElementById('reg-password-confirm').value;

    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
        setStatus('Use apenas letras, números e underline (_) no nick.', 'error');
        return;
    }

    if (password !== confirm) {
        setStatus('As senhas não coincidem.', 'error');
        return;
    }

    setFormLoading(formRegister, true);
    try {
        const result = await sendAuthRequest({
            action: 'register',
            username,
            password
        });
        saveSessionAndRedirect(result.user);
    } catch (err) {
        setStatus(err.message, 'error');
    } finally {
        setFormLoading(formRegister, false);
    }
});

/**
 * Handler: Acesso Rápido Offline (Convidado Local)
 */
btnOffline.addEventListener('click', () => {
    saveSessionAndRedirect({
        id: 0,
        username: 'Aventureiro',
        role: 'player',
        mode: 'offline_guest'
    });
});
