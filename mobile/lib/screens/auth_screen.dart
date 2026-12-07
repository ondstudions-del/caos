import 'package:flutter/material.dart';
import '../core/caos_theme.dart';
import '../services/caos_api_service.dart';

class AuthScreen extends StatefulWidget {
  final VoidCallback onAuthenticated;

  const AuthScreen({super.key, required this.onAuthenticated});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  bool _isRegister = true;
  bool _loading = false;
  String? _error;

  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  DateTime? _birthDate;

  int _calculateAge(DateTime dob) {
    final now = DateTime.now();
    int age = now.year - dob.year;
    if (now.month < dob.month || (now.month == dob.month && now.day < dob.day)) {
      age--;
    }
    return age;
  }

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(now.year - 19, 6, 15),
      firstDate: DateTime(1930, 1, 1),
      lastDate: now,
      helpText: 'FECHA DE NACIMIENTO (MÍNIMO 16 AÑOS)',
    );
    if (picked != null) {
      setState(() => _birthDate = picked);
    }
  }

  Future<void> _submit() async {
    setState(() {
      _error = null;
      _loading = true;
    });

    String? err;
    if (_isRegister) {
      if (_nameCtrl.text.trim().length < 3) {
        err = 'Ingresa un nombre de superviviente de al menos 3 caracteres.';
      } else if (_birthDate == null) {
        err = 'Selecciona tu fecha de nacimiento.';
      } else if (_calculateAge(_birthDate!) < 16) {
        err = 'Debes tener al menos 16 años cumplidos para crear una cuenta en CAOS.';
      } else if (!_emailCtrl.text.contains('@')) {
        err = 'Ingresa un correo electrónico válido.';
      } else if (_passCtrl.text.length < 6) {
        err = 'La contraseña debe tener mínimo 6 caracteres.';
      } else {
        final dobStr =
            '${_birthDate!.year.toString().padLeft(4, '0')}-${_birthDate!.month.toString().padLeft(2, '0')}-${_birthDate!.day.toString().padLeft(2, '0')}';
        err = await CaosApiService.instance.register(
          name: _nameCtrl.text.trim(),
          birthDate: dobStr,
          email: _emailCtrl.text.trim(),
          password: _passCtrl.text,
        );
      }
    } else {
      err = await CaosApiService.instance.login(
        emailOrName: _emailCtrl.text.trim(),
        password: _passCtrl.text,
      );
    }

    if (!mounted) return;
    setState(() {
      _loading = false;
      _error = err;
    });
    if (err == null) {
      widget.onAuthenticated();
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dobLabel = _birthDate == null
        ? 'Seleccionar fecha de nacimiento (Edad mínima: 16 años)'
        : 'Nacimiento: ${_birthDate!.year}-${_birthDate!.month.toString().padLeft(2, '0')}-${_birthDate!.day.toString().padLeft(2, '0')} (${_calculateAge(_birthDate!)} años)';

    return Scaffold(
      backgroundColor: CaosColors.bgObsidian,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: CaosColors.surfaceDark,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: CaosColors.borderSteel),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const CaosLogoWidget(size: 68),
                    const SizedBox(height: 20),
                    Row(
                      children: [
                        Expanded(
                          child: _tabBtn(
                            title: 'CREAR CUENTA',
                            active: _isRegister,
                            onTap: () => setState(() {
                              _isRegister = true;
                              _error = null;
                            }),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _tabBtn(
                            title: 'INICIAR SESIÓN',
                            active: !_isRegister,
                            onTap: () => setState(() {
                              _isRegister = false;
                              _error = null;
                            }),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    if (_isRegister) ...[
                      TextField(
                        controller: _nameCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Nombre del Superviviente',
                          prefixIcon: Icon(Icons.badge_outlined, color: CaosColors.amberAccent),
                        ),
                      ),
                      const SizedBox(height: 12),
                      InkWell(
                        onTap: _pickBirthDate,
                        borderRadius: BorderRadius.circular(8),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0E1217),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: CaosColors.borderSteel),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.calendar_month_outlined, color: CaosColors.amberAccent, size: 20),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  dobLabel,
                                  style: TextStyle(
                                    color: _birthDate == null ? CaosColors.textMuted : CaosColors.textPrimary,
                                    fontSize: 13,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    TextField(
                      controller: _emailCtrl,
                      keyboardType: TextInputType.emailAddress,
                      decoration: InputDecoration(
                        labelText: _isRegister ? 'Correo Electrónico' : 'Correo Electrónico o Nombre',
                        prefixIcon: const Icon(Icons.alternate_email, color: CaosColors.amberAccent),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _passCtrl,
                      obscureText: true,
                      decoration: const InputDecoration(
                        labelText: 'Contraseña',
                        prefixIcon: Icon(Icons.lock_outline, color: CaosColors.amberAccent),
                      ),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: CaosColors.bloodMuted.withValues(alpha: 0.4),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: CaosColors.crimsonDanger),
                        ),
                        child: Text(
                          _error!,
                          style: const TextStyle(color: CaosColors.textPrimary, fontSize: 12.5),
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    ElevatedButton(
                      onPressed: _loading ? null : _submit,
                      child: _loading
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black),
                            )
                          : Text(_isRegister ? 'REGISTRARSE EN EL UNIVERSO CAOS' : 'ENTRAR AL UNIVERSO PERSISTENTE'),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Universo único mundial compartido · Sin NPCs ni zombis · Progreso y personaje único persistente.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: CaosColors.textMuted, fontSize: 11),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _tabBtn({required String title, required bool active, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? CaosColors.amberAccent.withValues(alpha: 0.18) : CaosColors.panelCharcoal,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: active ? CaosColors.amberAccent : CaosColors.borderSteel),
        ),
        child: Text(
          title,
          style: TextStyle(
            color: active ? CaosColors.amberBright : CaosColors.textSecondary,
            fontWeight: FontWeight.w800,
            fontSize: 12,
            letterSpacing: 1.0,
          ),
        ),
      ),
    );
  }
}
