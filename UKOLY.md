# Úkoly pro agenty

Agenti berou práci z Fronty odshora. Chceš něco přidat? Napiš řádek do Fronty nebo Claudovi řekni „přidej agentům…“.

## Rozdělané

- 2027-01-02 09:45: majitel si v chatu řekl o tři věci (Fronta 1 až 3) a parta je dělá po jedné, každá jde ven zvlášť. Policajti sahají na `src/game/police.ts`, honičku v `src/game/peds.ts` a `src/ui/map.ts`, lidi a dveře na `src/entities/`, `src/gfx/`, `frame()` v `src/game/game.ts`, `src/game/arms.ts` a `src/game/player.ts`. Záloha je v `kseft-agenti`.

## Fronta

1. **Policajtům se má dát zdrhnout** (objednal majitel). V honičce trochu pomalejší, pěšky i autem. Hvězdy přibývají dvakrát pomaleji, ať jich nikdo nemá hned pět. Co provedeš, zůstane v okolí: ukradneš auto, policajti za chvíli přijedou na to místo a hledají tě v kruhu kolem něj, a když z kruhu vyjedeš dřív, než tě uvidí, nechají tě být.
2. **Hezčí lidi a živější těla** (objednal majitel). Lidi celkově hezčí, pohyb opravdovější. Když hráč na někoho klepne a zaměří ho, Tonda na něj taky míří.
3. **Dveře u aut** (objednal majitel). Při vystupování se otevřou a zavřou, a když hráč spěchá, zůstanou otevřené.
4. **Nový úkol příběhu.** Až bude vydaná větev `kseft-napady` z jiného chatu (čtyři nové úkoly a hrob s výhledem). Do té doby přeskočit, sahalo by se na stejné soubory.
5. **Kolemjdoucí mají na jednu otázku jedinou odpověď.** Zeptej se téhož člověka dvakrát na práci, trpaslíka, zbraně nebo mu řekni vtip a slyšíš totéž: seznamy po třech se dělí mezi tři dabéry. Doplnit aspoň na šest `WORK`, `GNOME`, `GUNS`, `GIVE`, `REFUSE`, `RAGE`, `LAUGH`, `HOW` a k tomu bezďáka, když nic nemáš (`BUM_POOR`). Hodí se udělat najednou s bodem 6, ať robot namlouvá jen jednou. (Našel tester.)
6. **Po finále tě lidi odbydou.** Kdo má příběh hotový a zeptá se „Nevíš o kšeftu?“, slyší, že jednu práci už má. Mají ho poslat za něčím, co jde dělat pořád: krtci, taxík, trpaslíci. (Našel kritik. `NOWORK` v `src/game/focus.ts`.)
7. **PAUZA nezabere, když druhý palec drží páčku.** Prohlížeč druhému prstu nepošle `click`. Odpovědi v rozhovoru už to umí (`lift()` v `src/ui/panels.ts`), PAUZA v `src/main.ts` ne. Hodí se udělat najednou s bodem 8. (Našel programátor.)
8. **Zbytky po úklidu nápisů.** Na úplně malém displeji (568 × 320) zakrývá INTERAKCE konec dlouhého stavu úkolu, v obchodě se k tlačítku ZAVŘÍT musí posunout, bublina při rozhovoru leží na obou, co spolu mluví, a delší seznam otázek nejde posunout druhým prstem, když první drží páčku. (Našel tester.)
9. **Důchodci, které nesrazil.** „Sražení důchodci“ v pauze přibývají i za cizí auta a za tramvaj. Počítat se má jen to, co srazil Tonda. (Našel programátor. `knock()` v `src/game/peds.ts` volá `runOver()` pro každé auto a `rail.ts`.)
10. **Starý telefon visí na „Stavím Vraní Brod…“.** Když je Android System WebView starší než verze 80, hra se nenačte a nic neřekne. Má poradit aktualizaci v Obchodě Play. Musí to říct krátký skript ve starém JavaScriptu přímo v `src/index.html`, hru takový telefon ani nepřečte. (Našel programátor.)
11. **Robot čte samotné „K“ a „S“ na začátku hlášky jako písmeno.** Zákazník taxíku řekne „kej paneláku na sídlišti“. Zkusit ve `words()` v `tools/hlasy.py` malé písmeno nebo spojení s dalším slovem a těch deset hlášek přemluvit přes `voice/again.json`. Do té doby tak novou hlášku nezačínat. (Našel šéf ve `voice/report.json`.)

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
- 2027-01-01: hlášky se přestaly tak brzo opakovat. Přibylo jich devadesát: na každé auto má Tonda aspoň šest (na hasiče měl jednu), nové mají strážníci, řidiči, chodci i zadýchaný Tonda (f663487, 2184039). Hra si teď pamatuje i to, co zaznělo v rozhovoru, takže strážník a bezďák odpovědi střídají (cf58f03). Strážník vyhozený z policejního auta už nemlčí: tři vteřiny leží vedle auta, říká svoje a nesebere tě dřív, než šlápneš na plyn (77bea4e). Hlasy dopadly dobře (průměr 0,95), poslechem je nikdo nekontroloval.
- 2027-01-01: město vypadá líp. Stromy, tráva, silnice, dlažba, střechy, kaluže i světlo podle denní doby jsou nakreslené znovu a domy mají u paty měkký stín (164ac32, 58d2652). Náměstí už není prázdné: trh s cedulemi, záhony, kachna v kašně, pomník neznámému řidiči, hlídané parkoviště a taxíky k mání (ba47729). Na náměstí, u kostela, u nádraží a v parku chodí holubi, do kterých se dá vběhnout (cb0e62f). Policejní auta se mezi stánky naučila trefit, první verze náměstí jim to vzala (534ad22), a na světlé zemi jsou zase vidět tlačítka a návod v menu (07a5c37, c5162c6). Snímek na ulici stojí míň než dřív, na náměstí asi o 10 až 20 % víc. Na skutečném telefonu to nikdo neměřil a zvuky holubů nikdo neslyšel. Ráno u toho parta usnula, odpoledne ji usekl limit hodinu a půl po tom, co najala tři lidi naráz.
- 2027-01-02: strážník jde uplatit. Když tě pěšky dohání, INTERAKCE patří jemu (i když vedle stojí babka), po zmáčknutí zastaví, zafuní a čeká na nabídku, Tonda zastaví taky a na tlačítku je vidět, kolik to bude stát (35a1f5c). Dřív na to byla vteřina a kdo držel páčku, tomu druhý palec nezabral vůbec. Ostatní strážníci nečekají. Kdo je vyhozený z policejního auta, leží vedle něj, ne pod ním ani ve zdi (a579eeb). Strážníci k tomu mají 19 nových hlášek i s hlasem (f75bb57, 3ac3ad0). Od tří hvězd střílí z dálky, takže kdo je chce uplatit, musí dojít až k nim. Na skutečném telefonu to nikdo nezkoušel.
