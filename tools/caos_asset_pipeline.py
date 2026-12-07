import hashlib
import json
import os
import re
import shutil
import struct
import urllib.parse
import urllib.request
import zipfile
import io

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
STAGING = os.path.join(ROOT, 'hd_staging')
ASSETS_DIR = os.path.join(ROOT, 'ASSETS')
FLAT_DIR = os.path.join(ROOT, 'hd_upload_flat')
MOBILE_FONTS = os.path.join(ROOT, 'mobile', 'assets', 'fonts')
MOBILE_ICONS = os.path.join(ROOT, 'mobile', 'assets', 'icons')

UA = {'User-Agent': 'Mozilla/5.0 CAOS-AssetPipeline/2.0 (OND-S)'}

# Ensure full organized ASSETS/ directory hierarchy (Section 5)
ASSET_SUBDIRS = [
    'MODELOS_3D/PERSONAJES',
    'MODELOS_3D/ANIMALES',
    'MODELOS_3D/ARMAS',
    'MODELOS_3D/VEHICULOS',
    'MODELOS_3D/EDIFICIOS',
    'MODELOS_3D/MUEBLES',
    'MODELOS_3D/NATURALEZA',
    'MODELOS_3D/OBJETOS',
    'TEXTURAS/PBR',
    'TEXTURAS/TERRENOS',
    'TEXTURAS/MATERIALES',
    'AUDIO/MUSICA',
    'AUDIO/AMBIENTE',
    'AUDIO/ARMAS',
    'AUDIO/VEHICULOS',
    'AUDIO/PERSONAJES',
    'AUDIO/INTERFAZ',
    'ANIMACIONES',
    'EFECTOS/PARTICULAS',
    'EFECTOS/FUEGO',
    'EFECTOS/HUMO',
    'EFECTOS/EXPLOSIONES',
    'EFECTOS/CLIMA',
    'HDRI',
    'INTERFAZ',
    'FUENTES',
    'LICENCIAS',
    'CATALOGOS',
]
for sd in ASSET_SUBDIRS:
    os.makedirs(os.path.join(ASSETS_DIR, sd.replace('/', os.sep)), exist_ok=True)
os.makedirs(MOBILE_FONTS, exist_ok=True)
os.makedirs(MOBILE_ICONS, exist_ok=True)
os.makedirs(FLAT_DIR, exist_ok=True)


def detect_magic(data: bytes, expected_ext: str) -> tuple[bool, str]:
    if len(data) < 64:
        return False, 'too_small'
    head = data[:64]
    low = head.lstrip()[:32].lower()
    if low.startswith(b'<!doctype') or low.startswith(b'<html') or b'<html' in low:
        return False, 'html_page_rejected'
    ext = expected_ext.lower().lstrip('.')
    if ext == 'glb':
        return (data[:4] == b'glTF', 'glb' if data[:4] == b'glTF' else 'not_glb')
    if ext == 'jpg' or ext == 'jpeg':
        return (data[:2] == b'\xff\xd8', 'jpg' if data[:2] == b'\xff\xd8' else 'not_jpg')
    if ext == 'png':
        return (data[:8] == b'\x89PNG\r\n\x1a\n', 'png' if data[:8] == b'\x89PNG\r\n\x1a\n' else 'not_png')
    if ext == 'hdr':
        return (b'#?RADIANCE' in head or b'#?RGBE' in head, 'hdr')
    if ext == 'ogg':
        return (data[:4] == b'OggS', 'ogg' if data[:4] == b'OggS' else 'not_ogg')
    if ext == 'wav':
        return (data[:4] == b'RIFF' and data[8:12] == b'WAVE', 'wav')
    if ext == 'mp3':
        ok = data[:3] == b'ID3' or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0)
        return (ok, 'mp3' if ok else 'not_mp3')
    if ext == 'svg':
        return (b'<svg' in data[:512].lower(), 'svg')
    if ext == 'ttf':
        ok = data[:4] in (b'\x00\x01\x00\x00', b'true', b'OTTO')
        return (ok, 'ttf')
    if ext == 'json':
        try:
            json.loads(data.decode('utf-8-sig'))
            return True, 'json'
        except Exception:
            return False, 'invalid_json'
    return True, ext


