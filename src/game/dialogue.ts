/**
 * Every spoken line in Vraní Brod. The voice clips are generated from this file
 * (tools/lines.ts → voice/lines.json → CI), so keep the lines static: no numbers
 * or names glued in at run time.
 */

/** the people in the street: an old Moravian and a man from Brno, a village auntie and a young woman */
export type Persona = 'strejc' | 'brnak' | 'tetka' | 'mlada';

export type VoiceId =
  | 'tonda' | 'babka' | 'franta' | 'ruda' | 'boss' | 'shop' | 'priest' | 'reza'
  | 'cop' | 'cop2' | 'bezdak' | 'narr' | 'news' | 'dj' | 'gnome' | Persona | `${Persona}${2 | 3}`;

const MEN: Persona[] = ['strejc', 'brnak'];
const WOMEN: Persona[] = ['tetka', 'mlada'];
/** 0 for a man, 1 for a woman: which half of a Pair */
export const sideOf = (p: Persona) => (MEN.includes(p) ? 0 : 1);
const halfOf = (p: Persona) => (p === 'strejc' || p === 'tetka' ? 0 : 1);

/** each of the two voices of a sex has its own half of a list of lines */
export function own<T>(list: T[], p: Persona): T[] {
  return list.length < 2 ? list : list.filter((_, i) => i % 2 === halfOf(p));
}

/** so that neighbours do not sound like twins, three actors share each persona and its lines */
export const ACTORS = 3;
export const actorOf = (p: Persona, n: number): VoiceId => (n % ACTORS ? `${p}${((n % ACTORS) + 1) as 2 | 3}` : p);
/** the lines of a list that the n-th actor says (never none) */
export function share<T>(list: T[], n: number): T[] {
  const some = list.filter((_, i) => i % ACTORS === n % ACTORS);
  return some.length ? some : [list[n % list.length]];
}
export const part = <T>(list: T[], p: Persona, n: number) => share(own(list, p), n);

/** how a line is to be acted; a stage direction in the text such as <sad> wins over the list it is in */
export type Mood =
  | 'talk' | 'chat' | 'happy' | 'sad' | 'angry' | 'upset' | 'fear' | 'panic' | 'pain' | 'dying'
  | 'shout' | 'surprise' | 'announce' | 'read' | 'dry' | 'beg';

