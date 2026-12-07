import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/caos_theme.dart';
import 'screens/auth_screen.dart';
import 'screens/character_customizer_screen.dart';
import 'screens/cinematic_intro_screen.dart';
import 'screens/gameplay_screen.dart';
import 'screens/main_menu_screen.dart';
import 'screens/resource_installer_screen.dart';
import 'services/caos_api_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  runApp(const CaosApp());
}

enum _AppStage {
  booting,
  cinematicIntro,
  resourceSync,
  auth,
  characterCustomizer,
  mainMenu,
  inGame,
}

class CaosApp extends StatefulWidget {
  const CaosApp({super.key});

  @override
  State<CaosApp> createState() => _CaosAppState();
}

class _CaosAppState extends State<CaosApp> {
  _AppStage _stage = _AppStage.booting;
  String _gameMode = 'open_world';
  String _brSubMode = 'duos';
  String? _duoCode;
  bool _customizerInitial = true;

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    final prefs = await SharedPreferences.getInstance();
    final seenIntro = prefs.getBool('caos_seen_intro_v1') ?? false;
    await CaosApiService.instance.init();
    if (!mounted) return;
    setState(() {
      _stage = seenIntro ? _AppStage.resourceSync : _AppStage.cinematicIntro;
    });
  }

  Future<void> _finishIntro() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('caos_seen_intro_v1', true);
    if (!mounted) return;
    setState(() => _stage = _AppStage.resourceSync);
  }

  void _onResourcesReady() {
    if (!CaosApiService.instance.isAuthenticated) {
      setState(() => _stage = _AppStage.auth);
    } else if (CaosApiService.instance.currentCharacter?.appearance.customized != true) {
      _customizerInitial = true;
      setState(() => _stage = _AppStage.characterCustomizer);
    } else {
      setState(() => _stage = _AppStage.mainMenu);
    }
  }

  void _onAuthenticated() {
    if (CaosApiService.instance.currentCharacter?.appearance.customized != true) {
      _customizerInitial = true;
      setState(() => _stage = _AppStage.characterCustomizer);
    } else {
      setState(() => _stage = _AppStage.mainMenu);
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CAOS — OND-S',
      debugShowCheckedModeBanner: false,
      theme: CaosTheme.darkTheme(),
      home: switch (_stage) {
        _AppStage.booting => const Scaffold(
            backgroundColor: CaosColors.bgObsidian,
            body: Center(child: CaosLogoWidget(size: 86)),
          ),
        _AppStage.cinematicIntro => CinematicIntroScreen(onFinished: _finishIntro),
        _AppStage.resourceSync => ResourceInstallerScreen(onReady: _onResourcesReady),
        _AppStage.auth => AuthScreen(onAuthenticated: _onAuthenticated),
        _AppStage.characterCustomizer => CharacterCustomizerScreen(
            isInitialSetup: _customizerInitial,
            onSaved: () => setState(() => _stage = _AppStage.mainMenu),
          ),
        _AppStage.mainMenu => MainMenuScreen(
            onEnterWorld: ({required String mode, String? brSubMode, String? duoCode}) {
              setState(() {
                _gameMode = mode;
                _brSubMode = brSubMode ?? 'duos';
                _duoCode = duoCode;
                _stage = _AppStage.inGame;
              });
            },
            onOpenCustomizer: () {
              setState(() {
                _customizerInitial = false;
                _stage = _AppStage.characterCustomizer;
              });
            },
            onReverifyResources: () => setState(() => _stage = _AppStage.resourceSync),
            onLoggedOut: () => setState(() => _stage = _AppStage.auth),
          ),
        _AppStage.inGame => GameplayScreen(
            mode: _gameMode,
            brSubMode: _brSubMode,
            duoCode: _duoCode,
            onExitToMenu: () => setState(() => _stage = _AppStage.mainMenu),
          ),
      },
    );
  }
}
