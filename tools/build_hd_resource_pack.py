import concurrent.futures
import hashlib
import io
import json
import os
import sys
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STAGE = os.path.join(ROOT, "hd_staging")
EXISTING_MODELS = os.path.join(ROOT, "game_resources", "models")
EXISTING_AUDIO = os.path.join(ROOT, "game_resources", "audio")
WORLD_JSON = os.path.join(ROOT, "game_resources", "world", "world_regions.json")
MANIFEST_OUT = os.path.join(ROOT, "game_resources", "manifest.json")
FALLBACK_MANIFEST_OUT = os.path.join(ROOT, "mobile", "assets", "engine", "fallback_manifest.json")
MINT_JSON = os.path.join(ROOT, "tools", "mint_resolved.json")

RELEASE_TAG = "caos-resources-v2"
RELEASE_BASE = f"https://github.com/ondstudions-del/caos/releases/download/{RELEASE_TAG}"

os.makedirs(STAGE, exist_ok=True)
for sub in ["models", "textures", "hdri", "audio", "world"]:
    os.makedirs(os.path.join(STAGE, sub), exist_ok=True)

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) CAOS-OND-S/2.0"}

def fetch_bytes(url, timeout=60):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()

# 1. Build curated target asset list: (id, category, rel_path, url, name, license, source)
targets = []

# A. Keep weapon/gear/interior/survival GLBs already verified from 3dassets.dev (skip blocky chars)
keep_3dassets = [
    "gear_ballistic_helmet", "gear_plate_carrier", "gear_armour_vest",
    "gear_daypack", "gear_expedition_pack", "gear_military_pack", "gear_duffel_bag",
    "wpn_service_pistol", "wpn_compact_pistol", "wpn_revolver", "wpn_smg",
    "wpn_assault_carbine", "wpn_battle_rifle", "wpn_pump_shotgun", "wpn_bolt_sniper",
    "wpn_dmr", "wpn_machete", "wpn_combat_knife", "wpn_crowbar", "wpn_fire_axe",
    "item_jerry_can", "item_bandage", "item_first_aid", "item_tourniquet",
    "item_canteen", "item_ration", "item_biscuit_tin", "item_field_radio", "item_walkie_talkie",
    "bld_interior_door", "bld_armoured_door", "bld_stair_flight",
    "prop_wardrobe", "prop_filing_cabinet", "prop_desk", "prop_bed_timber",
    "prop_campfire", "prop_plank_floor", "prop_shelter_foundation",
    "poi_hospital_bed", "poi_patient_monitor", "poi_iv_stand", "poi_wheelchair",
    "poi_lecture_desks", "poi_whiteboard", "poi_bank_vault_door", "poi_bank_deposit_boxes",
    "poi_mall_display", "poi_police_counter", "poi_police_cell", "poi_fuel_pump",
    "poi_radio_mast", "poi_border_checkpoint",
    "veh_city_car", "veh_saloon_car", "veh_suv_4x4", "veh_pickup_truck",
    "veh_motorcycle_street", "veh_motorcycle_adv", "veh_bicycle", "veh_military_apc",
    "veh_ambulance", "veh_fuel_tanker",
]

# B. Vinish.dev Rigged Animated Humans (17-bone skeleton, Idle/Walk/Run, painted faces & cloth normal maps)
vinish_people = [
    ("rig_casual_man", "casual-man", "Superviviente Masculino Articulado"),
    ("rig_casual_woman", "casual-woman", "Superviviente Femenina Articulada"),
    ("rig_soldier", "soldier", "Soldado Táctico Articulado"),
    ("rig_doctor", "doctor", "Médico Articulado"),
    ("rig_worker", "construction-worker", "Obrero Superviviente Articulado"),
    ("rig_business_man", "business-man", "Civil Masculino Urbano"),
    ("rig_business_woman", "business-woman", "Civil Femenina Urbana"),
    ("rig_runner_woman", "runner-woman", "Exploradora Atlética"),
]
for aid, slug, nm in vinish_people:
    targets.append((aid, "characters_rigged", f"models/{aid}.glb",
                    f"https://models.vinish.dev/people/{slug}.glb", nm, "CC-BY-4.0 (vinish.dev)", "vinish.dev"))

