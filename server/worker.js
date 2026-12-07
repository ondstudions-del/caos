// CAOS — Servidor Global Persistente Multijugador (Cloudflare Workers + D1)
// Desarrollado por OND-S | Universo único compartido, CERO NPCs, CERO Zombis.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function err(message, status = 400) {
  return json({ ok: false, error: message }, status);
}

async function sha256Hex(input) {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomId(prefix = 'id') {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `${prefix}_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

function calculateAge(birthDateStr) {
  const dob = new Date(birthDateStr + 'T00:00:00Z');
  if (Number.isNaN(dob.getTime())) return -1;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

const SPAWN_POINTS = [
  { x: -18, y: 0, z: 24, region: 'ciudad_capital' },
  { x: 42, y: 0, z: -36, region: 'ciudad_capital' },
  { x: -640, y: 0, z: -610, region: 'puerto_caribe' },
  { x: 520, y: 8, z: -210, region: 'comuna_mirador' },
  { x: 655, y: 18, z: 640, region: 'cordillera_paramo' },
  { x: -555, y: 0, z: 540, region: 'llanos_orientales' },
  { x: 55, y: 0, z: -755, region: 'desierto_medanos' },
];

function computeDynamicWorld(nowMs) {
  // 1 full in-game day = 36 real minutes (2,160,000 ms) so players feel rich day/night transitions
  const dayCycleMs = 36 * 60 * 1000;
  const dayProgress = (nowMs % dayCycleMs) / dayCycleMs; // 0..1
  const hourFloat = dayProgress * 24;
  const hour = Math.floor(hourFloat);
  const minute = Math.floor((hourFloat - hour) * 60);

  // Weather & global crisis cycle every 12 minutes deterministic across all players globally
  const epochSlot = Math.floor(nowMs / (12 * 60 * 1000));
  const weathers = ['despejado', 'lluvia', 'tormenta', 'niebla', 'sequia', 'lluvia'];
  const weather = weathers[epochSlot % weathers.length];

  const eventsCatalog = [
    {
      id: 'apagon_nacional',
      title: 'APAGÓN ELÉCTRICO GENERAL',
      description: 'Colapso total de la red eléctrica en Nueva Santa Fe y Lomas del Mirador. Oscuridad profunda e interferencia parcial de antenas.',
      blackout: true,
      floodLevel: 0,
      droughtFactor: 1.0,
      fireZone: null,
      foodScarcity: 1.15,
      waterFuelScarcity: 1.2,
      dangerRegion: 'ciudad_capital',
    },
    {
      id: 'inundacion_costera',
      title: 'INUNDACIÓN EN PUERTO BOLÍVAR Y SABANA',
      description: 'Tormentas tropicales desbordaron el drenaje colapsado. Zonas bajas anegadas y mayor riesgo de hipotermia e infección.',
      blackout: false,
      floodLevel: 1.35,
      droughtFactor: 0.9,
      fireZone: null,
      foodScarcity: 1.25,
      waterFuelScarcity: 1.1,
      dangerRegion: 'puerto_caribe',
    },
    {
      id: 'sequia_severa',
      title: 'OLA DE SEQUÍA Y DESABASTECIMIENTO HÍDRICO',
      description: 'Temperaturas extremas y acueductos secos. El consumo de hidratación aumenta un 40% y escasea el agua potable y el combustible.',
      blackout: false,
      floodLevel: 0,
      droughtFactor: 1.4,
      fireZone: { region: 'llanos_orientales', x: -530, z: 520, radius: 85 },
      foodScarcity: 1.3,
      waterFuelScarcity: 1.55,
      dangerRegion: 'desierto_medanos',
    },
    {
      id: 'incendio_industrial',
      title: 'INCENDIO EN ZONA INDUSTRIAL Y OLEODUCTO',
      description: 'Fuga de hidrocarburos desató incendios activos. Humo tóxico, calor extremo y escasez crítica de gasolina en todo el país.',
      blackout: false,
      floodLevel: 0,
      droughtFactor: 1.2,
      fireZone: { region: 'ciudad_capital', x: 75, z: -65, radius: 70 },
      foodScarcity: 1.1,
      waterFuelScarcity: 1.65,
      dangerRegion: 'comuna_mirador',
    },
    {
      id: 'territorio_disputado_frontera',
      title: 'DISPUTA POR EL PASO FRONTERIZO LA CUMBRE',
      description: 'Contenedores médicos y armamento militar abandonado detectados en el antiguo puesto fronterizo andino. Alta hostilidad entre supervivientes.',
      blackout: false,
      floodLevel: 0,
      droughtFactor: 1.0,
      fireZone: null,
      foodScarcity: 1.35,
      waterFuelScarcity: 1.3,
      dangerRegion: 'cordillera_paramo',
    },
  ];

  const activeCrisis = eventsCatalog[epochSlot % eventsCatalog.length];
  const isNight = hour < 6 || hour >= 19;

  return {
    serverTimeMs: nowMs,
    clock: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    hourFloat: Number(hourFloat.toFixed(2)),
    isNight,
    weather: activeCrisis.id === 'inundacion_costera' ? 'tormenta' : activeCrisis.id === 'sequia_severa' ? 'sequia' : weather,
    activeEvent: activeCrisis,
    deteriorationRatePerHour: 1.5,
  };
}

let seededInIsolate = false;

async function ensureWorldSeeded(db) {
  if (seededInIsolate) return;
  const countRow = await db.prepare('SELECT COUNT(*) as c FROM world_vehicles').first();
  if (countRow && countRow.c > 0) {
    seededInIsolate = true;
    return;
  }
  const now = Date.now();
  const initialVehicles = [
    ['veh_01', 'veh_city_car', 'car', 'Automóvil Compacto (Centro)', 14, 0, 18, 0.4, 6.5, 42, 84],
    ['veh_02', 'veh_saloon_car', 'car', 'Sedán Oxidado (Av. Libertador)', -34, 0, -22, 1.8, 0.0, 48, 71],
    ['veh_03', 'veh_suv_4x4', 'truck', 'Camioneta 4x4 (Hospital Central)', 58, 0, 34, -0.9, 9.0, 65, 88],
    ['veh_04', 'veh_pickup_truck', 'truck', 'Pickup Llanera (Gasolinera)', -545, 0, 525, 0.2, 4.0, 70, 79],
    ['veh_05', 'veh_motorcycle_street', 'motorcycle', 'Moto Urbana 250cc (Mirador)', 505, 8, -198, 2.3, 3.2, 16, 90],
    ['veh_06', 'veh_motorcycle_adv', 'motorcycle', 'Moto Enduro (Paso Andino)', 648, 18, 625, -1.2, 2.0, 20, 82],
    ['veh_07', 'veh_bicycle', 'bicycle', 'Bicicleta de Reparto (Universidad)', -24, 0, 48, 0.8, 0.0, 0, 95],
    ['veh_08', 'veh_bicycle', 'bicycle', 'Bicicleta Costera (Puerto Bolívar)', -652, 0, -622, -0.4, 0.0, 0, 92],
    ['veh_09', 'veh_pickup_truck', 'truck', 'Camioneta Fronteriza (Dunas)', 48, 0, -740, 1.1, 5.5, 70, 76],
  ];
  const stmts = initialVehicles.map((v) =>
    db
      .prepare(
        'INSERT OR IGNORE INTO world_vehicles (id, model_id, vehicle_type, name, x, y, z, yaw, fuel_liters, max_fuel, health, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], now)
  );

  const initialProperties = [
    ['prop_hosp_wing', 'Antiguo Pabellón Médico San Juan', 'ciudad_capital', 'building', 64, 0, 42, 18, 68],
    ['prop_bank_branch', 'Sucursal Banco Nacional Saqueado', 'ciudad_capital', 'building', -48, 0, -38, 16, 75],
    ['prop_hill_house_1', 'Casa de Ladrillo Lomas del Mirador #14', 'comuna_mirador', 'house', 532, 8, -218, 12, 64],
    ['prop_port_warehouse', 'Galpón Aduanero Puerto Bolívar', 'puerto_caribe', 'warehouse', -668, 0, -635, 20, 61],
    ['prop_llanos_finca', 'Hato Abandonado El Samán', 'llanos_orientales', 'ranch', -572, 0, 558, 22, 70],
    ['prop_andes_outpost', 'Refugio de Piedra La Cumbre', 'cordillera_paramo', 'bunker', 672, 18, 652, 15, 78],
  ];
  for (const p of initialProperties) {
    stmts.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO world_properties (id, title, region_id, property_type, x, y, z, radius, integrity, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], now)
    );
  }
  await db.batch(stmts);
  seededInIsolate = true;
}

async function getAuthAccount(request, db) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  return await db.prepare('SELECT * FROM accounts WHERE session_token = ?').bind(token).first();
}

function generatePhoneNumber() {
  const prefixes = ['0414', '0424', '0412', '310', '315', '320'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const num = Math.floor(1000000 + Math.random() * 8999999);
  return `${p}-${num}`;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const db = env.DB;

    try {
      await ensureWorldSeeded(db);
      const now = Date.now();

      if (path === '/' || path === '/api/health') {
        const onlineCount = await db
          .prepare('SELECT COUNT(*) as c FROM characters WHERE is_online = 1 AND last_seen_ms > ?')
          .bind(now - 20000)
          .first();
        return json({
          ok: true,
          game: 'CAOS',
          developer: 'OND-S',
          universe: 'Global Persistent Shared Server',
          zeroNpcs: true,
          zeroZombies: true,
          onlinePlayers: onlineCount?.c || 0,
          world: computeDynamicWorld(now),
        });
      }

      // ======================== 1. CUENTAS Y EDAD >= 16 ========================
      if (path === '/api/auth/register' && request.method === 'POST') {
        const body = await request.json();
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const birthDate = String(body.birthDate || '').trim();
        const password = String(body.password || '');

        if (name.length < 3 || name.length > 24) {
          return err('El nombre de superviviente debe tener entre 3 y 24 caracteres.');
        }
        if (!email.includes('@') || !email.includes('.')) {
          return err('Ingresa un correo electrónico válido.');
        }
        if (password.length < 6) {
          return err('La contraseña debe tener al menos 6 caracteres.');
        }
        const age = calculateAge(birthDate);
        if (age < 0) {
          return err('Fecha de nacimiento inválida (usa formato AAAA-MM-DD).');
        }
        if (age < 16) {
          return err('Acceso denegado: Debes tener al menos 16 años cumplidos para jugar CAOS.');
        }

        const exists = await db
          .prepare('SELECT id FROM accounts WHERE lower(email) = ? OR lower(name) = ?')
          .bind(email, name.toLowerCase())
          .first();
        if (exists) {
          return err('Ya existe una cuenta registrada con ese correo o nombre de superviviente.');
        }

        const id = randomId('acc');
        const salt = randomId('salt');
        const passwordHash = await sha256Hex(`${salt}:${password}`);
        const token = randomId('tok') + randomId('');
        const phone = generatePhoneNumber();

        await db
          .prepare(
            `INSERT INTO accounts (id, name, email, birth_date, password_hash, password_salt, session_token, phone_number, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(id, name, email, birthDate, passwordHash, salt, token, phone, now)
          .run();

        // Start with NO FREE WEAPONS! Only basic clothing, small urban backpack, canteen & ration1
        const spawn = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
        const defaultAppearance = {
          gender: 'male',
          customized: false,
          faceShape: 0.5,
          cheekbones: 0.5,
          jawWidth: 0.5,
          eyeColor: '#3b2818',
          eyeSize: 0.5,
          noseProfile: 0.5,
          mouthWidth: 0.5,
          hairStyle: 'corto_urbano',
          hairColor: '#1c1714',
          skinTone: '#b67d56',
          heightMeters: 1.75,
          bodyBuild: 'athletic',
          topOutfit: 'chaqueta_desgastada',
          bottomOutfit: 'jean_superviviente',
          outfitColor: '#38413a',
        };
        const defaultVitals = {
          health: 100,
          hunger: 82,
          thirst: 78,
          sleep: 88,
          bodyTempC: 36.8,
          stamina: 100,
          bleeding: false,
          fracture: false,
          sickness: 'ninguna',
        };
        const starterInventory = [
          { uid: randomId('itm'), id: 'item_canteen', name: 'Cantimplora con Agua (Media)', category: 'water', weightKg: 0.6, qty: 1 },
          { uid: randomId('itm'), id: 'item_bandage', name: 'Venda Improvisada', category: 'medical', weightKg: 0.15, qty: 1 },
        ];

        await db
          .prepare(
            `INSERT INTO characters (account_id, gender, appearance_json, vitals_json, position_json, backpack_id, inventory_json, equipped_json, is_online, last_seen_ms)
             VALUES (?, 'male', ?, ?, ?, 'gear_daypack', ?, '{}', 1, ?)`
          )
          .bind(
            id,
            JSON.stringify(defaultAppearance),
            JSON.stringify(defaultVitals),
            JSON.stringify({ x: spawn.x, y: spawn.y, z: spawn.z, yaw: 0, region: spawn.region }),
            JSON.stringify(starterInventory),
            now
          )
          .run();

        return json({
          ok: true,
          token,
          account: {
            id,
            name,
            email,
            birthDate,
            phoneNumber: phone,
            reputation: 100,
            credits: 120,
            privacy: JSON.parse('{"allowFriendRequests":true,"showOnlineStatus":true,"allowPhoneCalls":true,"proximityVoice":true}'),
            stats: JSON.parse('{"kills":0,"deaths":0,"brWins":0,"brMatches":0,"tradesCompleted":0,"jobsCompleted":0,"kmTravelled":0,"hoursSurvived":0,"buildingsClaimed":0,"betrayals":0}'),
          },
          character: {
            gender: 'male',
            appearance: defaultAppearance,
            vitals: defaultVitals,
            position: { x: spawn.x, y: spawn.y, z: spawn.z, yaw: 0, region: spawn.region },
            backpackId: 'gear_daypack',
            inventory: starterInventory,
            equipped: {},
            radioFreq: '104.5',
          },
        });
      }

      if (path === '/api/auth/login' && request.method === 'POST') {
        const body = await request.json();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');

        const acc = await db
          .prepare('SELECT * FROM accounts WHERE lower(email) = ? OR lower(name) = ?')
          .bind(email, email)
          .first();
        if (!acc) return err('Cuenta no encontrada. Verifica tu correo o regístrate.', 401);

        const hash = await sha256Hex(`${acc.password_salt}:${password}`);
        if (hash !== acc.password_hash) return err('Contraseña incorrecta.', 401);

        const token = randomId('tok') + randomId('');
        await db.prepare('UPDATE accounts SET session_token = ? WHERE id = ?').bind(token, acc.id).run();
        await db.prepare('UPDATE characters SET is_online = 1, last_seen_ms = ? WHERE account_id = ?').bind(now, acc.id).run();

        const charRow = await db.prepare('SELECT * FROM characters WHERE account_id = ?').bind(acc.id).first();
        return json({
          ok: true,
          token,
          account: {
            id: acc.id,
            name: acc.name,
            email: acc.email,
            birthDate: acc.birth_date,
            phoneNumber: acc.phone_number,
            reputation: acc.reputation,
            credits: acc.credits,
            privacy: JSON.parse(acc.privacy_json || '{}'),
            stats: JSON.parse(acc.stats_json || '{}'),
          },
          character: {
            gender: charRow.gender,
            appearance: JSON.parse(charRow.appearance_json),
            vitals: JSON.parse(charRow.vitals_json),
            position: JSON.parse(charRow.position_json),
            backpackId: charRow.backpack_id,
            inventory: JSON.parse(charRow.inventory_json),
            equipped: JSON.parse(charRow.equipped_json),
            radioFreq: charRow.radio_freq,
          },
        });
      }

      // Authenticated endpoints below
      const acc = await getAuthAccount(request, db);
      if (!acc) return err('Sesión inválida o expirada. Inicia sesión nuevamente.', 401);

      if (path === '/api/auth/me' && request.method === 'GET') {
        const charRow = await db.prepare('SELECT * FROM characters WHERE account_id = ?').bind(acc.id).first();
        return json({
          ok: true,
          account: {
            id: acc.id,
            name: acc.name,
            email: acc.email,
            birthDate: acc.birth_date,
            phoneNumber: acc.phone_number,
            reputation: acc.reputation,
            credits: acc.credits,
            privacy: JSON.parse(acc.privacy_json || '{}'),
            stats: JSON.parse(acc.stats_json || '{}'),
          },
          character: {
            gender: charRow.gender,
            appearance: JSON.parse(charRow.appearance_json),
            vitals: JSON.parse(charRow.vitals_json),
            position: JSON.parse(charRow.position_json),
            backpackId: charRow.backpack_id,
            inventory: JSON.parse(charRow.inventory_json),
            equipped: JSON.parse(charRow.equipped_json),
            radioFreq: charRow.radio_freq,
          },
        });
      }

      // ======================== 2. PERSONALIZACIÓN Y GUARDADO DE PERSONAJE ========================
      if (path === '/api/character/customize' && request.method === 'POST') {
        const body = await request.json();
        const gender = body.gender === 'female' ? 'female' : 'male';
        const appearance = {
          gender,
          customized: true,
          faceShape: Number(body.faceShape ?? 0.5),
          cheekbones: Number(body.cheekbones ?? 0.5),
          jawWidth: Number(body.jawWidth ?? 0.5),
          eyeColor: String(body.eyeColor || '#3b2818'),
          eyeSize: Number(body.eyeSize ?? 0.5),
          noseProfile: Number(body.noseProfile ?? 0.5),
          mouthWidth: Number(body.mouthWidth ?? 0.5),
          hairStyle: String(body.hairStyle || 'corto_urbano'),
          hairColor: String(body.hairColor || '#1c1714'),
          skinTone: String(body.skinTone || '#b67d56'),
          heightMeters: Math.min(1.98, Math.max(1.52, Number(body.heightMeters ?? 1.74))),
          bodyBuild: String(body.bodyBuild || 'athletic'),
          topOutfit: String(body.topOutfit || 'chaqueta_desgastada'),
          bottomOutfit: String(body.bottomOutfit || 'jean_superviviente'),
          outfitColor: String(body.outfitColor || '#38413a'),
        };
        await db
          .prepare('UPDATE characters SET gender = ?, appearance_json = ?, last_seen_ms = ? WHERE account_id = ?')
          .bind(gender, JSON.stringify(appearance), now, acc.id)
          .run();
        return json({ ok: true, gender, appearance });
      }

      // ======================== 3. SINCRONIZACIÓN MUNDO LIBRE PERMANENTE ========================
      if (path === '/api/world/sync' && request.method === 'POST') {
        const body = await request.json();
        const pos = body.position || { x: 0, y: 0, z: 0, yaw: 0, region: 'ciudad_capital' };
        const vitals = body.vitals;
        const inventory = body.inventory;
        const equipped = body.equipped;
        const backpackId = body.backpackId;
        const radioFreq = body.radioFreq;

        const cur = await db.prepare('SELECT * FROM characters WHERE account_id = ?').bind(acc.id).first();
        const nextVitals = vitals ? JSON.stringify(vitals) : cur.vitals_json;
        const nextInv = Array.isArray(inventory) ? JSON.stringify(inventory) : cur.inventory_json;
        const nextEq = equipped ? JSON.stringify(equipped) : cur.equipped_json;
        const nextBp = backpackId || cur.backpack_id;
        const nextFreq = radioFreq || cur.radio_freq;

        await db
          .prepare(
            `UPDATE characters
             SET position_json = ?, vitals_json = ?, inventory_json = ?, equipped_json = ?, backpack_id = ?, radio_freq = ?, is_online = 1, game_mode = 'open_world', last_seen_ms = ?
             WHERE account_id = ?`
          )
          .bind(JSON.stringify(pos), nextVitals, nextInv, nextEq, nextBp, nextFreq, now, acc.id)
          .run();

        if (body.statsDelta) {
          const stats = JSON.parse(acc.stats_json || '{}');
          stats.kmTravelled = Number(((stats.kmTravelled || 0) + (body.statsDelta.km || 0)).toFixed(2));
          stats.hoursSurvived = Number(((stats.hoursSurvived || 0) + (body.statsDelta.hours || 0)).toFixed(2));
          await db.prepare('UPDATE accounts SET stats_json = ? WHERE id = ?').bind(JSON.stringify(stats), acc.id).run();
        }

        // Fetch ONLY active online REAL players (strictly last 15s, zero NPCs!)
        const activeRows = await db
          .prepare(
            `SELECT c.account_id, a.name, a.reputation, c.gender, c.appearance_json, c.position_json, c.equipped_json, c.backpack_id, c.vitals_json
             FROM characters c
             JOIN accounts a ON a.id = c.account_id
             WHERE c.is_online = 1 AND c.game_mode = 'open_world' AND c.last_seen_ms > ? AND c.account_id != ?
             LIMIT 60`
          )
          .bind(now - 15000, acc.id)
          .all();

        const otherPlayers = (activeRows.results || []).map((r) => {
          const pPos = JSON.parse(r.position_json || '{}');
          const pVit = JSON.parse(r.vitals_json || '{}');
          return {
            accountId: r.account_id,
            name: r.name,
            reputation: r.reputation,
            gender: r.gender,
            appearance: JSON.parse(r.appearance_json || '{}'),
            position: pPos,
            equipped: JSON.parse(r.equipped_json || '{}'),
            backpackId: r.backpack_id,
            health: pVit.health ?? 100,
          };
        });

        // Record real player proximity encounters automatically (< 40m)
        for (const op of otherPlayers) {
          const dx = (op.position.x || 0) - (pos.x || 0);
          const dz = (op.position.z || 0) - (pos.z || 0);
          const dist = Math.hypot(dx, dz);
          if (dist < 40) {
            const recent = await db
              .prepare(
                'SELECT id FROM encounters WHERE ((account_a = ? AND account_b = ?) OR (account_a = ? AND account_b = ?)) AND created_ms > ?'
              )
              .bind(acc.id, op.accountId, op.accountId, acc.id, now - 180000)
              .first();
            if (!recent) {
              await db
                .prepare(
                  'INSERT INTO encounters (id, account_a, name_a, account_b, name_b, region_id, outcome, distance_m, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                .bind(randomId('enc'), acc.id, acc.name, op.accountId, op.name, pos.region || 'ciudad_capital', 'Encuentro cercano', Math.round(dist), now)
                .run();
            }
          }
        }

        const vehicles = await db.prepare('SELECT * FROM world_vehicles').all();
        const drops = await db.prepare('SELECT * FROM loot_drops WHERE created_ms > ? ORDER BY created_ms DESC LIMIT 40').bind(now - 3600000).all();
        const properties = await db.prepare('SELECT * FROM world_properties LIMIT 50').all();
        const scavenged = await db.prepare('SELECT container_id FROM scavenged_containers WHERE looted_at_ms > ?').bind(now - 600000).all();

        return json({
          ok: true,
          world: computeDynamicWorld(now),
          players: otherPlayers,
          vehicles: vehicles.results || [],
          lootDrops: (drops.results || []).map((d) => ({
            id: d.id,
            ownerName: d.owner_name,
            x: d.x,
            y: d.y,
            z: d.z,
            items: JSON.parse(d.items_json || '[]'),
          })),
          properties: (properties.results || []).map((p) => ({
            ...p,
            structures: JSON.parse(p.structures_json || '[]'),
          })),
          recentlyScavenged: (scavenged.results || []).map((s) => s.container_id),
        });
      }

      // Desconexión inmediata: el personaje desaparece inmediatamente del mundo y guarda todo su estado
      if (path === '/api/world/disconnect' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        if (body.position && body.vitals && Array.isArray(body.inventory)) {
          await db
            .prepare(
              'UPDATE characters SET position_json = ?, vitals_json = ?, inventory_json = ?, equipped_json = ?, is_online = 0, last_seen_ms = ? WHERE account_id = ?'
            )
            .bind(
              JSON.stringify(body.position),
              JSON.stringify(body.vitals),
              JSON.stringify(body.inventory),
              JSON.stringify(body.equipped || {}),
              now,
              acc.id
            )
            .run();
        } else {
          await db.prepare('UPDATE characters SET is_online = 0, last_seen_ms = ? WHERE account_id = ?').bind(now, acc.id).run();
        }
        await db.prepare('UPDATE world_vehicles SET driver_account_id = NULL WHERE driver_account_id = ?').bind(acc.id).run();
        return json({ ok: true, vanishedImmediately: true });
      }

      // Muerte: pierde todo su inventario en el punto donde cayó para que otros jugadores lo recojan y reaparece en otro lugar
      if (path === '/api/world/death' && request.method === 'POST') {
        const body = await request.json();
        const charRow = await db.prepare('SELECT * FROM characters WHERE account_id = ?').bind(acc.id).first();
        const inv = JSON.parse(charRow.inventory_json || '[]');
        const eq = JSON.parse(charRow.equipped_json || '{}');
        const pos = body.position || JSON.parse(charRow.position_json || '{"x":0,"y":0,"z":0}');

        const droppedItems = [...inv];
        for (const slot of ['primaryWeapon', 'secondaryWeapon', 'meleeWeapon', 'helmet', 'vest']) {
          if (eq[slot]) droppedItems.push(eq[slot]);
        }

        let dropId = null;
        if (droppedItems.length > 0) {
          dropId = randomId('drop');
          await db
            .prepare('INSERT INTO loot_drops (id, owner_name, x, y, z, items_json, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(dropId, acc.name, pos.x || 0, pos.y || 0, pos.z || 0, JSON.stringify(droppedItems), now)
            .run();
        }

        const respawn = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
        const resetVitals = {
          health: 100,
          hunger: 75,
          thirst: 75,
          sleep: 85,
          bodyTempC: 36.8,
          stamina: 100,
          bleeding: false,
          fracture: false,
          sickness: 'ninguna',
        };

        await db
          .prepare(
            `UPDATE characters
             SET vitals_json = ?, position_json = ?, backpack_id = 'gear_daypack', inventory_json = '[]', equipped_json = '{}', last_seen_ms = ?
             WHERE account_id = ?`
          )
          .bind(JSON.stringify(resetVitals), JSON.stringify({ ...respawn, yaw: 0 }), now, acc.id)
          .run();

        const stats = JSON.parse(acc.stats_json || '{}');
        stats.deaths = (stats.deaths || 0) + 1;
        await db.prepare('UPDATE accounts SET stats_json = ? WHERE id = ?').bind(JSON.stringify(stats), acc.id).run();

        return json({
          ok: true,
          dropId,
          droppedCount: droppedItems.length,
          respawn: { ...respawn, yaw: 0 },
          vitals: resetVitals,
        });
      }

      // Recoger botín de jugador caído o contenedor del mundo
      if (path === '/api/world/loot' && request.method === 'POST') {
        const body = await request.json();
        if (body.dropId) {
          const drop = await db.prepare('SELECT * FROM loot_drops WHERE id = ?').bind(body.dropId).first();
          if (!drop) return err('Este botín ya fue recogido por otro superviviente.');
          await db.prepare('DELETE FROM loot_drops WHERE id = ?').bind(body.dropId).run();
          return json({ ok: true, items: JSON.parse(drop.items_json || '[]') });
        }
        if (body.containerId) {
          await db
            .prepare('INSERT OR REPLACE INTO scavenged_containers (container_id, looted_by, looted_at_ms) VALUES (?, ?, ?)')
            .bind(body.containerId, acc.id, now)
            .run();
          return json({ ok: true });
        }
        return err('Solicitud inválida.');
      }

      // Combate entre jugadores reales
      if (path === '/api/world/hit' && request.method === 'POST') {
        const body = await request.json();
        const targetId = String(body.targetAccountId || '');
        const dmg = Math.min(95, Math.max(4, Number(body.damage || 18)));
        const targetChar = await db.prepare('SELECT * FROM characters WHERE account_id = ?').bind(targetId).first();
        if (!targetChar) return err('Objetivo no encontrado.');
        const vit = JSON.parse(targetChar.vitals_json || '{"health":100}');
        vit.health = Math.max(0, (vit.health ?? 100) - dmg);
        if (dmg >= 22) vit.bleeding = true;
        await db.prepare('UPDATE characters SET vitals_json = ? WHERE account_id = ?').bind(JSON.stringify(vit), targetId).run();

        if (vit.health <= 0) {
          const attackerStats = JSON.parse(acc.stats_json || '{}');
          attackerStats.kills = (attackerStats.kills || 0) + 1;
          await db
            .prepare('UPDATE accounts SET stats_json = ?, reputation = MAX(0, reputation - 6) WHERE id = ?')
            .bind(JSON.stringify(attackerStats), acc.id)
            .run();
        }
        return json({ ok: true, targetHealth: vit.health });
      }

      // ======================== 4. VEHÍCULOS CON COMBUSTIBLE ========================
      if (path === '/api/vehicles/action' && request.method === 'POST') {
        const body = await request.json();
        const veh = await db.prepare('SELECT * FROM world_vehicles WHERE id = ?').bind(body.vehicleId).first();
        if (!veh) return err('Vehículo no encontrado.');

        if (body.action === 'refuel') {
          const added = Number(body.liters || 20);
          const nextFuel = Math.min(veh.max_fuel, veh.fuel_liters + added);
          await db.prepare('UPDATE world_vehicles SET fuel_liters = ?, updated_ms = ? WHERE id = ?').bind(nextFuel, now, veh.id).run();
          return json({ ok: true, fuelLiters: nextFuel });
        }

        if (body.action === 'drive') {
          if (veh.vehicle_type !== 'bicycle' && veh.fuel_liters <= 0) {
            return err('Sin gasolina. Busca una pimpina o bidón de combustible para encender el motor.');
          }
          const nextFuel = veh.vehicle_type === 'bicycle' ? 0 : Math.max(0, Number((veh.fuel_liters - Number(body.fuelUsed || 0.08)).toFixed(2)));
          await db
            .prepare('UPDATE world_vehicles SET x = ?, y = ?, z = ?, yaw = ?, fuel_liters = ?, driver_account_id = ?, updated_ms = ? WHERE id = ?')
            .bind(body.x ?? veh.x, body.y ?? veh.y, body.z ?? veh.z, body.yaw ?? veh.yaw, nextFuel, acc.id, now, veh.id)
            .run();
          return json({ ok: true, fuelLiters: nextFuel });
        }

        if (body.action === 'exit') {
          await db
            .prepare('UPDATE world_vehicles SET x = ?, y = ?, z = ?, yaw = ?, driver_account_id = NULL, updated_ms = ? WHERE id = ?')
            .bind(body.x ?? veh.x, body.y ?? veh.y, body.z ?? veh.z, body.yaw ?? veh.yaw, now, veh.id)
            .run();
          return json({ ok: true });
        }
        return err('Acción de vehículo inválida.');
      }

      // ======================== 5. PROPIEDADES Y CONSTRUCCIÓN PERSISTENTE ========================
      if (path === '/api/properties' && request.method === 'GET') {
        const rows = await db.prepare('SELECT * FROM world_properties ORDER BY updated_ms DESC LIMIT 80').all();
        return json({
          ok: true,
          properties: (rows.results || []).map((p) => ({
            ...p,
            structures: JSON.parse(p.structures_json || '[]'),
          })),
        });
      }

      if (path === '/api/properties/action' && request.method === 'POST') {
        const body = await request.json();
        const act = body.action;

        if (act === 'claim_new') {
          const propId = randomId('prop');
          const structures = [
            { id: randomId('str'), modelId: 'prop_shelter_foundation', x: 0, y: 0, z: 0, rotY: 0 },
            { id: randomId('str'), modelId: 'bld_armoured_door', x: 0, y: 0.2, z: 2.0, rotY: 0, locked: true },
          ];
          await db
            .prepare(
              `INSERT INTO world_properties (id, title, region_id, property_type, x, y, z, radius, owner_account_id, owner_name, is_locked, lock_code, integrity, structures_json, updated_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, 15, ?, ?, 1, ?, 92, ?, ?)`
            )
            .bind(
              propId,
              String(body.title || `Refugio de ${acc.name}`),
              String(body.regionId || 'ciudad_capital'),
              String(body.propertyType || 'shelter'),
              Number(body.x || 0),
              Number(body.y || 0),
              Number(body.z || 0),
              acc.id,
              acc.name,
              String(body.lockCode || '1234'),
              JSON.stringify(structures),
              now
            )
            .run();
          const stats = JSON.parse(acc.stats_json || '{}');
          stats.buildingsClaimed = (stats.buildingsClaimed || 0) + 1;
          await db.prepare('UPDATE accounts SET stats_json = ? WHERE id = ?').bind(JSON.stringify(stats), acc.id).run();
          return json({ ok: true, propertyId: propId });
        }

        const prop = await db.prepare('SELECT * FROM world_properties WHERE id = ?').bind(body.propertyId).first();
        if (!prop) return err('Propiedad no encontrada.');

        if (act === 'occupy') {
          if (prop.owner_account_id && prop.owner_account_id !== acc.id) {
            return err('Esta propiedad ya pertenece a otro jugador. Cómprala, alquílala o invádela.');
          }
          await db
            .prepare('UPDATE world_properties SET owner_account_id = ?, owner_name = ?, lock_code = ?, is_locked = 1, updated_ms = ? WHERE id = ?')
            .bind(acc.id, acc.name, String(body.lockCode || '2580'), now, prop.id)
            .run();
          return json({ ok: true });
        }

        if (act === 'build_or_modify') {
          if (prop.owner_account_id !== acc.id && prop.tenant_account_id !== acc.id) {
            return err('Solo el propietario o inquilino puede construir o mover muebles aquí.');
          }
          const structures = JSON.parse(prop.structures_json || '[]');
          structures.push({
            id: randomId('str'),
            modelId: String(body.modelId || 'prop_plank_floor'),
            label: String(body.label || 'Estructura'),
            x: Number(body.dx || 0),
            y: Number(body.dy || 0),
            z: Number(body.dz || 0),
            rotY: Number(body.rotY || 0),
          });
          await db
            .prepare('UPDATE world_properties SET structures_json = ?, integrity = MIN(100, integrity + 6), updated_ms = ? WHERE id = ?')
            .bind(JSON.stringify(structures), now, prop.id)
            .run();
          return json({ ok: true, structures });
        }

        if (act === 'repair') {
          await db.prepare('UPDATE world_properties SET integrity = 100, updated_ms = ? WHERE id = ?').bind(now, prop.id).run();
          return json({ ok: true, integrity: 100 });
        }

        if (act === 'set_market') {
          if (prop.owner_account_id !== acc.id) return err('No eres el propietario.');
          await db
            .prepare('UPDATE world_properties SET sale_price = ?, rent_price = ?, updated_ms = ? WHERE id = ?')
            .bind(Number(body.salePrice || 0), Number(body.rentPrice || 0), now, prop.id)
            .run();
          return json({ ok: true });
        }

        if (act === 'buy') {
          if (prop.sale_price <= 0) return err('Esta propiedad no está en venta.');
          if (acc.credits < prop.sale_price) return err('Fondos insuficientes para adquirir la propiedad.');
          await db.batch([
            db.prepare('UPDATE accounts SET credits = credits - ? WHERE id = ?').bind(prop.sale_price, acc.id),
            db.prepare('UPDATE accounts SET credits = credits + ? WHERE id = ?').bind(prop.sale_price, prop.owner_account_id),
            db
              .prepare(
                'UPDATE world_properties SET owner_account_id = ?, owner_name = ?, sale_price = 0, tenant_account_id = NULL, tenant_name = NULL, updated_ms = ? WHERE id = ?'
              )
              .bind(acc.id, acc.name, now, prop.id),
          ]);
          return json({ ok: true });
        }

        if (act === 'rent') {
          if (prop.rent_price <= 0) return err('Esta propiedad no está en alquiler.');
          if (acc.credits < prop.rent_price) return err('Fondos insuficientes para alquilar.');
          await db.batch([
            db.prepare('UPDATE accounts SET credits = credits - ? WHERE id = ?').bind(prop.rent_price, acc.id),
            db.prepare('UPDATE accounts SET credits = credits + ? WHERE id = ?').bind(prop.rent_price, prop.owner_account_id),
            db.prepare('UPDATE world_properties SET tenant_account_id = ?, tenant_name = ?, updated_ms = ? WHERE id = ?').bind(acc.id, acc.name, now, prop.id),
          ]);
          return json({ ok: true });
        }

        if (act === 'transfer') {
          if (prop.owner_account_id !== acc.id) return err('No eres el dueño.');
          const target = await db.prepare('SELECT id, name FROM accounts WHERE lower(name) = ?').bind(String(body.toName || '').toLowerCase()).first();
          if (!target) return err('Jugador destinatario no existe.');
          await db
            .prepare('UPDATE world_properties SET owner_account_id = ?, owner_name = ?, updated_ms = ? WHERE id = ?')
            .bind(target.id, target.name, now, prop.id)
            .run();
          return json({ ok: true });
        }

        if (act === 'raid') {
          const nextInt = Math.max(0, prop.integrity - 22);
          const breached = nextInt <= 20;
          await db
            .prepare('UPDATE world_properties SET integrity = ?, is_locked = ?, disputed_until_ms = ?, updated_ms = ? WHERE id = ?')
            .bind(nextInt, breached ? 0 : prop.is_locked, now + 600000, now, prop.id)
            .run();
          await db.prepare('UPDATE accounts SET reputation = MAX(0, reputation - 8) WHERE id = ?').bind(acc.id).run();
          return json({ ok: true, integrity: nextInt, breached });
        }

        return err('Acción inválida.');
      }

      // ======================== 6. ECONOMÍA 100% ENTRE JUGADORES ========================
      if (path === '/api/economy' && request.method === 'GET') {
        const market = await db.prepare("SELECT * FROM player_market WHERE status = 'open' ORDER BY created_ms DESC LIMIT 60").all();
        const jobs = await db.prepare("SELECT * FROM player_jobs WHERE status IN ('open','in_progress') ORDER BY created_ms DESC LIMIT 60").all();
        return json({
          ok: true,
          zeroNpcMerchants: true,
          listings: (market.results || []).map((m) => ({
            ...m,
            offeredItem: JSON.parse(m.offered_item_json || '{}'),
            counterOffers: JSON.parse(m.counter_offers_json || '[]'),
          })),
          jobs: (jobs.results || []).map((j) => ({
            ...j,
            rewardItems: JSON.parse(j.reward_items_json || '[]'),
          })),
        });
      }

      if (path === '/api/economy/action' && request.method === 'POST') {
        const body = await request.json();
        const act = body.action;

        if (act === 'create_listing') {
          const id = randomId('mkt');
          await db
            .prepare(
              `INSERT INTO player_market (id, seller_id, seller_name, listing_type, business_name, offered_item_json, requested_item_id, requested_qty, price_credits, negotiable, region_id, notes, created_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              id,
              acc.id,
              acc.name,
              String(body.listingType || 'venta'),
              String(body.businessName || ''),
              JSON.stringify(body.offeredItem || {}),
              String(body.requestedItemId || ''),
              Number(body.requestedQty || 0),
              Number(body.priceCredits || 25),
              body.negotiable === false ? 0 : 1,
              String(body.regionId || 'ciudad_capital'),
              String(body.notes || ''),
              now
            )
            .run();
          return json({ ok: true, listingId: id });
        }

        if (act === 'negotiate') {
          const row = await db.prepare('SELECT * FROM player_market WHERE id = ?').bind(body.listingId).first();
          if (!row || row.status !== 'open') return err('Oferta no disponible.');
          const offers = JSON.parse(row.counter_offers_json || '[]');
          offers.push({
            id: randomId('neg'),
            buyerId: acc.id,
            buyerName: acc.name,
            proposedPrice: Number(body.proposedPrice || 0),
            proposedBarter: String(body.proposedBarter || ''),
            message: String(body.message || ''),
            createdMs: now,
          });
          await db.prepare('UPDATE player_market SET counter_offers_json = ? WHERE id = ?').bind(JSON.stringify(offers), row.id).run();
          return json({ ok: true, counterOffers: offers });
        }

        if (act === 'buy_listing') {
          const row = await db.prepare('SELECT * FROM player_market WHERE id = ?').bind(body.listingId).first();
          if (!row || row.status !== 'open') return err('Este trato ya fue cerrado por otro jugador.');
          if (row.seller_id === acc.id) return err('No puedes comprar tu propia publicación.');
          if (acc.credits < row.price_credits) return err('No tienes suficientes fondos para cerrar el trato.');

          const stats = JSON.parse(acc.stats_json || '{}');
          stats.tradesCompleted = (stats.tradesCompleted || 0) + 1;

          await db.batch([
            db.prepare("UPDATE player_market SET status = 'sold' WHERE id = ?").bind(row.id),
            db.prepare('UPDATE accounts SET credits = credits - ?, stats_json = ?, reputation = MIN(200, reputation + 3) WHERE id = ?').bind(row.price_credits, JSON.stringify(stats), acc.id),
            db.prepare('UPDATE accounts SET credits = credits + ?, reputation = MIN(200, reputation + 4) WHERE id = ?').bind(row.price_credits, row.seller_id),
          ]);
          return json({ ok: true, receivedItem: JSON.parse(row.offered_item_json || '{}') });
        }

        if (act === 'create_job') {
          const reward = Math.max(5, Number(body.rewardCredits || 40));
          if (acc.credits < reward) return err('Debes disponer de los fondos de recompensa para publicar el encargo.');
          const jobId = randomId('job');
          await db.batch([
            db.prepare('UPDATE accounts SET credits = credits - ? WHERE id = ?').bind(reward, acc.id),
            db
              .prepare(
                `INSERT INTO player_jobs (id, employer_id, employer_name, job_category, title, description, origin_region, target_region, reward_credits, created_ms)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                jobId,
                acc.id,
                acc.name,
                String(body.jobCategory || 'transporte'),
                String(body.title || 'Transporte de suministros'),
                String(body.description || ''),
                String(body.originRegion || 'puerto_caribe'),
                String(body.targetRegion || 'ciudad_capital'),
                reward,
                now
              ),
          ]);
          return json({ ok: true, jobId });
        }

        if (act === 'accept_job') {
          const job = await db.prepare('SELECT * FROM player_jobs WHERE id = ?').bind(body.jobId).first();
          if (!job || job.status !== 'open') return err('Encargo no disponible.');
          await db
            .prepare("UPDATE player_jobs SET worker_id = ?, worker_name = ?, status = 'in_progress' WHERE id = ?")
            .bind(acc.id, acc.name, job.id)
            .run();
          return json({ ok: true });
        }

        if (act === 'complete_job') {
          const job = await db.prepare('SELECT * FROM player_jobs WHERE id = ?').bind(body.jobId).first();
          if (!job || job.status !== 'in_progress') return err('Encargo inválido.');
          if (job.worker_id !== acc.id && job.employer_id !== acc.id) return err('Sin autorización.');
          await db.batch([
            db.prepare("UPDATE player_jobs SET status = 'completed' WHERE id = ?").bind(job.id),
            db.prepare('UPDATE accounts SET credits = credits + ?, reputation = MIN(200, reputation + 5) WHERE id = ?').bind(job.reward_credits, job.worker_id),
          ]);
          return json({ ok: true });
        }

        return err('Acción económica inválida.');
      }

      // ======================== 7. BATTLE ROYALE (HASTA 50 JUGADORES — SOLO Y DÚOS) ========================
      if (path === '/api/br/join' && request.method === 'POST') {
        const body = await request.json();
        const mode = body.mode === 'solo' ? 'solo' : 'duos';
        let match = await db
          .prepare("SELECT * FROM br_matches WHERE mode = ? AND status IN ('waiting','active') AND updated_ms > ? ORDER BY created_ms DESC LIMIT 1")
          .bind(mode, now - 900000)
          .first()
          .catch(() => null);

        if (!match) {
          match = await db
            .prepare("SELECT * FROM br_matches WHERE mode = ? AND status IN ('waiting','active') AND updated_ms > ? LIMIT 1")
            .bind(mode, now - 900000)
            .first();
        }

        if (match) {
          const cnt = await db.prepare('SELECT COUNT(*) as c FROM br_participants WHERE match_id = ?').bind(match.id).first();
          if ((cnt?.c || 0) >= 50) match = null;
        }

        if (!match) {
          const mId = randomId('br');
          await db
            .prepare(
              `INSERT INTO br_matches (id, mode, status, max_players, safe_x, safe_z, safe_radius, next_radius, phase, started_ms, updated_ms)
               VALUES (?, ?, 'active', 50, 0, 0, 1100, 760, 1, ?, ?)`
            )
            .bind(mId, mode, now, now)
            .run();
          match = await db.prepare('SELECT * FROM br_matches WHERE id = ?').bind(mId).first();
        }

        const angle = Math.random() * Math.PI * 2;
        const dist = 160 + Math.random() * 520;
        const sx = Math.round(Math.cos(angle) * dist);
        const sz = Math.round(Math.sin(angle) * dist);
        const teamId = mode === 'duos' ? String(body.duoCode || randomId('duo')) : acc.id;
        const charRow = await db.prepare('SELECT appearance_json FROM characters WHERE account_id = ?').bind(acc.id).first();

        await db
          .prepare(
            `INSERT OR REPLACE INTO br_participants (match_id, account_id, player_name, team_id, x, y, z, yaw, health, armor, weapon_id, alive, kills, appearance_json, updated_ms)
             VALUES (?, ?, ?, ?, ?, 0, ?, 0, 100, 0, 'none', 1, 0, ?, ?)`
          )
          .bind(match.id, acc.id, acc.name, teamId, sx, sz, charRow?.appearance_json || '{}', now)
          .run();

        await db.prepare("UPDATE characters SET game_mode = 'battle_royale', is_online = 1, last_seen_ms = ? WHERE account_id = ?").bind(now, acc.id).run();

        const stats = JSON.parse(acc.stats_json || '{}');
        stats.brMatches = (stats.brMatches || 0) + 1;
        await db.prepare('UPDATE accounts SET stats_json = ? WHERE id = ?').bind(JSON.stringify(stats), acc.id).run();

        return json({
          ok: true,
          matchId: match.id,
          mode,
          maxPlayers: 50,
          zeroBots: true,
          teamId,
          spawn: { x: sx, y: 0, z: sz },
          safeZone: { x: match.safe_x, z: match.safe_z, radius: match.safe_radius, nextRadius: match.next_radius, phase: match.phase },
        });
      }

      if (path === '/api/br/sync' && request.method === 'POST') {
        const body = await request.json();
        const match = await db.prepare('SELECT * FROM br_matches WHERE id = ?').bind(body.matchId).first();
        if (!match) return err('Partida Battle Royale finalizada.');

        // Progressive Safe Zone contraction over 10 minutes
        const elapsedSec = Math.max(0, (now - match.started_ms) / 1000);
        const phase = Math.min(6, 1 + Math.floor(elapsedSec / 95));
        const radii = [1100, 820, 560, 340, 180, 75, 25];
        const safeRadius = radii[phase - 1];
        const nextRadius = radii[Math.min(6, phase)];

        await db
          .prepare('UPDATE br_matches SET phase = ?, safe_radius = ?, next_radius = ?, updated_ms = ? WHERE id = ?')
          .bind(phase, safeRadius, nextRadius, now, match.id)
          .run();

        await db
          .prepare(
            `UPDATE br_participants
             SET x = ?, y = ?, z = ?, yaw = ?, health = ?, armor = ?, weapon_id = ?, alive = ?, kills = ?, updated_ms = ?
             WHERE match_id = ? AND account_id = ?`
          )
          .bind(
            body.x ?? 0,
            body.y ?? 0,
            body.z ?? 0,
            body.yaw ?? 0,
            body.health ?? 100,
            body.armor ?? 0,
            body.weaponId || 'none',
            (body.health ?? 100) > 0 ? 1 : 0,
            body.kills ?? 0,
            now,
            match.id,
            acc.id
          )
          .run();

        const participants = await db
          .prepare('SELECT * FROM br_participants WHERE match_id = ? AND updated_ms > ? LIMIT 50')
          .bind(match.id, now - 25000)
          .all();

        const list = (participants.results || []).map((p) => ({
          accountId: p.account_id,
          name: p.player_name,
          teamId: p.team_id,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          health: p.health,
          armor: p.armor,
          weaponId: p.weapon_id,
          alive: p.alive === 1,
          kills: p.kills,
          appearance: JSON.parse(p.appearance_json || '{}'),
        }));

        return json({
          ok: true,
          safeZone: { x: match.safe_x, z: match.safe_z, radius: safeRadius, nextRadius, phase },
          totalPlayers: list.length,
          alivePlayers: list.filter((p) => p.alive).length,
          participants: list.filter((p) => p.account_id !== acc.id),
        });
      }

      // ======================== 8. SISTEMA SOCIAL Y COMUNICACIONES ========================
      if (path === '/api/social' && request.method === 'GET') {
        const rels = await db
          .prepare(
            `SELECT r.*, a1.name as from_name, a1.phone_number as from_phone, a2.name as to_name, a2.phone_number as to_phone
             FROM social_relations r
             JOIN accounts a1 ON a1.id = r.from_account_id
             JOIN accounts a2 ON a2.id = r.to_account_id
             WHERE r.from_account_id = ? OR r.to_account_id = ?`
          )
          .bind(acc.id, acc.id)
          .all();

        const encs = await db
          .prepare('SELECT * FROM encounters WHERE account_a = ? OR account_b = ? ORDER BY created_ms DESC LIMIT 30')
          .bind(acc.id, acc.id)
          .all();

        const groups = await db.prepare('SELECT * FROM player_groups ORDER BY created_ms DESC LIMIT 25').all();

        return json({
          ok: true,
          relations: rels.results || [],
          encounters: encs.results || [],
          groups: (groups.results || []).map((g) => ({ ...g, members: JSON.parse(g.members_json || '[]') })),
        });
      }

      if (path === '/api/social/action' && request.method === 'POST') {
        const body = await request.json();
        const act = body.action;

        if (act === 'friend_request') {
          const target = await db.prepare('SELECT * FROM accounts WHERE lower(name) = ? OR phone_number = ?').bind(String(body.target || '').toLowerCase(), String(body.target || '')).first();
          if (!target) return err('Superviviente no encontrado.');
          if (target.id === acc.id) return err('No puedes agregarte a ti mismo.');
          const priv = JSON.parse(target.privacy_json || '{}');
          if (priv.allowFriendRequests === false) return err('Este jugador tiene las solicitudes de amistad desactivadas por privacidad.');
          await db
            .prepare('INSERT INTO social_relations (id, from_account_id, to_account_id, relation_type, created_ms) VALUES (?, ?, ?, ?, ?)')
            .bind(randomId('rel'), acc.id, target.id, 'pending_friend', now)
            .run();
          return json({ ok: true });
        }

        if (act === 'accept_friend') {
          await db.prepare("UPDATE social_relations SET relation_type = 'friend' WHERE id = ? AND to_account_id = ?").bind(body.relationId, acc.id).run();
          return json({ ok: true });
        }

        if (act === 'block') {
          const target = await db.prepare('SELECT id FROM accounts WHERE lower(name) = ? OR id = ?').bind(String(body.target || '').toLowerCase(), String(body.target || '')).first();
          if (!target) return err('Jugador no encontrado.');
          await db
            .prepare('INSERT INTO social_relations (id, from_account_id, to_account_id, relation_type, created_ms) VALUES (?, ?, ?, ?, ?)')
            .bind(randomId('blk'), acc.id, target.id, 'blocked', now)
            .run();
          return json({ ok: true });
        }

        if (act === 'report') {
          await db
            .prepare('INSERT INTO reports (id, reporter_id, reported_id, reason, details, created_ms) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(randomId('rep'), acc.id, String(body.target || ''), String(body.reason || 'Conducta abusiva'), String(body.details || ''), now)
            .run();
          return json({ ok: true });
        }

        if (act === 'privacy') {
          await db.prepare('UPDATE accounts SET privacy_json = ? WHERE id = ?').bind(JSON.stringify(body.privacy || {}), acc.id).run();
          return json({ ok: true });
        }

        if (act === 'create_group') {
          const code = Math.random().toString(36).slice(2, 8).toUpperCase();
          const gid = randomId('grp');
          const members = [{ id: acc.id, name: acc.name, role: 'lider' }];
          await db
            .prepare('INSERT INTO player_groups (id, name, leader_id, alliance_type, invite_code, members_json, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(gid, String(body.name || `Escuadrón ${acc.name}`), acc.id, String(body.allianceType || 'amigos'), code, JSON.stringify(members), now)
            .run();
          return json({ ok: true, groupId: gid, inviteCode: code });
        }

        if (act === 'join_group') {
          const grp = await db.prepare('SELECT * FROM player_groups WHERE invite_code = ?').bind(String(body.inviteCode || '').toUpperCase()).first();
          if (!grp) return err('Código de invitación inválido.');
          const members = JSON.parse(grp.members_json || '[]');
          if (!members.find((m) => m.id === acc.id)) {
            members.push({ id: acc.id, name: acc.name, role: 'aliado' });
            await db.prepare('UPDATE player_groups SET members_json = ? WHERE id = ?').bind(JSON.stringify(members), grp.id).run();
          }
          return json({ ok: true, group: { ...grp, members } });
        }

        if (act === 'betray_alliance') {
          const stats = JSON.parse(acc.stats_json || '{}');
          stats.betrayals = (stats.betrayals || 0) + 1;
          await db.prepare('UPDATE accounts SET reputation = MAX(0, reputation - 25), stats_json = ? WHERE id = ?').bind(JSON.stringify(stats), acc.id).run();
          return json({ ok: true });
        }

        return err('Acción social inválida.');
      }

      if (path === '/api/comms/send' && request.method === 'POST') {
        const body = await request.json();
        const id = randomId('msg');
        await db
          .prepare(
            `INSERT INTO comms_messages (id, channel_type, channel_key, sender_id, sender_name, sender_phone, x, z, content, audio_b64, created_ms)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            String(body.channelType || 'radio'), // proximity | radio | phone | dm | group | channel
            String(body.channelKey || '104.5'),
            acc.id,
            acc.name,
            acc.phone_number,
            Number(body.x || 0),
            Number(body.z || 0),
            String(body.content || ''),
            String(body.audioB64 || ''),
            now
          )
          .run();
        return json({ ok: true, id });
      }

      if (path === '/api/comms/poll' && request.method === 'GET') {
        const freq = url.searchParams.get('freq') || '104.5';
        const px = Number(url.searchParams.get('x') || 0);
        const pz = Number(url.searchParams.get('z') || 0);
        const since = Number(url.searchParams.get('since') || now - 60000);

        const rows = await db
          .prepare(
            `SELECT * FROM comms_messages
             WHERE created_ms > ?
             AND (
               (channel_type = 'radio' AND channel_key = ?)
               OR (channel_type = 'phone' AND (channel_key = ? OR sender_id = ?))
               OR (channel_type = 'dm' AND (channel_key = ? OR sender_id = ?))
               OR (channel_type = 'channel')
               OR (channel_type = 'group' AND channel_key = ?)
               OR (channel_type = 'proximity')
             )
             ORDER BY created_ms ASC LIMIT 50`
          )
          .bind(since, freq, acc.phone_number, acc.id, acc.id, acc.id, url.searchParams.get('groupId') || '')
          .all();

        const filtered = (rows.results || []).filter((m) => {
          if (m.channel_type !== 'proximity') return true;
          const dist = Math.hypot((m.x || 0) - px, (m.z || 0) - pz);
          return dist <= 45;
        });

        return json({ ok: true, messages: filtered });
      }

      return err('Ruta no encontrada en el servidor de CAOS.', 404);
    } catch (e) {
      return json({ ok: false, error: e.message || String(e) }, 500);
    }
  },
};
