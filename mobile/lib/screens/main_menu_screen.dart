import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/caos_theme.dart';
import '../core/models.dart';
import '../services/caos_api_service.dart';
import '../services/resource_sync_service.dart';
import '../widgets/caos_3d_viewport.dart';

class MainMenuScreen extends StatefulWidget {
  final void Function({required String mode, String? brSubMode, String? duoCode}) onEnterWorld;
  final VoidCallback onOpenCustomizer;
  final VoidCallback onReverifyResources;
  final VoidCallback onLoggedOut;

  const MainMenuScreen({
    super.key,
    required this.onEnterWorld,
    required this.onOpenCustomizer,
    required this.onReverifyResources,
    required this.onLoggedOut,
  });

  @override
  State<MainMenuScreen> createState() => _MainMenuScreenState();
}

class _MainMenuScreenState extends State<MainMenuScreen> {
  final Caos3DController _menu3d = Caos3DController();
  int _activeDrawerTab = 0;
  // 0: Mundo, 1: Perfil, 2: Mochila, 3: 3D, 4: Amigos, 5: Economía, 6: Propiedades, 7: Configuración, 8: Catálogo
  String _quality = 'high';
  double _resolutionScale = 1.0;
  int _localBytes = 0;
  bool _modalOpen = false;
  final TextEditingController _duoCodeCtrl = TextEditingController();

  bool get _isWindowsNative => !kIsWeb && defaultTargetPlatform == TargetPlatform.windows;

  @override
  void initState() {
    super.initState();
    _loadPrefsAndStorage();
  }

