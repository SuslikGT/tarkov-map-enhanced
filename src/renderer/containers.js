// Соответствие id лут-контейнеров EFT иконкам и названиям tarkov.dev.
// Названия сверены с Escape from Tarkov Wiki и списками container id.

const CONTAINER_ICONS = {
  // 578f87a3 — спортивная сумка (duffle bag)
  "578f87a3245977356274f2cb": { icon: "container_duffle-bag", ru: "Спортивная сумка" },
  // 578f87b7 — выдвижной ящик (drawer)
  "578f87b7245977356274f2cd": { icon: "container_drawer", ru: "Выдвижной ящик" },
  // 578f87ad — деревянный ящик
  "578f87ad245977356274f2cc": { icon: "container_wooden-crate", ru: "Деревянный ящик" },
  // 578f8782 — сейф TerraGroup
  "578f8782245977354405a1e3": { icon: "container_safe", ru: "Сейф TerraGroup" },
  // 578f8778 — обычный сейф
  "578f8778245977358849a9b5": { icon: "container_safe", ru: "Сейф" },

  // куртки, техника, медицина
  "5909d50c86f774659e6aaebe": { icon: "container_jacket", ru: "Куртка" },
  "5909d5ef86f77467974efbd8": { icon: "container_toolbox", ru: "Ящик с инструментами" },
  "5909d7cf86f77470ee57d75a": { icon: "container_crate", ru: "Ящик" },
  "59139c2186f77411564f8e42": { icon: "container_weapon-box", ru: "Оружейный ящик" },
  "578f879c24597735401e6bc6": { icon: "container_medbag", ru: "Медицинская сумка" },
  "5d6d2bb386f774785b07a77a": { icon: "container_wooden-ammo-box", ru: "Ящик с патронами" },
  "5909d36d86f774660f0bb900": { icon: "container_cash-register", ru: "Касса" },
  "5909e4b686f7747f5b744fa4": { icon: "container_pc-block", ru: "Компьютер" },
  "5909d24f86f77466f56e6855": { icon: "container_ground-cache", ru: "Тайник" },
  "5909d76c86f77471e53d2adf": { icon: "container_medcase", ru: "Медкейс" },
  "5d6d2b5486f774785c2ba8ea": { icon: "container_grenade-box", ru: "Ящик с гранатами" },
  "6582e6d7b14c3f72eb071420": { icon: "container_plastic-suitcase", ru: "Чемодан" },
  "5909d45286f77465a8136dc6": { icon: "container_buried-barrel-cache", ru: "Зарытая бочка" },
  "5d6fd45b86f774317075ed43": { icon: "container_dead-scav", ru: "Труп дикого" },
  "5909d4c186f7746ad34e805a": { icon: "container_wooden-crate", ru: "Деревянный ящик" },
  "5c052cea86f7746b2101e8d8": { icon: "container_medcase", ru: "Медицинский лут" },
  "5d6fd13186f77424ad2a8c69": { icon: "container_toolbox", ru: "Технический ящик" },
  "5909d89086f77472591234a0": { icon: "container_weapon-box", ru: "Оружейный ящик" },
  "5d6fe50986f77449d97f7463": { icon: "container_crate", ru: "Контейнер" },
  "658420d8085fea07e674cdb6": { icon: "container_crate", ru: "Контейнер" },
  "67adf4db515e3dd542077a1d": { icon: "container_crate", ru: "Контейнер" },
  "67adf5752fc5ee84020a9940": { icon: "container_crate", ru: "Контейнер" },
  "67adf5f7adc1f43b0702b826": { icon: "container_crate", ru: "Контейнер" },
  "67adf54d1c58bd68b2002ff0": { icon: "container_crate", ru: "Контейнер" },
  "61aa1ead84ea0800645777fd": { icon: "container_crate", ru: "Контейнер" },
  "67adf4eb110ba15da90c6413": { icon: "container_crate", ru: "Контейнер" },
  "67adf4b81c58bd68b2002fec": { icon: "container_crate", ru: "Контейнер" },
  "66acff0a1d8e1083b303f5af": { icon: "container_crate", ru: "Контейнер" },
  "64d11702dd0cd96ab82c3280": { icon: "container_crate", ru: "Контейнер" },
  "64d116f41a9c6143a956127d": { icon: "container_crate", ru: "Контейнер" },
  "67adf4a95247ac91530fcec7": { icon: "container_crate", ru: "Контейнер" },
  "59387ac686f77401442ddd61": { icon: "container_crate", ru: "Контейнер" },
  "5914944186f774189e5e76c2": { icon: "container_crate", ru: "Контейнер" },
  "5937ef2b86f77408a47244b3": { icon: "container_crate", ru: "Контейнер" },
  "6582e6bb0c3b9823fe6d1840": { icon: "container_crate", ru: "Контейнер" },
  "6582e6c6edf14c4c6023adf2": { icon: "container_crate", ru: "Контейнер" },
  "61aa1e9a32a4743c3453d2cf": { icon: "container_crate", ru: "Контейнер" },
  "5d07b91b86f7745a077a9432": { icon: "container_crate", ru: "Контейнер" }
};

window.CONTAINER_ICONS = CONTAINER_ICONS;
