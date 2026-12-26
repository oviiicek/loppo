/**
 * Every spoken line in Vraní Brod. The voice clips are generated from this file
 * (tools/lines.ts → voice/lines.json → CI), so keep the lines static: no numbers
 * or names glued in at run time.
 */

export type VoiceId =
  | 'tonda' | 'babka' | 'franta' | 'ruda' | 'boss' | 'shop' | 'priest' | 'reza'
  | 'cop' | 'pedm' | 'pedf' | 'narr' | 'news' | 'dj' | 'gnome';

/** one thing somebody says */
export interface Say { v: VoiceId; t: string }

/** a line that differs for a man and a woman */
export type Pair = [male: string, female: string];

export interface Line { who: string; text: string; voice: VoiceId }

export const ME = 'Tonda';
export const BABKA = 'Babka Libuše';
export const FRANTA = 'Hospodský Franta';
export const RUDA = 'Mechanik Ruda';
export const BOSS = 'Pan Kocourek';
export const SHOPMAN = 'Prodavač';
export const PRIEST = 'Farář';
export const REZA = 'Železář Reza';

const VOICE_OF: Record<string, VoiceId> = {
  [ME]: 'tonda', [BABKA]: 'babka', [FRANTA]: 'franta', [RUDA]: 'ruda', [BOSS]: 'boss', [SHOPMAN]: 'shop', [PRIEST]: 'priest', [REZA]: 'reza',
};

/** subtitles never show the delivery tags the voice uses */
export const clean = (t: string) => t.replace(/<[a-z]+>\s*/g, '').trim();

export const L = (who: string, ...texts: string[]): Line[] => texts.map((text) => ({ who, text, voice: VOICE_OF[who] }));

// ---------------------------------------------------------------- story