  Future<void> _loadPrefsAndStorage() async {
    final prefs = await SharedPreferences.getInstance();
    final isTouch = !kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);
    final q = prefs.getString('caos_quality') ?? (isTouch ? 'medium' : 'high');
    final rs = prefs.getDouble('caos_res_scale') ?? (isTouch ? 0.85 : 1.0);
    final used = await ResourceSyncService.instance.getLocalStorageUsedBytes();
    if (!mounted) return;
    setState(() {
      _quality = q;
      _resolutionScale = rs;
      _localBytes = used;
    });
  }

  void _syncCharacterStage() {
    final c = CaosApiService.instance.currentCharacter;
    if (c == null) return;
    _menu3d.sendCommand({
      'action': 'update_character',
      'appearance': c.appearance.toJson(),
      'backpackId': c.backpackId,
      'equipped': c.equipped,
    });
    _menu3d.sendCommand({
      'action': 'set_quality',
      'quality': _quality,
      'resolutionScale': _resolutionScale,
    });
  }

  @override
  void dispose() {
    _duoCodeCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final acc = CaosApiService.instance.currentAccount!;
    final char = CaosApiService.instance.currentCharacter!;
    final isWide = MediaQuery.of(context).size.width > 820;

    final topBar = Container(
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xE80C1016), Color(0xDC131922)],
        ),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CaosColors.borderSteel),
        boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 10, offset: Offset(0, 3))],
      ),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: Image.asset('assets/branding/caos_icon.png', width: 28, height: 28, fit: BoxFit.cover),
          ),
          const SizedBox(width: 10),
          const Text(
            'CAOS',
            style: TextStyle(
              color: CaosColors.textPrimary,
              fontSize: 19,
              fontWeight: FontWeight.w900,
              letterSpacing: 3.5,
            ),
          ),
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
            decoration: BoxDecoration(
              color: CaosColors.amberAccent.withValues(alpha: 0.2),
              borderRadius: BorderRadius.circular(4),
              border: Border.all(color: CaosColors.amberAccent.withValues(alpha: 0.45)),
            ),
            child: const Text(
              'OND-S',
              style: TextStyle(color: CaosColors.amberBright, fontSize: 10, fontWeight: FontWeight.w800),
            ),
          ),
          const Spacer(),
          _topStat(Icons.person_outline, acc.name),
          const SizedBox(width: 10),
          _topStat(Icons.shield_outlined, 'Rep: ${acc.reputation}'),
          const SizedBox(width: 10),
          _topStat(Icons.backpack_outlined, '${char.currentWeightKg}/${char.maxBackpackKg.toInt()} kg'),
        ],
      ),
    );

    final viewport3d = _modalOpen && _isWindowsNative
        ? Container(
            color: CaosColors.bgObsidian,
            alignment: Alignment.center,
            child: const Text('Vista 3D en pausa durante ventana modal', style: TextStyle(color: CaosColors.textMuted)),
          )
        : Caos3DViewport(
            controller: _menu3d,
            initialModeCommand: const {'action': 'set_mode', 'mode': 'preview'},
            onEngineEvent: (ev) {
              if (ev['type'] == 'engine_ready') _syncCharacterStage();
            },
          );

    if (_isWindowsNative) {
      return Scaffold(
        backgroundColor: CaosColors.bgObsidian,
        body: SafeArea(
          child: Column(
            children: [
              topBar,
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SizedBox(
                        width: 245,
                        child: SingleChildScrollView(child: _buildNavList()),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            decoration: BoxDecoration(
                              border: Border.all(color: CaosColors.borderSteel),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: viewport3d,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      SizedBox(width: 470, child: _buildActivePanel(acc, char)),
                    ],
                  ),
                ),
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
            child: Column(
              children: [
                topBar,
                Expanded(
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final maxH = constraints.maxHeight - 20;
                      final rightW = (constraints.maxWidth * 0.40).clamp(320.0, 420.0);
                      return Padding(
                        padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                        child: isWide
                            ? Row(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  ConstrainedBox(
                                    constraints: BoxConstraints(maxHeight: maxH, maxWidth: 220),
                                    child: SingleChildScrollView(child: _buildNavList()),
                                  ),
                                  const Spacer(),
                                  ConstrainedBox(
                                    constraints: BoxConstraints(maxHeight: maxH),
                                    child: SizedBox(width: rightW, child: _buildActivePanel(acc, char)),
                                  ),
                                ],
                              )
                            : Column(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  Expanded(
                                    child: Align(
                                      alignment: Alignment.bottomCenter,
                                      child: ConstrainedBox(
                                        constraints: BoxConstraints(maxHeight: (maxH - 64).clamp(180.0, 340.0)),
                                        child: _buildActivePanel(acc, char),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  _buildCompactBottomNav(),
                                ],
                              ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _topStat(IconData icon, String text) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: CaosColors.amberAccent),
        const SizedBox(width: 4),
        Text(
          text,
          style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12, fontWeight: FontWeight.w700),
        ),
      ],
    );
  }

  Widget _buildNavList() {
    final items = [
      (0, Icons.public, 'ACCESO AL MUNDO'),
      (1, Icons.analytics_outlined, 'PERFIL Y ESTADÍSTICAS'),
      (2, Icons.backpack_outlined, 'MOCHILA E INVENTARIO'),
      (3, Icons.face_retouching_natural, 'PERSONALIZACIÓN 3D'),
      (4, Icons.groups_outlined, 'AMIGOS Y SOCIAL'),
      (5, Icons.handshake_outlined, 'ECONOMÍA JUGADORES'),
      (6, Icons.home_work_outlined, 'PROPIEDADES'),
      (8, Icons.collections_bookmark_outlined, 'CATÁLOGO DE RECURSOS'),
      (7, Icons.settings_outlined, 'CONFIGURACIÓN'),
    ];
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: const Color(0xDD0E1217),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: items.map((it) {
          final sel = _activeDrawerTab == it.$1;
          return InkWell(
            onTap: () {
              if (it.$1 == 3) {
                widget.onOpenCustomizer();
              } else {
                setState(() => _activeDrawerTab = it.$1);
              }
            },
            child: Container(
              margin: const EdgeInsets.symmetric(vertical: 2),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              decoration: BoxDecoration(
                color: sel ? CaosColors.amberAccent.withValues(alpha: 0.22) : Colors.transparent,
                borderRadius: BorderRadius.circular(8),
                border: sel ? Border.all(color: CaosColors.amberAccent) : null,
              ),
              child: Row(
                children: [
                  Icon(it.$2, size: 17, color: sel ? CaosColors.amberBright : CaosColors.textSecondary),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      it.$3,
                      style: TextStyle(
                        color: sel ? CaosColors.amberBright : CaosColors.textPrimary,
                        fontSize: 11.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildCompactBottomNav() {
    final tabs = [
      (0, Icons.public, 'Mundo'),
      (1, Icons.person, 'Perfil'),
      (2, Icons.backpack, 'Mochila'),
      (3, Icons.tune, '3D'),
      (4, Icons.groups, 'Amigos'),
      (5, Icons.handshake, 'Comercio'),
      (6, Icons.domain, 'Tierras'),
      (8, Icons.collections_bookmark, 'Catálogo'),
      (7, Icons.settings, 'Ajustes'),
    ];
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 6),
      decoration: BoxDecoration(
        color: const Color(0xEB0E1217),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: tabs.map((t) {
            final sel = _activeDrawerTab == t.$1;
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: InkWell(
                onTap: () {
                  if (t.$1 == 3) {
                    widget.onOpenCustomizer();
                  } else {
                    setState(() => _activeDrawerTab = t.$1);
                  }
                },
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: sel ? CaosColors.amberAccent.withValues(alpha: 0.22) : Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(t.$2, size: 18, color: sel ? CaosColors.amberBright : CaosColors.textSecondary),
                      const SizedBox(height: 2),
                      Text(
                        t.$3,
                        style: TextStyle(
                          fontSize: 10,
                          color: sel ? CaosColors.amberBright : CaosColors.textSecondary,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          }).toList(),
        ),
      ),
    );
  }

  Widget _buildActivePanel(PlayerAccount acc, CharacterData char) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xE8101419),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: switch (_activeDrawerTab) {
        0 => _buildWorldAccessPanel(char),
        1 => _buildProfileStatsPanel(acc, char),
        2 => _buildInventoryPanel(char),
        4 => const _SocialMenuSubpanel(),
        5 => _EconomyMenuSubpanel(onModalChanged: (open) => setState(() => _modalOpen = open)),
        6 => const _PropertiesMenuSubpanel(),
        7 => _buildSettingsPanel(),
        8 => _AssetCatalogSubpanel(onModalChanged: (open) => setState(() => _modalOpen = open)),
        _ => _buildWorldAccessPanel(char),
      },
    );
  }

  Widget _buildWorldAccessPanel(CharacterData char) {
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text(
            'SELECCIONAR EXPERIENCIA',
            style: TextStyle(color: CaosColors.amberBright, fontSize: 12.5, fontWeight: FontWeight.w900, letterSpacing: 1.4),
          ),
          const SizedBox(height: 2),
          Text(
            'Ubicación: ${char.position['region']} · 100% Jugadores Reales',
            style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11),
          ),
          const SizedBox(height: 8),
          _modeCard(
            title: 'MUNDO LIBRE + SUPERVIVENCIA',
            subtitle: 'Universo persistente: hambre, sed, sueño, clima, refugios, vehículos y comercio real.',
            badge: 'PERSISTENTE',
            color: CaosColors.amberAccent,
            onTap: () => widget.onEnterWorld(mode: 'open_world'),
          ),
          const SizedBox(height: 8),
          _modeCard(
            title: 'BATTLE ROYALE — DÚOS',
            subtitle: 'Hasta 50 jugadores reales en parejas. Zona segura y botín en edificios.',
            badge: '50 JUGADORES · DÚOS',
            color: CaosColors.crimsonDanger,
            onTap: () => widget.onEnterWorld(
              mode: 'battle_royale',
              brSubMode: 'duos',
              duoCode: _duoCodeCtrl.text.trim().isEmpty ? null : _duoCodeCtrl.text.trim(),
            ),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _duoCodeCtrl,
            decoration: const InputDecoration(
              labelText: 'Código de Dúo con amigo (opcional)',
              isDense: true,
              contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              prefixIcon: Icon(Icons.group_add_outlined, size: 17, color: CaosColors.amberAccent),
            ),
          ),
          const SizedBox(height: 8),
          _modeCard(
            title: 'BATTLE ROYALE — INDIVIDUAL',
            subtitle: 'Hasta 50 supervivientes reales, todos contra todos en el territorio colapsado.',
            badge: '50 JUGADORES · SOLO',
            color: const Color(0xFFB55A2A),
            onTap: () => widget.onEnterWorld(mode: 'battle_royale', brSubMode: 'solo'),
          ),
        ],
      ),
    );
  }

  Widget _modeCard({
    required String title,
    required String subtitle,
    required String badge,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: CaosColors.panelCharcoal,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: color.withValues(alpha: 0.7)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(color: color.withValues(alpha: 0.25), borderRadius: BorderRadius.circular(4)),
                  child: Text(badge, style: TextStyle(color: color, fontSize: 9.5, fontWeight: FontWeight.w900)),
                ),
                const Spacer(),
                Icon(Icons.arrow_forward_ios_rounded, size: 14, color: color),
              ],
            ),
            const SizedBox(height: 6),
            Text(title, style: const TextStyle(color: CaosColors.textPrimary, fontSize: 13, fontWeight: FontWeight.w900)),
            const SizedBox(height: 3),
            Text(subtitle, style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11, height: 1.3)),
          ],
        ),
      ),
    );
  }

  Widget _buildProfileStatsPanel(PlayerAccount acc, CharacterData char) {
    final st = acc.stats;
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(acc.name, style: const TextStyle(color: CaosColors.textPrimary, fontSize: 17, fontWeight: FontWeight.w900)),
          const SizedBox(height: 3),
          Text(
            'Teléfono Superviviente: ${acc.phoneNumber} · ${acc.reputationRank}',
            style: const TextStyle(color: CaosColors.amberBright, fontSize: 12, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _kvBox('Salud', '${char.vitals.health.toInt()}%'),
              _kvBox('Bajas reales', '${st['kills'] ?? 0}'),
              _kvBox('Muertes', '${st['deaths'] ?? 0}'),
              _kvBox('Victorias BR', '${st['brWins'] ?? 0}'),
              _kvBox('Partidas BR', '${st['brMatches'] ?? 0}'),
              _kvBox('Comercios', '${st['tradesCompleted'] ?? 0}'),
              _kvBox('Refugios', '${st['buildingsClaimed'] ?? 0}'),
              _kvBox('Fondos trueque', '${acc.credits}'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _kvBox(String k, String v) {
    return Container(
      width: 118,
      padding: const EdgeInsets.all(9),
      decoration: BoxDecoration(
        color: CaosColors.panelCharcoal,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(k, style: const TextStyle(color: CaosColors.textMuted, fontSize: 10.5)),
          const SizedBox(height: 2),
          Text(v, style: const TextStyle(color: CaosColors.textPrimary, fontSize: 14, fontWeight: FontWeight.w900)),
        ],
      ),
    );
  }

  Widget _buildInventoryPanel(CharacterData char) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '${char.backpackName} · ${char.currentWeightKg} / ${char.maxBackpackKg} kg',
          style: const TextStyle(color: CaosColors.amberBright, fontSize: 12.5, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        const Text(
          'Almacenamiento único en mochila (sin almacenes personales externos). Si mueres, todo cae al mundo.',
          style: TextStyle(color: CaosColors.textMuted, fontSize: 10.5),
        ),
        const SizedBox(height: 8),
        Expanded(
          child: char.inventory.isEmpty
              ? const Center(
                  child: Text(
                    'Mochila vacía. Explora hospitales, comisarías y edificios abandonados.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: CaosColors.textSecondary, fontSize: 12),
                  ),
                )
              : ListView.builder(
                  itemCount: char.inventory.length,
                  itemBuilder: (_, i) {
                    final item = char.inventory[i];
                    return ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text('${item.name} x${item.qty}', style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12.5)),
                      subtitle: Text('${item.weightKg} kg c/u · ${item.category}', style: const TextStyle(color: CaosColors.textMuted, fontSize: 11)),
                      trailing: item.category.startsWith('weapon') || item.category == 'helmet' || item.category == 'vest'
                          ? TextButton(
                              onPressed: () {
                                setState(() {
                                  if (item.category == 'weapon_primary') char.equipped['primaryWeapon'] = item.toJson();
                                  if (item.category == 'weapon_secondary') char.equipped['secondaryWeapon'] = item.toJson();
                                  if (item.category == 'weapon_melee') char.equipped['meleeWeapon'] = item.toJson();
                                  if (item.category == 'helmet') char.equipped['helmet'] = item.toJson();
                                  if (item.category == 'vest') char.equipped['vest'] = item.toJson();
                                });
                                _syncCharacterStage();
                                CaosApiService.instance.syncOpenWorld();
                              },
                              child: const Text('EQUIPAR'),
                            )
                          : null,
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildSettingsPanel() {
    final mbUsed = (_localBytes / (1024 * 1024)).toStringAsFixed(2);
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('CALIDAD GRÁFICA, LOD Y HARDWARE', style: TextStyle(color: CaosColors.amberBright, fontSize: 12, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'low', label: Text('Bajo')),
              ButtonSegment(value: 'medium', label: Text('Medio')),
              ButtonSegment(value: 'high', label: Text('Alto')),
              ButtonSegment(value: 'ultra', label: Text('Ultra')),
            ],
            selected: {_quality},
            onSelectionChanged: (s) async {
              final q = s.first;
              setState(() => _quality = q);
              _menu3d.sendCommand({'action': 'set_quality', 'quality': q, 'resolutionScale': _resolutionScale});
              final prefs = await SharedPreferences.getInstance();
              await prefs.setString('caos_quality', q);
            },
          ),
          const SizedBox(height: 12),
          Text(
            'ESCALA DE RESOLUCIÓN 3D (${(_resolutionScale * 100).toInt()}%)',
            style: const TextStyle(color: CaosColors.amberBright, fontSize: 11.5, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 6),
          SegmentedButton<double>(
            segments: const [
              ButtonSegment(value: 0.6, label: Text('60%')),
              ButtonSegment(value: 0.75, label: Text('75%')),
              ButtonSegment(value: 1.0, label: Text('100%')),
              ButtonSegment(value: 1.25, label: Text('125%')),
            ],
            selected: {_resolutionScale},
            onSelectionChanged: (s) async {
              final rs = s.first;
              setState(() => _resolutionScale = rs);
              _menu3d.sendCommand({'action': 'set_quality', 'quality': _quality, 'resolutionScale': rs});
              final prefs = await SharedPreferences.getInstance();
              await prefs.setDouble('caos_res_scale', rs);
            },
          ),
          const SizedBox(height: 14),
          Text(
            'Biblioteca offline instalada en disco: $mbUsed MB verificados',
            style: const TextStyle(color: CaosColors.textSecondary, fontSize: 12),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: widget.onReverifyResources,
            icon: const Icon(Icons.verified_outlined, size: 17),
            label: const Text('VERIFICAR / ACTUALIZAR RECURSOS LOCALES'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () async {
              await CaosApiService.instance.disconnectImmediately();
              await CaosApiService.instance.clearSession();
              widget.onLoggedOut();
            },
            style: OutlinedButton.styleFrom(foregroundColor: CaosColors.crimsonDanger),
            icon: const Icon(Icons.logout, size: 17),
            label: const Text('DESCONECTARSE Y GUARDAR PROGRESO'),
          ),
        ],
      ),
    );
  }
}

class _AssetCatalogSubpanel extends StatefulWidget {
  final void Function(bool open)? onModalChanged;
  const _AssetCatalogSubpanel({this.onModalChanged});

  @override
  State<_AssetCatalogSubpanel> createState() => _AssetCatalogSubpanelState();
}

class _AssetCatalogSubpanelState extends State<_AssetCatalogSubpanel> {
  List<ResourceCatalogItem> _items = [];
  bool _loading = true;
  String _search = '';
  String _selectedCat = 'all';

  @override
  void initState() {
    super.initState();
    _loadCatalog();
  }

  Future<void> _loadCatalog() async {
    final list = await ResourceSyncService.instance.getCatalogWithLocalStatus();
    if (!mounted) return;
    setState(() {
      _items = list;
      _loading = false;
    });
  }

  Future<void> _openInstallPackDialog() async {
    final pathCtrl = TextEditingController();
    widget.onModalChanged?.call(true);
    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaosColors.surfaceDark,
        title: const Text('Instalar Paquete Adicional de Recursos'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Ingresa la ruta local de una carpeta o archivo .zip con nuevos modelos (.glb), texturas (.jpg/.png), audio (.ogg/.wav/.mp3) o HDRIs sin reinstalar CAOS:',
              style: TextStyle(color: CaosColors.textSecondary, fontSize: 12),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: pathCtrl,
              decoration: const InputDecoration(
                hintText: r'Ej: C:\Users\USER\Desktop\pack_extra.zip',
                isDense: true,
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('CANCELAR')),
          ElevatedButton(
            onPressed: () async {
              final res = await ResourceSyncService.instance.installAdditionalResourcePack(pathCtrl.text);
              if (ctx.mounted) {
                Navigator.pop(ctx);
              }
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.message)));
              }
              _loadCatalog();
            },
            child: const Text('INSTALAR PAQUETE'),
          ),
        ],
      ),
    );
    widget.onModalChanged?.call(false);
  }

  IconData _iconForCategory(String cat) {
    final c = cat.toLowerCase();
    if (c.contains('animal')) return Icons.pets;
    if (c.contains('weapon')) return Icons.gps_fixed;
    if (c.contains('vehicle') || c.contains('aviation')) return Icons.directions_car;
    if (c.contains('texture')) return Icons.texture;
    if (c.contains('hdri')) return Icons.wb_sunny_outlined;
    if (c.contains('music')) return Icons.music_note;
    if (c.contains('sfx') || c.contains('audio')) return Icons.volume_up;
    if (c.contains('effect')) return Icons.local_fire_department;
    if (c.contains('font') || c.contains('ui')) return Icons.palette_outlined;
    return Icons.view_in_ar;
  }

  Widget _buildPreviewThumb(ResourceCatalogItem item) {
    final e = item.entry;
    final port = ResourceSyncService.instance.serverPort;
    final isImg = e.relativePath.endsWith('.jpg') || e.relativePath.endsWith('.png') || e.relativePath.endsWith('.webp');
    if (isImg && item.isDownloadedLocally && port > 0 && !kIsWeb) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: Image.network(
          'http://127.0.0.1:$port/resources/${e.relativePath}',
          width: 46,
          height: 46,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => _fallbackThumb(e.category),
        ),
      );
    }
    return _fallbackThumb(e.category);
  }

  Widget _fallbackThumb(String cat) {
    return Container(
      width: 46,
      height: 46,
      decoration: BoxDecoration(
        color: CaosColors.panelCharcoal,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: Icon(_iconForCategory(cat), color: CaosColors.amberBright, size: 22),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final categories = ['all', ..._items.map((i) => i.entry.category).toSet().toList()..sort()];
    final filtered = _items.where((it) {
      if (_selectedCat != 'all' && it.entry.category != _selectedCat) return false;
      if (_search.isNotEmpty) {
        final q = _search.toLowerCase();
        return it.entry.name.toLowerCase().contains(q) ||
            it.entry.category.toLowerCase().contains(q) ||
            it.entry.license.toLowerCase().contains(q);
      }
      return true;
    }).toList();

    final downloadedCnt = _items.where((i) => i.isDownloadedLocally).length;
    final integratedCnt = _items.where((i) => i.entry.integrated).length;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Expanded(
              child: Text(
                'CATÁLOGO DE RECURSOS OFFLINE',
                style: TextStyle(color: CaosColors.amberBright, fontSize: 12, fontWeight: FontWeight.w900),
              ),
            ),
            TextButton.icon(
              onPressed: _openInstallPackDialog,
              icon: const Icon(Icons.add_box_outlined, size: 15),
              label: const Text('PAQUETE EXTRA', style: TextStyle(fontSize: 10.5)),
            ),
          ],
        ),
        Text(
          'Total: ${_items.length} · En dispositivo: $downloadedCnt · Integrados: $integratedCnt',
          style: const TextStyle(color: CaosColors.textSecondary, fontSize: 10.5),
        ),
        const SizedBox(height: 6),
        Row(
          children: [
            Expanded(
              child: TextField(
                onChanged: (v) => setState(() => _search = v.trim()),
                decoration: const InputDecoration(
                  hintText: 'Buscar recurso, formato o licencia...',
                  isDense: true,
                  prefixIcon: Icon(Icons.search, size: 16),
                ),
              ),
            ),
            const SizedBox(width: 8),
            DropdownButton<String>(
              value: categories.contains(_selectedCat) ? _selectedCat : 'all',
              dropdownColor: CaosColors.surfaceDark,
              style: const TextStyle(color: CaosColors.textPrimary, fontSize: 11.5),
              items: categories.map((c) => DropdownMenuItem(value: c, child: Text(c == 'all' ? 'Todas' : c))).toList(),
              onChanged: (v) => setState(() => _selectedCat = v ?? 'all'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Expanded(
          child: ListView.separated(
            itemCount: filtered.length,
            separatorBuilder: (_, _) => const Divider(color: CaosColors.borderSteel, height: 10),
            itemBuilder: (_, idx) {
              final item = filtered[idx];
              final e = item.entry;
              final sizeKb = item.localFileBytes > 1024 * 1024
                  ? '${(item.localFileBytes / (1024 * 1024)).toStringAsFixed(2)} MB'
                  : '${(item.localFileBytes / 1024).toStringAsFixed(1)} KB';
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _buildPreviewThumb(item),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          e.name,
                          style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${e.category} · ${e.format} · $sizeKb',
                          style: const TextStyle(color: CaosColors.amberBright, fontSize: 10.5, fontWeight: FontWeight.w700),
                        ),
                        Text(
                          'Licencia: ${e.license} · Origen: ${e.sourcePage}',
                          style: const TextStyle(color: CaosColors.textSecondary, fontSize: 10),
                        ),
                        const SizedBox(height: 2),
                        Row(
                          children: [
                            _statusPill(item.isDownloadedLocally ? 'Descargado' : 'Pendiente', item.isDownloadedLocally),
                            const SizedBox(width: 6),
                            _statusPill(e.integrated ? 'Integrado' : 'En espera', e.integrated),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _statusPill(String text, bool ok) {
    final c = ok ? CaosColors.emeraldSafe : CaosColors.amberAccent;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: c.withValues(alpha: 0.6)),
      ),
      child: Text(text, style: TextStyle(color: c, fontSize: 9.5, fontWeight: FontWeight.w800)),
    );
  }
}

class _SocialMenuSubpanel extends StatefulWidget {
  const _SocialMenuSubpanel();

  @override
  State<_SocialMenuSubpanel> createState() => _SocialMenuSubpanelState();
}

class _SocialMenuSubpanelState extends State<_SocialMenuSubpanel> {
  final _targetCtrl = TextEditingController();
  final _groupCtrl = TextEditingController();
  List<dynamic> _relations = [];
  List<dynamic> _encounters = [];
  List<dynamic> _groups = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await CaosApiService.instance.fetchSocial();
    if (!mounted) return;
    setState(() {
      _relations = res['relations'] as List? ?? [];
      _encounters = res['encounters'] as List? ?? [];
      _groups = res['groups'] as List? ?? [];
      _loading = false;
    });
  }

  @override
  void dispose() {
    _targetCtrl.dispose();
    _groupCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('AMIGOS, ALIANZAS, ENCUENTROS Y PRIVACIDAD', style: TextStyle(color: CaosColors.amberBright, fontSize: 12, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _targetCtrl,
                  decoration: const InputDecoration(isDense: true, hintText: 'Nombre o teléfono (ej. 0414-...)'),
                ),
              ),
              const SizedBox(width: 6),
              IconButton(
                tooltip: 'Solicitud de amistad',
                onPressed: () async {
                  await CaosApiService.instance.socialAction({'action': 'friend_request', 'target': _targetCtrl.text.trim()});
                  _targetCtrl.clear();
                  _load();
                },
                icon: const Icon(Icons.person_add, color: CaosColors.amberAccent),
              ),
              IconButton(
                tooltip: 'Bloquear jugador',
                onPressed: () async {
                  await CaosApiService.instance.socialAction({'action': 'block', 'target': _targetCtrl.text.trim()});
                  _load();
                },
                icon: const Icon(Icons.block, color: CaosColors.crimsonDanger),
              ),
              IconButton(
                tooltip: 'Denunciar jugador',
                onPressed: () async {
                  await CaosApiService.instance.socialAction({
                    'action': 'report',
                    'target': _targetCtrl.text.trim(),
                    'reason': 'Reporte desde menú social',
                  });
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Denuncia enviada a moderación OND-S.')));
                  }
                },
                icon: const Icon(Icons.flag_outlined, color: CaosColors.textSecondary),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _groupCtrl,
                  decoration: const InputDecoration(isDense: true, hintText: 'Nombre de grupo o código invitación'),
                ),
              ),
              TextButton(
                onPressed: () async {
                  await CaosApiService.instance.socialAction({'action': 'create_group', 'name': _groupCtrl.text.trim()});
                  _groupCtrl.clear();
                  _load();
                },
                child: const Text('CREAR'),
              ),
              TextButton(
                onPressed: () async {
                  await CaosApiService.instance.socialAction({'action': 'join_group', 'inviteCode': _groupCtrl.text.trim()});
                  _groupCtrl.clear();
                  _load();
                },
                child: const Text('UNIRSE'),
              ),
            ],
          ),
          if (_groups.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('Grupos activos (${_groups.length}): ${_groups.map((g) => '${g['name']} [${g['invite_code']}]').join(' · ')}',
                style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11)),
          ],
          const SizedBox(height: 8),
          const Text('Solicitudes y Amigos:', style: TextStyle(color: CaosColors.textPrimary, fontSize: 11.5, fontWeight: FontWeight.w700)),
          for (final r in _relations.take(5))
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text('${r['from_name']} ↔ ${r['to_name']} (${r['relation_type']})',
                      style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11)),
                ),
                if (r['relation_type'] == 'pending_friend')
                  TextButton(
                    onPressed: () async {
                      await CaosApiService.instance.socialAction({'action': 'accept_friend', 'relationId': r['id']});
                      _load();
                    },
                    child: const Text('ACEPTAR'),
                  ),
              ],
            ),
          const SizedBox(height: 6),
          const Text('Historial de Encuentros Reales:', style: TextStyle(color: CaosColors.textPrimary, fontSize: 11.5, fontWeight: FontWeight.w700)),
          if (_encounters.isEmpty)
            const Text('Sin encuentros cercanos registrados aún.', style: TextStyle(color: CaosColors.textMuted, fontSize: 11))
          else
            for (final e in _encounters.take(5))
              Text(
                '• ${e['name_a']} y ${e['name_b']} en ${e['region_id']} (${e['distance_m']} m)',
                style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11),
              ),
        ],
      ),
    );
  }
}