/** one thing somebody says */
export interface Say { v: VoiceId; t: string; m: Mood }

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
  nakup1: L(BABKA, '<happy> Tondo! Ogare! Tož už sem myslela, že tě zavřeli. <sigh> Zase.', '<sad> Nohy mě neposlouchaj, hlava mě neposlouchá a děda mě neposlouchal už zaživa.', 'Skoč mi do večerky pro nákup a hoď mi ho dom. Tady máš seznam.'),
  nakup2: L(ME, 'Rohlíky, mlíko, bylinná… a smuteční věnec?'),
  nakup3: L(BABKA, 'Ten je pro mě. Chci si ho vyzkoušet, dokud mě to baví.', 'Auto si klidně vezmi. Jen ho vrať, kde’s ho vzal. Nebo aspoň kousek vedle.'),
  nakup4: L(SHOPMAN, 'Pro babičku Libuši? Rohlíky jsou od středy, mlíko od pondělí a věnec z druhé ruky.'),
  nakup5: L(ME, '<surprise> Z druhé ruky?'),
  nakup6: L(SHOPMAN, 'Klid. <laugh> Ten první už ho nepotřebuje.'),
  nakup7: L(BABKA, 'Hodnej kluk. Tady máš pětikilo. Koláč nedostaneš, ten je na pohřeb.'),
  nakup8: L(ME, 'Na čí?'),
  nakup9: L(BABKA, 'To se uvidí. Franta v hospodě U Kance někoho shání, běž za ním.'),

  pivo1: L(FRANTA, '<fear> Tondo, katastrofa! Došlo pivo. Štamgasti začínajú mluvit o politice.', 'Pepa už řekl slovo rozpočet. Nemáme moc času.'),
  pivo2: L(ME, 'A kde to pivo je?'),
  pivo3: L(FRANTA, 'U pivovaru stojí zelená dodávka plná sudů. Šofér spí, klíčky v zapalování.', 'Jeď s citem. Když ty sudy rozbiješ, budem spolu pít vodu do smrti. Tvý.'),
  pivo4: L(FRANTA, '<laugh> Zlatej ogar! Šak sa zas nalejvá! Pepo, o rozpočtu už ani slovo.', 'Jo, a babka tě sháněla. Prej rodinná tragédie. Tvářila se spokojeně.'),

  pohreb1: L(BABKA, '<sad> <sigh> Tondo, mám smutnou zprávu. Strejda Lojza umřel.'),
  pohreb2: L(ME, '<sad> To je mi líto.'),
  pohreb3: L(BABKA, 'Mně taky. Dlužil mi tři stovky.', 'Pohřebák je v servisu, tak jsme ho přivázali na střechu Kuny. Odvez ho na hřbitov za pivovarem.', 'Jen jemně. Popruhy jsou z výprodeje a Lojza má na prstě můj prsten.'),
  pohreb4: L(ME, '<surprise> Vy jste mu ho dala?'),
  pohreb5: L(BABKA, 'Ne. Vzal si ho. Proto s ním jedeš ty, a ne cizí lidi.'),
  pohreb6: L(PRIEST, 'Drazí pozůstalí… a Tondo.', 'Lojza byl člověk, který… který byl. Amen.'),
  pohrebOk: L(BABKA, 'Krásně jsi ho dovezl. Takhle v klidu nejel ani zaživa.'),
  pohrebPar: L(BABKA, 'Vypadl jen párkrát. To on z hospody padal častějc.'),
  pohrebHodne: L(BABKA, '<upset> Vypadl tolikrát, že jsem to přestala počítat. Aspoň se naposledy pořádně proběhl.'),
  pohreb7: L(BABKA, 'Prsten mám zpátky. Tady máš za odvoz.'),

  rys1: L(RUDA, 'Starosta si koupil žlutýho Rysa. Za obecní, samozřejmě.', 'Stojí před radnicí. Přivez mi ho, dostane nový lak a nový rodný list.'),
  rys2: L(ME, '<surprise> To je krádež.'),
  rys3: L(RUDA, 'To je přerozdělování. Starosta to dělá od rána do večera a ještě za to bere plat.', 'Jen mi sem nepřitáhni policajty. Posledně chtěli kafe a dva dny neodešli.'),
  rys4: L(RUDA, 'Paráda. Přestříkám ho na mysliveckou zeleň a starosta ho nepozná ani v zrcátku.', 'Čtyři tisíce. A Franta zase brečí kvůli frajírkům s tuningem, stav se.'),

  barva1: L(FRANTA, '<angry> Pět frajírků v našlapanejch károch mi každou noc túruje pod oknem.', 'Jeden má výfuk tak velkej, že v něm bydlí kuna. Ta živá.', 'Tady máš značkovač z firemního teambuildingu. Obarvi je. Všech pět.'),
  barva2: L(ME, 'Nebude to mít dohru?'),
  barva3: L(FRANTA, 'Dohru má všechno. Tahle bude aspoň barevná. Každýho dvakrát. A ber barvičku, ne brokovnici.'),
  barva4: L(FRANTA, '<laugh> Teď svítěj i bez neonů! Tři tisíce a pivo na účet podniku.', 'Pan Kocourek se po tobě ptal. Bacha, ten nosí kravatu i v sauně.'),

  clona1: L(BOSS, 'Pane Tondo. Posaďte se. Ne, stůjte, mám novou sedačku.', 'Nejsem žádný korupčník. Jen pomáhám penězům najít domov.', 'Dnes potřebuji, aby policie hledala někoho jiného. Konkrétně vás.', 'Získejte tři hvězdy, minutu jim utíkejte a pak zmizte.'),
  clona2: L(ME, 'A když mě chytnou?'),
  clona3: L(BOSS, 'Pak se neznáme. Ani já vás, ani vy mě, ani vaše maminka vás.'),
  clona4: L(BOSS, '<happy> Výtečně. Zatímco honili vás, přestěhoval jsem účetnictví. Do kamen.', 'Pět tisíc. Na faktuře bude „poradenské služby“. Jako u všeho.'),

  zavod1: L(RUDA, 'Dneska v noci se jede Brodský okruh. Startovný platím já, ty vyhraješ.', 'Auto ti půjčím. Když rozbiješ auto, zaplatíš ho. Když sebe, platí pojišťovna.'),
  zavod2: L(ME, 'A brzdy fungujou?'),
  zavod3: L(RUDA, 'Brzdy jsou pro lidi, co si nevěřej.'),
  zavod4: L(RUDA, '<happy> No vidíš! Šest tisíc je tvejch. A to auto si klidně nech, stejně není moje.', 'Kocourek má prej životní kšeft. Já bych mu nevěřil ani dobrý den.'),

  kseft1: L(BOSS, 'Na radnici stojí zlatý havran. Patří městu. Takže tak trochu i nám.', 'Vezměte dodávku, naložte sochu a dopravte ji na nádraží. Ve vagónu sedm čekají na „zahradní nábytek“.'),
  kseft2: L(ME, 'A policie?'),
  kseft3: L(BOSS, 'Ta bude. Hodně. Zmobilizovali i strážmistra v důchodu.'),
  kseft4: L(BOSS, '<happy> Nádhera! Mimochodem, ten havran je sádrový a jen natřený bronzem.'),
  kseft5: L(ME, '<surprise> Cože?!'),
  kseft6: L(BOSS, 'Klid. Pojištěný je jako zlatý. Vítejte ve firmě, partnere. Padesát tisíc, doklad nečekejte.'),
  kseft7: L(BABKA, '<happy> Tondo! Viděla jsem tě v televizi. Konečně jsi někdo. Zítra mi přivezeš uhlí, hvězdo.'),
};

// ---------------------------------------------------------------- people in the street

