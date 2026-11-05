/**
 * LORDDUNGEON - LÓGICA DE CONTROLE DA TELA DE CLASSES
 * Alinhada com os padrões arquiteturais de desacoplamento do DOM.
 */

document.addEventListener('DOMContentLoaded', async () => {
    // Cache de Elementos do DOM
    const form = document.getElementById('class-form');
    const listaContainer = document.getElementById('lista-classes');
    const formTitulo = document.getElementById('form-titulo');
    const classIdInput = document.getElementById('class-id');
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

    // Evento para retornar ao modo criação limpo
    btnModoCriar.addEventListener('click', configurarModoCriar);

    // Submissão do Formulário (Salvar / Editar usando a abstração do Banco)
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const idAtual = classIdInput.value;
        
        // Estruturação do Payload de acordo com a regra de dados do GDD
        const dadosClasse = {
            id: idAtual || 'cls_' + Date.now(),
            nome: document.getElementById('c-nome').value.trim(),
            tipoUso: document.getElementById('c-tipo-uso').value,
            descricao: document.getElementById('c-descricao').value.trim(),
            bonus: {
                forca: parseInt(document.getElementById('c-forca').value) || 0,
                inteligencia: parseInt(document.getElementById('c-inteligencia').value) || 0,
                destreza: parseInt(document.getElementById('c-destreza').value) || 0,
                sorte: parseInt(document.getElementById('c-sorte').value) || 0,
                armadura: parseInt(document.getElementById('c-armadura').value) || 0
            },
            hpMod: parseFloat(document.getElementById('c-hp-mod').value) || 1.0,
            mpMod: parseFloat(document.getElementById('c-mp-mod').value) || 1.0
        };

        // Persistência através do barramento unificado
        const salvoComSucesso = await StorageService.salvar('CLASSES', dadosClasse);

        if (salvoComSucesso) {
            alert(`Classe [${dadosClasse.nome}] gravada no Banco de Dados com sucesso!`);
            await renderizarLista();
            configurarModoCriar();
        } else {
            alert('Erro ao processar persistência no armazenamento do navegador.');
        }
    });

    /**
     * Reseta o formulário e limpa o estado de edição.
     */
    function configurarModoCriar() {
        form.reset();
        classIdInput.value = '';
        formTitulo.textContent = 'Modo: Criando Nova Classe';
        
        document.querySelectorAll('.class-item-btn').forEach(btn => btn.classList.remove('active'));
    }

    /**
     * Renderiza a lista lateral esquerda buscando informações no StorageService.
     */
    async function renderizarLista() {
        listaContainer.innerHTML = '';
        
        const classes = await StorageService.obterTodos('CLASSES');

        if (classes.length === 0) {
            listaContainer.innerHTML = '<div style="font-size:0.85rem; color:#64748b; padding:10px; text-align:center;">Nenhuma classe criada ainda.</div>';
            return;
        }

        classes.forEach(classe => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'class-item-btn';
            
            if (classIdInput.value === classe.id) btn.classList.add('active');
            
            const badgeClass = classe.tipoUso === 'player' ? 'badge-tipo player' : 'badge-tipo monstro';
            const badgeLabel = classe.tipoUso === 'player' ? 'Player' : 'Mob';

            btn.innerHTML = `
                <span>${classe.nome}</span>
                <span class="${badgeClass}">${badgeLabel}</span>
            `;
            
            btn.addEventListener('click', () => carregarClasseNoForm(classe.id));
            listaContainer.appendChild(btn);
        });
    }

    /**
     * Popula o formulário ativo com os dados de uma classe existente.
     * @param {string} id - ID único da classe selecionada
     */
    async function carregarClasseNoForm(id) {
        const classe = await StorageService.obterPorId('CLASSES', id);
        if (!classe) return;

        classIdInput.value = classe.id;
        formTitulo.textContent = `Modo: Editando [${classe.nome}]`;

        document.getElementById('c-nome').value = classe.nome;
        document.getElementById('c-tipo-uso').value = classe.tipoUso || 'player';
        document.getElementById('c-descricao').value = classe.descricao || '';
        document.getElementById('c-forca').value = classe.bonus?.forca ?? classe.forca ?? 0;
        document.getElementById('c-inteligencia').value = classe.bonus?.inteligencia ?? classe.inteligencia ?? 0;
        document.getElementById('c-destreza').value = classe.bonus?.destreza ?? classe.destreza ?? 0;
        document.getElementById('c-sorte').value = classe.bonus?.sorte ?? classe.sorte ?? 0;
        document.getElementById('c-hp-mod').value = classe.hpMod;
        document.getElementById('c-mp-mod').value = classe.mpMod;

        await renderizarLista();
    }
});
