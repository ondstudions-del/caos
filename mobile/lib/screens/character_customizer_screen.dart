import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../core/caos_theme.dart';
import '../core/models.dart';
import '../services/caos_api_service.dart';
import '../widgets/caos_3d_viewport.dart';

class CharacterCustomizerScreen extends StatefulWidget {
  final VoidCallback onSaved;
  final bool isInitialSetup;

  const CharacterCustomizerScreen({
    super.key,
    required this.onSaved,
    this.isInitialSetup = true,
  });

  @override
  State<CharacterCustomizerScreen> createState() => _CharacterCustomizerScreenState();
}

class _CharacterCustomizerScreenState extends State<CharacterCustomizerScreen> {
  final Caos3DController _ctrl3d = Caos3DController();
  late CharacterAppearance _app;
  bool _saving = false;
  int _section = 0; // 0: Género/Cuerpo, 1: Rostro, 2: Cabello/Piel, 3: Vestimenta

  static const List<Map<String, String>> _skinTones = [
    {'name': 'Trigueño', 'hex': '#b67d56'},
    {'name': 'Mestizo Claro', 'hex': '#d49d77'},
    {'name': 'Moreno Caribe', 'hex': '#8c583a'},
    {'name': 'Afrodescendiente', 'hex': '#4c2e1e'},
    {'name': 'Pálido Andino', 'hex': '#e2b89b'},
    {'name': 'Bronceado Llanero', 'hex': '#9f6845'},
  ];

  static const List<Map<String, String>> _hairStyles = [
    {'id': 'corto_urbano', 'name': 'Corto Urbano'},
    {'id': 'rapado', 'name': 'Rapado Militar'},
    {'id': 'rizado_caribe', 'name': 'Rizado'},
    {'id': 'coleta', 'name': 'Coleta Recogida'},
    {'id': 'trenzas', 'name': 'Trenzas'},
    {'id': 'melena_larga', 'name': 'Melena Larga'},
  ];

  static const List<Map<String, String>> _hairColors = [
    {'name': 'Negro Azabache', 'hex': '#161311'},
    {'name': 'Castaño Oscuro', 'hex': '#3a2618'},
    {'name': 'Castaño Claro', 'hex': '#6b492e'},
    {'name': 'Rubio Cenizo', 'hex': '#a68958'},
    {'name': 'Cobrizo', 'hex': '#7a331e'},
    {'name': 'Cano / Gris', 'hex': '#7d8288'},
  ];

  static const List<Map<String, String>> _eyeColors = [
    {'name': 'Café Oscuro', 'hex': '#2c1b10'},
    {'name': 'Miel / Ámbar', 'hex': '#7c5322'},
    {'name': 'Verde Oliva', 'hex': '#3d5c3a'},
    {'name': 'Gris Acero', 'hex': '#526470'},
  ];

  static const List<Map<String, String>> _outfits = [
    {'id': 'chaqueta_desgastada', 'name': 'Chaqueta Civil Desgastada'},
    {'id': 'medico_campana', 'name': 'Indumentaria Sanitaria Abandonada'},
    {'id': 'merodeador', 'name': 'Ropa Urbana de Barrio'},
    {'id': 'tactico_militar', 'name': 'Uniforme de Campaña Desgastado'},
  ];

  static const List<Map<String, String>> _outfitColors = [
    {'name': 'Verde Olivo', 'hex': '#38413a'},
    {'name': 'Gris Asfalto', 'hex': '#34383d'},
    {'name': 'Tierra Llanera', 'hex': '#5a4634'},
    {'name': 'Azul Marino', 'hex': '#263445'},
    {'name': 'Óxido Oscuro', 'hex': '#592c25'},
  ];

  @override
  void initState() {
    super.initState();
    final existing = CaosApiService.instance.currentCharacter?.appearance;
    _app = existing != null
        ? CharacterAppearance.fromJson(existing.toJson())
        : CharacterAppearance();
  }

  void _sync3D() {
    _ctrl3d.sendCommand({
      'action': 'update_character',
      'appearance': _app.toJson(),
      'backpackId': CaosApiService.instance.currentCharacter?.backpackId ?? 'gear_daypack',
      'equipped': CaosApiService.instance.currentCharacter?.equipped ?? {},
    });
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    await CaosApiService.instance.saveCharacterAppearance(_app);
    if (!mounted) return;
    setState(() => _saving = false);
    widget.onSaved();
  }

