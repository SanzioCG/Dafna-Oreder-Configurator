# MODEST oilasi — Bazis-Mebelshchik (.b3d) fayllari tahlili

Sana: 2026-12-01. Manba: Dafna yuborgan `MODEST_kashemir.zip` (shu papkada: 15 ta `.b3d`, 14 ta JPG render;
`bazis-rasm/` — har bir fayl ichidagi Bazis rasmi, 256×256). Kod va shablonlar **o'zgartirilmadi**.
Batafsil jadval (har detal, kromka tomoni, furnitura nuqtasi): [detallar-en.md](detallar-en.md) (inglizcha).
Lester tahlili: [../ANALIZ.md](../ANALIZ.md).

Koordinatalar Lester bilan bir xil: X = eni (chapdan o'ngga), Y = balandlik (pol = 0), Z = chuqurlik,
**Z max = old tomon** (eshik va yashik fasadlari shu yerda — har modelda tekshirildi).
Ishonch: **o'qildi** = fayldagi raqam/nom; **xulosa** = raqamlardan chiqarilgan.

## 0. Qanday o'qildi (va nima tuzatildi)

- Har `.b3d` ichida 2 ta zlib oqimi: Bazis rasmi (256×256, BGR) va model (TLV daraxti, Lester bilan bir xil format).
- Lester uchun yozilgan o'qish skripti MODEST'da 3 joyda adashardi — tuzatildi:
  1. **8-tur maydon** ichida qo'shimcha qiymat bor (8 bayt kalit + tur bayti + o'sha turdagi qiymat). Eski skript
     shu joyda to'xtab, butun blokni tashlab ketardi (kichik garderobning asosiy bloki tushib qolgan edi).
  2. Shu maydonning **bo'sh qiymati** (kombinatsiyalangan shkafda).
  3. Detal **boshqa blok ichida** saqlanishi mumkin: kichik garderobning `дно`si oyoqchalar (`Бинго 2 см.`) blokida.
- Endi 15 faylning hammasi xatosiz o'qiladi. Har modelning detallar maydoni (m²) hisoblab chiqildi va Bazis smetasi
  bilan solishtirildi (4-bo'lim).
- Faylda asosiy modeldan keyin **boshqa nusxalar** ham saqlangan (oldingi Дуб сонома versiyalari, Lester detallari).
  Asosiy model = fayl nomidagi birinchi blok; ba'zan uning detallari blokdan keyin keladi (kichik garderobda polka
  va o'ng yon devor) — material va ramka bo'yicha ajratildi.
- Kromka qaysi qirrada ekanligi to'g'ridan-to'g'ri o'qildi (kontur segmenti raqami bo'yicha).

## 1. Modellar