export const SCRIPT = {
  nakup1: L(BABKA, 'Tondo! No konečně. Už jsem myslela, že tě zavřeli. <sigh> Zase.', 'Nohy mě neposlouchaj, hlava mě neposlouchá a děda mě neposlouchal už zaživa.', 'Skoč mi do večerky pro nákup a hoď mi ho domů. Tady máš seznam.'),
  nakup2: L(ME, 'Rohlíky, mlíko, bylinná… a smuteční věnec?'),
  nakup3: L(BABKA, 'Ten je pro mě. Chci si ho vyzkoušet, dokud mě to baví.', 'Auto si klidně vezmi. Jen ho vrať, kde’s ho vzal. Nebo aspoň kousek vedle.'),
  nakup4: L(SHOPMAN, 'Pro babičku Libuši? Rohlíky jsou od středy, mlíko od pondělí a věnec z druhé ruky.'),
  nakup5: L(ME, 'Z druhé ruky?'),
  nakup6: L(SHOPMAN, 'Klid. <laugh> Ten první už ho nepotřebuje.'),
  nakup7: L(BABKA, 'Hodnej kluk. Tady máš pětikilo. Koláč nedostaneš, ten je na pohřeb.'),
  nakup8: L(ME, 'Na čí?'),
  nakup9: L(BABKA, 'To se uvidí. Franta v hospodě U Kance někoho shání, běž za ním.'),

  pivo1: L(FRANTA, 'Tondo, katastrofa. Došlo pivo. Štamgasti začínaj mluvit o politice.', 'Pepa už řekl slovo rozpočet. Nemáme moc času.'),
  pivo2: L(ME, 'A kde to pivo je?'),
  pivo3: L(FRANTA, 'U pivovaru stojí zelená dodávka plná sudů. Šofér spí, klíčky v zapalování.', 'Jeď s citem. Když ty sudy rozbiješ, budem spolu pít vodu do smrti. Tvý.'),
  pivo4: L(FRANTA, '<laugh> Zlatej kluk! Nalejvá se! Pepo, o rozpočtu už ani slovo.', 'Jo, a babka tě sháněla. Prej rodinná tragédie. Tvářila se spokojeně.'),

  pohreb1: L(BABKA, '<sigh> Tondo, mám smutnou zprávu. Strejda Lojza umřel.'),
  pohreb2: L(ME, 'To je mi líto.'),
  pohreb3: L(BABKA, 'Mně taky. Dlužil mi tři stovky.', 'Pohřebák je v servisu, tak jsme ho přivázali na střechu Kuny. Odvez ho na hřbitov za pivovarem.', 'Jen jemně. Popruhy jsou z výprodeje a Lojza má na prstě můj prsten.'),
  pohreb4: L(ME, 'Vy jste mu ho dala?'),
  pohreb5: L(BABKA, 'Ne. Vzal si ho. Proto s ním jedeš ty, a ne cizí lidi.'),
  pohreb6: L(PRIEST, 'Drazí pozůstalí… a Tondo.', 'Lojza byl člověk, který… který byl. Amen.'),
  pohrebOk: L(BABKA, 'Krásně jsi ho dovezl. Takhle v klidu nejel ani zaživa.'),
  pohrebPar: L(BABKA, 'Vypadl jen párkrát. To on z hospody padal častějc.'),
  pohrebHodne: L(BABKA, 'Vypadl tolikrát, že jsem to přestala počítat. Aspoň se naposledy pořádně proběhl.'),
  pohreb7: L(BABKA, 'Prsten mám zpátky. Tady máš za odvoz.'),

  rys1: L(RUDA, 'Starosta si koupil žlutýho Rysa. Za obecní, samozřejmě.', 'Stojí před radnicí. Přivez mi ho, dostane nový lak a nový rodný list.'),
  rys2: L(ME, 'To je krádež.'),
  rys3: L(RUDA, 'To je přerozdělování. Starosta to dělá od rána do večera a ještě za to bere plat.', 'Jen mi sem nepřitáhni policajty. Posledně chtěli kafe a dva dny neodešli.'),
  rys4: L(RUDA, 'Paráda. Přestříkám ho na mysliveckou zeleň a starosta ho nepozná ani v zrcátku.', 'Čtyři tisíce. A Franta zase brečí kvůli frajírkům s tuningem, stav se.'),

  barva1: L(FRANTA, 'Pět frajírků v našlapanejch károch mi každou noc túruje pod oknem.', 'Jeden má výfuk tak velkej, že v něm bydlí kuna. Ta živá.', 'Tady máš značkovač z firemního teambuildingu. Obarvi je. Všech pět.'),
  barva2: L(ME, 'Nebude to mít dohru?'),
  barva3: L(FRANTA, 'Dohru má všechno. Tahle bude aspoň barevná. Každýho dvakrát. A ber barvičku, ne brokovnici.'),
  barva4: L(FRANTA, '<laugh> Teď svítěj i bez neonů! Tři tisíce a pivo na účet podniku.', 'Pan Kocourek se po tobě ptal. Bacha, ten nosí kravatu i v sauně.'),

  clona1: L(BOSS, 'Pane Tondo. Posaďte se. Ne, stůjte, mám novou sedačku.', 'Nejsem žádný korupčník. Jen pomáhám penězům najít domov.', 'Dnes potřebuji, aby policie hledala někoho jiného. Konkrétně vás.', 'Získejte tři hvězdy, minutu jim utíkejte a pak zmizte.'),
  clona2: L(ME, 'A když mě chytnou?'),
  clona3: L(BOSS, 'Pak se neznáme. Ani já vás, ani vy mě, ani vaše maminka vás.'),
  clona4: L(BOSS, 'Výtečně. Zatímco honili vás, přestěhoval jsem účetnictví. Do kamen.', 'Pět tisíc. Na faktuře bude „poradenské služby“. Jako u všeho.'),

  zavod1: L(RUDA, 'Dneska v noci se jede Brodský okruh. Startovný platím já, ty vyhraješ.', 'Auto ti půjčím. Když rozbiješ auto, zaplatíš ho. Když sebe, platí pojišťovna.'),
  zavod2: L(ME, 'A brzdy fungujou?'),
  zavod3: L(RUDA, 'Brzdy jsou pro lidi, co si nevěřej.'),
  zavod4: L(RUDA, 'No vidíš! Šest tisíc je tvejch. A to auto si klidně nech, stejně není moje.', 'Kocourek má prej životní kšeft. Já bych mu nevěřil ani dobrý den.'),

  kseft1: L(BOSS, 'Na radnici stojí zlatý havran. Patří městu. Takže tak trochu i nám.', 'Vezměte dodávku, naložte sochu a dopravte ji na nádraží. Ve vagónu sedm čekají na „zahradní nábytek“.'),
  kseft2: L(ME, 'A policie?'),
  kseft3: L(BOSS, 'Ta bude. Hodně. Zmobilizovali i strážmistra v důchodu.'),
  kseft4: L(BOSS, 'Nádhera! Mimochodem, ten havran je sádrový a jen natřený bronzem.'),
  kseft5: L(ME, '<surprise> Cože?!'),
  kseft6: L(BOSS, 'Klid. Pojištěný je jako zlatý. Vítejte ve firmě, partnere. Padesát tisíc, doklad nečekejte.'),
  kseft7: L(BABKA, 'Tondo! Viděla jsem tě v televizi. Konečně jsi někdo. Zítra mi přivezeš uhlí, hvězdo.'),
};

// ---------------------------------------------------------------- people in the street

