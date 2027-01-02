/**
 * Every spoken line in Vraní Brod. The voice clips are generated from this file
 * (tools/lines.ts → voice/lines.json → CI), so keep the lines static: no numbers
 * or names glued in at run time.
 *
 * The town talks common Czech, the village (Dolní Prdelice) talks Moravian.
 */

/**
 * The people in the street: an old man and an auntie from the village (strejc,
 * tetka), a man and a young woman from town (brnak, mlada — the ids stay from
 * the times when they came from Brno).
 */
export type Persona = 'strejc' | 'brnak' | 'tetka' | 'mlada';

export type VoiceId =
  | 'tonda' | 'babka' | 'franta' | 'ruda' | 'boss' | 'shop' | 'priest' | 'reza'
  | 'cop' | 'cop2' | 'bezdak' | 'narr' | 'news' | 'dj' | 'gnome' | Persona | `${Persona}${2 | 3}`;

export type Region = 'town' | 'village';
export const regionOf = (p: Persona): Region => (p === 'strejc' || p === 'tetka' ? 'village' : 'town');
/** 0 for a man, 1 for a woman: which half of a Pair */
export const sideOf = (p: Persona) => (p === 'strejc' || p === 'brnak' ? 0 : 1);
/** who lives where: [man, woman] */
export const FOLK: Record<Region, [Persona, Persona]> = { town: ['brnak', 'mlada'], village: ['strejc', 'tetka'] };

/** so that neighbours do not sound like twins, three actors share each persona and its lines */
export const ACTORS = 3;
export const actorOf = (p: Persona, n: number): VoiceId => (n % ACTORS ? `${p}${((n % ACTORS) + 1) as 2 | 3}` : p);
/** the lines of a list that the n-th actor says (never none, unless there are none) */
export function share<T>(list: T[], n: number): T[] {
  if (!list.length) return [];
  const some = list.filter((_, i) => i % ACTORS === n % ACTORS);
  return some.length ? some : [list[n % list.length]];
}

/** how a line is to be acted; a stage direction in the text such as <sad> wins over the list it is in */
export type Mood =
  | 'talk' | 'chat' | 'happy' | 'sad' | 'angry' | 'upset' | 'fear' | 'panic' | 'pain' | 'dying'
  | 'shout' | 'surprise' | 'announce' | 'read' | 'dry' | 'beg';

/** one thing somebody says */
export interface Say { v: VoiceId; t: string; m: Mood }

/** a line that differs for a man and a woman */
export type Pair = [male: string, female: string];
/** what townsfolk say about something, and what the village says */
export interface Reaction { town: Pair[]; village: Pair[] }

/** the same line for both sexes, unless a second one is given */
const p = (m: string, f: string = m): Pair => [m, f];
/** what the n-th actor of a persona says about something */
export const part = (r: Reaction, who: Persona, n: number): string[] => share(r[regionOf(who)], n).map((l) => l[sideOf(who)]);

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
  nakup1: L(BABKA, '<happy> Tondo! Ogare! Tož už sem myslela, že tě zavřeli, ty hajzlíku. <sigh> Zase.', '<sad> Nohy mě neposlouchaj, hlava mě neposlouchá a děda mě neposlouchal ani zaživa, kokot jeden.', 'Skoč mi do večerky pro nákup a hoď mi ho dom. Tady máš seznam.'),
  nakup2: L(ME, 'Rohlíky, mlíko, bylinná… a smuteční věnec? Babi, co to kurva je?'),
  nakup3: L(BABKA, 'Ten věnec je pro mě. Chci si ho vyzkoušet, dokud mě to baví.', 'Auto si klidně vezmi. Jen ho vrať, kde’s ho vzal. Nebo aspoň kousek vedle.'),
  nakup4: L(SHOPMAN, 'Pro tu starou kozu Libušu? Rohlíky jsou od středy, mlíko od pondělí a věnec z druhý ruky.'),
  nakup5: L(ME, '<surprise> Z druhé ruky?'),
  nakup6: L(SHOPMAN, 'Klid. <laugh> Ten první už ho nepotřebuje.'),
  nakup7: L(BABKA, 'Hodnej kluk. Tady máš pětikilo. Koláč nedostaneš, ten je na pohřeb. Tak nečum.'),
  nakup8: L(ME, 'Na čí?'),
  nakup9: L(BABKA, 'To se uvidí. Franta v hospodě U Kance někoho shání, běž za ním.'),

  pivo1: L(FRANTA, '<fear> Tondo, do prdele, katastrofa! Došlo pivo. Štamgasti začínaj mluvit o politice.', 'Pepa už řek slovo rozpočet. Za chvíli si tu budou rozbíjet držky.'),
  pivo2: L(ME, 'A kde to zasraný pivo je?'),
  pivo3: L(FRANTA, 'U pivovaru stojí zelená dodávka plná sudů. Šofér chrápe jak prase, klíčky v zapalování.', 'Jeď s citem. Jestli ty sudy rozjebeš, budem spolu pít vodu až do smrti. Tvý.'),
  pivo4: L(FRANTA, '<laugh> Zlatej kluk! Zas se nalejvá! Pepo, o rozpočtu ani hovno!', 'Jo, a babka tě sháněla. Prej rodinná tragédie. Tvářila se spokojeně.'),

  pohreb1: L(BABKA, '<sad> <sigh> Tondo, mám smutnou zprávu. Strejda Lojza chcípl.'),
  pohreb2: L(ME, '<sad> To je mi líto.'),
  pohreb3: L(BABKA, 'Mně taky. Dlužil mi tři stovky, hajzl jeden.', 'Pohřebák je v servisu, tak jsme ho přivázali na střechu Kuny. Odvez ho na hřbitov za pivovarem.', 'Jen jemně. Popruhy jsou z výprodeje a Lojza má na prstě můj prsten.'),
  pohreb4: L(ME, '<surprise> Vy jste mu ho dala?'),
  pohreb5: L(BABKA, 'Ne. Vzal si ho. Proto s ním jedeš ty, a ne cizí lidi.'),
  pohreb6: L(PRIEST, 'Drazí pozůstalí… a Tondo, ty pako.', 'Lojza byl člověk, který… který byl. A hodně pil. Amen.'),
  pohrebOk: L(BABKA, 'Krásně jsi ho dovezl. Takhle v klidu nejel ani zaživa.'),
  pohrebPar: L(BABKA, 'Vypadl jen párkrát. To on z hospody padal častějc.'),
  pohrebHodne: L(BABKA, '<upset> Vypadl tolikrát, že jsem to přestala počítat. Aspoň se naposledy pořádně proběhl.'),
  pohreb7: L(BABKA, 'Prsten mám zpátky. Tady máš za odvoz.'),

  rys1: L(RUDA, 'Starosta, ten vyžírka, si koupil žlutýho Rysa. Za obecní, samozřejmě.', 'Stojí před radnicí. Přivez mi ho, dostane nový lak a nový rodný list.'),
  rys2: L(ME, '<surprise> To je krádež.'),
  rys3: L(RUDA, 'Hovno krádež. To je přerozdělování. Starosta to dělá od rána do večera a ještě za to bere plat.', 'Jen mi sem nepřitáhni policajty. Posledně chtěli kafe a dva dny neodešli.'),
  rys4: L(RUDA, 'Paráda, vole! Přestříkám ho na mysliveckou zeleň a starosta ho nepozná ani v zrcátku.', 'Čtyři tisíce. A Franta zase brečí kvůli frajírkům s tuningem, stav se.'),

  barva1: L(FRANTA, '<angry> Pět frajírků v našlapanejch károch mi každou noc túruje pod oknem, kokoti.', 'Jeden má výfuk tak velkej, že v něm bydlí kuna. Ta živá.', 'Tady máš značkovač z firemního teambuildingu. Obarvi je. Všech pět.'),
  barva2: L(ME, 'Nebude to mít dohru?'),
  barva3: L(FRANTA, 'Dohru má všechno. Tahle bude aspoň barevná. Každýho dvakrát. A ber barvičku, ne brokovnici, magore.'),
  barva4: L(FRANTA, '<laugh> Teď svítěj i bez neonů, debilové! Tři tisíce a pivo na účet podniku.', 'Pan Kocourek se po tobě ptal. Bacha, ten nosí kravatu i v sauně.'),

  clona1: L(BOSS, 'Pane Tondo. Posaďte se. Ne, stůjte, mám novou sedačku.', 'Nejsem žádný korupčník. Jen pomáhám penězům najít domov.', 'Dnes potřebuji, aby policie hledala někoho jiného. Konkrétně vás.', 'Získejte tři hvězdy, minutu jim utíkejte a pak zmizte.'),
  clona2: L(ME, 'A když mě chytnou?'),
  clona3: L(BOSS, 'Pak se neznáme. Ani já vás, ani vy mě, ani vaše maminka vás.'),
  clona4: L(BOSS, '<happy> Výtečně. Zatímco honili vás, přestěhoval jsem účetnictví. Do kamen.', 'Pět tisíc. Na faktuře bude „poradenské služby“. Jako u všeho.'),

  zavod1: L(RUDA, 'Dneska v noci se jede Brodský okruh. Startovný platím já, ty vyhraješ.', 'Auto ti půjčím. Když rozbiješ auto, zaplatíš ho. Když sebe, platí pojišťovna.'),
  zavod2: L(ME, 'A brzdy fungujou?'),
  zavod3: L(RUDA, 'Brzdy jsou pro posrany, co si nevěřej.'),
  zavod4: L(RUDA, '<happy> No vidíš, ty hovado! Šest tisíc je tvejch. A to auto si klidně nech, stejně není moje.', 'Kocourek má prej životní kšeft. Já bych mu nevěřil ani dobrý den.'),

  kseft1: L(BOSS, 'Na radnici stojí zlatý havran. Patří městu. Takže tak trochu i nám.', 'Vezměte dodávku, naložte sochu a dopravte ji na nádraží. Ve vagónu sedm čekají na „zahradní nábytek“.'),
  kseft2: L(ME, 'A policie?'),
  kseft3: L(BOSS, 'Ta bude. Hodně. Zmobilizovali i strážmistra v důchodu.'),
  kseft4: L(BOSS, '<happy> Nádhera! Mimochodem, ten havran je sádrový a jen natřený bronzem.'),
  kseft5: L(ME, '<surprise> Cože?! To si ze mě děláte prdel!'),
  kseft6: L(BOSS, 'Klid. Pojištěný je jako zlatý. Vítejte ve firmě, partnere. Padesát tisíc, doklad nečekejte.'),
  kseft7: L(BABKA, '<happy> Tondo! Viděla jsem tě v televizi. Konečně jsi někdo. Zítra mi přivezeš uhlí, ty hvězdo posraná.'),
};

