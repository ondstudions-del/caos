// ============================================================================
// CAOS 3D SPATIAL AUDIO, MUSIC MOOD & SFX ENGINE — OND-S
// Loads ALL 9 Music Moods & 16 SFX Categories locally from 127.0.0.1/resources/audio/
// Zero external network requests during gameplay.
// ============================================================================

export class CaosAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.ambGain = null;
    this.sfxGain = null;
    this.buffers = new Map();
    this.loadingPromises = new Map();
    this.loops = {};
    this.unlocked = false;
    this.muted = false;
    this.musicVolume = 0.30;
    this.currentMusicMood = null;
    this.lastBreathMs = 0;
    this.lastPlayMs = {};
  }

  unlock() {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -14;
        this.limiter.knee.value = 12;
        this.limiter.ratio.value = 4;
        this.limiter.attack.value = 0.004;
        this.limiter.release.value = 0.22;
        this.master.connect(this.limiter);
        this.limiter.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicVolume;
        this.musicGain.connect(this.master);

        this.ambGain = this.ctx.createGain();
        this.ambGain.gain.value = 0.72;
        this.ambGain.connect(this.master);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.85;
        this.sfxGain.connect(this.master);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.unlocked = true;
      this.preloadCoreAudio();
    } catch (_) {}
  }

  async loadBuffer(key, relPath) {
    if (!this.ctx) return null;
    if (this.buffers.has(key)) return this.buffers.get(key);
    if (this.loadingPromises.has(key)) return this.loadingPromises.get(key);

    const p = (async () => {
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
    })();
    this.loadingPromises.set(key, p);
    return p;
  }

  // Complete Audio Manifest Map (9 Music Moods + 16 SFX Categories)
  static FILE_MAP = {
    // 9 Music Tracks
    music_menu: 'music_menu_theme.mp3',
    music_ambient: 'music_world_fell_silent.ogg',
    music_exploration: 'music_exploration.mp3',
    music_suspense: 'music_suspense.mp3',
    music_combat: 'music_combat.ogg',
    music_cinematic: 'music_cinematic.mp3',
    music_chase: 'music_chase.mp3',
    music_victory: 'music_victory.mp3',
    music_defeat: 'music_defeat.wav',
    music_rain: 'music_dirty_rain.ogg',
    music_tension: 'music_outpost.ogg',
    music_drone: 'music_dark_drone.mp3',

    // Ambient Loops
    ocean: 'amb_ocean_waves.ogg',
    rain: 'amb_rain_heavy.ogg',
    thunder: 'amb_rain_thunder.ogg',
    night: 'amb_crickets_night.mp3',
    fire: 'amb_campfire.wav',
    wind: 'wind_loop.wav',
    birds: 'sfx_birds_day.ogg',
    engine_loop: 'sfx_engine_loop_real.wav',
    moto_engine: 'sfx_moto_engine.ogg',

    // Action SFX
    footstep: 'sfx_footsteps_real.ogg',
    rifle: 'sfx_gunshot_rifle.mp3',
    pistol: 'sfx_gunshot_pistol.mp3',
    shotgun: 'shotgun_shot.wav',
    reload: 'sfx_gun_reload.mp3',
    reload_rifle: 'sfx_rifle_reload.mp3',
    explosion: 'explosion.wav',
    engine_start: 'sfx_engine_start.mp3',
    skid: 'sfx_tire_skid.ogg',
    car_impact: 'sfx_car_impact.ogg',
    door: 'door_creak.wav',
    glass: 'sfx_glass_break.wav',
    wolf: 'sfx_wolf_growl.mp3',
    breath: 'sfx_breathing.mp3',
    voice_male: 'sfx_voice_male_pain.wav',
    voice_female: 'sfx_voice_female_pain.ogg',
    punch: 'sfx_melee_punch.ogg',
    radio: 'radio_chirp.wav',
    ui_click: 'sfx_ui_click.wav',
    ui_hover: 'sfx_ui_hover.wav',
    ui_equip: 'sfx_ui_equip.wav',
  };

  // Several CC0 sources are multi-take recordings; each playback must use a single take.
  // Offsets come from ffmpeg silencedetect on the bundled files.
  static SLICES = {
    footstep: { offsets: [0.44, 1.46, 2.50, 3.53], dur: 0.34, minGapMs: 190, lowpassHz: 6200 },
    punch: { offsets: [0.50, 1.50, 2.50, 3.50, 4.50], dur: 0.36, minGapMs: 260, lowpassHz: 7000 },
    breath: { offsets: [0.0, 2.3, 4.6, 6.9], dur: 2.1, minGapMs: 3500 },
    voice_male: { offsets: [0.50, 3.96, 6.94, 8.35, 10.0, 14.46, 17.44, 20.34, 23.88, 27.58], dur: 1.05, minGapMs: 700 },
    voice_female: { offsets: [0.35, 2.11, 3.73, 4.93, 7.34, 9.33, 11.70], dur: 0.95, minGapMs: 700 },
    skid: { offsets: [0.0], dur: 1.5, minGapMs: 900 },
  };

  async preloadCoreAudio() {
    // Load lightweight essential SFX & ambient first (progressive memory footprint)
    const immediate = [
      'footstep', 'rifle', 'pistol', 'shotgun', 'reload', 'reload_rifle',
      'door', 'glass', 'skid', 'car_impact', 'punch', 'ui_click', 'ui_equip',
      'ocean', 'rain', 'thunder', 'wind', 'fire', 'birds', 'night', 'wolf',
      'engine_start', 'engine_loop', 'music_menu', 'music_ambient',
    ];
    await Promise.all(immediate.map((k) => this.loadBuffer(k, CaosAudioEngine.FILE_MAP[k])));
    this.startEnvironmentLoops();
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
    this._startLoop('birds', 'birds', this.ambGain);
    this._startLoop('wind', 'wind', this.ambGain);
    this._startLoop('fire', 'fire', this.ambGain);
    this._startLoop('engine', 'engine_loop', this.ambGain);

    if (!this.currentMusicMood) {
      this.setMusicMood('ambient');
    }
  }

  async setMusicMood(moodKey) {
    if (!this.ctx || !this.unlocked || this.currentMusicMood === moodKey) return;
    const mapKey = `music_${moodKey}`;
    const fname = CaosAudioEngine.FILE_MAP[mapKey] || CaosAudioEngine.FILE_MAP.music_ambient;
    const buf = await this.loadBuffer(mapKey, fname);
    if (!buf) return;

    this.currentMusicMood = moodKey;
    const now = this.ctx.currentTime;
    if (this.loops.music) {
      const old = this.loops.music;
      old.gain.gain.setTargetAtTime(0.0001, now, 0.8);
      setTimeout(() => { try { old.src.stop(); } catch (_) {} }, 2500);
      delete this.loops.music;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = (moodKey !== 'victory' && moodKey !== 'defeat');
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(gain);
    gain.connect(this.musicGain);
    src.start(0);
    gain.gain.setTargetAtTime(0.45, now, 1.4);
    this.loops.music = { src, gain };
  }

  updateAtmosphere({ rainLevel, dayFactor, distToCoast, nearestFireDist, driving, speedMps, heightY, sprinting, inCombat, mode }) {
    if (!this.ctx || !this.unlocked) return;
    this.startEnvironmentLoops();
    const now = this.ctx.currentTime;

    if (this.loops.ocean) {
      const coastGain = Math.max(0, 1.0 - distToCoast / 280) * 0.55;
      this.loops.ocean.gain.gain.setTargetAtTime(coastGain, now, 0.5);
    }
    if (this.loops.rain) {
      this.loops.rain.gain.gain.setTargetAtTime(rainLevel * 0.62, now, 0.4);
    }
    if (this.loops.wind) {
      const altWind = Math.max(0, (heightY - 22) / 70) * 0.45;
      const wGain = Math.min(0.65, 0.06 + altWind + rainLevel * 0.25);
      this.loops.wind.gain.gain.setTargetAtTime(wGain, now, 0.6);
    }
    if (this.loops.night) {
      const nGain = Math.max(0, 1.0 - dayFactor * 1.6) * (1.0 - rainLevel * 0.8) * 0.35;
      this.loops.night.gain.gain.setTargetAtTime(nGain, now, 0.8);
    }
    if (this.loops.birds) {
      const bGain = Math.max(0, dayFactor - 0.3) * (1.0 - rainLevel * 0.9) * (heightY < 45 ? 0.26 : 0.04);
      this.loops.birds.gain.gain.setTargetAtTime(bGain, now, 1.0);
    }
    if (this.loops.fire) {
      const fGain = nearestFireDist < 26 ? Math.pow(1.0 - nearestFireDist / 26, 1.8) * 0.68 : 0.0001;
      this.loops.fire.gain.gain.setTargetAtTime(fGain, now, 0.2);
    }
    if (this.loops.engine) {
      const eGain = driving ? 0.36 : 0.0001;
      this.loops.engine.gain.gain.setTargetAtTime(eGain, now, 0.15);
      if (driving) {
        this.loops.engine.src.playbackRate.setTargetAtTime(0.85 + Math.min(1.4, speedMps / 22), now, 0.1);
      }
    }

    // Dynamic Music Director
    if (mode === 'preview') {
      this.setMusicMood('menu');
    } else if (inCombat) {
      this.setMusicMood('combat');
    } else if (driving && speedMps > 16) {
      this.setMusicMood('chase');
    } else if (rainLevel > 0.6 || dayFactor < 0.22) {
      this.setMusicMood('suspense');
    } else {
      this.setMusicMood('exploration');
    }

    // Periodic heavy breathing while sprinting
    const msNow = performance.now();
    if (sprinting && msNow - this.lastBreathMs > 4200) {
      this.lastBreathMs = msNow;
      this.playOneShot('breath', 0.28, 0.04);
    }
  }

  async playOneShot(key, volume = 0.7, pitchJitter = 0.06) {
    if (!this.ctx || !this.unlocked || this.muted) return;
    let buf = this.buffers.get(key);
    if (!buf && CaosAudioEngine.FILE_MAP[key]) {
      buf = await this.loadBuffer(key, CaosAudioEngine.FILE_MAP[key]);
    }
    if (!buf) return;
    const slice = CaosAudioEngine.SLICES[key];
    if (slice) {
      const msNow = performance.now();
      if (msNow - (this.lastPlayMs[key] || 0) < slice.minGapMs) return;
      this.lastPlayMs[key] = msNow;
    }
    try {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1.0 + (Math.random() - 0.5) * pitchJitter * 2;
      const g = this.ctx.createGain();
      let tail = g;
      if (slice?.lowpassHz) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = slice.lowpassHz;
        g.connect(lp);
        tail = lp;
      }
      src.connect(g);
      tail.connect(this.sfxGain || this.master);
      if (slice) {
        const valid = slice.offsets.filter((o) => o + 0.05 < buf.duration);
        const offset = valid.length ? valid[Math.floor(Math.random() * valid.length)] : 0;
        const dur = Math.min(slice.dur, buf.duration - offset);
        const fade = Math.min(0.08, dur * 0.3);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(volume, t + 0.006);
        g.gain.setValueAtTime(volume, t + Math.max(0.01, dur - fade));
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        src.start(t, offset, dur + 0.01);
      } else {
        g.gain.value = volume;
        src.start(t);
      }
    } catch (_) {}
  }

  playThunder() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const buf = this.buffers.get('thunder');
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.78;
      src.connect(g);
      g.connect(this.master);
      src.start(0, Math.random() * Math.max(0, buf.duration - 5), 4.5);
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0.0 : 0.9, this.ctx.currentTime, 0.1);
    }
  }
}
