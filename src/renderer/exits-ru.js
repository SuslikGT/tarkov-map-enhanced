// Человеческие названия выходов: убираем служебные префиксы и переводим.
const EXIT_RU = {
  // общие
  "EXFIL_Train": "Поезд", "EXFIL_Bunker": "Бункер", "EXFIL_Bunker_D2": "Бункер Д-2",
  "EXFIL_ScavCooperation": "Сговор с дикими", "EXFIL_vent": "Вентиляция",
  "Adm Basement": "Подвал администрации", "Alpinist": "Альпинист", "Alpinist_light": "Альпинист (свет)",
  "Beyond Fuel Tank": "За топливным баком", "CCP Temporary": "Временный КПП",
  "Camera Bunker Door": "Дверь бункера с камерой", "Cellars": "Подвалы",
  "Coastal_South_Road": "Южная дорога у берега", "Dead Man's Place": "Место мертвеца",
  "East Gate": "Восточные ворота", "Factory Gate": "Заводские ворота",
  "Factory Shacks": "Заводские сараи", "Heli": "Вертолёт", "Hole Exfill": "Выход через дыру",
  "Lighthouse": "Маяк", "Lighthouse_pass": "Проход к маяку", "Mountain Stash": "Горный тайник",
  "Nakatani_stairs_free_exit": "Лестница Накатани", "Nothern_Checkpoint": "Северный КПП",
  "Office Window": "Окно офиса", "Old Road Gate": "Ворота старой дороги",
  "Old Station": "Старая станция", "Outskirts": "Окраины", "Pier Boat": "Лодка на пирсе",
  "RUAF Gate": "Ворота РУАФ", "RUAF Roadblock": "Блокпост РУАФ", "RUAF Roadblock_scav": "Блокпост РУАФ (дикие)",
  "RWing Gym Entrance": "Вход в спортзал (западное крыло)", "RedRebel_alp": "Красный повстанец",
  "Road to Customs": "Дорога на Таможню", "Road_at_railbridge": "Дорога у ж/д моста",
  "Rock Passage": "Скальный проход", "Ruined House Fence": "Забор разрушенного дома",
  "Sandbox_VExit": "Песочница", "Scav House": "Дом диких", "Scav Road to Customs": "Дорога на Таможню (дикие)",
  "Scav_Coastal_South": "Южный берег (дикие)", "Scav_Hideout_at_the_grotto": "Укрытие в гроте (дикие)",
  "Scav_Industrial_zone": "Промзона (дикие)", "Scav_Underboat_Hideout": "Укрытие под лодкой (дикие)",
  "Scav_coop_exit": "Сговор (дикие)", "Shorl_V-Ex": "Берег: В-Выход", "Shorl_free": "Берег: свободный",
  "Shorl_free_scav": "Берег: свободный (дикие)", "Smugglers_Trail_coop": "Тропа контрабандистов (сговор)",
  "Sniper Roadblock": "Снайперский блокпост", "Sniper_exit": "Снайперский выход",
  "South V-Ex": "Южный В-Выход", "Svetliy Dead End": "Светлый тупик", "The Boat": "Лодка",
  "Tunnel": "Тоннель", "UN Roadblock": "Блокпост ООН", "Unity_free_exit": "Юнити: свободный",
  "Warehouse 4": "Склад 4", "West Border": "Западная граница", "Wrecked Road": "Разбитая дорога",
  "ZB-014": "ЗБ-014", "ZB-016": "ЗБ-016",
  "tunnel_shared": "Тоннель (общий)", "un-sec": "UN-SEC", "wood_sniper_exit": "Лесной снайперский выход",
  "labir_exit": "Выход Лабиринта", "labyrinth_secret_tagilla_key": "Секрет: ключ Тагиллы",
  "lighthouse_secret_minefield": "Секрет: минное поле (Маяк)",
  "reserve_secret_minefield": "Секрет: минное поле (Резерв)",
  "shoreline_secret_heartbeat": "Секрет: сердцебиение", "streets_secret_onyx": "Секрет: Оникс",
  "woods_secret_minefield": "Секрет: минное поле (Лес)",
  "factory_secret_ark": "Секрет: Ковчег", "groundzero_secret_adaptation": "Секрет: Адаптация",
  "lab_Elevator_Cargo": "Лифт: грузовой", "lab_Elevator_Main": "Лифт: главный",
  "lab_Elevator_Med": "Лифт: медицинский", "lab_Hangar_Gate": "Ворота ангара",
  "lab_Parking_Gate": "Ворота парковки", "lab_Under_Storage_Collector": "Коллектор под складами",
  "lab_Vent": "Вентиляция лаборатории",
  // Таможня: служебные имена ex_customs_*
  "ex_customs_coop_boiler": "Котельная (сговор)",
  "ex_customs_pmc_auto": "Авто (ЧВК)", "ex_customs_pmc_crossroads": "Перекрёсток (ЧВК)",
  "ex_customs_pmc_flare": "Ракета (ЧВК)", "ex_customs_pmc_gasstation": "Газовая станция (ЧВК)",
  "ex_customs_pmc_rail_milbase": "Ж/д военная база (ЧВК)", "ex_customs_pmc_trailerpark": "Парк прицепов (ЧВК)",
  "ex_customs_pmc_zb1011": "ЗБ-1011 (ЧВК)", "ex_customs_pmc_zb1013": "ЗБ-1013 (ЧВК)",
  "ex_customs_scav_admin": "Администрация (дикие)", "ex_customs_scav_crossroads": "Перекрёсток (дикие)",
  "ex_customs_scav_gasstation": "Газовая станция (дикие)", "ex_customs_scav_medgate": "Медицинские ворота (дикие)",
  "ex_customs_scav_milbase_cp": "КПП военной базы (дикие)", "ex_customs_scav_rail_milbase": "Ж/д военная база (дикие)",
  "ex_customs_scav_rail_port": "Ж/д порт (дикие)", "ex_customs_scav_rail_tarkov": "Ж/д Тарков (дикие)",
  "ex_customs_scav_trailerpark": "Парк прицепов (дикие)", "ex_customs_scav_zb1011": "ЗБ-1011 (дикие)",
  "ex_customs_secret_voron_boat": "Секрет: лодка Ворона", "ex_customs_secret_voron_bunker": "Секрет: бункер Ворона",
  // Развязка
  "ex_interchange_coop_basement": "Подвал (сговор)", "ex_interchange_pmc_auto": "Авто (ЧВК)",
  "ex_interchange_pmc_emercom": "МЧС (ЧВК)", "ex_interchange_pmc_railway": "Ж/д станция (ЧВК)",
  "ex_interchange_pmc_saferoom": "Безопасная комната (ЧВК)", "ex_interchange_pmc_sniper": "Снайперский (ЧВК)",
  "ex_interchange_scav_emercom": "МЧС (дикие)", "ex_interchange_scav_railway": "Ж/д станция (дикие)"
};


