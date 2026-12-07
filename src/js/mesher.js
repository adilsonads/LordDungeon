// Malhas por chunk: posição(3), normal(3), cor(3), AO, especular, UV(2), usa-textura.
export const CHUNK_SIZE = 8;
const STRIDE = 14;
const FACES = [
    { dir:[0,0,1], axes:[0,1], verts:[[0,0,1],[1,0,1],[1,1,1],[0,0,1],[1,1,1],[0,1,1]] },
    { dir:[0,0,-1], axes:[0,1], verts:[[1,0,0],[0,0,0],[0,1,0],[1,0,0],[0,1,0],[1,1,0]] },
    { dir:[0,1,0], axes:[0,2], verts:[[0,1,1],[1,1,1],[1,1,0],[0,1,1],[1,1,0],[0,1,0]] },
    { dir:[0,-1,0], axes:[0,2], verts:[[0,0,0],[1,0,0],[1,0,1],[0,0,0],[1,0,1],[0,0,1]] },
    { dir:[1,0,0], axes:[2,1], verts:[[1,0,1],[1,0,0],[1,1,0],[1,0,1],[1,1,0],[1,1,1]] },
    { dir:[-1,0,0], axes:[2,1], verts:[[0,0,0],[0,0,1],[0,1,1],[0,0,0],[0,1,1],[0,1,0]] }
];

function isTerrainCube(def) {
    return !def.isCustomVoxel || def.categoria === 'bloco' || def.categoria === 'minerio';
}
function materialSpecular(def) {
    if (typeof def.specular === 'number') return def.specular;
    return def.categoria === 'minerio' ? 0.24 : (isTerrainCube(def) ? 0.035 : 0.14);
}
function push(data, x,y,z, normal,color,ao,specular,u=0,v=0,hasTex=0) {
    data.push(x,y,z, normal[0],normal[1],normal[2], color[0],color[1],color[2], ao,specular,u,v,hasTex);
}
function atlasRect(def, faceIndex) {
    if (faceIndex === 2) return def.atlasTop;
    if (faceIndex === 3) return def.atlasBase;
    return def.atlasSide;
}
function isOpaque(getBlock, blockTypes, assetCache, x,y,z) {
    const block = getBlock(x,y,z);
    if (!block) return false;
    const def = blockTypes[block.type];
    return Boolean(def && (isTerrainCube(def) || assetCache.get(def.id)?.isFullOpaqueBlock));
}
function vertexAo(getBlock, blockTypes, assetCache, wx,wy,wz,face,vertex) {
    const [a,b] = face.axes, sa = vertex[a] === 0 ? -1 : 1, sb = vertex[b] === 0 ? -1 : 1;
    const base=[wx+face.dir[0],wy+face.dir[1],wz+face.dir[2]], oa=[0,0,0], ob=[0,0,0];
    oa[a]=sa; ob[b]=sb;
    const s1=isOpaque(getBlock,blockTypes,assetCache,base[0]+oa[0],base[1]+oa[1],base[2]+oa[2]);
    const s2=isOpaque(getBlock,blockTypes,assetCache,base[0]+ob[0],base[1]+ob[1],base[2]+ob[2]);
    const c=isOpaque(getBlock,blockTypes,assetCache,base[0]+oa[0]+ob[0],base[1]+oa[1]+ob[1],base[2]+oa[2]+ob[2]);
    return (s1 && s2 ? 0 : 3-Number(s1)-Number(s2)-Number(c))/3;
}

