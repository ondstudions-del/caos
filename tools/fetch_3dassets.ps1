$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$resDir = Join-Path $root "game_resources"
$modelsDir = Join-Path $resDir "models"
$audioDir = Join-Path $resDir "audio"
$worldDir = Join-Path $resDir "world"

New-Item -ItemType Directory -Force -Path $modelsDir | Out-Null
New-Item -ItemType Directory -Force -Path $audioDir | Out-Null
New-Item -ItemType Directory -Force -Path $worldDir | Out-Null

# Curated realistic/cohesive CC0 1.0 assets from https://3dassets.dev/
# Zero zombies, zero fantasy monsters, zero cartoon/voxel mismatch.
$assets = @(
  # 1. Personajes masculinos y femeninos (articulados / supervivientes reales)
  @{ id="char_survivor_male"; category="characters"; slug="fps-survival-forest-outpost-figure-survivor-scavenger-2d14537c"; url="https://cdn.3dassets.dev/assets/32699/v1/model.glb"; name="Superviviente Masculino Base" },
  @{ id="char_survivor_female"; category="characters"; slug="gorgehold-survivor-gallery-and-operations-gorgehold-sc-5418288a"; url="https://cdn.3dassets.dev/assets/32901/v1/model.glb"; name="Superviviente Femenina Exploradora" },
  @{ id="char_field_medic"; category="characters"; slug="fps-survival-forest-outpost-figure-field-medic-e9128e01"; url="https://cdn.3dassets.dev/assets/32703/v1/model.glb"; name="Médico de Campaña" },
  @{ id="char_tactical_heavy"; category="characters"; slug="fps-survival-forest-outpost-figure-armoured-heavy-50145224"; url="https://cdn.3dassets.dev/assets/32701/v1/model.glb"; name="Combatiente Blindado" },
  @{ id="char_masked_raider"; category="characters"; slug="fps-survival-forest-outpost-figure-masked-raider-958f10e5"; url="https://cdn.3dassets.dev/assets/32700/v1/model.glb"; name="Merodeador Urbano" },
  @{ id="char_civilian_jacket"; category="characters"; slug="fps-survival-forest-outpost-figure-trader-96f9bfd4"; url="https://cdn.3dassets.dev/assets/32704/v1/model.glb"; name="Civil con Chaqueta" },

  # 2. Cascos, chalecos, mochilas y equipamiento militar
  @{ id="gear_ballistic_helmet"; category="equipment"; slug="fps-weapon-set-and-firing-range-ballistic-helmet-ecff617d"; url="https://cdn.3dassets.dev/assets/19533/v1/model.glb"; name="Casco Balístico Militar" },
  @{ id="gear_plate_carrier"; category="equipment"; slug="battle-royale-town-and-airfield-plate-carrier-vest-5f7180b1"; url="https://cdn.3dassets.dev/assets/28224/v1/model.glb"; name="Chaleco Portaplacas" },
  @{ id="gear_armour_vest"; category="equipment"; slug="arena-shooter-map-kit-armour-vest-52075048"; url="https://cdn.3dassets.dev/assets/23115/v1/model.glb"; name="Chaleco Antibalas Ligero" },
  @{ id="gear_daypack"; category="equipment"; slug="backpacks-and-expedition-storage-frameless-daypack-e3912d27"; url="https://cdn.3dassets.dev/assets/21073/v1/model.glb"; name="Mochila Urbana Ligera (15 kg)" },
  @{ id="gear_expedition_pack"; category="equipment"; slug="backpacks-and-expedition-storage-rolltop-expedition-pa-eb9d7505"; url="https://cdn.3dassets.dev/assets/21068/v1/model.glb"; name="Mochila de Expedición (30 kg)" },
  @{ id="gear_military_pack"; category="equipment"; slug="backpacks-and-expedition-storage-external-frame-pack-4a2ce83e"; url="https://cdn.3dassets.dev/assets/21069/v1/model.glb"; name="Mochila Militar de Carga (45 kg)" },
  @{ id="gear_duffel_bag"; category="equipment"; slug="backpacks-and-expedition-storage-duffel-bag-ff023cb1"; url="https://cdn.3dassets.dev/assets/21079/v1/model.glb"; name="Bolso Táctico de Lona" },

  # 3. Armas de fuego y cuerpo a cuerpo
  @{ id="wpn_service_pistol"; category="weapons"; slug="fps-weapon-set-and-firing-range-service-pistol-e6a0f894"; url="https://cdn.3dassets.dev/assets/19434/v1/model.glb"; name="Pistola Reglamentaria 9mm" },
  @{ id="wpn_compact_pistol"; category="weapons"; slug="fps-weapon-set-and-firing-range-compact-pistol-1ac660a7"; url="https://cdn.3dassets.dev/assets/19430/v1/model.glb"; name="Pistola Compacta .380" },
  @{ id="wpn_revolver"; category="weapons"; slug="fps-weapon-set-and-firing-range-revolver-ac72e5a4"; url="https://cdn.3dassets.dev/assets/19432/v1/model.glb"; name="Revólver .357" },
  @{ id="wpn_smg"; category="weapons"; slug="fps-weapon-set-and-firing-range-smg-e216f9a5"; url="https://cdn.3dassets.dev/assets/19433/v1/model.glb"; name="Subfusil Táctico 9mm" },
  @{ id="wpn_assault_carbine"; category="weapons"; slug="fps-weapon-set-and-firing-range-assault-carbine-5a5b3ffe"; url="https://cdn.3dassets.dev/assets/19436/v1/model.glb"; name="Carabina de Asalto 5.56" },
  @{ id="wpn_battle_rifle"; category="weapons"; slug="fps-weapon-set-and-firing-range-battle-rifle-5ba2a611"; url="https://cdn.3dassets.dev/assets/19437/v1/model.glb"; name="Fusil de Combate 7.62" },
  @{ id="wpn_pump_shotgun"; category="weapons"; slug="fps-weapon-set-and-firing-range-pump-shotgun-2eb64e5c"; url="https://cdn.3dassets.dev/assets/19439/v1/model.glb"; name="Escopeta de Corredera Cal. 12" },
  @{ id="wpn_bolt_sniper"; category="weapons"; slug="fps-weapon-set-and-firing-range-bolt-sniper-b3944481"; url="https://cdn.3dassets.dev/assets/19438/v1/model.glb"; name="Rifle Francotirador de Cerrojo" },
  @{ id="wpn_dmr"; category="weapons"; slug="fps-weapon-set-and-firing-range-dmr-1075e574"; url="https://cdn.3dassets.dev/assets/19435/v1/model.glb"; name="Rifle de Tirador Designado" },
  @{ id="wpn_machete"; category="weapons"; slug="fps-survival-forest-outpost-weapon-machete-3907750d"; url="https://cdn.3dassets.dev/assets/32657/v1/model.glb"; name="Machete Llanero" },
  @{ id="wpn_combat_knife"; category="weapons"; slug="tactical-shooter-hill-town-combat-knife-dd39d49b"; url="https://cdn.3dassets.dev/assets/27554/v1/model.glb"; name="Cuchillo Táctico" },
  @{ id="wpn_crowbar"; category="weapons"; slug="bank-vault-heist-kit-crowbar-a2f4d4ed"; url="https://cdn.3dassets.dev/assets/25120/v1/model.glb"; name="Palanca de Acero" },
  @{ id="wpn_fire_axe"; category="weapons"; slug="fire-and-emergency-services-fire-axe-cccaaa50"; url="https://cdn.3dassets.dev/assets/29918/v1/model.glb"; name="Hacha de Bombero" },

  # 4. Vehículos y combustible (Carros, camionetas, motocicletas, bicicletas, bidones)
  @{ id="veh_city_car"; category="vehicles"; slug="car-park-and-road-vehicle-fleet-city-car-033e3215"; url="https://cdn.3dassets.dev/assets/32487/v1/model.glb"; name="Automóvil Compacto Abandonado" },
  @{ id="veh_saloon_car"; category="vehicles"; slug="car-park-and-road-vehicle-fleet-classic-saloon-b5f8c353"; url="https://cdn.3dassets.dev/assets/32499/v1/model.glb"; name="Sedán Clásico Deteriorado" },
  @{ id="veh_suv_4x4"; category="vehicles"; slug="battle-royale-town-and-airfield-suv-four-door-79414f02"; url="https://cdn.3dassets.dev/assets/28243/v1/model.glb"; name="Camioneta 4x4 Todoterreno" },
  @{ id="veh_pickup_truck"; category="vehicles"; slug="battle-royale-town-and-airfield-technical-pickup-56654094"; url="https://cdn.3dassets.dev/assets/28244/v1/model.glb"; name="Camioneta Pickup de Carga" },
  @{ id="veh_motorcycle_street"; category="vehicles"; slug="motorcycle-racing-and-street-bikes-naked-streetfighter-9916850c"; url="https://cdn.3dassets.dev/assets/15425/v1/model.glb"; name="Motocicleta Urbana 250cc" },
  @{ id="veh_motorcycle_adv"; category="vehicles"; slug="motorcycle-racing-and-street-bikes-adventure-tourer-878ebb00"; url="https://cdn.3dassets.dev/assets/15426/v1/model.glb"; name="Motocicleta Enduro de Montaña" },
  @{ id="veh_bicycle"; category="vehicles"; slug="canal-town-and-windmill-delivery-bicycle-13493bc2"; url="https://cdn.3dassets.dev/assets/36680/v1/model.glb"; name="Bicicleta de Reparto" },
  @{ id="veh_military_apc"; category="vehicles"; slug="armoured-column-and-field-camp-wheeled-apc-10bee541"; url="https://cdn.3dassets.dev/assets/23672/v1/model.glb"; name="Blindado Militar Abandonado" },
  @{ id="veh_ambulance"; category="vehicles"; slug="armoured-column-and-field-camp-field-ambulance-e6493b21"; url="https://cdn.3dassets.dev/assets/23676/v1/model.glb"; name="Ambulancia Saqueada" },
  @{ id="veh_fuel_tanker"; category="vehicles"; slug="armoured-column-and-field-camp-fuel-tanker-3c9eb52e"; url="https://cdn.3dassets.dev/assets/23675/v1/model.glb"; name="Camión Cisterna Abandonado" },
  @{ id="item_jerry_can"; category="survival"; slug="fps-survival-forest-outpost-fuel-can-99fa33e8"; url="https://cdn.3dassets.dev/assets/32673/v1/model.glb"; name="Pimpina / Bidón de Gasolina 20L" },

  # 5. Edificios urbanos, barrios latinoamericanos, casas rurales e interiores
  @{ id="bld_concrete_wall"; category="buildings"; slug="battle-royale-town-and-airfield-wall-bay-concrete-f5090f88"; url="https://cdn.3dassets.dev/assets/28189/v1/model.glb"; name="Muro de Concreto Urbano" },
  @{ id="bld_brick_wall"; category="buildings"; slug="battle-royale-town-and-airfield-wall-bay-brick-955302e0"; url="https://cdn.3dassets.dev/assets/28188/v1/model.glb"; name="Muro de Ladrillo Deteriorado" },
  @{ id="bld_damaged_wall"; category="buildings"; slug="battle-royale-town-and-airfield-wall-bay-concrete-dama-55da459c"; url="https://cdn.3dassets.dev/assets/28187/v1/model.glb"; name="Muro Destruido por Impacto" },
  @{ id="bld_window_wall"; category="buildings"; slug="battle-royale-town-and-airfield-wall-bay-window-7039a800"; url="https://cdn.3dassets.dev/assets/28193/v1/model.glb"; name="Fachada con Ventana" },
  @{ id="bld_boarded_window"; category="buildings"; slug="battle-royale-town-and-airfield-wall-bay-window-boarde-897fb749"; url="https://cdn.3dassets.dev/assets/28194/v1/model.glb"; name="Ventana Tapiada" },
  @{ id="bld_steel_door_wall"; category="buildings"; slug="battle-royale-town-and-airfield-wall-bay-steel-door-7c128dee"; url="https://cdn.3dassets.dev/assets/28190/v1/model.glb"; name="Entrada con Puerta Metálica" },
  @{ id="bld_hill_ochre_wall"; category="buildings"; slug="tactical-shooter-hill-town-wall-ochre-bay-69de2074"; url="https://cdn.3dassets.dev/assets/27514/v1/model.glb"; name="Fachada Ocre de Barrio" },
  @{ id="bld_hill_shutter_window"; category="buildings"; slug="tactical-shooter-hill-town-wall-shuttered-window-93c0030e"; url="https://cdn.3dassets.dev/assets/27511/v1/model.glb"; name="Ventana Colonial con Postigos" },
  @{ id="bld_hill_timber_door"; category="buildings"; slug="tactical-shooter-hill-town-wall-timber-door-fcdc3a01"; url="https://cdn.3dassets.dev/assets/27513/v1/model.glb"; name="Entrada de Vivienda con Puerta de Madera" },
  @{ id="bld_hill_balcony"; category="buildings"; slug="tactical-shooter-hill-town-balcony-bay-52db6fc6"; url="https://cdn.3dassets.dev/assets/27517/v1/model.glb"; name="Balcón Urbano Deteriorado" },
  @{ id="bld_tiled_roof"; category="buildings"; slug="tactical-shooter-hill-town-roof-tile-slope-7a571081"; url="https://cdn.3dassets.dev/assets/27518/v1/model.glb"; name="Techo de Teja de Barro" },
  @{ id="bld_flat_roof_parapet"; category="buildings"; slug="battle-royale-town-and-airfield-roof-slab-parapet-dd6b17f9"; url="https://cdn.3dassets.dev/assets/28198/v1/model.glb"; name="Azotea de Concreto con Parapeto" },
  @{ id="bld_concrete_floor"; category="buildings"; slug="battle-royale-town-and-airfield-floor-slab-9a5655a1"; url="https://cdn.3dassets.dev/assets/28195/v1/model.glb"; name="Losa de Piso de Concreto" },
  @{ id="bld_stair_flight"; category="buildings"; slug="battle-royale-town-and-airfield-stair-flight-37df86fe"; url="https://cdn.3dassets.dev/assets/28197/v1/model.glb"; name="Escalera Interna de Edificio" },
  @{ id="bld_rural_cottage_wall"; category="buildings"; slug="rural-scavenging-settlements-cottage-window-wall-037fb35c"; url="https://cdn.3dassets.dev/assets/26443/v1/model.glb"; name="Pared de Vivienda Rural" },
  @{ id="bld_interior_door"; category="buildings"; slug="suburban-outbreak-interiors-interior-panel-door-9f88f3f1"; url="https://cdn.3dassets.dev/assets/19885/v1/model.glb"; name="Puerta Interior Interactiva" },
  @{ id="bld_armoured_door"; category="buildings"; slug="suburban-outbreak-interiors-apartment-armoured-door-6ec61cb6"; url="https://cdn.3dassets.dev/assets/19886/v1/model.glb"; name="Puerta Blindada de Refugio" },

  # 6. Hospitales, Colegios/Universidades, Bancos, Centros Comerciales, Policía y Bases Militares
  @{ id="poi_hospital_bed"; category="institutions"; slug="hospital-wards-and-clinic-operations-adjustable-ward-b-007092c8"; url="https://cdn.3dassets.dev/assets/23588/v1/model.glb"; name="Camilla de Hospital Abandonado" },
  @{ id="poi_patient_monitor"; category="institutions"; slug="hospital-wards-and-clinic-operations-patient-monitor-af189b00"; url="https://cdn.3dassets.dev/assets/23589/v1/model.glb"; name="Monitor Médico Apagado" },
  @{ id="poi_iv_stand"; category="institutions"; slug="hospital-wards-and-clinic-operations-iv-stand-b8bbdf52"; url="https://cdn.3dassets.dev/assets/23594/v1/model.glb"; name="Soporte de Suero" },
  @{ id="poi_wheelchair"; category="institutions"; slug="hospital-wards-and-clinic-operations-wheelchair-3e5ab0b7"; url="https://cdn.3dassets.dev/assets/23600/v1/model.glb"; name="Silla de Ruedas Abandonada" },
  @{ id="poi_lecture_desks"; category="institutions"; slug="university-lecture-hall-and-campus-tiered-bench-desk-r-8f6a88d5"; url="https://cdn.3dassets.dev/assets/34734/v1/model.glb"; name="Pupitres de Universidad / Colegio" },
  @{ id="poi_whiteboard"; category="institutions"; slug="university-lecture-hall-and-campus-whiteboard-bank-sin-6fee26fe"; url="https://cdn.3dassets.dev/assets/34738/v1/model.glb"; name="Pizarra de Aula Abandonada" },
  @{ id="poi_bank_vault_door"; category="institutions"; slug="bank-vault-heist-kit-vault-door-frame-199e0ce5"; url="https://cdn.3dassets.dev/assets/25061/v1/model.glb"; name="Bóveda de Banco Saqueado" },
  @{ id="poi_bank_deposit_boxes"; category="institutions"; slug="bank-vault-heist-kit-deposit-box-wall-straight-7d4e5512"; url="https://cdn.3dassets.dev/assets/25060/v1/model.glb"; name="Cajas de Seguridad Forzadas" },
  @{ id="poi_mall_display"; category="institutions"; slug="retail-store-fixtures-and-mall-slatwall-panel-2400-b9244dd5"; url="https://cdn.3dassets.dev/assets/25162/v1/model.glb"; name="Estantería de Centro Comercial" },
  @{ id="poi_police_counter"; category="institutions"; slug="police-station-and-detective-office-front-counter-bay-f081466a"; url="https://cdn.3dassets.dev/assets/29951/v1/model.glb"; name="Mostrador Blindado de Estación de Policía" },
  @{ id="poi_police_cell"; category="institutions"; slug="police-station-and-detective-office-cell-door-barred-47ec1f24"; url="https://cdn.3dassets.dev/assets/29954/v1/model.glb"; name="Celda de Comisaría" },
  @{ id="poi_border_checkpoint"; category="institutions"; slug="mountain-border-checkpoint-mountain-border-checkpoint--693cd4d1"; url="https://cdn.3dassets.dev/assets/30288/v1/model.glb"; name="Puesto de Control Fronterizo / Militar" },
  @{ id="poi_inspection_canopy"; category="institutions"; slug="mountain-border-checkpoint-mountain-border-checkpoint--1c976e45"; url="https://cdn.3dassets.dev/assets/30290/v1/model.glb"; name="Cubierta de Inspección Militar" },
  @{ id="poi_radio_mast"; category="institutions"; slug="fps-survival-forest-outpost-radio-mast-cba3b9db"; url="https://cdn.3dassets.dev/assets/32630/v1/model.glb"; name="Torre de Telecomunicaciones" },
  @{ id="poi_fuel_pump"; category="institutions"; slug="petrol-station-and-forecourt-shop-fuel-pump-two-hose-d914fce2"; url="https://cdn.3dassets.dev/assets/33940/v1/model.glb"; name="Surtidor de Gasolinera" },
  @{ id="poi_road_module"; category="roads"; slug="retro-diner-and-roadside-motel-road-module-centre-line-11ac4c43"; url="https://cdn.3dassets.dev/assets/37355/v1/model.glb"; name="Tramo de Carretera Asfaltada" },

  # 7. Muebles, contenedores, construcción de refugios y objetos de supervivencia
  @{ id="prop_wardrobe"; category="furniture"; slug="hotel-and-resort-operations-wardrobe-with-doors-214f8258"; url="https://cdn.3dassets.dev/assets/25759/v1/model.glb"; name="Armario Saqueable con Puertas" },
  @{ id="prop_filing_cabinet"; category="furniture"; slug="police-station-and-detective-office-filing-cabinet-4-d-fb14c501"; url="https://cdn.3dassets.dev/assets/29957/v1/model.glb"; name="Archivador Metálico de 4 Cajones" },
  @{ id="prop_desk"; category="furniture"; slug="police-station-and-detective-office-squad-desk-with-di-aa8a4319"; url="https://cdn.3dassets.dev/assets/29955/v1/model.glb"; name="Escritorio con Cajones" },
  @{ id="prop_bed_timber"; category="furniture"; slug="bedroom-and-living-room-furniture-single-bed-timber-bf8bfbfb"; url="https://cdn.3dassets.dev/assets/38771/v1/model.glb"; name="Cama de Descanso" },
  @{ id="prop_shelter_foundation"; category="construction"; slug="modular-survival-base-builder-cross-braced-foundation-e0f5fd88"; url="https://cdn.3dassets.dev/assets/24134/v1/model.glb"; name="Cimiento de Refugio" },
  @{ id="prop_plank_floor"; category="construction"; slug="modular-survival-base-builder-plank-floor-c5a6926b"; url="https://cdn.3dassets.dev/assets/24141/v1/model.glb"; name="Plataforma de Madera / Barricada" },
  @{ id="prop_campfire"; category="construction"; slug="fps-survival-forest-outpost-campfire-9a18b153"; url="https://cdn.3dassets.dev/assets/32698/v1/model.glb"; name="Fogata de Supervivencia" },
  @{ id="item_first_aid"; category="survival"; slug="field-medicine-and-recovery-first-aid-case-e09200fa"; url="https://cdn.3dassets.dev/assets/3035/v1/model.glb"; name="Botiquín Médico Completo" },
  @{ id="item_bandage"; category="survival"; slug="field-medicine-and-recovery-bandage-roll-f0dda4fa"; url="https://cdn.3dassets.dev/assets/3037/v1/model.glb"; name="Venda Esterilizada" },
  @{ id="item_tourniquet"; category="survival"; slug="field-medicine-and-recovery-tourniquet-e52e2ef7"; url="https://cdn.3dassets.dev/assets/3041/v1/model.glb"; name="Torniquete de Emergencia" },
  @{ id="item_ration"; category="survival"; slug="survival-food-and-preservation-ration-pouch-e721289c"; url="https://cdn.3dassets.dev/assets/21735/v1/model.glb"; name="Ración Alimentaria Conservada" },
  @{ id="item_biscuit_tin"; category="survival"; slug="survival-food-and-preservation-biscuit-tin-27e2ce09"; url="https://cdn.3dassets.dev/assets/21736/v1/model.glb"; name="Lata de Galletas y Víveres" },
  @{ id="item_canteen"; category="survival"; slug="fps-survival-forest-outpost-canteen-8846bb28"; url="https://cdn.3dassets.dev/assets/32668/v1/model.glb"; name="Cantimplora de Agua Potable" },
  @{ id="item_field_radio"; category="survival"; slug="fps-survival-forest-outpost-portable-radio-9096ed3f"; url="https://cdn.3dassets.dev/assets/32677/v1/model.glb"; name="Radio Transceptor VHF" },
  @{ id="item_walkie_talkie"; category="survival"; slug="scavengers-loot-library-walkie-talkie-563bb1a3"; url="https://cdn.3dassets.dev/assets/2493/v1/model.glb"; name="Radio Portátil de Frecuencia" },

  # 8. Naturaleza, vegetación, rocas, montañas, desierto, costa y fauna silvestre
  @{ id="nat_oak_mature"; category="nature"; slug="dense-temperate-forest-flora-oak-mature-7bc940c3"; url="https://cdn.3dassets.dev/assets/28310/v1/model.glb"; name="Árbol Frondoso de Montaña" },
  @{ id="nat_oak_young"; category="nature"; slug="dense-temperate-forest-flora-oak-young-916aab79"; url="https://cdn.3dassets.dev/assets/28312/v1/model.glb"; name="Árbol Joven de Bosque" },
  @{ id="nat_palm_tall"; category="nature"; slug="tropical-island-ecology-coconut-palm-tall-7b181376"; url="https://cdn.3dassets.dev/assets/6797/v1/model.glb"; name="Palmera Caribeña Alta" },
  @{ id="nat_palm_broken"; category="nature"; slug="tropical-island-ecology-storm-broken-palm-39963d3a"; url="https://cdn.3dassets.dev/assets/6799/v1/model.glb"; name="Palmera Quebrada por Tormenta" },
  @{ id="nat_boulder_med"; category="nature"; slug="lighthouse-and-rocky-coast-boulder-medium-bd8b923c"; url="https://cdn.3dassets.dev/assets/36613/v1/model.glb"; name="Roca Costera / Andina" },
  @{ id="nat_desert_rock"; category="nature"; slug="desert-canyons-and-oases-spire-cluster-fa419075"; url="https://cdn.3dassets.dev/assets/20897/v1/model.glb"; name="Formación Rocosa Árida (Guajira / Médanos)" },
  @{ id="nat_mountain_step"; category="nature"; slug="alpine-and-arctic-biomes-rock-step-4abae690"; url="https://cdn.3dassets.dev/assets/21009/v1/model.glb"; name="Cresta Rocosa de Cordillera" },
  @{ id="fauna_boar"; category="animals"; slug="fps-survival-forest-outpost-creature-boar-2eae041a"; url="https://cdn.3dassets.dev/assets/32710/v1/model.glb"; name="Báquiro / Jabalí Silvestre" },
  @{ id="fauna_wolf"; category="animals"; slug="fps-survival-forest-outpost-creature-wolf-4be4d311"; url="https://cdn.3dassets.dev/assets/32709/v1/model.glb"; name="Cánido Silvestre de Llanura" },

  # 9. Efectos visuales 3D (impactos, chispas, polvo)
  @{ id="vfx_impact_burst"; category="vfx"; slug="vfx-mesh-library-radial-impact-burst-29db0fae"; url="https://cdn.3dassets.dev/assets/21855/v1/model.glb"; name="Explosión / Impacto Radial" },
  @{ id="vfx_dust_puff"; category="vfx"; slug="vfx-mesh-library-dust-puff-dome-735b0dd5"; url="https://cdn.3dassets.dev/assets/21858/v1/model.glb"; name="Nube de Polvo y Escombros" },
  @{ id="vfx_spark_fan"; category="vfx"; slug="vfx-mesh-library-spark-fan-a5e37eaa"; url="https://cdn.3dassets.dev/assets/21854/v1/model.glb"; name="Chispas Balísticas" }
)

