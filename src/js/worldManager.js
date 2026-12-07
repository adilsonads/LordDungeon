// worldManager.js - Gerenciador de Mundos (Produção vs. Teste/Editor)

const WORLD_DRAFT_SCHEMA = 3;

// A superfície oficial é o asset de banco game_assets.id = 2. No front-end,
// assets recebem um ID de renderização próprio, mas preservam o dbId original.
function getDatabaseSurfaceBlockId(blockTypes) {
    const surface = Object.values(blockTypes).find(block => block.dbId === 1);
    if (!surface) {
        throw new Error('O asset de grama (game_assets.id = 2) não foi carregado.');
    }
    return surface.id;
}

// Gera o mapa base em uma única camada. A proteção é uma regra do mapa,
// não um segundo bloco indestrutível escondido abaixo do chão.
export function gerarMundoPlano(world, blockTypes) {
    world.clear();
    const surfaceBlockId = getDatabaseSurfaceBlockId(blockTypes);
    const tamanho = 24; // Vai de -24 a +23 (48x48 blocos)

    for (let x = -tamanho; x < tamanho; x++) {
        for (let z = -tamanho; z < tamanho; z++) {
            world.set(`${x},0,${z}`, {
                x, y: 0, z,
                type: surfaceBlockId,
                protectedByZone: true
            });
        }
    }
}

// Salva automaticamente o rascunho no navegador (para não perder ao dar F5)
export function salvarRascunhoLocal(world) {
    localStorage.setItem('minicraft_mapa_teste', JSON.stringify({
        schema: WORLD_DRAFT_SCHEMA,
        blocks: Array.from(world.values())
    }));
}

// Carrega rascunho salvo no navegador (se existir) ou cria um plano novo
export function carregarMundoTeste(world, blockTypes) {
    const salvo = localStorage.getItem('minicraft_mapa_teste');
    if (salvo) {
        let draft;
        try {
            draft = JSON.parse(salvo);
        } catch {
            draft = null;
        }

        // Arrays antigos pertencem ao mapa de múltiplas camadas e são descartados.
        if (!draft || draft.schema !== WORLD_DRAFT_SCHEMA || !Array.isArray(draft.blocks)) {
            localStorage.removeItem('minicraft_mapa_teste');
            gerarMundoPlano(world, blockTypes);
            salvarRascunhoLocal(world);
            return false;
        }
        world.clear();
        for (const b of draft.blocks) {
            world.set(`${b.x},${b.y},${b.z}`, b);
        }
        return true; // Carregou rascunho existente
    } else {
        gerarMundoPlano(world, blockTypes);
        salvarRascunhoLocal(world);
        return false; // Criou mapa plano novo
    }
}

// Carrega o arquivo oficial ./data/mapa.json para o Modo Produção
export async function carregarMundoProducao(world) {
    try {
        const res = await fetch('./data/mapa.json', { cache: 'no-store' });
        if (!res.ok) throw new Error('Arquivo mapa.json não encontrado');
        const lista = await res.json();
        // O arquivo inicial pode estar vazio até o primeiro mapa ser exportado
        // pelo editor. Nesse caso, o chamador cria o mundo plano padrão.
        if (!Array.isArray(lista) || lista.length === 0) return false;

        world.clear();
        for (const b of lista) {
            world.set(`${b.x},${b.y},${b.z}`, b);
        }
        return true;
    } catch (err) {
        return false;
    }
}

// Baixa o arquivo mapa.json pronto para você colocar na pasta data/
export function exportarMapaJSON(world) {
    const lista = Array.from(world.values());
    const jsonString = JSON.stringify(lista);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = 'mapa.json';
    a.click();
    URL.revokeObjectURL(url);
}
