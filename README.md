# ARENA TÁTICA (Build 0.4) — Documentação Técnica

Jogo de tiro em primeira pessoa (FPS) 3D desenvolvido com **HTML5, CSS3, JavaScript Vanilla e WebGL 1.0 nativo**, sem dependências de bibliotecas ou motores externos. O projeto adota uma arquitetura orientada a dados (*Data-Driven*), permitindo criar, balancear e exportar armas e inimigos em tempo real.

---

## 1. Estrutura do Projeto

```text
LordDungeon/
├── index.html              # Lobby Principal (Seleção de modo, arsenal e estatísticas)
├── editor.html             # Estúdio de Dados (Editor visual de weapons.json e enemies.json)
├── game.html               # Arena 3D WebGL (Gameplay, HUD e configurações de partida)
├── README.md               # Documentação técnica do projeto
├── data/
│   ├── weapons.json        # Catálogo externo de armamentos
│   ├── enemies.json        # Catálogo externo de inimigos e zumbis
│   ├── modes.json          # Catálogo externo de modos de jogo e regras
│   └── maps.json           # Catálogo externo de mapas, spawns e zonas
└── src/
    ├── css/
    │   ├── lobby.css       # Estilos do Lobby Principal
    │   └── style.css       # Estilos da Arena 3D e HUD
    └── js/
        ├── math.js         # Biblioteca de matrizes 4x4 (Mat4) e Raycast AABB
        ├── renderer.js     # Motor WebGL 1.0 (Shaders, iluminação, neblina e viewmodel)
        ├── audio.js        # Sintetizador de áudio procedural via Web Audio API
        ├── dataLoader.js   # Camada de persistência (Fetch JSON + LocalStorage + Fallback)
        ├── events.js       # Barramento de eventos (Event Bus) do núcleo
        ├── world.js        # Geometria da arena, Object Pooling e física AABB
        ├── bot.js          # IA Multi-Bot (Esquadrão, flanqueamento e navegação)
        ├── rulesets.js     # Rulesets plugáveis (elimination, horde, deathmatch)
        ├── game.js         # Loop principal (120Hz), controles FPS, balística e HUD
        └── lobby.js        # Controlador do Estúdio de Dados (editor.html)
```

---

## 2. Como Executar o Projeto

Como o módulo `GameData` (`src/js/dataLoader.js`) utiliza `fetch('data/*.json')` quando não há alterações salvas no navegador:

1. **Via Servidor Local (Recomendado):** Inicie um servidor HTTP na raiz do projeto (ex.: extensão *Live Server* no VS Code, `npx serve .` ou `python -m http.server 8000`) e acesse `http://localhost:8000/index.html`.
2. **Abertura Direta (`file://`):** O jogo continuará funcionando normalmente graças ao mecanismo de *fallback* embutido (`DEFAULT_WEAPONS_DATA` e `DEFAULT_ENEMIES_DATA`) e à persistência via `localStorage`.

---

## 3. Fluxo de Dados e Persistência (`src/js/dataLoader.js`)

A comunicação entre o **Lobby**, o **Estúdio de Dados (Editor)** e a **Arena** é gerenciada pelo singleton `GameData`:

1. **Inicialização (`GameData.init`):** Lê as chaves armazenadas no `localStorage`. Caso não existam dados customizados, carrega os arrays padrão em memória.
2. **Sincronização Assíncrona (`GameData.loadFromFiles`):** Se o usuário ainda não personalizou os dados no `localStorage`, busca `data/weapons.json` e `data/enemies.json` e dispara o evento customizado `gamedata:ready`.
3. **Chaves do `localStorage`:**
   * `arena_tatica_weapons` — Array JSON com o catálogo de armas.
   * `arena_tatica_enemies` — Array JSON com o catálogo de inimigos.
   * `arena_tatica_modes` — Array JSON com o catálogo de modos de jogo e parâmetros de regras.
   * `arena_tatica_maps` — Array JSON com o catálogo de mapas, spawns e zonas.
   * `arena_tatica_selected_map` — `id` do mapa selecionado no Lobby ou Editor.
   * `arena_tatica_equipped_primary` — `id` da arma primária equipada no Lobby (Slot 1).
   * `arena_tatica_equipped_secondary` — `id` da arma secundária equipada no Lobby (Slot 2).
   * `arena_tatica_equipped_weapon` — Alias legado para o `id` da arma primária equipada.
   * `arena_tatica_mode` — Modo de jogo ativo (`"duel"` ou `"horde"`).
   * `arena_tatica_settings` — Preferências persistentes da Arena (sensibilidade, tamanho e cor da mira, dificuldade, quantidade de bots e layout/blocos do mapa).

