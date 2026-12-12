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
│   └── enemies.json        # Catálogo externo de inimigos e zumbis
└── src/
    ├── css/
    │   ├── lobby.css       # Estilos do Lobby Principal
    │   └── style.css       # Estilos da Arena 3D e HUD
    └── js/
        ├── math.js         # Biblioteca de matrizes 4x4 (Mat4) e Raycast AABB
        ├── renderer.js     # Motor WebGL 1.0 (Shaders, iluminação, neblina e viewmodel)
        ├── audio.js        # Sintetizador de áudio procedural via Web Audio API
        ├── dataLoader.js   # Camada de persistência (Fetch JSON + LocalStorage + Fallback)
        ├── world.js        # Geometria da arena, Object Pooling e física AABB
        ├── bot.js          # IA Multi-Bot (Esquadrão, flanqueamento e navegação)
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
   * `arena_tatica_equipped_primary` — `id` da arma primária equipada no Lobby (Slot 1).
   * `arena_tatica_equipped_secondary` — `id` da arma secundária equipada no Lobby (Slot 2).
   * `arena_tatica_equipped_weapon` — Alias legado para o `id` da arma primária equipada.
   * `arena_tatica_mode` — Modo de jogo ativo (`"duel"` ou `"horde"`).
   * `arena_tatica_settings` — Preferências persistentes da Arena (sensibilidade, tamanho e cor da mira, dificuldade, quantidade de bots e layout/blocos do mapa).

### 3.1. Estúdio de Dados (`editor.html` & `src/js/lobby.js`)
* Edita todos os atributos balísticos e visuais de armas (`category`, `spreadPerShot`, `maxSpread`, `recoilPitch`, cores `primary`/`accent`/`sight`) e inimigos (`scoreReward`, `colors.main`/`visor`, escala e IA).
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

---

## 6. Controles da Arena (`game.html`)

| Comando | Ação |
| :--- | :--- |
| `W` `A` `S` `D` | Movimentação tática |
| `ESPAÇO` | Pular |
| `SHIFT` / `CTRL` | Agachar (movimentação silenciosa, sem emitir ruído aos bots) |
| `Clique Esquerdo` | Disparar arma equipada |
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
* [ ] Sincronizar estatísticas de combate (abates, taxa de *headshot*, K/D, recorde de horda e créditos) entre `game.js` e o Lobby (`index.html`).
* [ ] Adicionar barra de vida flutuante / indicador de chefes no HUD durante o combate e Modo Horda.
* [ ] Diferenciar modelos 3D por arma no *viewmodel* e adicionar mira/zoom (ADS).
