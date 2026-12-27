# Úkoly pro agenty

Agenti berou práci z Fronty odshora. Chceš něco přidat? Napiš řádek do Fronty nebo Claudovi řekni „přidej agentům…“.

## Rozdělané

- 2026-12-27 03:43: směna dělá bubliny přes sebe (Fronta 1) a k tomu test rádia, ať nečeká přesně šest písniček.

## Fronta

1. **Bubliny přes sebe.** Když ten samý člověk řekne něco dalšího, stará bublina zůstane viset pod novou a nejde to přečíst (vyzkoušeno u bezďáka: poprosí o cígo, hráč zmáčkne Interakce a obě bubliny se kryjí). Stará má hned zmizet. Bubliny dvou lidí vedle sebe se taky nemají krýt a žlutá šipka nemá lézt přes text. (Příčina: `say()` v `src/game/fx.ts` neví, kdo mluví, a starou bublinu neruší; `#arrow` je v `src/index.html` až za `#bubbles`.)
2. **Silvestr a Nový rok, vydat do 30. 12.** Podle data v telefonu, stejně jako vánoční výzdoba (`christmas` v `src/main.ts`): 31. 12. a 1. 1. ohňostroje nad náměstím jen na okrasu, pár hlášek o silvestru a kocovině a tři zprávy v rádiu.
3. **Plynulost.** Změřit, co hru na slabším mobilu nejvíc brzdí (vykreslování, načítání, velikost stránky: dnes 29 MB, s dalšími dvanácti písničkami přes 45 MB), a zrychlit dvě největší věci tak, aby to nebylo na obrázku poznat.
4. **Nejnudnější kout města.** Kritik projde mapu a vybere místo, kam není proč chodit. Stavitel ho oživí.
5. **Nový úkol příběhu.** Až bude vydaná větev `kseft-napady` z jiného chatu (čtyři nové úkoly a hrob s výhledem). Do té doby přeskočit, sahalo by se na stejné soubory.
6. **Hlášky, které se brzo opakují.** Krátké seznamy v `src/game/dialogue.ts`, na které hráč naráží často, doplnit aspoň na šest: Tonda má k hasičskému autu jednu, policajt na pozdrav dvě, řidiči při útěku z auta dvě.

Přibalit k nejbližší směně: `test/radio.py` čeká přesně 6 písniček a spadne, jakmile robot dozpívá dalších 12. Má čekat tolik, kolik jich ve hře opravdu je.

## Nápady

Čekají na tvoje „jo“, agenti je sami nezačnou.

- Po velkém finále není co dělat: drobné kšefty od místních pořád dokola (rozvoz, vymáhání, hledání ztracených věcí), pokaždé trochu jiné.

## Deník

- 2026-12-27: parta nastoupila. Ve hře zatím beze změny.
