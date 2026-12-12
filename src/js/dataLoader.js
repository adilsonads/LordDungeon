/**
 * @fileoverview Camada de gerenciamento de dados do jogo (Armas, Inimigos, Loadout
 * Primaria/Secundaria e Modo de Jogo). Sincroniza LocalStorage, arquivos JSON
 * externos (`data/*.json`) e fallbacks embutidos.
 */

/**
 * @typedef {Object} WeaponData
 * @property {string} id - Identificador unico da arma.
 * @property {string} name - Nome de exibicao da arma.
 * @property {string} [role] - Descricao curta ou calibre.
 * @property {'primary'|'secondary'} [category] - Slot da arma no loadout (`primary` ou `secondary`).
 * @property {'auto'|'semi'} fireMode - Modo de disparo.
 * @property {number} pellets - Numero de projeteis por disparo.
 * @property {number} damageBody - Dano base no tronco.
 * @property {number} damageHead - Dano critico na cabeca.
 * @property {number} fireRate - Intervalo minimo em segundos entre tiros.
 * @property {number} magSize - Capacidade do pente.
 * @property {number} reserveAmmo - Municao reserva inicial.
 * @property {number} reloadTime - Tempo de recarga em segundos.
 * @property {number} spreadBase - Dispersao inicial.
 * @property {number} spreadPerShot - Incremento de dispersao por tiro.
 * @property {number} maxSpread - Teto maximo de dispersao.
 * @property {number} recoilPitch - Elevacao vertical da camera por tiro.
 * @property {number} knockback - Impulso fisico aplicado ao alvo atingido.
 * @property {{damage: number, fireRate: number, accuracy: number}} [statsBars] - Percentuais visuais para o Lobby.
 * @property {{primary: number[], accent: number[], sight: number[]}} [colors] - Cores RGB normalizadas (0..1).
 */

/**
 * @typedef {Object} EnemyData
 * @property {string} id - Identificador unico do inimigo.
 * @property {string} name - Nome de exibicao.
 * @property {string} [description] - Descricao tatica do inimigo.
 * @property {'ranged_tactical'|'melee_rush'} aiType - Arquitetura de IA utilizada.
 * @property {number} hp - Pontos de vida maximos.
 * @property {number} speed - Velocidade base de deslocamento (m/s).
 * @property {{width: number, height: number}} [scale] - Multiplicadores dimensionais 3D.
 * @property {number} attackRange - Alcance maximo de ataque em metros.
 * @property {number} attackCooldown - Intervalo entre ataques em segundos.
 * @property {number} damageBody - Dano causado no corpo do jogador.
 * @property {number} damageHead - Dano causado na cabeca do jogador.
 * @property {number} [scoreReward] - Pontuacao concedida ao eliminar.
 * @property {{main: number[], dark: number[], visor: number[]}} [colors] - Cores RGB normalizadas (0..1).
 */

/** @const {WeaponData[]} Catalogo embutido de armas para fallback offline. */
const DEFAULT_WEAPONS_DATA = [
    {
        id: 'mk18_rifle',
        name: 'RIFLE TATICO MK-18',
        role: 'Assalto Automatico • Calibre 5.56mm',
        category: 'primary',
        fireMode: 'auto',
        pellets: 1,
        damageBody: 25,
        damageHead: 100,
        fireRate: 0.1,
        magSize: 30,
        reserveAmmo: 90,
        reloadTime: 1.35,
        spreadBase: 0.004,
        spreadPerShot: 0.007,
        maxSpread: 0.06,
        recoilPitch: 0.014,
        knockback: 3.5,
        statsBars: { damage: 72, fireRate: 84, accuracy: 78 },
        colors: { primary: [0.08, 0.08, 0.09], accent: [0.22, 0.22, 0.24], sight: [1.0, 0.1, 0.1] }
    },
    {
        id: 'breacher_12',
        name: 'ESCOPETA BREACHER-12',
        role: 'Combate Proximo • 8 Projeteis',
        category: 'primary',
        fireMode: 'semi',
        pellets: 8,
        damageBody: 16,
        damageHead: 34,
        fireRate: 0.68,
        magSize: 8,
        reserveAmmo: 32,
        reloadTime: 1.65,
        spreadBase: 0.055,
        spreadPerShot: 0.025,
        maxSpread: 0.12,
        recoilPitch: 0.055,
        knockback: 12.0,
        statsBars: { damage: 96, fireRate: 32, accuracy: 40 },
        colors: { primary: [0.12, 0.12, 0.14], accent: [0.35, 0.36, 0.38], sight: [0.0, 1.0, 0.4] }
    },
    {
        id: 'spectre_50',
        name: 'SNIPER SPECTRE .50',
        role: 'Precisao Letal • Ferrolho',
        category: 'primary',
        fireMode: 'semi',
        pellets: 1,
        damageBody: 95,
        damageHead: 250,
        fireRate: 1.15,
        magSize: 5,
        reserveAmmo: 25,
        reloadTime: 1.9,
        spreadBase: 0.0005,
        spreadPerShot: 0.04,
        maxSpread: 0.09,
        recoilPitch: 0.085,
        knockback: 16.0,
        statsBars: { damage: 100, fireRate: 20, accuracy: 98 },
        colors: { primary: [0.06, 0.07, 0.08], accent: [0.75, 0.1, 0.1], sight: [0.0, 0.9, 1.0] }
    },
    {
        id: 'viper_pistol',
        name: 'PISTOLA VIPER 9MM',
        role: 'Secundaria Tatica • Semiautomatica',
        category: 'secondary',
        fireMode: 'semi',
        pellets: 1,
        damageBody: 22,
        damageHead: 75,
        fireRate: 0.16,
        magSize: 15,
        reserveAmmo: 60,
        reloadTime: 1.05,
        spreadBase: 0.006,
        spreadPerShot: 0.012,
        maxSpread: 0.05,
        recoilPitch: 0.018,
        knockback: 2.5,
        statsBars: { damage: 54, fireRate: 70, accuracy: 82 },
        colors: { primary: [0.14, 0.14, 0.16], accent: [0.85, 0.85, 0.88], sight: [1.0, 0.1, 0.1] }
    }
];

