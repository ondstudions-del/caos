import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/caos_theme.dart';
import '../core/models.dart';
import '../services/caos_api_service.dart';
import '../widgets/caos_3d_viewport.dart';

class GameplayScreen extends StatefulWidget {
  final String mode; // 'open_world' | 'battle_royale'
  final String brSubMode; // 'solo' | 'duos'
  final String? duoCode;
  final VoidCallback onExitToMenu;

  const GameplayScreen({
    super.key,
    required this.mode,
    this.brSubMode = 'duos',
    this.duoCode,
    required this.onExitToMenu,
  });

  @override
  State<GameplayScreen> createState() => _GameplayScreenState();
}

class _GameplayScreenState extends State<GameplayScreen> with WidgetsBindingObserver {
  final Caos3DController _world3d = Caos3DController();

  Timer? _syncTimer;
  Timer? _survivalTimer;

  // Live telemetry from 3D engine
  double _x = -14;
  double _y = 0;
  double _z = 20;
  double _yaw = 0;
  double _speedMps = 0;
  bool _sprinting = false;
  String _regionId = 'ciudad_capital';
  String _regionName = 'Nueva Santa Fe (Capital Abandonada)';
  double _ambientTempC = 23.0;
  String? _drivingVehicleId;
  double? _vehicleFuel;
  String? _interactLabel;
  bool _outsideSafeZone = false;
  bool _thirdPerson = true;

  // Multiplayer & Dynamic World state
  String _worldClock = '14:00';
  String _weather = 'despejado';
  String _activeCrisisTitle = 'SIN ALERTAS GLOBALES';
  String _activeCrisisDesc = '';
  double _droughtFactor = 1.0;
  int _onlineRealPlayers = 0;
  List<dynamic> _remotePlayers = [];
  List<dynamic> _vehicles = [];

  // Battle Royale state
  String? _brMatchId;
  String _brTeamId = '';
  int _brAlive = 1;
  int _brTotal = 1;
  int _brKills = 0;
  Map<String, dynamic>? _safeZone;

  // Communications
  final List<Map<String, dynamic>> _commsLog = [];
  int _lastCommsMs = 0;
  bool _pttActive = false;

  // Virtual Joystick state
  Offset _joyDelta = Offset.zero;
  bool _modalOpen = false;

  bool get _isDesktopLayout {
    if (kIsWeb) return true;
    return defaultTargetPlatform == TargetPlatform.windows ||
        defaultTargetPlatform == TargetPlatform.macOS ||
        defaultTargetPlatform == TargetPlatform.linux;
  }