### 3.1. Estúdio de Dados (`editor.html` & `src/js/lobby.js`)
* Edita todos os atributos balísticos e visuais de armas (`category`, `spreadPerShot`, `maxSpread`, `recoilPitch`, cores `primary`/`accent`/`sight`), inimigos (`scoreReward`, `colors.main`/`visor`, escala e IA), modos (`ruleset`, `enemyIds`, `botCount`, `scoreLimit`, `respawnDelay`, `playerMaxHp`, ondas e `keepResourcesBetweenWaves`) e mapas (`CRIADOR DE MAPAS` 2D com desenho de blocos, spawns por time, zonas/marcadores e botão de teste direto na Arena).
* Valida `id` e `name` obrigatórios e impede o salvamento de `id` duplicado dentro da mesma aba antes de persistir no `localStorage`.

---

## 4. Contrato de Dados (Schemas JSON)

### 4.1. Armas (`data/weapons.json`)

| Campo | Tipo | Descrição |
| :--- | :--- | :--- |
| `id` | `string` | Identificador único da arma (ex.: `"mk18_rifle"`). |
| `name` | `string` | Nome exibido no Lobby, Editor e HUD. |
| `category` | `"primary" \| "secondary"` | Define em qual slot do loadout a arma aparece (`1` Primária ou `2` Secundária). |
| `role` | `string` | Subtítulo descritivo ou calibre (ex.: `"Assalto Automático • Calibre 5.56mm"`). |
| `fireMode` | `"auto" \| "semi"` | `"auto"` dispara continuamente ao segurar; `"semi"` exige um clique por tiro. |
| `pellets` | `number` | Quantidade de projéteis disparados por acionamento (ex.: `8` para escopeta). |
| `damageBody` | `number` | Dano base por projétil ao atingir o tronco. |
| `damageHead` | `number` | Dano crítico por projétil ao atingir a cabeça. |
| `fireRate` | `number` | Intervalo mínimo em segundos entre disparos. |
| `magSize` | `number` | Capacidade máxima de munição no pente. |
| `reserveAmmo` | `number` | Munição reserva inicial da partida. |
| `reloadTime` | `number` | Tempo total de recarga em segundos. |
| `spreadBase` | `number` | Dispersão angular inicial do disparo. |
| `spreadPerShot` | `number` | Incremento de dispersão acumulado a cada tiro consecutivo. |
| `maxSpread` | `number` | Limite máximo de abertura do cone de dispersão. |
| `recoilPitch` | `number` | Elevação vertical da câmera aplicada a cada disparo. |
| `knockback` | `number` | Força de repulsão aplicada ao inimigo atingido. |
| `falloffStart` | `number` | Distância em metros onde o dano começa a cair (`100%` até este ponto). |
| `falloffEnd` | `number` | Distância em metros onde o dano atinge o piso mínimo. |
| `minDamageMult` | `number` | Multiplicador mínimo de dano após `falloffEnd` (`1.0` = sem queda). |
| `adsStyle` | `"iron_sight" \| "scope" \| "none"` | Estilo de mira (ADS) ao segurar o botão direito. |
| `adsFov` | `number` | Campo de visão vertical (graus) aplicado durante o ADS. |
| `adsSpreadMult` | `number` | Multiplicador aplicado à dispersão durante o ADS. |
| `adsMoveMult` | `number` | Multiplicador de velocidade de movimento durante o ADS. |
| `statsBars` | `object` | Percentuais (`0` a `100`) exibidos nas barras do Lobby: `{ damage, fireRate, accuracy }`. |
| `colors` | `object` | Arrays RGB normalizados (`0.0` a `1.0`) para `{ primary, accent, sight }`. |

### 4.2. Inimigos (`data/enemies.json`)

