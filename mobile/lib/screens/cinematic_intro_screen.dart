import 'dart:async';
import 'package:flutter/material.dart';
import '../core/caos_theme.dart';

class CinematicIntroScreen extends StatefulWidget {
  final VoidCallback onFinished;

  const CinematicIntroScreen({super.key, required this.onFinished});

  @override
  State<CinematicIntroScreen> createState() => _CinematicIntroScreenState();
}

class _CinematicScene {
  final String yearTag;
  final String letterBadge;
  final String headline;
  final String narrative;
  final Color moodColor;

  const _CinematicScene({
    required this.yearTag,
    required this.letterBadge,
    required this.headline,
    required this.narrative,
    required this.moodColor,
  });
}

class _CinematicIntroScreenState extends State<CinematicIntroScreen>
    with SingleTickerProviderStateMixin {
  static const List<_CinematicScene> _scenes = [
    _CinematicScene(
      yearTag: 'ARCHIVO NACIONAL · CRÓNICA DEL COLAPSO',
      letterBadge: 'C — CORRUPCIÓN',
      headline: 'EL SAQUEO DE UNA NACIÓN RICA',
      narrative:
          'Durante décadas prometieron prosperidad desde los palacios de gobierno. Mientras las élites vaciaban las reservas y la moneda perdía todo valor, los hospitales, escuelas y carreteras se hundieron en la ruina.',
      moodColor: Color(0xFF7A281E),
    ),
    _CinematicScene(
      yearTag: 'TRANSMISIÓN DE EMERGENCIA · 02:14 AM',
      letterBadge: 'A — ABANDONO',
      headline: 'CUANDO EL ESTADO DEJÓ DE EXISTIR',
      narrative:
          'Primero llegaron los apagones interminables y las filas vacías por agua y gasolina. Después cerraron los bancos, las comisarías quedaron desiertas y millones huyeron dejando ciudades enteras en silencio.',
      moodColor: Color(0xFF6B471C),
    ),
    _CinematicScene(
      yearTag: 'ZONA SIN LEY · FRONTERA Y CORDILLERA',
      letterBadge: 'O — OPRESIÓN',
      headline: 'LA LEY DEL MÁS FUERTE',
      narrative:
          'Sin jueces, sin patrullas y sin comerciantes, la desigualdad se transformó en conflicto abierto. En cada barrio, llanura y puerto abandonado, cada encuentro con otro ser humano puede significar una alianza... o una traición.',
      moodColor: Color(0xFF5A1B22),
    ),
    _CinematicScene(
      yearTag: 'HOY · REPÚBLICA ABANDONADA',
      letterBadge: 'S — SUPERVIVENCIA',
      headline: 'TU HISTORIA COMIENZA ENTRE LOS ESCOMBROS',
      narrative:
          'No hay monstruos ficticios ni personajes artificiales. Cada paso que escuches en la oscuridad es otro jugador real buscando comida, agua, armas o refugio.\n\nUn mundo destruido. Una sociedad abandonada. Tu supervivencia depende de ti.',
      moodColor: Color(0xFF8A4B1D),
    ),
  ];

  int _index = 0;
  Timer? _timer;
  late final AnimationController _pulseCtrl;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 4),
    )..repeat(reverse: true);
    _startAutoAdvance();
  }

  void _startAutoAdvance() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 6), (t) {
      if (!mounted) return;
      if (_index < _scenes.length - 1) {
        setState(() => _index++);
      } else {
        t.cancel();
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pulseCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = _scenes[_index];
    final isLast = _index == _scenes.length - 1;

    return Scaffold(
      backgroundColor: CaosColors.bgObsidian,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Cinematic animated skyline & smoke silhouette painter
          AnimatedBuilder(
            animation: _pulseCtrl,
            builder: (context, _) {
              return CustomPaint(
                painter: _CollapsedCitySilhouettePainter(
                  moodColor: s.moodColor,
                  pulse: _pulseCtrl.value,
                  sceneIndex: _index,
                ),
              );
            },
          ),

          // Letterbox cinematic bars
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'OND-S PRESENTA',
                        style: TextStyle(
                          color: CaosColors.textMuted,
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 3.0,
                        ),
                      ),
                      TextButton.icon(
                        onPressed: widget.onFinished,
                        icon: const Icon(Icons.skip_next, size: 17, color: CaosColors.textSecondary),
                        label: const Text(
                          'OMITIR INTRO',
                          style: TextStyle(
                            color: CaosColors.textSecondary,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 1.4,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const Spacer(),
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 650),
                    child: Container(
                      key: ValueKey(_index),
                      constraints: const BoxConstraints(maxWidth: 680),
                      padding: const EdgeInsets.all(22),
                      decoration: BoxDecoration(
                        color: const Color(0xCC0B0E12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: CaosColors.amberAccent.withValues(alpha: 0.35)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: CaosColors.crimsonDanger.withValues(alpha: 0.22),
                                  border: Border.all(color: CaosColors.crimsonDanger),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(
                                  s.letterBadge,
                                  style: const TextStyle(
                                    color: CaosColors.amberBright,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 1.6,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  s.yearTag,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: CaosColors.textMuted,
                                    fontSize: 10.5,
                                    letterSpacing: 1.4,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 14),
                          Text(
                            s.headline,
                            style: const TextStyle(
                              color: CaosColors.textPrimary,
                              fontSize: 22,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 1.2,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            s.narrative,
                            style: const TextStyle(
                              color: CaosColors.textSecondary,
                              fontSize: 14,
                              height: 1.55,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Row(
                        children: List.generate(_scenes.length, (i) {
                          final active = i == _index;
                          return AnimatedContainer(
                            duration: const Duration(milliseconds: 250),
                            margin: const EdgeInsets.only(right: 6),
                            width: active ? 28 : 9,
                            height: 5,
                            decoration: BoxDecoration(
                              color: active ? CaosColors.amberAccent : CaosColors.borderSteel,
                              borderRadius: BorderRadius.circular(3),
                            ),
                          );
                        }),
                      ),
                      const Spacer(),
                      if (!isLast)
                        OutlinedButton(
                          onPressed: () => setState(() => _index++),
                          style: OutlinedButton.styleFrom(
                            side: const BorderSide(color: CaosColors.amberAccent),
                            foregroundColor: CaosColors.amberBright,
                          ),
                          child: const Text('SIGUIENTE'),
                        )
                      else
                        ElevatedButton.icon(
                          onPressed: widget.onFinished,
                          icon: const Icon(Icons.play_arrow_rounded),
                          label: const Text('ENTRAR A CAOS'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CollapsedCitySilhouettePainter extends CustomPainter {
  final Color moodColor;
  final double pulse;
  final int sceneIndex;

  _CollapsedCitySilhouettePainter({
    required this.moodColor,
    required this.pulse,
    required this.sceneIndex,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final sky = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          const Color(0xFF06080B),
          Color.lerp(moodColor, const Color(0xFF1A100D), pulse * 0.35)!,
          const Color(0xFF080A0D),
        ],
      ).createShader(rect);
    canvas.drawRect(rect, sky);

    // Distant Andean mountain ridge
    final mountainPath = Path()
      ..moveTo(0, size.height * 0.68)
      ..lineTo(size.width * 0.18, size.height * 0.52)
      ..lineTo(size.width * 0.36, size.height * 0.61)
      ..lineTo(size.width * 0.58, size.height * 0.45)
      ..lineTo(size.width * 0.82, size.height * 0.57)
      ..lineTo(size.width, size.height * 0.49)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();
    canvas.drawPath(mountainPath, Paint()..color = const Color(0xFF101318));

    // Ruined Latin-American city skyline & transmission towers
    final bldPaint = Paint()..color = const Color(0xFF0A0C0F);
    final heights = [0.22, 0.34, 0.19, 0.42, 0.28, 0.38, 0.16, 0.31, 0.25, 0.36, 0.20];
    final w = size.width / heights.length;
    for (int i = 0; i < heights.length; i++) {
      final h = size.height * heights[i];
      final left = i * w + 3;
      final top = size.height * 0.78 - h;
      canvas.drawRect(Rect.fromLTWH(left, top, w - 6, h + size.height * 0.25), bldPaint);
    }

    // Distant fire glow on horizon
    final glowCenter = Offset(size.width * (0.3 + sceneIndex * 0.16), size.height * 0.62);
    final glowPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          const Color(0x66E06A28),
          Colors.transparent,
        ],
      ).createShader(Rect.fromCircle(center: glowCenter, radius: size.width * 0.28));
    canvas.drawCircle(glowCenter, size.width * 0.28, glowPaint);
  }

  @override
  bool shouldRepaint(covariant _CollapsedCitySilhouettePainter oldDelegate) =>
      oldDelegate.pulse != pulse || oldDelegate.sceneIndex != sceneIndex;
}