/** what each of them mutters while walking about */
export const CHAT: Record<Persona, string[]> = {
  strejc: [
    'Tož vítám. Jak sa daří? Mě bolí všecko, ale jinak dobrý.',
    'Slivovica je lék. Doktor ju zakázal, tak ju piju potajmu.',
    'Letos trnky neurodily. Budeme pálit z toho, co kdo vyhodí.',
    'Za mojich časů stálo pivo dvě koruny. A chutnalo jak za tři.',
    'Stará sa furt ptá, kde su. Šak su tady! Bohužel.',
    'Soused si koupil traktor. Nemá pole. Má ale závist.',
    'Včera byla zabíjačka. Pašík to nesl statečně. Švagr ne.',
    'Já už nepiju. Enom ochutnávám. Od rána do večera.',
    'Šak počkaj, až ti bude sedumdesát. Budeš čůrat na etapy.',
  ],
  brnak: [
    'Šalina zase nejede. Tak du pěšky, jak nějakej chudák.',
    'Čórli mi šalinkartu. Teď jezdím načerno a s čistým svědomím.',
    'Hoknu hledám už třetí rok. Dobře se potvora schovává.',
    'Na Prýglu sem viděl sumca většího jak moja bývalá.',
    'Love nemám, ale mám názor. A ten je zadara.',
    'Dneska sem se probudil v cizích bačkorách. Neřeš.',
    'Borec, ta čurina včera byla maso. Nepamatuju si nic.',
    'V hospodě mi řekli, ať už nechodím. Tak tam jezdím šalinou.',
    'Augle mám červený jak králík. Z práce to není.',
  ],
  tetka: [
    'Slyšeli ste? Jarčina cérka chodí s účetním. Chudinka.',
    'Já nejsu drbna, ale Pepa od Nováků nosí dva týdny jedny tepláky.',
    'Frgálů sem napekla. Můj je sežral i s plechem.',
    'Náš dědek usnul u televize v roce devadesát šest. Nebudíme ho, šetříme.',
    'Ty ceny! Vajíčko stojí jak malý auto a slepica dělá, že za to nemože.',
    'Kostel je plnej enom na Vánoce. Hospoda furt.',
    'Sousedka má novej kožich. Já mám novej důvod ju nenávidět.',
    'Chlap sa pozná podle toho, jak dlouho vydrží na záchodě. Můj je přeborník.',
    'Stařenka suší nějaký bylinky. Jaký, to sa neví. Ale směje sa celej den.',
  ],
  mlada: [
    'Kámo, po třech týdnech mi napsal čus. Co to jako znamená?',
    'Sem na dietě. Jím enom to, co vidím.',
    'Nájem stojí víc než moje ledvina. A tu už sem prodala.',
    'Zkoušku mám zítra. Dneska sem otevřela skripta. A zase zavřela.',
    'Šalina mi ujela před nosem. Řidič se mi díval do očí a smál sa.',
    'Na seznamce mi chlap napsal, že sem jak rohlík. Křupavá, nebo za tři koruny?',
    'Máma volala, jestli mám co jíst. Mám. Suchej chleba a sebevědomí.',
    'Bydlím se šesti holkama a jedním sporákem. Je to válka.',
    'Ten kebab byl tak čerstvej, že ráno eště mečel.',
  ],
};

/** two people stopping for a word: who, and the lines, turn and turn about */
export const TALKS: { who: [Persona, Persona]; lines: string[] }[] = [
  { who: ['strejc', 'brnak'], lines: ['Tož ogare, kam pádíš?', 'Do hokny, strejdo.', 'V sobotu? Šak dneska je neděla.', 'Tak to sem v prdeli už druhej den.'] },
  { who: ['strejc', 'tetka'], lines: ['Boženo, kde máš starýho?', 'Leží.', 'Nemocnej?', 'Ne. Vožralej, jak zákon káže.', 'Tož to je zdravej.'] },
  { who: ['tetka', 'mlada'], lines: ['Cérko, a kdy už bude ta svatba?', 'Až najdu chlapa.', 'Šak jich je plná hospoda!', 'No právě, teto.'] },
  { who: ['brnak', 'mlada'], lines: ['Čus, nemáš love na šalinu?', 'Kámo, šalina nejede.', 'Tak na pivo. To jede vždycky.'] },
  { who: ['strejc', 'brnak'], lines: ['Viděls to? Starosta si před radnicu postavil nový bourák.', 'Jo, a hnedka mu na něj nasral holub.', 'No to sedlo jak prdel na hrnec!'] },
  { who: ['mlada', 'tetka'], lines: ['Teto, půjčíte mi na nájem?', 'A kolik?', 'Patnáct tisíc.', 'Tož si běž sednout na chodník. Čepicu ti půjčím.'] },
  { who: ['tetka', 'strejc'], lines: ['Pepo, tebe sem neviděla od pohřbu.', 'Čího?', 'Tvýho. Prej si umřel.', 'Tož to mi nikdo neřek. Ráno sem šel normálně na pivo.'] },
  { who: ['brnak', 'tetka'], lines: ['Paní, nevíte, kde je tu hospoda?', 'Běž po čuchu, ogare.', 'Po čuchu cítím enom vás.', '<angry> Ty drzoune! Šak sem se v neděli koupala!'] },
  { who: ['mlada', 'brnak'], lines: ['Proč smrdíš jak popelnica za kebabem?', 'Protože sem tam spal.', 'Fuj. A vyspal ses aspoň?', 'Královsky. Dostal sem aj snídani.'] },
  { who: ['strejc', 'tetka'], lines: ['Ta slivovica od Franty je taková, že po ní aj slepice kokrhá.', 'To není slivovica, to je ředidlo.', 'Šak proto je tak laciná.'] },
  { who: ['brnak', 'strejc'], lines: ['Strejdo, váš pes mi pochcal bágl.', 'Tož to je na štěstí.', 'Na čí štěstí?', 'Na moje. Mohl pochcat mě.'] },
  { who: ['tetka', 'mlada'], lines: ['Slyšela si, že farář sází na fotbal?', 'Aspoň se za to může pomodlit.', 'Modlil sa. Prohrál sbírku i zvony.'] },
  { who: ['mlada', 'strejc'], lines: ['Dědo, nevíte, kde je tu internet?', 'Kdo?', 'Internet!', 'Tož běž do hospody. Franta ví všecko.'] },
];

export const SCARED: Pair[] = [
  ['<scream> Ježíšmarjá!', '<scream> Ježíšmarjá!'],
  ['Bacha, mám novej kyčel!', 'Bacha, mám novej kyčel!'],
  ['Kam čumíš, vole?!', 'Kam čumíš, vole?!'],
  ['Koukej na cestu, formulo!', 'Koukej na cestu, formulo!'],
  ['Ten řidičák si vyhrál v tombole?', 'Ten řidičák si vyhrál v tombole?'],
  ['Já eště nechcu! Mám rozpečenej koláč!', 'Já eště nechcu! Mám rozpečenej koláč!'],
  ['Brzda je ta prostřední!', 'Brzda je ta prostřední!'],
  ['<scream> Nejsu kuželka!', '<scream> Nejsu kuželka!'],
];