Write-Output ("Downloading " + $assets.Count + " CC0 GLB models from 3dassets.dev...")
$manifestFiles = @()
$totalBytes = 0

foreach ($a in $assets) {
  $fileName = $a.id + ".glb"
  $outPath = Join-Path $modelsDir $fileName
  if (-not (Test-Path $outPath)) {
    Invoke-WebRequest -Uri $a.url -OutFile $outPath -UseBasicParsing
  }
  $item = Get-Item $outPath
  $hash = (Get-FileHash -Path $outPath -Algorithm SHA256).Hash.ToLower()
  $totalBytes += $item.Length
  $manifestFiles += [ordered]@{
    id = $a.id
    name = $a.name
    category = $a.category
    relativePath = "models/$fileName"
    sizeBytes = $item.Length
    sha256 = $hash
    license = "CC0-1.0"
    sourceSlug = $a.slug
    sourcePage = "https://3dassets.dev/assets/" + $a.slug
    fallbackCdnUrl = $a.url
  }
}

Write-Output ("Downloaded " + $manifestFiles.Count + " models. Total MB: " + [math]::Round($totalBytes / 1MB, 2))

# Generate lightweight procedural 16-bit PCM WAV SFX files for local offline 3D audio
function Write-ProceduralWav {
  param(
    [string]$Path,
    [double]$DurationSec,
    [string]$Mode
  )
  $sampleRate = 22050
  $numSamples = [int]($sampleRate * $DurationSec)
  $dataSize = $numSamples * 2
  $ms = New-Object System.IO.MemoryStream
  $bw = New-Object System.IO.BinaryWriter($ms)
  # RIFF header
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("RIFF"))
  $bw.Write([int](36 + $dataSize))
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("WAVEfmt "))
  $bw.Write([int]16)
  $bw.Write([int16]1) # PCM
  $bw.Write([int16]1) # Mono (for 3D PannerNode spatialization!)
  $bw.Write([int]$sampleRate)
  $bw.Write([int]($sampleRate * 2))
  $bw.Write([int16]2)
  $bw.Write([int16]16)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("data"))
  $bw.Write([int]$dataSize)

  $rng = New-Object System.Random(42)
  $lp = 0.0
  for ($i = 0; $i -lt $numSamples; $i++) {
    $t = $i / [double]$sampleRate
    $noise = ($rng.NextDouble() * 2.0) - 1.0
    $val = 0.0
    switch ($Mode) {
      "pistol" {
        $env = [Math]::Exp(-$t * 18.0)
        $bang = [Math]::Sin(2.0 * [Math]::PI * (190.0 * [Math]::Exp(-$t * 14.0)) * $t)
        $val = ($noise * 0.75 + $bang * 0.65) * $env
      }
      "rifle" {
        $env = [Math]::Exp(-$t * 14.0)
        $crack = [Math]::Sin(2.0 * [Math]::PI * (140.0 * [Math]::Exp(-$t * 10.0)) * $t)
        $val = ($noise * 0.8 + $crack * 0.7) * $env
      }
      "shotgun" {
        $env = [Math]::Exp(-$t * 8.5)
        $boom = [Math]::Sin(2.0 * [Math]::PI * (95.0 * [Math]::Exp(-$t * 6.0)) * $t)
        $val = ($noise * 0.85 + $boom * 0.75) * $env
      }
      "explosion" {
        $env = [Math]::Exp(-$t * 3.2)
        $lp = $lp * 0.88 + $noise * 0.12
        $sub = [Math]::Sin(2.0 * [Math]::PI * (52.0 * [Math]::Exp(-$t * 2.0)) * $t)
        $val = ($lp * 2.2 + $sub * 0.6) * $env
      }
      "footstep" {
        $env = [Math]::Exp(-$t * 34.0)
        $lp = $lp * 0.65 + $noise * 0.35
        $val = $lp * 1.6 * $env
      }
      "door" {
        $env = [Math]::Sin([Math]::PI * ($t / $DurationSec))
        $freq = 210.0 + 45.0 * [Math]::Sin(2.0 * [Math]::PI * 5.0 * $t)
        $val = ([Math]::Sin(2.0 * [Math]::PI * $freq * $t) * 0.35 + $noise * 0.08) * $env
      }
      "rain" {
        $lp = $lp * 0.72 + $noise * 0.28
        $fade = 1.0
        if ($t -lt 0.08) { $fade = $t / 0.08 }
        elseif ($t -gt ($DurationSec - 0.08)) { $fade = ($DurationSec - $t) / 0.08 }
        $val = $lp * 0.55 * $fade
      }
      "wind" {
        $lp = $lp * 0.96 + $noise * 0.04
        $mod = 0.65 + 0.35 * [Math]::Sin(2.0 * [Math]::PI * 0.5 * $t)
        $val = $lp * 2.4 * $mod
      }
      "engine" {
        $rpm = 42.0 + 4.0 * [Math]::Sin(2.0 * [Math]::PI * 2.0 * $t)
        $val = ([Math]::Sin(2.0 * [Math]::PI * $rpm * $t) * 0.45 + [Math]::Sin(4.0 * [Math]::PI * $rpm * $t) * 0.25 + $noise * 0.08)
      }
      "radio" {
        $beep = if ($t -lt 0.12) { [Math]::Sin(2.0 * [Math]::PI * 1150.0 * $t) * 0.45 } else { 0.0 }
        $val = $beep + $noise * 0.18 * [Math]::Exp(-$t * 3.0)
      }
    }
    if ($val -gt 1.0) { $val = 1.0 }
    if ($val -lt -1.0) { $val = -1.0 }
    $bw.Write([int16]($val * 30000))
  }
  $bw.Flush()
  [System.IO.File]::WriteAllBytes($Path, $ms.ToArray())
  $bw.Close()
}

