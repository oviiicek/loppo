# KŠEFT

**Vraní Brod – město, kde se krade slušně.** Mobilní hra viděná shora: chodíš po městě, půjčuješ si auta (bez ptaní), bereš kšefty od místních existencí, ujíždíš policajtům a hledáš zlaté trpaslíky. Vlastní engine ve WebGL2, žádné knihovny.

## Stažení na Android

[**kseft.apk**](https://github.com/oviiicek/loppo/releases/download/kseft/kseft.apk) – otevři v mobilu, stáhni a nainstaluj (Android se zeptá, jestli smí instalovat z prohlížeče).

Sestaví se sám po každé změně ve větvi `kseft` (záložka Actions).

Další verze už si appka stáhne sama: po spuštění se zeptá GitHubu, jestli není venku novější, a když je, objeví se v hlavním menu tlačítko AKTUALIZOVAT. Poprvé Android chce povolit instalaci z KŠEFTU, pak se jen zeptá (od Androidu 12 většinou ani to ne) a appku při tom zavře. Uložená hra zůstane. Kdyby to nevyšlo, nabídne tlačítko stažení v prohlížeči. Nic o hráči se neposílá a bez internetu se hraje dál. V prohlížeči tohle není. Kód: `android/java/cz/kseft/app/Updates.java` a `src/ui/updates.ts`.

Postup a nastavení si appka pamatuje sama a hned (`android/java/cz/kseft/app/Progress.java`): kdo ji po úkolu rovnou zahodí, o nic nepřijde, a kdo má v Androidu zapnuté zálohy, přenese si postup i na nový telefon. Když Android hře na pozadí sebere paměť, appka nespadne, načte ji znovu a v menu čeká POKRAČOVAT. V prohlížeči je postup jen v `localStorage`.

## Ovládání

| | Mobil | Počítač |
|---|---|---|
| Chůze | páčka vlevo | WASD / šipky |
| Běh | drž BĚH | Shift |
| Prd (po kebabu) | PRD | G |
| Řízení | šipky vlevo, plyn a brzda vpravo | WASD / šipky |
| Ruční brzda | tlačítko | mezerník |
| Nastoupit / vystoupit | tlačítko | E |
| Útok / střelba | tlačítko | X |
| Zaměřit člověka | klepni na něj | klik |
| Vybrat zbraň | lišta nahoře, v autě vedle RÁDIA | 1–7, Q |
| Klakson / rádio | tlačítka | H / R |

## Co ve hře je

- 8 úkolů příběhu, od nákupu pro babku po Velký kšeft
- poslední jízda strejdy Lojzy (rakev na střeše, pozor do zatáček)
- policie s hvězdičkami (od tří hvězd střílí a najíždí do tebe), lakovna, špitál, služebna; jeden průšvih přidá nejvýš jednu hvězdičku
- co provedeš, zůstane v okolí: když to viděl jen kolemjdoucí, hvězdička bliká a na radaru i na velké mapě je kolem toho místa kruh. Za chvíli tam přijedou policajti a hledají tě. Kdo je do té doby z kruhu pryč, má klid
- zbraně: pěsti, vánoční kapr, lopata po hrobníkovi, barvička, dědova pistole, samopal, myslivecká dvojka, slivovice a silvestrovská rachejtle
- Železářství U Reza (na mapě „Zbraně“) prodává, něco se taky válí po městě
- neprůstřelná vesta (u Reza, nebo ji „vypůjčit“ strážníkům před služebnou)
- výkup krtků na zahrádkách na západním kraji (na mapě „Krtci“): 45 vteřin je mlátíš po hlavě za dvacku kus, za 10, 20 a 30 v jednom kole jsou odměny; v červené helmě je soused
- kebab ve všech kebabárnách (na mapě zelené K): léčí a po něm umíš prdem sejmout policajty; první je zdarma
- když tě honí policie, zmiz jim z očí za roh: pak už tě jen hledají v kruhu kolem místa, kde tě viděli naposled, a stačí z něj utéct nebo se v něm schovat
- strážníka, co tě dohání, jde oslovit a uplatit: po INTERAKCI se zastaví a čeká, hvězdička stojí tisícovku (kolegové ale běží dál)
- klepnutím si člověka zaměříš a Tonda na něj míří tím, co drží, i když jde jinam: buď do něj, nebo se ho zeptej (na práci, na trpaslíka, na drobný…)
- náměstí s trhem, pomníkem NEZNÁMÉMU ŘIDIČI, hlídaným parkovištěm a taxíky, které si můžeš vzít
- hejna holubů na náměstí, u kostela, u nádraží a v parku: chodce nechají projít, ale když se k nim rozeběhneš, vletíš do nich autem, vystřelíš, zatroubíš nebo si prdneš, zvednou se všichni naráz a občas ti to některý vrátí shora
- lidi se na ulici zastavují a kecají spolu moravsky a brněnsky, u hospody a u nádraží sedí bezďák, co nemá chálku
- český dabing postav, vypravěče a rádia (dá se vypnout v menu)
- 9 druhů aut, tramvaj, vlak, chodci s názorem
- dveře u aut se opravdu otvírají: v klidu je za sebou Tonda zabouchne, když spěchá, zůstanou dokořán, dokud se autem zase neodjede. Koho z auta vyhodíš, vyletí jimi ven
- tři rádia v autě po šesti vlastních sprostých písničkách (18+), titulky a zprávami o tobě
- 12 zlatých trpaslíků
- na Silvestra a na Nový rok (podle data v mobilu) ohňostroj nad náměstím, o půlnoci salva a lidi, co slaví nebo mají kocovinu
- postup se ukládá sám

## Vývoj

```sh
npm install
./build.sh          # dist/kseft.html, vedle ní dist/radio/ (písničky) a dist/voice/ (hlasy), dist/app/ (instalovatelný web) a dist/assets/ (obsah APK)
./android/build.sh  # dist/assets/ -> dist/kseft.apk (potřebuje ANDROID_HOME)
python3 test/story.py   # projde celý příběh v headless Chrome
python3 test/arms.py    # zbraně, obchod, zaměřování a otázky
python3 test/street.py  # ulice: jeden hlas naráz, rozhovory, bezďák
python3 test/holubi.py  # holubi: kde sedí, co je zvedne a co ne, kam si sednou, noc, nová hra
python3 test/radio.py   # rádio v autě a seznam písniček
python3 test/update.py  # nabídka nové verze v menu (appku hraje náhražka)
python3 test/postup.py  # postup a nastavení: v appce, v localStorage, stará uložená hra, rozbitá appka
python3 test/nahravky.py  # nahrávky v appce jako obyčejné soubory, asi 2 minuty
```

Ke stránce `dist/kseft.html` patří složky `radio/` a `voice/`: kam ji nahraješ, tam musí ležet vedle ní. Bez nich se hraje taky, jen bez hlasů a písniček. `dist/app/` a APK už je v sobě mají.

V APK (`dist/assets/`) je stejná stránka a každá replika i písnička leží vedle ní jako obyčejné mp3. Appka je podává na adrese `https://appassets.androidplatform.net/`, která na internetu nikam nevede, a hra si řekne jen o tu, která má zrovna zaznít. V prohlížeči zůstávají zabalené ve skriptech, protože `fetch()` ze složky na disku nefunguje.

## Dabing

Všechny repliky jsou v `src/game/dialogue.ts`, u každé je nálada (bolest, strach, naštvání…). Po jejich změně spusť `node tools/lines.ts` a pošli `voice/lines.json` do větve: GitHub Actions namluví, co chybí (`tools/hlasy.py`), zkontroluje to rozpoznávačem řeči a nahrávky uloží do `voice/clips`. Kdo má jaký hlas, je v `voice/cast.json` a `voice/refs` (smaž `voice/refs/<postava>.npy`, ať se obsadí znovu).

Hlasy jsou **syntetické**. Každá postava má předlohu z hotových hlasů modelu [XTTS-v2](https://huggingface.co/coqui/XTTS-v2) (u některých postaršenou nebo zhrubenou) a repliky podle ní mluví [ZONOS3-Mini](https://github.com/Zyphra/ZONOS3-Mini) (Zyphra, licence Apache 2.0). Nikdo tyhle repliky nenamluvil a nikoho známého nenapodobují. Pozor: XTTS-v2 má licenci [CPML](https://coqui.ai/cpml), takže **hlasy se nesmí použít komerčně** (hru zdarma ano, prodávat ne).

## Rádio

Texty a nálady písniček jsou v `radio/songs.json` (jsou fakt sprosté, 18+). Po jejich změně je GitHub Actions nazpívá umělou inteligencí ([ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5), licence MIT), vybere lepší pokus, změří, kdy se co zpívá, a uloží je do `radio/songs` (`tools/radio.py`).

`src/world` staví město, `src/game` je hra a úkoly, `src/gfx` vykreslování, `src/ui` ovládání a HUD.

Klíč `android/sideload.keystore` (heslo `android`) je schválně v repozitáři: slouží jen k tomu, aby nová verze šla nainstalovat přes starou a nepřišlo se o uloženou hru. Do Google Play se nehodí.