/** @const {EnemyData[]} Catalogo embutido de inimigos para fallback offline. */
const DEFAULT_ENEMIES_DATA = [
    {
        id: 'tactical_soldier',
        name: 'Soldado Tatico',
        description: 'IA tatica com cobertura, flanqueamento e rifle automatico.',
        aiType: 'ranged_tactical',
        hp: 100,
        speed: 6.2,
        scale: { width: 1.0, height: 1.0 },
        attackRange: 35.0,
        attackCooldown: 0.17,
        damageBody: 15,
        damageHead: 40,
        scoreReward: 100,
        colors: { main: [1.0, 0.1, 0.1], dark: [0.75, 0.05, 0.05], visor: [0.08, 0.08, 0.09] }
    },
    {
        id: 'zombie_runner',
        name: 'Zumbi Corredor',
        description: 'Infectado veloz que avanca em linha reta para ataque corpo-a-corpo.',
        aiType: 'melee_rush',
        hp: 65,
        speed: 8.4,
        scale: { width: 0.92, height: 0.96 },
        attackRange: 1.45,
        attackCooldown: 0.75,
        damageBody: 18,
        damageHead: 18,
        scoreReward: 75,
        colors: { main: [0.24, 0.52, 0.28], dark: [0.14, 0.32, 0.17], visor: [1.0, 0.15, 0.15] }
    },
    {
        id: 'zombie_tank',
        name: 'Brutamonte Blindado',
        description: 'Monstro pesado de horda com muita vida e golpe devastador.',
        aiType: 'melee_rush',
        hp: 320,
        speed: 4.1,
        scale: { width: 1.45, height: 1.32 },
        attackRange: 1.85,
        attackCooldown: 1.25,
        damageBody: 38,
        damageHead: 38,
        scoreReward: 250,
        colors: { main: [0.38, 0.12, 0.16], dark: [0.2, 0.06, 0.08], visor: [1.0, 0.65, 0.0] }
    }
];

/**
 * Singleton responsavel por carregar, persistir e consultar os dados de armas e inimigos.
 * @namespace GameData
 */