$sfxDefs = @(
  @{ id="sfx_pistol"; name="Disparo Pistola 3D"; file="pistol_shot.wav"; dur=0.35; mode="pistol" },
  @{ id="sfx_rifle"; name="Disparo Fusil 3D"; file="rifle_shot.wav"; dur=0.45; mode="rifle" },
  @{ id="sfx_shotgun"; name="Disparo Escopeta 3D"; file="shotgun_shot.wav"; dur=0.65; mode="shotgun" },
  @{ id="sfx_explosion"; name="Explosión 3D"; file="explosion.wav"; dur=1.40; mode="explosion" },
  @{ id="sfx_footstep"; name="Pasos Superviviente 3D"; file="footstep.wav"; dur=0.18; mode="footstep" },
  @{ id="sfx_door"; name="Puerta Metálica / Madera 3D"; file="door_creak.wav"; dur=0.45; mode="door" },
  @{ id="sfx_rain_loop"; name="Lluvia Tropical Ambiental"; file="rain_loop.wav"; dur=2.00; mode="rain" },
  @{ id="sfx_wind_loop"; name="Viento de Páramo / Llanura"; file="wind_loop.wav"; dur=2.00; mode="wind" },
  @{ id="sfx_engine_loop"; name="Motor de Vehículo 3D"; file="engine_loop.wav"; dur=1.20; mode="engine" },
  @{ id="sfx_radio_chirp"; name="Frecuencia Radio VHF"; file="radio_chirp.wav"; dur=0.40; mode="radio" }
)