| Campo | Tipo | Descrição |
| :--- | :--- | :--- |
| `id` | `string` | Identificador único do inimigo (ex.: `"tactical_soldier"`, `"zombie_runner"`). |
| `name` | `string` | Nome exibido no Bestiário e nas mensagens de abate. |
| `description` | `string` | Descrição tática exibida no Lobby e no Editor. |
| `aiType` | `"ranged_tactical" \| "melee_rush"` | Define o comportamento de IA (combate à distância com cobertura vs. avanço corpo a corpo). |
| `hp` | `number` | Pontos de vida máximos do inimigo. |
| `speed` | `number` | Velocidade base de deslocamento em metros/segundo. |
| `scale` | `{ width, height }` | Multiplicadores dimensionais aplicados ao modelo 3D e às hitboxes. |
| `attackRange` | `number` | Distância máxima (em metros) para iniciar ataques. |
| `attackCooldown` | `number` | Intervalo em segundos entre ataques consecutivos. |
| `damageBody` | `number` | Dano causado no corpo do jogador. |
| `damageHead` | `number` | Dano crítico causado na cabeça do jogador. |
| `scoreReward` | `number` | Pontuação atribuída ao eliminar a unidade. |
| `colors` | `object` | Arrays RGB normalizados (`0.0` a `1.0`) para `{ main, dark, visor }`. |

### 4.3. Modos de Jogo (`data/modes.json`)

| Campo | Tipo | Descrição |
| :--- | :--- | :--- |
| `id` | `string` | Identificador único do modo (ex.: `"duel"`, `"horde"`, `"deathmatch"`). |
| `name` | `string` | Nome exibido no Lobby dinâmico (`index.html`). |
| `badge` | `string` | Etiqueta de destaque no card do Lobby. |
| `description` | `string` | Subtítulo descritivo do modo. |
| `ruleset` | `"elimination" \| "horde" \| "deathmatch"` | Motor de regras (`src/js/rulesets.js`) responsável pela partida. |
| `enemyIds` | `string[]` | Lista de IDs de inimigos (`enemies.json`) permitidos no modo. |
| `botCount` | `number \| null` | Quantidade fixa de bots (ou `null` para usar o slider da Arena). |
| `scoreLimit` | `number` | Meta de abates/rounds para vencer (`0` = infinito). |
| `respawnDelay` | `number` | Tempo em segundos até o respawn automático no `deathmatch`. |
| `playerMaxHp` | `number` | Pontos de vida iniciais do jogador. |
| `waveBaseCount` / `waveMaxCount` | `number` | Quantidade base e teto de inimigos por onda no `horde`. |
| `keepResourcesBetweenWaves` | `boolean` | Se `true`, preserva HP e munição entre ondas no `horde`. |

### 4.4. Mapas (`data/maps.json`)

| Campo | Tipo | Descrição |
| :--- | :--- | :--- |
| `id` | `string` | Identificador único do mapa (ex.: `"tactical_arena"`). |
| `name` | `string` | Nome exibido no seletor do Lobby e no Criador de Mapas. |
| `size` / `height` | `number` | Largura/profundidade e altura do teto da arena em metros. |
| `defaultModeId` | `string` | Modo padrão sugerido ao testar o mapa. |
| `supportedModes` | `string[]` | IDs de modos compatíveis com o mapa. |
| `spawns` | `{ blue, red }` | Listas de coordenadas `{ x, z, yaw }` por time. |
| `markers` | `Array<Object>` | Zonas/marcadores (`id`, `type`, `x`, `y`, `z`, `radius`) que emitem `zone:enter`. |
| `ruleOverrides` | `object` | Sobrescritas opcionais de regras do modo (`playerMaxHp`, `scoreLimit`, `botCount`). |
| `boxes` | `Array<Object>` | Caixas AABB (`x`, `y`, `z`, `w`, `h`, `d`, `color`) da geometria do mapa. |

---

## 5. Arquitetura dos Subsistemas

### 5.1. Pipeline Gráfico WebGL (`renderer.js` & `math.js`)
* **Instanciação por Matriz:** Toda a geometria da cena (paredes, coberturas, inimigos, partículas, traçadores e arma) é desenhada reutilizando um único *Vertex Buffer* de cubo unitário (`36` vértices/índices) transformado via matrizes `Float32Array(16)`.
* **Iluminação e Neblina:** Shader fragmentado com luz direcional difusa, iluminação ambiente (`0.68`), modo `uUnlit` para emissivos (*muzzle flash*, miras e traçadores) e neblina linear por distância.
* **Viewmodel Pass:** Antes de renderizar a arma em primeira pessoa (`renderWeapon`), o *Depth Buffer* é limpo (`beginViewmodel`), impedindo que o modelo da arma atravesse paredes próximas.

