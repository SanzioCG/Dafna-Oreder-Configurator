# CYBER kolleksiyasi — Bazis (.b3d) fayllari tahlili

Sana: 2026-12-21. Manba: Dafna yuborgan 5 ta `.b3d` (`Shkaf Offis`, `shkaf_garder`, `shkaf_garder_small`,
`shkaf_kombo`, `shkaf_offis_small`) va 4 ta PDF chizma (stollar, polkalar, peregorodka — faqat umumiy ko'rinish
uchun). Qaror: [ADR-038](../../../adr/ADR-038-cyber-collection.md).

## Modellar (fayldagi asosiy blok)

| Model                  | Fayl               | E×B×Ch (mm)   | Detal | Eshik | Tuzilishi                                                           |
| ---------------------- | ------------------ | ------------- | ----- | ----- | ------------------------------------------------------------------- |
| `cyber-office`         | Shkaf Offis        | 800×1830×400  | 15    | 2     | tepada ochiq bo'lim, 3 qator 2 tadan ochiq yacheyka, pastda 2 eshik |
| `cyber-office-small`   | shkaf_offis_small  | 800×1200×400  | 9     | 2     | tepada ochiq javon, pastda 2 eshik                                  |
| `cyber-wardrobe`       | shkaf_garder       | 800×1830×400  | 12    | 1     | chapda ochiq javonlar, o'ngda eshikli kiyim bo'limi, veshalka       |
| `cyber-wardrobe-small` | shkaf_garder_small | 800×1200×400  | 9     | 1     | chapda eshikli bo'lim (veshalka), o'ngda ochiq javonlar             |
| `cyber-combined`       | shkaf_kombo        | 1200×1200×400 | 15    | 2     | 3 bo'lim: chap va o'ng eshikli, o'rtasi ochiq                       |

Kichik (1200) fayllarda asosiy blokdan keyin boshqa shkaf (800 baland) va ko'zgu nusxa ham saqlangan — ular olinmadi.

## Materiallar (1C ga ulash uchun)

| Fayldagi nomi                                | Artikul  | Saytdagi id                 | Qayerda              |
| -------------------------------------------- | -------- | --------------------------- | -------------------- |
| ЛДСП белый гладкий 4.57 кв. УФА              | #0100    | `ldsp_white_ufa_0100_16`    | korpus               |
| ЛДСП Ультрадекор 5,796 Дымчатый Зеленый 16мм | #C521 SU | `ldsp_smoky_green_c521_16`  | fasadlar             |
| ХДФ Белый Апельсин (лист) 5,796              | #05679   | `hdf_white_3`               | orqa (1830 lilar)    |
| Кромка 19,1 ПХВ Белый Гладкий                | —        | `pvc_white_ufa_1_19`        | korpus old qirralari |
| Кромка 19,04 Белый Гладкий                   | —        | `pvc_white_ufa_0_4_19`      | ichki qirralar       |
| Кромка 19/1 ПВХ Дымчатый зеленый             | —        | `pvc_smoky_green_c521_1_19` | fasadlar             |

Kichik shkaflarda orqa devor ham 16 mm oq LDSP.

## Furnitura

| Fayldagi nomi               | Artikul    | Saytdagi id                                          |
| --------------------------- | ---------- | ---------------------------------------------------- |
| Петля горбатый доводчик     | FP001      | `hinge_samet_master_18` + `plate_samet_5` (vkladnoy) |
| Тип он (откидной механизм)  | FZ003      | `push_tipon_fz003` (yangi)                           |
| Тип он Hettich              | 1235teg32  | `push_tipon_hettich` (yangi)                         |
| Бинго 2 см.                 | FN004      | `foot_bingo_20`                                      |
| Полкодержатель ок           | KP003      | `shelf_pin_kp003`                                    |
| Вешалка гардеробный 350 мм. | FSH001     | `hanger_pullout_350`                                 |
| Евровинт 6х50 (шапкой)      | KE00122334 | `screw_confirmat_6_2x50`                             |
| Болт эксцентриковой стяжки  | 102-02-03  | SamFix cam + bolt                                    |

Tutqich yo'q: har eshik bosib ochiladi (tip-on).