foreach ($s in $sfxDefs) {
  $wavPath = Join-Path $audioDir $s.file
  Write-ProceduralWav -Path $wavPath -DurationSec $s.dur -Mode $s.mode
  $item = Get-Item $wavPath
  $hash = (Get-FileHash -Path $wavPath -Algorithm SHA256).Hash.ToLower()
  $totalBytes += $item.Length
  $manifestFiles += [ordered]@{
    id = $s.id
    name = $s.name
    category = "audio"
    relativePath = "audio/$($s.file)"
    sizeBytes = $item.Length
    sha256 = $hash
    license = "CC0-1.0"
    sourceSlug = "ond-s-procedural-sfx"
    sourcePage = "https://github.com/ondstudions-del/caos"
    fallbackCdnUrl = ""
  }
}

# World regions & POIs definition (República de San Bolívar / Valle del Caos - inspirado en Colombia y Venezuela)
$worldMap = [ordered]@{
  worldId = "republica_valhara_caos_v1"
  worldName = "República Federal del Mirador (Zona Colapsada)"
  sizeMeters = @(2400, 2400)
  zeroNpcs = $true
  zeroZombies = $true
  regions = @(
    [ordered]@{
      id = "puerto_caribe"
      name = "Puerto Bolívar (Costa Abandonada)"
      biome = "coastal_urban"
      center = @(-680, -640)
      radius = 450
      ambientTempC = 31.5
      description = "Antiguo puerto comercial caribeño saqueado, con aduanas oxidadas, playas desoladas y palmeras quebradas."
    },
    [ordered]@{
      id = "ciudad_capital"
      name = "Nueva Santa Fe (Capital en Ruinas)"
      biome = "abandoned_metropolis"
      center = @(0, 0)
      radius = 520
      ambientTempC = 23.0
      description = "Centro financiero, Hospital Central, Universidad Nacional, Banco de la República, Centro Comercial El Dorado y Comando de Policía abandonados."
    },
    [ordered]@{
      id = "comuna_mirador"
      name = "Lomas del Mirador (Barrios Populares)"
      biome = "hillside_barrio"
      center = @(540, -220)
      radius = 380
      ambientTempC = 21.0
      description = "Laderas de ladrillo y teja con callejones estrechos, escaleras de piedra, viviendas vacías y negocios cerrados."
    },
    [ordered]@{
      id = "cordillera_paramo"
      name = "Paso Andino La Cumbre (Montaña y Frontera)"
      biome = "andean_mountain"
      center = @(680, 660)
      radius = 460
      ambientTempC = 9.5
      description = "Carretera de montaña destruida, antiguo puesto fronterizo militar, antenas de radio y frío intenso de páramo."
    },
    [ordered]@{
      id = "llanos_orientales"
      name = "Sabana del Orinoco (Llanuras y Fincas)"
      biome = "plains_rural"
      center = @(-580, 560)
      radius = 480
      ambientTempC = 28.5
      description = "Extensas llanuras, caseríos desolados, gasolinera abandonada en la troncal y bosque húmedo."
    },
    [ordered]@{
      id = "desierto_medanos"
      name = " Dunas de Paraguaná (Zona Árida Militar)"
      biome = "arid_desert"
      center = @(60, -780)
      radius = 390
      ambientTempC = 37.0
      description = "Desierto costero con escasez extrema de agua, formaciones rocosas y antigua base blindada del ejército."
    }
  )
}

