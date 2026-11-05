# ⚔️ LordDungeon — Game Design Document



## 1. Visão do projeto



LordDungeon é um RPG tático de navegador, baseado em turnos e inspirado na

montagem de personagens de RPG de mesa. O jogador cria um herói, define sua

raça e classe, rola seus atributos e progride enfrentando monstros em dungeons

e raids.



O foco não é movimentação livre em mapas. A experiência central é formada por:



- criação e evolução de fichas de personagem;

- escolhas táticas em combate por turnos;

- obtenção, uso e equipamento de itens;

- exploração de encontros e salas de dungeon;

- progressão por experiência, ouro e loot.



## 2. Estado atual do projeto



O projeto está em fase de fundação técnica e prototipagem visual.



### Implementado



- Tela de criação de personagem com nome, idade, raça, classe.

- Rolagem segura de atributos base.

- Painel administrativo para cadastrar e editar raças, classes, itens e

  monstros.

- Persistência no MySQL local do WAMP através de uma API PHP.

- Dados iniciais de raças e classes.

- Interface visual para ficha, equipamentos, bolsa e tela de batalha.

- Restrição de uso de raça e classe: `player` ou `monstro`.



### Ainda não implementado



- Motor de combate, ordem de turnos e inteligência dos monstros.

- Ligação da tela de batalha com o personagem e os monstros do banco.

- HP, mana, dano, crítico, iniciativa e armadura calculados em jogo.

- Uso de itens, equipamentos, drops, experiência e subida de nível.

- Dungeons, salas, raids, missões, autenticação e contas de usuário.

- Proteção do painel administrativo e validação de ações de jogo no servidor.



> A tela de batalha atual é um protótipo visual; ela ainda não representa uma

> batalha jogável nem consulta o personagem salvo.



## 3. Atributos primários



Todo personagem ou monstro possui quatro atributos primários. Eles representam

as capacidades natas da entidade e são a base dos status derivados de combate.



| Atributo | Sigla | Efeito principal |

| --- | --- | --- |

| Força | FOR | Dano físico e resistência/vitalidade. |

| Inteligência | INT | Dano mágico e reserva de mana. |

| Destreza | DES | Iniciativa, precisão e chance de crítico. |

| Sorte | SOR | Evasão, crítico e chance de itens raros. |



Armadura (`ARM`) é um status defensivo. Ela pode ser concedida por raça,

classe e, futuramente, equipamentos.



## 4. Criação e composição do personagem



No cadastro, o jogador escolhe nome, idade, raça e classe. Em seguida, o sistema 

gera os atributos primários utilizando uma base fixa somada a uma rolagem segura.



A fórmula para a geração base de cada atributo é: `5 + 1d5` (um valor aleatório de 1 a 5).

O jogador tem o direito de rolar esses atributos base até 4 vezes antes de confirmar a ficha, 

mitigando a frustração do RNG extremo.



No nível 1, o valor final de cada atributo é:



```text

atributo final = valor base rolado + bônus da raça + bônus da classe

```



Exemplo: um personagem que obteve `7` na geração base de Força, possui `+3` da raça e 

`+5` da classe terá `15` de Força final.



O personagem novo começa no nível 1, com 100 de ouro, 0 de experiência, bolsa

de 30 espaços e todos os slots de equipamento vazios.



## 5. Regras de combate definidas



As fórmulas e sistemas abaixo formam o núcleo do motor de combate do jogo.



### 5.1. Recursos (HP e MP)



Para evitar discrepâncias extremas no nível 1 e facilitar o balanceamento (TTK), 

os recursos vitais partem de um valor base fixo, escalando com atributos e bônus.



```text

HP máximo = 25 + (Força final × 2) + bônus de HP da classe/raça

MP máximo = 20 + (Inteligência final × 2) + bônus de MP da classe/raça

```



### 5.2. Ofensiva, Defesa e Mitigação



A armadura não subtrai o dano diretamente, mas reduz um percentual do impacto, 

garantindo que golpes causem pelo menos uma fração de dano e evitando a "imortalidade" no early game.