// ---------------------------------------------------------------- people in the street

/** what each of them mutters while walking about */
export const CHAT: Record<Persona, string[]> = {
  strejc: [
    'Tož vítám. Jak sa daří? Mě bolí všecko, ale jinak na hovno.',
    'Slivovica je lék. Doktor ju zakázal, tak ju chlastám potajmu.',
    'Letos trnky neurodily. Budem pálit aj ze starých bačkor.',
    'Stará sa furt ptá, kde su. Šak su tady! Bohužel.',
    'Soused si koupil traktor. Nemá pole, cyp jeden.',
    'Včera byla zabíjačka. Pašík to nesl statečně. Švagr né, ten blil.',
    'Já už nechlastám. Enom ochutnávám. Od rána do večera.',
    'Šak počkaj, až ti bude sedumdesát. Budeš chcát na etapy.',
    'Ráno sem si tak prdnul, že stará myslela, že hřmí.',
  ],
  brnak: [
    'Tramvaj zase nejede. Tak du pěšky jak nějakej chudák.',
    'Někdo mi čórnul kolo. Teď chodím pěšky a nadávám nahlas.',
    'Práci hledám už třetí rok. Dobře se svině schovává.',
    'Můj šéf je takovej kokot, že mu solím kafe.',
    'Prachy nemám, ale mám názor. A ten je zadara, vole.',
    'Dneska sem se probudil v cizích bačkorách. Neřeš.',
    'Ty vole, ta pálenka včera. Nenašel sem ani vlastní nohy.',
    'Hospodskej mi řek, ať už k němu nechodím. Tak tam lezu oknem.',
    'Mám červený oči jak králík. Z práce to není.',
  ],
  tetka: [
    'Slyšeli ste? Jarčina cérka chodí s účetním. Chudinka pitomá.',
    'Já nejsu drbna, ale Pepa od Nováků nosí dva týdny jedny trenky.',
    'Frgálů sem napekla. Můj je sežral aj s plechem, to prase.',
    'Náš dědek usnul u televize v roce devadesát šest. Nebudíme ho, šetříme.',
    'Ty ceny! Vajíčko stojí jak malý auto a ta slepica dělá, že za to nemože.',
    'Kostel je plnej enom na Vánoce. Hospoda furt, kurňa.',
    'Sousedka má novej kožich. Ať jí ho moli sežerú, krávě jedné.',
    'Chlap sa pozná podle toho, jak dlouho sedí na hajzlu. Můj je přeborník.',
    'Stařenka suší nějaký bylinky. Směje sa celej den a žere jak pes.',
  ],
  mlada: [
    'Po třech týdnech mi napsal čau. Co to jako kurva znamená?',
    'Sem na dietě. Žeru jenom to, co vidím.',
    'Nájem stojí víc než moje ledvina. A tu sem už prodala.',
    'Zkoušku mám zejtra. Dneska sem otevřela skripta a hned zavřela.',
    'Šéf mi řek, ať se víc usmívám. Tak sem se mu vysmála do ksichtu.',
    'Na seznamce mi chlap napsal, že sem jak rohlík. Debil.',
    'Máma volala, jestli mám co žrát. Mám. Suchej chleba a sebevědomí.',
    'Bydlím se šesti holkama a jedním hajzlem. Je to válka.',
    'Ten kebab byl tak čerstvej, že ráno ještě mečel.',
  ],
};

/** two people stopping for a word: who, and the lines, turn and turn about */
export const TALKS: { who: [Persona, Persona]; lines: string[] }[] = [
  { who: ['strejc', 'tetka'], lines: ['Boženo, kde máš starýho?', 'Leží v chlívě.', 'Nemocnej?', 'Né. Ožralej, jak sa na správnýho chlapa patří.', 'Tož to je zdravej jak řípa.'] },
  { who: ['brnak', 'mlada'], lines: ['Čus, nepůjčíš mi na pivo?', 'Naser si.', 'Tak aspoň na malý?', 'Naser si na malý.'] },
  { who: ['tetka', 'strejc'], lines: ['Pepo, tebe sem neviděla od pohřbu.', 'Čího?', 'Tvýho. Prej si umřel.', 'Tož to mi nikdo neřek. Ráno sem šel normálně chcát.'] },
  { who: ['mlada', 'brnak'], lines: ['Proč smrdíš jak popelnice za kebabem?', 'Protože sem tam spal.', 'Fuj. A vyspal ses aspoň?', 'Královsky. Dostal sem i snídani.'] },
  { who: ['strejc', 'tetka'], lines: ['Ta slivovica od Franty je taková, že po ní aj slepica kokrhá.', 'To není slivovica, to je ředidlo, ty trubko.', 'Šak proto je tak laciná.'] },
  { who: ['brnak', 'mlada'], lines: ['Hele, nezajdem na rande?', 'A kam?', 'K nám do garáže. Mám tam i křeslo.', 'Ty vole. To si radši nechám vytrhnout zub.'] },
  { who: ['tetka', 'strejc'], lines: ['Jožine, tvůj kozel mi sežral podprsenku.', 'Tož to je chudák, ten bude blít do Velikonoc.', '<angry> Ty hovado jedno!'] },
  { who: ['mlada', 'brnak'], lines: ['Tvůj pes mi pochcal kabelku!', 'To je pro štěstí.', 'Pro čí štěstí, ty debile?', 'Pro moje. Moh pochcat mě.'] },
  { who: ['strejc', 'tetka'], lines: ['Maruško, prej máš novýho chlapa?', 'Pravda pravdoucí.', 'A kolik mu je?', 'Devadesát dva. Má chalupu a hnusnej kašel.', '<happy> Tož gratuluju, to je výhra.'] },
  { who: ['brnak', 'mlada'], lines: ['Viděla si, jak starosta otevřel novej chodník?', 'Jo. A hned do něj spadla babička.', '<laugh> No to sedlo jak prdel na hrnec!'] },
  { who: ['tetka', 'strejc'], lines: ['Starej, zasej smrdíš hnojem.', 'To není hnůj, to je parfém z Prahy.', 'Tož to ta Praha pěkně smrdí.'] },
  { who: ['mlada', 'brnak'], lines: ['Půjčíš mi na nájem?', 'Kolik?', 'Patnáct tisíc.', 'Tak si běž sednout před nádraží. Čepici ti půjčím.'] },
  { who: ['strejc', 'tetka'], lines: ['Slyšela si, že starosta koupil na radnicu nový židle?', 'A staré sú kde?', 'Šak u něho na zahradě. Aj se stolem, hajzl jeden.'] },
  { who: ['brnak', 'mlada'], lines: ['Jak to jde v práci?', 'Šéf je debil.', 'To je všude.', 'Jo, ale ten náš je debil s titulem.'] },
  { who: ['mlada', 'brnak'], lines: ['Prej ses oženil.', 'Jo. Z velký lásky.', 'K ní?', 'K jejímu bytu.'] },
  { who: ['brnak', 'mlada'], lines: ['Včera sem byl u doktora.', 'A co ti řek?', 'Že mám játra jak starou botu.', 'Tak ses šel napít, ne?', 'Jasně. Na zdraví botě.'] },
];

/** what they say when somebody comes up to them */
export const GREET: Reaction = {
  town: [
    p('Nejsi ty ten, co mi dluží kilo, ty píčo?'),
    p('<happy> Nazdar kundo! Dlouho sem tě neviděl.', '<happy> Nazdar kundo! Dlouho sem tě neviděla.'),
    p('No píčo, vypadáš, jak kdyby tě zrovna vysrali za rohem.'),
    p('<angry> Co čumíš? Chceš autogram, nebo po držce?'),
    p('Čau vole. Smrdíš jak kontejner v srpnu.'),
    p('<sigh> Tonda. A já měl tak hezkej den.', '<sigh> Tonda. A já měla tak hezkej den.'),
    p('<angry> Jestli něco prodáváš, tak si to strč do prdele.'),
    p('<surprise> Ty vole, ty seš ještě naživu? To mě podrž!'),
    p('Mluv rychle, za pět minut mi začíná kocovina.'),
    p('<happy> Jé, člověk! Od rána sem mluvil jenom s holubem.', '<happy> Jé, člověk! Od rána sem mluvila jenom s holubem.'),
    p('Co je? Zase chceš půjčit? Běž do hajzlu, ale s úsměvem.'),
    p('<happy> Nazdar lemple! Furt stejnej ksicht, furt stejná bída.'),
  ],
  village: [
    p('<happy> Tož nazdar, kokote! Šak sem myslel, že už si po smrti.', '<happy> Tož nazdar, kokote! Šak sem myslela, že už si po smrti.'),
    p('Jé, ogar z města! Smrdíš benzínem a dluhama.'),
    p('<angry> Co tu čučíš jak čurák na nový vrata?'),
    p('<happy> Tož vítaj, cype. Dáš si slivovicu, nebo rovnou po papuli?'),
    p('Ty si ten od Libušky! Celá babka, enom větší debil.'),
    p('Dobrý den. Teda né, s tebou dobrej nebude.'),
    p('Šak ty vypadáš, jak kdyby tě prase přežvýkalo a vyplivlo.'),
    p('Pomalu, ať mi neošlapeš hnůj. Sbíral sem ho celej rok.', 'Pomalu, ať mi neošlapeš hnůj. Sbírala sem ho celej rok.'),
    p('<fear> Ježiš, cizí! Schovaj slepice, ženský a slivovicu!', '<fear> Ježiš, cizí! Schovaj slepice, chlapy a slivovicu!'),
    p('Tož co je, ty trubko městská?'),
    p('<angry> Šak já tebe znám! Tys mi čórnul hrušky, ty hajzle.'),
    p('<happy> Nazdar, ogare. Dlouho si tu nesmrděl.'),
  ],
};