// Дополнительные названия (Завод, Улицы, Эпицентр, Резерв и др.)
Object.assign(EXIT_RU, {
  "Gate m": "Ворота М", "Gate_o": "Ворота О", "Gate 0": "Ворота 0",
  "Gate 2": "Ворота 2", "Gate 3": "Ворота 3",
  "Exit_E10_coop": "Выход E10 (совместный)",
  "Exit1": "Выход 1", "Exit2": "Выход 2", "Exit3": "Выход 3", "Exit4": "Выход 4",
  "E1": "Выход E1", "E2": "Выход E2", "E3": "Выход E3", "E4": "Выход E4",
  "E5": "Выход E5", "E6": "Выход E6", "E7": "Выход E7", "E8": "Выход E8", "E9": "Выход E9",
  "E7_car": "Выход E7 (машина)", "E8_yard": "Выход E8 (двор)", "E9_sniper": "Выход E9 (снайпер)",
  "scav_e2": "Выход E2 (дикий)", "scav_e3": "Выход E3 (дикий)", "scav_e4": "Выход E4 (дикий)",
  "scav_e5": "Выход E5 (дикий)", "scav_e6": "Выход E6 (дикий)", "scav_e7": "Выход E7 (дикий)",
  "scav_e8": "Выход E8 (дикий)"
});

function exitName(raw, faction) {
  if (!raw) return "Выход";
  if (EXIT_RU[raw]) return EXIT_RU[raw];

  let name = raw;
  // снимаем служебные префиксы вида ex_<карта>_<фракция>_
  name = name.replace(/^ex_[a-z0-9-]+_(pmc|scav|coop|secret)_/i, "");
  name = name.replace(/^(scav|pmc|coop|secret)_/i, "");
  name = name.replace(/^(E\d+)_(car|yard|sniper)$/i, "$1");
  name = name.replace(/_/g, " ").trim();

  name = name.replace(/\bzb(\d+)/gi, "ЗБ-$1");
  name = name.replace(/\be(\d+)\b/gi, "E$1");
  return name;
}
