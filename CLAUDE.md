# KŠEFT

Mobilní hra viděná shora: sprostá černá komedie ve stylu GTA 2 z vymyšleného města Vraní Brod a dědiny Dolní Prdelice. TypeScript, vlastní engine ve WebGL2, žádné knihovny a žádné obrázky ani modely ze souborů, všechno kreslí kód. Ovládání, dabing a rádio popisuje `README.md`.

S majitelem hry mluv česky a krátce, čte to na mobilu.

## Parta agentů

Definice jsou v `.claude/agents/`, fronta práce a deník směn v `UKOLY.md`.

| Agent | Co dělá | Kde je doma |
|---|---|---|
| `sef` | vede směnu: vybere práci, najme ostatní, vydá hru | `UKOLY.md` |
| `scenarista` | dialogy, hlášky, vtipy, zprávy | `src/game/dialogue.ts` |
| `reziser` | úkoly příběhu | `src/game/missions.ts` a co k němu patří |
| `programator` | mechaniky, auta, zbraně, policie, ovládání, opravy, plynulost | `src/game/`, `src/entities/`, `src/main.ts` |
| `grafik` | scény a hlavy v pixelech, modely, efekty, tlačítka | `src/ui/`, `src/gfx/`, `src/index.html` |
| `stavitel` | město a dědina | `src/world/` |
| `zvukar` | zvuky, rádio, dabing | `src/audio/`, `radio/`, `voice/` |
| `tester` | projde hru robotem, vyfotí ji, najde chyby | `test/` |
| `kritik` | hodnotí hru očima hráče | nic nemění |

- „Pusť agenty“, „pusť směnu“ → jeď podle `.claude/agents/sef.md`.
- „Pošli grafika, ať…“ → najmi jen jeho.
- „Přidej agentům…“ → napiš to do Fronty v `UKOLY.md`.
- Když typ agenta není v nabídce (v běžném chatu se definice z repozitáře nenačtou), najmi agenta `general-purpose` a zadání začni větou: „Přečti si CLAUDE.md a .claude/agents/JMENO.md a řiď se tím.“
- Souběžně pouštěj jen agenty, kteří nesahají na stejné soubory.

## Sestavení a testy

```sh
./build.sh                 # typy a dist/kseft.html, vedle ní dist/radio a dist/voice, a dist/assets pro APK, asi 2 s
python3 test/story.py      # robot projde celý příběh
python3 test/arms.py       # zbraně, obchod, zaměřování, rozhovory
python3 test/street.py     # ulice: jeden hlas naráz, rozhovory, bezďák
python3 test/radio.py      # rádio, asi půl minuty
python3 test/chase.py      # útěk před policií, honička na náměstí, vesta, kebab, kdo může za výbuch
python3 test/silvestr.py   # 31. 12. a 1. 1.: ohňostroj, hlášky, půlnoc
python3 test/krtci.py      # výkup krtků: kolo, soused, prd, výbuch, rekord a odměny
python3 test/holubi.py     # holubi: kde sedí, co je zvedne a co ne, kam si sednou, peří, zásah shora, noc, nová hra
python3 test/voice.py      # dabing: balíky vedle stránky, pozdní i chybějící hlas
python3 test/kresleni.py   # kreslí se jen to, co je vidět; strop na vrcholy a volání
python3 test/update.py     # nabídka nové verze v menu appky
python3 test/postup.py     # postup a nastavení: appka, localStorage, stará uložená hra
python3 test/nahravky.py   # nahrávky v appce jako obyčejné soubory, asi 2 minuty
python3 test/foto.py hospoda scene:pub:franta 236,244 --cas 22:30   # fotky ze hry
```