class _EconomyMenuSubpanel extends StatefulWidget {
  final void Function(bool open)? onModalChanged;
  const _EconomyMenuSubpanel({this.onModalChanged});

  @override
  State<_EconomyMenuSubpanel> createState() => _EconomyMenuSubpanelState();
}

class _EconomyMenuSubpanelState extends State<_EconomyMenuSubpanel> {
  List<dynamic> _listings = [];
  List<dynamic> _jobs = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await CaosApiService.instance.fetchEconomy();
    if (!mounted) return;
    setState(() {
      _listings = res['listings'] as List? ?? [];
      _jobs = res['jobs'] as List? ?? [];
      _loading = false;
    });
  }

  Future<void> _publishItemDialog() async {
    final char = CaosApiService.instance.currentCharacter!;
    if (char.inventory.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Necesitas objetos reales en tu mochila para vender o intercambiar.')),
      );
      return;
    }
    final priceCtrl = TextEditingController(text: '35');
    final bizCtrl = TextEditingController();
    InventoryItem selected = char.inventory.first;

    widget.onModalChanged?.call(true);
    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaosColors.surfaceDark,
        title: const Text('Publicar en Economía de Jugadores'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            DropdownButtonFormField<InventoryItem>(
              initialValue: selected,
              items: char.inventory.map((it) => DropdownMenuItem(value: it, child: Text(it.name))).toList(),
              onChanged: (v) {
                if (v != null) selected = v;
              },
            ),
            const SizedBox(height: 8),
            TextField(controller: bizCtrl, decoration: const InputDecoration(labelText: 'Nombre de tu negocio (opcional)')),
            const SizedBox(height: 8),
            TextField(controller: priceCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Precio libre negociable')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('CANCELAR')),
          ElevatedButton(
            onPressed: () async {
              char.inventory.remove(selected);
              await CaosApiService.instance.syncOpenWorld();
              await CaosApiService.instance.economyAction({
                'action': 'create_listing',
                'listingType': 'venta',
                'businessName': bizCtrl.text.trim(),
                'offeredItem': selected.toJson(),
                'priceCredits': int.tryParse(priceCtrl.text) ?? 35,
              });
              if (ctx.mounted) Navigator.pop(ctx);
              _load();
            },
            child: const Text('PUBLICAR'),
          ),
        ],
      ),
    );
    widget.onModalChanged?.call(false);
  }

  Future<void> _publishJobDialog() async {
    final titleCtrl = TextEditingController(text: 'Transporte de gasolina a Nueva Santa Fe');
    final rewardCtrl = TextEditingController(text: '45');
    widget.onModalChanged?.call(true);
    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CaosColors.surfaceDark,
        title: const Text('Crear Trabajo / Encargo entre Jugadores'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: 'Descripción del servicio o transporte')),
            const SizedBox(height: 8),
            TextField(controller: rewardCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Pago ofrecido')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('CANCELAR')),
          ElevatedButton(
            onPressed: () async {
              await CaosApiService.instance.economyAction({
                'action': 'create_job',
                'jobCategory': 'transporte_servicio',
                'title': titleCtrl.text.trim(),
                'rewardCredits': int.tryParse(rewardCtrl.text) ?? 40,
              });
              if (ctx.mounted) Navigator.pop(ctx);
              _load();
            },
            child: const Text('PUBLICAR ENCARGO'),
          ),
        ],
      ),
    );
    widget.onModalChanged?.call(false);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('ECONOMÍA 100% ENTRE JUGADORES (SIN COMERCIANTES NPC)',
            style: TextStyle(color: CaosColors.amberBright, fontSize: 11.5, fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: _publishItemDialog, child: const Text('VENDER OBJETO', style: TextStyle(fontSize: 11)))),
            const SizedBox(width: 6),
            Expanded(child: OutlinedButton(onPressed: _publishJobDialog, child: const Text('CREAR ENCARGO', style: TextStyle(fontSize: 11)))),
          ],
        ),
        const SizedBox(height: 6),
        Expanded(
          child: ListView(
            children: [
              for (final m in _listings)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    '${m['offeredItem']?['name'] ?? 'Suministro'} · ${m['price_credits']} cr',
                    style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12),
                  ),
                  subtitle: Text(
                    'Vendedor: ${m['seller_name']} ${m['business_name']?.toString().isNotEmpty == true ? '(${m['business_name']})' : ''}',
                    style: const TextStyle(color: CaosColors.textSecondary, fontSize: 10.5),
                  ),
                  trailing: TextButton(
                    onPressed: () async {
                      final r = await CaosApiService.instance.economyAction({'action': 'buy_listing', 'listingId': m['id']});
                      if (r['ok'] == true && r['receivedItem'] != null) {
                        CaosApiService.instance.currentCharacter?.inventory.add(
                          InventoryItem.fromJson(Map<String, dynamic>.from(r['receivedItem'] as Map)),
                        );
                        await CaosApiService.instance.syncOpenWorld();
                      }
                      _load();
                    },
                    child: const Text('COMPRAR'),
                  ),
                ),
              for (final j in _jobs)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text('[ENCARGO] ${j['title']} (+${j['reward_credits']})',
                      style: const TextStyle(color: CaosColors.amberBright, fontSize: 12)),
                  subtitle: Text('Contratista: ${j['employer_name']} · Estado: ${j['status']}',
                      style: const TextStyle(color: CaosColors.textSecondary, fontSize: 10.5)),
                  trailing: j['status'] == 'open'
                      ? TextButton(
                          onPressed: () async {
                            await CaosApiService.instance.economyAction({'action': 'accept_job', 'jobId': j['id']});
                            _load();
                          },
                          child: const Text('ACEPTAR'),
                        )
                      : null,
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _PropertiesMenuSubpanel extends StatefulWidget {
  const _PropertiesMenuSubpanel();

  @override
  State<_PropertiesMenuSubpanel> createState() => _PropertiesMenuSubpanelState();
}