  bool get _isWindowsNative => !kIsWeb && defaultTargetPlatform == TargetPlatform.windows;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _lastCommsMs = DateTime.now().millisecondsSinceEpoch - 30000;
    _initMatchAndTimers();
  }

  Future<void> _initMatchAndTimers() async {
    final char = CaosApiService.instance.currentCharacter!;
    _x = (char.position['x'] as num?)?.toDouble() ?? -14;
    _y = (char.position['y'] as num?)?.toDouble() ?? 0;
    _z = (char.position['z'] as num?)?.toDouble() ?? 20;

    if (widget.mode == 'battle_royale') {
      // In Battle Royale players start WITHOUT free weapons and spawn distributed across the map
      char.equipped = {};
      final joinRes = await CaosApiService.instance.joinBattleRoyale(
        mode: widget.brSubMode,
        duoCode: widget.duoCode,
      );
      if (joinRes['ok'] == true && mounted) {
        setState(() {
          _brMatchId = joinRes['matchId']?.toString();
          _brTeamId = joinRes['teamId']?.toString() ?? '';
          final sp = joinRes['spawn'] as Map? ?? {};
          _x = (sp['x'] as num?)?.toDouble() ?? 0;
          _z = (sp['z'] as num?)?.toDouble() ?? 0;
          _safeZone = Map<String, dynamic>.from(joinRes['safeZone'] as Map? ?? {});
        });
        _world3d.sendCommand({
          'action': 'set_mode',
          'mode': 'battle_royale',
          'spawn': {'x': _x, 'z': _z},
        });
      }
    }

    _syncTimer = Timer.periodic(const Duration(seconds: 2), (_) => _networkTick());
    _survivalTimer = Timer.periodic(const Duration(seconds: 3), (_) => _physiologyTick());
    _networkTick();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.detached || state == AppLifecycleState.paused) {
      // Immediate disconnect vanish & auto-save!
      CaosApiService.instance.disconnectImmediately();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _syncTimer?.cancel();
    _survivalTimer?.cancel();
    CaosApiService.instance.disconnectImmediately();
    super.dispose();
  }

  List<dynamic> _withoutSelf(List<dynamic> players) {
    final selfId = CaosApiService.instance.currentAccount?.id;
    final seen = <String>{};
    return players.where((p) {
      if (p is! Map) return false;
      final id = p['accountId']?.toString();
      if (id == null || id == selfId) return false;
      return seen.add(id);
    }).toList();
  }

  Future<void> _networkTick() async {
    final char = CaosApiService.instance.currentCharacter;
    if (char == null || !mounted) return;

    char.position = {
      'x': _x,
      'y': _y,
      'z': _z,
      'yaw': _yaw,
      'region': _regionId,
    };

    if (widget.mode == 'battle_royale' && _brMatchId != null) {
      final wpn = char.equipped['primaryWeapon'] ?? char.equipped['secondaryWeapon'] ?? char.equipped['meleeWeapon'];
      final armorVal = ((char.equipped['vest']?['armor'] as num?)?.toInt() ?? 0) +
          ((char.equipped['helmet']?['armor'] as num?)?.toInt() ?? 0);
      final brRes = await CaosApiService.instance.syncBattleRoyale({
        'matchId': _brMatchId,
        'x': _x,
        'y': _y,
        'z': _z,
        'yaw': _yaw,
        'health': char.vitals.health,
        'armor': armorVal,
        'weaponId': wpn?['id'] ?? 'none',
        'kills': _brKills,
      });
      if (brRes != null && mounted) {
        final parts = _withoutSelf(brRes['participants'] as List? ?? []);
        setState(() {
          _safeZone = Map<String, dynamic>.from(brRes['safeZone'] as Map? ?? {});
          _brTotal = (brRes['totalPlayers'] as num?)?.toInt() ?? 1;
          _brAlive = (brRes['alivePlayers'] as num?)?.toInt() ?? 1;
          _remotePlayers = parts;
          _onlineRealPlayers = parts.length;
        });
        _world3d.sendCommand({
          'action': 'world_sync_state',
          'safeZone': _safeZone,
          'players': parts,
        });
      }
    } else {
      final kmDelta = (_speedMps * 2.0) / 1000.0;
      final syncRes = await CaosApiService.instance.syncOpenWorld(
        statsDelta: {'km': kmDelta, 'hours': 2.0 / 3600.0},
      );
      if (syncRes != null && mounted) {
        final world = Map<String, dynamic>.from(syncRes['world'] as Map? ?? {});
        final ev = Map<String, dynamic>.from(world['activeEvent'] as Map? ?? {});
        final players = _withoutSelf(syncRes['players'] as List? ?? []);
        final vehicles = syncRes['vehicles'] as List? ?? [];
        final drops = syncRes['lootDrops'] as List? ?? [];

        setState(() {
          _worldClock = world['clock']?.toString() ?? '14:00';
          _weather = world['weather']?.toString() ?? 'despejado';
          _activeCrisisTitle = ev['title']?.toString() ?? '';
          _activeCrisisDesc = ev['description']?.toString() ?? '';
          _droughtFactor = (ev['droughtFactor'] as num?)?.toDouble() ?? 1.0;
          _remotePlayers = players;
          _vehicles = vehicles;
          _onlineRealPlayers = players.length;
        });

        _world3d.sendCommand({
          'action': 'world_sync_state',
          'selfAccountId': CaosApiService.instance.currentAccount?.id,
          'world': world,
          'players': players,
          'vehicles': vehicles,
          'lootDrops': drops,
        });
      }
    }

    if (_drivingVehicleId != null) {
      await CaosApiService.instance.vehicleAction({
        'action': 'drive',
        'vehicleId': _drivingVehicleId,
        'x': _x,
        'y': _y,
        'z': _z,
        'yaw': _yaw,
        'fuelUsed': (_speedMps.abs() * 0.012),
      });
    }

    // Poll multi-channel communications (Proximity, Radio VHF, Phone, DMs, Channels)
    final msgs = await CaosApiService.instance.pollComms(
      freq: char.radioFreq,
      x: _x,
      z: _z,
      sinceMs: _lastCommsMs,
    );
    if (msgs.isNotEmpty && mounted) {
      setState(() {
        for (final m in msgs) {
          final created = (m['created_ms'] as num?)?.toInt() ?? 0;
          if (created > _lastCommsMs) _lastCommsMs = created;
          _commsLog.add(m);
        }
        if (_commsLog.length > 35) {
          _commsLog.removeRange(0, _commsLog.length - 35);
        }
      });
    }
  }

  void _physiologyTick() {
    final char = CaosApiService.instance.currentCharacter;
    if (char == null || !mounted) return;
    final v = char.vitals;

    setState(() {
      // Hunger, Thirst, Sleep & Exhaustion simulation
      v.hunger = (v.hunger - (_sprinting ? 0.36 : 0.16)).clamp(0.0, 100.0);
      v.thirst = (v.thirst - (_sprinting ? 0.52 : 0.24) * _droughtFactor).clamp(0.0, 100.0);
      v.sleep = (v.sleep - 0.11).clamp(0.0, 100.0);

      if (_sprinting) {
        v.stamina = (v.stamina - 4.5).clamp(0.0, 100.0);
      } else {
        final maxStam = (35.0 + v.sleep * 0.65).clamp(35.0, 100.0);
        v.stamina = (v.stamina + 3.8).clamp(0.0, maxStam);
      }

      // Body temperature homeostasis vs region & rain
      final rainChill = (_weather == 'lluvia' || _weather == 'tormenta') ? -1.4 : 0.0;
      final targetTemp = 36.8 + ((_ambientTempC + rainChill - 23.0) * 0.09);
      v.bodyTempC = v.bodyTempC + (targetTemp - v.bodyTempC) * 0.22;

      if (v.bodyTempC < 35.4) {
        v.sickness = 'Hipotermia';
      } else if (v.bodyTempC > 38.4) {
        v.sickness = 'Golpe de calor';
      } else if (v.bleeding && v.sickness == 'ninguna') {
        v.sickness = 'Riesgo de infección';
      } else if (v.bodyTempC >= 35.8 && v.bodyTempC <= 38.0 && !v.bleeding) {
        v.sickness = 'ninguna';
      }

      // Health consequences
      if (v.hunger <= 0) v.health -= 1.6;
      if (v.thirst <= 0) v.health -= 2.2;
      if (v.bleeding) v.health -= 1.8;
      if (v.sickness == 'Hipotermia' || v.sickness == 'Golpe de calor') v.health -= 1.1;
      if (widget.mode == 'battle_royale' && _outsideSafeZone) {
        v.health -= 3.5;
        _world3d.sendCommand({'action': 'take_damage_fx'});
      }
      v.health = v.health.clamp(0.0, 100.0);
    });

    if (v.health <= 0) {
      _handlePlayerDeath();
    }
  }

  Future<void> _handlePlayerDeath() async {
    final res = await CaosApiService.instance.reportDeath();
    if (!mounted) return;
    if (res != null) {
      final sp = res['respawn'] as Map? ?? {};
      setState(() {
        _x = (sp['x'] as num?)?.toDouble() ?? -18;
        _z = (sp['z'] as num?)?.toDouble() ?? 24;
        _drivingVehicleId = null;
      });
      _world3d.sendCommand({
        'action': 'set_mode',
        'mode': widget.mode,
        'spawn': {'x': _x, 'z': _z},
      });
      _world3d.sendCommand({
        'action': 'update_character',
        'appearance': CaosApiService.instance.currentCharacter!.appearance.toJson(),
        'backpackId': 'gear_daypack',
        'equipped': {},
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CaosColors.crimsonDanger,
          content: Text(
            'Has caído. Perdiste tus ${res['droppedCount'] ?? 0} objetos en el suelo y reapareciste en ${sp['region']}.',
          ),
        ),
      );
    }
  }

  void _handleEngineEvent(Map<String, dynamic> ev) async {
    final type = ev['type']?.toString() ?? '';
    final char = CaosApiService.instance.currentCharacter;
    if (char == null) return;

    if (type == 'engine_ready') {
      _world3d.sendCommand({
        'action': 'update_character',
        'appearance': char.appearance.toJson(),
        'backpackId': char.backpackId,
        'equipped': char.equipped,
      });
      final prefs = await SharedPreferences.getInstance();
      final isTouch = !kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);
      final q = prefs.getString('caos_quality') ?? (isTouch ? 'medium' : 'high');
      final rs = prefs.getDouble('caos_res_scale') ?? (isTouch ? 0.85 : 1.0);
      _world3d.sendCommand({
        'action': 'set_quality',
        'quality': q,
        'resolutionScale': rs,
      });
      return;
    }

    if (type == 'telemetry') {
      if (!mounted) return;
      setState(() {
        _x = (ev['x'] as num?)?.toDouble() ?? _x;
        _y = (ev['y'] as num?)?.toDouble() ?? _y;
        _z = (ev['z'] as num?)?.toDouble() ?? _z;
        _yaw = (ev['yaw'] as num?)?.toDouble() ?? _yaw;
        _speedMps = (ev['speedMps'] as num?)?.toDouble() ?? 0;
        _sprinting = ev['sprinting'] == true;
        _regionId = ev['regionId']?.toString() ?? _regionId;
        _regionName = ev['regionName']?.toString() ?? _regionName;
        _ambientTempC = (ev['ambientTempC'] as num?)?.toDouble() ?? _ambientTempC;
        _drivingVehicleId = ev['drivingVehicleId']?.toString();
        _vehicleFuel = (ev['vehicleFuel'] as num?)?.toDouble();
        _interactLabel = ev['interactLabel']?.toString();
        _outsideSafeZone = ev['outsideSafeZone'] == true;
      });
      return;
    }

    if (type == 'toast') {
      _toast(ev['message']?.toString() ?? '');
    } else if (type == 'scavenge_found') {
      final rawItem = Map<String, dynamic>.from(ev['item'] as Map);
      final found = InventoryItem.fromJson(rawItem);
      if (found.category == 'backpack') {
        setState(() => char.backpackId = found.id);
        _world3d.sendCommand({'action': 'update_character', 'backpackId': char.backpackId});
        _toast('Equipada nueva ${found.name}');
      } else if (char.currentWeightKg + found.weightKg * found.qty > char.maxBackpackKg) {
        _toast('Mochila llena (${char.currentWeightKg}/${char.maxBackpackKg} kg). Libera peso o busca una mochila mayor.');
      } else {
        setState(() {
          char.inventory.add(found);
          // Auto-equip if slot is empty so combat feels responsive
          if (found.category == 'weapon_primary' && char.equipped['primaryWeapon'] == null) {
            char.equipped['primaryWeapon'] = found.toJson();
          } else if (found.category == 'weapon_secondary' && char.equipped['secondaryWeapon'] == null) {
            char.equipped['secondaryWeapon'] = found.toJson();
          } else if (found.category == 'weapon_melee' && char.equipped['meleeWeapon'] == null) {
            char.equipped['meleeWeapon'] = found.toJson();
          } else if (found.category == 'helmet' && char.equipped['helmet'] == null) {
            char.equipped['helmet'] = found.toJson();
          } else if (found.category == 'vest' && char.equipped['vest'] == null) {
            char.equipped['vest'] = found.toJson();
          }
        });
        _world3d.sendCommand({'action': 'update_character', 'equipped': char.equipped});
        _toast('Recogido: ${found.name}');
      }
      await CaosApiService.instance.markContainerScavenged(ev['containerId']?.toString() ?? '');
    } else if (type == 'pickup_drop') {
      final items = await CaosApiService.instance.pickupLootDrop(ev['dropId']?.toString() ?? '');
      int added = 0;
      for (final it in items) {
        if (char.currentWeightKg + it.weightKg <= char.maxBackpackKg) {
          char.inventory.add(it);
          added++;
        }
      }
      setState(() {});
      _toast('Saqueaste $added objetos de la mochila caída.');
    } else if (type == 'combat_hit') {
      final targetId = ev['targetAccountId']?.toString() ?? '';
      final dmg = (ev['damage'] as num?)?.toInt() ?? 20;
      await CaosApiService.instance.sendCombatHit(targetId, dmg);
    } else if (type == 'vehicle_needs_fuel') {
      final vId = ev['vehicleId']?.toString() ?? '';
      final jerryIdx = char.inventory.indexWhere((i) => i.id == 'item_jerry_can');
      if (jerryIdx >= 0) {
        final jerry = char.inventory.removeAt(jerryIdx);
        await CaosApiService.instance.vehicleAction({
          'action': 'refuel',
          'vehicleId': vId,
          'liters': jerry.liters ?? 20,
        });
        await _networkTick();
        _toast('Vehículo abastecido con 20L de gasolina. Pulsa interactuar para conducir.');
      } else {
        _toast('${ev['vehicleName']} no tiene gasolina. Busca una pimpina de combustible.');
      }
    } else if (type == 'vehicle_exit') {
      await CaosApiService.instance.vehicleAction({
        'action': 'exit',
        'vehicleId': ev['vehicleId'],
        'x': ev['x'],
        'y': ev['y'],
        'z': ev['z'],
        'yaw': ev['yaw'],
      });
    } else if (type == 'rest_triggered') {
      setState(() {
        char.vitals.sleep = (char.vitals.sleep + 32).clamp(0.0, 100.0);
        char.vitals.stamina = 100.0;
        char.vitals.bodyTempC = 36.8;
      });
      _toast('Has descansado y recuperado energía corporal.');
    }
  }

  void _toast(String msg) {
    if (!mounted || msg.isEmpty) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          duration: const Duration(seconds: 2),
          backgroundColor: const Color(0xE6151A20),
          content: Text(msg, style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12.5)),
        ),
      );
  }

  String _compassCardinal() {
    final deg = (((_yaw * 180 / math.pi) % 360) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    final idx = ((deg + 22.5) ~/ 45) % 8;
    return '${dirs[idx]} ${deg.toInt()}°';
  }

  @override
  Widget build(BuildContext context) {
    final char = CaosApiService.instance.currentCharacter!;
    final vit = char.vitals;
    final activeWpn = char.equipped['primaryWeapon'] ?? char.equipped['secondaryWeapon'] ?? char.equipped['meleeWeapon'];

    final viewport3d = _modalOpen && _isWindowsNative
        ? Container(
            color: CaosColors.bgObsidian,
            alignment: Alignment.center,
            child: const Text('Motor 3D pausado mientras consultas el menú táctico', style: TextStyle(color: CaosColors.textMuted)),
          )
        : Caos3DViewport(
            controller: _world3d,
            initialModeCommand: {
              'action': 'set_mode',
              'mode': widget.mode,
              'selfAccountId': CaosApiService.instance.currentAccount?.id,
              'spawn': {'x': _x, 'z': _z},
            },
            onEngineEvent: _handleEngineEvent,
          );

    final topHudBar = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 196,
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: const Color(0xCC0C1015),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: CaosColors.borderSteel),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _vitalBar('SALUD', vit.health, CaosColors.crimsonDanger),
              _vitalBar('HAMBRE', vit.hunger, CaosColors.amberAccent),
              _vitalBar('SED', vit.thirst, CaosColors.waterCyan),
              _vitalBar('ENERGÍA / SUEÑO', vit.sleep, CaosColors.emeraldSafe),
              const SizedBox(height: 3),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Temp: ${vit.bodyTempC.toStringAsFixed(1)}°C',
                    style: const TextStyle(color: CaosColors.textSecondary, fontSize: 10, fontWeight: FontWeight.w700),
                  ),
                  Text(
                    vit.bleeding ? 'SANGRANDO' : vit.sickness != 'ninguna' ? vit.sickness.toUpperCase() : 'ESTABLE',
                    style: TextStyle(
                      color: vit.bleeding || vit.sickness != 'ninguna' ? CaosColors.crimsonDanger : CaosColors.emeraldSafe,
                      fontSize: 9.5,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const Spacer(),
        Flexible(
          flex: 3,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(
              color: const Color(0xCC0C1015),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: CaosColors.borderSteel),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '${_compassCardinal()}  ·  GPS (${_x.toInt()}, ${_z.toInt()})  ·  $_worldClock  ·  ${_weather.toUpperCase()}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: CaosColors.amberBright,
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.8,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  _regionName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: CaosColors.textPrimary, fontSize: 11, fontWeight: FontWeight.w700),
                ),
                if (widget.mode == 'battle_royale')
                  Text(
                    'BATTLE ROYALE (${widget.brSubMode.toUpperCase()} · Escuadrón $_brTeamId) · Vivos: $_brAlive/$_brTotal · Bajas: $_brKills · Zona Fase ${_safeZone?['phase'] ?? 1} (${(_safeZone?['radius'] as num?)?.toInt() ?? 1100}m)',
                    style: TextStyle(
                      color: _outsideSafeZone ? CaosColors.crimsonDanger : CaosColors.emeraldSafe,
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                    ),
                  )
                else if (_activeCrisisTitle.isNotEmpty)
                  Tooltip(
                    message: _activeCrisisDesc,
                    child: Text(
                      'EVENTO GLOBAL: $_activeCrisisTitle · Jugadores cercanos: $_onlineRealPlayers',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: CaosColors.crimsonDanger, fontSize: 9.5, fontWeight: FontWeight.w800),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const Spacer(),
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: const Color(0xCC0C1015),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: CaosColors.borderSteel),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _hudIconBtn(Icons.map_outlined, 'Mapa y GPS', _openMapGpsModal),
              _hudIconBtn(Icons.backpack_outlined, 'Mochila', _openBackpackModal),
              _hudIconBtn(Icons.settings_input_antenna, 'Radio / Teléfono', _openCommsModal),
              if (widget.mode == 'open_world') _hudIconBtn(Icons.construction, 'Refugio / Construir', _openShelterModal),
              _hudIconBtn(Icons.exit_to_app, 'Salir', () async {
                await CaosApiService.instance.disconnectImmediately();
                widget.onExitToMenu();
              }),
            ],
          ),
        ),
      ],
    );

    final bottomBar = Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        if (!_isDesktopLayout)
          _buildMobileJoystick()
        else
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xCC0C1015),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: CaosColors.borderSteel),
            ),
            child: const Text(
              'PC: WASD Mover · Shift Correr · Click Disparar · Click Der Apuntar · E Interactuar · V 1ª/3ª Persona · C Agacharse',
              style: TextStyle(color: CaosColors.textSecondary, fontSize: 11),
            ),
          ),
        const Spacer(),
        if (_interactLabel != null && _isWindowsNative)
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: ElevatedButton.icon(
              onPressed: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'interact'}),
              icon: const Icon(Icons.touch_app, size: 15),
              label: Text('[E] $_interactLabel', style: const TextStyle(fontSize: 11.5)),
            ),
          ),
        Container(
          margin: const EdgeInsets.only(bottom: 4),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: const Color(0xD80E1217),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: CaosColors.borderSteel),
          ),
          child: _drivingVehicleId != null
              ? Text(
                  'VEHÍCULO · ${(_speedMps * 3.6).abs().toInt()} km/h · Gasolina: ${_vehicleFuel?.toStringAsFixed(1) ?? '0.0'} L',
                  style: const TextStyle(color: CaosColors.amberBright, fontSize: 12, fontWeight: FontWeight.w800),
                )
              : Text(
                  activeWpn != null
                      ? '${activeWpn['name']} ${activeWpn['ammo'] != null ? '· Munición: ${activeWpn['ammo']}' : '· Cuerpo a cuerpo'}'
                      : 'DESARMADO (Explora edificios para hallar armas)',
                  style: const TextStyle(color: CaosColors.textPrimary, fontSize: 11.5, fontWeight: FontWeight.w800),
                ),
        ),
        const Spacer(),
        if (!_isDesktopLayout) _buildMobileCombatButtons(),
      ],
    );

    // On Windows PC, WebView2 HWND renders above Flutter Layers — use clean non-overlapping desktop framing.
    if (_isWindowsNative) {
      return Scaffold(
        backgroundColor: CaosColors.bgObsidian,
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
                child: topHudBar,
              ),
              Expanded(child: viewport3d),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 6, 10, 8),
                child: bottomBar,
              ),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: CaosColors.bgObsidian,
      body: Stack(
        fit: StackFit.expand,
        children: [
          viewport3d,
          SafeArea(
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: _isDesktopLayout ? 10 : 8, vertical: _isDesktopLayout ? 6 : 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _isDesktopLayout ? topHudBar : _buildCompactTopHud(vit),
                  const Spacer(),
                  if (_interactLabel != null)
                    Center(
                      child: GestureDetector(
                        onTap: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'interact'}),
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: EdgeInsets.symmetric(horizontal: _isDesktopLayout ? 16 : 12, vertical: _isDesktopLayout ? 9 : 6),
                          decoration: BoxDecoration(
                            color: const Color(0xE61B1510),
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: CaosColors.amberAccent, width: 1.4),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.touch_app, size: 17, color: CaosColors.amberBright),
                              const SizedBox(width: 8),
                              Text(
                                '${_isDesktopLayout ? '[E] ' : ''}$_interactLabel',
                                style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w800),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  _isDesktopLayout ? bottomBar : _buildCompactBottomHud(activeWpn),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _vitalBar(String label, double val, Color color) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label, style: const TextStyle(color: CaosColors.textSecondary, fontSize: 9, fontWeight: FontWeight.w800)),
              Text('${val.toInt()}%', style: const TextStyle(color: CaosColors.textPrimary, fontSize: 9, fontWeight: FontWeight.w800)),
            ],
          ),
          const SizedBox(height: 2),
          ClipRRect(
            borderRadius: BorderRadius.circular(3),
            child: LinearProgressIndicator(
              value: (val / 100.0).clamp(0.0, 1.0),
              minHeight: 5,
              backgroundColor: const Color(0xFF1E242C),
              color: color,
            ),
          ),
        ],
      ),
    );
  }

  Widget _hudIconBtn(IconData icon, String tip, VoidCallback onTap) {
    return IconButton(
      tooltip: tip,
      visualDensity: VisualDensity.compact,
      onPressed: onTap,
      icon: Icon(icon, size: 19, color: CaosColors.textPrimary),
    );
  }

  BoxDecoration _hudBox() => BoxDecoration(
        color: const Color(0xB30C1015),
        borderRadius: BorderRadius.circular(9),
        border: Border.all(color: CaosColors.borderSteel.withValues(alpha: 0.8)),
      );

  Widget _miniVital(IconData icon, double val, Color color) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 3),
      child: Row(
        children: [
          Icon(icon, size: 10, color: color),
          const SizedBox(width: 4),
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(2),
              child: LinearProgressIndicator(
                value: (val / 100.0).clamp(0.0, 1.0),
                minHeight: 4,
                backgroundColor: const Color(0xFF1E242C),
                color: color,
              ),
            ),
          ),
          const SizedBox(width: 4),
          SizedBox(
            width: 20,
            child: Text(
              '${val.toInt()}',
              textAlign: TextAlign.right,
              style: const TextStyle(color: CaosColors.textPrimary, fontSize: 8.5, fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
    );
  }

  Widget _miniIconBtn(IconData icon, String tip, VoidCallback onTap) {
    return IconButton(
      tooltip: tip,
      onPressed: onTap,
      padding: EdgeInsets.zero,
      constraints: const BoxConstraints.tightFor(width: 34, height: 34),
      icon: Icon(icon, size: 17, color: CaosColors.textPrimary),
    );
  }

  Widget _buildCompactTopHud(SurvivalVitals vit) {
    final statusBad = vit.bleeding || vit.sickness != 'ninguna';
    final status = vit.bleeding ? 'SANGRANDO' : statusBad ? vit.sickness.toUpperCase() : 'ESTABLE';
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 128,
          padding: const EdgeInsets.fromLTRB(7, 6, 7, 4),
          decoration: _hudBox(),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _miniVital(Icons.favorite, vit.health, CaosColors.crimsonDanger),
              _miniVital(Icons.restaurant, vit.hunger, CaosColors.amberAccent),
              _miniVital(Icons.water_drop, vit.thirst, CaosColors.waterCyan),
              _miniVital(Icons.bedtime, vit.sleep, CaosColors.emeraldSafe),
              Text(
                '${vit.bodyTempC.toStringAsFixed(1)}°C · $status',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: statusBad ? CaosColors.crimsonDanger : CaosColors.textSecondary,
                  fontSize: 8.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Align(
            alignment: Alignment.topCenter,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: _hudBox(),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${_compassCardinal()} · ${_x.toInt()}, ${_z.toInt()} · $_worldClock',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: CaosColors.amberBright, fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.5),
                  ),
                  Text(
                    _regionName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: CaosColors.textPrimary, fontSize: 9.5, fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Container(
          decoration: _hudBox(),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _miniIconBtn(Icons.map_outlined, 'Mapa y GPS', _openMapGpsModal),
              _miniIconBtn(Icons.backpack_outlined, 'Mochila', _openBackpackModal),
              _miniIconBtn(Icons.settings_input_antenna, 'Radio / Teléfono', _openCommsModal),
              if (widget.mode == 'open_world') _miniIconBtn(Icons.construction, 'Refugio / Construir', _openShelterModal),
              _miniIconBtn(Icons.exit_to_app, 'Salir', () async {
                await CaosApiService.instance.disconnectImmediately();
                widget.onExitToMenu();
              }),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildCompactBottomHud(dynamic activeWpn) {
    final String label = _drivingVehicleId != null
        ? '${(_speedMps * 3.6).abs().toInt()} km/h · ${_vehicleFuel?.toStringAsFixed(1) ?? '0.0'} L'
        : activeWpn != null
            ? '${activeWpn['name']}${activeWpn['ammo'] != null ? ' · ${activeWpn['ammo']}' : ''}'
            : 'DESARMADO';
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        _buildMobileJoystick(),
        const SizedBox(width: 8),
        Expanded(
          child: Align(
            alignment: Alignment.bottomCenter,
            child: Container(
              margin: const EdgeInsets.only(bottom: 2),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: _hudBox(),
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: _drivingVehicleId != null ? CaosColors.amberBright : CaosColors.textPrimary,
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        _buildMobileCombatButtons(),
      ],
    );
  }

  Widget _buildMobileJoystick() {
    const double radius = 46;
    return GestureDetector(
      onPanUpdate: (d) {
        final local = d.localPosition - const Offset(radius, radius);
        final dist = local.distance;
        final clamped = dist > radius ? Offset.fromDirection(local.direction, radius) : local;
        setState(() => _joyDelta = clamped);
        final nx = (clamped.dx / radius).clamp(-1.0, 1.0);
        final ny = (-clamped.dy / radius).clamp(-1.0, 1.0);
        _world3d.sendCommand({
          'action': 'joystick',
          'x': nx,
          'y': ny,
          'sprint': dist > radius * 0.82 && CaosApiService.instance.currentCharacter!.vitals.stamina > 8,
        });
      },
      onPanEnd: (_) {
        setState(() => _joyDelta = Offset.zero);
        _world3d.sendCommand({'action': 'joystick', 'x': 0, 'y': 0, 'sprint': false});
      },
      child: Container(
        width: radius * 2,
        height: radius * 2,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: Colors.black.withValues(alpha: 0.42),
          border: Border.all(color: CaosColors.borderSteel, width: 2),
        ),
        child: Center(
          child: Transform.translate(
            offset: _joyDelta,
            child: Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: CaosColors.amberAccent.withValues(alpha: 0.85),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Thumb arc: the fire button sits in the corner and secondary actions fan around it, never overlapping.
  Widget _buildMobileCombatButtons() {
    const double box = 164, fire = 64, small = 40, arcR = 104;
    const cx = box - fire / 2, cy = box - fire / 2;
    final buttons = <({IconData icon, String label, VoidCallback onTap})>[
      (
        icon: Icons.keyboard_double_arrow_up,
        label: 'SALTAR',
        onTap: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'jump'}),
      ),
      (
        icon: Icons.airline_seat_legroom_reduced,
        label: 'AGACH.',
        onTap: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'crouch'}),
      ),
      (
        icon: Icons.refresh,
        label: 'RECARGA',
        onTap: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'reload'}),
      ),
      (
        icon: Icons.center_focus_strong,
        label: 'MIRA',
        onTap: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'ads'}),
      ),
      (
        icon: _thirdPerson ? Icons.visibility : Icons.person,
        label: _thirdPerson ? '3ªP' : '1ªP',
        onTap: () {
          setState(() => _thirdPerson = !_thirdPerson);
          _world3d.sendCommand({'action': 'action_btn', 'btn': 'camera'});
        },
      ),
    ];
    return SizedBox(
      width: box,
      height: box,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          for (var i = 0; i < buttons.length; i++)
            Builder(builder: (_) {
              final angle = math.pi + (math.pi / 2) * (i / (buttons.length - 1));
              return Positioned(
                left: cx + arcR * math.cos(angle) - small / 2,
                top: cy + arcR * math.sin(angle) - small / 2,
                child: _roundActionBtn(icon: buttons[i].icon, label: buttons[i].label, onTap: buttons[i].onTap, size: small),
              );
            }),
          Positioned(
            right: 0,
            bottom: 0,
            child: GestureDetector(
              onTap: () => _world3d.sendCommand({'action': 'action_btn', 'btn': 'fire'}),
              child: Container(
                width: fire,
                height: fire,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: CaosColors.crimsonDanger.withValues(alpha: 0.82),
                  border: Border.all(color: CaosColors.amberBright, width: 2),
                ),
                child: const Icon(Icons.gps_fixed, color: Colors.white, size: 28),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _roundActionBtn({required IconData icon, required String label, required VoidCallback onTap, double size = 48}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: const Color(0xB312171D),
          border: Border.all(color: CaosColors.borderSteel),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: size * 0.36, color: CaosColors.textPrimary),
            Text(label, style: TextStyle(fontSize: size * 0.155, color: CaosColors.textSecondary, fontWeight: FontWeight.w800)),
          ],
        ),
      ),
    );
  }

  // ==================== MODALS: MAP/GPS, BACKPACK, COMMS, SHELTER ====================
  Future<void> _openMapGpsModal() async {
    setState(() => _modalOpen = true);
    await showDialog(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: CaosColors.surfaceDark,
        child: Container(
          width: 520,
          height: 460,
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'ISLA SAN MARCOS · GPS (${_x.toInt()}, ${_z.toInt()}) · ${_compassCardinal()}',
                    style: const TextStyle(color: CaosColors.amberBright, fontSize: 13, fontWeight: FontWeight.w900),
                  ),
                  IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
                ],
              ),
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: CustomPaint(
                    painter: _WorldGpsMapPainter(
                      px: _x,
                      pz: _z,
                      remotePlayers: _remotePlayers,
                      vehicles: _vehicles,
                      safeZone: _safeZone,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'POIs Isla San Marcos: Nueva Santa Fe (0,20) · Hospital (108,-36) · Comisaría (-108,-38) · Banco (38,-36) · Base Militar (0,-640) · Puerto Bolívar (760,480) · Lomas (-480,-10) · Sabana (540,-120)',
                style: TextStyle(color: CaosColors.textSecondary, fontSize: 10.5),
              ),
            ],
          ),
        ),
      ),
    );
    if (mounted) setState(() => _modalOpen = false);
  }

  Future<void> _openBackpackModal() async {
    final char = CaosApiService.instance.currentCharacter!;
    setState(() => _modalOpen = true);
    await showModalBottomSheet(
      context: context,
      backgroundColor: CaosColors.surfaceDark,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${char.backpackName} · Peso: ${char.currentWeightKg} / ${char.maxBackpackKg} kg',
                style: const TextStyle(color: CaosColors.amberBright, fontSize: 14, fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: char.inventory.isEmpty
                    ? const Center(child: Text('Mochila vacía.', style: TextStyle(color: CaosColors.textSecondary)))
                    : ListView.builder(
                        itemCount: char.inventory.length,
                        itemBuilder: (_, idx) {
                          final it = char.inventory[idx];
                          return ListTile(
                            dense: true,
                            title: Text('${it.name} x${it.qty}', style: const TextStyle(color: CaosColors.textPrimary)),
                            subtitle: Text('${it.weightKg} kg · ${it.category}', style: const TextStyle(color: CaosColors.textMuted)),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (it.category == 'food' || it.category == 'water' || it.category == 'medical')
                                  TextButton(
                                    onPressed: () {
                                      setState(() {
                                        if (it.category == 'food') char.vitals.hunger = (char.vitals.hunger + 34).clamp(0, 100);
                                        if (it.category == 'water') char.vitals.thirst = (char.vitals.thirst + 42).clamp(0, 100);
                                        if (it.category == 'medical') {
                                          char.vitals.health = (char.vitals.health + (it.id == 'item_first_aid' ? 55 : 25)).clamp(0, 100);
                                          char.vitals.bleeding = false;
                                          char.vitals.sickness = 'ninguna';
                                        }
                                        if (it.qty > 1) {
                                          it.qty--;
                                        } else {
                                          char.inventory.removeAt(idx);
                                        }
                                      });
                                      setModal(() {});
                                    },
                                    child: const Text('USAR'),
                                  ),
                                if (it.category.startsWith('weapon') || it.category == 'helmet' || it.category == 'vest')
                                  TextButton(
                                    onPressed: () {
                                      setState(() {
                                        if (it.category == 'weapon_primary') char.equipped['primaryWeapon'] = it.toJson();
                                        if (it.category == 'weapon_secondary') char.equipped['secondaryWeapon'] = it.toJson();
                                        if (it.category == 'weapon_melee') char.equipped['meleeWeapon'] = it.toJson();
                                        if (it.category == 'helmet') char.equipped['helmet'] = it.toJson();
                                        if (it.category == 'vest') char.equipped['vest'] = it.toJson();
                                      });
                                      _world3d.sendCommand({'action': 'update_character', 'equipped': char.equipped});
                                      setModal(() {});
                                    },
                                    child: const Text('EQUIPAR'),
                                  ),
                                IconButton(
                                  icon: const Icon(Icons.delete_outline, size: 18, color: CaosColors.crimsonDanger),
                                  onPressed: () {
                                    setState(() => char.inventory.removeAt(idx));
                                    setModal(() {});
                                  },
                                ),
                              ],
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
    if (mounted) setState(() => _modalOpen = false);
  }

  Future<void> _openCommsModal() async {
    final char = CaosApiService.instance.currentCharacter!;
    final msgCtrl = TextEditingController();
    final targetCtrl = TextEditingController(text: char.radioFreq);
    String chType = 'radio'; // proximity | radio | phone | channel
    setState(() => _modalOpen = true);

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CaosColors.surfaceDark,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: SizedBox(
            height: 360,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'COMUNICACIONES · Mi Tel: ${CaosApiService.instance.currentAccount?.phoneNumber} · Radio ${char.radioFreq} MHz',
                      style: const TextStyle(color: CaosColors.amberBright, fontSize: 12, fontWeight: FontWeight.w900),
                    ),
                    GestureDetector(
                      onTapDown: (_) async {
                        setModal(() => _pttActive = true);
                        await CaosApiService.instance.sendComms({
                          'channelType': 'proximity',
                          'channelKey': 'local',
                          'x': _x,
                          'z': _z,
                          'content': '[VOZ PROXIMIDAD EN VIVO <= 45m]',
                        });
                      },
                      onTapUp: (_) => setModal(() => _pttActive = false),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: _pttActive ? CaosColors.crimsonDanger : CaosColors.panelCharcoal,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: CaosColors.amberAccent),
                        ),
                        child: Text(
                          _pttActive ? 'TRANSMITIENDO VOZ...' : 'PULSAR VOZ PROX.',
                          style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final c in [
                      ('radio', 'Radio Frecuencia'),
                      ('proximity', 'Proximidad (45m)'),
                      ('phone', 'Teléfono / SMS'),
                      ('channel', 'Canal Global'),
                    ])
                      ChoiceChip(
                        label: Text(c.$2, style: const TextStyle(fontSize: 11)),
                        selected: chType == c.$1,
                        onSelected: (_) {
                          setModal(() {
                            chType = c.$1;
                            if (chType == 'radio') targetCtrl.text = char.radioFreq;
                            if (chType == 'phone') targetCtrl.text = '0414-';
                          });
                        },
                      ),
                  ],
                ),
                if (chType == 'radio' || chType == 'phone') ...[
                  const SizedBox(height: 6),
                  TextField(
                    controller: targetCtrl,
                    decoration: InputDecoration(
                      isDense: true,
                      labelText: chType == 'radio' ? 'Frecuencia MHz (ej. 104.5, 146.52)' : 'Número telefónico destino',
                    ),
                    onSubmitted: (v) {
                      if (chType == 'radio') setState(() => char.radioFreq = v.trim());
                    },
                  ),
                ],
                const SizedBox(height: 8),
                Expanded(
                  child: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(color: CaosColors.bgObsidian, borderRadius: BorderRadius.circular(8)),
                    child: ListView.builder(
                      itemCount: _commsLog.length,
                      itemBuilder: (_, i) {
                        final m = _commsLog[i];
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 2),
                          child: Text(
                            '[${m['channel_type']?.toString().toUpperCase()} ${m['channel_key']}] ${m['sender_name']}: ${m['content']}',
                            style: const TextStyle(color: CaosColors.textPrimary, fontSize: 11.5),
                          ),
                        );
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: msgCtrl,
                        decoration: const InputDecoration(isDense: true, hintText: 'Transmitir mensaje...'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: () async {
                        if (msgCtrl.text.trim().isEmpty) return;
                        if (chType == 'radio') char.radioFreq = targetCtrl.text.trim();
                        await CaosApiService.instance.sendComms({
                          'channelType': chType,
                          'channelKey': targetCtrl.text.trim(),
                          'x': _x,
                          'z': _z,
                          'content': msgCtrl.text.trim(),
                        });
                        msgCtrl.clear();
                        await _networkTick();
                        setModal(() {});
                      },
                      child: const Text('ENVIAR'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (mounted) setState(() => _modalOpen = false);
  }

  Future<void> _openShelterModal() async {
    final titleCtrl = TextEditingController(text: 'Refugio de ${CaosApiService.instance.currentAccount?.name}');
    final pinCtrl = TextEditingController(text: '2580');
    setState(() => _modalOpen = true);

    await showModalBottomSheet(
      context: context,
      backgroundColor: CaosColors.surfaceDark,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'CONSTRUCCIÓN, PROPIEDADES Y BARRICADAS PERSISTENTES',
              style: TextStyle(color: CaosColors.amberBright, fontSize: 13, fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 10),
            TextField(controller: titleCtrl, decoration: const InputDecoration(isDense: true, labelText: 'Nombre del Refugio / Territorio')),
            const SizedBox(height: 8),
            TextField(controller: pinCtrl, decoration: const InputDecoration(isDense: true, labelText: 'Código de Cerradura')),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ElevatedButton.icon(
                  onPressed: () async {
                    await CaosApiService.instance.propertyAction({
                      'action': 'claim_new',
                      'title': titleCtrl.text.trim(),
                      'regionId': _regionId,
                      'x': _x,
                      'y': _y,
                      'z': _z,
                      'lockCode': pinCtrl.text.trim(),
                    });
                    _world3d.sendCommand({'action': 'action_btn', 'btn': 'build_barricade', 'modelId': 'bld_armoured_door'});
                    if (ctx.mounted) Navigator.pop(ctx);
                    _toast('Propiedad reclamada y puerta con cerradura instalada en el mundo persistente.');
                  },
                  icon: const Icon(Icons.lock_outline, size: 16),
                  label: const Text('RECLAMAR TERRENO / REFUGIO'),
                ),
                OutlinedButton.icon(
                  onPressed: () {
                    _world3d.sendCommand({'action': 'action_btn', 'btn': 'build_barricade', 'modelId': 'prop_plank_floor'});
                    Navigator.pop(ctx);
                    _toast('Barricada / plataforma de madera instalada.');
                  },
                  icon: const Icon(Icons.shield_outlined, size: 16),
                  label: const Text('INSTALAR BARRICADA'),
                ),
                OutlinedButton.icon(
                  onPressed: () {
                    _world3d.sendCommand({'action': 'action_btn', 'btn': 'build_barricade', 'modelId': 'prop_campfire'});
                    Navigator.pop(ctx);
                    _toast('Fogata encendida para calor y descanso.');
                  },
                  icon: const Icon(Icons.local_fire_department_outlined, size: 16),
                  label: const Text('ENCENDER FOGATA'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
    if (mounted) setState(() => _modalOpen = false);
  }
}

class _WorldGpsMapPainter extends CustomPainter {
  final double px;
  final double pz;
  final List<dynamic> remotePlayers;
  final List<dynamic> vehicles;
  final Map<String, dynamic>? safeZone;

  _WorldGpsMapPainter({
    required this.px,
    required this.pz,
    required this.remotePlayers,
    required this.vehicles,
    this.safeZone,
  });

  Offset _toCanvas(double wx, double wz, Size size) {
    final nx = (wx + 1600) / 3200;
    final nz = (wz + 1600) / 3200;
    return Offset(nx * size.width, nz * size.height);
  }

  @override
  void paint(Canvas canvas, Size size) {
    // Deep ocean surrounding Isla Soberana de San Marcos
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF0A2438));

    // Island landmass + coastal beach contour
    final center = Offset(size.width * 0.5, size.height * 0.5);
    canvas.drawOval(
      Rect.fromCenter(center: center, width: size.width * 0.78, height: size.height * 0.76),
      Paint()..color = const Color(0xFF8E7B58),
    );
    canvas.drawOval(
      Rect.fromCenter(center: center, width: size.width * 0.72, height: size.height * 0.70),
      Paint()..color = const Color(0xFF233728),
    );

    final gridPaint = Paint()
      ..color = const Color(0x229AA3AD)
      ..strokeWidth = 1;
    for (int i = 1; i < 8; i++) {
      canvas.drawLine(Offset(size.width * i / 8, 0), Offset(size.width * i / 8, size.height), gridPaint);
      canvas.drawLine(Offset(0, size.height * i / 8), Offset(size.width, size.height * i / 8), gridPaint);
    }

    // Isla San Marcos Regions
    final regions = [
      ('Nueva Santa Fe', 0.0, 20.0, const Color(0x884E5A65)),
      ('Lomas Mirador', -480.0, -10.0, const Color(0x888A5A36)),
      ('La Cumbre (Militar)', 0.0, -640.0, const Color(0x884A6B46)),
      ('Sabana Orinoco', 540.0, -120.0, const Color(0x8856783A)),
      ('Puerto Bolívar', 760.0, 480.0, const Color(0x882E6F8E)),
      ('Dunas Paraguaná', -600.0, 520.0, const Color(0x88A67C3E)),
    ];
    for (final r in regions) {
      final c = _toCanvas(r.$2, r.$3, size);
      canvas.drawCircle(c, size.width * 0.09, Paint()..color = r.$4);
      final tp = TextPainter(
        text: TextSpan(text: r.$1, style: const TextStyle(color: CaosColors.textPrimary, fontSize: 9.5, fontWeight: FontWeight.w800)),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(canvas, c - Offset(tp.width / 2, tp.height / 2));
    }

    // Safe Zone (Battle Royale)
    if (safeZone != null) {
      final sc = _toCanvas((safeZone!['x'] as num?)?.toDouble() ?? 0, (safeZone!['z'] as num?)?.toDouble() ?? 0, size);
      final sr = (((safeZone!['radius'] as num?)?.toDouble() ?? 1100) / 3200) * size.width;
      canvas.drawCircle(
        sc,
        sr,
        Paint()
          ..color = CaosColors.amberAccent
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
    }

    // Vehicles
    for (final v in vehicles) {
      final vc = _toCanvas((v['x'] as num?)?.toDouble() ?? 0, (v['z'] as num?)?.toDouble() ?? 0, size);
      canvas.drawRect(Rect.fromCenter(center: vc, width: 5, height: 5), Paint()..color = CaosColors.waterCyan);
    }

    // Player GPS Dot
    final me = _toCanvas(px, pz, size);
    canvas.drawCircle(me, 6, Paint()..color = CaosColors.amberBright);
    canvas.drawCircle(me, 11, Paint()..color = CaosColors.amberAccent.withValues(alpha: 0.35));
  }

  @override
  bool shouldRepaint(covariant _WorldGpsMapPainter oldDelegate) => true;
}