- Testy hrají `dist/kseft.html`, takže před nimi vždycky `./build.sh`.
- Písničky a hlasy nejsou ve stránce, ale vedle ní v `dist/radio/` a `dist/voice/`. Kdo hru někam nahrává, musí vzít i tyhle dvě složky. Se stránkou to smí být nejvýš 40 souborů, malé hlasy proto sdílejí jeden (`CASTS` v `tools/pack.py`).
- Do APK jde `dist/assets/`: každá nahrávka je tam obyčejné mp3 a čte se, až když má zaznít. Kde nahrávky leží, ví jen `src/audio/shelf.ts`, a že je hra v appce, pozná podle `data-files` u `<script id="voices">`. Písnička se v appce rozbaluje po deseti vteřinách (`src/audio/reel.ts`), protože celá zabere 38 MB a hru při startu zasekne.
- Čti výpis, ne návratový kód: některé testy skončí nulou, i když napíšou `FAIL`.
- Testy mají datum připíchnuté na 15. 12. 2026. Jiný den: `run(t, date='2026-12-31')`.
- `GPU stall due to ReadPixels` a `404 (File not found)` jsou neškodné.
- Fotky padají do `/tmp/shots`. Po změně vzhledu se na ně podívej, zelený test nestačí.

## Co z kódu nepoznáš

- **Uložená hra** (`kseft.save`): id úkolů a zbraní a pořadí trpaslíků se nikdy nemění, jen se přidává na konec. Nové položky čti tak, aby stará uložená hra nespadla.
- Hra i nastavení (`kseft.settings`) se čtou a ukládají jen přes `src/core/store.ts`. V appce platí to, co drží appka (`window.kseftProgress`, `Progress.java`), `localStorage` je druhá kopie a v prohlížeči jediná. Položky `done` a `quality` v nich musí zůstat, podle nich se pozná platná kopie.
- **Mluvená replika = nahrávka.** Klíč nahrávky je přesný text i postava, takže i změněná čárka znamená namluvit znovu. Po změně textů spusť `node tools/lines.ts`.
- **Hlasy dělá robot** (GitHub Actions) po pushi změněného `voice/lines.json` do `kseft`. Trvá mu to 10 až 40 minut a nahrávky si commitne sám. Než je hotový, hláška je ve hře jen jako text.
- **APK** se sestaví po každém pushi do `kseft`, takže push = vydání hráčům. Commit od robota ho nesestaví, nové hlasy se do APK dostanou až s dalším pushem.
- Commit, který mění jen poznámky (`UKOLY.md`, tenhle soubor, agenty), piš s `[skip ci]` a pushni ho samostatně. Je-li poslední v pushi, GitHub přeskočí i všechno před ním.
- Hlasy se nesmí použít komerčně (licence XTTS-v2), hra proto musí zůstat zdarma.
- Značky, firmy i lidi si vymýšlíme. Na ulici chodí jen dospělí, děti ve hře nejsou.
- Repozitář je veřejný: nic osobního o majiteli, žádná hesla ani klíče.

## Git

- KŠEFT žije ve větvi `kseft`. Na větve `main`, `gh-pages` a `claude/*` nesahej, patří jiné hře.
- `kseft` je zároveň tag, pod kterým visí APK. Piš proto vždycky celé jméno: `git pull --rebase origin refs/heads/kseft` a `git push origin HEAD:refs/heads/kseft`. Se samotným `kseft` push selže a pull si vezme prastarý tag.
- Směna agentů vydává do `kseft` sama, když projde sestavení a testy. V běžném chatu vydávej, až když si o to majitel řekne.
- Ostatní větve `kseft-*` patří jiným chatům: koukat ano, vydávat ne. Výjimka je `kseft-agenti`, kam si směny odkládají nedodělanou práci.
- Před pushem vždycky pull s rebase, nikdy force push. Konflikt ve `voice/lines.json` vyřeší nové `node tools/lines.ts`.
- Nadpis posledního commitu v pushi ukazuje appka hráčům v menu jako „Nového: …“ (začátek `KŠEFT: ` a `směna hotová, ` se odřízne), tak ho piš pro ně.
- Jedna věc = jeden commit, ať jde vrátit přes `git revert`. Zpráva česky a z pohledu hráče: `KŠEFT: policajti už nestřílí skrz zeď`.

## Styl

- Komentáře v kódu anglicky a krátce, texty ve hře česky.
- Importy s příponou `.ts`, typy přes `import type`, žádné nové závislosti.
