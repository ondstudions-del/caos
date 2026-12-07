import 'package:flutter/material.dart';
import '../core/caos_theme.dart';
import '../services/resource_sync_service.dart';

class ResourceInstallerScreen extends StatefulWidget {
  final VoidCallback onReady;

  const ResourceInstallerScreen({super.key, required this.onReady});

  @override
  State<ResourceInstallerScreen> createState() => _ResourceInstallerScreenState();
}

class _ResourceInstallerScreenState extends State<ResourceInstallerScreen> {
  ResourceSyncProgress _progress = const ResourceSyncProgress(
    totalFiles: 231,
    verifiedFiles: 0,
    downloadedFiles: 0,
    skippedCachedFiles: 0,
    totalBytes: 365617152,
    processedBytes: 0,
    currentFileName: 'Conectando al repositorio de recursos CAOS (GitHub)...',
    statusMessage: 'Inicializando gestor local de recursos...',
  );
  bool _hasError = false;
  String _errorMsg = '';

  @override
  void initState() {
    super.initState();
    _runSync();
  }

  Future<void> _runSync() async {
    setState(() {
      _hasError = false;
      _errorMsg = '';
    });
    try {
      await ResourceSyncService.instance.syncAndVerifyResources(
        onProgress: (p) {
          if (!mounted) return;
          setState(() => _progress = p);
          if (p.completed) {
            Future.delayed(const Duration(milliseconds: 500), () {
              if (mounted) widget.onReady();
            });
          }
        },
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _hasError = true;
        _errorMsg = e.toString();
      });
    }
  }

  String _mb(int bytes) => (bytes / (1024 * 1024)).toStringAsFixed(2);

  @override
  Widget build(BuildContext context) {
    final pct = (_progress.fraction * 100).toStringAsFixed(0);

    return Scaffold(
      backgroundColor: CaosColors.bgObsidian,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const CaosLogoWidget(size: 82),
                  const SizedBox(height: 28),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: CaosColors.surfaceDark,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: CaosColors.borderSteel),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text(
                              'RECURSOS LOCALES DEL DISPOSITIVO',
                              style: TextStyle(
                                color: CaosColors.amberBright,
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 1.3,
                              ),
                            ),
                            Text(
                              '$pct%',
                              style: const TextStyle(
                                color: CaosColors.textPrimary,
                                fontSize: 14,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: LinearProgressIndicator(
                            value: _progress.fraction,
                            minHeight: 10,
                            backgroundColor: const Color(0xFF0A0D10),
                            color: CaosColors.amberAccent,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          _progress.statusMessage,
                          style: const TextStyle(
                            color: CaosColors.textPrimary,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          _progress.currentFileName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: CaosColors.textSecondary, fontSize: 12),
                        ),
                        const SizedBox(height: 14),
                        Wrap(
                          spacing: 12,
                          runSpacing: 8,
                          children: [
                            _statChip(Icons.verified_outlined, 'SHA-256 Verificados: ${_progress.verifiedFiles}/${_progress.totalFiles}'),
                            _statChip(Icons.sd_storage_outlined, '${_mb(_progress.processedBytes)} / ${_mb(_progress.totalBytes)} MB'),
                            _statChip(Icons.cached_rounded, 'En caché local: ${_progress.skippedCachedFiles}'),
                            _statChip(Icons.cloud_download_outlined, 'Actualizados: ${_progress.downloadedFiles}'),
                          ],
                        ),
                        const SizedBox(height: 12),
                        const Text(
                          'Modelos 3D (.glb CC0 de 3dassets.dev), edificios, armas, vehículos, personajes y audio 3D se almacenan localmente para jugar sin descargas constantes durante las partidas.',
                          style: TextStyle(color: CaosColors.textMuted, fontSize: 11, height: 1.4),
                        ),
                        if (_hasError) ...[
                          const SizedBox(height: 14),
                          Text(
                            _errorMsg,
                            style: const TextStyle(color: CaosColors.crimsonDanger, fontSize: 12),
                          ),
                          const SizedBox(height: 10),
                          ElevatedButton.icon(
                            onPressed: _runSync,
                            icon: const Icon(Icons.refresh),
                            label: const Text('REINTENTAR DESCARGA DE RECURSOS'),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _statChip(IconData icon, String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: CaosColors.panelCharcoal,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: CaosColors.borderSteel),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: CaosColors.amberAccent),
          const SizedBox(width: 6),
          Text(text, style: const TextStyle(color: CaosColors.textSecondary, fontSize: 11)),
        ],
      ),
    );
  }
}