export const HIT: Pair[] = [
  ['Au! Můj oblíbenej kyčel!', 'Au! Můj oblíbenej kyčel!'],
  ['Díky! Zítra nemusím do hokny.', 'Díky! Zítra nemusím do hokny.'],
  ['Viděl sem tunel. Na konci byla trafika.', 'Viděla sem tunel. Na konci byla trafika.'],
  ['Tohle bude na nemocenskou. Paráda!', 'Tohle bude na nemocenskou. Paráda!'],
  ['Proběhl mi život před očima. Nuda.', 'Proběhl mi život před očima. Nuda.'],
  ['Pojišťovna z tebe bude mít radost.', 'Pojišťovna z tebe bude mít radost.'],
  ['Ty kráso, letěl sem jak šalina z kopca!', 'Ty kráso, letěla sem jak šalina z kopca!'],
  ['Řekněte manželce, že to její kafe je hnusný.', 'Řekněte manželovi, že ten jeho guláš je hnusnej.'],
  ['Nic mi není. Teda nic novýho.', 'Nic mi není. Teda nic novýho.'],
  ['Aspoň mám o čem kecat na Silvestra.', 'Aspoň mám o čem kecat na Silvestra.'],
];

/** a fist, a shovel */
export const PUNCHED: Pair[] = [
  ['<scream> Au, ty vole! To bolelo jak sviňa!', '<scream> Au, ty vole! To bolelo jak sviňa!'],
  ['Jau! To sedlo jak prdel na hrnec!', 'Jau! To sedlo jak prdel na hrnec!'],
  ['Co blbneš, kámo?! Mám křehký kosti!', 'Co blbneš, kámo?! Mám křehký kosti!'],
  ['Moje zuby! Teda ty falešný.', 'Moje zuby! Teda ty falešný.'],
  ['Takovou facku sem nedostal od tchyně!', 'Takovou facku sem nedostala od tchyně!'],
  ['Pozor na ledviny! Ty mám na splátky!', 'Pozor na ledviny! Ty mám na splátky!'],
  ['<laugh> To je všecko? Babka od Nováků mlátí líp!', '<laugh> To je všecko? Babka od Nováků mlátí líp!'],
  ['<angry> Počkaj, ty chachare! Vrátím ti to i s úrokama!', '<angry> Počkaj, ty chachare! Vrátím ti to i s úrokama!'],
];

/** getting up again */
export const ANGRY: Pair[] = [
  ['Volám policajty! Až mi dobijou mobil.', 'Volám policajty! Až mi dobijou mobil.'],
  ['<angry> Já si tě pamatuju! Teda do večera.', '<angry> Já si tě pamatuju! Teda do večera.'],
  ['Za tohle ti dám na internetu jednu hvězdičku!', 'Za tohle ti dám na internetu jednu hvězdičku!'],
  ['<angry> Ty hovado jedno dřevěný!', '<angry> Ty hovado jedno dřevěný!'],
  ['Moje brejle! Teď nevidím, komu nadávám!', 'Moje brejle! Teď nevidím, komu nadávám!'],
  ['<angry> Eště sem neumřel, ty jelito!', '<angry> Eště sem neumřela, ty jelito!'],
  ['<angry> Tož počkaj, ogare, já si tě najdu!', '<angry> Tož počkaj, ogare, já si tě najdu!'],
];

export const CARJACK: Pair[] = [
  ['Moje auto! Teda leasingovky…', 'Moje auto! Teda leasingovky…'],
  ['<angry> Zloděj! Vrať mi aspoň deku z kufru!', '<angry> Zloděj! Vrať mi aspoň deku z kufru!'],
  ['V kufru mám kapra! Živýho!', 'V kufru mám kapra! Živýho!'],
  ['To auto umřelo už v roce dva tisíce devět, hodně štěstí!', 'To auto umřelo už v roce dva tisíce devět, hodně štěstí!'],
  ['Brzdy nefungujou! Enom abys věděl!', 'Brzdy nefungujou! Enom abys věděl!'],
  ['Eště sem za něj nezaplatil ani první splátku!', 'Eště sem za něj nezaplatila ani první splátku!'],
];

export const PAINTED: Pair[] = [
  ['Moje jediná pohřební bunda!', 'Moje jediný pohřební šaty!'],
  ['Teď vypadám jako kraslice!', 'Teď vypadám jako kraslice!'],
  ['To nepůjde vyprat! Ani vyžehlit!', 'To nepůjde vyprat! Ani vyžehlit!'],
  ['Paintball?! V mým věku?!', 'Paintball?! V mým věku?!'],
  ['Konečně trochu barvy v tomhle městě.', 'Konečně trochu barvy v tomhle městě.'],
  ['Zrovna sem šel z čistírny!', 'Zrovna sem šla od kadeřnice!'],
];

export const HONKED: Pair[] = [
  ['Jo, jo, vidím tě!', 'Jo, jo, vidím tě!'],
  ['<angry> Zatrub si doma, frajere!', '<angry> Zatrub si doma, frajere!'],
  ['Mám ucpaný uši, zatrub znova!', 'Mám ucpaný uši, zatrub znova!'],
  ['To je pohřební pochod? Ne? Škoda.', 'To je pohřební pochod? Ne? Škoda.'],
  ['Netrub, spí mi noha!', 'Netrub, spí mi noha!'],
  ['Trub si, trub. Šak já sa neposunu.', 'Trub si, trub. Šak já sa neposunu.'],
  ['Co troubíš, si slon?!', 'Co troubíš, si slon?!'],
];

/** somebody is shooting */
export const GUNFIRE: Pair[] = [
  ['<scream> Střílí sa! Silvestr je letos dřív!', '<scream> Střílí sa! Silvestr je letos dřív!'],
  ['<scream> Schovejte sa, šílenec!', '<scream> Schovejte sa, šílenec!'],
  ['Zavolejte policajty! Nebo radši rovnou pohřebáky!', 'Zavolejte policajty! Nebo radši rovnou pohřebáky!'],
  ['Já mám enom lístek do tomboly, neberte mi ho!', 'Já mám enom lístek do tomboly, neberte mi ho!'],
  ['<scream> Do prdele, zrovna mám čistý gatě!', '<scream> Do prdele, zrovna mám čistou halenku!'],
  ['Jé, ohňostroj! Teda ne!', 'Jé, ohňostroj! Teda ne!'],
];