export const SCARED: Reaction = {
  town: [
    p('Kam čumíš, ty kokote?!'),
    p('Naser si, formulo!'),
    p('<scream> Ty píčo, málem sem chcípnul!', '<scream> Ty píčo, málem sem chcípla!'),
    p('Řidičák si koupil na tržnici, debile?!'),
    p('<scream> Do prdele! Mám čerstvě vypraný trenky!', '<scream> Do prdele! Mám čerstvě vypraný kalhotky!'),
    p('<scream> Moje vejce! I ty v tašce!', '<scream> Moje melouny! I ty v tašce!'),
    p('<angry> Jestli mě přejedeš, tak tě zabiju!'),
    p('<scream> Tři centimetry, vole! A nemluvím o sobě!', '<scream> Tři centimetry, vole! Jak můj bejvalej!'),
    p('<laugh> Vedle! Ani trefit neumíš, ty lemro!'),
  ],
  village: [
    p('<scream> Ježíšmarjá, ty cype!'),
    p('Po dědině sa jezdí krokem, ty trubko!'),
    p('<scream> Nejsu kuželka, ty hovado!'),
    p('Tož toto sa nedělá ani praseti!'),
    p('<angry> Zastav, ať ti to urvu aj s volantem!'),
    p('<fear> Kurňa, infarkt! <breath> Né, enom větry.'),
  ],
};

export const HIT: Reaction = {
  town: [
    p('<scream> Do prdele! Mám zadek na dvě půlky! Teda ještě víc!'),
    p('Díky, čuráku. Zejtra nemusím do práce.'),
    p('Viděl sem tunel. Na konci byla večerka se slevou na rum.', 'Viděla sem tunel. Na konci byla večerka se slevou na rum.'),
    p('<scream> Au! Moje koule!', '<scream> Au! Moje prdel!'),
    p('Řekni mojí starý, že ta hypotéka je na ni.', 'Řekni mýmu starýmu, že je debil. Ať to ví.'),
    p('Ty vole, letěl sem jak hovno z traktoru!', 'Ty vole, letěla sem jak hovno z traktoru!'),
    p('To bude na nemocenskou. Konečně, kurva!'),
  ],
  village: [
    p('<scream> Jau, kurňa! To bylo jak kopanec od krávy!'),
    p('Tož to bude bolet eště na Velikonoce.'),
    p('Moje kyčel! Právě sem ju dostal z Německa!', 'Moje kyčel! Právě sem ju dostala z Německa!'),
    p('<scream> Do řiti! Zrovna dneska máme jitrnice!'),
    p('Aspoň nemusím na pole. Děkuju, ty cype.'),
    p('Jestli umřu, hnůj dostane soused. Ten hajzl.'),
  ],
};

/** a fist, a shovel */
export const PUNCHED: Reaction = {
  town: [
    p('<scream> Au, ty kokote! To bolelo jako svině!'),
    p('Seš normální?! Mám křehký kosti!'),
    p('<scream> Můj zub! Ten poslední, ty zmrde!'),
    p('<angry> Počkej, ty hovado, já si tě najdu na fejsu!'),
    p('Takovou facku sem nedostal ani od tchyně!', 'Takovou facku sem nedostala ani od tchyně!'),
    p('<laugh> To je všechno? Moje babička mlátí líp a je po smrti!'),
  ],
  village: [
    p('<scream> Au, kurva! Šak to sedlo jak prdel na hrnec!'),
    p('<angry> Ty chachare! Vrátím ti to aj s úrokama!'),
    p('<scream> Jau! To byla šlupka jak od koňa!'),
    p('<angry> Já ti tu lopatu narvu tam, kam slunko nesvítí!'),
    p('Do hlavy né! Tam nic nemám a chcu to tak nechat!'),
    p('Šak počkaj, zavolám švagra. Ten už seděl.'),
  ],
};

/** getting up again */
export const ANGRY: Reaction = {
  town: [
    p('<angry> Ty zmrde jeden, volám policajty!'),
    p('<angry> Já si tě pamatuju, čuráku! Teda do večera.'),
    p('<angry> Dám ti na internetu jednu hvězdičku, ty píčo!'),
    p('<angry> Ještě sem neumřel, ty debile!', '<angry> Ještě sem neumřela, ty debile!'),
    p('Moje brejle! Teď nevidím, komu nadávám, kurva!'),
  ],
  village: [
    p('<angry> Ty hovado jedno dřevěný!'),
    p('<angry> Tož počkaj, cype, já si tě najdu!'),
    p('Tvojí babce to řeknu. Ta tě zabije líp než já!'),
    p('<angry> Eště sem neumřel, ty jelito!', '<angry> Eště sem neumřela, ty jelito!'),
    p('<angry> Do nádrže ti nasypu cukr, ty hajzle!'),
  ],
};

export const CARJACK: Reaction = {
  town: [
    p('<angry> Moje auto, ty zloději! Teda leasingovky!'),
    p('<angry> Vrať mi aspoň flašku z kufru, ty hajzle!'),
    p('V kufru mám kapra a je pořádně nasranej!'),
    p('To auto je v prdeli od roku devět, hodně štěstí!'),
    p('<angry> To auto už je kradený, ty vole! Mnou!'),
    p('<fear> Vzadu mi spí máma! V šest jí dej prášky!'),
    p('<angry> Auto si nech! Ale vrať mi ten benzín!'),
    p('<angry> Stůj, zloději! <breath> Vlastně jeď. Je služební.'),
    p('<upset> Ty hajzle! Zrovna hráli moji písničku!'),
  ],
  village: [
    p('Brzdy nefungujú! Enom abys věděl, cype!'),
    p('<angry> Eště sem za něj nezaplatil, ty kokote!', '<angry> Eště sem za něj nezaplatila, ty kokote!'),
    p('Šak tam smrdí po praseti! Protože sem ho vozil!', 'Šak tam smrdí po praseti! Protože sem ho vozila!'),
    p('<angry> Moje káro! A v ní tlačenka, ty hajzle!'),
    p('<angry> Počkaj, cype! V popelníku mám zuby!'),
    p('<upset> Vrať ho! Pěšky nedojdu, su ožralej!', '<upset> Vrať ho! Pěšky nedojdu, su ožralá!'),
  ],
};

export const PAINTED: Reaction = {
  town: [
    p('Ty píčo, moje jediná pohřební bunda!', 'Ty píčo, moje jediný pohřební šaty!'),
    p('Teď vypadám jak kraslice, ty debile!'),
    p('Tohle nevypere ani čistírna, vole!'),
    p('Konečně barva. Aspoň nevypadám jak mrtvola.'),
  ],
  village: [
    p('V mým věku paintball?! Ty pako!'),
    p('Šak sem čerstvě umytej! Od soboty!', 'Šak sem čerstvě umytá! Od soboty!'),
    p('To si děláš prdel? Teď vypadám jak velikonoční beránek!'),
    p('Zrovna sem šel od holiča, ty trubko!', 'Zrovna sem šla od kadeřnice, ty trubko!'),
  ],
};

export const HONKED: Reaction = {
  town: [
    p('<angry> Zatrub si doma do prdele, frajere!'),
    p('<angry> Co troubíš, seš slon?!'),
    p('Jo, vidím tě. Bohužel.'),
    p('<angry> Zatrub ještě jednou a nacpu ti ten klakson do huby.'),
    p('<happy> Ahoj! <breath> Kdo to kurva byl?'),
    p('<angry> Jdu zprava, vole! Mám přednost!'),
  ],
  village: [
    p('Netrub, cype, spí mi noha!'),
    p('Trub si, trub. Šak sa neposunu, ani kdyby ses posral.'),
    p('To je pohřební pochod? Né? Škoda.'),
    p('<angry> Slepice mi přestanú nést, ty hovado!'),
    p('<happy> Pojízdná prodejna? Tož šest rohlíků a rum!'),
    p('<happy> Eště, eště! Soused je po noční!'),
  ],
};

/** somebody is shooting */
export const GUNFIRE: Reaction = {
  town: [
    p('<scream> Střílí se! Zdrhej, kdo můžeš!'),
    p('<scream> Do prdele, do prdele, do prdele!'),
    p('<scream> Nějakej magor tu střílí!'),
    p('<scream> Volejte policajty! Nebo rovnou pohřebáky!'),
  ],
  village: [
    p('<scream> Silvestr je letos dřív, kurňa!'),
    p('<scream> Schovajte sa! Strejc zas našel flintu!'),
    p('<scream> Ježíšku na křížku, šak já su bez gatí!', '<scream> Ježíšku na křížku, šak já su v noční košili!'),
    p('<scream> Prasata, do chlíva! Střílí sa!'),
  ],
};

export const SHOT: Reaction = {
  town: [
    p('<scream> Do prdele! On mě fakt střelil!'),
    p('Ty po mně střílíš?! Bez formuláře, ty prase?!'),
    p('<scream> Kurva, moje jediná slušná bunda!', '<scream> Kurva, můj jedinej slušnej kabát!'),
    p('Po mně nikdo nestřílel od vojny, ty sráči!', 'Po mně nikdo nestřílel od svatby, ty sráči!'),
  ],
  village: [
    p('<scream> Do řiti! Střílí po mně jak po bažantovi!'),
    p('Tož to si přehnal, ogare! Moje játra!', 'Tož to si přehnal, ogare! Moje ledviny!'),
    p('<scream> Au! To nebylo v ceně, ty hajzle!'),
    p('<scream> Díru mám v gatích! A enom jednu né, kurňa!', '<scream> Díru mám v sukni! A to byla nedělní, kurňa!'),
  ],
};

