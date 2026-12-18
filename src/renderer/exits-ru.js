// Человеческие названия выходов: убираем служебные префиксы и переводим.
// Faction (дикий / ЧВК / общий) добавляет рендер, в названии её быть не должно.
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
  "RUAF Gate": "Ворота РУАФ", "RUAF Roadblock": "Блокпост РУАФ", "RUAF Roadblock_scav": "Блокпост РУАФ",
  "RWing Gym Entrance": "Вход в спортзал (западное крыло)", "RedRebel_alp": "Красный повстанец",
  "Road to Customs": "Дорога на Таможню", "Road_at_railbridge": "Дорога у ж/д моста",
  "Rock Passage": "Скальный проход", "Ruined House Fence": "Забор разрушенного дома",
  "Sandbox_VExit": "Песочница", "Scav House": "Дом диких", "Scav Road to Customs": "Дорога на Таможню",
  "Scav_Coastal_South": "Южный берег", "Scav_Hideout_at_the_grotto": "Укрытие в гроте",
  "Scav_Industrial_zone": "Промзона", "Scav_Underboat_Hideout": "Укрытие под лодкой",
  "Scav_coop_exit": "Сговор с дикими", "Shorl_V-Ex": "Берег: В-Выход", "Shorl_free": "Свободный берег",
  "Shorl_free_scav": "Свободный берег", "Smugglers_Trail_coop": "Тропа контрабандистов",
  "Sniper Roadblock": "Снайперский блокпост", "Sniper_exit": "Снайперский выход",
  "South V-Ex": "Южный В-Выход", "Svetliy Dead End": "Светлый тупик", "The Boat": "Лодка",
  "Tunnel": "Тоннель", "UN Roadblock": "Блокпост ООН", "Unity_free_exit": "Выход «Юнити»",
  "Warehouse 4": "Склад 4", "West Border": "Западная граница", "Wrecked Road": "Разбитая дорога",
  "ZB-014": "ЗБ-014", "ZB-016": "ЗБ-016",
  "tunnel_shared": "Тоннель", "un-sec": "UN-SEC", "wood_sniper_exit": "Лесной снайперский выход",
  "labir_exit": "Выход Лабиринта", "labyrinth_secret_tagilla_key": "Тайник: ключ Тагиллы",
  "lighthouse_secret_minefield": "Тайник: минное поле (Маяк)",
  "reserve_secret_minefield": "Тайник: минное поле (Резерв)",
  "shoreline_secret_heartbeat": "Тайник: сердцебиение", "streets_secret_onyx": "Тайник: Оникс",
  "woods_secret_minefield": "Тайник: минное поле (Лес)",
  "factory_secret_ark": "Тайник: Ковчег", "groundzero_secret_adaptation": "Тайник: Адаптация",
  "lab_Elevator_Cargo": "Грузовой лифт", "lab_Elevator_Main": "Главный лифт",
  "lab_Elevator_Med": "Медицинский лифт", "lab_Hangar_Gate": "Ворота ангара",
  "lab_Parking_Gate": "Ворота парковки", "lab_Under_Storage_Collector": "Коллектор под складами",
  "lab_Vent": "Вентиляция",

  // Таможня
  "ex_customs_coop_boiler": "Котельная",
  "ex_customs_pmc_auto": "Автомобильный выход", "ex_customs_pmc_crossroads": "Перекрёсток",
  "ex_customs_pmc_flare": "Сигнальная ракета", "ex_customs_pmc_gasstation": "Заправка",
  "ex_customs_pmc_rail_milbase": "Ж/д переезд у военной базы", "ex_customs_pmc_trailerpark": "Парк прицепов",
  "ex_customs_pmc_zb1011": "ЗБ-1011", "ex_customs_pmc_zb1013": "ЗБ-1013",
  "ex_customs_scav_admin": "Администрация", "ex_customs_scav_crossroads": "Перекрёсток",
  "ex_customs_scav_gasstation": "Заправка", "ex_customs_scav_medgate": "Медицинские ворота",
  "ex_customs_scav_milbase_cp": "КПП военной базы", "ex_customs_scav_rail_milbase": "Ж/д переезд у военной базы",
  "ex_customs_scav_rail_port": "Ж/д ветка в порт", "ex_customs_scav_rail_tarkov": "Ж/д ветка на Тарков",
  "ex_customs_scav_trailerpark": "Парк прицепов", "ex_customs_scav_zb1011": "ЗБ-1011",
  "ex_customs_secret_voron_boat": "Тайник: лодка Ворона", "ex_customs_secret_voron_bunker": "Тайник: бункер Ворона",

  // Развязка
  "ex_interchange_coop_basement": "Подвал", "ex_interchange_pmc_auto": "Автомобильный выход",
  "ex_interchange_pmc_emercom": "МЧС", "ex_interchange_pmc_railway": "Ж/д станция",
  "ex_interchange_pmc_saferoom": "Безопасная комната", "ex_interchange_pmc_sniper": "Снайперский выход",
  "ex_interchange_scav_emercom": "МЧС", "ex_interchange_scav_railway": "Ж/д станция",

  // Завод
  "Gate m": "Ворота М", "Gate_o": "Ворота О", "Gate 0": "Ворота 0",
  "Gate 2": "Ворота 2", "Gate 3": "Ворота 3",

  // Улицы Таркова
  "Exit_E10_coop": "Подвал в Pinewood",
  "E1": "Лифт в стилобате", "E2": "Река в коллекторе", "E3": "Разрушенный дом",
  "E4": "Место крушения", "E5": "Упавший кран", "E6": "Блокпост Диких",
  "E7": "КПП у выставочного центра", "E8_yard": "Двор-колодец",
  "E9_sniper": "Улица Климова (Сигнал)", "E7_car": "А-выход Такси на Приморском",
  "scav_e2": "Вход в катакомбы", "scav_e3": "Вентиляционная шахта", "scav_e4": "Канализация",
  "scav_e5": "Вход у арки на Камчатской", "scav_e6": "Вход в подвал",
  "scav_e7": "Паркинг ЖК Кардинал", "scav_e8": "Выход ТЦ на Климова",
  "streets_secret_onyx": "Подвал Контрабандистов"
};

// Остатки служебной пометки фракции в названии — убираем, рендер добавит её сам.
const FACTION_TAIL = /\s*\((?:дикие|дикий|дикая|ЧВК|чвк|сговор|общий|общая)\)\s*$/;

function exitName(raw, faction) {
  if (!raw) return "Выход";
  let name = EXIT_RU[raw] || raw;

  if (!EXIT_RU[raw]) {
    // снимаем служебные префиксы вида ex_<карта>_<фракция>_
    name = name.replace(/^ex_[a-z0-9-]+_(pmc|scav|coop|secret)_/i, "");
    name = name.replace(/^(scav|pmc|coop|secret)_/i, "");
    name = name.replace(/^(E\d+)_(car|yard|sniper)$/i, "$1");
    name = name.replace(/_/g, " ").trim();
    name = name.replace(/\bzb(\d+)/gi, "ЗБ-$1");
    name = name.replace(/\be(\d+)\b/gi, "E$1");
  }

  name = name.replace(FACTION_TAIL, "").trim();
  return name;
}