### 5.2. Física, Colisão e Object Pooling (`world.js` & `game.js`)
* **Fixed Timestep (`120 Hz`):** A simulação física roda em passo fixo (`FIXED_DT = 1/120`), mantendo consistência em aceleração, atrito, gravidade (`-22.0 m/s²`), *coyote time* (`0.10s`) e *jump buffering* (`0.12s`).
* **Colisão AABB:** Resolvida independentemente por eixo (**Y → X → Z**) contra os volumes da arena (`44m x 44m`), garantindo deslizamento suave nas paredes.
* **Object Pooling:** Decals de impacto (`64`), partículas (`120`) e traçadores (`24`) são pré-alocados em buffers circulares para evitar alocações de memória e pausas de *Garbage Collector* durante o combate. Cada traçador armazena sua própria cor (`color`), diferenciando os tiros da arma do jogador (`weapon.colorSight`) dos disparos dos bots (`b.mainColor`).

### 5.3. Inteligência Artificial Multi-Bot (`bot.js`)
Cada bot opera em uma Máquina de Estados Finitos (**FSM**) composta por quatro estados:
* **`PATROL`:** Patrulha entre pontos estratégicos (`PATROL_WAYPOINTS`) com varredura angular contínua.
* **`ENGAGE`:** Ativado ao detectar o jogador dentro do campo de visão (`fovCos`) e com linha de visão livre (`hasLineOfSight`). Unidades `ranged_tactical` executam *strafe* lateral e controle de distância; unidades `melee_rush` avançam diretamente para o ataque corpo a corpo.
* **`SEARCH`:** Ao perder contato visual ou detectar ruídos de disparo/corrida (`alertAllBotsNoise`), calcula pontos de flanqueamento ao redor de obstáculos (`planFlankAroundCover`) e alerta aliados próximos (`alertSquadCombat`).
* **`RETREAT`:** Unidades táticas com `HP <= 35` recuam para a cobertura alta mais próxima fora da linha de visão do jogador (`findTacticalCover`).
* **Navegação Local:** Utiliza três sensores de proximidade (*whiskers* frontal, esquerdo e direito) combinados com forças de separação entre aliados para contornar obstáculos sem travar.
* **Balística Real (`fireBotWeapon`):** Disparos de bots `ranged_tactical` usam raycast AABB real contra `mapBoxes` e contra as hitboxes dinâmicas de tronco (`74%` da altura) e cabeça (`26%`) do jogador — respeitando agachamento e coberturas parciais (mirando na cabeça exposta quando o tronco está protegido por cobertura baixa). Tiros bloqueados por obstáculos geram decals e faíscas (`spawnImpact`) na cobertura.

### 5.4. Áudio Procedural (`audio.js`)
* **Zero Assets Externos:** Todos os efeitos sonoros são sintetizados em tempo real via **Web Audio API** utilizando *buffers* de ruído branco filtrado (passa-baixa) e osciladores (`sine`, `triangle`, `square`) para disparos, *hitmarkers* diferenciados (corpo vs. *headshot*), cliques de munição vazia e recarga.
* **Passos Contextuais:** O jogador em pé emite passos táticos; bots `ranged_tactical` usam uma cadência leve e inimigos `melee_rush` produzem passos mais graves e pesados. O volume dos passos dos inimigos é atenuado pela distância ao jogador. Agachar não gera passos.

---

## 6. Controles da Arena (`game.html`)

| Comando | Ação |
| :--- | :--- |
| `W` `A` `S` `D` | Movimentação tática |
| `ESPAÇO` | Pular |
| `SHIFT` / `CTRL` | Agachar: movimento silencioso, menor velocidade e maior precisão |
| `Clique Esquerdo` | Disparar arma equipada |
| `Clique Direito` | Mirar / Zoom (ADS): reduz velocidade e melhora a precisão |
| `1` / `2` / `Q` / `Scroll` | Alternar entre arma Primária (Slot 1) e Secundária (Slot 2) |
| `R` | Recarregar |
| `ESC` | Pausar / Abrir menu de configurações |

---