export const CARPED: Reaction = {
  town: [
    p('<surprise> Kaprem?! Ty vole, to je snad poprvý!'),
    p('<surprise> Po hubě rybou! Vánoce jak řemen!'),
    p('Fuj, šupiny v držce! Ty magore!'),
  ],
  village: [
    p('<surprise> Kaprem? O Vánocích?! Šak to je hřích!'),
    p('Aspoň to nebyl sumec, ty cype!'),
    p('Dostal sem kapra. Konečně nějakej dárek.', 'Dostala sem kapra. Konečně nějakej dárek.'),
  ],
};

export const LASTWORDS: Reaction = {
  town: [
    p('Smažte mi… historii v mobilu…'),
    p('Tchyně… dostane… hovno…', 'Snacha… dostane… hovno…'),
    p('Kurva… a zejtra sem měl… mít volno…', 'Kurva… a zejtra sem měla… mít volno…'),
    p('Aspoň… nemusím… na poštu…'),
  ],
  village: [
    p('Slivovica… je ve sklepě… za uhlím…'),
    p('Zhasněte… elektřina je drahá…'),
    p('Nakrmte… prasata… a moju starou…', 'Nakrmte… prasata… a toho mýho vola…'),
    p('Já sem… eště chtěl… nasrat sousedovi…', 'Já sem… eště chtěla… nasrat sousedce…'),
  ],
};

/** somebody is aiming at me */
export const AIMED: Reaction = {
  town: [
    p('Neblbni! Mám doma bábovku v troubě!'),
    p('Nestřílej, sem jenom komparz!'),
    p('Proč na mě míříš?! V pátek mám kolonoskopii!'),
    p('Dobrý, dobrý! Vem si i moji starou!', 'Dobrý, dobrý! Vem si i mýho starýho!'),
    p('Prosím ne! Posral sem se!', 'Prosím ne! Posrala sem se!'),
  ],
  village: [
    p('Šak sem eště neochutnal letošní slivovicu!', 'Šak sem eště neochutnala letošní slivovicu!'),
    p('Nestřílaj, ogare, dám ti klobásu!'),
    p('Tož toto mi v horoskopu nepsali!'),
    p('Ježiš, já mám doma hladový prasata!'),
    p('Vezmi si starou, kozu, všecko, enom mě né!', 'Vezmi si starýho, kozu, všecko, enom mě né!'),
  ],
};

export const ROBBED: Reaction = {
  town: [
    p('Dobře, dobře! Tady máš, ty zmrde. Jsou tam účtenky a hovno.'),
    p('Vem si to, stejně je to prázdný jak tvoje hlava!'),
    p('Na! A pozdravuj exekutora, byl tu dřív.'),
  ],
  village: [
    p('Berte, enom slevový kupóny mi nechaj, kurňa!'),
    p('Tož na, hamoune. Ať ti to upadne aj s rukama!'),
    p('Dobře! Je tam enom fotka tchyně, tu si klidně nechaj!', 'Dobře! Je tam enom recept na frgál, ten mi vrať!'),
  ],
};

/** the late uncle Lojza flies past on a car roof */
export const UNCLE: Reaction = {
  town: [p('Ty vole, to je Lojza! Dluží mi kilo!'), p('<surprise> Ty píčo, mrtvola na silnici!'), p('Ten se má, pořád v pohybu.')],
  village: [p('<surprise> Ježíšu, Lojza vstal z mrtvých!'), p('<angry> Lojzo! A kde sú moje prachy?!'), p('To je ale nevychovanej nebožtík!')],
};

export const BAIL: Reaction = {
  town: [
    p('<angry> Moje karoserie! Já vystupuju, ty magore!'), p('<angry> Já mám jen povinný ručení, čuráku!'),
    p('<angry> Co blbneš?! Stačilo zatroubit!'),
    p('<fear> Já vím, já vím! Příště hodím blinkr!'),
    p('<fear> Já nejsem z Prahy! To auto je půjčený!'),
    p('<scream> Tohle nás v autoškole neučili!'),
  ],
  village: [
    p('Kurňa, šak to auto sa rozpadne! Idu pěšky!'), p('<angry> Do řiti s takovým řidičem!'),
    p('<surprise> Berle sem nechal v autě! Kurňa, já běžím!', '<surprise> Berle sem nechala v autě! Kurňa, já běžím!'),
    p('<fear> Co sem komu udělal?! <breath> Teda kromě té stodoly!', '<fear> Co sem komu udělala?! <breath> Teda kromě té stodoly!'),
    p('<angry> Kurva! <breath> A zrovna jedu od zpovědi!'),
    p('<fear> Mama říkala, ať jedu autobusem!'),
  ],
};

// ---------------------------------------------------------------- talking to people

export const ASK = {
  how: 'Jak to jde?',
  work: 'Nevíš o kšeftu?',
  gnome: 'Neběžel tu trpaslík?',
  gun: 'Kde sehnat kvér?',
  money: 'Nemáš drobný?',
  joke: 'Chceš vtip?',
  insult: 'Vynadat!',
  rob: 'Naval prachy. <breath> Prosím.',
  copHello: 'Dobrý den, pane strážníku.',
  copDeal: 'Nedalo by se to domluvit?',
  copTime: 'Kolik je hodin?',
  copInsult: 'Vynadat!',
  bumCigo: 'Tady máš cígo.',
  bumRohlik: 'Koupím ti rohlík.',
  bumStovka: 'Tady máš stovku.',
  bumNo: 'Dneska nic nemám.',
  bumWork: 'Běž makat!',
} as const;
export type AskId = keyof typeof ASK;
/** buttons that only say what Tonda is about to do; he has his own words for it */
export const MUTE_ASKS: AskId[] = ['insult', 'copInsult'];

/** other ways Tonda puts the same question (the button keeps the plain one) */
export const ASK_ALT: Record<AskId, string[]> = {
  how: ['Čus, ještě dejcháš?', 'Tak co, ještě to žije?'],
  work: ['Nemáš nějakou hoknu? Beru i nelegální.', 'Nevíš o práci? Babka mě živí jenom koláčema.'],
  gnome: ['Neběžel tudy zlatej trpaslík?', 'Hledám toho zlatýho zmrda. Trpaslíka.'],
  gun: ['Kde tu prodávaj věci, co bolej?', 'Potřebuju něco na velký zajíce.'],
  money: ['Půjč mi kilo, vrátím po smrti.', 'Hoď pětku na důchod, ne?'],
  joke: ['Mám fór, je zadara.', 'Dej si vtip, vypadáš, že to potřebuješ.'],
  insult: [
    'Máš ksicht jak prdel po opalování.',
    'Smrdíš jak tchyně v tramvaji.',
    'Tebe máma zapomněla v porodnici schválně, co?',
    'Vypadáš jak nedojedená klobása.',
    'Máš mozek jak rohlík od středy.',
    'Tebe by nechtěl ani exekutor.',
    'Seš taková lidská fronta na poště.',
    'Tvůj ksicht by měl mít varování na krabičce.',
  ],
  rob: ['Peněženku sem, nebo ti narvu kapra do kalhot!', 'Tohle je přepadení. Takový menší, rodinný.'],
  copHello: ['Nazdar, šéfe zákona.', 'Pane strážníku, vypadáte jak po flámu.'],
  copDeal: ['A kdybych měl obálku?', 'Nechcete to vyřešit po sousedsku?'],
  copTime: ['Nevíte, kolik je? Prodal sem hodinky.'],
  copInsult: ['Pane strážníku, máte pod čepicí vůbec něco?', 'Vy jste ten nejlíp placenej semafor v okrese.', 'Šel jste k policii, protože vás nevzali do cirkusu?'],
  bumCigo: ['Na, zapal si, chudáku.'],
  bumRohlik: ['Dám ti rohlík. Čerstvej, od středy.'],
  bumStovka: ['Tady máš kilo. A neutrácej to za jídlo.'],
  bumNo: ['Sorry, sem na tom stejně.'],
  bumWork: ['A co takhle práce, hm?'],
};

export const HOW: Reaction = {
  town: [
    p('Na hovno, ale dík za optání.'),
    p('Blbě. A na to se ptaj jenom exekutoři.'),
    p('Skvěle! Všechno zdražilo a odešla mi pračka.'),
    p('Stará odjela k mámě, takže paráda!', 'Starej je na rybách, takže paráda!'),
    p('Stojím, dýchám, neplatím. Ideál.'),
  ],
  village: [
    p('Tož blbě, kurňa. Koleno bolí, bude pršat.'),
    p('Líp než minulej tejden. To sem měl sračku.', 'Líp než minulej tejden. To sem měla sračku.'),
    p('Šak su rád, že sedím a nikdo po mně nic nechce. Až doteď.', 'Šak su ráda, že sedím a nikdo po mně nic nechce. Až doteď.'),
    p('Slepice nenesú, prase nežere a stará prdí. Krása.', 'Slepice nenesú, prase nežere a starej prdí. Krása.'),
  ],
};

export const WORK: Reaction = {
  town: [
    p('Běž, kde svítí žlutý kolečko. Tam furt někdo potřebuje blbce.'),
    p('Koukni na žlutou značku. Platí se tam v koláčích a nadávkách.'),
    p('Práce? Žlutý kolečko, vole. Ale ode mě to nemáš.'),
  ],
  village: [
    p('Na žlutej značce je hokna. Platijú v koláčích a facka navíc.'),
    p('Běž, kde to svítí žlutě. Tam berú aj takový trubky jak ty.'),
    p('Žlutý kolečko, ogare. Akorát u soudu sa to pak blbě vysvětluje.'),
  ],
};
export const NOWORK: Reaction = {
  town: [p('Vždyť už jednu práci máš, tak makej, debile.'), p('Nejdřív dodělej, co máš, vole.'), p('Další práci? Ty seš nenažranej jak poslanec.')],
  village: [p('Šak už jednu hoknu máš, trubko!'), p('Najprv dorob jednu, potom druhou, cype.'), p('Ty si hamižnej jak ten Kocourek! Dodělej si to svoje.')],
};

