import 'package:flutter_test/flutter_test.dart';
import 'package:caos/core/caos_theme.dart';
import 'package:flutter/material.dart';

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
}