/** idle chatter; men and women say different things */
export const CHAT_M = [
  'Dobrý den. Teda, jaký dobrý…',
  'Starosta slíbil novou silnici. Tu samou jako loni.',
  'Pepík v hospodě se nehejbe od úterka. Ale platí.',
  'Doktor říkal žádný stres. Tak nechodím do práce.',
  'Kapra mám ve vaně od roku devadesát osm. Už je to nájemník.',
  'Dvořáková umřela. <sigh> A zrovna mi dlužila stovku.',
  'Na Vánoce jsem nedělal nic. Tradičně.',
  'Soused si koupil bazén. V prosinci. Rozvádí se.',
  'Dědeček má nový zuby. Po kom, to neřekl.',
  'Tchyně přežila i povodně. <sigh> Bohužel.',
  'K Vánocům jsem dostal ponožky. Jednu.',
  'Švagr si koupil dron. Teď mu lítá sousedům do ložnice.',
  'Exekutor se u nás cítí jako doma. Protože to doma bylo.',
];
export const CHAT_F = [
  'Manžel šel pro cigarety. Před osmnácti lety.',
  'Slyšela jsem, že Kocourek je poctivej. <laugh> Ne, vymyslela jsem si to.',
  'Náš pes kouše jen ty, co nemá rád. Takže všechny.',
  'Ukradli mi popelnici. Děda v ní naštěstí nebyl.',
  'Zase mi zmizel trpaslík. Asi má holku.',
  'Tramvaj zase nejede. Řidič si dal pauzu na rozmyšlenou.',
  'Ty ceny! Na pohřeb abys měla hypotéku.',
  'Na hřbitově je akce: dvě místa za cenu jednoho.',
  'Cukroví mi ztvrdlo. Manžel s ním spravuje dlažbu.',
  'Kapra jsem pustila do řeky. Vrátil se. Chce bydlení.',
  'Horoskop říká, ať dneska nikomu nevěřím. Ani horoskopu.',
  'Dcera si vzala účetního. Aspoň nás někdo spočítá.',
  'Od Vánoc držím dietu. Jedu jen cukroví z loňska.',
];

export const SCARED: Pair[] = [
  ['<scream> Ježíšmarjá!', '<scream> Ježíšmarjá!'],
  ['Bacha, mám novej kyčel!', 'Bacha, mám novej kyčel!'],
  ['Koukej, kam jedeš, formule!', 'Koukej, kam jedeš, formule!'],
  ['Mám dvě děti a tři exekuce!', 'Mám dvě děti a tři exekuce!'],
  ['Ne dneska, mám lístky na zítřek!', 'Ne dneska, mám lístky na zítřek!'],
  ['Ten řidičák jsi vyhrál v tombole?', 'Ten řidičák jsi vyhrál v tombole?'],
  ['Já ještě nechci! Mám rozpečený koláč!', 'Já ještě nechci! Mám rozpečený koláč!'],
  ['Brzda je ta prostřední!', 'Brzda je ta prostřední!'],
];

export const HIT: Pair[] = [
  ['Au! Můj oblíbenej kyčel!', 'Au! Můj oblíbenej kyčel!'],
  ['Díky! Zítra nemusím do práce.', 'Díky! Zítra nemusím do práce.'],
  ['Viděl jsem tunel. Na konci byla trafika.', 'Viděla jsem tunel. Na konci byla trafika.'],
  ['Tohle bude na nemocenskou. Paráda!', 'Tohle bude na nemocenskou. Paráda!'],
  ['Proběhl mi život před očima. Nuda.', 'Proběhl mi život před očima. Nuda.'],
  ['Pojišťovna z tebe bude mít radost.', 'Pojišťovna z tebe bude mít radost.'],
  ['Aspoň mám o čem mluvit na Silvestra.', 'Aspoň mám o čem mluvit na Silvestra.'],
  ['Řekněte manželce, že to její kafe je hnusný.', 'Řekněte manželovi, že ten jeho guláš je hnusnej.'],
  ['Nic mi není. Teda nic novýho.', 'Nic mi není. Teda nic novýho.'],
];

/** getting up again */
export const ANGRY: Pair[] = [
  ['Volám policajty! Až mi dobijou mobil.', 'Volám policajty! Až mi dobijou mobil.'],
  ['<angry> Já si tě pamatuju! Teda do večera.', '<angry> Já si tě pamatuju! Teda do večera.'],
  ['Za tohle ti dám na internetu jednu hvězdičku!', 'Za tohle ti dám na internetu jednu hvězdičku!'],
  ['Moje brejle! Teď nevidím, komu nadávám!', 'Moje brejle! Teď nevidím, komu nadávám!'],
  ['Ještě jsem neumřel, ty jelito!', 'Ještě jsem neumřela, ty jelito!'],
];

export const CARJACK: Pair[] = [
  ['Moje auto! Teda leasingovky…', 'Moje auto! Teda leasingovky…'],
  ['<angry> Zloděj! Vrať mi aspoň deku z kufru!', '<angry> Zloděj! Vrať mi aspoň deku z kufru!'],
  ['V kufru mám kapra! Živýho!', 'V kufru mám kapra! Živýho!'],
  ['To auto umřelo už v roce dva tisíce devět, hodně štěstí!', 'To auto umřelo už v roce dva tisíce devět, hodně štěstí!'],
  ['Brzdy nefungujou! Jen abys věděl!', 'Brzdy nefungujou! Jen abys věděl!'],
  ['Ještě jsem za něj nezaplatil ani první splátku!', 'Ještě jsem za něj nezaplatila ani první splátku!'],
];

export const PAINTED: Pair[] = [
  ['Moje jediná pohřební bunda!', 'Moje jediný pohřební šaty!'],
  ['Teď vypadám jako kraslice!', 'Teď vypadám jako kraslice!'],
  ['To nepůjde vyprat! Ani vyžehlit!', 'To nepůjde vyprat! Ani vyžehlit!'],
  ['Paintball?! V mým věku?!', 'Paintball?! V mým věku?!'],
  ['Konečně trochu barvy v tomhle městě.', 'Konečně trochu barvy v tomhle městě.'],
  ['Zrovna jsem šel z čistírny!', 'Zrovna jsem šla od kadeřnice!'],
];

