// entities.js - Gerenciador de Partículas e Itens Dropados
//Esse módulo gerencia o ciclo de vida, gravidade, colisão com o chão, quique (bounce), rotação e flutuação (efeito bobbing clássico do Minecraft) dos drops

export const particles = [];
export const drops = [];

// Cria uma explosão de pequenos fragmentos quando um bloco quebra
export function spawnBreakParticles(x, y, z, color) {
    for (let i = 0; i < 18; i++) {
        particles.push({
            x: x + 0.15 + Math.random() * 0.7,
            y: y + 0.15 + Math.random() * 0.7,
            z: z + 0.15 + Math.random() * 0.7,
            vx: (Math.random() - 0.5) * 4.5,
            vy: Math.random() * 3.5 + 1.5,
            vz: (Math.random() - 0.5) * 4.5,
            size: 0.08 + Math.random() * 0.06,
            color: color,
            life: 0.5 + Math.random() * 0.4 // Duração em segundos
        });
    }
}

// Cria a miniatura do bloco dropado no chão
export function spawnDrop(x, y, z, typeId, color) {
    drops.push({
        x: x + 0.5,
        y: y + 0.35,
        z: z + 0.5,
        vx: (Math.random() - 0.5) * 2.0,
        vy: 3.2, // Pulinho inicial para cima
        vz: (Math.random() - 0.5) * 2.0,
        typeId: typeId,
        color: color,
        rotY: Math.random() * Math.PI * 2,
        age: 0,
        onGround: false
    });
}

// Atualiza física de partículas e drops a cada frame
// Atualiza física de partículas e drops a cada frame
export function updateEntities(dt, getBlock, player, onCollect) {
    const GRAVITY = 18;
    const MAGNET_RADIUS = 1.6;   // Distância em que o item começa a ser atraído
    const COLLECT_RADIUS = 0.5;  // Meio bloco de distância para coletar

    // 1. Atualiza Partículas
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
        }

        p.vy -= GRAVITY * dt;
        const nextY = p.y + p.vy * dt;

        if (getBlock(Math.floor(p.x), Math.floor(nextY), Math.floor(p.z))) {
            p.vy = 0;
            p.vx *= 0.8;
            p.vz *= 0.8;
        } else {
            p.y = nextY;
        }

        p.x += p.vx * dt;
        p.z += p.vz * dt;
    }

    // Centro do corpo do jogador (na altura da cintura)
    const targetX = player.x;
    const targetY = player.y + 0.7;
    const targetZ = player.z;

    // 2. Atualiza Drops (Miniaturas)
    for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.age += dt;
        d.rotY += 1.8 * dt;

        if (d.age > 300) {
            drops.splice(i, 1);
            continue;
        }

        // Calcula distância 3D até o jogador
        const dx = targetX - d.x;
        const dy = targetY - d.y;
        const dz = targetZ - d.z;
        const dist = Math.hypot(dx, dy, dz);

        // Coleta quando estiver a meio bloco (0.5) após um breve delay inicial (0.45s)
        if (d.age > 0.45 && dist <= COLLECT_RADIUS) {
            const coletou = onCollect(d.typeId);
            if (coletou) {
                drops.splice(i, 1);
                continue;
            }
        }

        // Atração magnética suave quando entra no raio de ímã
        if (d.age > 0.45 && dist <= MAGNET_RADIUS && dist > 0.001) {
            const pullSpeed = 9.5 * dt;
            d.x += (dx / dist) * pullSpeed;
            d.y += (dy / dist) * pullSpeed;
            d.z += (dz / dist) * pullSpeed;
            continue; // Ignora gravidade enquanto voa até o player
        }

        // Física normal no chão (quando longe do player)
        d.vy -= GRAVITY * dt;
        const nextY = d.y + d.vy * dt;
        const halfSize = 0.14;

        if (d.vy < 0 && getBlock(Math.floor(d.x), Math.floor(nextY - halfSize), Math.floor(d.z))) {
            d.vy = 0;
            d.vx *= 0.75;
            d.vz *= 0.75;
            d.onGround = true;
        } else {
            d.y = nextY;
            d.onGround = false;
        }

        if (!getBlock(Math.floor(d.x + d.vx * dt), Math.floor(d.y), Math.floor(d.z))) {
            d.x += d.vx * dt;
        } else {
            d.vx = 0;
        }

        if (!getBlock(Math.floor(d.x), Math.floor(d.y), Math.floor(d.z + d.vz * dt))) {
            d.z += d.vz * dt;
        } else {
            d.vz = 0;
        }
    }
}