// Cache somente para categorias que realmente precisam de micro-voxels.
function buildMicroTemplate(def) {
    const occupied=new Set(def.voxels.map(v=>`${v.x},${v.y},${v.z}`));
    const groups=[[],[],[],[],[],[],[]], scale=1/16, specular=materialSpecular(def);
    for(const voxel of def.voxels) for(let i=0;i<FACES.length;i++) {
        const face=FACES[i], nx=voxel.x+face.dir[0], ny=voxel.y+face.dir[1], nz=voxel.z+face.dir[2];
        if(occupied.has(`${nx},${ny},${nz}`)) continue;
        const edge=(face.dir[0]===1&&voxel.x===15)||(face.dir[0]===-1&&voxel.x===0)||(face.dir[1]===1&&voxel.y===15)||(face.dir[1]===-1&&voxel.y===0)||(face.dir[2]===1&&voxel.z===15)||(face.dir[2]===-1&&voxel.z===0);
        const target=groups[edge?i+1:0];
        for(const v of face.verts) push(target,(voxel.x+v[0])*scale,(voxel.y+v[1])*scale,(voxel.z+v[2])*scale,face.dir,voxel.cor,0.78,specular);
    }
    return { inside:new Float32Array(groups[0]), edges:groups.slice(1).map(group=>new Float32Array(group)), isFullOpaqueBlock:occupied.size===4096 };
}
export function createAssetGeometryCache(blockTypes) {
    const cache=new Map();
    for(const def of Object.values(blockTypes)) {
        if(def.isCustomVoxel && !isTerrainCube(def) && Array.isArray(def.voxels)) cache.set(def.id,buildMicroTemplate(def));
    }
    return cache;
}
function chunkBlocks(world,cx,cz) {
    const minX=cx*CHUNK_SIZE,minZ=cz*CHUNK_SIZE,maxX=minX+CHUNK_SIZE,maxZ=minZ+CHUNK_SIZE,result=[];
    for(const block of world.values()) if(block&&block.x>=minX&&block.x<maxX&&block.z>=minZ&&block.z<maxZ) result.push(block);
    return result;
}
function microCount(template,opaque) {
    let count=template.inside.length/STRIDE;
    for(let i=0;i<6;i++) if(!opaque[i]) count+=template.edges[i].length/STRIDE;
    return count;
}
function copyMicro(target,offset,source,x,y,z) {
    for(let i=0;i<source.length;i+=STRIDE) {
        target[offset++]=source[i]+x; target[offset++]=source[i+1]+y; target[offset++]=source[i+2]+z;
        for(let j=3;j<STRIDE;j++) target[offset++]=source[i+j];
    }
    return offset;
}
function cubeCount(block,opaque) {
    let faces=0;
    for(let i=0;i<6;i++) if(!opaque[i] && !(block.y===0 && i===3)) faces++;
    return faces*6;
}

// Duas passagens e Float32Array de tamanho exato: nenhum crescimento dinâmico por chunk.
export function buildChunkMesh(world,getBlock,blockTypes,assetCache,cx,cz) {
    const descriptors=[], blocks=chunkBlocks(world,cx,cz); let vertices=0;
    for(const block of blocks) {
        const def=blockTypes[block.type]; if(!def) continue;
        const opaque=FACES.map(face=>isOpaque(getBlock,blockTypes,assetCache,block.x+face.dir[0],block.y+face.dir[1],block.z+face.dir[2]));
        if(opaque.every(Boolean)) continue;
        const template=!isTerrainCube(def)?assetCache.get(def.id):null;
        const count=template?microCount(template,opaque):cubeCount(block,opaque);
        if(count){ descriptors.push({block,def,opaque,template}); vertices+=count; }
    }
    const data=new Float32Array(vertices*STRIDE); let offset=0;
    for(const entry of descriptors) {
        const {block,def,opaque,template}=entry;
        if(template) {
            offset=copyMicro(data,offset,template.inside,block.x,block.y,block.z);
            for(let i=0;i<6;i++) if(!opaque[i]) offset=copyMicro(data,offset,template.edges[i],block.x,block.y,block.z);
            continue;
        }
        const specular=materialSpecular(def);
        for(let i=0;i<6;i++) {
            if(opaque[i] || (block.y===0&&i===3)) continue;
            const face=FACES[i], rect=atlasRect(def,i), hasTex=rect?1:0;
            for(const v of face.verts) {
                const uBase=v[face.axes[0]];
                // Canvas 2D e WebGL possuem origem vertical oposta. Nas
                // laterais, y=1 do bloco precisa amostrar o topo da imagem.
                const vBase=(i === 0 || i === 1 || i === 4 || i === 5)
                    ? 1 - v[face.axes[1]]
                    : v[face.axes[1]];
                const u=rect?rect.u0+(rect.u1-rect.u0)*uBase:0, uvV=rect?rect.v0+(rect.v1-rect.v0)*vBase:0;
                data[offset++]=block.x+v[0]; data[offset++]=block.y+v[1]; data[offset++]=block.z+v[2];
                data[offset++]=face.dir[0]; data[offset++]=face.dir[1]; data[offset++]=face.dir[2];
                data[offset++]=def.cor[0]; data[offset++]=def.cor[1]; data[offset++]=def.cor[2];
                data[offset++]=vertexAo(getBlock,blockTypes,assetCache,block.x,block.y,block.z,face,v);
                data[offset++]=specular; data[offset++]=u; data[offset++]=uvV; data[offset++]=hasTex;
            }
        }
    }
    return data;
}
