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

- 12 úkolů příběhu, od nákupu pro babku po Velký kšeft
- poslední jízda strejdy Lojzy (rakev na střeše, pozor do zatáček)
- Prase zdrhlo: honička traktorem v Dolních Prdelicích, na sousedy s nožem platí klakson; prase skončí u řezníka, nebo u babky ve vaně
- Hasičský bál: hasičák plný piva a Kocourkova hořící stodola, kterou se vyplatí nezachránit
- Ťuk, ťuk: exekutorovy samolepky na starostův majetek i na starostu
- Zájezd s hrncema: osm babek na střeše náklaďáku, v zatáčkách vypadávají a dají se nabrat zpátky
- hrob s výhledem na hřbitově (25 000 Kč): skrýš před policií a místo na přespání
- policie s hvězdičkami (od tří hvězd střílí), lakovna, špitál, služebna
- zbraně: pěsti, vánoční kapr, lopata po hrobníkovi, barvička, dědova pistole, samopal, myslivecká dvojka, slivovice a silvestrovská rachejtle
- Železářství U Reza (na mapě „Zbraně“) prodává, něco se taky válí po městě
- klepnutím si člověka zaměříš: buď do něj, nebo se ho zeptej (na práci, na trpaslíka, na drobný…)
- lidi se na ulici zastavují a kecají spolu moravsky a brněnsky, u hospody a u nádraží sedí bezďák, co nemá chálku
- český dabing postav, vypravěče a rádia (dá se vypnout v menu)
- 9 druhů aut, tramvaj, vlak, chodci s názorem
- rádio v autě s vlastními sprostými písničkami (18+), titulky a zprávami o tobě
- 12 zlatých trpaslíků
- postup se ukládá sám

## Vývoj

```sh
npm install
./build.sh          # dist/kseft.html (jeden soubor) a dist/app/ (instalovatelný web)
./android/build.sh  # dist/kseft.apk (potřebuje ANDROID_HOME)
python3 test/story.py   # projde celý příběh v headless Chrome
python3 test/jobs.py    # prase, stodola, samolepky, zájezd a hrob, včetně druhých konců
python3 test/arms.py    # zbraně, obchod, zaměřování a otázky
python3 test/street.py  # ulice: jeden hlas naráz, rozhovory, bezďák
python3 test/radio.py   # rádio v autě a seznam písniček

# stránka, kde jdou vybrané úkoly spustit rovnou z menu (postup se neukládá)
KSEFT_TRIAL=prase,bal,exekutor,zajezd,hrob ./build.sh
```

## Dabing

Všechny repliky jsou v `src/game/dialogue.ts`, u každé je nálada (bolest, strach, naštvání…). Po jejich změně spusť `node tools/lines.ts` a pošli `voice/lines.json` do větve: GitHub Actions namluví, co chybí (`tools/hlasy.py`), zkontroluje to rozpoznávačem řeči a nahrávky uloží do `voice/clips`. Kdo má jaký hlas, je v `voice/cast.json` a `voice/refs` (smaž `voice/refs/<postava>.npy`, ať se obsadí znovu).

Hlasy jsou **syntetické**. Každá postava má předlohu z hotových hlasů modelu [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) (u některých postaršenou nebo zhrubenou) a repliky podle ní mluví [ZONOS3-Mini](https://github.com/Zyphra/ZONOS3-Mini) (Zyphra, licence Apache 2.0). Nikdo tyhle repliky nenamluvil a nikoho známého nenapodobují. Pozor: XTTS-v2 má licenci [CPML](https://coqui.ai/cpml), takže **hlasy se nesmí použít komerčně** (hru zdarma ano, prodávat ne).

## Rádio

Texty a nálady písniček jsou v `radio/songs.json` (jsou fakt sprosté, 18+). Po jejich změně je GitHub Actions nazpívá umělou inteligencí ([ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5), licence MIT), vybere lepší pokus, změří, kdy se co zpívá, a uloží je do `radio/songs` (`tools/radio.py`).

`src/world` staví město, `src/game` je hra a úkoly, `src/gfx` vykreslování, `src/ui` ovládání a HUD.

Klíč `android/sideload.keystore` (heslo `android`) je schválně v repozitáři: slouží jen k tomu, aby nová verze šla nainstalovat přes starou a nepřišlo se o uloženou hru. Do Google Play se nehodí.
