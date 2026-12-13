/**
 * @fileoverview Sintetizador de audio procedural via Web Audio API.
 * Gera todos os efeitos sonoros em tempo real (disparos, hitmarkers, recarga e
 * clique de pente vazio) sem depender de arquivos externos (.mp3/.wav).
 */

/**
 * Motor de audio singleton baseado em Web Audio API.
 * @namespace AudioEngine
 */
const AudioEngine = {
    /** @type {AudioContext|null} */
    ctx: null,

    /** @type {AudioBuffer|null} Buffer pre-computado de ruido branco com decaimento exponencial. */
    shootBuffer: null,

    /**
     * Inicializa o contexto de audio (deve ser chamado apos interacao do usuario)
     * e pre-gera o buffer de ruido branco para disparos.
     */
    init() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;

            this.ctx = new AudioCtx();
            const bufferSize = Math.floor(this.ctx.sampleRate * 0.12);
            this.shootBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
            const data = this.shootBuffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.025));
            }
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    },

    /**
     * Sintetiza o som de disparo combinando ruido filtrado (estampido) e oscilador grave (impacto).
     * @param {number} [volume=0.35] - Ganho inicial (0.0 a 1.0).
     * @param {number} [pitchMult=1.0] - Multiplicador de frequencia para diferenciar armas ou bots.
     */
    playShoot(volume = 0.35, pitchMult = 1.0) {
        if (!this.ctx || !this.shootBuffer) return;
        const now = this.ctx.currentTime;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.shootBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2200 * pitchMult, now);
        filter.frequency.exponentialRampToValueAtTime(300, now + 0.11);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(now);

        const osc = this.ctx.createOscillator();
        const oscGain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160 * pitchMult, now);
        osc.frequency.exponentialRampToValueAtTime(40, now + 0.08);
        oscGain.gain.setValueAtTime(volume * 0.85, now);
        oscGain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);

        osc.connect(oscGain);
        oscGain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
    },

    /**
     * Toca o feedback sonoro de acerto (hitmarker) diferenciado para tiro no corpo ou na cabeca.
     * @param {boolean} [isHeadshot=false] - Se `true`, emite tom agudo metalico de headshot.
     */
    playHit(isHeadshot = false) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = isHeadshot ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(isHeadshot ? 1450 : 520, now);
        osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 880 : 180, now + 0.09);
        gain.gain.setValueAtTime(isHeadshot ? 0.25 : 0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.09);
    },

    /**
     * Toca o clique seco metalico quando o jogador tenta atirar sem municao no pente.
     */
    playEmpty() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(900, now);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.03);
    },

    /**
     * Toca dois pulsos tonais simulando a extracao e o encaixe do carregador.
     */
    playReload() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const offsets = [0, 0.45];
        offsets.forEach((offset, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(idx === 0 ? 420 : 620, now + offset);
            gain.gain.setValueAtTime(0.12, now + offset);
            gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + offset);
            osc.stop(now + offset + 0.07);
        });
    },

    /**
     * Toca um pulso de alerta grave quando o jogador sofre dano.
     */
    playHurt() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.14);
    },

    /**
     * Sintetiza som de passo tatico (jogador/soldado) ou pesado (monstro/zumbi).
     * @param {number} [volume=0.12] - Volume do passo (0.0 a 1.0).
     * @param {boolean} [isHeavy=false] - Se `true`, gera timbre mais grave e pesado.
     */
    playFootstep(volume = 0.12, isHeavy = false) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        if (this.shootBuffer) {
            const noise = this.ctx.createBufferSource();
            const filter = this.ctx.createBiquadFilter();
            const noiseGain = this.ctx.createGain();
            noise.buffer = this.shootBuffer;
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(isHeavy ? 420 : 900, now);
            noiseGain.gain.setValueAtTime(Math.max(0.003, volume * (isHeavy ? 0.75 : 0.45)), now);
            noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
            noise.connect(filter);
            filter.connect(noiseGain);
            noiseGain.connect(this.ctx.destination);
            noise.start(now);
            noise.stop(now + 0.06);
        }
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = isHeavy ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(isHeavy ? 95 : 155, now);
        osc.frequency.exponentialRampToValueAtTime(isHeavy ? 38 : 65, now + 0.065);
        gain.gain.setValueAtTime(Math.max(0.005, volume), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.07);
    }
};