Qisqartmalar: **KR** = `ЛДСП Кроношпан 4,57 Кашемир 16мм` (#5981 BS); **UFA** = `ЛДСП Кашемир 4.57 кв. УФА` (#01901);
**HDF** = `ХДФ Белый Апельсин(лист)5,796` (#05679), 3 mm. Kromka: KR modellarda hamma qirra `Кромка ПВХ Кашемир 19/1мм`
(1 mm); UFA modellarda `… 19/1 (Huali)` 1 mm va `… 19/04 (Huali)` 0,4 mm. O'lchamlar mm, "kesim" = Bazis kontur o'lchami.

| #   | Model (fayl)                            | Gabarit (E×B×Ch) | Plita | Tuzilishi (qisqa)                                                                   |
| --- | --------------------------------------- | ---------------- | ----- | ----------------------------------------------------------------------------------- |
| 01  | Стол MODEST 100x60x75                   | 1000×750×600     | KR    | usti 1000×600; 2 oyoq 550×729; ekran 918×350                                        |
| 02  | Стол MODEST 120x60x75                   | 1200×750×600     | KR    | usti 1200×600; 2 oyoq 550×729; ekran **1118×400**                                   |
| 03  | Стол MODEST 140x60x75                   | 1400×750×600     | KR    | usti 1400×600; 2 oyoq 550×729; ekran **1318×400**                                   |
| 04  | Стол MODEST 80х60х75                    | 800×750×600      | UFA   | usti 800×600; 2 oyoq 550×729; ekran 718×350                                         |
| 05  | Стол MODEST mini 100х46.5х75            | 1000×750×465     | KR    | usti 1000×465; 2 oyoq 415×729; ekran 918×350                                        |
| 06  | Стол MODEST mini 80х46.5х75             | 800×750×465      | UFA   | usti 800×465; 2 oyoq 415×729; ekran 718×350                                         |
| 07  | Стол Рабочий MODEST 1 120x60x75         | 1200×750×600     | KR    | stol + chapda **osma blok**: 1 yashik, ustida ochiq nisha 134 mm; ekran 1118×300    |
| 08  | Стол Рабочий MODEST 2 120x60x75         | 1200×750×600     | KR    | stol + chapda **poldan tumba**: pastda eshik (1 polka), ustida 1 yashik, nisha 134  |
| 09  | Тумба мобильная MODEST 2 40х45х52       | 400×520×450      | UFA   | 1 yashik + eshik (ichida 1 polka) — "Тумба 2.jpg"                                   |
| 10  | Тумба мобильная MODEST 3 40х45х52       | 400×520×450      | KR    | 3 yashik — "Тумба 1.jpg"                                                            |
| 11  | Шкаф Комбинированый MODEST 80x40x180    | 800×1800×400     | KR    | chap: 1 eshik, 2 qotirilgan polka, штанга; o'ng: ochiq, 4 polka                     |
| 12  | Шкаф гардеробный MODEST 55x35x180       | 550×1800×**400** | KR    | 1 eshik; pastda qotirilgan polka, tepada shlyapa polkasi — "Шкаф Гар 1.jpg"         |
| 13  | Шкаф гардеробный MODEST малый 55х35х140 | 550×1400×**400** | KR    | 1 eshik; 1 qotirilgan polka — "Шкаф Гар 2.jpg"                                      |
| 14  | Шкаф офисный MODEST 72x35x180           | 720×1800×350     | KR    | 2 eshik to'liq balandlikda; 1 qotirilgan + 3 olinadigan polka — "Шкаф Офис 1.jpg"   |
| 15  | Шкаф офисный MODEST малый 72х35х140     | 720×1400×350     | KR    | pastda 2 eshik (666); tepasi ochiq; 1 qotirilgan + 2 olinadigan — "Шкаф Офис 2.jpg" |

Kombinatsiyalangan shkafning JPG'i zipda yo'q — Bazis rasmi (`bazis-rasm/`) bor: o'ngda 4 ta polka ko'rinadi, faylga mos.

### 1.1 Stollar (01–06)

| Detal              | O'lcham (kesim)         | Joy                                                                      | Kromka           |
| ------------------ | ----------------------- | ------------------------------------------------------------------------ | ---------------- |
| столешница         | E × Ch (bitta 16 mm)    | Y 734..750, to'liq                                                       | 4 qirra 1 mm     |
| нога ×2            | (Ch − 50) × 729         | uchlardan **25 mm**, old/orqadan **25 mm**; Y 5..734                     | old, orqa, past  |
| царга              | (E − 82) × 350 yoki 400 | oyoqlar orasida, usti ostiga tegib; **orqa qirradan 224 mm** (mini: 110) | faqat past qirra |
| Подпятник белый ×4 | 5 mm                    | oyoq ostida, oyoq uchidan 52 mm                                          | —                |

- Biriktirish: faqat `Болт эксцентриковой стяжки` 102-02-03 (11 dona): oyoq↔usti 2, usti↔царга 3, oyoq↔царга 2.
- UFA stollarda (04, 06) oyoq pastki qirrasi va царга 0,4 mm, qolgani 1 mm.
- **Lester'dan farqi:** usti bitta 16 mm (Lester 1500: 16 + 16), oyoq bitta qatlam (Lester: 2 × 16), oyoq 25 mm
  ichkarida (Lester 5 mm), ekran bitta panel va **orqa tomonga yaqin** (Lester: 3 qatlamli, old tomonda).

### 1.2 Ish stollari (07, 08)

- **07 (MODEST 1):** chap oyoq bilan to'siq (`Stoyka` 334×300, X 409..425) orasida osma blok: `Dno` 368×334 (Y 434),
  ustidagi polka 368×334 (Y 584), yashik fasadi 396×162,5 (nakladnoy), quti 300×100, yo'naltiruvchi
  `Шариковые направляющие 300мм` #3062. Ustida ochiq nisha 134 mm. Ekran 1118×300.
- **08 (MODEST 2):** poldan turuvchi tumba: `Stoyka` 434×729, `Dno` 368×434, orqasi **16 mm LDSP** (`Shit` 368×713),
  olinadigan polka 368×414 (4× `Полкодержатель` KP003), eshik 397×441 (2× `Петля накладной`, artikulsiz), yashik
  fasadi 396×146, quti 400×95 — **300 mm yo'naltiruvchida** (quti uzunligi ≠ yo'naltiruvchi, 5-bo'lim). Ekran 734×300.
  6× Подпятник.

### 1.3 Tumbalar (09, 10)

| Detal        | O'lcham                                              | Joy / qoida                                                                         |
| ------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| tom, dno     | 400×450                                              | to'liq o'lchamda, yon devorlar ular **orasida**                                     |
| bok ×2       | 415×468                                              | chetdan 5 mm ichkarida; orqadan 15 mm, oldidan 20 mm qisqa                          |
| ekran (orqa) | 358×468, **16 mm LDSP**                              | yon devorlar orasida, orqa qirradan 16 mm                                           |
| fasadlar     | 09: yashik 387×155, eshik 387×304; 10: 3 × 386×152,3 | nakladnoy; fasad yuzasi tom/dno qirrasidan 4 mm orqada; orasi 3 mm (eshik↔yashik 4) |
| quti         | 09: 350×120; 10: 350×100                             | 13 mm/tomon; fasad pastidan **26 mm** yuqori; dno HDF fasad paziga 9 mm             |

- Oyoq: 4× `Бинго 2 см.` FN004 (20 mm). **G'ildirak yo'q**, nomi "мобильная" bo'lsa ham (renderda ham kichik
  qora oyoqchalar). 10-faylda bo'sh `Ножки ролики` 3016 bloki bor (ichida g'ildirak yo'q).
- Yo'naltiruvchi `Шариковые направляющие 350мм` #3063. 09: eshikda 2× `Петля накладной` (artikulsiz), o'ngdan ilinadi.
- Qulf yo'q (Lester tumbasida bor edi).

### 1.4 Shkaflar (11–15)

| Qoida            | Qiymat (o'qildi)                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Tom va dno       | to'liq E × Ch, kromka 4 qirra; yon devorlar ular **orasida**                                                                                |
| Yon devor        | uchlardan 2 mm ichkarida; 11, 14, 15 da **to'liq chuqurlik**; 12, 13 da oldidan 2 mm qisqa                                                  |
| Oyoq             | `Бинго 2 см.` FN004 (20 mm), 4 dona; 720–800 enli shkafda 5-chisi o'rtada; **sokol yo'q**                                                   |
| Orqa             | HDF 3 mm pazda: orqa qirradan **17,5–18 mm** (15: 8,5 mm), panelga 9 mm kiradi (12/13: 6–8 mm, paz operatsiyasi yozilmagan)                 |
| Eshik            | **vkladnoy**, yuzasi yon devor bilan tekis; tirqish 3 mm (11, 12, 14), 1,5 mm (13), 2 mm (15); tabaqalar orasi **4 mm**                     |
| Petlya           | `Петля горбатая с доводчиком` **FP001**: 1742 mm eshik → 4, 1345 → 3, 666 → 2; chetdan 80 mm (12, 13) yoki 100 mm (11, 14, 15)              |
| Polka            | **to'liq ichki enida** (yonidan bo'shliq yo'q); qotirilgan — ekssentrik `Стяжка (симм32) отступ 50`; olinadigan — `Полкодержатель ок` KP003 |
| Polka chekinishi | eshik ortida korpus oldidan 18 mm (eshikdan 2 mm); ochiq qismda 2 mm (11) yoki 18 mm (15)                                                   |
| Biriktirish      | dno ↔ yon: `Евровинт 6х50(шапкой)` KE00122334; tom ↔ yon: evrovint (11, 12, 14) yoki ekssentrik (13, 15)                                    |
| Dastak           | eshikda vertikal, ochiladigan qirradan 40 mm; Y 915 (13 da ham 925 — 1800 versiyadan qolgan)                                                |

- **11:** chap qism (ichki eni 496) — eshik 491×1742, 2 qotirilgan polka (Y 286, 1518), `Вешалка гардеробный 350 мм`
  FSH001 yuqori polka ostida; to'siq `Stoyka` 379,5×1748; o'ng qism (252 en) ochiq, 4 polka 252×377
  (Y 356, 692, 1056, 1420; 692 qotirilgan).
- **12:** eshik 508×1742, polka Y 286, shlyapa polkasi Y 1518 — **штанга yo'q** (5-bo'lim).
- **13:** eshik 511×1345, bitta polka Y 286.
- **14:** 2 eshik 337×1742; polkalar 684×311,5: Y 692 qotirilgan, 356 / 1053 / 1418 olinadigan.
- **15:** 2 eshik 340 / 336 × 666; polka Y 690 qotirilgan (eshik ustini yopadi), 356 va 1037 olinadigan.

## 2. Oila qoidalari (MODEST vs Lester)

| Qoida            | MODEST                                                 | Lester                                 |
| ---------------- | ------------------------------------------------------ | -------------------------------------- |
| Korpus           | tom va dno to'liq, yon devorlar orasida                | bir xil                                |
| Oyoq             | 20 mm Bingo (shkaf, tumba), 5 mm podpyatnik (stol)     | shkaf Bingo; tumba **55 mm g'ildirak** |
| Orqa             | HDF pazda, orqadan 17,5–18 mm                          | HDF pazda, 12 mm                       |
| Eshik            | vkladnoy; tabaqalar orasi 4 mm                         | vkladnoy; 3 mm                         |
| Olinadigan polka | to'liq ichki en                                        | ichki en − 2 mm                        |
| Yashik qutisi    | fasad pastidan 26 mm yuqori; balandligi 95 / 100 / 120 | 14 mm; doim 120                        |
| Kromka           | KR: hamma qirra 1 mm (Кашемир)                         | 1 mm + 0,4 mm aralash                  |
| Stol usti / oyoq | bitta 16 mm / bitta 16 mm, 25 mm ichkarida             | 16 + 16 / 2 × 16, 5 mm ichkarida       |
| Stol ekrani      | bitta panel, orqaga yaqin                              | 3 qatlamli, old tomonda                |

## 3. Materiallar va furnitura (o'qildi)

- **Plita:** KR #5981 (12 modelda), UFA #01901 (04, 06, 09), HDF #05679. **Дуб сонома** asosiy modellarda yo'q —
  faqat eski nusxalarda (`ЛДСП дуб сонома 4.57 кв. УФА` #4786).
- **Kromka:** `Кромка ПВХ Кашемир 19/1мм`; `Кромка ПВХ Кашемир 19/1 (Huali Central Asia)`; `… 19/04 (Huali …)` — eni 19.
- **Petlya:** `Петля горбатая с доводчиком` FP001 (vkladnoy, dovodchikli); `Петля накладной` (artikulsiz, 08, 09).
  **Brend nomi hech qayerda yo'q** (Samet, Blum, Boyard yozilmagan).
- **Yo'naltiruvchi:** `Шариковые направляющие` 300 мм #3062, 350 мм #3063 (sharikli, brendsiz).
- **Dastak:** `ручка рим` (artikul va uzunlik yo'q) — 07–11, 14, 15; `Ручка рим 160мм` FR014 — 12, 13.
- **Boshqa:** `Бинго 2 см.` FN004, `Подпятник белый`, `Полкодержатель ок` KP003, `Вешалка гардеробный 350 мм.` FSH001,
  `Болт эксцентриковой стяжки` 102-02-03, `Эксцентрик` 77, `Евровинт 6х50(шапкой)` KE00122334, шкант 8×40 / 30×8.

## 4. Bazis smetasi — eskirgan

| Fayl | Smetadagi plita | Smeta m² | Detallardan m²               |
| ---- | --------------- | -------- | ---------------------------- |
| 01   | дуб сонома      | 1,5756   | 1,7232                       |
| 02   | дуб сонома      | 1,7356   | 1,9691                       |
| 03   | дуб сонома      | 1,8956   | 2,1691                       |
| 04   | дуб сонома      | 1,4156   | 1,5332                       |
| 05   | дуб сонома      | 1,2462   | 1,3914                       |
| 06   | дуб сонома      | 1,1132   | 1,2284                       |
| 07   | дуб сонома      | 2,3445   | 2,3540                       |
| 08   | дуб сонома      | 3,0174   | 3,1205                       |
| 09   | дуб сонома      | 1,4966   | 1,3516                       |
| 10   | дуб сонома      | 1,3803   | 1,3788                       |
| 11   | **KR Кашемир**  | 4,2898   | 4,2957 (HDF 1,3810 = 1,3810) |
| 12   | дуб сонома      | 2,8246   | 3,0864                       |
| 13   | дуб сонома      | 2,0103   | 2,3853                       |
| 14   | дуб сонома      | 3,8039   | 3,7540                       |
| 15   | дуб сонома      | 2,5660   | 2,5555                       |

Faqat 11-faylning smetasi modelga mos. Qolganlari Сонома versiyasi uchun hisoblangan va Kashemirga qayta bo'yalgandan
keyin yangilanmagan. Narx smetadan emas, detallardan hisoblanadi (LDSP 111 250 / m², HDF 60 000 / m² — smetadagi narx).

## 5. Aniqlashtirish kerak (texnolog / founder)

1. **Qaysi Kashemir?** 12 modelda Кроношпан #5981, 3 modelda (04, 06, 09) УФА #01901. Bitta plita bo'ladimi?
2. **Дуб сонома** — o'sha konstruksiya, faqat dekor almashadimi? (Fayllardagi eski Сонома nusxalari boshqacha:
   stol oyog'i 596×720, 2 mm ichkarida, 14 mm oyoqchada; garderob 350 chuqur, 1860 baland; ofis shkafi nakladnoy eshikli.)
3. **Garderob chuqurligi:** nomi "55x35" — model 400 mm chuqur. Qaysi to'g'ri?
4. **Garderob 12 da штанга yo'q** (shlyapa polkasi bor, ostida 1216 mm bo'sh). `Вешалка 350 мм` FSH001 qo'shilsinmi?
5. **"Мобильная" tumba** 20 mm oyoqchada, g'ildiraksiz. Shundaymi?
6. **Dastak:** `ручка рим` uzunligi yozilmagan. Hamma modelga `Ручка рим 160мм` FR014mi?
7. **Petlya va yo'naltiruvchi Samet:** FP001 (vkladnoy, dovodchik) → qaysi Samet modeli; tumba eshigidagi nakladnoy
   petlya → qaysi; sharikli 300 / 350 mm → Camet SO Class (ball)mi?
8. **08 yashigi:** quti 400 mm, yo'naltiruvchi 300 mm — 400 mm yo'naltiruvchi bo'lishi kerakmi?
9. **Polkalar soni:** 12, 13 dagi `Группа сьемных полок` (parametrik guruh) faylda bo'sh — olinadigan polka yo'q deb
   hisoblaymizmi?
10. **Kichik nosimmetrikliklar** (o'qilganidek): 09 fasadlari chapdan 1, o'ngdan 2 mm; 15 eshiklari 340 / 336;
    11 eshik tirqishi chapda 3, to'siqda 2 mm. Shunday qoldirilsinmi?

## 6. Founder qarorlari (2026-12-01)

- **Plita — faylda qanday bo'lsa:** 12 model Кроношпан #5981, 3 model (stol 80, mini stol 80, tumba MODEST 2)
  УФА #01901. Adminda ikkalasi yoqiladi.
- **Дуб сонома:** texnolog alohida Bazis fayllarini beradi; ungacha MODEST faqat Kashemirda.
- **Garderobga штанга qo'shiladi:** `Вешалка гардеробный 350 мм.` FSH001, shlyapa polkasi ostida (11-dagidek).
- **Tumba — faylda qanday bo'lsa:** 20 mm `Бинго` oyoqcha, g'ildiraksiz.
- **Konstruksiya o'zgarmaydi.** Bir modelning variantlari faqat o'lcham bilan farq qilsa, mijoz o'lchamni shu
  variantlardan tanlaydi; har o'lchamning detallari o'z Bazis faylidan (oraliq o'lcham yo'q).
- Qolgan savollar (3, 6, 7, 8, 9, 10) — hozircha **faylda qanday bo'lsa**; petlya / yo'naltiruvchi Samet katalogidagi
  mos turiga ulanadi (ADR-022: vkladnoy → Samet Master 18 mm, nakladnoy → Master 0 mm; sharikli → Camet SO Class).

### Modellar (konstruksiya bo'yicha guruh)

| Mahsulot | Model                            | O'lchamlar (fayllar)                                                                |
| -------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| Stol     | Stol MODEST                      | 80 / 100 / 120 / 140 × 60 × 75 (04, 01, 02, 03); mini 80 / 100 × 46,5 × 75 (06, 05) |
| Stol     | Ish stoli MODEST 1 (osma yashik) | 120 × 60 × 75 (07)                                                                  |
| Stol     | Ish stoli MODEST 2 (tumbali)     | 120 × 60 × 75 (08)                                                                  |
| Tumba    | Tumba MODEST 3 (3 yashik)        | 40 × 45 × 52 (10)                                                                   |
| Tumba    | Tumba MODEST 2 (yashik + eshik)  | 40 × 45 × 52 (09)                                                                   |
| Shkaf    | Garderob MODEST                  | 55 × 40 × 180, 55 × 40 × 140 (12, 13)                                               |
| Shkaf    | Ofis shkafi MODEST (2 eshik)     | 72 × 35 × 180 (14)                                                                  |
| Shkaf    | Ofis shkafi MODEST, ochiq tepa   | 72 × 35 × 140 (15) — eshiklari past, konstruksiyasi 14 dan boshqa                   |
| Shkaf    | Kombinatsiyalangan shkaf MODEST  | 80 × 40 × 180 (11)                                                                  |
