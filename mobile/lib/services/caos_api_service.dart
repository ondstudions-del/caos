import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../core/models.dart';

class CaosApiService {
  CaosApiService._();
  static final CaosApiService instance = CaosApiService._();

  static const String defaultServerUrl = 'https://caos-global.ondstudions.workers.dev';

  String _serverUrl = defaultServerUrl;
  String? _token;
  PlayerAccount? currentAccount;
  CharacterData? currentCharacter;

  bool get isAuthenticated => _token != null && currentAccount != null && currentCharacter != null;
  String get serverUrl => _serverUrl;

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    _serverUrl = prefs.getString('caos_server_url') ?? defaultServerUrl;
    _token = prefs.getString('caos_session_token');
    if (_token != null && _token!.isNotEmpty) {
      try {
        final res = await _get('/api/auth/me');
        if (res['ok'] == true) {
          currentAccount = PlayerAccount.fromJson(Map<String, dynamic>.from(res['account'] as Map));
          currentCharacter = CharacterData.fromJson(Map<String, dynamic>.from(res['character'] as Map));
        } else {
          await clearSession();
        }
      } catch (_) {}
    }
  }

  Future<void> clearSession() async {
    _token = null;
    currentAccount = null;
    currentCharacter = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('caos_session_token');
  }

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (_token != null) 'Authorization': 'Bearer $_token',
      };

  Future<Map<String, dynamic>> _get(String path) async {
    final resp = await http
        .get(Uri.parse('$_serverUrl$path'), headers: _headers)
        .timeout(const Duration(seconds: 12));
    return jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body) async {
    final resp = await http
        .post(Uri.parse('$_serverUrl$path'), headers: _headers, body: jsonEncode(body))
        .timeout(const Duration(seconds: 12));
    return jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>;
  }

  Future<String?> register({
    required String name,
    required String birthDate,
    required String email,
    required String password,
  }) async {
    try {
      final res = await _post('/api/auth/register', {
        'name': name,
        'birthDate': birthDate,
        'email': email,
        'password': password,
      });
      if (res['ok'] != true) return res['error']?.toString() ?? 'Error al registrar cuenta.';
      _token = res['token']?.toString();
      currentAccount = PlayerAccount.fromJson(Map<String, dynamic>.from(res['account'] as Map));
      currentCharacter = CharacterData.fromJson(Map<String, dynamic>.from(res['character'] as Map));
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('caos_session_token', _token!);
      return null;
    } catch (e) {
      return 'Error de conexión con el servidor global de CAOS: $e';
    }
  }

  Future<String?> login({required String emailOrName, required String password}) async {
    try {
      final res = await _post('/api/auth/login', {
        'email': emailOrName,
        'password': password,
      });
      if (res['ok'] != true) return res['error']?.toString() ?? 'Credenciales inválidas.';
      _token = res['token']?.toString();
      currentAccount = PlayerAccount.fromJson(Map<String, dynamic>.from(res['account'] as Map));
      currentCharacter = CharacterData.fromJson(Map<String, dynamic>.from(res['character'] as Map));
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('caos_session_token', _token!);
      return null;
    } catch (e) {
      return 'Error de conexión con el servidor global de CAOS: $e';
    }
  }

  Future<bool> saveCharacterAppearance(CharacterAppearance appearance) async {
    try {
      final res = await _post('/api/character/customize', appearance.toJson());
      if (res['ok'] == true && currentCharacter != null) {
        appearance.customized = true;
        currentCharacter!.gender = appearance.gender;
        currentCharacter!.appearance = appearance;
        return true;
      }
    } catch (_) {}
    return false;
  }

  Future<Map<String, dynamic>?> syncOpenWorld({Map<String, dynamic>? statsDelta}) async {
    final c = currentCharacter;
    if (c == null) return null;
    try {
      final res = await _post('/api/world/sync', {
        'position': c.position,
        'vitals': c.vitals.toJson(),
        'inventory': c.inventory.map((e) => e.toJson()).toList(),
        'equipped': c.equipped,
        'backpackId': c.backpackId,
        'radioFreq': c.radioFreq,
        if (statsDelta != null) 'statsDelta': statsDelta,
      });
      if (res['ok'] == true) return res;
    } catch (_) {}
    return null;
  }

  Future<void> disconnectImmediately() async {
    final c = currentCharacter;
    try {
      await _post('/api/world/disconnect', {
        if (c != null) 'position': c.position,
        if (c != null) 'vitals': c.vitals.toJson(),
        if (c != null) 'inventory': c.inventory.map((e) => e.toJson()).toList(),
        if (c != null) 'equipped': c.equipped,
      });
    } catch (_) {}
  }

  Future<Map<String, dynamic>?> reportDeath() async {
    final c = currentCharacter;
    if (c == null) return null;
    try {
      final res = await _post('/api/world/death', {'position': c.position});
      if (res['ok'] == true) {
        c.inventory.clear();
        c.equipped.clear();
        c.backpackId = 'gear_daypack';
        c.vitals = SurvivalVitals.fromJson(Map<String, dynamic>.from(res['vitals'] as Map));
        c.position = Map<String, dynamic>.from(res['respawn'] as Map);
        return res;
      }
    } catch (_) {}
    return null;
  }

  Future<List<InventoryItem>> pickupLootDrop(String dropId) async {
    try {
      final res = await _post('/api/world/loot', {'dropId': dropId});
      if (res['ok'] == true) {
        final raw = res['items'] as List? ?? [];
        return raw.map((e) => InventoryItem.fromJson(Map<String, dynamic>.from(e as Map))).toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> markContainerScavenged(String containerId) async {
    try {
      await _post('/api/world/loot', {'containerId': containerId});
    } catch (_) {}
  }

  Future<void> sendCombatHit(String targetAccountId, int damage) async {
    try {
      await _post('/api/world/hit', {'targetAccountId': targetAccountId, 'damage': damage});
    } catch (_) {}
  }

  Future<Map<String, dynamic>> vehicleAction(Map<String, dynamic> payload) async {
    try {
      return await _post('/api/vehicles/action', payload);
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>> fetchProperties() async {
    try {
      return await _get('/api/properties');
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>> propertyAction(Map<String, dynamic> payload) async {
    try {
      return await _post('/api/properties/action', payload);
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>> fetchEconomy() async {
    try {
      return await _get('/api/economy');
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>> economyAction(Map<String, dynamic> payload) async {
    try {
      final res = await _post('/api/economy/action', payload);
      await refreshAccountMe();
      return res;
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>> joinBattleRoyale({required String mode, String? duoCode}) async {
    try {
      return await _post('/api/br/join', {'mode': mode, if (duoCode != null) 'duoCode': duoCode});
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>?> syncBattleRoyale(Map<String, dynamic> payload) async {
    try {
      final res = await _post('/api/br/sync', payload);
      if (res['ok'] == true) return res;
    } catch (_) {}
    return null;
  }

  Future<Map<String, dynamic>> fetchSocial() async {
    try {
      return await _get('/api/social');
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<Map<String, dynamic>> socialAction(Map<String, dynamic> payload) async {
    try {
      return await _post('/api/social/action', payload);
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  Future<void> sendComms(Map<String, dynamic> payload) async {
    try {
      await _post('/api/comms/send', payload);
    } catch (_) {}
  }

  Future<List<Map<String, dynamic>>> pollComms({
    required String freq,
    required double x,
    required double z,
    required int sinceMs,
    String groupId = '',
  }) async {
    try {
      final res = await _get('/api/comms/poll?freq=$freq&x=$x&z=$z&since=$sinceMs&groupId=$groupId');
      if (res['ok'] == true) {
        return (res['messages'] as List? ?? [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> refreshAccountMe() async {
    try {
      final res = await _get('/api/auth/me');
      if (res['ok'] == true) {
        currentAccount = PlayerAccount.fromJson(Map<String, dynamic>.from(res['account'] as Map));
      }
    } catch (_) {}
  }
}
