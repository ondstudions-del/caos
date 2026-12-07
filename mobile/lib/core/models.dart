class PlayerAccount {
  final String id;
  final String name;
  final String email;
  final String birthDate;
  final String phoneNumber;
  int reputation;
  int credits;
  Map<String, dynamic> privacy;
  Map<String, dynamic> stats;

  PlayerAccount({
    required this.id,
    required this.name,
    required this.email,
    required this.birthDate,
    required this.phoneNumber,
    required this.reputation,
    required this.credits,
    required this.privacy,
    required this.stats,
  });

  factory PlayerAccount.fromJson(Map<String, dynamic> j) {
    return PlayerAccount(
      id: j['id']?.toString() ?? '',
      name: j['name']?.toString() ?? 'Superviviente',
      email: j['email']?.toString() ?? '',
      birthDate: j['birthDate']?.toString() ?? '2000-01-01',
      phoneNumber: j['phoneNumber']?.toString() ?? '0414-0000000',
      reputation: (j['reputation'] as num?)?.toInt() ?? 100,
      credits: (j['credits'] as num?)?.toInt() ?? 100,
      privacy: Map<String, dynamic>.from(j['privacy'] as Map? ?? {}),
      stats: Map<String, dynamic>.from(j['stats'] as Map? ?? {}),
    );
  }

  String get reputationRank {
    if (reputation >= 145) return 'Alianza Confiable';
    if (reputation >= 95) return 'Superviviente Neutral';
    if (reputation >= 50) return 'Sospechoso / Merodeador';
    return 'Forajido Peligroso';
  }
}

class CharacterAppearance {
  String gender; // 'male' | 'female'
  bool customized;
  double faceShape;
  double cheekbones;
  double jawWidth;
  String eyeColor;
  double eyeSize;
  double noseProfile;
  double mouthWidth;
  String hairStyle;
  String hairColor;
  String skinTone;
  double heightMeters;
  String bodyBuild; // 'slim' | 'athletic' | 'medium' | 'heavy'
  String topOutfit;
  String bottomOutfit;
  String outfitColor;

  CharacterAppearance({
    this.gender = 'male',
    this.customized = false,
    this.faceShape = 0.5,
    this.cheekbones = 0.5,
    this.jawWidth = 0.5,
    this.eyeColor = '#3b2818',
    this.eyeSize = 0.5,
    this.noseProfile = 0.5,
    this.mouthWidth = 0.5,
    this.hairStyle = 'corto_urbano',
    this.hairColor = '#1c1714',
    this.skinTone = '#b67d56',
    this.heightMeters = 1.75,
    this.bodyBuild = 'athletic',
    this.topOutfit = 'chaqueta_desgastada',
    this.bottomOutfit = 'jean_superviviente',
    this.outfitColor = '#38413a',
  });

  factory CharacterAppearance.fromJson(Map<String, dynamic> j) {
    return CharacterAppearance(
      gender: j['gender']?.toString() ?? 'male',
      customized: j['customized'] == true,
      faceShape: (j['faceShape'] as num?)?.toDouble() ?? 0.5,
      cheekbones: (j['cheekbones'] as num?)?.toDouble() ?? 0.5,
      jawWidth: (j['jawWidth'] as num?)?.toDouble() ?? 0.5,
      eyeColor: j['eyeColor']?.toString() ?? '#3b2818',
      eyeSize: (j['eyeSize'] as num?)?.toDouble() ?? 0.5,
      noseProfile: (j['noseProfile'] as num?)?.toDouble() ?? 0.5,
      mouthWidth: (j['mouthWidth'] as num?)?.toDouble() ?? 0.5,
      hairStyle: j['hairStyle']?.toString() ?? 'corto_urbano',
      hairColor: j['hairColor']?.toString() ?? '#1c1714',
      skinTone: j['skinTone']?.toString() ?? '#b67d56',
      heightMeters: (j['heightMeters'] as num?)?.toDouble() ?? 1.75,
      bodyBuild: j['bodyBuild']?.toString() ?? 'athletic',
      topOutfit: j['topOutfit']?.toString() ?? 'chaqueta_desgastada',
      bottomOutfit: j['bottomOutfit']?.toString() ?? 'jean_superviviente',
      outfitColor: j['outfitColor']?.toString() ?? '#38413a',
    );
  }