export const GNOME: Reaction = {
  town: [
    p('Toho zlatýho zmrda? Šel tamtudy. Máš to na mapě.'),
    p('Trpaslík? Pochcal mi kytky! Běž tam a dej mu po hubě.'),
    p('Viděl sem ho, vole. Ukázal mi prdel. Máš to na mapě.', 'Viděla sem ho, vole. Ukázal mi prdel. Máš to na mapě.'),
  ],
  village: [
    p('Toho zlatýho prcka? Ukradl mi slivovicu! Běž hentam!'),
    p('Viděl sem ho za hnojem. Vypadal spokojeně, kurňa.', 'Viděla sem ho za hnojem. Vypadal spokojeně, kurňa.'),
    p('Jo, ten sádrovej hajzlík běžel tam. Máš to na mapě.'),
  ],
};
export const NOGNOME: Reaction = {
  town: [p('Trpaslíky už máš všechny, ty magore.'), p('Žádnej trpaslík tu není, vole. Běž se vyspat.'), p('Už jich máš plnej kufr, nedělej ze mě blbce!', 'Už jich máš plnej kufr, nedělej ze mě blbku!')],
  village: [p('Šak už si jich posbíral celou kopu, cype!'), p('Trpajzlíky? Tož ty máš všecky, ty hamoune.'), p('Idi do řiti s trpaslíkama, už žádný nejsou.')],
};

export const GUNS: Reaction = {
  town: [p('U Reza v železářství. Prodá ti i raketomet, stačí mrknout.'), p('Běž za Rezou. Má všechno, i to, za co se sedí.'), p('Železářství, vole. Reza je nahluchlej, tak na něj řvi.')],
  village: [p('U Reza. Šak tam kupuju aj já, na sousedy.'), p('U Reza. Pověz mu, že tě posílám, dá ti slevu na náboje.'), p('Idi za Rezou, ten ti prodá všecko, aj tchyňu.')],
};

export const GIVE: Reaction = {
  town: [
    p('Tady máš dvacku. <angry> A nekup si za to hovno.'),
    p('Na. Ale jestli to prochlastáš, tak mě pozvi.'),
    p('Vem si to, stejně je to z kostelní sbírky.'),
  ],
  village: [
    p('Na, chudáku. Šak vypadáš, jak kdybys žral z popelnice.'),
    p('Mám enom tohle, šetřil sem na pohřeb.', 'Mám enom tohle, šetřila sem na pohřeb.'),
    p('Tož na, ale na slivovicu!'),
  ],
};
export const REFUSE: Reaction = {
  town: [p('Drobný mám akorát na hajzl. A ten je zavřenej.'), p('Vypadáš jak poslanec. Takže ani korunu, čuráku.'), p('Běž makat, lenochu jeden.')],
  village: [p('Tož běž do hokny, ogare!'), p('Nemám. A aj kdyby, tak ti dám hovno.'), p('Peníze? Šak sem je zakopal. A nepovím kam, cype.')],
};
export const RAGE: Reaction = {
  town: [p('<angry> Drobný?! Já ti dám drobný přes držku!'), p('<angry> Další somrák! Dneska někoho zabiju!'), p('<angry> Tak počkej, ty pijavice!')],
  village: [p('<angry> Já tě naučím žebrat, lenochu!'), p('<angry> Drobný chceš? Na, tady máš botu do prdele!'), p('<angry> Šak já ti ukážu, cype jeden!')],
};

export const JOKES = [
  'Říká doktor: Mám dobrou a špatnou zprávu. Ta dobrá: hypotéku už nedoplatíte.',
  'Jaký je rozdíl mezi tchyní a exekutorem? Exekutor za sebou aspoň zavře.',
  'Víte, proč má hřbitov plot? Protože je tam hroznej nával.',
  'Přijde trpaslík do banky pro půjčku. A ručit budete čím? Jsem ze zlata. To říkali všichni, pane Kocourku.',
  'Přijde chlap k doktorovi: Všechno mě sere. Doktor: No vidíte, aspoň něco vám funguje.',
  'Chlap říká kámošovi: Moje stará je anděl. A kámoš: Máš kliku, ta moje ještě žije.',
  'Víte, proč chodí policajti po dvou? Jeden umí číst a druhej psát.',
  'Babka mi řekla, ať se chovám jako dospělej. Tak sem si vzal hypotéku a brečím na hajzlu.',
];
export const LAUGH: Reaction = {
  town: [p('To není vtip, to je můj život, vole.'), p('<laugh> Ty vole, to je hnusný! Ještě jeden!'), p('Za takovej vtip by se mělo střílet.')],
  village: [
    p('<laugh> Tož to povím tchyni, ta to nepřežije!', '<laugh> Tož to povím snaše, ta to nepřežije!'),
    p('<laugh> Šak sem sa až pochcal!', '<laugh> Šak sem sa až počurala!'),
    p('To sem slyšel už za komunistů, trubko.', 'To sem slyšela už za komunistů, trubko.'),
  ],
};

/** what they say when Tonda has a go at them */
export const INSULTED: Reaction = {
  town: [
    p('<angry> Cože?! Zopakuj to a dostaneš po držce!'),
    p('<angry> Tvoje máma mi dluží kilo, tak drž hubu!'),
    p('<laugh> Od tebe? To je jak kdyby mi nadával popelník.'),
    p('<angry> Naser si, ty vyžranej hajzle.'),
    p('<sad> To slýchám doma každej den. Dík.'),
    p('<angry> Seš kokot a tvůj účes to ví taky!'),
  ],
  village: [
    p('<angry> Cože?! Já ti tu hubu umeju hnojem!'),
    p('<angry> Ty si kokot! A eště k tomu z města!'),
    p('<laugh> Šak to říká aj moja stará, a líp.', '<laugh> Šak to říká aj můj starej, a líp.'),
    p('<angry> Běž do řiti, ty vyžebračenej cype!'),
    p('<sad> Tohle mi řek aj farář. U zpovědi.'),
    p('<angry> Počkaj, du pro vidle!'),
  ],
};

// ---------------------------------------------------------------- the man who needs a smoke

export const BUM_CALL = [
  'Šéfe! Nemáš chálku? Od rána sem neměl nic, kurva. Jenom jednu slivovici, a ta se nepočítá.',
  'Borče, nemáš cígo?',
  'Nemáš cíígo? Aspoň vajgla, ty píčo!',
  'Hoď love na chálku, kámo. Aspoň polovička nepůjde na chlast.',
  'Psst! Nemáš rohlík? Beru i plesnivej.',
  'Nemáš drobný? Šetřím na vilu v Chorvatsku, vole.',
  'Šéfíku, kup mi pivo, nebo se ti tady poseru.',
  'Ej, ty! Vypadáš bohatě. Teda bohatějc než já, zmrde.',
  'Pane doktore! Nemáš drobný na nový játra?',
  '<happy> Nazdar kundo, dlouho sem po tobě neškemral!',
];
export const BUM_BYE = [
  'No jasně, běž. Máš schůzku s bohatším bezďákem, co?',
  '<angry> Já si tě zapamatuju, lakomče posranej!',
  'Dobrý, dobrý. Chcípnu hlady a budeš to mít na triku.',
];
export const BUM_HURT = [
  '<scream> Au! Seš normální?! Já už sem i tak rozbitej!',
  'Jau! Do prdele! Teď mi dlužíš aspoň guláš!',
  '<angry> Bít bezďáka?! To se u nás nedělá! Teda moc!',
];
export const BUM_AIMED = 'Nestřílej, šéfe! Nemám co ztratit. Jenom tyhle posraný bačkory.';
export const BUM_LAST = 'Tak… konečně se kurva vyspím…';
export const BUM_REPLY: Record<'bumCigo' | 'bumRohlik' | 'bumStovka' | 'bumNo' | 'bumWork', string[]> = {
  bumCigo: ['<happy> Cígo! Ty vole, to je lepší než Vánoce!', '<happy> Seš anděl! Až budu bohatej, koupím ti celej karton. Takže nikdy.'],
  bumRohlik: ['<sad> Rohlík? Holej? No dík, ty lakomá držko.', '<happy> Rohlík! Schovám si ho na horší časy. Teda na odpoledne.'],
  bumStovka: ['<happy> Stovka?! Bude chlast, cígo a možná i vana!', '<happy> Kilo! Chlape, ty seš ze zlata jak ten trpaslík!'],
  bumNo: ['<sad> Nemáš? Tak sme na tom stejně. Sedni si vedle, kámo.', '<upset> Nic?! Ani vajgla? Ty seš chudší než já!'],
  bumWork: ['<laugh> Makat? Já mám dovolenou od roku devadesát tři, vole!', '<angry> Makat?! Já si tady aspoň sedím poctivě, ty čuráku!'],
};
export const BUM_POOR = 'Vždyť nemáš ani ty! Pojď, budem škemrat spolu.';
export const BUM_GNOME = ['A za to ti povím tajemství. Mrkni na mapu, tam má ten zlatej zmrd skrejš.', 'Toho prcka sem viděl. Máš to na mapě, vole.'];
export const BUM_NOGNOME = 'A trpaslíky už máš všechny, ty hamoune jeden.';

// ---------------------------------------------------------------- police

