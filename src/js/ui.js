// ui.js - Interface Visual e Interação Completa do Inventário e Hotbar

const hotbarEl = document.getElementById('hotbar');
const invMainEl = document.getElementById('inv-main-grid');
const invHotbarEl = document.getElementById('inv-hotbar-grid');
const craftGridEl = document.getElementById('craft-grid');
const invModal = document.getElementById('inventory-modal');

export let isInventoryOpen = false;
export let activeHotbarSlot = 0;

// 36 slots da bolsa (0..8 Hotbar | 9..35 Mochila) + 4 slots do Crafting 2x2
export const inventory = new Array(36).fill(null);
export const craftGrid = new Array(4).fill(null);
const creativeHotbar = new Array(9).fill(null);

let heldItem = null; // Item sendo segurado pelo cursor do mouse ({ id, count })
let blockTypesRef = {};
let editorMode = false;
let creativeCatalogEl = null;
let creativeFilter = 'todos';

function activeStorage() {
    return editorMode ? creativeHotbar : inventory;
}

// Elemento visual do item preso no cursor
const cursorEl = document.createElement('div');
cursorEl.id = 'cursor-item';
cursorEl.className = 'hidden';
document.body.appendChild(cursorEl);

// Elemento visual do Tooltip estilo Minecraft
const tooltipEl = document.createElement('div');
tooltipEl.id = 'mc-tooltip';
tooltipEl.className = 'hidden';
document.body.appendChild(tooltipEl);

window.addEventListener('mousemove', (e) => {
    if (heldItem) {
        cursorEl.style.left = `${e.clientX}px`;
        cursorEl.style.top = `${e.clientY}px`;
    }
    if (!tooltipEl.classList.contains('hidden')) {
        tooltipEl.style.left = `${e.clientX + 14}px`;
        tooltipEl.style.top = `${e.clientY - 14}px`;
    }
});

function showTooltip(blockInfo) {
    if (!blockInfo) {
        hideTooltip();
        return;
    }
    const isMinerio = blockInfo.categoria === 'minerio' ? 'minerio' : '';
    const descHTML = blockInfo.descricao
        ? `<div class="tooltip-desc">${blockInfo.descricao}</div>`
        : '';

    tooltipEl.innerHTML = `
        <div class="tooltip-title ${isMinerio}">${blockInfo.nome}</div>
        ${descHTML}
    `;
    tooltipEl.classList.remove('hidden');
}

function hideTooltip() {
    tooltipEl.classList.add('hidden');
}


function toRgbString(cor) {
    const r = Math.round(cor[0] * 255);
    const g = Math.round(cor[1] * 255);
    const b = Math.round(cor[2] * 255);
    return `rgb(${r}, ${g}, ${b})`;
}

function criarMiniBlocoHTML(blockInfo, count) {
    const corBase = toRgbString(blockInfo.cor);
    const textureStyle = (path, fallback) => {
        if (!path) return `background:${fallback}`;
        return `background:${fallback} url("${path}") center / cover no-repeat`;
    };
    const topo = textureStyle(blockInfo.tex_topo, corBase);
    const lados = textureStyle(blockInfo.tex_lado || blockInfo.tex_topo, corBase);

    return `
        <div class="iso-cube-wrapper" title="${blockInfo.nome}">
            <div class="iso-cube">
                <div class="iso-face iso-top" style="${topo}"></div>
                <div class="iso-face iso-right" style="${lados}"></div>
                <div class="iso-face iso-left" style="${lados}"></div>
            </div>
        </div>
        ${count === Infinity ? '<span class="slot-count">∞</span>' : (count > 1 ? `<span class="slot-count">${count}</span>` : '')}
    `;
}

// Atualiza o visual do item preso no mouse
function renderCursorItem() {
    if (heldItem && blockTypesRef[heldItem.id]) {
        cursorEl.innerHTML = criarMiniBlocoHTML(blockTypesRef[heldItem.id], heldItem.count);
        cursorEl.classList.remove('hidden');
    } else {
        cursorEl.innerHTML = '';
        cursorEl.classList.add('hidden');
    }
}

