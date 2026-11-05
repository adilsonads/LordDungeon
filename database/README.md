# Banco de dados do LordDungeon

O projeto usa MySQL do WAMP e o banco `LordDungeon`.

## Instalação

Com MySQL ativo no WAMP, execute uma vez, a partir da pasta do projeto:

```powershell
Get-Content -Raw database\schema.sql | & 'C:\wamp64\bin\mysql\mysql8.4.7\bin\mysql.exe' -u root
```

O script cria as tabelas e inclui as raças e classes iniciais. Ele pode ser
executado mais de uma vez sem apagar personagens, itens ou monstros existentes.

Depois de instalar ou atualizar o projeto, execute as migrations pendentes:

```powershell
& 'C:\wamp64\bin\php\php8.3.28\php.exe' database\migrate.php
```

As migrations são registradas em `rpg_schema_migrations` e só são aplicadas uma
vez. Não edite uma migration já executada; crie uma nova com o próximo número.

## Configuração da conexão

As configurações ficam em `api/config.php`. O padrão atual é o WAMP local:

- host: `127.0.0.1`
- porta: `3306`
- usuário: `root`
- senha: vazia
- banco: `LordDungeon`

Se a instalação tiver senha no MySQL, altere somente `DB_PASSWORD` nesse
arquivo. Nunca exponha esse arquivo em um repositório público com senhas reais.

## API local

O navegador acessa `api/resources.php`. Os recursos disponíveis são `races`,
`classes`, `items`, `monsters` e `characters`. A API aceita leitura via `GET`,
salvamento/edição via `POST` em JSON e exclusão via `DELETE`.

Os contratos da API validam campos obrigatórios, tipos, limites, atributos,
slots de equipamento e o escopo de raça/classe. Por exemplo, um personagem só
pode usar uma raça e uma classe com `tipoUso: player`; monstros só podem usar
registros com `tipoUso: monstro`.

## Inventário em transição

As colunas JSON `bag` e `equipment` em `rpg_characters` continuam sendo usadas
pelas telas atuais. As novas tabelas `rpg_character_items` e
`rpg_character_equipment` já existem para representar itens possuídos e slots
equipados de forma relacional. Elas serão consumidas quando a implementação de
inventário e equipamento começar, sem apagar dados existentes.

Nesta etapa a API é apropriada para desenvolvimento local. Antes de publicar o
jogo, adicione login, autorização de administrador, sessões e validação das
ações de jogo no servidor.