export const COP_SHOUTS = [
  '<angry> Stát, policie!',
  'Stůj, nebo budu psát!',
  '<angry> Stůj, hajzle, nebo ti napíšu pokutu i za dýchání!',
  'Zastav, vole, já mám ploché nohy!',
  'Doklady! Nebo aspoň klobásu!',
  'Mám za deset minut padla, tak nedělej píčoviny!',
  '<angry> Stůj, ty jelito jedno!',
  'Stát! Mám nový boty a nechce se mi běhat, debile!',
  'Zastav, nebo to řeknu tvojí mamince!',
  'Policie! Polož to! Ať je to cokoliv!',
  'Neutíkej, kurva, já mám astma!',
];
export const COP_GUN = [
  '<angry> Odhoď tu rachejtli, magore!',
  '<angry> Stůj, nebo budu střílet! A tentokrát se trefím!',
  'Zbraň na zem! A opatrně, ať neupadne!',
  'Ruce nahoru! Obě, neošiď to, vole!',
  'Mám pistol a nebojím se ji začít hledat!',
  '<angry> Ruce vzhůru, nebo střílím! Teda zkusím to, kurva!',
];
export const COP_CARP = [
  '<angry> Kapra na zem! Pomalu, ty zvrhlíku!',
  '<angry> Ruce nahoru! A kapr ploutve!',
  '<angry> Máš na toho kapra zbroják?!',
];
export const COP_HIT = [
  '<scream> Strážník v prdeli! Pošlete posily a svačinu!', 'Au! Tohle mi nikdo nezaplatí, kurva!',
  'Au! Přesně tam, co včera!',
  'Au! Víš, kolik je s tím papírování?!',
  'Au! Já tě ani pořádně nehonil!',
  'Au! A to mám dneska svátek!',
];
export const COP_DOWN = [
  'Já měl… za pět minut… padla…',
  'Ten řízek… v lednici… je můj…',
  'Píchněte mi… odchod… až v šest…',
];
/** Tonda has just thrown him out of his own patrol car */
export const COP_CARJACK = [
  '<angry> Zloděj! Volejte policii! <breath> Kurva, to sem já!',
  '<angry> Ty hajzle! A v čem tě mám teď honit?!',
  '<angry> Seš zatčenej! A teď mě odvez na služebnu!',
  '<upset> Jen to ne! Já nechci zase na kolo!',
];
export const COP_FART = [
  '<angry> Kurva, to je chemická zbraň!',
  '<scream> Nemůžu dejchat, volejte hasiče!',
  'Ježíši Kriste, co ten člověk žral?!',
];
/** to whoever walks up, and again in answer to his good day */
export const COP_HELLO = [
  'Co chceš, občane? Mám za deset minut padla.', 'Neotravuj, nebo si tě zapíšu jen tak.',
  'Tak co sem dneska neviděl?',
  'Nestůj u mě. Vypadá to, že pracuju.',
  'Přiznání bereme jenom v úterý.',
  'Tebe znám. Visíš nám na lednici.',
];
/** Tonda speaks to the one who is chasing him: he pulls up, out of breath, and waits for an offer */
export const COP_WAIT = [
  'Zaplatím ti, když už nepoběžíš. <breath> Teda naopak.',
  'Vydrž, vole. <breath> Ceník mám v čepici.',
  'Ani krok, hajzle! <breath> Tím myslím sebe.',
  'Klidně si to rozmysli. <breath> Já si zatím lehnu.',
  'Nabízej, než doběhne kolega. Ten chce vždycky půlku.',
  'Dej mi peníze. <breath> Nebo umělý dejchání.',
];
/** Tonda ends that talk or walks away from it and has offered nothing: he has to run after him again */
export const COP_RESUME = [
  'To tě mám jako chytat zadarmo?!',
  '<upset> Vrať se! Já už si v duchu vybíral gril!',
  'Nic? <sigh> Tak kde sme přestali? Stůj, hajzle!',
  'Zase běhat?! <breath> Jestli chcípnu, napíšu ti vraždu!',
];
/** he takes the bribe: always a thousand for each star */
export const COP_DEAL = [
  'Tisícovka za hvězdičku a nepamatuju si ani vlastní jméno.',
  'Tisíc za hvězdičku. A já jenom dobíhal tramvaj.',
  'Za každou hvězdičku tisíc a v hlášení tě sežral sumec.',
  'Hvězdička je za tisíc. Byla levnější, ale zdražily energie.',
];
/** Tonda cannot afford the bribe: one more star, and the chase goes on */
export const COP_POOR = [
  'Bez peněz si pamatuju všechno. Ruce za hlavu, šmejde!',
  'S penězma seš podnikatel. Bez nich seš zatčenej!',
  'Nemáš na to, ty nulo?! A já ti málem začal vykat!',
  'To je všechno?! A z čeho mám žít? Z platu?!',
];
/** Tonda wants to settle it, but nobody is after him */
export const COP_CLEAN = [
  'Domluvit? Máš klobásu? Od rána sem nežral.',
  'Tebe přece nikdo nehledá. <sigh> Ani rodina.',
  'Nemáš ani hvězdičku. Předem neberu, to by byla korupce.',
  'Ty seš nevinnej. S tím ti bohužel nepomůžu.',
];
/** what the time is; a fine of two hundred follows */
export const COP_TIME = [
  'Je čas na tvoji pokutu, chytráku.',
  'Čas jsou peníze. Tvoje.',
  'Dvě stě korun. Hodinky nemám.',
  'Za stovku je půl. Za dvě ti řeknu čeho.',
];
export const COP_INSULTS = ['<angry> Urážka úřední osoby! Trefná, ale urážka!', '<angry> Tak to si zapíšu. Až se naučím psát.', '<angry> Tos přehnal, chytráku. Teď budu tvůj nejhorší sen.'];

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
  'Do protokolu napsali: muž, asi debil. Víc nevěděli.',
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
  'Doprava: na náměstí někdo jezdí jak prase. Pravděpodobně Tonda.',
  'Reklama: Pohřební služba Veselý konec. Pohřbíme dnes, platíte, až ožijete.',
  'Hledá se trpaslík, zlatý, reaguje na jméno Karel.',
  'Starosta otevřel nový chodník. Je stejně na hovno jako ten starý.',
  'Horoskop pro Berany: dneska radši nevstávejte, stejně to bude na hovno.',
  'V Dolní Lhotě shořela hasičská zbrojnice. Hasiči byli v hospodě.',
  'Sbírka na opravu kostela vynesla tři knoflíky a lístek do tomboly.',
  'Vědci zjistili, že tchyně žijí déle. Vědci dostali azyl.',
  'Důchodkyně ubránila poslední rohlík ve slevě. Útočník je v péči lékařů.',
  'Železářství U Reza hlásí: nové zboží. Policie hlásí: nové starosti.',
  'Doprava: tramvaj číslo jedna nejede. Řidič si šel pro párek.',
  'Od přehrady hlásí: voda je zelená, sumci spokojení.',
  'Nehoda: traktor srazil lavičku. Lavička je v umělém spánku.',
  'Upozornění: po Brodě chodí muž s lopatou. Nejde o údržbu silnic.',
  'Farnost hledá nového kostelníka. Starý našel mešní víno.',
  'Úřad práce hlásí rekord: jeden člověk si opravdu přišel pro práci.',
  'Nejstarší občanka prozradila recept na dlouhověkost: nemít co ztratit.',
  'Z potoka vylovili lednici. Byla plná. Nikdo se k ní nehlásí.',
  'V Dolních Prdelicích uteklo prase. Policie pátrá, sousedé už brousí nože.',
  'V Dolních Prdelicích proběhlo mistrovství v házení hnojem. Vítěz smrdí dodnes.',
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
  'Sídliště ef em. V bytě čtrnáct mají novou pračku. Celej barák to kurva slyší.',
  'Noční jízda. Jsou tři ráno. Běžte spát, magoři. Já taky nemůžu.',
  'Ticho. <breath> Konečně.',
];

// ---------------------------------------------------------------- Tonda

export const PICKUP: Record<string, string> = {
  carp: 'Vánoční kapr jako zbraň. Babička by se posrala radostí.',
  shovel: 'Lopata. Nástroj s tisícem využití. Tohle je tisící první.',
  pistol: 'Dědova pistole. Děda z ní nikdy nestřílel. Prej.',
  smg: 'Samopal. Teď mě na poště kurva pustěj dopředu.',
  shotgun: 'Myslivecká dvojka. Zajíci můžou klidně spát.',
  molotov: 'Domácí slivovice, sedmdesát procent. <sigh> Škoda ji pít.',
  rocket: 'Silvestrovská rachejtle. Návod byl čínsky, tak to bude překvapení.',
  vest: 'Neprůstřelná vesta. <laugh> Teď vypadám jak policajt, akorát mám mozek.',
};

export const KEBAB_EAT = [
  'Kebab s dvojitou cibulí a chilli. Kurva, to bude masakr.',
  'Tohle maso pamatuje sametovou revoluci. Ale chutná.',
  '<laugh> Česneková omáčka. Zadek mám nabitej.',
];
export const KEBAB_POOR = 'Na kebab nemám ani na cibuli, do prdele.';
export const FART_SAY = [
  '<laugh> Nadechnout, pánové!',
  'To máte od kebabu, vy hajzlové!',
  'Dejchejte z hluboka, je to zadarmo!',
  '<laugh> Chemická válka, vole!',
];
export const TIRED = [
  '<breath> Já už nemůžu. Mám plíce jak komín.', '<breath> Počkej, já chcípnu.',
  '<breath> Přesně proto kradu auta.',
  '<breath> Jednu nohu mám v hrobě. Druhá nemůže.',
  '<breath> Doktor říkal pohyb. Doktor je vrah.',
  '<breath> Takže tohle je sport. Fuj.',
];
export const VEST_GONE = 'Vesta je v hajzlu. Zbyla mi jenom frajeřina.';
export const NEWS_FART = 'Policie varuje před mužem, který útočí vlastním zadkem. Nepřibližujte se a nezapalujte sirky.';
export const BARKS = [
  'Na, ty píčo!', 'Tumáš, debile!', 'Za babku!', 'Tohle je od exekutora!', 'Máš po čumáku!', 'Šťastný a veselý, šmejde!', 'Máš to i s mašlí!',
  'Pozdravuj Ježíška!', 'Neber si to osobně, kokote!', 'Tohle bude bolet! Teda tebe.', 'Spi sladce, čuráku!', 'To máš za ten účet!', 'Lehni, vole!', 'Tady máš, hovado!',
];

