/** the Android app can update itself: the offer under the big buttons of the main menu. In a browser there is none of it. */

/** what android/java/cz/kseft/app/Updates.java lends to the page; it never calls us, we ask */
interface App { version(): number; state(): string; update(): void; browser(): void }
interface State { state?: string; news?: string; percent?: number; size?: number }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** how long a row that has just come up lets taps through to nobody: it pushes the menu, and a finger may be on its way to NOVÁ HRA */
const FRESH = 1200;

/** the title of the last change, without the words that are there for whoever makes the game */
const news = (s: State) => {
  const title = String(s.news ?? '').replace(/^KŠEFT:\s*/, '').replace(/^směna hotová,\s*/, '').trim();
  return title ? `Nového: ${title}` : 'Je venku nová verze.';
};

/** for every state the button (none: no button), the words, and whether the browser is offered */
const LOOKS: Record<string, (s: State) => [string, string, boolean]> = {
  ready: (s) => [`AKTUALIZOVAT${s.size ? ` · ${Math.round(s.size / 1048576)} MB` : ''}`, news(s), false],
  permit: () => ['POVOLIT INSTALACI', 'Zapni „Povolit z tohoto zdroje“ a vrať se sem.', true],
  loading: (s) => [`STAHUJU ${s.percent ?? 0} %`, 'Klidně zatím hraj, instalace na tebe počká v menu.', false],
  installing: () => ['', 'Appka se teď zavře, pak ji zase otevři. Kdyby se Android ptal, odkývej mu to.', false],
  failed: () => ['ZKUSIT ZNOVU', 'Samo to nevyšlo. Zkus to znovu, nebo ji stáhni po staru. O postup nepřijdeš.', true],
};

export function watchUpdates() {
  const app = (window as unknown as { kseftApp?: App }).kseftApp;
  if (!app) return;
  const go = $<HTMLButtonElement>('update-go'), web = $('update-web');

  const row = $('update');
  let lighting = 0;
  // the class also fades the row in (src/index.html)
  const comeUp = () => {
    clearTimeout(lighting);
    row.classList.add('fresh');
    lighting = window.setTimeout(() => row.classList.remove('fresh'), FRESH);
  };

  // the app counts on being asked only while the player can read the answer: it installs, and so ends, then
  const look = () => {
    if (document.hidden || ($('menu').hidden && !$('loading').contains($('update'))) || !$('songs').hidden) return;
    let s: State = {};
    try {
      s = JSON.parse(app.state()) ?? {};
    } catch {
      /* then there is nothing to offer */
    }
    const looks = LOOKS[s.state ?? ''];
    const was = row.hidden;
    row.hidden = !looks;
    if (!looks) return;
    if (was) comeUp();
    row.dataset.state = s.state;
    const [button, words, browser] = looks(s);
    go.hidden = !button;
    go.textContent = button;
    go.disabled = s.state === 'loading';
    go.style.setProperty('--done', `${go.disabled ? s.percent ?? 0 : 0}%`);
    web.hidden = !browser;
    $('update-say').textContent = words;
  };
  const press = (what: 'update' | 'browser') => () => {
    if (row.classList.contains('fresh')) return;
    try {
      app[what]();
    } catch {
      /* the next look shows what came of it */
    }
    look();
  };
  go.addEventListener('click', press('update'));
  web.addEventListener('click', press('browser'));

  try {
    const version = app.version();
    if (version > 0) $('version').textContent = ` Verze ${version}.`;
  } catch {
    /* it is only small print */
  }
  look();
  setInterval(look, 1000);
}