export const HONKED: Pair[] = [
  ['Jo, jo, vidím tě!', 'Jo, jo, vidím tě!'],
  ['<angry> Zatrub si doma, frajere!', '<angry> Zatrub si doma, frajere!'],
  ['Mám ucpaný uši, zatrub znova!', 'Mám ucpaný uši, zatrub znova!'],
  ['To je pohřební pochod? Ne? Škoda.', 'To je pohřební pochod? Ne? Škoda.'],
  ['Netrub, spí mi noha!', 'Netrub, spí mi noha!'],
  ['Trub si, trub. Stejně tu budu stát.', 'Trub si, trub. Stejně tu budu stát.'],
];

/** somebody is shooting */
export const GUNFIRE: Pair[] = [
  ['<scream> Střílí se! Silvestr je letos dřív!', '<scream> Střílí se! Silvestr je letos dřív!'],
  ['Schovejte se, šílenec!', 'Schovejte se, šílenec!'],
  ['Zavolejte policii! Nebo radši rovnou pohřebáky!', 'Zavolejte policii! Nebo radši rovnou pohřebáky!'],
  ['Já mám jen lístek do tomboly, neberte mi ho!', 'Já mám jen lístek do tomboly, neberte mi ho!'],
  ['To jsem si neobjednal!', 'To jsem si neobjednala!'],
  ['Jé, ohňostroj! Teda ne!', 'Jé, ohňostroj! Teda ne!'],
];

export const SHOT: Pair[] = [
  ['<scream> Au! To nebylo v ceně!', '<scream> Au! To nebylo v ceně!'],
  ['Vy mě střílíte? A bez formuláře?!', 'Vy mě střílíte? A bez formuláře?!'],
  ['Mě nikdo nestřílel od vojny!', 'Mě nikdo nestřílel od svatby!'],
  ['Ještě jednou a řeknu to mamince!', 'Ještě jednou a řeknu to mamince!'],
];

export const CARPED: Pair[] = [
  ['<surprise> Kaprem?! Zrovna o Vánocích?!', '<surprise> Kaprem?! Zrovna o Vánocích?!'],
  ['Aspoň to nebyla tlačenka!', 'Aspoň to nebyla tlačenka!'],
  ['Dostal jsem kapra. Konečně nějaký dárek.', 'Dostala jsem kapra. Konečně nějaký dárek.'],
];

export const LASTWORDS: Pair[] = [
  ['Tchyně… dostane… všechno…', 'Snacha… dostane… všechno…'],
  ['Řekněte… že jsem platil…', 'Řekněte… že jsem platila…'],
  ['Aspoň… nemusím… na poštu…', 'Aspoň… nemusím… na poštu…'],
  ['Zhasněte… elektřina je drahá…', 'Zhasněte… elektřina je drahá…'],
  ['Kdo teď… nakrmí… mýho kapra…', 'Kdo teď… nakrmí… mýho kapra…'],
  ['Já jsem… ještě měl… slevovej kupon…', 'Já jsem… ještě měla… slevovej kupon…'],
];

/** somebody is aiming at me */
export const AIMED: Pair[] = [
  ['Proč na mě míříte?! Mám v pátek kolonoskopii!', 'Proč na mě míříte?! Mám v pátek kolonoskopii!'],
  ['Neblbněte! Mám doma rozpečenou bábovku!', 'Neblbněte! Mám doma rozpečenou bábovku!'],
  ['Tohle mi v horoskopu nenapsali!', 'Tohle mi v horoskopu nenapsali!'],
  ['Nestřílejte, jsem jen komparz!', 'Nestřílejte, jsem jen komparz!'],
];

export const ROBBED: Pair[] = [
  ['Dobře, dobře! Jsou tam jen účtenky a fotka tchyně!', 'Dobře, dobře! Jsou tam jen účtenky a fotka vnoučat!'],
  ['Vemte si to, stejně je to prázdný!', 'Vemte si to, stejně je to prázdný!'],
  ['Tady máte! A pozdravujte exekutora, byl tu dřív.', 'Tady máte! A pozdravujte exekutora, byl tu dřív.'],
];

export const BAIL: Pair[] = [
  ['<angry> Moje karoserie! Já vystupuju!', '<angry> Moje karoserie! Já vystupuju!'],
  ['Já mám jenom povinný ručení!', 'Já mám jenom povinný ručení!'],
];

// ---------------------------------------------------------------- talking to people

export const ASK = {
  how: 'Jak se máte?',
  work: 'Nevíte o nějaké práci?',
  gnome: 'Neviděli jste zlatýho trpaslíka?',
  gun: 'Kde se tu dá sehnat něco na obranu?',
  money: 'Nemáte drobný?',
  joke: 'Chcete slyšet vtip?',
  rob: 'Peněženku. Hned. <breath> Prosím.',
  copHello: 'Dobrý den, pane strážníku.',
  copDeal: 'Nedalo by se to nějak domluvit?',
  copTime: 'Kolik je hodin?',
} as const;
export type AskId = keyof typeof ASK;