export const CAR_QUIPS: Record<string, string[]> = {
  kuna: [
    'Jede to. Většinou.', 'Kufr smrdí po babičce.', 'Klimatizace: otevři okno, vole.', 'Rádio chytá jenom sračky.',
    'Tři válce. O čtvrtým se v rodině nemluví.',
    'Stovku jela jednou. Na odtahovce.',
    'Pedál plynu je jak novej. Babička ho nenašla.',
    'Volant má vůli. Boží.',
  ],
  jezevec: [
    'Najeto šest set tisíc, na tachometru devadesát.', 'Poctivý diesel. Smrdí upřímně.', 'Pod sedačkou něco žije a sere tam.',
    'Technickou dostal na dva roky. Technik taky.',
    'Jezevců sem ukrad už deset. Tohohle dvakrát.',
    'V přihrádce druhej mobil. Volá Beruška.',
    'Bydlel tu rozvedenej. Furt mu sem chodí pošta.',
    'Je z Německa. Němec o tom neví.',
  ],
  rys: [
    'Na leasing. Dvě splátky v prdeli.', 'Spotřeba: ano.', 'Sedačky po někom, kdo nestihl záchod.', 'Voní to po kokosu a podvodech.',
    'Všechny tři zrcátka mířej na řidiče.',
    'Právě sem ukrad něčí krizi středního věku.',
  ],
  mravenec: [
    'Instalatéři Zeman a synovec. Synovec je asi pořád vzadu.', 'Vzadu něco cinká. Snad trubky.',
    'Na dveřích je prstem napsáno: pomoc. Zevnitř.',
    'Hele, můj balík. Prej sem nebyl doma.',
    'V diáři maj u každýho dne: přijedem zejtra.',
    'Vejde se sem celej byt. Cizí.',
  ],
  bizon: [
    'Brzdy jsou objednaný. Dorazí na jaře, do prdele.', 'Couvat zásadně naslepo.',
    'Ráno vezl cihly. Teď veze písek.',
    'Bejval vyšší. Pak potkal viadukt.',
    'Na nárazníku má mouchy. A jednu Kunu.',
    'Tak vysoko se z naší rodiny nikdo nedostal.',
  ],
  taxi: [
    'Taxametr počítá i city.', 'Voňavý stromeček z roku devadesát čtyři.', 'Zadní sedačka zažila hrozný prasárny.',
    'Někdo tu zapomněl kebab. Už snědenej.',
    'Tak von nekecal. Drobný fakt nemá.',
    'Taxikář ti poradí se vším. Kromě cesty.',
  ],
  policie: [
    'Na sedačce nedojedený párek. Důkazní materiál.', 'Majáky fungujou, motor občas, policajti vůbec.',
    'Poprvý v životě sedím vepředu.',
    'Vysílačka hlásí ukradený policejní auto. Hrůza.',
    'Pokuty maj vyplněný dopředu. Na mě.',
    'Sedačka není vyseděná. Je vyležená.',
  ],
  sanitka: [
    'Spotřeba: dvanáct litrů a jeden pacient.', 'Siréna zdarma, lehátko za příplatek.',
    'Na lehátku jsou bačkory. Natažený.',
    'Pacient vzadu mi kecá do řízení.',
    'V lednici ledvina. Nebo svačina.',
    'Když chcípne, vzadu je defibrilátor.',
  ],
  hasici: [
    'Hadice děravá, ale siréna parádní.',
    'V přihrádce sirky a seznam stodol.',
    'Hadice má deset metrů. Všem říkaj dvacet.',
    'Hasičskej kalendář bez triček. Radši uhořím.',
    'Vodu šetřit. Je slíbená do bazénu.',
    'Sekera je na dveře. I na odemčený.',
  ],
  popelari: [
    'Nikdo se neptá, co vezeš.', 'Smrad, na kterej se nezapomíná.',
    'Lis spolkne gauč nebo dva svědky.',
    'V pět ráno budí sídliště. Má na to tlačítko.',
    'Takže tady skončil můj životopis.',
    'Vezu půlku města. Tu lepší.',
  ],
  traktor: [
    'Dvacet za hodinu, sto na respektu.', 'Traktor! Teď sem král Prdelic.',
    'Vozil hnůj i nevěsty. Bez mytí.',
    'Z příkopu už vytáhl celou dědinu. Po jednom.',
    'Policajti mě můžou honit pěšky.',
    'Koupenej z dotace na motýly.',
  ],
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
  radnice: 'Na radnici. Jdu tam někomu vynadat.',
  hospoda: 'Do hospody U Kance, a šlápni na to, vole!',
  kostel: 'Ke svatýmu Havranovi. Mám co zpovídat.',
  hrbitov: 'Na hřbitov. Ne, ještě tam nezůstávám, chytráku.',
  park: 'Do parku. Chci si v klidu nadávat na holuby.',
  nemocnice: 'Do nemocnice. Mám v prdeli vidličku. Neptej se.',
  policie: 'Na policajty. Udat souseda, hajzla jednoho.',
  skola: 'Do základky. Třídní schůzky. <sigh> Do prdele.',
  ruda: 'K Rudovi do servisu. Auto mi chcíplo.',
  lakovna: 'Do lakovny. A nikomu to neříkej.',
  kocourek: 'Ke Kocourkovi. Nesu tlustou obálku.',
  pivovar: 'Do pivovaru! Honem, kurva, honem!',
  nadrazi: 'Na nádraží. A dělej, ujede mi vlak.',
  trafika: 'K trafice babky Libuše.',
  vecerka: 'Do večerky. Došel mi rum.',
  panelak: 'K paneláku na sídlišti. Kde smrdí výtah.',
  zbrane: 'Do železářství U Reza. Pro hřebíky. <laugh> Jasně, pro hřebíky.',
  krtci: 'Na zahrádky, honem! Soused kope tunel a mně tuhne beton.',
};

export const HELLO: Reaction = {
  town: [
    p('A nemluv na mě, vole.'),
    p('Jedeme za tchyní, takže co nejpomalejc.'),
    p('Šlápni na to, honí mě bývalá!', 'Šlápni na to, honí mě bývalej!'),
    p('Kufr mi neotvírej. Vážně ne.'),
    p('Platím hotově. A kdyby se někdo ptal, nikdy si mě neviděl.'),
    p('Spěchám, za hodinu mám svatbu a ještě nevím s kým.', 'Rodím! <laugh> Ne, dělám si prdel. Ale spěchám.'),
  ],
  village: [],
};

export const BYE: Reaction = {
  town: [
    p('Dík. Bylo to jak na horský dráze bez brzd.'),
    p('Tady máš. Drobný si nech na psychologa.'),
    p('Řídíš jak moje bývalá. Proto je bývalá.', 'Řídíš jak můj bývalej. Proto je bývalej.'),
    p('Dík. <sigh> Už nikdy, ty magore.'),
    p('Krása. Příště polezu radši po čtyřech.'),
  ],
  village: [],
};

// ---------------------------------------------------------------- the ironmonger

export const REZA_HELLO = [
  'Hřebíky, šrouby, raketomety. Co to bude, vole?',
  'Vítejte. Slevu dávám jenom rodině. Rodinu nemám.',
  'Dobrej. Reklamace neberu, zvlášť ne od mrtvejch.',
  'Mám všecko. Co nemám, to ti udělám z trubky.',
  'Zavři, táhne. A policajti taky, hajzlové.',
  'Nový zboží! Trochu použitý, ale enom jednou.',
];
export const REZA_SOLD = [
  'Výborná volba. Účtenku nevystavuju, tiskárna je na zabíjačce.',
  'A kdyby se někdo ptal, koupil jste to u konkurence.',
  'Na to je záruka dva roky. Nebo dvacet sekund.',
  'Hlavně to nezkoušej tady. Posledně mi ulítla výloha.',
  'Dík. Kdyby to nefungovalo, tak to po něm hoď.',
];
export const REZA_POOR = 'Bez peněz ani hřebík, somráku.';

// ---------------------------------------------------------------- the last day of the year and the first one

/** the last day of the year, or the first one: the phone knows which */
export type Party = 'silvestr' | 'novyrok';

/** what people in the street say on those two days, to themselves or to the hero */
export const PARTY_CHAT: Record<Party, Record<Persona, string[]>> = {
  silvestr: {
    strejc: [
      'Předsevzetí mám enom jedno. Dožít sa oběda.',
      'Šampus nechcu. Bublinky si dělám sám. Ve vaně.',
      'Strčil sem petardu do hnoja. Celá dědina má novou fasádu.',
    ],
    brnak: [
      'Soused už slaví. Přiťuk sem si s ním přes zeď. Kladivem.',
      'Koupil sem chlast na celou noc. Vydržel do druhýho patra.',
      'Od zejtra nechlastám, nekouřím a nelžu. Dneska ještě lžu.',
    ],
    tetka: [
      'Na Silvestra sa nesmí prat, umřel by mi starej. Peru už třetí várku.',
      'Pes je pod stolem ze strachu. Dědek ze židle.',
      'Sousedova rachejtla skončila u nás v ložnici. Konečně tam něco bouchlo.',
    ],
    mlada: [
      'Silvestra strávím v posteli s pěti najednou. S chlebíčkama.',
      'Na Silvestra nosím flitry. Ať mě ráno v křoví najdou.',
      'Bejvalýmu sem poslala rachejtli. Zapálenou.',
    ],
  },
  novyrok: {
    strejc: [
      'Kdo tu tak dupe, kurňa? <breath> Aha. To su já.',
      'Hledám zuby. Naposled sem je viděl v salátu.',
      '<happy> Po včerejší petardě neslyším starou. Tož šťastnej novej rok!',
    ],
    brnak: [
      'Nevím, kde sem včera slavil, vole. Na čele mám razítko z pošty.',
      'Chodím se omlouvat za včerejšek. Zbejvaj mi ještě dvě ulice.',
      'Slíbil sem si, že začnu běhat. Už mě honil pes. Splněno.',
    ],
    tetka: [
      '<happy> Sbíraly sme chlapy po příkopách. Mám cizího, ale neměním.',
      'Uvařila sem čočku, aby byly peníze. Zatím sú enom prdy.',
      'Aj náš kohút má kocovinu. Dneska enom zašeptal.',
    ],
    mlada: [
      'Novej rok, nový já. To starý ještě leží u popelnic.',
      'Spala sem v cizí předsíni. A ta svině je větší než můj byt.',
      'Letos už nebudu mluvit sprostě. Ani hovno.',
    ],
  },
};