export const SHOT: Pair[] = [
  ['<scream> Au! To nebylo v ceně!', '<scream> Au! To nebylo v ceně!'],
  ['Vy mě střílíte? A bez formuláře?!', 'Vy mě střílíte? A bez formuláře?!'],
  ['Mě nikdo nestřílel od vojny!', 'Mě nikdo nestřílel od svatby!'],
  ['<scream> Kurňa, mám díru v bundě!', '<scream> Kurňa, mám díru v kabátě!'],
];

export const CARPED: Pair[] = [
  ['<surprise> Kaprem?! Zrovna o Vánocích?!', '<surprise> Kaprem?! Zrovna o Vánocích?!'],
  ['Aspoň to nebyla tlačenka!', 'Aspoň to nebyla tlačenka!'],
  ['Dostal sem kapra. Konečně nějakej dárek.', 'Dostala sem kapra. Konečně nějakej dárek.'],
  ['Kaprem po hubě! To sem eště nezažil.', 'Kaprem po hubě! To sem eště nezažila.'],
];

export const LASTWORDS: Pair[] = [
  ['Tchyně… dostane… všecko…', 'Snacha… dostane… všecko…'],
  ['Řekněte… že sem platil…', 'Řekněte… že sem platila…'],
  ['Aspoň… nemusím… na poštu…', 'Aspoň… nemusím… na poštu…'],
  ['Zhasněte… elektřina je drahá…', 'Zhasněte… elektřina je drahá…'],
  ['Kdo teď… nakrmí… mýho kapra…', 'Kdo teď… nakrmí… mýho kapra…'],
  ['Já sem… eště měl… slevovej kupon…', 'Já sem… eště měla… slevovej kupon…'],
];

/** somebody is aiming at me */
export const AIMED: Pair[] = [
  ['Proč na mě míříte?! Mám v pátek kolonoskopii!', 'Proč na mě míříte?! Mám v pátek kolonoskopii!'],
  ['Neblbněte! Mám doma rozpečenou bábovku!', 'Neblbněte! Mám doma rozpečenou bábovku!'],
  ['Nestřílejte, su enom komparz!', 'Nestřílejte, su enom komparz!'],
  ['Šak sem eště neochutnal letošní slivovicu!', 'Šak sem eště neochutnala letošní slivovicu!'],
  ['Tohle mi v horoskopu nenapsali!', 'Tohle mi v horoskopu nenapsali!'],
  ['Dobrý, dobrý! Vemte si aj stařenku!', 'Dobrý, dobrý! Vemte si aj stařečka!'],
];

export const ROBBED: Pair[] = [
  ['Dobře, dobře! Jsou tam enom účtenky a fotka tchyně!', 'Dobře, dobře! Jsou tam enom účtenky a fotka vnoučat!'],
  ['Vemte si to, stejně je to prázdný!', 'Vemte si to, stejně je to prázdný!'],
  ['Tady máte! A pozdravujte exekutora, byl tu dřív.', 'Tady máte! A pozdravujte exekutora, byl tu dřív.'],
  ['Berte, borče, ale slevový kupony mi nechte!', 'Berte, borče, ale slevový kupony mi nechte!'],
];

export const BAIL: Pair[] = [
  ['<angry> Moje karoserie! Já vystupuju!', '<angry> Moje karoserie! Já vystupuju!'],
  ['Já mám enom povinný ručení!', 'Já mám enom povinný ručení!'],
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
  bumCigo: 'Tady máš cígo.',
  bumRohlik: 'Koupím ti rohlík.',
  bumStovka: 'Tady máš stovku.',
  bumNo: 'Dneska nic nemám.',
  bumWork: 'Běž makat!',
} as const;
export type AskId = keyof typeof ASK;

/** other ways Tonda puts the same question (the button keeps the plain one) */
export const ASK_ALT: Record<AskId, string[]> = {
  how: ['Tak co, jak to de?', 'Čus, eště dýcháte?'],
  work: ['Nemáte nějakou hoknu? Beru aj nelegální.', 'Nevíte o kšeftu? Babka mě živí enom koláčama.'],
  gnome: ['Neběžel tady zlatej trpaslík?', 'Hledám trpaslíka. Dlužím mu vysvětlení.'],
  gun: ['Kde tu prodávaj věci, co bolej?', 'Nevíte, kde seženu něco na zajíce? Na velký zajíce.'],
  money: ['Nemáte pětku? Na důchod.', 'Půjčíte kilo? Vrátím po smrti.'],
  joke: ['Dáte si vtip? Je zadara.', 'Mám fór. Smát se nemusíte, ale bylo by to hezký.'],
  rob: ['Navalte peněženku. <breath> Jestli můžete.', 'Tohle je přepadení. Teda takový menší.'],
  copHello: ['Dobrý den, šéfe zákona.', 'Pane strážníku, vy dneska vypadáte unaveně.'],
  copDeal: ['A kdybych měl obálku?', 'Nechcete to vyřešit po sousedsku?'],
  copTime: ['Nevíte, kolik je? Prodal jsem hodinky.'],
  bumCigo: ['Na, zapal si.'],
  bumRohlik: ['Dám ti rohlík. Čerstvej, od středy.'],
  bumStovka: ['Tady máš kilo. A neutrácej to za jídlo.'],
  bumNo: ['Sorry, su na tom stejně.'],
  bumWork: ['A co takhle práce, hm?'],
};

