/**
 * @fileoverview Barramento de eventos (Event Bus) leve para desacoplar a simulacao
 * do nucleo (fisica, balistica, IA) da camada de apresentacao (HUD, audio, efeitos)
 * e dos rulesets de modos de jogo.
 */

const GameEvents = {
    /** @type {Object.<string, Function[]>} */
    _listeners: {},

    /**
     * Registra um ouvinte para um evento do nucleo.
     * @param {string} eventName - Nome do evento (ex.: `'entity:killed'`, `'player:damaged'`).
     * @param {Function} handler - Funcao callback chamada quando o evento for emitido.
     * @returns {Function} Funcao para cancelar a inscricao.
     */
    on(eventName, handler) {
        if (typeof handler !== 'function') return () => {};
        if (!this._listeners[eventName]) {
            this._listeners[eventName] = [];
        }
        this._listeners[eventName].push(handler);
        return () => this.off(eventName, handler);
    },

    /**
     * Remove um ouvinte previamente registrado.
     * @param {string} eventName - Nome do evento.
     * @param {Function} handler - Referencia da funcao callback.
     */
    off(eventName, handler) {
        const list = this._listeners[eventName];
        if (!list) return;
        const idx = list.indexOf(handler);
        if (idx !== -1) list.splice(idx, 1);
    },

    /**
     * Emite um evento sincronamente para todos os ouvintes inscritos.
     * @param {string} eventName - Nome do evento.
     * @param {*} [payload] - Dados do evento.
     */
    emit(eventName, payload) {
        const list = this._listeners[eventName];
        if (!list || list.length === 0) return;
        // Copia rasa evita problemas caso um handler remova a si mesmo durante o emit
        const snapshot = list.slice();
        for (let i = 0; i < snapshot.length; i++) {
            snapshot[i](payload);
        }
    },

    /**
     * Limpa ouvintes de um evento especifico ou de todos os eventos.
     * @param {string} [eventName] - Se omitido, limpa todos os eventos.
     */
    clear(eventName) {
        if (eventName) {
            delete this._listeners[eventName];
        } else {
            this._listeners = {};
        }
    }
};
