import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';

import '../core/caos_theme.dart';
import '../services/resource_sync_service.dart';

class Caos3DController {
  InAppWebViewController? _webController;
  bool _engineReady = false;
  final List<Map<String, dynamic>> _pendingQueue = [];

  void _attach(InAppWebViewController c) {
    _webController = c;
  }

  void _markReady() {
    _engineReady = true;
    final copy = List<Map<String, dynamic>>.from(_pendingQueue);
    _pendingQueue.clear();
    for (final cmd in copy) {
      sendCommand(cmd);
    }
  }

  Future<void> sendCommand(Map<String, dynamic> cmd) async {
    if (_webController == null || !_engineReady) {
      _pendingQueue.add(cmd);
      return;
    }
    final encoded = jsonEncode(cmd);
    try {
      await _webController!.evaluateJavascript(
        source: 'window.caosCommand && window.caosCommand($encoded);',
      );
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
  String? _engineUrl;
  String? _errorMsg;
  int _recoveryKey = 0;

  @override
  void initState() {
    super.initState();
    _initEngine();
  }

  Future<void> _initEngine() async {
    try {
      await ResourceSyncService.instance.startLocalAssetServer();
      final mode = widget.initialModeCommand['mode']?.toString() ?? 'preview';
      final baseUrl = ResourceSyncService.instance.engineUrl;
      if (mounted) {
        setState(() {
          _engineUrl = '$baseUrl?mode=${Uri.encodeComponent(mode)}';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _errorMsg = e.toString());
      }
    }
  }

  void _handleRawMessage(dynamic raw) {
    try {
      Map<String, dynamic> decoded;
      if (raw is String) {
        decoded = jsonDecode(raw) as Map<String, dynamic>;
      } else if (raw is Map) {
        decoded = Map<String, dynamic>.from(raw);
      } else {
        return;
      }
      if (decoded['type'] == 'engine_ready') {
        widget.controller._markReady();
        widget.controller.sendCommand(widget.initialModeCommand);
      }
      widget.onEngineEvent?.call(decoded);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    if (_errorMsg != null) {
      return Container(
        color: CaosColors.bgObsidian,
        alignment: Alignment.center,
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CaosLogoWidget(size: 64, showAcronym: false),
            const SizedBox(height: 12),
            Text(
              'Motor 3D esperando inicialización: $_errorMsg',
              textAlign: TextAlign.center,
              style: const TextStyle(color: CaosColors.textSecondary, fontSize: 12.5),
            ),
          ],
        ),
      );
    }

    if (_engineUrl == null) {
      return Container(
        color: CaosColors.bgObsidian,
        alignment: Alignment.center,
        child: const CircularProgressIndicator(color: CaosColors.amberAccent),
      );
    }

    return InAppWebView(
      key: ValueKey(_recoveryKey),
      initialUrlRequest: URLRequest(url: WebUri(_engineUrl!)),
      initialSettings: InAppWebViewSettings(
        javaScriptEnabled: true,
        mediaPlaybackRequiresUserGesture: false,
        allowsInlineMediaPlayback: true,
        allowUniversalAccessFromFileURLs: true,
        allowFileAccessFromFileURLs: true,
        hardwareAcceleration: true,
        useHybridComposition: true,
        transparentBackground: false,
        disableContextMenu: true,
        supportZoom: false,
        isInspectable: kDebugMode,
      ),
      onWebViewCreated: (controller) {
        widget.controller._attach(controller);
        controller.addJavaScriptHandler(
          handlerName: 'CaosChannel',
          callback: (args) {
            if (args.isNotEmpty) {
              _handleRawMessage(args.first);
            }
            return {'ok': true};
          },
        );
      },
      onLoadStop: (controller, url) async {
        widget.controller._attach(controller);
        widget.controller._markReady();
        await widget.controller.sendCommand(widget.initialModeCommand);
      },
      onRenderProcessGone: (controller, detail) {
        // Auto-recover if Android WebView renderer drops under low memory instead of killing the entire app!
        debugPrint('CAOS WebView renderer recovered cleanly (didCrash=${detail.didCrash})');
        widget.controller._engineReady = false;
        widget.controller.sendCommand({'action': 'set_quality', 'quality': 'low'});
        if (mounted) {
          setState(() => _recoveryKey++);
        }
      },
      onReceivedError: (controller, request, error) {
        debugPrint('CAOS WebView error: ${error.description}');
      },
    );
  }
}