export const HOW: Pair[] = [
  ['Blbě. Díky za optání, to se ptají jen exekutoři.', 'Blbě. Díky za optání, to se ptají jen exekutoři.'],
  ['Líp než minulej tejden. To jsem byl na operaci.', 'Líp než minulej tejden. To jsem byla na operaci.'],
  ['Bolí mě koleno, takže bude pršet. Nebo sněžit. Nebo nic.', 'Bolí mě koleno, takže bude pršet. Nebo sněžit. Nebo nic.'],
  ['Skvěle! Zdražili úplně všechno.', 'Skvěle! Zdražili úplně všechno.'],
  ['Manželka odjela k matce. Takže krásně.', 'Manžel je na rybách. Takže krásně.'],
  ['Stojím, dýchám, neplatím. Ideál.', 'Stojím, dýchám, neplatím. Ideál.'],
];

export const WORK: Pair[] = [
  ['Jděte tam, kde svítí ten žlutej kruh. Tam vždycky někdo potřebuje blbce.', 'Jděte tam, kde svítí ten žlutej kruh. Tam vždycky někdo potřebuje blbce.'],
  ['Koukněte na žlutou značku. Platí v koláčích a ve výčitkách.', 'Koukněte na žlutou značku. Platí v koláčích a ve výčitkách.'],
  ['Zkuste žlutou značku. Akorát u soudu se to pak blbě vysvětluje.', 'Zkuste žlutou značku. Akorát u soudu se to pak blbě vysvětluje.'],
];
export const NOWORK: Pair = ['Práci? Vy? Vždyť jste už vyřídil celý město.', 'Práci? Vy? Vždyť jste už vyřídil celý město.'];

/** which way to walk, the eight points of the compass, clockwise from east */
export const DIRS = ['na východ', 'na jihovýchod', 'na jih', 'na jihozápad', 'na západ', 'na severozápad', 'na sever', 'na severovýchod'];
export const GNOMEDIR: Pair[] = DIRS.map((d) => [`Viděl jsem ho! Běžte ${d}. A nedívejte se mu do očí.`, `Viděla jsem ho! Běžte ${d}. A nedívejte se mu do očí.`] as Pair);
export const NOGNOME: Pair = ['Trpaslíky? Vy už je máte všechny, nedělejte ze mě blbce.', 'Trpaslíky? Vy už je máte všechny, nedělejte ze mě blbou.'];

export const GUNS: Pair[] = [
  ['V železářství U Reza. Prodává hřebíky a věci, co hřebíky nepotřebujou.', 'V železářství U Reza. Prodává hřebíky a věci, co hřebíky nepotřebujou.'],
  ['U Reza v železářství. Jen mluvte nahlas, je nahluchlej od zkoušení zboží.', 'U Reza v železářství. Jen mluvte nahlas, je nahluchlej od zkoušení zboží.'],
];

export const GIVE: Pair[] = [
  ['Tady máte dvacku. <angry> Ale ne na chlast!', 'Tady máte dvacku. <angry> Ale ne na chlast!'],
  ['Mám jen tohle. Šetřil jsem si na pohřeb.', 'Mám jen tohle. Šetřila jsem si na pohřeb.'],
  ['Vemte si. Stejně to jsou drobný z kostelní sbírky.', 'Vemte si. Stejně to jsou drobný z kostelní sbírky.'],
];
export const REFUSE: Pair[] = [
  ['Drobný mám akorát na záchod. A ten je zavřenej.', 'Drobný mám akorát na záchod. A ten je zavřenej.'],
  ['Mladej, vypadáte jako poslanec. Nic.', 'Mladej, vypadáte jako poslanec. Nic.'],
];
export const RAGE: Pair[] = [
  ['<angry> Drobný?! Já ti dám drobný!', '<angry> Drobný?! Já ti dám drobný!'],
  ['<angry> Já tě naučím žebrat, ty lenochu!', '<angry> Já tě naučím žebrat, ty lenochu!'],
];

export const JOKES = [
  'Říká doktor: Mám dobrou a špatnou zprávu. Ta dobrá: hypotéku už nedoplatíte.',
  'Jaký je rozdíl mezi tchyní a exekutorem? Exekutor za sebou aspoň zavře.',
  'Víte, proč má hřbitov plot? Protože je tam hroznej nával.',
  'Přijde trpaslík do banky pro půjčku. A ručit budete čím? Jsem ze zlata. To říkali všichni, pane Kocourku.',
];
export const LAUGH: Pair[] = [
  ['To není vtip. To je můj život.', 'To není vtip. To je můj život.'],
  ['Ten jsem slyšel už v osmdesátým devátým.', 'Ten jsem slyšela už v osmdesátým devátým.'],
  ['<laugh> Dobrý. Teda špatný. Ale dobrý.', '<laugh> Dobrý. Teda špatný. Ale dobrý.'],
  ['<laugh> Tak to musím říct tchyni. Ta to nepřežije.', '<laugh> Tak to musím říct tchyni. Ta to nepřežije.'],
  ['Za takový vtipy by se měly dávat pokuty.', 'Za takový vtipy by se měly dávat pokuty.'],
];

