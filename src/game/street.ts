/**
 * The life of the street: whose turn it is to talk (one voice at a time, so nobody
 * shouts over anybody), people stopping for a word, and the man who needs a smoke.
 */
import type { Speech } from '../audio/voice.ts';
import { angleDiff, dist } from '../core/math.ts';
import { pick, rnd } from '../core/rng.ts';
import { ACTORS, BUM_BYE, BUM_CALL, NEWS_IDLE, PARTY_CHAT, PARTY_NEWS, PARTY_TALKS, regionOf, TALKS, type Persona } from './dialogue.ts';
import type { Game } from './game.ts';
import { voiceOf, type Ped } from './peds.ts';

/** what may cut off what: idle talk, a reaction, police and gunfire, what is done to somebody */
export const CHAT = 0;
export const REACT = 1;
export const ALARM = 2;
export const YOU = 3;

/** roughly how long a line takes to say */
export const sayTime = (text: string) => 1 + text.length * 0.065;

/** where somebody's bubble and voice come from */
export const mouth = (p: Ped) => () => (p.gone ? null : { x: p.x, y: p.state === 'dead' || p.state === 'down' ? 1.2 : 2.6, z: p.z });

interface Meeting {
  a: Ped;
  b: Ped;
  lines: string[];
  i: number;
  wait: number;
  speech: Speech | null;
  until: number;
}

export class Street {
  private g: Game;
  private said: { prio: number; speech: Speech | null; until: number } | null = null;
  private restUntil = 0;
  private meeting: Meeting | null = null;
  private nextMeeting = 3;
  /** every conversation so far, the latest first */
  private heard: (typeof TALKS)[number][] = [];
  private recent = new Map<string, number>();

  constructor(g: Game) {
    this.g = g;
  }

  reset() {
    this.said = null;
    this.restUntil = 0;
    this.meeting = null;
    this.nextMeeting = 3;
    this.recent.clear();
  }

  /** a line out of the list that has not been heard for the longest */
  fresh<T>(list: T[], text: (item: T) => string = String): T {
    const at = (item: T) => this.recent.get(text(item)) ?? -1;
    const never = list.filter((item) => at(item) < 0);
    if (never.length) return pick(never);
    const older = [...list].sort((a, b) => at(a) - at(b));
    return pick(older.slice(0, Math.max(1, list.length >> 1)));
  }

  /** what a main character says next: none of a list again before the others have had a turn */
  next<T>(list: T[], text: (item: T) => string = String): T {
    const item = this.fresh(list, text);
    this.note(text(item));
    return item;
  }

  /** this has just been said */
  note(text: string) {
    this.recent.set(text, this.g.time);
  }

  /** when there is nothing to report. On the two party days their own news go first, each once, and then in with the rest */
  news(): string {
    if (!this.g.party) return this.next(NEWS_IDLE);
    const today = PARTY_NEWS.filter((text) => !this.recent.has(text));
    return this.next(today.length ? today : [...PARTY_NEWS, ...NEWS_IDLE]);
  }

  /** on those two days every other thing people say is about it; null for anything else */
  festive(who: Persona): string[] | null {
    const day = this.g.party;
    return day && Math.random() < 0.5 ? PARTY_CHAT[day][who] : null;
  }

  /** two people are in the middle of a conversation */
  get chatting() {
    return !!this.meeting;
  }

  private get speaking() {
    const s = this.said;
    return !!s && this.busy(s.speech, s.until);
  }

  /** still being said? (a clip that never reports its end must not silence the street for good) */
  private busy(speech: Speech | null, until: number) {
    // the recording did not come: the words over the head take their time all the same
    if (speech?.done && !speech.heard) speech = null;
    return speech ? !speech.done && this.g.time < until + 4 : this.g.time < until;
  }

  /** may something this weighty be said now? `flowing`: the next line of a talk needs no pause */
  may(prio: number, flowing = false): boolean {
    const g = this.g;
    if (prio < YOU && (g.dialog || g.voices.speaking('talk') || g.voices.speaking('narr'))) return false;
    if (this.speaking) return prio > this.said!.prio;
    return prio > CHAT || flowing || g.time >= this.restUntil;
  }

  /** what is being said just now: whoever says it can cut it short */
  get turn(): object | null {
    return this.speaking ? this.said : null;
  }
  cut(turn: object | null) {
    if (!turn || turn !== this.said) return;
    this.said.speech?.stop();
    this.said = null;
  }

  /** somebody has the floor now */
  take(prio: number, speech: Speech | null, seconds: number) {
    if (this.speaking) this.said!.speech?.stop();
    const until = this.g.time + seconds;
    this.said = { prio, speech, until };
    this.restUntil = until + rnd(2, 4.5);
  }

  update(dt: number) {
    this.converse(dt);
    this.beg(dt);
  }

  // ---------- conversations ----------

