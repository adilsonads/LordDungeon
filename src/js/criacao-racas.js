/**
 * LORDDUNGEON - LÓGICA DE CONTROLE DA TELA DE RAÇAS
 * Alinhada com os padrões arquiteturais de desacoplamento do DOM.
 */

document.addEventListener('DOMContentLoaded', async () => {
    // Cache de Elementos do DOM
    const form = document.getElementById('race-form');
    const listaContainer = document.getElementById('lista-racas');
    const formTitulo = document.getElementById('form-titulo');
    const raceIdInput = document.getElementById('race-id');
    const btnModoCriar = document.getElementById('btn-modo-criar');
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    const sidebar = document.getElementById('sidebar');

    // Inicialização da Tela
    await renderizarLista();
    configurarModoCriar();

    // Comportamento Retrátil da Sidebar
    btnToggleSidebar.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        btnToggleSidebar.textContent = sidebar.classList.contains('collapsed') ? '⇄' : '⇄ Recolher Lista';
    });

    // Evento para alternar para modo de criação limpo
    btnModoCriar.addEventListener('click', configurarModoCriar);

    // Submissão do Formulário (Salvar / Atualizar usando a abstração)
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const idAtual = raceIdInput.value;
        
        // Montagem do payload seguindo estritamente as regras de dados do GDD
        const dadosRaca = {
            id: idAtual || 'rc_' + Date.now(),
            nome: document.getElementById('r-nome').value.trim(),
            tipoUso: document.getElementById('r-tipo-uso').value,
            bonus: {
                forca: parseInt(document.getElementById('r-forca').value) || 0,
                inteligencia: parseInt(document.getElementById('r-inteligencia').value) || 0,
                destreza: parseInt(document.getElementById('r-destreza').value) || 0,
                sorte: parseInt(document.getElementById('r-sorte').value) || 0,
                armadura: parseInt(document.getElementById('r-armadura').value) || 0
            }
        };

        // Persistência através do StorageService compartilhado
        const salvoComSucesso = await StorageService.salvar('RACAS', dadosRaca);

        if (salvoComSucesso) {
            alert(`Raça [${dadosRaca.nome}] registrada no Banco de Dados com sucesso!`);
            await renderizarLista();
            configurarModoCriar();
        } else {
            alert('Erro crítico ao processar persistência dos dados.');
        }
    });

    /**
     * Reseta o formulário e limpa o estado de edição para retornar ao Modo Criar.
     */
    function configurarModoCriar() {
        form.reset();
        raceIdInput.value = '';
        formTitulo.textContent = 'Modo: Criando Nova Raça';
        
        // Remove marcação visual ativa de qualquer item da lista
        document.querySelectorAll('.race-item-btn').forEach(btn => btn.classList.remove('active'));
    }

    /**
     * Renderiza dinamicamente a lista lateral consumindo o StorageService.
     */
    async function renderizarLista() {
        listaContainer.innerHTML = '';
        
        // Consome a abstração do banco local
        const racas = await StorageService.obterTodos('RACAS');

        if (racas.length === 0) {
            listaContainer.innerHTML = '<div style="font-size:0.85rem; color:#64748b; padding:10px; text-align:center;">Nenhuma raça criada ainda.</div>';
            return;
        }

        racas.forEach(race => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'race-item-btn';
            
            // Mantém selecionado visualmente caso estejamos editando ele
            if (raceIdInput.value === race.id) btn.classList.add('active');
            
            const badgeClass = race.tipoUso === 'player' ? 'badge-tipo player' : 'badge-tipo monstro';
            const badgeLabel = race.tipoUso === 'player' ? 'Player' : 'Mob';

            btn.innerHTML = `
                <span>${race.nome}</span>
                <span class="${badgeClass}">${badgeLabel}</span>
            `;
            
            btn.addEventListener('click', () => carregarRacaNoForm(race.id));
            listaContainer.appendChild(btn);
        });
    }

    /**
     * Busca dados do banco local e popula os campos do formulário para edição.
     * @param {string} id - ID único da raça selecionada
     */
    async function carregarRacaNoForm(id) {
        const raca = await StorageService.obterPorId('RACAS', id);
        if (!raca) return;

        raceIdInput.value = raca.id;
        formTitulo.textContent = `Modo: Editando [${raca.nome}]`;

        document.getElementById('r-nome').value = raca.nome;
        document.getElementById('r-tipo-uso').value = raca.tipoUso || 'player';
        document.getElementById('r-forca').value = raca.bonus.forca;
        document.getElementById('r-inteligencia').value = raca.bonus.inteligencia;
        document.getElementById('r-destreza').value = raca.bonus.destreza;
        document.getElementById('r-sorte').value = raca.bonus.sorte;
        document.getElementById('r-armadura').value = raca.bonus.armadura || 0;

        // Atualiza a lista para marcar o item como ativo visualmente
        await renderizarLista();
    }
});