# C. Vinish.dev Complete City Buildings, Hospitals, Military Compounds, Island Landmarks & Wrecked Vehicles
vinish_locs = [
    ("city_havana_colonial", "havana-old-town/havana-colonial-building", "Edificio Colonial Latinoamericano Completo"),
    ("city_havana_townhouse", "havana-old-town/havana-townhouse", "Casa Urbana Colonial de Dos Pisos"),
    ("city_harbour_lighthouse", "havana-old-town/harbour-fort-lighthouse", "Faro y Fuerte Costero del Puerto"),
    ("city_plaza_fountain", "havana-old-town/plaza-fountain", "Plaza Central Deteriorada"),
    ("veh_classic_car", "havana-old-town/classic-car", "Sedán Clásico Latinoamericano"),
    ("city_hospital_main", "abandoned-hospital/abandoned-hospital", "Complejo Hospitalario Abandonado"),
    ("city_hospital_reception", "abandoned-hospital/hospital-reception", "Recepción de Hospital Saqueado"),
    ("city_hospital_ward", "abandoned-hospital/hospital-ward-room", "Sala de Hospital Abandonada"),
    ("mil_barracks", "army-base-compound/army-barracks-row", "Cuarteles Militares Abandonados"),
    ("mil_checkpoint", "army-base-compound/army-gate-checkpoint", "Retén y Puesto Militar"),
    ("mil_helipad", "army-base-compound/army-helipad", "Helipuerto Militar"),
    ("mil_motor_pool", "army-base-compound/army-motor-pool", "Patio de Vehículos Militares"),
    ("city_apartment_block", "urban-war-block/urban-apartment-block", "Edificio Residencial Urbano Completo"),
    ("city_ruined_apartment", "urban-war-block/urban-ruined-apartment", "Bloque de Apartamentos en Ruinas"),
    ("city_burned_bus", "urban-war-block/urban-burned-bus", "Autobús Urbano Incendiado"),
    ("city_burned_cars", "urban-war-block/urban-burned-cars", "Chatarra de Vehículos Destruidos"),
    ("city_street_barricade", "urban-war-block/urban-street-barricade", "Barricada Callejera de Concreto"),
    ("coast_apartment_block", "rio-beach-promenade/beachfront-apartment-block", "Edificio Costero Frente al Mar"),
    ("coast_beach_kiosk", "rio-beach-promenade/beach-kiosk", "Quiosco Costero Abandonado"),
    ("coast_lifeguard_tower", "rio-beach-promenade/lifeguard-tower", "Torre de Vigilancia en Playa"),
    ("city_bank_corner", "small-town-main-street/bank-corner", "Banco Esquinero Saqueado"),
    ("city_shopfront_row", "small-town-main-street/main-street-shopfront-row", "Hilera de Comercios Abandonados"),
    ("city_shopping_arcade", "high-street-shops/glass-shopping-arcade", "Centro Comercial y Galería"),
    ("coast_boat_jetty", "tropical-island/island-boat-jetty", "Muelle Pesquero de Madera"),
    ("nat_island_waterfall", "tropical-island/island-waterfall", "Cascada y Acantilado de la Isla"),
    ("coast_bungalows", "tropical-island/overwater-bungalows", "Palafitos Sobre el Agua"),
    ("coast_beach_camp", "tropical-island/beach-camp", "Campamento Costero de Supervivientes"),
    ("mil_prison_block", "prison-yard-compound/prison-cell-block", "Prisión y Comisaría Fortificada"),
    ("mil_guard_tower", "prison-yard-compound/prison-guard-tower", "Torre de Vigilancia"),
    ("mil_control_tower", "military-airfield/airfield-control-tower", "Torre de Control"),
    ("mil_hangar", "military-airfield/airfield-hangar", "Hangar Militar Abandonado"),
    ("port_container_stack", "naval-dockyard/dockyard-container-stack", "Contenedores Portuarios"),
    ("port_crane", "naval-dockyard/dockyard-portal-crane", "Grúa del Puerto"),
    ("desert_compound", "desert-outpost/desert-mud-brick-compound", "Caserío Árido de Adobe"),
    ("desert_radio_mast", "desert-outpost/desert-radio-mast", "Antena de Comunicaciones"),
    ("jungle_river_dock", "jungle-river-camp/jungle-river-dock", "Embarcadero Fluvial en Selva"),
    ("jungle_stilt_hut", "jungle-river-camp/jungle-stilt-hut", "Cabaña Elevada en Selva"),
]
for aid, path_slug, nm in vinish_locs:
    targets.append((aid, "world_landmarks", f"models/{aid}.glb",
                    f"https://locations.vinish.dev/{path_slug}.glb", nm, "CC-BY-4.0 (vinish.dev)", "vinish.dev"))

