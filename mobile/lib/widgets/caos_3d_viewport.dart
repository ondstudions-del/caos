import 'dart:convert';
import 'dart:io' show Platform, Process;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../core/caos_theme.dart';
import '../services/resource_sync_service.dart';

class Caos3DController {
  WebViewController? _webController;
  bool _engineReady = false;
  final List<Map<String, dynamic>> _pendingQueue = [];

  void _attach(WebViewController c) {
    _webController = c;
  }

  void _markReady() {
    _engineReady = true;
    for (final cmd in _pendingQueue) {
      sendCommand(cmd);
    }
    _pendingQueue.clear();
  }

  Future<void> sendCommand(Map<String, dynamic> cmd) async {
    if (_webController == null || !_engineReady) {
      _pendingQueue.add(cmd);
      return;
    }
    final encoded = jsonEncode(cmd);
    try {
      await _webController!.runJavaScript('window.caosCommand && window.caosCommand($encoded);');
    } catch (_) {}
  }
}

class Caos3DViewport extends StatefulWidget {
  final Caos3DController controller;
  final Map<String, dynamic> initialModeCommand;
  final void Function(Map<String, dynamic> event)? onEngineEvent;

  const Caos3DViewport({
    super.key,
    required this.controller,
    required this.initialModeCommand,
    this.onEngineEvent,
  });

  @override
  State<Caos3DViewport> createState() => _Caos3DViewportState();
}

class _Caos3DViewportState extends State<Caos3DViewport> {
  WebViewController? _wv;
  bool _supported = true;

  @override
  void initState() {
    super.initState();
    _initWebView();
  }

  Future<void> _initWebView() async {
    if (kIsWeb) {
      setState(() => _supported = false);
      return;
    }
    await ResourceSyncService.instance.startLocalAssetServer();
    if (!kIsWeb && (Platform.isWindows || Platform.isLinux)) {
      setState(() => _supported = false);
      return;
    }
    try {
      final ctrl = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(const Color(0xFF07090C))
        ..addJavaScriptChannel(
          'CaosChannel',
          onMessageReceived: (JavaScriptMessage message) {
            try {
              final decoded = jsonDecode(message.message) as Map<String, dynamic>;
              if (decoded['type'] == 'engine_ready') {
                widget.controller._markReady();
                widget.controller.sendCommand(widget.initialModeCommand);
              }
              widget.onEngineEvent?.call(decoded);
            } catch (_) {}
          },
        )
        ..loadRequest(Uri.parse(ResourceSyncService.instance.engineUrl));

      widget.controller._attach(ctrl);
      if (mounted) {
        setState(() => _wv = ctrl);
      }
    } catch (_) {
      if (mounted) setState(() => _supported = false);
    }
  }

  Future<void> _launchDesktopGpuViewport() async {
    final url = ResourceSyncService.instance.engineUrl;
    try {
      await Process.start('cmd', ['/c', 'start', 'msedge', '--app=$url']);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    if (!_supported) {
      return Container(
        color: CaosColors.bgObsidian,
        alignment: Alignment.center,
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CaosLogoWidget(size: 64, showAcronym: false),
            const SizedBox(height: 14),
            const Text(
              'Servidor local 3D activo en 127.0.0.1 (Recursos .GLB locales verificados)',
              textAlign: TextAlign.center,
              style: TextStyle(color: CaosColors.textSecondary, fontSize: 12.5),
            ),
            if (!kIsWeb && Platform.isWindows) ...[
              const SizedBox(height: 12),
              ElevatedButton.icon(
                onPressed: _launchDesktopGpuViewport,
                icon: const Icon(Icons.desktop_windows_outlined),
                label: const Text('ABRIR VENTANA 3D GPU (PC CONTROLES WASD + RATÓN)'),
              ),
            ],
          ],
        ),
      );
    }
    if (_wv == null) {
      return Container(
        color: CaosColors.bgObsidian,
        alignment: Alignment.center,
        child: const CircularProgressIndicator(color: CaosColors.amberAccent),
      );
    }
    return WebViewWidget(controller: _wv!);
  }
}
