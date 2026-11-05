/**
 * LORDDUNGEON - LÓGICA DE CONTROLE DO BESTIÁRIO
 * Alinhada com os padrões de arquitetura e amarração relacional de dados (GDD).
 */

document.addEventListener('DOMContentLoaded', async () => {
    // Cache de Elementos do DOM
    const form = document.getElementById('monster-form');
    const listaContainer = document.getElementById('lista-monstros');
    const formTitulo = document.getElementById('form-titulo');
    const monsterIdInput = document.getElementById('monster-id');
    const btnModoCriar = document.getElementById('btn-modo-criar');
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    const sidebar = document.getElementById('sidebar');

    const selectRaca = document.getElementById('m-raca');
    const selectClasse = document.getElementById('m-classe');

    // Inicialização da Tela
    await popularSeletoresDinâmicos();
    await renderizarLista();
    configurarModoCriar();

    // Comportamento Retrátil da Sidebar
    btnToggleSidebar.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        btnToggleSidebar.textContent = sidebar.classList.contains('collapsed') ? '⇄' : '⇄ Recolher Lista';
    });

    btnModoCriar.addEventListener('click', configurarModoCriar);

    /**
     * Carrega raças e classes salvas no StorageService, filtrando apenas opções para Monstros (Mobs).
     */
    async function popularSeletoresDinâmicos() {
        // Busca tabelas mapeadas no banco local do navegador
        const todasRacas = await StorageService.obterTodos('RACAS');
        const todasClasses = await StorageService.obterTodos('CLASSES');

        // Filtra obedecendo as restrições documentadas no GDD
        const racasMobs = todasRacas.filter(r => r.tipoUso === 'monstro');
        const classesMobs = todasClasses.filter(c => c.tipoUso === 'monstro');

        // Popula Select de Raças
        selectRaca.innerHTML = '<option value="" disabled selected>Escolha uma raça de mob...</option>';
        if (racasMobs.length === 0) {
            selectRaca.innerHTML += '<option value="" disabled>Nenhuma raça cadastrada como Mob</option>';
        } else {
            racasMobs.forEach(r => {
                selectRaca.innerHTML += `<option value="${r.id}">${r.nome}</option>`;
            });
        }

        // Popula Select de Classes
        selectClasse.innerHTML = '<option value="" disabled selected>Escolha uma linhagem...</option>';
        if (classesMobs.length === 0) {
            selectClasse.innerHTML += '<option value="" disabled>Nenhuma classe cadastrada como Mob</option>';
        } else {
            classesMobs.forEach(c => {
                selectClasse.innerHTML += `<option value="${c.id}">${c.nome}</option>`;
            });
        }
    }

    // Submissão de Formulário (Salvar no Banco)
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const idAtual = monsterIdInput.value;
        
        const dadosMonstro = {
            id: idAtual || 'mstr_' + Date.now(),
            nome: document.getElementById('m-nome').value.trim(),
            racaId: selectRaca.value, // Salva o ID relacional em vez de string limpa
            classeId: selectClasse.value, // Salva o ID relacional em vez de string limpa
            nivel: parseInt(document.getElementById('m-nivel').value) || 1,
            idade: parseInt(document.getElementById('m-idade').value) || 0,
            vidaMax: parseInt(document.getElementById('m-vida').value),
            manaMax: parseInt(document.getElementById('m-mana').value),
            forca: parseInt(document.getElementById('m-forca').value),
            inteligencia: parseInt(document.getElementById('m-inteligencia').value),
            destreza: parseInt(document.getElementById('m-destreza').value),
            sorte: parseInt(document.getElementById('m-sorte').value),
            armadura: parseInt(document.getElementById('m-armadura').value) || 0
        };

        const salvoComSucesso = await StorageService.salvar('MONSTROS', dadosMonstro);

        if (salvoComSucesso) {
            alert(`Monstro [${dadosMonstro.nome}] inserido no Bestiário com sucesso!`);
            await renderizarLista();
            configurarModoCriar();
        } else {
            alert('Falha crítica ao gravar o monstro no banco de dados local.');
        }
    });

    function configurarModoCriar() {
        form.reset();
        monsterIdInput.value = '';
        formTitulo.textContent = 'Modo: Criando Novo Monstro';
        document.querySelectorAll('.monster-item-btn').forEach(btn => btn.classList.remove('active'));
    }

    async function renderizarLista() {
        listaContainer.innerHTML = '';
        const monstros = await StorageService.obterTodos('MONSTROS');

        if (monstros.length === 0) {
            listaContainer.innerHTML = '<div style="font-size:0.85rem; color:#64748b; padding:10px; text-align:center;">Nenhum monstro criado ainda.</div>';
            return;
        }

        monstros.forEach(monster => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'monster-item-btn';
            if (monsterIdInput.value === monster.id) btn.classList.add('active');
            
            btn.innerHTML = `
                <span>${monster.nome}</span>
                <span class="lvl">Lvl ${monster.nivel}</span>
            `;
            
            btn.addEventListener('click', () => carregarMonstroNoForm(monster.id));
            listaContainer.appendChild(btn);
        });
    }

    async function carregarMonstroNoForm(id) {
        const monstro = await StorageService.obterPorId('MONSTROS', id);
        if (!monstro) return;

        monsterIdInput.value = monstro.id;
        formTitulo.textContent = `Modo: Editando [${monstro.nome}]`;

        document.getElementById('m-nome').value = monstro.nome;
        selectRaca.value = monstro.racaId || '';
        selectClasse.value = monstro.classeId || '';
        document.getElementById('m-nivel').value = monstro.nivel;
        document.getElementById('m-idade').value = monstro.idade;
        document.getElementById('m-vida').value = monstro.vidaMax;
        document.getElementById('m-mana').value = monstro.manaMax;
        document.getElementById('m-forca').value = monstro.forca;
        document.getElementById('m-inteligencia').value = monstro.inteligencia;
        document.getElementById('m-destreza').value = monstro.destreza;
        document.getElementById('m-sorte').value = monstro.sorte;
        document.getElementById('m-armadura').value = monstro.armadura || 0;

        await renderizarLista();
    }
});
