/**
 * LORDDUNGEON - CLIENTE DA API DE DADOS
 * Centraliza a comunicação com a API PHP/MySQL. Nenhum estado do jogo é
 * gravado no localStorage do navegador.
 */

const resourcePaths = {
    CLASSES: 'classes',
    RACAS: 'races',
    MONSTROS: 'monsters',
    ITENS: 'items',
    PLAYER_CHARACTER: 'characters'
};

// O mesmo arquivo é incluído na raiz e em views/admin. Calculamos a raiz da
// aplicação pelo endereço do script para que ambos os casos encontrem a API.
const currentScriptUrl = document.currentScript?.src || window.location.href;
const API_URL = new URL('../../../api/resources.php', currentScriptUrl);

const StorageService = {
    /**
     * Mantido apenas para compatibilidade com telas antigas. Os dados iniciais
     * agora são inseridos pelo arquivo database/schema.sql, não pelo navegador.
     */
    async inicializarTabela(tabela) {
        return this.obterTodos(tabela);
    },

    async obterTodos(tabela) {
        const resource = resourcePaths[tabela];
        if (!resource) return [];

        const activeFilter = tabela === 'PLAYER_CHARACTER' ? '&active=1' : '';
        return this._request(`${resource}${activeFilter}`);
    },

    async obterPorId(tabela, id) {
        const registros = await this.obterTodos(tabela);
        return registros.find(item => item.id === id) || null;
    },

    async salvar(tabela, dadosObj) {
        const resource = resourcePaths[tabela];
        if (!resource || !dadosObj?.id) return false;

        await this._request(resource, { method: 'POST', body: dadosObj });
        return true;
    },

    async deletar(tabela, id) {
        const resource = resourcePaths[tabela];
        if (!resource || !id) return false;

        await this._request(`${resource}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        return true;
    },

    async obterPersonagemAtivo() {
        const personagens = await this.obterTodos('PLAYER_CHARACTER');
        return personagens[0] || null;
    },

    async _request(resourceQuery, options = {}) {
        const [resource, query = ''] = resourceQuery.split('&', 2);
        const url = new URL(API_URL);
        url.searchParams.set('resource', resource);

        if (query) {
            new URLSearchParams(query).forEach((value, key) => url.searchParams.set(key, value));
        }

        const response = await fetch(url, {
            method: options.method || 'GET',
            headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
            body: options.body ? JSON.stringify(options.body) : undefined
        });
        const payload = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(payload.error || 'Falha ao comunicar com o servidor.');
        }

        return payload;
    }
};

window.StorageService = StorageService;