```text

dano físico base = Força final + dano físico da arma equipada

dano mágico base = Inteligência final + poder mágico do foco equipado



percentual de redução de dano = Armadura final / (Armadura final + 20)

dano recebido = dano do ataque × (1 - percentual de redução)

```

*(Ex: Armadura 10 = redução de 33,3%. Um ataque de 15 causa 10 de dano efetivo).*



### 5.3. Acerto, Evasão e Crítico



O sistema utiliza uma chance percentual direta de 1 a 100.



```text

chance de acerto = 90 + Destreza do Atacante - (Sorte do Defensor + Evasão de Equipamento)

chance de crítico = (Destreza final + Sorte final × 0,5) / 100

multiplicador de crítico = 1.5x (150% do dano, calculado antes da armadura do alvo)

```

O sistema rola de 1 a 100. Se o resultado for menor ou igual à chance de acerto, o golpe conecta.



### 5.4. Economia de Ações e Iniciativa



- **Iniciativa:** `Destreza final × 1,2`

- **Desempate:** Em caso de empate, age primeiro quem tem a maior Destreza base. Se persistir, o sistema roda um 50/50 oculto.

- **Ação Principal (1 por turno):** Atacar (arma), Usar Habilidade ou Defender (dobra a Armadura até o próximo turno).

- **Ação Rápida (1 por turno):** Usar item consumível da bolsa. Não consome o turno principal.



## 6. Sistemas de Exploração e Economia



### 6.1. Raids (O Ápice do PvE)

As Raids representam o maior desafio do jogo, projetadas para o "farm" de itens raros e valiosos. 

- **Mecânica de Acesso:** Para evitar a quebra da economia e inflação de itens, o acesso será limitado por um sistema de "Ingressos de Raid" ou "Estamina Diária" (ex: limite de 3 tentativas por dia).

- **Tabelas de Loot:** A distribuição de recompensas será gerenciada por uma tabela dedicada (`rpg_loot_tables`), permitindo configurar diferentes itens e suas chances percentuais de *drop* (pesos) para cada chefe de forma independente.



### 6.2. Taverna (Loja do NPC)

A Taverna funcionará como o principal *Gold Sink* (sumidouro de ouro) do jogo, essencial para manter o valor da moeda controlado.

- **Mecânica de Compra:** Jogadores poderão gastar seu ouro para adquirir itens básicos (poções de HP/MP, itens de cura de status e equipamentos iniciantes). 

- **Fluxo Técnico:** A API verificará o saldo na tabela `rpg_characters`, subtrairá o valor do item e inserirá o ID do item adquirido na matriz de inventário (bolsa).



## 7. Entidades e regras de escopo



| Entidade | Finalidade | Uso atual |

| --- | --- | --- |

| Raça | Define bônus biológicos de atributos e armadura. | Player ou monstro. |

| Classe | Define bônus, descrição e multiplicadores de HP/MP. | Player ou monstro. |

| Item | Define tipo, raridade, valor em ouro, imagem, bônus e efeito opcional. | Cadastro e contrato de uso prontos; interface de uso pendente. |

| Monstro | Define raça/classe, nível, recursos e atributos. | Cadastro pronto; batalha pendente. |

| Personagem | Herói criado pelo jogador, com atributos, bolsa e equipamentos. | Criação e persistência prontas. |

Todo item possui uma imagem obrigatória. Quando o inventário visual for ligado
à batalha, o ícone será exibido no slot; passar o mouse mostrará um tooltip com
nome, raridade, bônus e efeito. Clicar em um consumível abrirá um menu de uso
(por exemplo, **Beber** para uma poção de vida).



Raças e classes possuem `tipoUso` com dois valores válidos:

- `player`: aparece somente na criação de heróis;

- `monstro`: aparece somente no cadastro de monstros.



## 8. Persistência e arquitetura atual



Os dados não são gravados no `localStorage`. O navegador se comunica com uma

API local em PHP, e a API grava no MySQL do WAMP.