## 7. Roadmap Técnico
* [x] Ativar o seletor do **Modo Horda** diretamente no card principal do Lobby (`index.html`).
* [x] Implementar troca rápida entre arma primária e secundária (`1` / `2` / `Q` / scroll do mouse) na Arena.
* [x] Implementar balística real com raycast AABB e cor independente de traçadores para disparos dos bots (`bot.js`, `world.js`).
* [x] Persistir preferências da Arena (mira, sensibilidade, bots e mapa customizado) em `localStorage` (`game.js`).
* [x] Completar campos do Estúdio de Dados (`spreadPerShot`, `maxSpread`, `recoilPitch`, `colors`, `scoreReward`) e validação de `id` duplicado (`lobby.js`).
* [x] Sistema de Modos Editáveis (`data/modes.json`, `src/js/rulesets.js`, Lobby dinâmico em `index.html` e aba `MODOS / REGRAS` em `editor.html`).
* [x] Generalizar times/alvos na IA (`bot.js`) e criar `data/maps.json` + Criador de Mapas visual no Estúdio (`editor.html`).
* [ ] Sincronizar estatísticas de combate (abates, taxa de *headshot*, K/D, recorde de horda e créditos) entre `game.js` e o Lobby (`index.html`).
* [ ] Adicionar barra de vida flutuante / indicador de chefes no HUD durante o combate e Modo Horda.
* [ ] Diferenciar modelos 3D por arma no *viewmodel*.

---

## 8. Regras Universais do Núcleo (Especificação da Engine)

Regras invariantes que pertencem à fundação do jogo (independentes de modo ou mapa, podendo ter multiplicadores opcionais por modo quando aplicável):

* **Simulação:** Passo físico fixo em `120 Hz` (`FIXED_DT = 1/120`), guiado por entradas (`InputFrame`) e barramento de eventos (`GameEvents`) separado da camada de apresentação (WebGL/DOM/Áudio) para suportar multiplayer futuro.
* **Mundo & Física:** Escala `1 unidade = 1 metro`; gravidade `-22.0 m/s²`; colisão AABB por eixo (`Y → X → Z`).
  * **Step Height (`0.35m`):** Subida automática de degraus/obstáculos baixos até `0.35m` para jogador e bots (`world.js`).
  * **Colisão entre Corpos:** Bloqueio físico horizontal entre entidades (`resolveAllEntityCollisions` — jogador × bot e bot × bot), reajustando contra paredes por último para evitar atravessamento.
  * **Fall Damage:** Dano proporcional ao impacto vertical ao tocar o chão acima da velocidade segura (`> 12 m/s`, `computeFallDamage`), preservando pulos normais e quedas baixas sem dano.
* **Movimentação & Furtividade:** Em pé (`1.80m`, `9.0 m/s`) e agachado (`1.10m`, `4.5 m/s`, silencioso); *counter-strafe* (`2.1x`); *coyote time* (`0.10s`) e *jump buffer* (`0.12s`). Passos acima de `6.5 m/s` alertam bots em `6.5m`; disparos alertam em raio sonoro de `34m` (podendo variar por arma). A troca para agachado ou ADS limita imediatamente uma velocidade previamente acumulada.
* **Armas & Balística:** Loadout de 2 slots (`primary` / `secondary`), troca rápida (`0.24s`, cancela recarga), disparo `hitscan` AABB com `pellets`, dispersão dinâmica (base + rajada + movimento + ar), recuo vertical e *knockback*.
  * **Posturas e Precisão:** Agachar reduz dispersão e recuo; ADS aplica zoom progressivo (`adsFov`), reduz a velocidade (`adsMoveMult`) e multiplica a dispersão (`adsSpreadMult`). Agachado + ADS acumula os dois bônus, formando a postura de maior precisão e menor mobilidade. A mira dinâmica do HUD fecha para refletir esses estados.
  * **ADS (Botão Direito):** Regra genérica de mira/zoom configurável por arma via `adsStyle` (`"iron_sight" | "scope" | "none"`), `adsFov`, `adsSpreadMult` e `adsMoveMult`, incluindo overlay de luneta e escala de sensibilidade proporcional ao zoom.
  * **Queda de Dano por Distância (*Damage Falloff*):** Redução gradual de dano entre `falloffStart` e `falloffEnd` até `minDamageMult` (`computeWeaponDamage`, `1.0` = sem queda).
* **Vida & Combate:** Hitboxes padrão de corpo e cabeça; **sem auto-regeneração de vida por padrão** (cura apenas via regra de modo ou *pickup*); **fogo amigo desligado por padrão** (habilitável por modo).
* **Fora do Núcleo (`modes.json` / `maps.json` / Rulesets):** Times/facções, condição de vitória/derrota, *respawn*, ondas, economia/créditos, restrições de armas e objetivos (ex.: bandeiras e zonas de captura).