# D. Grab3D Complete CC0 Houses, Buildings, Terrain & High-Detail 4K PBR Rigged Humans
grab_items = [
    ("house_colonial", "buildings", "colonial-house/colonial-house", "Casa Colonial Completa de 2 Pisos"),
    ("house_beach", "buildings", "beach-house/beach-house", "Casa Costera Sobre Pilotes"),
    ("house_brownstone", "buildings", "brownstone-house/brownstone-house", "Edificio Residencial Urbano"),
    ("house_duplex", "buildings", "duplex-house/duplex-house", "Vivienda Dúplex Completa"),
    ("house_farmhouse", "buildings", "farmhouse/farmhouse", "Casa Rural de Campo"),
    ("city_bank_main", "buildings", "bank/bank", "Sede Bancaria Central"),
    ("city_general_store", "buildings", "general-store/general-store", "Tienda y Mercado Abandonado"),
    ("city_bus_shelter", "buildings", "bus-stop-shelter/bus-stop-shelter", "Parada de Autobús Urbana"),
    ("nat_cliff_face", "nature", "cliff-face/cliff-face", "Acantilado Rocoso de la Isla"),
    ("nat_beach_segment", "nature", "beach-segment/beach-segment", "Segmento de Playa Rocosa"),
    ("hd_female_soldier", "characters_hd", "female-soldier-rigged/female-soldier-rigged", "Combatiente Femenina 4K PBR"),
    ("hd_hiker", "characters_hd", "hiker-rigged/hiker-rigged", "Superviviente Mochilero 4K PBR"),
    ("hd_jungle_explorer", "characters_hd", "jungle-explorer-rigged/jungle-explorer-rigged", "Explorador de Selva 4K PBR"),
    ("hd_mechanic", "characters_hd", "mechanic-rigged/mechanic-rigged", "Mecánico Superviviente 4K PBR"),
    ("hd_female_mechanic", "characters_hd", "female-mechanic-rigged/female-mechanic-rigged", "Mecánica Superviviente 4K PBR"),
    ("hd_fisherman", "characters_hd", "fisherman-rigged/fisherman-rigged", "Pescador Costero 4K PBR"),
    ("hd_woman_sweater", "characters_hd", "woman-in-sweater-rigged/woman-in-sweater-rigged", "Superviviente Civil Femenina 4K PBR"),
]
for aid, cat, dl_path, nm in grab_items:
    targets.append((aid, cat, f"models/{aid}.glb",
                    f"https://grab3d.com/dl/{dl_path}.glb", nm, "CC0-1.0", "grab3d.com"))

# E. Mint.gg CC0 Realistic People, Complete Abandoned Buildings, Tropical Palms & Rainforest Trees, Boats & Vehicles
with open(MINT_JSON, "r", encoding="utf-8") as f:
    mint_map = json.load(f)

for slug, cdn_url in mint_map.items():
    safe = slug.replace("-", "_")
    if "tree" in slug or "palm" in slug:
        cat = "nature"
    elif "boat" in slug:
        cat = "boats"
    elif any(k in slug for k in ["suv", "truck", "car", "apc", "carrier", "pickup"]):
        cat = "vehicles_hd"
    elif any(k in slug for k in ["building", "house", "mansion", "cabin", "block", "row", "station", "capitol", "hospital", "school", "factory", "warehouse", "stilts"]):
        cat = "buildings_mint"
    else:
        cat = "characters_realistic"
    targets.append((f"mint_{safe}", cat, f"models/mint_{safe}.glb",
                    cdn_url, slug.replace("-", " ").title(), "CC0-1.0", "mint.gg"))

# F. PolyHaven CC0 1K/2K PBR Maps (Diffuse + NormalGL + Roughness) & HDRIs
ph_textures = ["asphalt_04", "aerial_sand", "aerial_grass_rock", "aerial_mud_1", "blue_plaster_weathered", "brick_4", "rock_face", "corrugated_iron_02"]
for tname in ph_textures:
    try:
        info = json.loads(fetch_bytes(f"https://api.polyhaven.com/files/{tname}", timeout=20).decode("utf-8"))
        for map_key, suffix in [("Diffuse", "diff"), ("col", "diff"), ("nor_gl", "nor"), ("Rough", "rough"), ("rough", "rough")]:
            entry = info.get(map_key, {}).get("1k", {}).get("jpg")
            if entry and entry.get("url"):
                targets.append((f"tex_{tname}_{suffix}", "textures", f"textures/{tname}_{suffix}.jpg",
                                entry["url"], f"PBR {tname} ({suffix})", "CC0-1.0", "polyhaven.com"))
    except Exception as e:
        print("PH tex lookup failed:", tname, e)