// ---------------------------------------------------------------- police

export const COP_SHOUTS = [
  '<angry> Stát, policie!',
  'Stůj, nebo budu psát!',
  'Zastavte, mám hlad a chci domů!',
  'Doklady! Nebo aspoň klobásu!',
  'Já mám za deset minut padla!',
];
export const COP_GUN = [
  '<angry> Odhoďte tu rachejtli!',
  '<angry> Stůjte, nebo budu střílet! A tentokrát se trefím!',
  'Zbraň na zem! A opatrně, ať neupadne!',
  'Ruce nahoru! Obě, neošiďte to!',
];
export const COP_CARP = '<angry> Kapra na zem! Pomalu!';
export const COP_HIT = ['<scream> Strážník v ohrožení! Pošlete posily a svačinu!', 'Au! Tohle mi nezaplatí!'];
export const COP_DOWN = 'Já měl… za pět minut… padla…';

export const COP_HELLO = ['Jaký dobrý, když vás vidím?', 'Choďte, občane. Mám za deset minut padla.'];
export const COP_DEAL = 'Tisícovka za hvězdičku a nepamatuju si ani vlastní jméno.';
export const COP_POOR = 'Bez peněz si pamatuju všechno. Ruce za hlavu!';
export const COP_CLEAN = 'Domluvit? Máte klobásu? Od rána nic.';
export const COP_TIME = 'Je čas na vaši pokutu.';

// ---------------------------------------------------------------- narrator, radio

export const NARR = {
  done: 'Úkol splněn!',
  failed: 'Úkol nevyšel!',
  end: 'Konec příběhu! Díky za hraní!',
  busted: 'Sebrali tě!',
  wasted: 'Skončil jsi v špitále!',
  escaped: 'Setřásl jsi je!',
  three: 'Tři!',
  two: 'Dva!',
  one: 'Jedna!',
  go: 'Jeď!',
  fare: 'Dispečink: máš zákazníka!',
  fire: '<scream> Hoří! Vyskoč!',
  city: 'Celé město je na nohou!',
} as const;

export const TITLES: Record<string, string> = {
  nakup: 'Nákup pro babku',
  pivo: 'Pivo musí dotéct',
  pohreb: 'Poslední jízda strejdy Lojzy',
  rys: 'Starostův Rys',
  barva: 'Barevná odveta',
  clona: 'Kouřová clona',
  zavod: 'Brodský okruh',
  kseft: 'Velký kšeft',
};

export const BUSTED = [
  'Strážmistr Vonásek ti vzal tkaničky a důstojnost. Vrátil jen tkaničky.',
  'Noc na služebně. Hrál se mariáš. Prohráli i policajti.',
  'Pokutu šlo zaplatit hotově, kartou nebo klobásou.',
  'Výslech trval tři hodiny. Dvě z toho hledali pásku do psacího stroje.',
  'Pustili tě, protože došlo kafe.',
  'Do protokolu napsali: muž, asi. Víc nevěděli.',
];

export const WASTED = [
  'Doktor ti ukázal účet. Radši jsi omdlel znova.',
  'Diagnóza: Tonda. Nevyléčitelné.',
  'Sestřička tě poznala. Potřetí tenhle týden.',
  'Farář už měl proslov hotovej. Teď je zklamanej.',
  'V márnici bylo plno, tak tě pustili domů.',
  'Dostal jsi sádru, čaj a leták na pohřební pojištění.',
  'Primář říká, že jsi zázrak. Myslel to jako stížnost.',
];

export const NEWS_IDLE = [
  'Počasí: zataženo, místy bída.',
  'Doprava: na náměstí někdo jezdí. Pravděpodobně Tonda.',
  'Reklama: Pohřební služba Veselý konec. Pohřbíme dnes, platíte, až ožijete.',
  'Hledá se trpaslík, zlatý, reaguje na jméno Karel.',
  'Starosta otevřel nový chodník. Druhý den ho zavřel kvůli dírám.',
  'Horoskop pro Berany: dneska raději nevstávejte.',
  'V Dolní Lhotě shořela hasičská zbrojnice. Hasiči byli v hospodě.',
  'Sbírka na opravu kostela vynesla tři knoflíky a lístek do tomboly.',
  'Vědci zjistili, že tchyně žijí déle. Vědci dostali azyl.',
  'Důchodkyně ubránila poslední rohlík ve slevě. Útočník je v péči lékařů.',
  'Železářství U Reza hlásí: nové zboží. Policie hlásí: nové starosti.',
];
export const NEWS_STARS = [
  'Policie hledá muže v bundě. Našli tři, ani jeden to není.',
  'Strážmistr Vonásek vyrazil na honičku. Na kole, ale s odhodláním.',
  'Centrum Vraního Brodu je uzavřené. Důvod: Tonda.',
  'Starosta vyhlásil stav nouze a odjel na chatu.',
  'Policie povolala posily: dva strážníky v důchodu a jezevčíka.',
];
export const NEWS_SHOOTING = 'Ve městě se střílí. Starosta tvrdí, že jde o plánovaný ohňostroj.';
export const NEWS_RAIN = 'Počasí: prší. Meteorologové jsou překvapeni, že to tentokrát vyšlo.';
export const NEWS_AFTER: Record<string, string> = {
  nakup: 'Babička Libuše koupila rohlíky. Trh reaguje nervózně.',
  pivo: 'V hospodě U Kance opět teče pivo. Politická debata byla odvrácena.',
  pohreb: 'Pohřeb pana Lojzy se obešel bez zranění. Až na nebožtíka.',
  rys: 'Starostovi zmizel služební vůz. Starosta tvrdí, že žádný neměl.',
  barva: 'Pět tuningových aut změnilo barvu. Odborníci říkají, že k lepšímu.',
  clona: 'Neznámý muž hodinu trápil policii. Policie: Byl to plánovaný výcvik.',
  zavod: 'Noční závod? Policie nic neviděla, měla noční směnu.',
  kseft: 'Z radnice zmizela zlatá socha. Starosta tvrdí, že byla sádrová. Pojišťovna tvrdí opak.',
};