export const HOW: Pair[] = [
  ['Blbě. Díky za optání, na to sa ptajú enom exekutoři.', 'Blbě. Díky za optání, na to sa ptajú enom exekutoři.'],
  ['Líp než minulej tejden. To sem byl na operaci.', 'Líp než minulej tejden. To sem byla na operaci.'],
  ['Bolí mě koleno, takže bude pršet. Nebo sněžit. Nebo nic.', 'Bolí mě koleno, takže bude pršet. Nebo sněžit. Nebo nic.'],
  ['Skvěle! Zdražili úplně všecko.', 'Skvěle! Zdražili úplně všecko.'],
  ['Stará odjela k matce. Takže krásně.', 'Starej je na rybách. Takže krásně.'],
  ['Stojím, dýchám, neplatím. Ideál.', 'Stojím, dýchám, neplatím. Ideál.'],
];

export const WORK: Pair[] = [
  ['Běžte tam, kde svítí ten žlutej kruh. Tam furt někdo potřebuje blbca.', 'Běžte tam, kde svítí ten žlutej kruh. Tam furt někdo potřebuje blbca.'],
  ['Koukněte na žlutou značku. Platí sa tam v koláčích a ve výčitkách.', 'Koukněte na žlutou značku. Platí sa tam v koláčích a ve výčitkách.'],
  ['Zkuste žlutou značku. Akorát u soudu sa to pak blbě vysvětluje.', 'Zkuste žlutou značku. Akorát u soudu sa to pak blbě vysvětluje.'],
  ['Hokna? Žlutej kroužek, borče. Ale já sem vás neviděl.', 'Hokna? Žlutej kroužek, borče. Ale já sem vás neviděla.'],
];
export const NOWORK: Pair = ['Práci? Vy? Šak ste už vyřídil celý město.', 'Práci? Vy? Šak ste už vyřídil celý město.'];

/** which way to walk, the eight points of the compass, clockwise from east */
export const DIRS = ['na východ', 'na jihovýchod', 'na jih', 'na jihozápad', 'na západ', 'na severozápad', 'na sever', 'na severovýchod'];
export const GNOMEDIR: Pair[] = DIRS.map((d) => [`Viděl sem ho! Běžte ${d}. A nedívejte sa mu do očí.`, `Viděla sem ho! Běžte ${d}. A nedívejte sa mu do očí.`] as Pair);
export const NOGNOME: Pair = ['Trpaslíky? Vy už je máte všecky, nedělejte ze mě blbca.', 'Trpaslíky? Vy už je máte všecky, nedělejte ze mě blbku.'];

export const GUNS: Pair[] = [
  ['V železářství U Reza. Prodává hřebíky a věci, co hřebíky nepotřebujou.', 'V železářství U Reza. Prodává hřebíky a věci, co hřebíky nepotřebujou.'],
  ['U Reza v železářství. Enom mluvte nahlas, je nahluchlej od zkoušení zboží.', 'U Reza v železářství. Enom mluvte nahlas, je nahluchlej od zkoušení zboží.'],
];

export const GIVE: Pair[] = [
  ['Tady máte dvacku. <angry> Ale ne na chlast!', 'Tady máte dvacku. <angry> Ale ne na chlast!'],
  ['Mám enom tohle. Šetřil sem si na pohřeb.', 'Mám enom tohle. Šetřila sem si na pohřeb.'],
  ['Vemte si. Stejně to jsou drobný z kostelní sbírky.', 'Vemte si. Stejně to jsou drobný z kostelní sbírky.'],
];
export const REFUSE: Pair[] = [
  ['Drobný mám akorát na hajzl. A ten je zavřenej.', 'Drobný mám akorát na hajzl. A ten je zavřenej.'],
  ['Mladej, vypadáte jako poslanec. Nic.', 'Mladej, vypadáte jako poslanec. Nic.'],
  ['Tož běž do hokny, ogare!', 'Tož běž do hokny, ogare!'],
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
  ['Ten sem slyšel už v osmdesátým devátým.', 'Ten sem slyšela už v osmdesátým devátým.'],
  ['<laugh> Dobrý. Teda špatný. Ale dobrý.', '<laugh> Dobrý. Teda špatný. Ale dobrý.'],
  ['<laugh> Tož to musím říct tchyni. Ta to nepřežije.', '<laugh> Tož to musím říct tchyni. Ta to nepřežije.'],
  ['Za takový vtipy by se měly dávat pokuty.', 'Za takový vtipy by se měly dávat pokuty.'],
];

// ---------------------------------------------------------------- the man who needs a smoke