  Map<String, dynamic> toJson() => {
        'gender': gender,
        'customized': customized,
        'faceShape': faceShape,
        'cheekbones': cheekbones,
        'jawWidth': jawWidth,
        'eyeColor': eyeColor,
        'eyeSize': eyeSize,
        'noseProfile': noseProfile,
        'mouthWidth': mouthWidth,
        'hairStyle': hairStyle,
        'hairColor': hairColor,
        'skinTone': skinTone,
        'heightMeters': heightMeters,
        'bodyBuild': bodyBuild,
        'topOutfit': topOutfit,
        'bottomOutfit': bottomOutfit,
        'outfitColor': outfitColor,
      };
}

class SurvivalVitals {
  double health;
  double hunger;
  double thirst;
  double sleep;
  double bodyTempC;
  double stamina;
  bool bleeding;
  bool fracture;
  String sickness;

  SurvivalVitals({
    this.health = 100,
    this.hunger = 82,
    this.thirst = 78,
    this.sleep = 88,
    this.bodyTempC = 36.8,
    this.stamina = 100,
    this.bleeding = false,
    this.fracture = false,
    this.sickness = 'ninguna',
  });

  factory SurvivalVitals.fromJson(Map<String, dynamic> j) {
    return SurvivalVitals(
      health: (j['health'] as num?)?.toDouble() ?? 100,
      hunger: (j['hunger'] as num?)?.toDouble() ?? 80,
      thirst: (j['thirst'] as num?)?.toDouble() ?? 80,
      sleep: (j['sleep'] as num?)?.toDouble() ?? 85,
      bodyTempC: (j['bodyTempC'] as num?)?.toDouble() ?? 36.8,
      stamina: (j['stamina'] as num?)?.toDouble() ?? 100,
      bleeding: j['bleeding'] == true,
      fracture: j['fracture'] == true,
      sickness: j['sickness']?.toString() ?? 'ninguna',
    );
  }

  Map<String, dynamic> toJson() => {
        'health': double.parse(health.toStringAsFixed(1)),
        'hunger': double.parse(hunger.toStringAsFixed(1)),
        'thirst': double.parse(thirst.toStringAsFixed(1)),
        'sleep': double.parse(sleep.toStringAsFixed(1)),
        'bodyTempC': double.parse(bodyTempC.toStringAsFixed(1)),
        'stamina': double.parse(stamina.toStringAsFixed(1)),
        'bleeding': bleeding,
        'fracture': fracture,
        'sickness': sickness,
      };
}

class InventoryItem {
  final String uid;
  final String id;
  final String name;
  final String category;
  final double weightKg;
  int qty;
  int? ammo;
  int? damage;
  int? armor;
  double? liters;

  InventoryItem({
    required this.uid,
    required this.id,
    required this.name,
    required this.category,
    required this.weightKg,
    this.qty = 1,
    this.ammo,
    this.damage,
    this.armor,
    this.liters,
  });

  factory InventoryItem.fromJson(Map<String, dynamic> j) {
    return InventoryItem(
      uid: j['uid']?.toString() ?? 'itm_${DateTime.now().microsecondsSinceEpoch}',
      id: j['id']?.toString() ?? 'item_ration',
      name: j['name']?.toString() ?? 'Objeto',
      category: j['category']?.toString() ?? 'misc',
      weightKg: (j['weightKg'] as num?)?.toDouble() ?? 0.5,
      qty: (j['qty'] as num?)?.toInt() ?? 1,
      ammo: (j['ammo'] as num?)?.toInt(),
      damage: (j['damage'] as num?)?.toInt(),
      armor: (j['armor'] as num?)?.toInt(),
      liters: (j['liters'] as num?)?.toDouble(),
    );
  }

  Map<String, dynamic> toJson() => {
        'uid': uid,
        'id': id,
        'name': name,
        'category': category,
        'weightKg': weightKg,
        'qty': qty,
        if (ammo != null) 'ammo': ammo,
        if (damage != null) 'damage': damage,
        if (armor != null) 'armor': armor,
        if (liters != null) 'liters': liters,
      };
}