```text

Tela HTML/JavaScript

        ↓ HTTP + JSON

api/resources.php

        ↓ PDO

MySQL: banco LordDungeon

```



### Tabelas atuais



| Tabela | Conteúdo |

| --- | --- |

| `rpg_races` | Raças e seus bônus. |

| `rpg_classes` | Classes, bônus e modificadores de HP/MP. |

| `rpg_items` | Definições de itens cadastrados. |

| `rpg_monsters` | Fichas-base dos monstros. |

| `rpg_characters` | Heróis, atributos, bolsa e equipamentos. |

| `rpg_character_items` | Itens possuídos por cada herói; preparado para o inventário relacional. |

| `rpg_character_equipment` | Slots equipados por herói; preparado para equipamento relacional. |

| *(Pendente)* `rpg_loot_tables` | Vínculo entre monstros/chefes e chances de drop. |

Os efeitos de consumíveis são armazenados na coluna `effect` de `rpg_items`,
por exemplo `{"tipo":"cura_hp","valor":30}`. A imagem é armazenada em
`image_url` e é obrigatória para todo item.



O banco possui inicialmente quatro raças e quatro classes para permitir testar

os fluxos de cadastro. O personagem salvo mais recentemente fica marcado como

ativo; essa é uma solução temporária até existirem contas e seleção de heróis.



## 9. Formato dos dados



### 9.1. Raça

```json

{

  "id": "rc_humano_01",

  "nome": "Humano",

  "tipoUso": "player",

  "bonus": {

    "forca": 3,

    "inteligencia": 3,

    "destreza": 3,

    "sorte": 3,

    "armadura": 0

  }

}

```



### 9.2. Classe

```json

{

  "id": "cls_guerreiro_01",

  "nome": "Guerreiro",

  "tipoUso": "player",

  "descricao": "Especialista em combate corpo a corpo.",

  "bonus": {

    "forca": 5,

    "inteligencia": 0,

    "destreza": 2,

    "sorte": 1,

    "armadura": 2

  },

  "hpMod": 15,

  "mpMod": 5

}

```



### 9.3. Personagem

```json

{

  "id": "char_...",

  "nome": "Valéria",

  "racaId": "rc_humano_01",

  "classeId": "cls_guerreiro_01",

  "idade": 25,

  "nivel": 1,

  "gold": 100,

  "experiencia": 0,

  "atributosBase": { "forca": 7, "inteligencia": 4, "destreza": 7, "sorte": 5 },

  "atributosFicha": { "forca": 15, "inteligencia": 7, "destreza": 12, "sorte": 9, "armadura": 2 },

  "equipamentos": { "head": null, "ring": null, "weapon": null, "chest": null, "shield": null, "gloves": null, "legs": null, "boots": null },

  "bolsa": [null]

}

```



## 10. Ambiente de desenvolvimento



O projeto roda localmente no WAMP.



- Apache e MySQL precisam estar ativos.

- Banco: `LordDungeon`.

- Configuração da conexão: `api/config.php`.

- Schema e dados iniciais: `database/schema.sql`.

- Instruções detalhadas: `database/README.md`.



Abra o projeto pelo Apache, por exemplo:

`http://localhost/LordDungeon/cadastro.html`



Não abra os arquivos HTML diretamente pelo explorador (`file://`), pois a API

PHP e o MySQL precisam ser acessados pelo servidor web.



## 11. Próximo marco: MVP jogável



O próximo objetivo é entregar um ciclo jogável pequeno e completo:



```text

criar herói → escolher encontro → combater monstro → vencer/perder → receber recompensa → salvar progresso

```



Para atingir esse marco, a ordem recomendada é:



1. [Concluído] Criar o módulo central de regras de combate (aplicando as fórmulas da seção 5).

2. [Concluído] Conectar a tela de batalha ao personagem ativo e a um monstro do banco.

3. [Concluído] Implementar iniciativa, loop de ações (Principal e Rápida), dano, HP/MP e log de combate.

4. Implementar vitória, derrota, ouro, experiência e drops.

5. Integrar itens, bolsa e equipamentos aos atributos finais.

