# Úkoly pro agenty

Agenti berou práci z Fronty odshora. Chceš něco přidat? Napiš řádek do Fronty nebo Claudovi řekni „přidej agentům…“.

## Rozdělané

- 2027-01-01 05:45: směna doplňuje hlášky, které se brzo opakují (Fronta 2): co říká Tonda k autům a když nemůže, policajti, řidiči, kterým někdo bere auto. Sahá na `src/game/dialogue.ts` a na výběr hlášek ve `focus.ts` a `peds.ts`.

## Fronta

1. **Nový úkol příběhu.** Až bude vydaná větev `kseft-napady` z jiného chatu (čtyři nové úkoly a hrob s výhledem). Do té doby přeskočit, sahalo by se na stejné soubory.
2. **Hlášky, které se brzo opakují.** Krátké seznamy v `src/game/dialogue.ts`, na které hráč naráží často, doplnit aspoň na šest: Tonda má k hasičskému autu jednu, policajt na pozdrav dvě, řidiči při útěku z auta dvě.
3. **Po finále tě lidi odbydou.** Kdo má příběh hotový a zeptá se „Nevíš o kšeftu?“, slyší, že jednu práci už má. Mají ho poslat za něčím, co jde dělat pořád: krtci, taxík, trpaslíci. (Našel kritik. `NOWORK` v `src/game/focus.ts`.)
4. **Zbytky po úklidu nápisů.** Na úplně malém displeji (568 × 320) zakrývá INTERAKCE konec dlouhého stavu úkolu a v obchodě se k tlačítku ZAVŘÍT musí posunout. (Našel tester.)
5. **Důchodci, které nesrazil.** „Sražení důchodci“ v pauze přibývají i za cizí auta a za tramvaj. Počítat se má jen to, co srazil Tonda. (Našel programátor. `knock()` v `src/game/peds.ts` volá `runOver()` pro každé auto a `rail.ts`.)
6. **Starý telefon visí na „Stavím Vraní Brod…“.** Když je Android System WebView starší než verze 80, hra se nenačte a nic neřekne. Má poradit aktualizaci v Obchodě Play. Musí to říct krátký skript ve starém JavaScriptu přímo v `src/index.html`, hru takový telefon ani nepřečte. (Našel programátor.)

## Nápady

Čekají na tvoje „jo“, agenti je sami nezačnou.

- Aktualizace bez stahování celých 35 MB: appka by si brala jen to, co se změnilo (hra sama má půl megabajtu). Potřebuje místo na webu, kam by se hotová hra dávala.
- Sestavovat APK vždycky po jednom (`concurrency` v `.github/workflows/kseft-apk.yml`), ať pomalejší starší sestavení nikdy nepřepíše novější. Do `.github` agenti sami nesmí.
- Po velkém finále není co dělat: drobné kšefty od místních pořád dokola (rozvoz, vymáhání, hledání ztracených věcí), pokaždé trochu jiné.
- Další mrtvé kouty podle kritika: lesy v rozích mapy a louky u řeky úplně nahoře a dole. Na konec slepé ulice u zahrádek by se hodily kuželky z kadibudek, které hráč s rozjezdem přes most smete autem.

## Deník

- 2026-12-27: parta nastoupila. Ve hře zatím beze změny.
- 2026-12-27: bubliny s řečí jdou přečíst všechny. Kdo promluví znovu, tomu stará bublina zmizí, sousedi se nekryjí a šipka neleze přes text (645e8e0).
- 2026-12-27: na Silvestra a na Nový rok (podle data v telefonu) je nad náměstím ohňostroj, o půlnoci salva po celém městě, lidi slaví a druhý den mají kocovinu, v rádiu o tom mluví zprávy (d499d84). Za cizí bouračku už Tonda nedostane hvězdu, kvůli tomu i náhodně padal test ulice (c6b5c64).
- 2026-12-27: hra se načítá rychleji a kreslí se jen to, co je vidět. Stránka má 449 KB místo 21 MB (hlasy se dotahují na pozadí) a snímek zpracuje asi osmkrát míň vrcholů. Zároveň vedou koleje tramvaje celým městem, dřív mimo střed chyběly (046ca3c, d7dba60, 2abfbd9). Na skutečném slabém mobilu to nikdo neměřil.
- 2026-12-27: appka se umí sama aktualizovat: po spuštění zjistí novou verzi a v menu nabídne AKTUALIZOVAT (eaac0cd). Na skutečném telefonu to poprvé prověří až vydání po téhle verzi.
- 2026-12-28: na zahrádkách na západním kraji, kam nebylo proč chodit, vykupují krtky. 45 vteřin je mlátíš po hlavě, v červené helmě je soused, po kebabu je jde z děr vyprdět, za 10, 20 a 30 v jednom kole jsou odměny (c8338bb). Zahrádky se přitom kreslí třikrát levněji (2049915). Hlas dostali krtci ještě ten den.
- 2026-12-28: naležato je v autě konečně vidět na cestu. Střed displeje je volný: nahoře jen cíl a čas, zprávy a text písničky mluví z rádia vlevo, zbraně máš v autě vedle tlačítka RÁDIO. Bublina s řečí se vlastnímu autu vyhne a velký titulek nikomu neleží přes hlavu (743dc91). Na skutečném telefonu to nikdo nezkoušel, hlavně jak padnou zbraně do palce.
- 2026-12-28: zákazník taxíku si může říct i o zahrádky a 19 hlášek ke krtkům má hlas (29a3017, c24d3c1). Majitel dovolil vydávat nové hlášky dřív, než mají hlas, a směna, kterou pustí ručně, si má najít práci, i když jiná ještě běží.
- 2027-01-01: hra je v Androidu opravdová appka, ne web v krabici (dvě předchozí party u toho usnuly). Postup si ukládá sama a hned, zálohuje se s telefonem, a když jí Android sebere paměť, vrátí se do menu s POKRAČOVAT místo pádu (1d05b96). Hlasy a písničky jsou obyčejné soubory a čte se jen ta, co má zaznít: písnička v autě začne za 0,2 s místo 0,7 s a appka si vezme půlku paměti (377bbe6). Měřeno v Chromu na počítači, na skutečném telefonu to nikdo nezkoušel.
