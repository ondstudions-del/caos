import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:caos/core/caos_theme.dart';
import 'package:caos/core/models.dart';

void main() {
  testWidgets('CAOS OND-S logo renders identity', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Center(child: CaosLogoWidget()),
        ),
      ),
    );
    expect(find.text('CAOS'), findsOneWidget);
    expect(find.text('DESARROLLADO POR OND-S'), findsOneWidget);
  });

  test('ResourceFileEntry parses catalog metadata fields accurately', () {
    final entry = ResourceFileEntry.fromJson({
      'id': 'animal_andean_condor',
      'name': 'Cóndor Andino',
      'category': 'animals',
      'relativePath': 'models/animal_andean_condor.glb',
      'assetsPath': 'ASSETS/MODELOS_3D/ANIMALES/animal_andean_condor.glb',
      'format': 'GLB',
      'sizeBytes': 1546600,
      'sha256': 'abc123',
      'license': 'CC0 1.0 (mint.gg)',
      'sourcePage': 'mint.gg',
      'integrated': true,
      'downloadUrl': 'https://example.com/a.glb',
      'fallbackUrl': 'https://example.com/b.glb',
    });
    expect(entry.format, 'GLB');
    expect(entry.license, 'CC0 1.0 (mint.gg)');
    expect(entry.sourcePage, 'mint.gg');
    expect(entry.integrated, true);
    expect(entry.assetsPath, 'ASSETS/MODELOS_3D/ANIMALES/animal_andean_condor.glb');
  });
}