6. Criar a primeira dungeon curta com encontros encadeados.

### 11.1. Tela de batalha dinâmica

A tela `batalha.html` já consulta o herói ativo, as raças, classes, itens e
monstros reais pela API. Ela calcula a ficha exibida através do motor de regras
e permite selecionar o monstro do encontro.

Os 30 espaços da bolsa e os oito slots de equipamento exibem o ícone do item.
Passar o mouse — ou dar foco pelo teclado — mostra nome, raridade, bônus e
efeito. Durante uma batalha, clicar em um consumível abre seu diálogo de uso;
equipar e desequipar continuam pendentes para a Parte 5.

### 11.2. Combate 1x1 de teste

A batalha agora possui um ciclo completo em memória: iniciativa, ataque básico,
defesa, resposta automática do monstro, redução por armadura, acerto, crítico,
HP/MP visual e log de eventos. A defesa dobra a armadura até o início do
próximo turno do personagem que defendeu.

Consumíveis podem ser clicados na bolsa durante o turno do jogador. Uma poção
abre uma confirmação e usa a ação rápida, recuperando HP ou MP e removendo o
item apenas da sessão de batalha atual. O resultado da batalha, HP, itens e
progresso ainda não são persistidos no MySQL; recompensas e persistência serão
tratados na Parte 5.



## 12. Funcionalidades Futuras (Roadmap)



Os seguintes recursos estão no planejamento de expansão do jogo, após a consolidação do MVP:



### 12.1. Arena PvP (Combate Assíncrono)

Para evitar instabilidades técnicas e travamentos por ausência, o PvP ocorrerá em formato assíncrono. O jogador enfrenta uma "sombra" (IA controlada pelo motor de jogo) que utiliza os status, itens e habilidades exatos salvos no banco de dados (`rpg_characters`) de um oponente real com nível similar.



### 12.2. Mercado de Jogadores (Casa de Leilões)

Um sistema de comércio livre onde jogadores poderão vender equipamentos e itens raros obtidos em Raids entre si. 

- **Controle de Economia:** Toda venda estará sujeita a uma taxa de transação (ex: imposto de 10%), removendo ouro da economia ativa para evitar hiperinflação.

- **Segurança e Anti-Exploit:** O desenvolvimento exigirá o uso rigoroso de Transações PDO e comandos `SELECT ... FOR UPDATE` no PHP. Isso é vital para travar o registro durante a transação, prevenindo a duplicação de itens caso dois compradores tentem adquirir o mesmo produto no mesmo milissegundo (condição de corrida).



## 13. Segurança e publicação futura



A API atual é adequada para desenvolvimento local. Antes de publicar o jogo,

será necessário adicionar autenticação, autorização por papel (jogador e

administrador), sessões, validação de regras no servidor, proteção contra

requisições indevidas e credenciais fora da pasta pública.



## 14. Motor de regras e consumíveis

O módulo `src/js/core/game-engine.js` concentra cálculos de atributos, HP/MP,
iniciativa, acerto, crítico, armadura, dano, defesa e consumíveis. Ele não
acessa HTML ou banco de dados; por isso a batalha poderá usá-lo sem duplicar
regras na interface.

Os testes do motor ficam em `tests/game-engine.test.js` e podem ser executados
com:

```text
node --test tests/game-engine.test.js
```

### Item consumível

```json
{
  "id": "itm_pocao_vida_menor",
  "nome": "Poção de Vida Menor",
  "imagem": "assets/items/pocao-vida-menor.png",
  "tipo": "consumable",
  "raridade": "comum",
  "valorOuro": 25,
  "bonus": {
    "forca": 0,
    "inteligencia": 0,
    "destreza": 0,
    "sorte": 0,
    "armadura": 0
  },
  "efeito": {
    "tipo": "cura_hp",
    "valor": 30
  }
}
```

Tipos de efeito disponíveis: `cura_hp` e `cura_mp`. Apenas itens do tipo
`consumable` podem ter efeito; todo consumível precisa informar um efeito.