export const STATION_LINES = [
  'Posloucháte Dechovku Brod. Nejlepší dechovku v okrese. A jedinou.',
  'Sídliště ef em. V bytě čtrnáct mají novou pračku. Všichni to slyšíme.',
  'Noční jízda. Jsou tři ráno. Běžte spát. Já taky nemůžu.',
  'Ticho. <breath> Konečně.',
];

// ---------------------------------------------------------------- Tonda

export const PICKUP: Record<string, string> = {
  carp: 'Vánoční kapr jako zbraň. Babička by měla radost.',
  shovel: 'Lopata. Nástroj s tisícem využití. Tohle je tisící první.',
  pistol: 'Dědova pistole. Děda z ní nikdy nestřílel. Prej.',
  smg: 'Samopal. Teď mě na poště pustěj dopředu.',
  shotgun: 'Myslivecká dvojka. Zajíci můžou klidně spát.',
  molotov: 'Domácí slivovice, sedmdesát procent. <sigh> Škoda ji pít.',
  rocket: 'Silvestrovská rachejtle. Návod byl čínsky, tak to bude překvapení.',
};
export const BARKS = ['Tumáš!', 'Za babku!', 'Promiň! <laugh> Teda ne!', 'To máš za ten účet!', 'Šťastný a veselý!'];

export const CAR_QUIPS: Record<string, string[]> = {
  kuna: ['Jede to. Většinou.', 'Kufr voní po babičce.', 'Klimatizace: okénko.'],
  jezevec: ['Najeto šest set tisíc, na tachometru devadesát.', 'Poctivý diesel. Smrdí upřímně.'],
  rys: ['Na leasing. Dvě splátky po termínu.', 'Spotřeba: ano.', 'Sedačky po někom, kdo moc spěchal.'],
  mravenec: ['Instalatéři Zeman a synovec. Synovec je asi pořád vzadu.', 'Vzadu něco cinká. Snad trubky.'],
  bizon: ['Brzdy jsou objednaný. Dorazí na jaře.', 'Couvat zásadně naslepo.'],
  taxi: ['Taxametr počítá i city.', 'Voňavý stromeček z roku devadesát čtyři.'],
  policie: ['Na sedačce nedojedený párek. Důkazní materiál.', 'Majáky fungujou, motor občas.'],
  sanitka: ['Spotřeba: dvanáct litrů a jeden pacient.', 'Siréna zdarma, lehátko za příplatek.'],
  hasici: ['Hadice děravá, ale siréna parádní.'],
  popelari: ['Nikdo se neptá, co vezeš.', 'Vůně, na kterou se nezapomíná.'],
  traktor: ['Dvacet za hodinu, sto na respektu.'],
};

export const GNOMES = [
  'Díky! Ta zahrádka bylo peklo.',
  '<sigh> Nikomu neříkej, že jsem tu pil.',
  'Viděl jsem věci. Hlavně zezadu.',
  'Jsem zlatej. Teda natřenej, ale pst.',
  'Soused mě v noci přendával. Mám z toho trauma.',
  'Vezmi mě domů. Jen ne k babce, ta si mě dá na hrob.',
  'V životě jsem ukradl jen jednu jahodu.',
  'Ten záhon se škvárou už jsem nedával.',
  'Ostatní utekli do Chorvatska.',
  'Máš cigáro? Ne? Tak mě tu nech.',
  'Mám hypotéku na muchomůrku.',
  'Jsem poslední. Ostatní si vzala babka.',
];

// ---------------------------------------------------------------- taxi