class CharacterData {
  String gender;
  CharacterAppearance appearance;
  SurvivalVitals vitals;
  Map<String, dynamic> position;
  String backpackId;
  List<InventoryItem> inventory;
  Map<String, dynamic> equipped;
  String radioFreq;

  CharacterData({
    required this.gender,
    required this.appearance,
    required this.vitals,
    required this.position,
    required this.backpackId,
    required this.inventory,
    required this.equipped,
    required this.radioFreq,
  });

  double get maxBackpackKg {
    if (backpackId == 'gear_military_pack') return 45.0;
    if (backpackId == 'gear_expedition_pack') return 30.0;
    return 15.0;
  }

  String get backpackName {
    if (backpackId == 'gear_military_pack') return 'Mochila Militar de Carga (45 kg)';
    if (backpackId == 'gear_expedition_pack') return 'Mochila de Expedición (30 kg)';
    return 'Mochila Urbana Ligera (15 kg)';
  }

  double get currentWeightKg {
    double sum = 0;
    for (final it in inventory) {
      sum += it.weightKg * it.qty;
    }
    return double.parse(sum.toStringAsFixed(2));
  }

  factory CharacterData.fromJson(Map<String, dynamic> j) {
    final invRaw = j['inventory'] as List? ?? [];
    return CharacterData(
      gender: j['gender']?.toString() ?? 'male',
      appearance: CharacterAppearance.fromJson(Map<String, dynamic>.from(j['appearance'] as Map? ?? {})),
      vitals: SurvivalVitals.fromJson(Map<String, dynamic>.from(j['vitals'] as Map? ?? {})),
      position: Map<String, dynamic>.from(j['position'] as Map? ?? {'x': -14.0, 'y': 0.0, 'z': 20.0, 'yaw': 0.0, 'region': 'ciudad_capital'}),
      backpackId: j['backpackId']?.toString() ?? 'gear_daypack',
      inventory: invRaw.map((e) => InventoryItem.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
      equipped: Map<String, dynamic>.from(j['equipped'] as Map? ?? {}),
      radioFreq: j['radioFreq']?.toString() ?? '104.5',
    );
  }
}

class ResourceFileEntry {
  final String id;
  final String name;
  final String category;
  final String relativePath;
  final String assetsPath;
  final String format;
  final int sizeBytes;
  final String sha256;
  final String license;
  final String sourcePage;
  final bool integrated;
  final String downloadUrl;
  final String fallbackCdnUrl;

  ResourceFileEntry({
    required this.id,
    required this.name,
    required this.category,
    required this.relativePath,
    this.assetsPath = '',
    this.format = '',
    required this.sizeBytes,
    required this.sha256,
    this.license = 'CC0 1.0',
    this.sourcePage = 'github.com/ondstudions-del/caos',
    this.integrated = true,
    required this.downloadUrl,
    required this.fallbackCdnUrl,
  });

  factory ResourceFileEntry.fromJson(Map<String, dynamic> j) {
    final rel = j['relativePath']?.toString() ?? '';
    final ext = rel.contains('.') ? rel.split('.').last.toUpperCase() : 'BIN';
    return ResourceFileEntry(
      id: j['id']?.toString() ?? '',
      name: j['name']?.toString() ?? '',
      category: j['category']?.toString() ?? 'models',
      relativePath: rel,
      assetsPath: j['assetsPath']?.toString() ?? '',
      format: j['format']?.toString().isNotEmpty == true ? j['format'].toString() : ext,
      sizeBytes: (j['sizeBytes'] as num?)?.toInt() ?? 0,
      sha256: j['sha256']?.toString() ?? '',
      license: j['license']?.toString() ?? 'CC0 1.0',
      sourcePage: j['sourcePage']?.toString() ?? 'Repositorio Local / CAOS',
      integrated: j['integrated'] != false,
      downloadUrl: j['downloadUrl']?.toString() ?? '',
      fallbackCdnUrl: (j['fallbackUrl'] ?? j['fallbackCdnUrl'])?.toString() ?? '',
    );
  }
}

class ResourceCatalogItem {
  final ResourceFileEntry entry;
  final bool isDownloadedLocally;
  final int localFileBytes;

  const ResourceCatalogItem({
    required this.entry,
    required this.isDownloadedLocally,
    required this.localFileBytes,
  });
}