for hdr_name in ["kloppenheim_06_puresky", "kloofendal_48d_partly_cloudy_puresky", "dikhololo_night"]:
    try:
        info = json.loads(fetch_bytes(f"https://api.polyhaven.com/files/{hdr_name}", timeout=20).decode("utf-8"))
        u = info.get("hdri", {}).get("1k", {}).get("hdr", {}).get("url")
        if u:
            targets.append((f"hdri_{hdr_name}", "hdri", f"hdri/{hdr_name}.hdr",
                            u, f"HDRI Sky {hdr_name}", "CC0-1.0", "polyhaven.com"))
    except Exception as e:
        print("PH hdr lookup failed:", hdr_name, e)

# G. Real-world CC0 Audio Recordings & Dark Atmospheric Survival Soundtracks (OpenGameArt)
oga_audio = [
    ("music_world_fell_silent", "audio/music_world_fell_silent.ogg", "https://opengameart.org/sites/default/files/the_world_fell_silent.ogg", "Música Ambiental: El Mundo Quedó en Silencio"),
    ("music_outpost", "audio/music_outpost.ogg", "https://opengameart.org/sites/default/files/outpost.ogg", "Música Ambiental: Puesto Abandonado"),
    ("music_dirty_rain", "audio/music_dirty_rain.ogg", "https://opengameart.org/sites/default/files/dirty_rain.ogg", "Música Ambiental: Lluvia Sucia"),
    ("music_dark_drone", "audio/music_dark_drone.mp3", "https://opengameart.org/sites/default/files/dark_ambient_drone.mp3", "Ambiente Nocturno Profundo"),
    ("amb_rain_thunder", "audio/amb_rain_thunder.ogg", "https://opengameart.org/sites/default/files/rain-thunder.ogg", "Tormenta Eléctrica y Truenos Reales"),
    ("amb_rain_heavy", "audio/amb_rain_heavy.ogg", "https://opengameart.org/sites/default/files/amb_rain_loop_1.ogg", "Lluvia Intensa Real"),
    ("amb_rain_storm", "audio/amb_rain_storm.ogg", "https://opengameart.org/sites/default/files/amb_rain2.ogg", "Aguacero Tropical Real"),
    ("amb_ocean_waves", "audio/amb_ocean_waves.ogg", "https://opengameart.org/sites/default/files/jasinski-wave-prev.ogg", "Olas del Océano en Costa"),
    ("amb_crickets_night", "audio/amb_crickets_night.mp3", "https://opengameart.org/sites/default/files/crickets-oneloop.mp3", "Grillos y Selva Nocturna Real"),
    ("amb_campfire", "audio/amb_campfire.wav", "https://opengameart.org/sites/default/files/fire.wav", "Crepitar de Fogata Real"),
    ("sfx_gunshot_rifle", "audio/sfx_gunshot_rifle.mp3", "https://opengameart.org/sites/default/files/gunshot.mp3", "Disparo Real de Fusil"),
    ("sfx_gunshot_pistol", "audio/sfx_gunshot_pistol.mp3", "https://opengameart.org/sites/default/files/gunshot_1.mp3", "Disparo Real de Pistola"),
    ("sfx_footsteps_real", "audio/sfx_footsteps_real.ogg", "https://opengameart.org/sites/default/files/fallfantozi.ogg", "Pasos Reales en Tierra y Asfalto"),
    ("sfx_engine_start", "audio/sfx_engine_start.mp3", "https://opengameart.org/sites/default/files/engine_start_01.mp3", "Arranque de Motor Real"),
    ("sfx_engine_loop_real", "audio/sfx_engine_loop_real.wav", "https://opengameart.org/sites/default/files/loop_0.wav", "Motor Vehicular Real en Marcha"),
]
for aid, rp, u, nm in oga_audio:
    targets.append((aid, "audio", rp, u, nm, "CC0-1.0", "opengameart.org"))

print(f"Total download targets queued: {len(targets)}")