export const BUM_CALL = [
  'Šéfe! Nemáš chálku? Od rána sem neměl nic. Enom jednu slivovicu, a ta sa nepočítá.',
  'Borče, nemáš cígo?',
  'Nemáš cíígo? Aspoň vajgla, šéfíku!',
  'Hoď love na chálku, kámo. Aspoň polovička nepude na chlast.',
  'Psst! Nemáš rohlík? Beru aj z pondělka.',
  'Nemáš drobný? Šetřím na vilu v Chorvatsku.',
  'Šéfíku, kup mi pivo. Budu ti za to držet palce.',
  'Ej, ty! Vypadáš bohatě. Teda bohatějc než já.',
  'Pane doktore! Nemáš drobný na nový játra?',
  'Dej kilo, ať mám na Silvestra. Nebo aspoň na pondělí.',
];
export const BUM_BYE = [
  'No jasně, běž. Určitě máš schůzku s bohatším bezďákem.',
  '<angry> Šak já si tě zapamatuju, lakomče!',
  'Dobrý, dobrý. Umřu hlady a budeš to mít na triku.',
];
export const BUM_HURT = [
  '<scream> Au! Si normální? Šak já su už tak dost rozbitej!',
  'Jau! To sedlo jak prdel na hrnec! Teď mi dlužíš aspoň guláš.',
  '<angry> Bít bezďáka?! To sa v Brně nedělá! Teda moc.',
];
export const BUM_AIMED = 'Nestřílej, šéfe! Nemám co ztratit. Akorát tyhle bačkory.';
export const BUM_LAST = 'Tož… konečně sa vyspím…';
export const BUM_REPLY: Record<'bumCigo' | 'bumRohlik' | 'bumStovka' | 'bumNo' | 'bumWork', string[]> = {
  bumCigo: ['<happy> Si anděl! Až budu bohatej, koupím ti celej karton. Takže nikdy.', '<happy> Cígo! Tož tohle je lepší než Vánoce.'],
  bumRohlik: ['<sad> Rohlík? Holej? Tož dík. Aspoň si ho osolím slzama.', '<happy> Rohlík! Schovám si ho na horší časy. Teda na odpoledne.'],
  bumStovka: ['<happy> Stovka?! Bude chálka, cígo a možná aj vana!', '<happy> Kilo! Chlape, ty si ze zlata jak ten trpaslík!'],
  bumNo: ['<sad> Nemáš? Tož to sme na tom stejně. Sedni si vedle, kámo.', '<upset> Nic? Ani vajgla? Ty si chudší než já!'],
  bumWork: ['<laugh> Makat? Já su na dovolený od roku devadesát tři!', '<angry> Makat?! Já si tady aspoň sedím poctivě!'],
};
export const BUM_POOR = 'Šak nemáš ani ty! Pojď, budem žebrat spolu.';
export const BUM_GNOME = DIRS.map((d) => `A za to ti povím tajemství. Zlatej trpaslík je ${d}.`);
export const BUM_NOGNOME = 'A trpaslíky máš všecky, ty hamoune.';

// ---------------------------------------------------------------- police

export const COP_SHOUTS = [
  '<angry> Stát, policie!',
  'Stůj, nebo budu psát!',
  'Zastavte, mám hlad a chcu domů!',
  'Doklady! Nebo aspoň klobásu!',
  'Já mám za deset minut padla!',
  '<angry> Stůj, ty jelito jedno!',
  'Borče, neutíkej, já mám plochý nohy!',
  'Stát! Mám nový boty a nechce se mi běhat!',
  'Zastav, nebo to řeknu tvojí mamce!',
  '<angry> Stůj, hajzle, nebo ti napíšu pokutu aj za dýchání!',
  'Policie! Polož to! Ať je to cokoliv!',
];
export const COP_GUN = [
  '<angry> Odhoďte tu rachejtli!',
  '<angry> Stůjte, nebo budu střílet! A tentokrát se trefím!',
  'Zbraň na zem! A opatrně, ať neupadne!',
  'Ruce nahoru! Obě, neošiďte to!',
  'Mám pistol a nebojím se ji začít hledat!',
  '<angry> Ruce vzhůru, nebo střílím! Teda zkusím to!',
];
export const COP_CARP = '<angry> Kapra na zem! Pomalu!';
export const COP_HIT = ['<scream> Strážník v ohrožení! Pošlete posily a svačinu!', 'Au! Tohle mi nezaplatí!'];
export const COP_DOWN = 'Já měl… za pět minut… padla…';

export const COP_HELLO = ['Jaký dobrý, když vás vidím?', 'Choďte, občane. Mám za deset minut padla.'];
export const COP_DEAL = 'Tisícovka za hvězdičku a nepamatuju si ani vlastní jméno.';
export const COP_POOR = 'Bez peněz si pamatuju všecko. Ruce za hlavu!';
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
  'Doprava: šalina číslo jedna nejede. Řidič si šel pro párek.',
  'Od přehrady hlásí: voda je zelená, sumci spokojení.',
  'Nehoda: traktor srazil lavičku. Lavička je v umělém spánku.',
  'Upozornění: po Brodě chodí muž s lopatou. Nejde o údržbu silnic.',
  'Farnost hledá nového kostelníka. Starý našel mešní víno.',
  'Úřad práce hlásí rekord: jeden člověk si opravdu přišel pro práci.',
  'Nejstarší občanka prozradila recept na dlouhověkost: nemít co ztratit.',
  'Z potoka vylovili lednici. Byla plná. Nikdo se k ní nehlásí.',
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
export const BARKS = [
  'Tumáš!', 'Za babku!', 'Promiň! <laugh> Teda ne!', 'To máš za ten účet!', 'Šťastný a veselý!', 'Na, ty trubko!',
  'Máš to aj s mašlí!', 'Pozdravuj Ježíška!', 'Tohle je za strejdu Lojzu!', 'Neber si to osobně!', 'Tohle bude bolet! Teda tebe.', 'Veselý Vánoce, šmejde!',
];

export const CAR_QUIPS: Record<string, string[]> = {
  kuna: ['Jede to. Většinou.', 'Kufr voní po babičce.', 'Klimatizace: okénko.', 'Rádio chytá enom duchy.'],
  jezevec: ['Najeto šest set tisíc, na tachometru devadesát.', 'Poctivý diesel. Smrdí upřímně.', 'Pod sedačkou něco žije.'],
  rys: ['Na leasing. Dvě splátky po termínu.', 'Spotřeba: ano.', 'Sedačky po někom, kdo moc spěchal.', 'Voní to po kokosu a podvodech.'],
  mravenec: ['Instalatéři Zeman a synovec. Synovec je asi pořád vzadu.', 'Vzadu něco cinká. Snad trubky.'],
  bizon: ['Brzdy jsou objednaný. Dorazí na jaře.', 'Couvat zásadně naslepo.'],
  taxi: ['Taxametr počítá i city.', 'Voňavý stromeček z roku devadesát čtyři.', 'Zadní sedačka zažila hrozný věci.'],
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
  'Mám všecko. Co nemám, to ti udělám z trubky.',
  'Zavři, táhne. A policajti taky.',
  'Nový zboží! Trochu použitý, ale enom jednou.',
];
export const REZA_SOLD = [
  'Výborná volba. Účtenku nevystavuju, tiskárna je na zabíjačce.',
  'A kdyby se někdo ptal, koupil jste to u konkurence.',
  'Na to je záruka dva roky. Nebo dvacet sekund.',
  'Hlavně to nezkoušej tady. Posledně mi ulítla výloha.',
  'Dík. Kdyby to nefungovalo, tak to po něm hoď.',
];
export const REZA_POOR = 'Bez peněz ani hřebík.';

