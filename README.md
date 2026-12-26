# KŠEFT

**Vraní Brod – město, kde se krade slušně.** Mobilní hra viděná shora: chodíš po městě, půjčuješ si auta (bez ptaní), bereš kšefty od místních existencí, ujíždíš policajtům a hledáš zlaté trpaslíky. Vlastní engine ve WebGL2, žádné knihovny.

## Stažení na Android

[**kseft.apk**](https://github.com/oviiicek/loppo/releases/download/kseft/kseft.apk) – otevři v mobilu, stáhni a nainstaluj (Android se zeptá, jestli smí instalovat z prohlížeče).

Sestaví se sám po každé změně ve větvi `kseft` (záložka Actions).

## Ovládání

| | Mobil | Počítač |
|---|---|---|
| Chůze | páčka vlevo | WASD / šipky |
| Řízení | šipky vlevo, plyn a brzda vpravo | WASD / šipky |
| Ruční brzda | tlačítko | mezerník |
| Nastoupit / vystoupit | tlačítko | E |
| Útok / střelba | tlačítko | X |
| Zaměřit člověka | klepni na něj | klik |
| Vybrat zbraň | ikona nad tlačítkem | Q |
| Klakson / rádio | tlačítka | H / R |

## Co ve hře je

- 8 úkolů příběhu, od nákupu pro babku po Velký kšeft
- poslední jízda strejdy Lojzy (rakev na střeše, pozor do zatáček)
- policie s hvězdičkami (od tří hvězd střílí), lakovna, špitál, služebna
- zbraně: pěsti, vánoční kapr, lopata po hrobníkovi, barvička, dědova pistole, samopal, myslivecká dvojka, slivovice a silvestrovská rachejtle
- Železářství U Reza (na mapě „Zbraně“) prodává, něco se taky válí po městě
- klepnutím si člověka zaměříš: buď do něj, nebo se ho zeptej (na práci, na trpaslíka, na drobný…)
- český dabing postav, vypravěče a rádia (dá se vypnout v menu)
- 9 druhů aut, tramvaj, vlak, chodci s názorem, rádio se zprávami o tobě
- 12 zlatých trpaslíků
- postup se ukládá sám

## Vývoj

```sh
npm install
./build.sh          # dist/kseft.html (jeden soubor) a dist/app/ (instalovatelný web)
./android/build.sh  # dist/kseft.apk (potřebuje ANDROID_HOME)
python3 test/story.py   # projde celý příběh v headless Chrome
python3 test/arms.py    # zbraně, obchod, zaměřování a otázky
```

## Dabing

Všechny repliky jsou v `src/game/dialogue.ts`. Po jejich změně spusť `node tools/lines.ts` a pošli `voice/lines.json` do větve: GitHub Actions namluví, co chybí (`tools/dabing.py`), zkontroluje to rozpoznávačem řeči a nahrávky uloží do `voice/clips`.

Hlasy jsou **syntetické**, vytvořené modelem [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) (Supertone, licence OpenRAIL-M). Žádný skutečný člověk je nenamluvil a nikoho nenapodobují.

`src/world` staví město, `src/game` je hra a úkoly, `src/gfx` vykreslování, `src/ui` ovládání a HUD.

Klíč `android/sideload.keystore` (heslo `android`) je schválně v repozitáři: slouží jen k tomu, aby nová verze šla nainstalovat přes starou a nepřišlo se o uloženou hru. Do Google Play se nehodí.