class _PropertiesMenuSubpanelState extends State<_PropertiesMenuSubpanel> {
  List<dynamic> _props = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await CaosApiService.instance.fetchProperties();
    if (!mounted) return;
    setState(() {
      _props = res['properties'] as List? ?? [];
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final myId = CaosApiService.instance.currentAccount?.id;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('PROPIEDADES, REFUGIOS Y TERRITORIOS PERSISTENTES',
            style: TextStyle(color: CaosColors.amberBright, fontSize: 11.5, fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        Expanded(
          child: ListView.builder(
            itemCount: _props.length,
            itemBuilder: (_, i) {
              final p = _props[i];
              final ownerId = p['owner_account_id'];
              final isMine = ownerId == myId;
              return ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: Text('${p['title']} (${(p['integrity'] as num?)?.toInt() ?? 70}%)',
                    style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12)),
                subtitle: Text(
                  ownerId == null
                      ? 'Abandonado · ${p['region_id']}'
                      : 'Dueño: ${p['owner_name']} ${p['sale_price'] > 0 ? '· Venta: ${p['sale_price']}' : ''} ${p['rent_price'] > 0 ? '· Alquiler: ${p['rent_price']}' : ''}',
                  style: const TextStyle(color: CaosColors.textSecondary, fontSize: 10.5),
                ),
                trailing: ownerId == null
                    ? TextButton(
                        onPressed: () async {
                          await CaosApiService.instance.propertyAction({'action': 'occupy', 'propertyId': p['id']});
                          _load();
                        },
                        child: const Text('OCUPAR'),
                      )
                    : isMine
                        ? TextButton(
                            onPressed: () async {
                              await CaosApiService.instance.propertyAction({
                                'action': 'set_market',
                                'propertyId': p['id'],
                                'salePrice': 150,
                                'rentPrice': 35,
                              });
                              _load();
                            },
                            child: const Text('VENDER/ALQ'),
                          )
                        : (p['sale_price'] ?? 0) > 0
                            ? TextButton(
                                onPressed: () async {
                                  await CaosApiService.instance.propertyAction({'action': 'buy', 'propertyId': p['id']});
                                  _load();
                                },
                                child: const Text('COMPRAR'),
                              )
                            : null,
              );
            },
          ),
        ),
      ],
    );
  }
}