/** where the passenger wants to go, by place id */
export const TO: Record<string, string> = {
  radnice: 'Na radnici, prosím.',
  hospoda: 'Do hospody U Kance!',
  kostel: 'Ke svatýmu Havranovi.',
  hrbitov: 'Na hřbitov. Ne, ještě tam nezůstávám.',
  park: 'Do parku.',
  nemocnice: 'Do nemocnice.',
  policie: 'Na obvodní oddělení. Udat souseda.',
  skola: 'Do základky. Třídní schůzky. <sigh> Bohužel.',
  ruda: 'K Rudovi do autoservisu.',
  lakovna: 'Do lakovny. Nikomu to neříkejte.',
  kocourek: 'Ke Kocourkovi. Nesu obálku.',
  pivovar: 'Do pivovaru! Honem!',
  nadrazi: 'Na nádraží.',
  trafika: 'K trafice babky Libuše.',
  vecerka: 'Do večerky.',
  panelak: 'K paneláku na sídlišti.',
  zbrane: 'Do železářství U Reza.',
};

export const HELLO: Pair[] = [
  ['A nemluvte na mě.', 'A nemluvte na mě.'],
  ['Jedeme za tchyní, takže pomalu.', 'Jedeme za tchyní, takže pomalu.'],
  ['A jeďte, jako by vás honili. Mě honěj.', 'A jeďte, jako by vás honili. Mě honěj.'],
  ['Kufr mi neotvírejte.', 'Kufr mi neotvírejte.'],
  ['Platím hotově. A kdyby se někdo ptal, neviděl jste mě.', 'Platím hotově. A kdyby se někdo ptal, neviděl jste mě.'],
  ['Spěchám. Mám za hodinu svatbu a ještě nevím s kým.', 'Rodím! <laugh> Ne, dělám si srandu. Ale spěchám.'],
];

export const BYE: Pair[] = [
  ['Díky! Byl to zážitek. Nevratný.', 'Díky! Byl to zážitek. Nevratný.'],
  ['Tady máte. Drobný si nechte na psychologa.', 'Tady máte. Drobný si nechte na psychologa.'],
  ['Jezdíte jako moje bývalá. Proto je bývalá.', 'Jezdíte jako můj bývalej. Proto je bývalej.'],
  ['Dík. <sigh> Už nikdy.', 'Dík. <sigh> Už nikdy.'],
  ['Krása, hned bych jel znova. Jinam. S někým jiným.', 'Krása, hned bych jela znova. Jinam. S někým jiným.'],
];

// ---------------------------------------------------------------- the ironmonger

export const REZA_HELLO = [
  'Hřebíky, šrouby, raketomety. Co to bude?',
  'Vítejte. Slevu dávám jenom rodině. Rodinu nemám.',
  'Dobrej. Reklamace neberu, zvlášť ne od mrtvejch.',
];
export const REZA_SOLD = [
  'Výborná volba. Účtenku nevystavuju, tiskárna je na zabíjačce.',
  'A kdyby se někdo ptal, koupil jste to u konkurence.',
  'Na to je záruka dva roky. Nebo dvacet sekund.',
];
export const REZA_POOR = 'Bez peněz ani hřebík.';

// ---------------------------------------------------------------- everything, for the voice generator

/** every (voice, text) pair the game can say */
export function allSays(): Say[] {
  const out: Say[] = [];
  const add = (v: VoiceId, ...ts: string[]) => {
    for (const t of ts) out.push({ v, t });
  };
  const pairs = (list: Pair[]) => {
    for (const [m, f] of list) {
      add('pedm', m);
      add('pedf', f);
    }
  };
  for (const lines of Object.values(SCRIPT)) for (const l of lines) add(l.voice, l.text);
  add('pedm', ...CHAT_M);
  add('pedf', ...CHAT_F);
  for (const list of [SCARED, HIT, ANGRY, CARJACK, PAINTED, HONKED, GUNFIRE, SHOT, CARPED, LASTWORDS, AIMED, ROBBED, BAIL, HOW, WORK, GNOMEDIR, GUNS, GIVE, REFUSE, RAGE, LAUGH, HELLO, BYE]) pairs(list);
  pairs([NOWORK, NOGNOME]);
  for (const t of Object.values(TO)) {
    add('pedm', t);
    add('pedf', t);
  }
  add('tonda', ...Object.values(ASK), ...JOKES, ...Object.values(PICKUP), ...BARKS, ...Object.values(CAR_QUIPS).flat());
  add('cop', ...COP_SHOUTS, ...COP_GUN, COP_CARP, ...COP_HIT, COP_DOWN, ...COP_HELLO, COP_DEAL, COP_POOR, COP_CLEAN, COP_TIME);
  add('narr', ...Object.values(NARR), ...Object.values(TITLES), ...BUSTED, ...WASTED);
  add('news', ...NEWS_IDLE, ...NEWS_STARS, NEWS_SHOOTING, NEWS_RAIN, ...Object.values(NEWS_AFTER));
  add('dj', ...STATION_LINES);
  add('gnome', ...GNOMES);
  add('reza', ...REZA_HELLO, ...REZA_SOLD, REZA_POOR);
  return out;
}

/** the file name of a clip */
export function voiceKey(v: VoiceId, t: string): string {
  let h = 0x811c9dc5;
  const s = `${v}|${t}`;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h = Math.imul(h ^ (c & 255), 0x01000193);
    h = Math.imul(h ^ (c >> 8), 0x01000193);
  }
  return `${v}-${(h >>> 0).toString(16).padStart(8, '0')}`;
}