// Atualiza todos os slots da tela (Hotbar, Mochila e Grade 2x2)
export function renderInventoryUI() {
    const hudSlots = hotbarEl.querySelectorAll('.mc-slot');
    const invHotbarSlots = invHotbarEl.querySelectorAll('.mc-slot');

    for (let i = 0; i < 9; i++) {
        const item = activeStorage()[i];
        const html = (item && blockTypesRef[item.id])
            ? criarMiniBlocoHTML(blockTypesRef[item.id], item.count)
            : '';

        hudSlots[i].innerHTML = html;
        invHotbarSlots[i].innerHTML = editorMode ? '' : html;
    }

    const mainSlots = invMainEl.querySelectorAll('.mc-slot');
    for (let i = 9; i < 36; i++) {
        const item = inventory[i];
        mainSlots[i - 9].innerHTML = (item && blockTypesRef[item.id])
            ? criarMiniBlocoHTML(blockTypesRef[item.id], item.count)
            : '';
    }

    const craftSlots = craftGridEl.querySelectorAll('.mc-slot');
    for (let i = 0; i < 4; i++) {
        const item = craftGrid[i];
        craftSlots[i].innerHTML = (item && blockTypesRef[item.id])
            ? criarMiniBlocoHTML(blockTypesRef[item.id], item.count)
            : '';
    }

    renderCursorItem();
    if (editorMode) renderCreativeCatalog();
}

function equipCreativeItem(id) {
    let slot = creativeHotbar.findIndex(item => !item);
    if (slot < 0) slot = activeHotbarSlot;
    creativeHotbar[slot] = { id, count: Infinity, creative: true };
    setActiveHotbarSlot(slot);
    renderInventoryUI();
}

// Usado pelo conta-gotas do editor: equipa sem consumir nem persistir na mochila.
export function equipCreativeAsset(id) {
    if (!editorMode || !blockTypesRef[id]) return null;
    creativeHotbar[activeHotbarSlot] = { id, count: Infinity, creative: true };
    setActiveHotbarSlot(activeHotbarSlot);
    renderInventoryUI();
    return id;
}

function renderCreativeCatalog() {
    if (!creativeCatalogEl) return;
    const query = creativeCatalogEl.querySelector('input').value.trim().toLowerCase();
    const map = { blocos: 'bloco', minerios: 'minerio', moveis: 'movel', armas: 'arma', monstros: 'monstro' };
    const items = Object.values(blockTypesRef).filter(item => (creativeFilter === 'todos' || item.categoria === map[creativeFilter]) && item.nome.toLowerCase().includes(query));
    const grid = creativeCatalogEl.querySelector('.creative-items');
    grid.innerHTML = items.map(item => `<button type="button" class="mc-slot creative-item" data-id="${item.id}" title="${item.nome}">${criarMiniBlocoHTML(item, 0)}<small>${item.nome}</small></button>`).join('') || '<p class="ld-empty-msg">Nenhum asset encontrado.</p>';
    grid.querySelectorAll('[data-id]').forEach(button => button.addEventListener('click', () => equipCreativeItem(Number(button.dataset.id))));
}

function setupCreativeCatalog() {
    if (creativeCatalogEl) return;
    creativeCatalogEl = document.createElement('section');
    creativeCatalogEl.className = 'creative-catalog';
    creativeCatalogEl.innerHTML = `<div class="creative-head"><strong>CATÁLOGO CRIATIVO</strong><input type="search" placeholder="Buscar asset..."></div><div class="creative-filters">${[['todos','Todos'],['blocos','Blocos'],['minerios','Minérios'],['moveis','Móveis'],['armas','Armas'],['monstros','Monstros']].map(([id,label]) => `<button type="button" data-filter="${id}">${label}</button>`).join('')}</div><div class="creative-items mc-grid-9"></div>`;
    invModal.querySelector('.mc-window').prepend(creativeCatalogEl);
    creativeCatalogEl.querySelector('input').addEventListener('input', renderCreativeCatalog);
    creativeCatalogEl.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
        creativeFilter = button.dataset.filter;
        creativeCatalogEl.querySelectorAll('[data-filter]').forEach(filter => filter.classList.toggle('active', filter === button));
        renderCreativeCatalog();
    }));
}