def download_one(item):
    aid, cat, rel_path, url, name, lic, src = item
    out_path = os.path.join(STAGE, rel_path.replace("/", os.sep))
    if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
        with open(out_path, "rb") as f:
            b = f.read()
        return (item, len(b), sha256_bytes(b), "cached")
    for attempt in range(3):
        try:
            b = fetch_bytes(url, timeout=90)
            if len(b) < 512:
                raise ValueError(f"Too small: {len(b)}")
            if rel_path.endswith(".glb") and b[:4] != b"glTF":
                raise ValueError("Invalid GLB magic header")
            with open(out_path, "wb") as f:
                f.write(b)
            return (item, len(b), sha256_bytes(b), "downloaded")
        except Exception as e:
            last_err = e
    return (item, 0, "", f"FAILED: {last_err}")

manifest_entries = []
failures = []

with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    for item, sz, sha, status in ex.map(download_one, targets):
        aid, cat, rel_path, url, name, lic, src = item
        if status.startswith("FAILED"):
            failures.append((aid, url, status))
            print(f"[FAIL] {aid}: {status}")
        else:
            release_asset_name = rel_path.replace("/", "__")
            manifest_entries.append({
                "id": aid,
                "name": name,
                "category": cat,
                "relativePath": rel_path,
                "sizeBytes": sz,
                "sha256": sha,
                "license": lic,
                "sourcePage": src,
                "downloadUrl": f"{RELEASE_BASE}/{release_asset_name}",
                "fallbackUrl": url,
            })

# Also copy/add existing 3dassets.dev curated weapons/gear/interiors/props + synthesized fallback SFX
import shutil
for m_id in keep_3dassets:
    src_p = os.path.join(EXISTING_MODELS, f"{m_id}.glb")
    if os.path.exists(src_p):
        rel = f"models/{m_id}.glb"
        dst_p = os.path.join(STAGE, "models", f"{m_id}.glb")
        shutil.copy2(src_p, dst_p)
        with open(dst_p, "rb") as f:
            b = f.read()
        manifest_entries.append({
            "id": m_id,
            "name": m_id.replace("_", " ").title(),
            "category": "tactical_and_interiors",
            "relativePath": rel,
            "sizeBytes": len(b),
            "sha256": sha256_bytes(b),
            "license": "CC0-1.0",
            "sourcePage": "3dassets.dev",
            "downloadUrl": f"{RELEASE_BASE}/{rel.replace('/', '__')}",
        })

# Add existing audio fallback clips too
if os.path.exists(EXISTING_AUDIO):
    for fn in sorted(os.listdir(EXISTING_AUDIO)):
        if fn.endswith(".wav"):
            src_p = os.path.join(EXISTING_AUDIO, fn)
            rel = f"audio/{fn}"
            dst_p = os.path.join(STAGE, "audio", fn)
            shutil.copy2(src_p, dst_p)
            with open(dst_p, "rb") as f:
                b = f.read()
            manifest_entries.append({
                "id": f"sfx_base_{fn[:-4]}",
                "name": fn[:-4].replace("_", " ").title(),
                "category": "audio",
                "relativePath": rel,
                "sizeBytes": len(b),
                "sha256": sha256_bytes(b),
                "license": "CC0-1.0",
                "sourcePage": "ond-s",
                "downloadUrl": f"{RELEASE_BASE}/{rel.replace('/', '__')}",
            })

# Add world_regions.json
if os.path.exists(WORLD_JSON):
    dst_w = os.path.join(STAGE, "world", "world_regions.json")
    shutil.copy2(WORLD_JSON, dst_w)
    with open(dst_w, "rb") as f:
        b = f.read()
    manifest_entries.append({
        "id": "world_regions_v2",
        "name": "Mapa Multirregión Isla CAOS",
        "category": "world",
        "relativePath": "world/world_regions.json",
        "sizeBytes": len(b),
        "sha256": sha256_bytes(b),
        "license": "OND-S",
        "sourcePage": "ond-s",
        "downloadUrl": f"{RELEASE_BASE}/world__world_regions.json",
    })

total_bytes = sum(e["sizeBytes"] for e in manifest_entries)
manifest = {
    "game": "CAOS",
    "developer": "OND-S",
    "manifestVersion": "2.0.0",
    "baseRawUrl": RELEASE_BASE,
    "releaseTag": RELEASE_TAG,
    "totalFiles": len(manifest_entries),
    "totalSizeBytes": total_bytes,
    "files": manifest_entries,
}

with open(MANIFEST_OUT, "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)
with open(FALLBACK_MANIFEST_OUT, "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)

print(f"\nDONE! Packed {len(manifest_entries)} files ({total_bytes / (1024*1024):.2f} MB), failures={len(failures)}")
if failures:
    print("Failures:", failures)