$worldMapPath = Join-Path $worldDir "world_regions.json"
$worldMap | ConvertTo-Json -Depth 6 | Set-Content -Path $worldMapPath -Encoding UTF8
$wmItem = Get-Item $worldMapPath
$wmHash = (Get-FileHash -Path $worldMapPath -Algorithm SHA256).Hash.ToLower()
$totalBytes += $wmItem.Length
$manifestFiles += [ordered]@{
  id = "world_regions_v1"
  name = "Mapa Multirregión y Puntos de Interés CAOS"
  category = "world"
  relativePath = "world/world_regions.json"
  sizeBytes = $wmItem.Length
  sha256 = $wmHash
  license = "OND-S"
  sourceSlug = "caos-world-v1"
  sourcePage = "https://github.com/ondstudions-del/caos"
  fallbackCdnUrl = ""
}

$manifest = [ordered]@{
  game = "CAOS"
  developer = "OND-S"
  manifestVersion = "1.0.0"
  generatedAt = (Get-Date).ToUniversalTime().ToString("o")
  baseRawUrl = "https://raw.githubusercontent.com/ondstudions-del/caos/main/game_resources"
  totalFiles = $manifestFiles.Count
  totalSizeBytes = $totalBytes
  files = $manifestFiles
}

$manifestPath = Join-Path $resDir "manifest.json"
$manifest | ConvertTo-Json -Depth 6 | Set-Content -Path $manifestPath -Encoding UTF8
Write-Output ("Manifest written: " + $manifestPath + " (" + $manifestFiles.Count + " files, " + [math]::Round($totalBytes / 1MB, 2) + " MB)")
