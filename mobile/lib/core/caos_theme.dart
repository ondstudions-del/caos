import 'dart:math' as math;
import 'package:flutter/material.dart';

class CaosColors {
  static const Color bgObsidian = Color(0xFF090B0E);
  static const Color surfaceDark = Color(0xFF12161B);
  static const Color panelCharcoal = Color(0xFF191F26);
  static const Color borderSteel = Color(0xFF2C3540);
  static const Color amberAccent = Color(0xFFD67A2E);
  static const Color amberBright = Color(0xFFF09A48);
  static const Color crimsonDanger = Color(0xFFC93B32);
  static const Color bloodMuted = Color(0xFF7A221D);
  static const Color emeraldSafe = Color(0xFF3E9B67);
  static const Color waterCyan = Color(0xFF3A8FB7);
  static const Color textPrimary = Color(0xFFECE6DC);
  static const Color textSecondary = Color(0xFF9AA3AD);
  static const Color textMuted = Color(0xFF636D78);
}

class CaosTheme {
  static ThemeData darkTheme() {
    return ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: CaosColors.bgObsidian,
      colorScheme: const ColorScheme.dark(
        primary: CaosColors.amberAccent,
        secondary: CaosColors.crimsonDanger,
        surface: CaosColors.surfaceDark,
        error: CaosColors.crimsonDanger,
      ),
      fontFamily: 'Rajdhani',
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xFF0E1217),
        labelStyle: const TextStyle(color: CaosColors.textSecondary, fontSize: 13),
        hintStyle: const TextStyle(color: CaosColors.textMuted, fontSize: 13),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: CaosColors.borderSteel),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: CaosColors.amberAccent, width: 1.5),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: CaosColors.amberAccent,
          foregroundColor: const Color(0xFF0B0D10),
          textStyle: const TextStyle(fontWeight: FontWeight.w800, letterSpacing: 1.1),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
      ),
    );
  }
}

/// Logotipo oficial propio de CAOS (Corrupción · Abandono · Opresión · Supervivencia) — Desarrollado por OND-S
class CaosLogoWidget extends StatelessWidget {
  final double size;
  final bool showAcronym;
  final bool showDeveloper;

  const CaosLogoWidget({
    super.key,
    this.size = 76,
    this.showAcronym = true,
    this.showDeveloper = true,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          width: size,
          height: size,
          child: CustomPaint(painter: _CaosCrestPainter()),
        ),
        const SizedBox(height: 8),
        Text(
          'CAOS',
          style: TextStyle(
            color: CaosColors.textPrimary,
            fontSize: size * 0.44,
            fontWeight: FontWeight.w900,
            letterSpacing: 6,
            height: 1.0,
            shadows: const [
              Shadow(color: Colors.black, blurRadius: 12, offset: Offset(0, 3)),
              Shadow(color: Color(0x66C93B32), blurRadius: 18),
            ],
          ),
        ),
        if (showAcronym) ...[
          const SizedBox(height: 5),
          const Text(
            'CORRUPCIÓN · ABANDONO · OPRESIÓN · SUPERVIVENCIA',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: CaosColors.amberAccent,
              fontSize: 9.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.6,
            ),
          ),
        ],
        if (showDeveloper) ...[
          const SizedBox(height: 3),
          const Text(
            'DESARROLLADO POR OND-S',
            style: TextStyle(
              color: CaosColors.textMuted,
              fontSize: 9,
              fontWeight: FontWeight.w700,
              letterSpacing: 2.2,
            ),
          ),
        ],
      ],
    );
  }
}

class _CaosCrestPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = size.width * 0.44;

    final bgPaint = Paint()
      ..shader = const RadialGradient(
        colors: [Color(0xFF241614), Color(0xFF0B0D10)],
      ).createShader(Rect.fromCircle(center: c, radius: r));
    canvas.drawCircle(c, r, bgPaint);

    final outerRing = Paint()
      ..color = CaosColors.crimsonDanger.withValues(alpha: 0.75)
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * 0.025;
    canvas.drawCircle(c, r, outerRing);

    final arcPaint = Paint()
      ..color = CaosColors.amberAccent
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.square
      ..strokeWidth = size.width * 0.055;
    final rect = Rect.fromCircle(center: c, radius: r * 0.84);
    canvas.drawArc(rect, 0.35, math.pi * 0.68, false, arcPaint);
    canvas.drawArc(rect, math.pi + 0.35, math.pi * 0.68, false, arcPaint);

    // Diagonal collapse fracture slash
    final slashPaint = Paint()
      ..color = CaosColors.crimsonDanger
      ..strokeWidth = size.width * 0.065
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(
      Offset(c.dx - r * 0.65, c.dy + r * 0.65),
      Offset(c.dx + r * 0.65, c.dy - r * 0.65),
      slashPaint,
    );

    // Crosshair survival ticks
    final tickPaint = Paint()
      ..color = CaosColors.textPrimary.withValues(alpha: 0.85)
      ..strokeWidth = 2;
    canvas.drawLine(Offset(c.dx, c.dy - r * 0.42), Offset(c.dx, c.dy + r * 0.42), tickPaint);
    canvas.drawLine(Offset(c.dx - r * 0.42, c.dy), Offset(c.dx + r * 0.42, c.dy), tickPaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