// ---------------------------------------------------------------- everything, for the voice generator

const TAG_MOODS: [string, Mood][] = [
  ['<scream>', 'panic'], ['<angry>', 'angry'], ['<sad>', 'sad'], ['<fear>', 'fear'], ['<upset>', 'upset'],
  ['<happy>', 'happy'], ['<laugh>', 'happy'], ['<surprise>', 'surprise'],
];
const moodOf = (t: string, list: Mood): Mood => {
  // a scream in a line that hurts is still pain
  if (list === 'pain' || list === 'dying' || list === 'fear') return list;
  return TAG_MOODS.find(([tag]) => t.includes(tag))?.[1] ?? list;
};

/** every (voice, text) pair the game can say */
export function allSays(): Say[] {
  const out: Say[] = [];
  const add = (v: VoiceId, m: Mood, ...ts: string[]) => {
    for (const t of ts) out.push({ v, t, m: moodOf(t, m) });
  };
  const each = (fn: (p: Persona, n: number) => void) => {
    for (const p of [...MEN, ...WOMEN]) for (let n = 0; n < ACTORS; n++) fn(p, n);
  };
  // a list of pairs: each actor records their own share of it
  const pairs = (m: Mood, ...lists: Pair[][]) => {
    for (const list of lists) each((p, n) => {
      for (const pair of part(list, p, n)) add(actorOf(p, n), m, pair[sideOf(p)]);
    });
  };
  for (const lines of Object.values(SCRIPT)) for (const l of lines) add(l.voice, 'talk', l.text);
  each((p, n) => add(actorOf(p, n), 'chat', ...share(CHAT[p], n)));
  // a conversation is recorded by one actor on each side (see street.ts)
  TALKS.forEach((t, k) => t.lines.forEach((line, i) => add(actorOf(t.who[i % 2], k), 'chat', line)));
  pairs('fear', SCARED, AIMED, ROBBED);
  pairs('pain', HIT, PUNCHED, SHOT);
  pairs('angry', ANGRY, CARJACK, HONKED, BAIL, RAGE);
  pairs('upset', PAINTED, REFUSE);
  pairs('panic', GUNFIRE);
  pairs('surprise', CARPED);
  pairs('dying', LASTWORDS);
  pairs('chat', HOW, WORK, GUNS, GIVE, HELLO, BYE);
  pairs('happy', LAUGH);
  // these are asked for by name, so every actor needs all of them
  each((p, n) => {
    for (const pair of [NOWORK, NOGNOME, ...GNOMEDIR]) add(actorOf(p, n), 'chat', pair[sideOf(p)]);
  });
  // a passenger is cast to suit the destination (see fareVoice)
  Object.values(TO).forEach((t, i) => {
    add(actorOf(MEN[i % 2], fareActor(i)), 'chat', t);
    add(actorOf(WOMEN[i % 2], fareActor(i)), 'chat', t);
  });
  add('bezdak', 'beg', ...BUM_CALL);
  add('bezdak', 'upset', ...BUM_BYE);
  add('bezdak', 'pain', ...BUM_HURT);
  add('bezdak', 'fear', BUM_AIMED);
  add('bezdak', 'dying', BUM_LAST);
  add('bezdak', 'chat', ...Object.values(BUM_REPLY).flat(), BUM_POOR, ...BUM_GNOME, BUM_NOGNOME);
  add('tonda', 'chat', ...Object.entries(ASK).filter(([k]) => k !== 'rob').map(([, t]) => t));
  add('tonda', 'chat', ...Object.entries(ASK_ALT).filter(([k]) => k !== 'rob').flatMap(([, ts]) => ts));
  add('tonda', 'angry', ASK.rob, ...ASK_ALT.rob);
  add('tonda', 'happy', ...JOKES);
  add('tonda', 'talk', ...Object.values(PICKUP));
  add('tonda', 'shout', ...BARKS);
  add('tonda', 'dry', ...Object.values(CAR_QUIPS).flat());
  for (const v of ['cop', 'cop2'] as const) {
    add(v, 'shout', ...COP_SHOUTS, ...COP_GUN, COP_CARP);
    add(v, 'pain', ...COP_HIT);
    add(v, 'dying', COP_DOWN);
    add(v, 'dry', ...COP_HELLO, COP_DEAL, COP_TIME);
    add(v, 'angry', COP_POOR);
    add(v, 'chat', COP_CLEAN);
  }
  add('narr', 'announce', ...Object.values(NARR), ...Object.values(TITLES));
  add('narr', 'dry', ...BUSTED, ...WASTED);
  add('news', 'read', ...NEWS_IDLE, ...NEWS_STARS, NEWS_SHOOTING, NEWS_RAIN, ...Object.values(NEWS_AFTER));
  add('dj', 'announce', ...STATION_LINES);
  add('gnome', 'chat', ...GNOMES);
  add('reza', 'talk', ...REZA_HELLO, ...REZA_SOLD);
  add('reza', 'upset', REZA_POOR);
  return out;
}

/** which passenger has the i-th destination recorded */
const fareActor = (i: number) => Math.floor(i / 2) % ACTORS;
export function fareVoice(place: string, female: boolean): { persona: Persona; actor: number } {
  const i = Math.max(0, Object.keys(TO).indexOf(place));
  return { persona: (female ? WOMEN : MEN)[i % 2], actor: fareActor(i) };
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