// Lógica de clique esquerdo e direito em qualquer slot (bolsa ou crafting)
function handleSlotClick(e, storageArray, index) {
    hideTooltip();
    e.preventDefault();
    const slotItem = storageArray[index];

    if (e.button === 0) {
        // --- CLIQUE ESQUERDO ---
        if (!heldItem && slotItem) {
            // Pega a pilha inteira
            heldItem = slotItem;
            storageArray[index] = null;
        } else if (heldItem && !slotItem) {
            // Solta a pilha inteira no slot vazio
            storageArray[index] = heldItem;
            heldItem = null;
        } else if (heldItem && slotItem) {
            if (heldItem.id === slotItem.id) {
                // Empilha até o máximo de 64
                const espacoLivre = 64 - slotItem.count;
                const transferir = Math.min(espacoLivre, heldItem.count);
                slotItem.count += transferir;
                heldItem.count -= transferir;
                if (heldItem.count <= 0) heldItem = null;
            } else {
                // Troca itens diferentes de lugar
                storageArray[index] = heldItem;
                heldItem = slotItem;
            }
        }
    } else if (e.button === 1) {
        // --- CLIQUE DIREITO ---
        if (!heldItem && slotItem) {
            // Pega metade da pilha (arredondado para cima)
            const metade = Math.ceil(slotItem.count / 2);
            heldItem = { id: slotItem.id, count: metade };
            slotItem.count -= metade;
            if (slotItem.count <= 0) storageArray[index] = null;
        } else if (heldItem && !slotItem) {
            // Solta apenas 1 unidade no slot vazio
            storageArray[index] = { id: heldItem.id, count: 1 };
            heldItem.count--;
            if (heldItem.count <= 0) heldItem = null;
        } else if (heldItem && slotItem && heldItem.id === slotItem.id && slotItem.count < 64) {
            // Adiciona +1 unidade na pilha do mesmo tipo
            slotItem.count++;
            heldItem.count--;
            if (heldItem.count <= 0) heldItem = null;
        }
    }

    // Atualiza o bloco ativo na mão caso o jogador tenha mexido no slot selecionado da hotbar
    if (storageArray === inventory && index === activeHotbarSlot) {
        setActiveHotbarSlot(activeHotbarSlot);
    }

    renderInventoryUI();
}

export function initUI(BLOCK_TYPES, options = {}) {
    blockTypesRef = BLOCK_TYPES;
    editorMode = options.editorMode === true;
    // O inventário criativo é temporário: nunca reutiliza a mochila do personagem.
    creativeHotbar.fill(null);
    heldItem = null;
    // Garante que os containers estejam vazios antes de criar os slots
    hotbarEl.innerHTML = '';
    invHotbarEl.innerHTML = '';
    invMainEl.innerHTML = '';
    // Cria slots da Hotbar (0..8)
    for (let i = 0; i < 9; i++) {
        const slotHud = document.createElement('div');
        slotHud.className = 'mc-slot' + (i === 0 ? ' active' : '');
        hotbarEl.appendChild(slotHud);

        const slotInv = document.createElement('div');
        bindTooltipEvents(slotInv, inventory, i);
        slotInv.className = 'mc-slot';
        slotInv.addEventListener('mousedown', (e) => handleSlotClick(e, inventory, i));
        slotInv.addEventListener('contextmenu', (e) => e.preventDefault());
        invHotbarEl.appendChild(slotInv);
    }

    // Cria slots da Mochila (9..35)
    for (let i = 9; i < 36; i++) {
        const slot = document.createElement('div');
        bindTooltipEvents(slot, inventory, i);
        slot.className = 'mc-slot';
        slot.addEventListener('mousedown', (e) => handleSlotClick(e, inventory, i));
        slot.addEventListener('contextmenu', (e) => e.preventDefault());
        invMainEl.appendChild(slot);
    }

    // Conecta os 4 slots já existentes da grade de fabricação (2x2)
    const craftSlots = craftGridEl.querySelectorAll('.mc-slot');
    craftSlots.forEach((slot, i) => {
        slot.addEventListener('mousedown', (e) => handleSlotClick(e, craftGrid, i));
        slot.addEventListener('contextmenu', (e) => e.preventDefault());
        bindTooltipEvents(slot, craftGrid, i);
    });

    // Função auxiliar para ativar tooltip em qualquer slot
    function bindTooltipEvents(slotEl, storageArray, idx) {
        slotEl.addEventListener('mouseenter', () => {
            if (heldItem) return; // Não mostra tooltip enquanto arrasta um item
            const item = storageArray[idx];
            if (item && blockTypesRef[item.id]) {
                showTooltip(blockTypesRef[item.id]);
            }
        });
        slotEl.addEventListener('mouseleave', hideTooltip);
    }

    const normalSections = invModal.querySelectorAll('.mc-top-section, .mc-main-inv, .mc-inv-hotbar');
    normalSections.forEach(section => section.classList.toggle('hidden', editorMode));

    if (editorMode) {
        setupCreativeCatalog();
        creativeCatalogEl.classList.remove('hidden');
        // Deixa os primeiros assets prontos para construir, sem alterar a bolsa real.
        Object.values(blockTypesRef).slice(0, 9).forEach((asset, index) => {
            creativeHotbar[index] = { id: asset.id, count: Infinity, creative: true };
        });
    } else if (creativeCatalogEl) {
        creativeCatalogEl.classList.add('hidden');
    }

    renderInventoryUI();
}