  private converse(dt: number) {
    const g = this.g;
    const m = this.meeting;
    if (!m) {
      this.nextMeeting -= dt;
      if (this.nextMeeting > 0) return;
      this.nextMeeting = 0.6;
      this.meet();
      return;
    }
    const still = (p: Ped) => !p.gone && p.state === 'chat';
    if (!still(m.a) || !still(m.b) || dist(m.a.x, m.a.z, g.player.x, g.player.z) > 30) return this.part(m);
    if (this.busy(m.speech, m.until)) return;
    if ((m.wait -= dt) > 0) return;
    if (m.i >= m.lines.length) return this.part(m);
    const who = m.i % 2 ? m.b : m.a;
    const line = m.lines[m.i];
    const said = g.bark(voiceOf(who), line, mouth(who), { rate: who.rate, flowing: m.i > 0 });
    if (said === false) {
      m.wait = 0.8;
      return;
    }
    who.spoke = true;
    m.speech = said === true ? null : said;
    m.until = who.talks = g.time + sayTime(line);
    m.i++;
    m.wait = m.i < m.lines.length ? rnd(0.2, 0.5) : 1.4;
  }

  /** two people who could stop for a word: standing together already, or passing each other */
  private meet() {
    const g = this.g;
    const pl = g.player;
    if (g.dialog || g.over || g.focus.asking) return;
    const free = (p: Ped) =>
      !p.cop && !p.bum && !p.busy && !p.gone && p !== g.focus.ped && (p.state === 'walk' || p.state === 'idle' || p.state === 'chat') && g.time - p.chatted > 30;
    const near = g.peds.list.filter((p) => free(p) && dist(p.x, p.z, pl.x, pl.z) < 18);
    for (const a of near) {
      const b = a.state === 'chat' ? a.mate : near.find((o) => o !== a && o.state !== 'chat' && o.persona !== a.persona && regionOf(o.persona!) === regionOf(a.persona!) && dist(a.x, a.z, o.x, o.z) < 4);
      if (b && free(b) && this.start(a, b)) return;
    }
  }

  private start(a: Ped, b: Ped): boolean {
    // the n-th conversation is recorded by one actor on each side: somebody already heard keeps their voice
    const voiced = (p: Ped, n: number) => !p.spoke || p.actor === n % ACTORS;
    // (n counts from the start of its own list, for the talks of a party day too)
    const today = this.g.party ? PARTY_TALKS[this.g.party] : [];
    const fits = [today, TALKS].flatMap((list) => list.map((t, n) => ({ t, n }))).filter(({ t, n }) => {
      const [x, y] = t.who[0] === a.persona ? [a, b] : [b, a];
      return t.who[0] === x.persona && t.who[1] === y.persona && voiced(x, n) && voiced(y, n);
    });
    if (!fits.length) return false;
    // what belongs to the day goes first until it has been heard; whatever was heard lately waits its turn
    const news = fits.filter((f) => today.includes(f.t) && !this.heard.includes(f.t));
    const lately = this.heard.slice(0, 6);
    const fresh = fits.filter((f) => !lately.includes(f.t));
    const { t, n } = pick(news.length ? news : fresh.length ? fresh : fits);
    this.heard = [t, ...this.heard.filter((h) => h !== t)];
    if (t.who[0] !== a.persona) [a, b] = [b, a];
    a.actor = b.actor = n % ACTORS;
    a.state = b.state = 'chat';
    a.mate = b;
    b.mate = a;
    this.meeting = { a, b, lines: t.lines, i: 0, wait: 0.3, speech: null, until: 0 };
    return true;
  }

  private part(m: Meeting) {
    for (const p of [m.a, m.b]) {
      if (p.state === 'chat') p.state = 'walk';
      p.mate = null;
      p.chatted = this.g.time;
    }
    // and off they go, each their own way
    m.b.dir = m.a.dir === 1 ? -1 : 1;
    this.meeting = null;
    this.nextMeeting = rnd(14, 24);
  }

  // ---------- the man who needs a smoke ----------

  private beg(dt: number) {
    const g = this.g;
    const pl = g.player;
    for (const p of g.peds.list) {
      const bum = p.bum;
      if (!bum || p.state !== 'beg') continue;
      const d = dist(p.x, p.z, pl.x, pl.z);
      if (d < 10) p.a += angleDiff(p.a, Math.atan2(pl.z - p.z, pl.x - p.x)) * Math.min(1, 8 * dt);
      if (!pl.vehicle && d < 6.5 && g.time >= bum.next && !g.dialog && !g.over && !g.focus.asking) {
        if (g.bark('bezdak', this.fresh(BUM_CALL), mouth(p), { prio: REACT }) !== false) {
          bum.next = g.time + rnd(18, 28);
          bum.waiting = true;
        }
      } else if (bum.waiting && d > 10) {
        bum.waiting = false;
        if (Math.random() < 0.6) g.bark('bezdak', this.fresh(BUM_BYE), mouth(p), { flowing: true });
      }
    }
  }
}