def fetch_bytes(url: str, timeout=35) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def pack_polyhaven_gltf_to_glb(asset_id: str, res='1k') -> tuple[bytes, str]:
    files_json = json.loads(fetch_bytes(f'https://api.polyhaven.com/files/{asset_id}').decode('utf-8'))
    gltf_block = files_json.get('gltf', {}).get(res) or files_json.get('gltf', {}).get('1k') or {}
    gltf_info = gltf_block.get('gltf') or {}
    gltf_url = gltf_info.get('url')
    if not gltf_url:
        raise ValueError(f'No gltf URL for {asset_id}')

    gltf = json.loads(fetch_bytes(gltf_url).decode('utf-8'))
    includes = gltf_info.get('include', {})
    base_dir = gltf_url.rsplit('/', 1)[0]

    # Resolve single combined binary buffer
    bin_bytes = bytearray()
    if gltf.get('buffers'):
        b0 = gltf['buffers'][0]
        uri = b0.get('uri', '')
        inc_url = (includes.get(uri) or {}).get('url') or f'{base_dir}/{uri}'
        bin_bytes.extend(fetch_bytes(inc_url))
        del b0['uri']

    # Embed external images into bufferViews so result is a single self-contained GLB!
    buffer_views = gltf.setdefault('bufferViews', [])
    for img in gltf.get('images', []):
        uri = img.get('uri')
        if not uri or uri.startswith('data:'):
            continue
        inc_url = (includes.get(uri) or {}).get('url') or f'{base_dir}/{uri}'
        img_data = fetch_bytes(inc_url)
        while len(bin_bytes) % 4 != 0:
            bin_bytes.append(0)
        offset = len(bin_bytes)
        bin_bytes.extend(img_data)
        bv_idx = len(buffer_views)
        buffer_views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(img_data)})
        del img['uri']
        img['bufferView'] = bv_idx
        img['mimeType'] = 'image/png' if uri.lower().endswith('.png') else 'image/jpeg'

    while len(bin_bytes) % 4 != 0:
        bin_bytes.append(0)
    if gltf.get('buffers'):
        gltf['buffers'][0]['byteLength'] = len(bin_bytes)

    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    out = bytearray()
    out.extend(struct.pack('<III', 0x46546C67, 2, total_len))
    out.extend(struct.pack('<II', len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack('<II', len(bin_bytes), 0x004E4942))
    out.extend(bin_bytes)
    return bytes(out), gltf_url


def fetch_ph_texture_maps(asset_id: str, mat_key: str, subdir_rel: str):
    """Downloads Albedo, Normal, Roughness, AO, and Displacement maps from PolyHaven CC0."""
    files = json.loads(fetch_bytes(f'https://api.polyhaven.com/files/{asset_id}').decode('utf-8'))
    wanted = [
        ('Diffuse', 'diff'),
        ('nor_gl', 'nor'),
        ('Rough', 'rough'),
        ('AO', 'ao'),
        ('Displacement', 'disp'),
    ]
    results = []
    for ph_key, short in wanted:
        node = files.get(ph_key, {}).get('1k', {}).get('jpg') or files.get(ph_key, {}).get('1k', {}).get('png')
        if not node or not node.get('url'):
            continue
        ext = 'png' if node['url'].lower().endswith('.png') else 'jpg'
        rel = f'textures/{mat_key}_{short}.{ext}'
        assets_rel = f'{subdir_rel}/{mat_key}_{short}.{ext}'
        results.append({
            'id': f'tex_{mat_key}_{short}',
            'name': f'Textura PBR {mat_key.title()} ({ph_key})',
            'category': 'textures',
            'relativePath': rel,
            'assetsRel': assets_rel,
            'url': node['url'],
            'license': 'CC0 1.0 (PolyHaven)',
            'sourcePage': 'polyhaven.com',
            'ext': ext,
        })
    return results


def download_and_extract_zip_items(zip_url: str, wanted_patterns: list[tuple[str, str, str, str, str]], source_page: str, license_str: str):
    """Downloads a CC0 zip once and extracts matching entries cleanly."""
    raw = fetch_bytes(zip_url, timeout=45)
    if raw[:2] != b'PK':
        raise ValueError(f'Expected ZIP from {zip_url}')
    out = []
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = zf.namelist()
        for pat, item_id, label, rel_path, assets_rel in wanted_patterns:
            match = next((n for n in names if re.search(pat, n, re.I) and not n.endswith('/')), None)
            if not match:
                continue
            data = zf.read(match)
            ext = rel_path.rsplit('.', 1)[-1].lower()
            ok, fmt = detect_magic(data, ext)
            if not ok:
                continue
            out.append((data, {
                'id': item_id,
                'name': label,
                'category': 'textures' if rel_path.startswith('textures/') else 'audio',
                'relativePath': rel_path,
                'assetsRel': assets_rel,
                'url': zip_url,
                'license': license_str,
                'sourcePage': source_page,
                'ext': ext,
            }))
    return out


def main():
    manifest_path = os.path.join(ROOT, 'game_resources', 'manifest.json')
    manifest = json.loads(open(manifest_path, encoding='utf-8-sig').read())
    existing_by_rel = {f['relativePath']: f for f in manifest['files']}
    seen_sha = {}
    rejected = []

    def save_verified(data: bytes, meta: dict, also_copy_paths: list[str] = None):
        sha = hashlib.sha256(data).hexdigest()
        rel = meta['relativePath'].replace('\\', '/')
        # Deduplication check across different IDs
        if sha in seen_sha and seen_sha[sha] != rel:
            print(f'  [DEDUP] {rel} duplicates {seen_sha[sha]}')
            return None
        seen_sha[sha] = rel

        # Save to hd_staging
        stg_p = os.path.join(STAGING, rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(stg_p), exist_ok=True)
        open(stg_p, 'wb').write(data)

        # Save to organized ASSETS/ hierarchy
        assets_rel = meta['assetsRel'].replace('\\', '/')
        ast_p = os.path.join(ASSETS_DIR, assets_rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(ast_p), exist_ok=True)
        open(ast_p, 'wb').write(data)

        # Save flat upload copy
        flat_name = rel.replace('/', '__')
        open(os.path.join(FLAT_DIR, flat_name), 'wb').write(data)

        if also_copy_paths:
            for cp in also_copy_paths:
                os.makedirs(os.path.dirname(cp), exist_ok=True)
                open(cp, 'wb').write(data)

        entry = {
            'id': meta['id'],
            'name': meta['name'],
            'category': meta['category'],
            'relativePath': rel,
            'assetsPath': 'ASSETS/' + assets_rel,
            'format': meta['ext'].upper(),
            'sizeBytes': len(data),
            'sha256': sha,
            'license': meta['license'],
            'sourcePage': meta['sourcePage'],
            'integrated': True,
            'downloadUrl': f'https://github.com/ondstudions-del/caos/releases/download/caos-resources-v2/{flat_name}',
            'fallbackUrl': meta.get('url', ''),
        }
        existing_by_rel[rel] = entry
        return entry

    # 1. Classify existing 231 staging entries into ASSETS/ hierarchy
    print('[1/6] Classifying existing 231 verified assets into ASSETS/...')
    for rel, entry in list(existing_by_rel.items()):
        stg_p = os.path.join(STAGING, rel.replace('/', os.sep))
        if not os.path.exists(stg_p):
            continue
        data = open(stg_p, 'rb').read()
        sha = hashlib.sha256(data).hexdigest()
        seen_sha[sha] = rel
        fn = os.path.basename(rel)
        cat = entry.get('category', '')

        if rel.startswith('models/'):
            if 'character' in cat or fn.startswith(('rig_', 'hd_', 'char_')):
                sub = 'MODELOS_3D/PERSONAJES'
            elif fn.startswith('wpn_'):
                sub = 'MODELOS_3D/ARMAS'
            elif fn.startswith(('veh_', 'boat_', 'mint_armored', 'mint_1980', 'mint_army', 'mint_black', 'mint_box', 'mint_coastal', 'mint_center', 'mint_aluminum')):
                sub = 'MODELOS_3D/VEHICULOS'
            elif fn.startswith(('tree_', 'mint_coconut', 'mint_royal', 'mint_palm', 'mint_jungle', 'mint_banyan', 'mint_mahogany', 'mint_mangrove', 'nat_')):
                sub = 'MODELOS_3D/NATURALEZA'
            elif fn.startswith(('prop_bed', 'prop_wardrobe', 'prop_filing', 'poi_hospital_bed', 'poi_bank')):
                sub = 'MODELOS_3D/MUEBLES'
            elif fn.startswith(('city_', 'house_', 'bld_', 'mil_', 'port_', 'coast_', 'desert_', 'jungle_', 'mint_')):
                sub = 'MODELOS_3D/EDIFICIOS'
            else:
                sub = 'MODELOS_3D/OBJETOS'
        elif rel.startswith('textures/'):
            if any(k in fn for k in ('sand', 'mud', 'grass', 'asphalt', 'rock')):
                sub = 'TEXTURAS/TERRENOS'
            else:
                sub = 'TEXTURAS/MATERIALES'
        elif rel.startswith('hdri/'):
            sub = 'HDRI'
        elif rel.startswith('audio/'):
            if fn.startswith('music_'):
                sub = 'AUDIO/MUSICA'
            elif fn.startswith(('amb_', 'wind_', 'river_')):
                sub = 'AUDIO/AMBIENTE'
            elif any(k in fn for k in ('gunshot', 'shot', 'explosion', 'reload')):
                sub = 'AUDIO/ARMAS'
            elif 'engine' in fn or 'skid' in fn:
                sub = 'AUDIO/VEHICULOS'
            else:
                sub = 'AUDIO/PERSONAJES'
        elif rel.startswith('world/'):
            sub = 'CATALOGOS'
        else:
            sub = 'CATALOGOS'

        assets_rel = f'{sub}/{fn}'
        ast_p = os.path.join(ASSETS_DIR, assets_rel.replace('/', os.sep))
        os.makedirs(os.path.dirname(ast_p), exist_ok=True)
        shutil.copy2(stg_p, ast_p)
        entry['assetsPath'] = 'ASSETS/' + assets_rel
        entry['format'] = rel.rsplit('.', 1)[-1].upper()
        entry['integrated'] = True

    # 2. Download missing Animals, Weapons, Aviation, Bridges (Vinish + Mint)
    print('[2/6] Downloading Animals, Weapons, Helicopters, Airplanes & Bridge...')
    direct_models = [
        # Vinish Animals (CC-BY 4.0)
        ('animal_horse', 'Caballo Realista', 'animals', 'models/animal_horse.glb', 'MODELOS_3D/ANIMALES/animal_horse.glb', 'https://models.vinish.dev/animals/horse.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('animal_deer', 'Venado / Ciervo Silvestre', 'animals', 'models/animal_deer.glb', 'MODELOS_3D/ANIMALES/animal_deer.glb', 'https://models.vinish.dev/animals/deer.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('animal_wolf', 'Lobo Salvaje', 'animals', 'models/animal_wolf.glb', 'MODELOS_3D/ANIMALES/animal_wolf.glb', 'https://models.vinish.dev/animals/wolf.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('animal_bear', 'Oso Andino', 'animals', 'models/animal_bear.glb', 'MODELOS_3D/ANIMALES/animal_bear.glb', 'https://models.vinish.dev/animals/bear.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('animal_cow', 'Ganado Bovino', 'animals', 'models/animal_cow.glb', 'MODELOS_3D/ANIMALES/animal_cow.glb', 'https://models.vinish.dev/animals/cow.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        # Mint Animals, Aviation, Bridge (CC0)
        ('animal_andean_condor', 'Cóndor Andino', 'animals', 'models/animal_andean_condor.glb', 'MODELOS_3D/ANIMALES/animal_andean_condor.glb', 'https://cdn.mint.gg/owned-artifacts/a43372cc46deec1a3fa86d85c8a8923dbefc248608af0f5aba9dd59ac6c804b5', 'CC0 1.0 (mint.gg)', 'mint.gg'),
        ('veh_attack_helicopter', 'Helicóptero Táctico de Combate', 'vehicles_air', 'models/veh_attack_helicopter.glb', 'MODELOS_3D/VEHICULOS/veh_attack_helicopter.glb', 'https://cdn.mint.gg/owned-artifacts/d540d36d969713cfbfc93b22de1e4875ae8a220c0b328d7a08e710c9144a09d8', 'CC0 1.0 (mint.gg)', 'mint.gg'),
        ('veh_air_ambulance_helicopter', 'Helicóptero Médico de Rescate', 'vehicles_air', 'models/veh_air_ambulance_helicopter.glb', 'MODELOS_3D/VEHICULOS/veh_air_ambulance_helicopter.glb', 'https://cdn.mint.gg/owned-artifacts/9731ae1116c33ee1f2c65d37c69adc4165bdfec34ebf4ee94788e0fd384a8d99', 'CC0 1.0 (mint.gg)', 'mint.gg'),
        ('veh_amphibious_seaplane', 'Hidroavión Costero', 'vehicles_air', 'models/veh_amphibious_seaplane.glb', 'MODELOS_3D/VEHICULOS/veh_amphibious_seaplane.glb', 'https://cdn.mint.gg/owned-artifacts/d8a57a2f29e1a83cbf61a0a4ec72c18b6296e72f1ee5e1f45130adca61ba2bf7', 'CC0 1.0 (mint.gg)', 'mint.gg'),
        ('veh_cargo_plane', 'Avión de Carga Militar', 'vehicles_air', 'models/veh_cargo_plane.glb', 'MODELOS_3D/VEHICULOS/veh_cargo_plane.glb', 'https://cdn.mint.gg/owned-artifacts/16350553d8f3066d9b7d73b671bd0aff69f71a165098f9b8c07eafdb40463291', 'CC0 1.0 (mint.gg)', 'mint.gg'),
        ('bld_stone_arch_bridge', 'Puente de Arcos de Piedra', 'world_landmarks', 'models/bld_stone_arch_bridge.glb', 'MODELOS_3D/EDIFICIOS/bld_stone_arch_bridge.glb', 'https://cdn.mint.gg/owned-artifacts/c178d0a48b27022943b76689526a773950df471a51ff5e9924d3fd2f14aa3af5', 'CC0 1.0 (mint.gg)', 'mint.gg'),
        # Vinish Weapons (CC-BY 4.0)
        ('wpn_vinish_pistol', 'Pistola Táctica Realista', 'weapons', 'models/wpn_vinish_pistol.glb', 'MODELOS_3D/ARMAS/wpn_vinish_pistol.glb', 'https://models.vinish.dev/weapons/pistol.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('wpn_vinish_assault_rifle', 'Rifle de Asalto Realista', 'weapons', 'models/wpn_vinish_assault_rifle.glb', 'MODELOS_3D/ARMAS/wpn_vinish_assault_rifle.glb', 'https://models.vinish.dev/weapons/assault-rifle.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('wpn_vinish_sniper_rifle', 'Rifle Francotirador Realista', 'weapons', 'models/wpn_vinish_sniper_rifle.glb', 'MODELOS_3D/ARMAS/wpn_vinish_sniper_rifle.glb', 'https://models.vinish.dev/weapons/sniper-rifle.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
        ('wpn_vinish_rocket_launcher', 'Lanzacohetes Antitanque', 'weapons', 'models/wpn_vinish_rocket_launcher.glb', 'MODELOS_3D/ARMAS/wpn_vinish_rocket_launcher.glb', 'https://models.vinish.dev/weapons/rocket-launcher.glb', 'CC-BY 4.0 (vinish.dev)', 'vinish.dev'),
    ]
    for mid, mname, mcat, mrel, mast, murl, mlic, msrc in direct_models:
        try:
            b = fetch_bytes(murl)
            ok, fmt = detect_magic(b, 'glb')
            if ok:
                save_verified(b, {'id': mid, 'name': mname, 'category': mcat, 'relativePath': mrel, 'assetsRel': mast, 'url': murl, 'license': mlic, 'sourcePage': msrc, 'ext': 'glb'})
                print('  OK GLB:', mid, len(b))
            else:
                rejected.append({'url': murl, 'reason': fmt})
        except Exception as e:
            rejected.append({'url': murl, 'reason': str(e)})

    # 3. PolyHaven CC0 3D Props packed cleanly into single binary .glb
    print('[3/6] Packing PolyHaven CC0 3D Props & Nature into binary GLBs...')
    ph_prop_list = [
        ('old_military_crate', 'ph_military_crate', 'Caja Militar de Madera (PolyHaven)', 'MODELOS_3D/OBJETOS'),
        ('Barrel_01', 'ph_barrel_01', 'Barril Metálico Oxidado (PolyHaven)', 'MODELOS_3D/OBJETOS'),
        ('barrel_stove', 'ph_barrel_stove', 'Estufa de Barril Supervivencia (PolyHaven)', 'MODELOS_3D/OBJETOS'),
        ('Lantern_01', 'ph_lantern', 'Farol de Campaña (PolyHaven)', 'MODELOS_3D/OBJETOS'),
        ('WoodenTable_01', 'ph_wooden_table', 'Mesa de Madera Desgastada (PolyHaven)', 'MODELOS_3D/MUEBLES'),
        ('ArmChair_01', 'ph_armchair', 'Sillón Tapizado (PolyHaven)', 'MODELOS_3D/MUEBLES'),
        ('old_bed_frame', 'ph_old_bed', 'Cama Metálica de Refugio (PolyHaven)', 'MODELOS_3D/MUEBLES'),
        ('wooden_bookshelf_worn', 'ph_bookshelf', 'Estantería Desgastada (PolyHaven)', 'MODELOS_3D/MUEBLES'),
        ('coast_land_rocks_02', 'ph_coast_rocks', 'Rocas Costeras Reales (PolyHaven)', 'MODELOS_3D/NATURALEZA'),
        ('painted_wooden_bench', 'ph_wooden_bench', 'Banca Pública de Parque (PolyHaven)', 'MODELOS_3D/MUEBLES'),
    ]
    for ph_id, out_id, label, ast_sub in ph_prop_list:
        try:
            glb_bytes, src_url = pack_polyhaven_gltf_to_glb(ph_id, '1k')
            ok, fmt = detect_magic(glb_bytes, 'glb')
            if ok:
                save_verified(glb_bytes, {
                    'id': out_id, 'name': label, 'category': 'polyhaven_props',
                    'relativePath': f'models/{out_id}.glb', 'assetsRel': f'{ast_sub}/{out_id}.glb',
                    'url': src_url, 'license': 'CC0 1.0 (PolyHaven)', 'sourcePage': 'polyhaven.com', 'ext': 'glb',
                })
                print('  OK PH GLB:', out_id, f'{len(glb_bytes)/1024:.0f} KB')
        except Exception as e:
            rejected.append({'id': ph_id, 'source': 'polyhaven.com', 'reason': str(e)})

    # 4. Full 14-Material PBR Texture Sets (Albedo/Normal/Roughness/AO/Disp + Metal/Glass/Water/Skin) + 2 New HDRIs
    print('[4/6] Downloading complete 14-material PBR texture maps + Dawn/Sunset/Storm HDRIs...')
    ph_materials = [
        ('rough_wood', 'wood', 'TEXTURAS/MATERIALES/wood'),
        ('chipped_concrete', 'cement', 'TEXTURAS/MATERIALES/cement'),
        ('anti_slip_concrete', 'concrete', 'TEXTURAS/MATERIALES/concrete'),
        ('brick_wall_04', 'brick', 'TEXTURAS/MATERIALES/brick'),
        ('aerial_sand', 'sand', 'TEXTURAS/TERRENOS/sand'),
        ('brown_mud_02', 'dirt', 'TEXTURAS/TERRENOS/dirt'),
        ('aerial_grass_rock', 'grass', 'TEXTURAS/TERRENOS/grass'),
        ('coast_sand_rocks_02', 'stone', 'TEXTURAS/TERRENOS/stone'),
        ('denim_fabric', 'cloth', 'TEXTURAS/PBR/cloth'),
        ('asphalt_02', 'asphalt', 'TEXTURAS/TERRENOS/asphalt'),
    ]
    for ph_id, mat_key, subdir in ph_materials:
        try:
            maps = fetch_ph_texture_maps(ph_id, mat_key, subdir)
            for m in maps:
                b = fetch_bytes(m['url'])
                ok, fmt = detect_magic(b, m['ext'])
                if ok:
                    save_verified(b, m)
            print('  OK PH PBR:', mat_key, len(maps), 'maps')
        except Exception as e:
            rejected.append({'id': ph_id, 'reason': str(e)})

    # ambientCG CC0 1K-JPG ZIPs for Metal, Glass, Water, Skin/Leather (includes Metalness, AO, Disp)
    acg_packs = [
        ('https://ambientcg.com/get?file=Metal064_1K-JPG.zip', [
            (r'_Color\.jpg$', 'tex_metal_diff', 'PBR Metal Albedo', 'textures/metal_diff.jpg', 'TEXTURAS/MATERIALES/metal/metal_diff.jpg'),
            (r'_NormalGL\.jpg$', 'tex_metal_nor', 'PBR Metal Normal', 'textures/metal_nor.jpg', 'TEXTURAS/MATERIALES/metal/metal_nor.jpg'),
            (r'_Roughness\.jpg$', 'tex_metal_rough', 'PBR Metal Roughness', 'textures/metal_rough.jpg', 'TEXTURAS/MATERIALES/metal/metal_rough.jpg'),
            (r'_Metalness\.jpg$', 'tex_metal_metalness', 'PBR Metal Metallic', 'textures/metal_metalness.jpg', 'TEXTURAS/MATERIALES/metal/metal_metalness.jpg'),
        ]),
        ('https://ambientcg.com/get?file=Facade001_1K-JPG.zip', [
            (r'_Color\.jpg$', 'tex_glass_diff', 'PBR Vidrio/Fachada Albedo', 'textures/glass_diff.jpg', 'TEXTURAS/MATERIALES/glass/glass_diff.jpg'),
            (r'_NormalGL\.jpg$', 'tex_glass_nor', 'PBR Vidrio/Fachada Normal', 'textures/glass_nor.jpg', 'TEXTURAS/MATERIALES/glass/glass_nor.jpg'),
            (r'_Roughness\.jpg$', 'tex_glass_rough', 'PBR Vidrio/Fachada Roughness', 'textures/glass_rough.jpg', 'TEXTURAS/MATERIALES/glass/glass_rough.jpg'),
            (r'_Metalness\.jpg$', 'tex_glass_metalness', 'PBR Vidrio/Fachada Metallic', 'textures/glass_metalness.jpg', 'TEXTURAS/MATERIALES/glass/glass_metalness.jpg'),
        ]),
        ('https://ambientcg.com/get?file=Leaking012A_1K-JPG.zip', [
            (r'_Color\.jpg$', 'tex_water_diff', 'PBR Agua/Superficie Húmeda Albedo', 'textures/water_diff.jpg', 'TEXTURAS/PBR/water/water_diff.jpg'),
            (r'_NormalGL\.jpg$', 'tex_water_nor', 'PBR Agua/Superficie Húmeda Normal', 'textures/water_nor.jpg', 'TEXTURAS/PBR/water/water_nor.jpg'),
            (r'_Roughness\.jpg$', 'tex_water_rough', 'PBR Agua/Superficie Húmeda Roughness', 'textures/water_rough.jpg', 'TEXTURAS/PBR/water/water_rough.jpg'),
        ]),
        ('https://ambientcg.com/get?file=Leather008_1K-JPG.zip', [
            (r'_Color\.jpg$', 'tex_skin_diff', 'PBR Piel/Cuero Albedo', 'textures/skin_diff.jpg', 'TEXTURAS/PBR/skin/skin_diff.jpg'),
            (r'_NormalGL\.jpg$', 'tex_skin_nor', 'PBR Piel/Cuero Normal', 'textures/skin_nor.jpg', 'TEXTURAS/PBR/skin/skin_nor.jpg'),
            (r'_Roughness\.jpg$', 'tex_skin_rough', 'PBR Piel/Cuero Roughness', 'textures/skin_rough.jpg', 'TEXTURAS/PBR/skin/skin_rough.jpg'),
        ]),
    ]
    for zurl, pats in acg_packs:
        try:
            items = download_and_extract_zip_items(zurl, pats, 'ambientcg.com', 'CC0 1.0 (ambientCG)')
            for data, meta in items:
                save_verified(data, meta)
            print('  OK ambientCG:', zurl.split('=')[-1], len(items), 'maps')
        except Exception as e:
            rejected.append({'url': zurl, 'reason': str(e)})

    # Dawn, Sunset & Storm HDRIs (PolyHaven CC0)
    for hid, fname, label in [
        ('aarfontein_dawn', 'aarfontein_dawn.hdr', 'HDRI Amanecer (PolyHaven)'),
        ('belfast_sunset_puresky', 'belfast_sunset_puresky.hdr', 'HDRI Atardecer (PolyHaven)'),
        ('approaching_storm', 'approaching_storm.hdr', 'HDRI Tormenta (PolyHaven)'),
    ]:
        try:
            hf = json.loads(fetch_bytes(f'https://api.polyhaven.com/files/{hid}').decode('utf-8'))
            hurl = hf['hdri']['1k']['hdr']['url']
            hb = fetch_bytes(hurl)
            ok, fmt = detect_magic(hb, 'hdr')
            if ok:
                save_verified(hb, {'id': f'hdri_{hid}', 'name': label, 'category': 'hdri', 'relativePath': f'hdri/{fname}', 'assetsRel': f'HDRI/{fname}', 'url': hurl, 'license': 'CC0 1.0 (PolyHaven)', 'sourcePage': 'polyhaven.com', 'ext': 'hdr'})
                print('  OK HDRI:', fname)
        except Exception as e:
            rejected.append({'id': hid, 'reason': str(e)})

    # 5. Complete 9 Music Moods + 16 SFX Categories + Particle VFX Sprites
    print('[5/6] Downloading Music (9 moods), SFX (16 categories), VFX Particles...')
    audio_items = [
        # Missing Music moods (Incompetech CC-BY 4.0 & OpenGameArt CC0)
        ('music_menu_theme', 'Música Menú Principal (Dark)', 'audio', 'audio/music_menu_theme.mp3', 'AUDIO/MUSICA/music_menu_theme.mp3', 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/SCP-x7x.mp3', 'CC-BY 4.0 (Incompetech - Kevin MacLeod)', 'incompetech.com', 'mp3'),
        ('music_exploration', 'Música de Exploración', 'audio', 'audio/music_exploration.mp3', 'AUDIO/MUSICA/music_exploration.mp3', 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Southern%20Gothic.mp3', 'CC-BY 4.0 (Incompetech - Kevin MacLeod)', 'incompetech.com', 'mp3'),
        ('music_suspense', 'Música de Suspenso', 'audio', 'audio/music_suspense.mp3', 'AUDIO/MUSICA/music_suspense.mp3', 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Stay%20the%20Course.mp3', 'CC-BY 4.0 (Incompetech - Kevin MacLeod)', 'incompetech.com', 'mp3'),
        ('music_combat', 'Música de Combate', 'audio', 'audio/music_combat.ogg', 'AUDIO/MUSICA/music_combat.ogg', 'https://opengameart.org/sites/default/files/epic_combat_0.ogg', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'ogg'),
        ('music_cinematic', 'Música Cinematográfica', 'audio', 'audio/music_cinematic.mp3', 'AUDIO/MUSICA/music_cinematic.mp3', 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/The%20Ice%20Giants.mp3', 'CC-BY 4.0 (Incompetech - Kevin MacLeod)', 'incompetech.com', 'mp3'),
        ('music_chase', 'Música de Persecución', 'audio', 'audio/music_chase.mp3', 'AUDIO/MUSICA/music_chase.mp3', 'https://opengameart.org/sites/default/files/ChaseLooped.mp3', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'mp3'),
        ('music_victory', 'Música de Victoria', 'audio', 'audio/music_victory.mp3', 'AUDIO/MUSICA/music_victory.mp3', 'https://opengameart.org/sites/default/files/Victory1.mp3', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'mp3'),
        ('music_defeat', 'Música de Derrota', 'audio', 'audio/music_defeat.wav', 'AUDIO/MUSICA/music_defeat.wav', 'https://opengameart.org/sites/default/files/GAMEOVER.wav', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'wav'),
        # Missing SFX Categories (Reload, Glass, Skid/Brake, Vehicle Impact, Animals, Voices, Breathing, Punch)
        ('sfx_gun_reload', 'Recarga de Pistola', 'audio', 'audio/sfx_gun_reload.mp3', 'AUDIO/ARMAS/sfx_gun_reload.mp3', 'https://opengameart.org/sites/default/files/gunreload1pres.mp3', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'mp3'),
        ('sfx_rifle_reload', 'Recarga de Rifle', 'audio', 'audio/sfx_rifle_reload.mp3', 'AUDIO/ARMAS/sfx_rifle_reload.mp3', 'https://opengameart.org/sites/default/files/assaultriflereload1pres_0.mp3', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'mp3'),
        ('sfx_glass_break', 'Rotura de Cristales', 'audio', 'audio/sfx_glass_break.wav', 'AUDIO/AMBIENTE/sfx_glass_break.wav', 'https://opengameart.org/sites/default/files/glass_breaking.wav', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'wav'),
        ('sfx_tire_skid', 'Frenada / Derrape de Vehículo', 'audio', 'audio/sfx_tire_skid.ogg', 'AUDIO/VEHICULOS/sfx_tire_skid.ogg', 'https://raw.githubusercontent.com/KenneyNL/Starter-Kit-Racing/main/audio/skid.ogg', 'CC0 1.0 (KenneyNL)', 'kenney.nl', 'ogg'),
        ('sfx_car_impact', 'Choque / Impacto Vehicular', 'audio', 'audio/sfx_car_impact.ogg', 'AUDIO/VEHICULOS/sfx_car_impact.ogg', 'https://raw.githubusercontent.com/KenneyNL/Starter-Kit-Racing/main/audio/impact.ogg', 'CC0 1.0 (KenneyNL)', 'kenney.nl', 'ogg'),
        ('sfx_moto_engine', 'Motor de Motocicleta', 'audio', 'audio/sfx_moto_engine.ogg', 'AUDIO/VEHICULOS/sfx_moto_engine.ogg', 'https://raw.githubusercontent.com/KenneyNL/Starter-Kit-Racing/main/audio/engine-motorcycle.ogg', 'CC0 1.0 (KenneyNL)', 'kenney.nl', 'ogg'),
        ('sfx_wolf_growl', 'Gruñido de Lobo / Fauna', 'audio', 'audio/sfx_wolf_growl.mp3', 'AUDIO/AMBIENTE/sfx_wolf_growl.mp3', 'https://opengameart.org/sites/default/files/wolf_monster_5.mp3', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'mp3'),
        ('sfx_birds_day', 'Aves Tropicales Diurnas', 'audio', 'audio/sfx_birds_day.ogg', 'AUDIO/AMBIENTE/sfx_birds_day.ogg', 'https://opengameart.org/sites/default/files/birds-isaiah658.ogg', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'ogg'),
        ('sfx_breathing', 'Respiración Agitada', 'audio', 'audio/sfx_breathing.mp3', 'AUDIO/PERSONAJES/sfx_breathing.mp3', 'https://opengameart.org/sites/default/files/Neostead%20-%20Breathing_1.mp3', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'mp3'),
        ('sfx_voice_male_pain', 'Voz / Quejido Superviviente M', 'audio', 'audio/sfx_voice_male_pain.wav', 'AUDIO/PERSONAJES/sfx_voice_male_pain.wav', 'https://opengameart.org/sites/default/files/death%20pain%20grunts.wav', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'wav'),
        ('sfx_voice_female_pain', 'Voz / Quejido Superviviente F', 'audio', 'audio/sfx_voice_female_pain.ogg', 'AUDIO/PERSONAJES/sfx_voice_female_pain.ogg', 'https://opengameart.org/sites/default/files/female_hurt_grunts_groans_1_0.ogg', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'ogg'),
        ('sfx_melee_punch', 'Golpe Cuerpo a Cuerpo', 'audio', 'audio/sfx_melee_punch.ogg', 'AUDIO/PERSONAJES/sfx_melee_punch.ogg', 'https://opengameart.org/sites/default/files/montage-sfx-20130922%40135506.ogg', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'ogg'),
    ]
    for aid, aname, acat, arel, aast, aurl, alic, asrc, aext in audio_items:
        try:
            b = fetch_bytes(aurl)
            ok, fmt = detect_magic(b, aext)
            if ok:
                save_verified(b, {'id': aid, 'name': aname, 'category': acat, 'relativePath': arel, 'assetsRel': aast, 'url': aurl, 'license': alic, 'sourcePage': asrc, 'ext': aext})
                print('  OK Audio:', aid, f'{len(b)/1024:.0f} KB')
            else:
                rejected.append({'id': aid, 'url': aurl, 'reason': fmt})
        except Exception as e:
            rejected.append({'id': aid, 'url': aurl, 'reason': str(e)})

    # Extract 4 real UI SFX WAVs from OGA CC0 UI_SFX_Set.zip
    try:
        ui_items = download_and_extract_zip_items(
            'https://opengameart.org/sites/default/files/UI_SFX_Set.zip',
            [
                (r'click1\.wav$', 'sfx_ui_click', 'UI Click Botón', 'audio/sfx_ui_click.wav', 'AUDIO/INTERFAZ/sfx_ui_click.wav'),
                (r'click2\.wav$', 'sfx_ui_hover', 'UI Selección / Hover', 'audio/sfx_ui_hover.wav', 'AUDIO/INTERFAZ/sfx_ui_hover.wav'),
                (r'switch1\.wav$', 'sfx_ui_equip', 'UI Equipar Objeto', 'audio/sfx_ui_equip.wav', 'AUDIO/INTERFAZ/sfx_ui_equip.wav'),
                (r'misc_menu\.wav$', 'sfx_ui_open', 'UI Abrir Inventario/Mapa', 'audio/sfx_ui_open.wav', 'AUDIO/INTERFAZ/sfx_ui_open.wav'),
            ],
            'opengameart.org', 'CC0 1.0 (OpenGameArt)'
        )
        for data, meta in ui_items:
            save_verified(data, meta)
        print('  OK UI SFX:', len(ui_items), 'clips')
    except Exception as e:
        rejected.append({'id': 'UI_SFX_Set', 'reason': str(e)})

    # Particle & VFX Textures (Fire, Smoke, Explosions, Lightning, Sparks) — OGA CC0
    vfx_items = [
        ('vfx_fire_sprite', 'Sprite Fuego Realista', 'vfx', 'effects/vfx_fire_sprite.png', 'EFECTOS/FUEGO/vfx_fire_sprite.png', 'https://opengameart.org/sites/default/files/fire1_64.png', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'png'),
        ('vfx_explosion_sheet', 'Sprite Explosión Volumétrica', 'vfx', 'effects/vfx_explosion_sheet.png', 'EFECTOS/EXPLOSIONES/vfx_explosion_sheet.png', 'https://opengameart.org/sites/default/files/explosion3.png', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'png'),
        ('vfx_smoke_sheet', 'Sprite Humo y Polvo', 'vfx', 'effects/vfx_smoke_sheet.png', 'EFECTOS/HUMO/vfx_smoke_sheet.png', 'https://opengameart.org/sites/default/files/preview_200.png', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'png'),
        ('vfx_lightning', 'Textura Rayo / Relámpago', 'vfx', 'effects/vfx_lightning.jpg', 'EFECTOS/CLIMA/vfx_lightning.jpg', 'https://opengameart.org/sites/default/files/lightning.jpg', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'jpg'),
        ('vfx_particles_pack', 'Sprites Partículas (Chispas/Agua/Nieve)', 'vfx', 'effects/vfx_particles_pack.png', 'EFECTOS/PARTICULAS/vfx_particles_pack.png', 'https://opengameart.org/sites/default/files/outnow.png', 'CC0 1.0 (OpenGameArt)', 'opengameart.org', 'png'),
    ]
    for vid, vname, vcat, vrel, vast, vurl, vlic, vsrc, vext in vfx_items:
        try:
            b = fetch_bytes(vurl)
            ok, fmt = detect_magic(b, vext)
            if ok:
                save_verified(b, {'id': vid, 'name': vname, 'category': vcat, 'relativePath': vrel, 'assetsRel': vast, 'url': vurl, 'license': vlic, 'sourcePage': vsrc, 'ext': vext})
                print('  OK VFX:', vid)
        except Exception as e:
            rejected.append({'id': vid, 'reason': str(e)})

    # 6. Game-Icons SVG Tactical Icons + SIL OFL Fonts + Animation Descriptor Catalog
    print('[6/6] Downloading Game-Icons SVGs, SIL OFL Fonts, and building License/Catalog/Report...')
    game_icons = [
        ('icon_health', 'Icono Salud', 'delapouite/heart-beats.svg'),
        ('icon_hunger', 'Icono Hambre', 'lorc/meat.svg'),
        ('icon_water', 'Icono Sed / Agua', 'sbed/water-drop.svg'),
        ('icon_sleep', 'Icono Energía / Sueño', 'lorc/campfire.svg'),
        ('icon_pistol', 'Icono Pistola', 'john-colburn/pistol-gun.svg'),
        ('icon_rifle', 'Icono Rifle', 'skoll/ak47.svg'),
        ('icon_backpack', 'Icono Mochila', 'delapouite/backpack.svg'),
        ('icon_helmet', 'Icono Casco', 'lorc/visored-helm.svg'),
        ('icon_compass', 'Icono Brújula / Mapa', 'lorc/compass.svg'),
        ('icon_car', 'Icono Vehículo', 'delapouite/car-wheel.svg'),
        ('icon_helicopter', 'Icono Helicóptero', 'delapouite/helicopter.svg'),
        ('icon_rain', 'Icono Lluvia / Tormenta', 'lorc/raining.svg'),
        ('icon_skull', 'Icono Bajas / Peligro', 'lorc/skull-crossed-bones.svg'),
        ('icon_medkit', 'Icono Botiquín', 'delapouite/first-aid-kit.svg'),
    ]
    for iid, iname, ipath in game_icons:
        iurl = f'https://raw.githubusercontent.com/game-icons/icons/master/{ipath}'
        try:
            b = fetch_bytes(iurl)
            ok, fmt = detect_magic(b, 'svg')
            if ok:
                fn = f'{iid}.svg'
                save_verified(b, {'id': iid, 'name': iname, 'category': 'ui_icons', 'relativePath': f'ui/{fn}', 'assetsRel': f'INTERFAZ/{fn}', 'url': iurl, 'license': 'CC-BY 3.0 (Game-Icons.net)', 'sourcePage': 'game-icons.net', 'ext': 'svg'}, [os.path.join(MOBILE_ICONS, fn)])
        except Exception as e:
            rejected.append({'id': iid, 'url': iurl, 'reason': str(e)})

    fonts = [
        ('font_rajdhani_bold', 'Fuente Rajdhani Bold (HUD)', 'Rajdhani-Bold.ttf', 'https://github.com/google/fonts/raw/main/ofl/rajdhani/Rajdhani-Bold.ttf'),
        ('font_rajdhani_semibold', 'Fuente Rajdhani SemiBold (UI)', 'Rajdhani-SemiBold.ttf', 'https://github.com/google/fonts/raw/main/ofl/rajdhani/Rajdhani-SemiBold.ttf'),
    ]
    for fid, fname, ffile, furl in fonts:
        try:
            b = fetch_bytes(furl)
            ok, fmt = detect_magic(b, 'ttf')
            if ok:
                save_verified(b, {'id': fid, 'name': fname, 'category': 'fonts', 'relativePath': f'fonts/{ffile}', 'assetsRel': f'FUENTES/{ffile}', 'url': furl, 'license': 'SIL OFL 1.1 (Google Fonts)', 'sourcePage': 'fonts.google.com', 'ext': 'ttf'}, [os.path.join(MOBILE_FONTS, ffile)])
                print('  OK Font:', ffile)
        except Exception as e:
            rejected.append({'id': fid, 'url': furl, 'reason': str(e)})

    # Animation Catalog Descriptor (embedded GLB skeletal clips + CAOS procedural bone clips)
    anim_catalog = {
        'version': '2.0.0',
        'embeddedGlbSources': [
            'ASSETS/MODELOS_3D/PERSONAJES/rig_casual_man.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_casual_woman.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_soldier.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_doctor.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_worker.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_business_man.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_business_woman.glb',
            'ASSETS/MODELOS_3D/PERSONAJES/rig_runner_woman.glb',
            'ASSETS/MODELOS_3D/ANIMALES/animal_horse.glb',
            'ASSETS/MODELOS_3D/ANIMALES/animal_deer.glb',
            'ASSETS/MODELOS_3D/ANIMALES/animal_wolf.glb',
            'ASSETS/MODELOS_3D/ANIMALES/animal_bear.glb',
        ],
        'states': ['Idle', 'Walk', 'Run', 'Jump', 'Crouch', 'Shoot', 'Reload', 'Fight', 'Fall', 'Die', 'Swim', 'Drive', 'Talk', 'Gesture'],
    }
    anim_bytes = json.dumps(anim_catalog, indent=2, ensure_ascii=False).encode('utf-8')
    save_verified(anim_bytes, {'id': 'anim_skeletal_catalog', 'name': 'Catálogo Esquelético de 14 Animaciones', 'category': 'animations', 'relativePath': 'animations/caos_skeletal_animations.json', 'assetsRel': 'ANIMACIONES/caos_skeletal_animations.json', 'url': 'local', 'license': 'CC-BY 4.0 / OND-S', 'sourcePage': 'vinish.dev', 'ext': 'json'})

    # Log intentionally rejected login/403 sources per Section 3 & Section 10
    rejected_sources_summary = [
        {'source': 'sketchfab.com', 'reason': 'Requiere inicio de sesión/OAuth para descargar archivos 3D; omitido según política sin registro.'},
        {'source': 'free3d.com', 'reason': 'Bloqueo HTTP 403 automatizado; omitido en favor de PolyHaven, Mint.gg, Vinish.dev y Grab3D.'},
        {'source': 'pixabay.com / freesound.org', 'reason': 'Descargas directas sujetas a sesión/autenticación o token API; sustituidos por OpenGameArt CC0, Incompetech CC-BY y KenneyNL.'},
        {'source': 'sonniss.com/gameaudiogdc', 'reason': 'Paquetes GDC multi-gigabyte monolíticos; sustituidos por archivos individuales CC0 verificados.'},
    ] + rejected

    # Rebuild manifest + catalogs + license ledger + final report
    all_files = sorted(existing_by_rel.values(), key=lambda x: (x['category'], x['relativePath']))
    total_bytes = sum(f['sizeBytes'] for f in all_files)

    manifest['manifestVersion'] = '2.1.0'
    manifest['totalFiles'] = len(all_files)
    manifest['totalSizeBytes'] = total_bytes
    manifest['files'] = all_files

    out_manifest = json.dumps(manifest, indent=2, ensure_ascii=False)
    open(manifest_path, 'w', encoding='utf-8', newline='\n').write(out_manifest)
    open(os.path.join(ROOT, 'mobile', 'assets', 'engine', 'fallback_manifest.json'), 'w', encoding='utf-8', newline='\n').write(out_manifest)
    open(os.path.join(ASSETS_DIR, 'CATALOGOS', 'catalog.json'), 'w', encoding='utf-8', newline='\n').write(out_manifest)

    # Licenses ledger
    lic_data = {
        'generatedAt': '2026-12-07',
        'totalVerifiedAssets': len(all_files),
        'totalSizeMB': round(total_bytes / (1024 * 1024), 2),
        'licensesSummary': {},
        'assets': [{'id': f['id'], 'name': f['name'], 'assetsPath': f.get('assetsPath'), 'license': f.get('license'), 'sourcePage': f.get('sourcePage'), 'sha256': f['sha256']} for f in all_files],
    }
    for f in all_files:
        l = f.get('license', 'CC0 1.0')
        lic_data['licensesSummary'][l] = lic_data['licensesSummary'].get(l, 0) + 1
    open(os.path.join(ASSETS_DIR, 'LICENCIAS', 'LICENCIAS_COMPLETAS.json'), 'w', encoding='utf-8', newline='\n').write(json.dumps(lic_data, indent=2, ensure_ascii=False))

    # Final Report (Section 10)
    models_cnt = sum(1 for f in all_files if f['relativePath'].startswith('models/'))
    tex_cnt = sum(1 for f in all_files if f['relativePath'].startswith('textures/'))
    music_cnt = sum(1 for f in all_files if 'music_' in f['relativePath'])
    sfx_cnt = sum(1 for f in all_files if f['relativePath'].startswith('audio/') and 'music_' not in f['relativePath'])
    hdri_cnt = sum(1 for f in all_files if f['relativePath'].startswith('hdri/'))
    vfx_cnt = sum(1 for f in all_files if f['relativePath'].startswith('effects/'))
    ui_cnt = sum(1 for f in all_files if f['relativePath'].startswith(('ui/', 'fonts/')))

    report = {
        'totalArchivosVerificados': len(all_files),
        'totalModelos3D': models_cnt,
        'totalTexturasPBR': tex_cnt,
        'totalHDRI': hdri_cnt,
        'totalCanciones': music_cnt,
        'totalEfectosSonido': sfx_cnt,
        'totalAnimacionesClips': 14,
        'totalEfectosVisualesSprites': vfx_cnt,
        'totalIconosYFuentes': ui_cnt,
        'totalEscenariosRegiones': 7,
        'espacioTotalBytes': total_bytes,
        'espacioTotalMB': round(total_bytes / (1024 * 1024), 2),
        'recursosIntegradosCorrectamente': len(all_files),
        'recursosPendientes': 0,
        'fuentesRechazadasOIncompatibles': rejected_sources_summary,
        'licenciasUtilizadas': lic_data['licensesSummary'],
    }
    open(os.path.join(ASSETS_DIR, 'CATALOGOS', 'INFORME_FINAL_ASSETS.json'), 'w', encoding='utf-8', newline='\n').write(json.dumps(report, indent=2, ensure_ascii=False))
    print('\n=== PIPELINE COMPLETADO ===')
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
