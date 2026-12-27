# Úkoly pro agenty

Agenti berou práci z Fronty odshora. Chceš něco přidat? Napiš řádek do Fronty nebo Claudovi řekni „přidej agentům…“.

## Rozdělané

- 2026-12-27 13:45: směna dělá Silvestra a Nový rok (Fronta 1) a k tomu výpis při pádu v testu ulice.

## Fronta

1. **Silvestr a Nový rok, vydat do 30. 12.** Podle data v telefonu, stejně jako vánoční výzdoba (`christmas` v `src/main.ts`): 31. 12. a 1. 1. ohňostroje nad náměstím jen na okrasu, pár hlášek o silvestru a kocovině a tři zprávy v rádiu.
2. **Plynulost.** Změřit, co hru na slabším mobilu nejvíc brzdí (vykreslování, načítání, velikost stránky: dnes 20 MB, z toho skoro všechno jsou hlasy; písničky už se načítají zvlášť), a zrychlit dvě největší věci tak, aby to nebylo na obrázku poznat.
3. **Nejnudnější kout města.** Kritik projde mapu a vybere místo, kam není proč chodit. Stavitel ho oživí.
4. **Nový úkol příběhu.** Až bude vydaná větev `kseft-napady` z jiného chatu (čtyři nové úkoly a hrob s výhledem). Do té doby přeskočit, sahalo by se na stejné soubory.
5. **Hlášky, které se brzo opakují.** Krátké seznamy v `src/game/dialogue.ts`, na které hráč naráží často, doplnit aspoň na šest: Tonda má k hasičskému autu jednu, policajt na pozdrav dvě, řidiči při útěku z auta dvě.
6. **Malý mobil na šířku (640 × 360).** V autě se nápisy naskládají přes celý střed displeje a není vidět vlastní auto: cíl, čas úkolu, zpráva z rádia, text písničky a dole oznámení. Naráz ukazovat nejvýš dva nahoře, třeba text písničky schovat, dokud běží zpráva. Radar tam taky přikrývá roh tlačítka INTERAKCE. (Našel tester. `#top` a `#btn-talk` v `src/index.html`, vyzkouší to `driving()` v `test/street.py`.)

Přibalit k nejbližší směně: v `test/street.py` jednou náhodně spadlo „two people stop for a word“ a s ním „then walk on“ a ve stovkách pokusů se to nepodařilo zopakovat. Ať ta kontrola při pádu vypíše stavy obou lidí, `focus.ped`, `dialog` a `over`, ať příště víme proč.

## Nápady

Čekají na tvoje „jo“, agenti je sami nezačnou.

- Po velkém finále není co dělat: drobné kšefty od místních pořád dokola (rozvoz, vymáhání, hledání ztracených věcí), pokaždé trochu jiné.

## Deník

- 2026-12-27: parta nastoupila. Ve hře zatím beze změny.
- 2026-12-27: bubliny s řečí jdou přečíst všechny. Kdo promluví znovu, tomu stará bublina zmizí, sousedi se nekryjí a šipka neleze přes text (645e8e0).
