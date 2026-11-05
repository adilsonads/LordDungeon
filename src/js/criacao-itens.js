/**
 * LORDDUNGEON - LÓGICA DA FORJA DE ITENS
 * Controla os inputs, vincula o preview de imagem e salva no StorageService.
 */

document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('item-form');
    const listaContainer = document.getElementById('lista-itens');
    const formTitulo = document.getElementById('form-titulo');
    const itemIdInput = document.getElementById('item-id');
    const btnModoCriar = document.getElementById('btn-modo-criar');
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    const sidebar = document.getElementById('sidebar');

    const inputImagem = document.getElementById('i-imagem');
    const previewBox = document.getElementById('item-preview-box');
    const selectTipo = document.getElementById('i-tipo');
    const selectEfeitoTipo = document.getElementById('i-efeito-tipo');
    const inputEfeitoValor = document.getElementById('i-efeito-valor');
    const gruposEfeito = [
        document.getElementById('consumable-effect-title'),
        document.getElementById('consumable-effect-type-group'),
        document.getElementById('consumable-effect-value-group')
    ];

    // Inicialização
    await renderizarLista();
    configurarModoCriar();

    // Listener para carregar o preview da imagem em tempo real assim que o usuário digita/cola a URL
    inputImagem.addEventListener('input', () => {
        const url = inputImagem.value.trim();
        previewBox.style.backgroundImage = url ? `url('${url}')` : 'none';
    });

    selectTipo.addEventListener('change', atualizarCamposEfeito);

    // Sidebar Retrátil
    btnToggleSidebar.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        btnToggleSidebar.textContent = sidebar.classList.contains('collapsed') ? '⇄' : '⇄ Recolher Lista';
    });

    btnModoCriar.addEventListener('click', configurarModoCriar);

    // Salvar Item
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const idAtual = itemIdInput.value;

        const dadosItem = {
            id: idAtual || 'itm_' + Date.now(),
            nome: document.getElementById('i-nome').value.trim(),
            imagem: inputImagem.value.trim(),
            tipo: document.getElementById('i-tipo').value,
            raridade: document.getElementById('i-raridade').value,
            valorOuro: parseInt(document.getElementById('i-valor').value) || 0,
            efeito: selectTipo.value === 'consumable'
                ? {
                    tipo: selectEfeitoTipo.value,
                    valor: parseInt(inputEfeitoValor.value) || 0
                }
                : null,
            bonus: {
                forca: parseInt(document.getElementById('i-forca').value) || 0,
                inteligencia: parseInt(document.getElementById('i-inteligencia').value) || 0,
                destreza: parseInt(document.getElementById('i-destreza').value) || 0,
                sorte: parseInt(document.getElementById('i-sorte').value) || 0,
                armadura: parseInt(document.getElementById('i-armadura').value) || 0 // <--- ADICIONE ESTA LINHA
            }
        };

        try {
            const salvo = await StorageService.salvar('ITENS', dadosItem);

            if (salvo) {
                alert(`Item [${dadosItem.nome}] salvo na base de dados com sucesso!`);
                await renderizarLista();
                configurarModoCriar();
            }
        } catch (erro) {
            console.error(erro);
            alert(`Não foi possível salvar o item: ${erro.message}`);
        }
    });

    function configurarModoCriar() {
        form.reset();
        itemIdInput.value = '';
        previewBox.style.backgroundImage = 'none';
        atualizarCamposEfeito();
        formTitulo.textContent = 'Modo: Criando Novo Item';
        document.querySelectorAll('.item-row-btn').forEach(btn => btn.classList.remove('active'));
    }

    async function renderizarLista() {
        listaContainer.innerHTML = '';
        const itens = await StorageService.obterTodos('ITENS');

        if (itens.length === 0) {
            listaContainer.innerHTML = '<div style="font-size:0.85rem; color:#64748b; padding:10px; text-align:center;">Nenhum item forjado ainda.</div>';
            return;
        }

        itens.forEach(item => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'item-row-btn';
            if (itemIdInput.value === item.id) btn.classList.add('active');

            // Define a cor da borda baseado na raridade clássica de RPGs
            const coresRaridade = { comum: '#3a3a42', raro: '#3b82f6', epico: '#a855f7', lendario: '#eab308' };
            const corBorda = coresRaridade[item.raridade] || '#3a3a42';

            btn.innerHTML = `
                <div class="item-thumb-mini" style="background-image: url('${item.imagem}'); border-color: ${corBorda};"></div>
                <div style="display: flex; flex-direction: column;">
                    <span style="font-weight: bold; color: ${corBorda}">${item.nome}</span>
                    <span style="font-size: 0.75rem; color: #64748b; text-transform: uppercase;">${item.tipo}</span>
                </div>
            `;

            btn.addEventListener('click', () => carregarItemNoForm(item.id));
            listaContainer.appendChild(btn);
        });
    }

    async function carregarItemNoForm(id) {
        const item = await StorageService.obterPorId('ITENS', id);
        if (!item) return;

        itemIdInput.value = item.id;
        formTitulo.textContent = `Modo: Editando [${item.nome}]`;

        inputImagem.value = item.imagem;
        previewBox.style.backgroundImage = `url('${item.imagem}')`;

        document.getElementById('i-nome').value = item.nome;
        document.getElementById('i-tipo').value = item.tipo;
        selectEfeitoTipo.value = item.efeito?.tipo || 'cura_hp';
        inputEfeitoValor.value = item.efeito?.valor ?? 25;
        atualizarCamposEfeito();
        document.getElementById('i-raridade').value = item.raridade;
        document.getElementById('i-valor').value = item.valorOuro;
        document.getElementById('i-forca').value = item.bonus?.forca ?? 0;
        document.getElementById('i-inteligencia').value = item.bonus?.inteligencia ?? 0;
        document.getElementById('i-destreza').value = item.bonus?.destreza ?? 0;
        document.getElementById('i-sorte').value = item.bonus?.sorte ?? 0;
        document.getElementById('i-armadura').value = item.bonus?.armadura || 0;
        
        await renderizarLista();
    }

    function atualizarCamposEfeito() {
        const isConsumable = selectTipo.value === 'consumable';
        gruposEfeito.forEach(grupo => grupo.hidden = !isConsumable);
        inputEfeitoValor.required = isConsumable;
    }
});