  Color _fromHex(String hex) {
    final clean = hex.replaceAll('#', '');
    return Color(int.parse('FF$clean', radix: 16));
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.of(context).size.width > 760;
    final isWindowsNative = !kIsWeb && defaultTargetPlatform == TargetPlatform.windows;

    final badgeHeader = Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.65),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: Text(
        'IDENTIDAD ÚNICA · ${_app.gender == 'female' ? 'FEMENINO' : 'MASCULINO'} · ${_app.heightMeters.toStringAsFixed(2)} m',
        style: const TextStyle(
          color: CaosColors.amberBright,
          fontSize: 11,
          fontWeight: FontWeight.w800,
          letterSpacing: 1.2,
        ),
      ),
    );

    final viewport3d = Caos3DViewport(
      controller: _ctrl3d,
      initialModeCommand: const {
        'action': 'set_mode',
        'mode': 'preview',
      },
      onEngineEvent: (ev) {
        if (ev['type'] == 'engine_ready') {
          _sync3D();
        }
      },
    );

    final viewportPane = isWindowsNative
        ? Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
                child: Row(
                  children: [
                    badgeHeader,
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'Arrastra para girar el modelo 3D · Sin armas gratuitas al iniciar',
                        style: TextStyle(color: CaosColors.textSecondary, fontSize: 11),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(child: viewport3d),
            ],
          )
        : Stack(
            fit: StackFit.expand,
            children: [
              viewport3d,
              Positioned(left: 16, top: 14, child: badgeHeader),
              const Positioned(
                bottom: 12,
                left: 16,
                child: Text(
                  'Arrastra para girar el modelo 3D · Sin armas gratuitas al iniciar',
                  style: TextStyle(color: CaosColors.textSecondary, fontSize: 11),
                ),
              ),
            ],
          );

    final controlsPane = Container(
      color: CaosColors.surfaceDark,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (!widget.isInitialSetup)
                IconButton(
                  onPressed: widget.onSaved,
                  icon: const Icon(Icons.arrow_back, color: CaosColors.textPrimary),
                ),
              const Expanded(
                child: Text(
                  'PERSONALIZACIÓN DE SUPERVIVIENTE',
                  style: TextStyle(
                    color: CaosColors.textPrimary,
                    fontSize: 15,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.3,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _secChip(0, 'Género y Cuerpo'),
                const SizedBox(width: 6),
                _secChip(1, 'Rostro, Ojos, Nariz y Boca'),
                const SizedBox(width: 6),
                _secChip(2, 'Piel y Cabello'),
                const SizedBox(width: 6),
                _secChip(3, 'Ropa y Vestimenta'),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: SingleChildScrollView(
              child: _buildSectionContent(),
            ),
          ),
          const SizedBox(height: 10),
          ElevatedButton.icon(
            onPressed: _saving ? null : _save,
            icon: const Icon(Icons.check_circle_outline),
            label: Text(_saving ? 'GUARDANDO PERSONAJE...' : 'GUARDAR PERSONAJE PERSISTENTE'),
          ),
        ],
      ),
    );

    return Scaffold(
      backgroundColor: CaosColors.bgObsidian,
      body: SafeArea(
        child: wide
            ? Row(
                children: [
                  Expanded(flex: 6, child: viewportPane),
                  Expanded(flex: 5, child: controlsPane),
                ],
              )
            : Column(
                children: [
                  Expanded(flex: 5, child: viewportPane),
                  Expanded(flex: 6, child: controlsPane),
                ],
              ),
      ),
    );
  }

  Widget _secChip(int idx, String label) {
    final active = _section == idx;
    return ChoiceChip(
      label: Text(label),
      selected: active,
      selectedColor: CaosColors.amberAccent.withValues(alpha: 0.25),
      backgroundColor: CaosColors.panelCharcoal,
      labelStyle: TextStyle(
        color: active ? CaosColors.amberBright : CaosColors.textSecondary,
        fontSize: 12,
        fontWeight: FontWeight.w700,
      ),
      onSelected: (_) => setState(() => _section = idx),
    );
  }

  Widget _buildSectionContent() {
    if (_section == 0) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('SEXO DEL PERSONAJE', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () {
                    setState(() => _app.gender = 'male');
                    _sync3D();
                  },
                  icon: const Icon(Icons.male),
                  label: const Text('MASCULINO'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: _app.gender == 'male' ? CaosColors.amberBright : CaosColors.textSecondary,
                    side: BorderSide(color: _app.gender == 'male' ? CaosColors.amberAccent : CaosColors.borderSteel),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () {
                    setState(() => _app.gender = 'female');
                    _sync3D();
                  },
                  icon: const Icon(Icons.female),
                  label: const Text('FEMENINO'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: _app.gender == 'female' ? CaosColors.amberBright : CaosColors.textSecondary,
                    side: BorderSide(color: _app.gender == 'female' ? CaosColors.amberAccent : CaosColors.borderSteel),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            'ALTURA: ${_app.heightMeters.toStringAsFixed(2)} m',
            style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800),
          ),
          Slider(
            value: _app.heightMeters,
            min: 1.54,
            max: 1.96,
            activeColor: CaosColors.amberAccent,
            onChanged: (v) {
              setState(() => _app.heightMeters = v);
              _sync3D();
            },
          ),
          const SizedBox(height: 10),
          const Text('COMPLEXIÓN CORPORAL', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final b in [
                ['slim', 'Delgada'],
                ['athletic', 'Atlética'],
                ['medium', 'Media'],
                ['heavy', 'Robusta'],
              ])
                ChoiceChip(
                  label: Text(b[1]),
                  selected: _app.bodyBuild == b[0],
                  selectedColor: CaosColors.amberAccent.withValues(alpha: 0.3),
                  onSelected: (_) {
                    setState(() => _app.bodyBuild = b[0]);
                    _sync3D();
                  },
                ),
            ],
          ),
        ],
      );
    }

    if (_section == 1) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sliderRow('Estructura Facial y Pómulos', _app.cheekbones, (v) {
            setState(() => _app.cheekbones = v);
            _sync3D();
          }),
          _sliderRow('Ancho de Mandíbula', _app.jawWidth, (v) {
            setState(() => _app.jawWidth = v);
            _sync3D();
          }),
          _sliderRow('Tamaño de Ojos', _app.eyeSize, (v) {
            setState(() => _app.eyeSize = v);
            _sync3D();
          }),
          _sliderRow('Perfil de Nariz', _app.noseProfile, (v) {
            setState(() => _app.noseProfile = v);
            _sync3D();
          }),
          _sliderRow('Ancho de Boca', _app.mouthWidth, (v) {
            setState(() => _app.mouthWidth = v);
            _sync3D();
          }),
          const SizedBox(height: 8),
          const Text('COLOR DE OJOS', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            children: _eyeColors.map((c) {
              final hex = c['hex']!;
              return GestureDetector(
                onTap: () {
                  setState(() => _app.eyeColor = hex);
                  _sync3D();
                },
                child: Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    color: _fromHex(hex),
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: _app.eyeColor == hex ? CaosColors.amberBright : CaosColors.borderSteel,
                      width: 2.5,
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      );
    }

    if (_section == 2) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('TONO DE PIEL', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 10,
            runSpacing: 8,
            children: _skinTones.map((s) {
              final hex = s['hex']!;
              final sel = _app.skinTone == hex;
              return GestureDetector(
                onTap: () {
                  setState(() => _app.skinTone = hex);
                  _sync3D();
                },
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      decoration: BoxDecoration(
                        color: _fromHex(hex),
                        shape: BoxShape.circle,
                        border: Border.all(color: sel ? CaosColors.amberBright : CaosColors.borderSteel, width: 2.5),
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(s['name']!, style: const TextStyle(fontSize: 10, color: CaosColors.textSecondary)),
                  ],
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 16),
          const Text('CABELLO Y PEINADO', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _hairStyles.map((h) {
              return ChoiceChip(
                label: Text(h['name']!),
                selected: _app.hairStyle == h['id'],
                selectedColor: CaosColors.amberAccent.withValues(alpha: 0.3),
                onSelected: (_) {
                  setState(() => _app.hairStyle = h['id']!);
                  _sync3D();
                },
              );
            }).toList(),
          ),
          const SizedBox(height: 14),
          const Text('COLOR DE CABELLO', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 10,
            children: _hairColors.map((hc) {
              final hex = hc['hex']!;
              return GestureDetector(
                onTap: () {
                  setState(() => _app.hairColor = hex);
                  _sync3D();
                },
                child: Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    color: _fromHex(hex),
                    shape: BoxShape.circle,
                    border: Border.all(color: _app.hairColor == hex ? CaosColors.amberBright : CaosColors.borderSteel, width: 2.5),
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('VESTIMENTA DE SUPERVIVIENTE', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        ..._outfits.map((o) {
          final sel = _app.topOutfit == o['id'];
          return Container(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              dense: true,
              tileColor: sel ? CaosColors.amberAccent.withValues(alpha: 0.18) : CaosColors.panelCharcoal,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
                side: BorderSide(color: sel ? CaosColors.amberAccent : CaosColors.borderSteel),
              ),
              title: Text(o['name']!, style: const TextStyle(color: CaosColors.textPrimary, fontSize: 13, fontWeight: FontWeight.w700)),
              trailing: sel ? const Icon(Icons.check_circle, color: CaosColors.amberAccent, size: 18) : null,
              onTap: () {
                setState(() => _app.topOutfit = o['id']!);
                _sync3D();
              },
            ),
          );
        }),
        const SizedBox(height: 12),
        const Text('TONO DE ROPA', style: TextStyle(color: CaosColors.textSecondary, fontSize: 11, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 10,
          children: _outfitColors.map((oc) {
            final hex = oc['hex']!;
            return GestureDetector(
              onTap: () {
                setState(() => _app.outfitColor = hex);
                _sync3D();
              },
              child: Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: _fromHex(hex),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: _app.outfitColor == hex ? CaosColors.amberBright : CaosColors.borderSteel, width: 2.5),
                ),
              ),
            );
          }).toList(),
        ),
      ],
    );
  }

  Widget _sliderRow(String label, double value, ValueChanged<double> onChanged) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(color: CaosColors.textSecondary, fontSize: 12)),
        Slider(
          value: value,
          min: 0.0,
          max: 1.0,
          activeColor: CaosColors.amberAccent,
          onChanged: onChanged,
        ),
      ],
    );
  }
}