/** what two of them say to each other; the k-th of a day is recorded by the k-th actor, just like TALKS */
export const PARTY_TALKS: Record<Party, { who: [Persona, Persona]; lines: string[] }[]> = {
  silvestr: [
    { who: ['strejc', 'tetka'], lines: ['<surprise> Anežko, proč máte v kuchyni hasiče?', 'Starej koupil rachejtle.', '<surprise> A proč tam sedí aj farář?', 'Tu největší si vyrobil sám.'] },
    { who: ['brnak', 'mlada'], lines: ['Dáš si šampus? Je z benzínky.', '<surprise> Ty vole, proč je modrej?', 'Aby v autě nezamrznul.', 'Tak nalej.'] },
  ],
  novyrok: [
    { who: ['tetka', 'strejc'], lines: ['<surprise> Ferdo, kde máš obočí?', 'Zbyla mi jedna rachejtla.', 'A aspoň letěla?', 'Rachejtla né. Zato kůlňa.'] },
    { who: ['brnak', 'mlada'], lines: ['<fear> Ty vole, v noci sem prej někoho požádal o ruku.', 'Jo. Lampu na náměstí.', 'A co řekla?', 'Nic. Jenom zhasla.'] },
  ],
};

/** the radio, good for both days */
export const PARTY_NEWS: string[] = [
  'Město odpálilo rozpočet na celý rok. Trval čtyři minuty a byl převážně zelený.',
  'Nemocnice prosí oběti petard: prsty noste s sebou. A podepsané.',
  'Televize vysílá silvestrovskou zábavu ze záznamu. Smějící se publikum už nežije.',
];

/** Tonda looking up at the fireworks */
export const PARTY_TONDA: string[] = [
  'Všude to bouchá a výjimečně za to nemůžu já.',
  'Pálej to moc vysoko. Radnice ještě stojí.',
  'Babka ohňostroje miluje. Vždycky to někoho trefí.',
];

/** the narrator at midnight; also printed under the headline PŮLNOC! */
export const MIDNIGHT = 'Šťastný nový rok, ten starý už tě měl dost!';

// ---------------------------------------------------------------- the mole buyer at the allotments

/** the old man in the window, to whoever walks by while no round is on */
export const MOLE_CALL = [
  'Vykupuju krtky za hotové! Aj bourané, aj nepojízdné.',
  'Krtky beru. Měď už né, pak nejezdily vlaky.',
  'Na co ty krtky chcu? Neptaj sa a daj si kebab.',
];
/** he has just sold somebody a kebab */
export const MOLE_KEBAB = [
  'Kdyby ti v tom křupla helma, vyplivni ju. Je na zálohu.',
  'Šak je to zdravé. Bez lepku, bez laktózy a bez hygieny.',
];
/** the round is over and there are too few of them */
export const MOLE_BAD = [
  'Krtek je slepý, ogare. Na co sa vymluvíš ty?',
  'Toto? Moja stará jich víc zašlape cestou na hajzl.',
  'Kurňa! Máš dvě ruky a obě na reklamaci.',
];
/** the round is over and there is a heap of them, or a record */
export const MOLE_GOOD = [
  'Tolik tunelářů nechytli policajti za třicet roků!',
  'Tebe sem měl mít za zeťa! Ten náš netrefí ani dom.',
  'Tož to je úroda! Musím koupit větší mlýnek.',
];
/** no mole but the neighbour in the red helmet, digging his way to the pub */
export const MOLE_NEIGHBOUR = [
  'Nejsem krtek, vole! Sem ženatej!',
  'Kurva! A teď nevím, kterým směrem je hospoda!',
  'Naval kilo! Kopu tunel do hospody a nemám na pivo!',
  'Konečně světlo na konci tunelu! A hned po palici!',
];
/** Tonda as a round begins */
export const MOLE_TONDA = [
  'Devět jamek. Golf pro chudý.',
  'Dvacka za hlavu. Jindy mlátím zadarmo.',
  'Vždycky sem chtěl dělat se zvířatama.',
];
/** on the radio after the first round that went well */
export const NEWS_MOLES = 'Policie hledá ve svých řadách krtka. Zahrádkáři za něj nabízejí dvacet korun.';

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
  const each = (fn: (who: Persona, n: number) => void) => {
    for (const who of [...FOLK.town, ...FOLK.village]) for (let n = 0; n < ACTORS; n++) fn(who, n);
  };
  // each actor records their own share of what their sort says
  const react = (m: Mood, ...lists: Reaction[]) => {
    for (const list of lists) each((who, n) => add(actorOf(who, n), m, ...part(list, who, n)));
  };
  for (const lines of Object.values(SCRIPT)) for (const l of lines) add(l.voice, 'talk', l.text);
  each((who, n) => add(actorOf(who, n), 'chat', ...share(CHAT[who], n)));
  // a conversation is recorded by one actor on each side (see street.ts)
  TALKS.forEach((t, k) => t.lines.forEach((line, i) => add(actorOf(t.who[i % 2], k), 'chat', line)));
  react('chat', GREET);
  react('fear', SCARED, AIMED, ROBBED);
  react('pain', HIT, PUNCHED, SHOT);
  react('angry', ANGRY, CARJACK, HONKED, BAIL, RAGE, INSULTED);
  react('upset', PAINTED, REFUSE);
  react('panic', GUNFIRE);
  react('surprise', CARPED, UNCLE);
  react('dying', LASTWORDS);
  react('chat', HOW, WORK, NOWORK, GNOME, NOGNOME, GUNS, GIVE, HELLO, BYE);
  react('happy', LAUGH);
  // a passenger is cast to suit the destination (see fareVoice)
  Object.values(TO).forEach((t, i) => {
    for (const who of FOLK.town) add(actorOf(who, fareActor(i)), 'chat', t);
  });
  add('bezdak', 'beg', ...BUM_CALL);
  add('bezdak', 'upset', ...BUM_BYE);
  add('bezdak', 'pain', ...BUM_HURT);
  add('bezdak', 'fear', BUM_AIMED);
  add('bezdak', 'dying', BUM_LAST);
  add('bezdak', 'chat', ...Object.values(BUM_REPLY).flat(), BUM_POOR, ...BUM_GNOME, BUM_NOGNOME);
  add('tonda', 'chat', ...Object.entries(ASK).filter(([k]) => k !== 'rob' && !MUTE_ASKS.includes(k as AskId)).map(([, t]) => t));
  add('tonda', 'chat', ...Object.entries(ASK_ALT).filter(([k]) => k !== 'rob' && !MUTE_ASKS.includes(k as AskId)).flatMap(([, ts]) => ts));
  add('tonda', 'angry', ASK.rob, ...ASK_ALT.rob, ...ASK_ALT.insult, ...ASK_ALT.copInsult);
  add('tonda', 'happy', ...JOKES);
  add('tonda', 'talk', ...Object.values(PICKUP));
  add('tonda', 'shout', ...BARKS);
  add('tonda', 'dry', ...Object.values(CAR_QUIPS).flat());
  add('tonda', 'happy', ...KEBAB_EAT, ...FART_SAY);
  add('tonda', 'upset', KEBAB_POOR, ...TIRED, VEST_GONE);
  for (const v of ['cop', 'cop2'] as const) {
    add(v, 'shout', ...COP_SHOUTS, ...COP_GUN, ...COP_CARP);
    add(v, 'pain', ...COP_HIT);
    add(v, 'dying', ...COP_DOWN);
    add(v, 'dry', ...COP_HELLO, ...COP_WAIT, ...COP_DEAL, ...COP_TIME);
    add(v, 'angry', ...COP_RESUME, ...COP_POOR, ...COP_INSULTS, ...COP_CARJACK);
    add(v, 'chat', ...COP_CLEAN);
    add(v, 'panic', ...COP_FART);
  }
  add('narr', 'announce', ...Object.values(NARR), ...Object.values(TITLES));
  add('narr', 'dry', ...BUSTED, ...WASTED);
  add('news', 'read', ...NEWS_IDLE, ...NEWS_STARS, NEWS_SHOOTING, NEWS_RAIN, ...Object.values(NEWS_AFTER), NEWS_FART);
  add('dj', 'announce', ...STATION_LINES);
  add('gnome', 'chat', ...GNOMES);
  add('reza', 'talk', ...REZA_HELLO, ...REZA_SOLD);
  add('reza', 'upset', REZA_POOR);
  // the last day of the year is merry, on the first one everything hurts
  for (const [day, m] of [['silvestr', 'happy'], ['novyrok', 'upset']] as const) {
    each((who, n) => add(actorOf(who, n), m, ...share(PARTY_CHAT[day][who], n)));
    PARTY_TALKS[day].forEach((t, k) => t.lines.forEach((line, i) => add(actorOf(t.who[i % 2], k), m, line)));
  }
  add('news', 'read', ...PARTY_NEWS);
  add('tonda', 'dry', ...PARTY_TONDA);
  add('narr', 'announce', MIDNIGHT);
  // the mole buyer and his neighbour
  add('strejc3', 'chat', ...MOLE_CALL, ...MOLE_KEBAB);
  add('strejc3', 'upset', ...MOLE_BAD);
  add('strejc3', 'happy', ...MOLE_GOOD);
  add('brnak2', 'pain', ...MOLE_NEIGHBOUR);
  add('tonda', 'dry', ...MOLE_TONDA);
  add('news', 'read', NEWS_MOLES);
  return out;
}

/** which passenger has the i-th destination recorded */
const fareActor = (i: number) => Math.floor(i / 2) % ACTORS;
export function fareVoice(place: string, female: boolean): { persona: Persona; actor: number } {
  const i = Math.max(0, Object.keys(TO).indexOf(place));
  return { persona: FOLK.town[female ? 1 : 0], actor: fareActor(i) };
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
