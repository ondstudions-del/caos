// ============================================================================
// CAOS 3D SPATIAL AUDIO & ATMOSPHERIC SOUNDTRACK ENGINE — OND-S
// Loads local CC0 real recordings from 127.0.0.1/resources/audio/
// ============================================================================

export class CaosAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.ambGain = null;
    this.buffers = new Map();
    this.loops = {};
    this.unlocked = false;
    this.muted = false;
    this.musicVolume = 0.28;
    this.currentMusicTrack = null;
  }

  unlock() {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.88;
        this.master.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicVolume;
        this.musicGain.connect(this.master);

        this.ambGain = this.ctx.createGain();
        this.ambGain.gain.value = 0.72;
        this.ambGain.connect(this.master);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.unlocked = true;
      this.preloadEssentialAudio();
    } catch (_) {}
  }

  async loadBuffer(key, relPath) {
    if (!this.ctx || this.buffers.has(key)) return this.buffers.get(key);
    try {
      const resp = await fetch(`/resources/audio/${relPath}`);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      this.buffers.set(key, buf);
      return buf;
    } catch (_) {
      return null;
    }
  }

  async preloadEssentialAudio() {
    const manifest = [
      ['music_calm', 'music_world_fell_silent.ogg'],
      ['music_tension', 'music_outpost.ogg'],
      ['music_rain', 'music_dirty_rain.ogg'],
      ['music_drone', 'music_dark_drone.mp3'],
      ['ocean', 'amb_ocean_waves.ogg'],
      ['rain', 'amb_rain_heavy.ogg'],
      ['thunder', 'amb_rain_thunder.ogg'],
      ['night', 'amb_crickets_night.mp3'],
      ['fire', 'amb_campfire.wav'],
      ['wind', 'wind_loop.wav'],
      ['rifle', 'sfx_gunshot_rifle.mp3'],
      ['pistol', 'sfx_gunshot_pistol.mp3'],
      ['footstep', 'sfx_footsteps_real.ogg'],
      ['engine_start', 'sfx_engine_start.mp3'],
      ['engine_loop', 'sfx_engine_loop_real.wav'],
      ['explosion', 'explosion.wav'],
      ['door', 'door_creak.wav'],
      ['radio', 'radio_chirp.wav'],
      ['shotgun', 'shotgun_shot.wav'],
    ];
    for (const [k, f] of manifest) {
      this.loadBuffer(k, f);
    }
    setTimeout(() => this.startEnvironmentLoops(), 900);
  }

  _startLoop(name, bufKey, targetBus) {
    if (!this.ctx || this.loops[name]) return;
    const buf = this.buffers.get(bufKey);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(gain);
    gain.connect(targetBus);
    src.start(0);
    this.loops[name] = { src, gain };
  }

  startEnvironmentLoops() {
    if (!this.ctx) return;
    this._startLoop('ocean', 'ocean', this.ambGain);
    this._startLoop('rain', 'rain', this.ambGain);
    this._startLoop('night', 'night', this.ambGain);
    this._startLoop('wind', 'wind', this.ambGain);
    this._startLoop('fire', 'fire', this.ambGain);
    this._startLoop('engine', 'engine_loop', this.ambGain);

    // Pick music track
    if (!this.currentMusicTrack && (this.buffers.has('music_calm') || this.buffers.has('music_drone'))) {
      const trackKey = this.buffers.has('music_calm') ? 'music_calm' : 'music_drone';
      this._startLoop('music', trackKey, this.musicGain);
      if (this.loops.music) {
        this.loops.music.gain.gain.setTargetAtTime(0.45, this.ctx.currentTime, 1.5);
        this.currentMusicTrack = trackKey;
      }
    }
  }

  updateAtmosphere({ rainLevel, dayFactor, distToCoast, nearestFireDist, driving, speedMps, heightY }) {
    if (!this.ctx || !this.unlocked) return;
    this.startEnvironmentLoops();
    const now = this.ctx.currentTime;

    // Ocean surf rises near shoreline beaches / harbor
    if (this.loops.ocean) {
      const coastGain = Math.max(0, 1.0 - distToCoast / 280) * 0.55;
      this.loops.ocean.gain.gain.setTargetAtTime(coastGain, now, 0.5);
    }

    // Rain loop
    if (this.loops.rain) {
      this.loops.rain.gain.gain.setTargetAtTime(rainLevel * 0.62, now, 0.4);
    }

    // Wind rises on high Andean mountains or storms
    if (this.loops.wind) {
      const altWind = Math.max(0, (heightY - 22) / 70) * 0.45;
      const wGain = Math.min(0.65, 0.06 + altWind + rainLevel * 0.25);
      this.loops.wind.gain.gain.setTargetAtTime(wGain, now, 0.6);
    }

    // Crickets fade in on calm warm nights
    if (this.loops.night) {
      const nGain = Math.max(0, (1.0 - dayFactor * 1.6)) * (1.0 - rainLevel * 0.8) * 0.35;
      this.loops.night.gain.gain.setTargetAtTime(nGain, now, 0.8);
    }

    // Campfire crackling by proximity
    if (this.loops.fire) {
      const fGain = nearestFireDist < 26 ? Math.pow(1.0 - nearestFireDist / 26, 1.8) * 0.68 : 0.0001;
      this.loops.fire.gain.gain.setTargetAtTime(fGain, now, 0.2);
    }

    // Vehicle engine sound
    if (this.loops.engine) {
      const eGain = driving ? 0.36 : 0.0001;
      this.loops.engine.gain.gain.setTargetAtTime(eGain, now, 0.15);
      if (driving) {
        this.loops.engine.src.playbackRate.setTargetAtTime(0.85 + Math.min(1.4, speedMps / 22), now, 0.1);
      }
    }
  }

  playOneShot(key, volume = 0.7, pitchJitter = 0.06) {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const buf = this.buffers.get(key);
    if (!buf) {
      this._playFallbackTone(key, volume);
      return;
    }
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1.0 + (Math.random() - 0.5) * pitchJitter * 2;
      const g = this.ctx.createGain();
      g.gain.value = volume;
      src.connect(g);
      g.connect(this.master);
      src.start(0);
    } catch (_) {}
  }

  playThunder() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    if (this.buffers.has('thunder')) {
      const buf = this.buffers.get('thunder');
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.75;
      src.connect(g);
      g.connect(this.master);
      src.start(0, Math.random() * Math.max(0, buf.duration - 5), 4.5);
    } else {
      this._playFallbackTone('explosion', 0.45);
    }
  }

  _playFallbackTone(kind, vol) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    osc.type = kind.includes('radio') ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(kind.includes('shot') || kind === 'rifle' ? 140 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    g.gain.setValueAtTime(vol * 0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0.0 : 0.88, this.ctx.currentTime, 0.1);
    }
  }
}