const GameData = {
    /** @type {WeaponData[]} */
    weapons: [],
    /** @type {EnemyData[]} */
    enemies: [],
    /** @type {string} ID da arma primaria equipada no loadout. */
    equippedPrimaryId: 'mk18_rifle',
    /** @type {string} ID da arma secundaria equipada no loadout. */
    equippedSecondaryId: 'viper_pistol',
    /** @type {string} Alias legado apontando para a arma primaria equipada. */
    equippedWeaponId: 'mk18_rifle',
    /** @type {'duel'|'horde'} */
    gameMode: 'duel',
    /** @type {boolean} */
    isLoaded: false,
    /** @type {Promise<GameData>|null} */
    _readyPromise: null,

    /**
     * Normaliza a categoria (`primary` ou `secondary`) de cada arma carregada,
     * garantindo compatibilidade com JSONs antigos que ainda nao tenham o campo `category`.
     * @param {WeaponData[]} list - Lista de armas a normalizar.
     * @returns {WeaponData[]} Lista normalizada.
     */
    _normalizeWeapons(list) {
        if (!Array.isArray(list)) return [];
        for (let i = 0; i < list.length; i++) {
            const w = list[i];
            if (!w) continue;
            if (w.category !== 'primary' && w.category !== 'secondary') {
                const isPistol = w.id === 'viper_pistol' || /pistola|pistol|revolver|9mm/i.test(w.name || '');
                w.category = isPistol ? 'secondary' : 'primary';
            }
        }
        return list;
    },

    /**
     * Valida e corrige os IDs de arma primaria e secundaria equipados.
     */
    _syncEquippedSelection() {
        const primaries = this.getPrimaryWeapons();
        const secondaries = this.getSecondaryWeapons();

        const savedPrimary = localStorage.getItem('arena_tatica_equipped_primary')
            || localStorage.getItem('arena_tatica_equipped_weapon');
        const savedSecondary = localStorage.getItem('arena_tatica_equipped_secondary');

        const foundPrimary = savedPrimary ? this.getWeaponById(savedPrimary) : null;
        if (foundPrimary && foundPrimary.category === 'primary') {
            this.equippedPrimaryId = foundPrimary.id;
        } else if (primaries.length > 0) {
            this.equippedPrimaryId = primaries[0].id;
        } else if (this.weapons.length > 0) {
            this.equippedPrimaryId = this.weapons[0].id;
        }

        const foundSecondary = savedSecondary ? this.getWeaponById(savedSecondary) : null;
        if (foundSecondary && foundSecondary.category === 'secondary') {
            this.equippedSecondaryId = foundSecondary.id;
        } else if (secondaries.length > 0) {
            this.equippedSecondaryId = secondaries[0].id;
        } else if (this.weapons.length > 0) {
            this.equippedSecondaryId = this.weapons[0].id;
        }

        this.equippedWeaponId = this.equippedPrimaryId;
    },

    /**
     * Carrega sincronamente os dados salvos no `localStorage` ou usa os defaults embutidos.
     */
    init() {
        const savedWeapons = localStorage.getItem('arena_tatica_weapons');
        const savedEnemies = localStorage.getItem('arena_tatica_enemies');
        const savedMode = localStorage.getItem('arena_tatica_mode');
        try {
            const parsedW = savedWeapons ? JSON.parse(savedWeapons) : null;
            this.weapons = (Array.isArray(parsedW) && parsedW.length > 0)
                ? parsedW
                : JSON.parse(JSON.stringify(DEFAULT_WEAPONS_DATA));
        } catch (e) {
            this.weapons = JSON.parse(JSON.stringify(DEFAULT_WEAPONS_DATA));
        }
        this._normalizeWeapons(this.weapons);
        try {
            const parsedE = savedEnemies ? JSON.parse(savedEnemies) : null;
            this.enemies = (Array.isArray(parsedE) && parsedE.length > 0)
                ? parsedE
                : JSON.parse(JSON.stringify(DEFAULT_ENEMIES_DATA));
        } catch (e) {
            this.enemies = JSON.parse(JSON.stringify(DEFAULT_ENEMIES_DATA));
        }
        if (savedMode) {
            this.gameMode = savedMode;
        }
        this._syncEquippedSelection();
    },
    /**
    * Tenta carregar data/weapons.json e data/enemies.json via fetch caso nao existam
    * customizacoes salvas no localStorage. Dispara o evento gamedata:ready ao concluir.
    * @returns {Promise} Promessa resolvida quando os dados estiverem prontos.
    */
    async loadFromFiles() {
        if (this._readyPromise) return this._readyPromise;
        this._readyPromise = (async () => {
            const hasSavedWeapons = !!localStorage.getItem('arena_tatica_weapons');
            const hasSavedEnemies = !!localStorage.getItem('arena_tatica_enemies');
            try {
                if (!hasSavedWeapons) {
                    const wRes = await fetch('data/weapons.json', { cache: 'no-store' });
                    if (wRes.ok) {
                        const wData = await wRes.json();
                        if (Array.isArray(wData) && wData.length > 0) {
                            this.weapons = this._normalizeWeapons(wData);
                        }
                    }
                }
            } catch (e) {
                console.warn('data/weapons.json nao acessivel via fetch (usando dados locais/padrao).');
            }
            try {
                if (!hasSavedEnemies) {
                    const eRes = await fetch('data/enemies.json', { cache: 'no-store' });
                    if (eRes.ok) {
                        const eData = await eRes.json();
                        if (Array.isArray(eData) && eData.length > 0) {
                            this.enemies = eData;
                        }
                    }
                }
            } catch (e) {
                console.warn('data/enemies.json nao acessivel via fetch (usando dados locais/padrao).');
            }
            this._syncEquippedSelection();
            this.isLoaded = true;
            window.dispatchEvent(new CustomEvent('gamedata:ready', { detail: this }));
            return this;
        })();
        return this._readyPromise;
    },
    /**
    * Executa um callback assim que os arquivos JSON forem carregados (ou imediatamente se ja prontos).
    * @param {function(GameData): void} callback - Funcao chamada com a instancia GameData.
    */
    whenReady(callback) {
        if (this.isLoaded) {
            callback(this);
            return;
        }
        this.loadFromFiles().then(() => callback(this));
    },
    /**
    * Salva a lista de armas no estado e no localStorage.
    * @param {WeaponData[]} list - Lista atualizada de armas.
    */
    saveWeapons(list) {
        this.weapons = this._normalizeWeapons(list);
        localStorage.setItem('arena_tatica_weapons', JSON.stringify(this.weapons));
        this._syncEquippedSelection();
    },
    /**
    * Salva a lista de inimigos no estado e no localStorage.
    * @param {EnemyData[]} list - Lista atualizada de inimigos.
    */
    saveEnemies(list) {
        this.enemies = list;
        localStorage.setItem('arena_tatica_enemies', JSON.stringify(list));
    },
    /**
    * Define a arma primaria equipada no loadout.
    * @param {string} id - ID da arma primaria.
    */
    setEquippedPrimary(id) {
        const w = this.getWeaponById(id);
        if (w) {
            this.equippedPrimaryId = id;
            this.equippedWeaponId = id;
            localStorage.setItem('arena_tatica_equipped_primary', id);
            localStorage.setItem('arena_tatica_equipped_weapon', id);
        }
    },
    /**
    * Define a arma secundaria equipada no loadout.
    * @param {string} id - ID da arma secundaria.
    */
    setEquippedSecondary(id) {
        const w = this.getWeaponById(id);
        if (w) {
            this.equippedSecondaryId = id;
            localStorage.setItem('arena_tatica_equipped_secondary', id);
        }
    },
    /**
    * Define a arma equipada detectando automaticamente se e primaria ou secundaria.
    * @param {string} id - ID da arma.
    */
    setEquippedWeapon(id) {
        const w = this.getWeaponById(id);
        if (!w) return;
        if (w.category === 'secondary') {
            this.setEquippedSecondary(id);
        } else {
            this.setEquippedPrimary(id);
        }
    },
    /**
    * Define e persiste o modo de jogo ativo ('duel' ou 'horde').
    * @param {'duel'|'horde'} mode - Modo selecionado.
    */
    setGameMode(mode) {
        this.gameMode = mode;
        localStorage.setItem('arena_tatica_mode', mode);
    },
    /**
    * Retorna apenas as armas categorizadas como primarias.
    * @returns {WeaponData[]} Lista de armas primarias.
    */
    getPrimaryWeapons() {
        return this.weapons.filter((w) => w.category !== 'secondary');
    },
    /**
    * Retorna apenas as armas categorizadas como secundarias.
    * @returns {WeaponData[]} Lista de armas secundarias.
    */
    getSecondaryWeapons() {
        return this.weapons.filter((w) => w.category === 'secondary');
    },
    /**
    * Retorna o objeto da arma primaria atualmente equipada.
    * @returns {WeaponData|undefined} Dados da arma primaria.
    */
    getEquippedPrimary() {
        return this.getWeaponById(this.equippedPrimaryId) || this.getPrimaryWeapons()[0] || this.weapons[0];
    },
    /**
    * Retorna o objeto da arma secundaria atualmente equipada.
    * @returns {WeaponData|undefined} Dados da arma secundaria.
    */
    getEquippedSecondary() {
        return this.getWeaponById(this.equippedSecondaryId) || this.getSecondaryWeapons()[0] || this.weapons[0];
    },
    /**
    * Alias de compatibilidade: retorna a arma primaria equipada.
    * @returns {WeaponData|undefined} Dados da arma primaria.
    */
    getEquippedWeapon() {
        return this.getEquippedPrimary();
    },
    /**
    * Busca uma arma pelo seu ID unico.
    * @param {string} id - ID da arma.
    * @returns {WeaponData|null} Arma encontrada ou null.
    */
    getWeaponById(id) {
        for (let i = 0; i < this.weapons.length; i++) {
            if (this.weapons[i].id === id) return this.weapons[i];
        }
        return null;
    },
    /**
    * Busca um inimigo pelo seu ID unico.
    * @param {string} id - ID do inimigo.
    * @returns {EnemyData|null} Inimigo encontrado ou null.
    */
    getEnemyById(id) {
        for (let i = 0; i < this.enemies.length; i++) {
            if (this.enemies[i].id === id) return this.enemies[i];
        }
        return null;
    },
    /**
    * Remove customizacoes do localStorage e recarrega os dados originais de data/*.json.
    * @returns {Promise}
    */
    async resetDefaults() {
        localStorage.removeItem('arena_tatica_weapons');
        localStorage.removeItem('arena_tatica_enemies');
        this.isLoaded = false;
        this._readyPromise = null;
        this.init();
        await this.loadFromFiles();
    }
};
GameData.init();
GameData.loadFromFiles();