// Mapa oficial (banco/JSON) separado de qualquer progresso do personagem.

const WORLD_STATIC_URL = new URL('../../data/world_main.json', import.meta.url).href;
const WORLD_API_URL = new URL('../../api/world.php?slug=main', import.meta.url).href;

function getDatabaseSurfaceBlockId(blockTypes) {
    const surface = Object.values(blockTypes).find(block => block.dbId === 1);
    if (!surface) throw new Error('O asset de grama game_assets.id = 2 não foi carregado.');
    return surface.id;
}

function getRenderIdByDatabaseId(blockTypes, dbId) {
    return Object.values(blockTypes).find(block => Number(block.dbId) === Number(dbId))?.id ?? null;
}

export function gerarMundoPlano(world, blockTypes) {
    world.clear();
    const surfaceBlockId = getDatabaseSurfaceBlockId(blockTypes);
    const tamanho = 24;
    for (let x = -tamanho; x < tamanho; x++) {
        for (let z = -tamanho; z < tamanho; z++) {
            world.set(`${x},0,${z}`, { x, y: 0, z, type: surfaceBlockId, protectedByZone: true });
        }
    }
    return { x: 0.5, y: 3, z: 0.5 };
}

function applyOfficialMap(world, blockTypes, payload) {
    if (!payload?.exists || !Array.isArray(payload.blocks)) return null;
    world.clear();
    for (const entry of payload.blocks) {
        if (!Array.isArray(entry) || entry.length !== 4) continue;
        const [x, y, z, dbId] = entry.map(Number);
        if (![x, y, z, dbId].every(Number.isFinite)) continue;
        const type = getRenderIdByDatabaseId(blockTypes, dbId);
        if (!type) continue;
        world.set(`${x},${y},${z}`, { x, y, z, type, protectedByZone: true });
    }
    return payload.spawn || { x: 0.5, y: 3, z: 0.5 };
}

async function fetchMap(url) {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Falha ao carregar mapa (${response.status})`);
    return response.json();
}

// JSON estático é a via rápida; a API é o fallback quando o arquivo ainda não existe.
export async function carregarMundoOficial(world, blockTypes) {
    let payload = null;
    try { payload = await fetchMap(WORLD_STATIC_URL); } catch { /* fallback */ }
    if (!payload || payload.exists !== true) {
        try { payload = await fetchMap(WORLD_API_URL); } catch { return { exists: false, spawn: null }; }
    }
    const spawn = applyOfficialMap(world, blockTypes, payload);
    return { exists: Boolean(spawn), spawn, updatedAt: payload.updated_at || null };
}

export function exportarMapaJSON(world, blockTypes) {
    const blocks = Array.from(world.values()).flatMap(block => {
        const dbId = blockTypes[block.type]?.dbId;
        return dbId ? [[block.x, block.y, block.z, dbId]] : [];
    });
    const blob = new Blob([JSON.stringify({ exists: true, slug: 'main', blocks }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'world_main.json'; a.click();
    URL.revokeObjectURL(url);
}
