/**
 * How far the player has got and how he likes the game set, from one evening to the next: the only place that reads and
 * writes them. The Android app keeps them itself, because localStorage gets to the disk of a phone seconds later and is
 * lost with an app thrown away before that. There it is the second copy, in a browser the only one.
 */

/** what is kept, and what every copy of it has had since the first version of the game; without that it is a scrap */
const KEPT = { 'kseft.save': 'done', 'kseft.settings': 'quality' } as const;
type Key = keyof typeof KEPT;

/** what android/java/cz/kseft/app/Progress.java lends to the page; what it does not have comes as undefined */
interface App { load(key: Key): unknown; save(key: Key, text: string): void }
const app = () => (window as unknown as { kseftProgress?: App }).kseftProgress;

const whole = (key: Key, text: unknown): text is string => {
  try {
    return KEPT[key] in JSON.parse(text as string);
  } catch {
    return false;
  }
};

/** null when there is none */
export function load(key: Key): string | null {
  let second: string | null = null;
  try {
    second = localStorage.getItem(key);
  } catch {
    /* a private window */
  }
  try {
    const first = app()?.load(key);
    if (whole(key, first)) return first;
    // nothing yet: the player has just updated from a version that kept it only here
    if (!first && second) app()?.save(key, second);
  } catch {
    /* an app that is out of order is no app */
  }
  return second;
}

export function save(key: Key, text: string) {
  try {
    app()?.save(key, text);
  } catch {
    /* there is still the other one */
  }
  try {
    localStorage.setItem(key, text);
  } catch {
    /* a private window: play without saving */
  }
}
