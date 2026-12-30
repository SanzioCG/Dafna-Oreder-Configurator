# KP uchun fotoreal rasm (ADR-047)

Konfigurator modelidan (o'lcham, detal, kromka saytdagidek) fotoreal rasm chiqaradi. Saytga
ulanmagan: alohida, qo'lda yoki boshqa dastur ishga tushiradi.

## O'rnatish

Node ≥ 20 (`pnpm install` ildizda) va Python 3.13:

    python -m venv .venv
    .venv/bin/pip install -r requirements.txt        # Windows: .venv\Scripts\pip

Videokarta bo'lsa, o'zi ishlatadi; bo'lmasa protsessorda chiqaradi.

## Ishlatish

    python render.py examples/ofis.json              # rasm out/ papkasiga tushadi
    python render.py examples/ofis.json --draft      # kichik va tez, joylashuvni ko'rish uchun
    python render.py --check                         # textures/ dagi rasmlarni tekshiradi

`--textures` va `--out` bilan boshqa papka ko'rsatiladi. Xuddi shu buyurtma va teksturalar bilan
ikkinchi marta so'ralsa, tayyor rasm qaytadi.

## Teksturalar

Rasmni `textures/` papkasiga soling. Nomi: `<nomi> <eni>x<bo'yi> [yuzasi].jpg`, o'lcham mm'da.

    Orex Karini 1142x1309.jpg          rasm plitaning 1142 x 1309 mm qismi
    Antratsit 600x600 yaltiroq.jpg     yuzasi: mat | relyef (aytilmasa shu) | yaltiroq

Yog'och tolasi rasmda tik tursin, chetlari choksiz ulansin, yorug'lik tekis bo'lsin, 1 mm ga
kamida 1,2 piksel to'g'ri kelsin. `--check` shularni tekshiradi.

Papkada shu nomli rasm bo'lmasa, rangning /manager'da yuklangan surati olinadi, konfiguratordagi 3D bilan bir xil
(`studio/site.py`, nusxasi `site/` papkasida). /manager'da qo'shilgan yangi plitalar ham shunday, qayta joylash shart emas.
Surati hech qayerda yo'q rang o'z tekis rangi bilan chiqadi.

## Buyurtma fayli

| So'z                | Ma'nosi                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `scene`             | `dafna`, `oq-fon` (studiya, 1–8 mebel), `ofis` (1 stol + shkaflar), `kabinet` (1–2 stol), `resepshn` |
| `items`             | `model`, `params` (konfiguratordagi o'lchamlar), `material`, `front`                                 |
| `material`, `front` | hammasiga: tekstura nomi yoki katalogdagi material kodi                                              |
| `reception`         | resepshn stoli: `width` (mm), `front`, `body`, `logo`                                                |
| `size`              | rasm piksellari, masalan `[1600, 1200]`                                                              |

`material` yozilmasa, modelning katalogdagi rangi qoladi. Resepshn stoli katalog modeli emas, namuna.

Studiya sahnalarida yana: `turn` mebel necha gradus burilgani (-180…180, odatda -30), `height` kamera necha
gradus yuqoridan qaragani (0…60, odatda 13.5), `doors` eshiklar: `closed`, `open`, `hidden`.

Studiya rasmi yonida o'sha rasmning fonsiz va soyasiz PNG'si ham chiqadi (`…-fonsiz.png`): sahifada «Fonsiz PNG» tugmasi.
Xona sahnalarida yo'q: u yerda mebelni jihozlar to'sib turadi.

B2B mebeli (`b2b-…`) tannarx hisobidagi (`/b2b`) mebelning o'zi: detallari `buildB2b`dan keladi. Ichi `build`da
yoziladi: `sections` (`shelves`, `drawers`, `rail`), `doors` (`none`, `full`, `lower`), `drawers`, `castors`, `panels`.
Stol ustining rangi alohida bo'lsa, `top`.

## Bulut: xodimlar sahifasi

`cloud/` dvigatelga sahifa qo'shadi: xodim parol bilan kiradi, sahna, mebel, o'lcham va rangni tanlaydi,
rasm tayyor bo'lgach yuklab oladi. Studiya sahnasida mebelni 3D ko'rinishda (`cloud/spin.js`) sichqoncha bilan
aylantiradi, eshiklarni ochadi yoki yashiradi: rasm shu holatda chiqadi. Teksturalar va katalogda yo'q mebelning 3D modeli (GLB) ham shu yerda qo'shiladi. Studiya
rasmlari bitta setupda: burchak, obyektiv, yorug'lik bir xil. Server faqat ishlaganda pul oladi.

    pip install modal && modal setup                          # bir marta, brauzerda tasdiqlanadi
    node geometry.mjs --bundle cloud/dist/geometry.mjs        # katalog yoki model o'zgarsa, yana
    modal deploy cloud/modal_app.py

Parol modal.com'dagi `custom-secret` secret'ida, `PASSWORD` nomi bilan turadi; almashtirilsa, qayta deploy
qilinadi va hamma qaytadan kiradi. Kompyuterda sinash: `python cloud/local.py <parol>` (fastapi, uvicorn).

Saytning B2B sahifasi (`/b2b`) rasmni shu serverdan parolsiz, 1 soatlik chipta bilan so'raydi: chiptani saytning o'zi
beradi, server uni saytdan so'rab tekshiradi (ADR-048). Chipta faqat rasm buyurtma qiladi va o'shani oladi. Boshqa manzildagi
sayt bilan sinash uchun `DAFNA_B2B_SITE`.

Videokarta sinovi (sahifaga tegmaydi): `modal run cloud/gpu_sinov.py`, har bir karta uchun soniya va narxni aytadi.

## Ichi

`geometry.tsx` saytning 3D'sidan geometriyani oladi · `studio/furniture.py` mebel ·
`apps/web/src/b2b/picture.ts` B2B mebeli (tannarx detallaridan) ·
`studio/materials.py` material · `studio/rooms.py` sahnalar · `studio/props.py` jihozlar (o'zimizniki) ·
`studio/photos.py` va `studio/check.py` tekstura nomi va tekshiruvi ·
`studio/site.py` saytdagi katalog va rang suratlari. `assets/floor.jpg` faqat polga, `assets/studio.exr`
(CC0, npm `@pmndrs/assets`) `dafna` studiyasining yorug'ligiga ishlatiladi.