export function setActiveHotbarSlot(index) {
    activeHotbarSlot = index;
    const slots = hotbarEl.querySelectorAll('.mc-slot');
    slots.forEach((el, i) => {
        el.classList.toggle('active', i === index);
    });

    const itemNaMao = activeStorage()[index];
    // A seleção também pode vir de um clique no catálogo, não só das teclas 1..9.
    window.dispatchEvent(new CustomEvent('lord-dungeon-hotbar-change', {
        detail: { id: itemNaMao ? itemNaMao.id : null, index }
    }));
    return itemNaMao ? itemNaMao.id : null;
}

export function toggleInventory(canvas) {
    isInventoryOpen = !isInventoryOpen;
    hideTooltip();
    invModal.classList.toggle('hidden', !isInventoryOpen);

    if (isInventoryOpen) {
        renderInventoryUI();
        document.exitPointerLock();
    } else if (editorMode) {
        // Itens do catálogo não podem migrar para a mochila persistente.
        heldItem = null;
        renderCursorItem();
        renderInventoryUI();
        canvas.requestPointerLock();
    } else {
        // Se fechar o inventário segurando um item no cursor, devolve para a bolsa
        if (heldItem) {
            for (let i = 0; i < heldItem.count; i++) {
                addItemToInventory(heldItem.id);
            }
            heldItem = null;
            renderCursorItem();
        }
        // Devolve itens deixados na grade 2x2 de fabricação ao fechar (igual no Minecraft!)
        for (let i = 0; i < 4; i++) {
            if (craftGrid[i]) {
                for (let c = 0; c < craftGrid[i].count; c++) {
                    addItemToInventory(craftGrid[i].id);
                }
                craftGrid[i] = null;
            }
        }
        renderInventoryUI();
        canvas.requestPointerLock();
    }
}

export function addItemToInventory(typeId) {
    // No editor, drops não devem contaminar o inventário de sobrevivência.
    if (editorMode) return true;
    for (let i = 0; i < 36; i++) {
        if (inventory[i] && inventory[i].id === typeId && inventory[i].count < 64) {
            inventory[i].count++;
            renderInventoryUI();
            return true;
        }
    }

    for (let i = 0; i < 36; i++) {
        if (!inventory[i]) {
            inventory[i] = { id: typeId, count: 1 };
            renderInventoryUI();
            return true;
        }
    }

    return false;
}

export function consumeActiveItem() {
    const storage = activeStorage();
    const item = storage[activeHotbarSlot];
    if (!item) return null;

    if (editorMode && item.creative) {
        renderInventoryUI();
        return item.id;
    }

    item.count--;
    if (item.count <= 0) {
        storage[activeHotbarSlot] = null;
    }

    renderInventoryUI();
    return storage[activeHotbarSlot] ? storage[activeHotbarSlot].id : null;
}

