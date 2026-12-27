/** what the side jobs leave behind in town, and the plot with a view: a grave to buy and hide in */
import { dist } from '../core/math.ts';
import { rnd } from '../core/rng.ts';
import { BARN, type Prop } from '../entities/props.ts';
import type { Marker } from '../gfx/renderer.ts';
import { clean, COP_LOST, GRAVE_POOR, GRAVE_SOLD, GRAVE_UP, SCRIPT } from './dialogue.ts';
import type { Game } from './game.ts';
import { YOU } from './street.ts';

/** by the middle path of the cemetery, on the sunny side */
export const PLOT = { x: 373.6, z: 47, price: 25000 };
const DOOR = { x: PLOT.x, z: PLOT.z + 2.6 };
const SIGN_TIME = 2.2;
const DIVE_TIME = 0.8;
const ASLEEP = 3.2;

export class Extras {
  private g: Game;
  /** seconds left under the lid; the hero is not to be seen */
  hidden = 0;
  /** hiding from the police rather than sleeping */
  private hunted = false;
  /** must walk away before it asks again */
  private armed = true;
  /** the priest has had his say; standing still now signs the papers */
  private signing = false;
  private wait = 0;

  constructor(g: Game) {
    this.g = g;
  }

  reset() {
    this.hidden = 0;
    this.wait = 0;
    this.armed = true;
    this.signing = false;
  }

  get owned() {
    return this.g.missions.flags.has('hrob');
  }

  update(dt: number) {
    const g = this.g;
    const p = g.player;
    if (this.hidden > 0) return this.lie(dt);
    const d = dist(p.x, p.z, DOOR.x, DOOR.z);
    const here = !p.vehicle && p.down <= 0 && !g.over && d < 1.5;
    if (d > 3) {
      this.armed = true;
      this.signing = false;
    }
    if (!here || !this.armed || g.dialog) {
      this.wait = 0;
      return;
    }
    if (this.owned) {
      const stars = g.wanted.stars;
      if (stars > 0 && !g.wanted.evading) {
        this.armed = false;
        g.message('Teď ne, koukaj ti na prsty. Nejdřív jim zmiz z očí.', 'bad');
        return;
      }
      if ((this.wait += dt) < DIVE_TIME) return;
      this.wait = 0;
      this.armed = false;
      this.hunted = stars > 0;
      this.hidden = ASLEEP;
      g.focus.clear();
      g.audio.door();
      g.fx.dust(PLOT.x, PLOT.z, 0.5, 0.42, 0.32);
      if (this.hunted) {
        g.wanted.clear();
        g.bark('cop', COP_LOST, () => ({ x: PLOT.x + 4, y: 2.4, z: PLOT.z + 3 }), { prio: YOU, life: 3.4 });
      } else g.message('Dobrou noc. Zaklop za sebou.', 'info');
      return;
    }
    if (g.missions.active) return;
    if (!this.signing) {
      this.armed = false;
      if (g.wanted.stars > 0) return g.message('Farář schází z cesty každýmu, za kým jedou majáky.', 'bad');
      if (p.money < PLOT.price) {
        g.voices.say('priest', GRAVE_POOR, { ch: 'talk', fx: 'church' });
        return g.message(`Farář: „${clean(GRAVE_POOR)}“`, 'info');
      }
      g.talk([...SCRIPT.hrob1, ...SCRIPT.hrob2, ...SCRIPT.hrob3], () => {
        this.signing = this.armed = true;
        g.message('Zůstaň stát a hrob je tvůj. Odejdi a nic.', 'info');
      }, 'hrob');
      return;
    }
    if ((this.wait += dt) < SIGN_TIME) return;
    this.wait = 0;
    this.armed = this.signing = false;
    p.money -= PLOT.price;
    g.missions.flags.add('hrob');
    g.fx.money(p.x, p.z, -PLOT.price);
    g.fx.sparks(PLOT.x, 1, PLOT.z, 30);
    g.audio.success();
    g.showBanner('NOVÁ ADRESA', 'Hrob s výhledem je tvůj. Zmiz policajtům z očí a zalez si, nebo se tu vyspi.', 'good');
    g.voices.say('priest', GRAVE_SOLD, { ch: 'talk', fx: 'church' });
    g.save();
  }

  private lie(dt: number) {
    const g = this.g;
    const p = g.player;
    p.x = PLOT.x;
    p.z = PLOT.z + 0.4;
    p.vx = p.vz = 0;
    if (Math.random() < dt * 5) g.fx.smoke(PLOT.x - 0.72, 2, PLOT.z - 0.65, 0.8, 0.3, 2, 0.45);
    if ((this.hidden -= dt) > 0) return;
    this.hidden = 0;
    p.place(DOOR.x, DOOR.z + 0.4);
    // a night in there puts you right; a hunt only needs a moment
    if (!this.hunted) g.clock = g.clock > 5 * 60 && g.clock < 18 * 60 ? 20.5 * 60 : 6 * 60;
    g.audio.door();
    g.audio.heal();
    g.message(this.hunted ? 'Vonásek prošel kolem, pokřižoval se a šel domů.' : 'Vyspáno, uloženo. Jako znovuzrozenej.', 'good');
    g.tonda(g.street.next(GRAVE_UP), YOU);
    g.save();
  }

  /** everything of ours that stands about town */
  props(out: Prop[]) {
    const { flags } = this.g.missions;
    out.push({ id: this.owned ? 'grave' : 'plot', x: PLOT.x, y: 0, z: PLOT.z, a: 0 });
    if (flags.has('stodola')) out.push({ id: 'charred', x: BARN.x, y: 0, z: BARN.z, a: 0 });
    // the pig, wherever it ended up: back in the mud, or airing itself outside babka's block
    const idle = Math.abs(Math.sin(this.g.time * 1.3)) * 0.03;
    if (flags.has('vana')) out.push({ id: 'pig', x: 452.5, y: idle, z: 124.5, a: 0.5 + Math.sin(this.g.time * 0.4) * 0.3 });
    else if (flags.has('chlivek')) out.push({ id: 'pig', x: 445, y: idle, z: 53, a: 2.6 + Math.sin(this.g.time * 0.4) * 0.3 });
  }

  /** the barn goes on smoking for a while */
  smoulder(dt: number) {
    const g = this.g;
    if (!g.missions.flags.has('stodola') || dist(BARN.x, BARN.z, g.camX, g.camZ) > 60 || Math.random() > dt * 4) return;
    g.fx.smoke(BARN.x + rnd(-8, 8), BARN.wall + 2.5, BARN.z + rnd(-4, 4), 0.22, 0.9, 3.4, 0.35);
  }

  markers(out: Marker[]) {
    const g = this.g;
    if (this.hidden > 0 || dist(g.player.x, g.player.z, DOOR.x, DOOR.z) > 60) return;
    const left = 1 - this.wait / (this.owned ? DIVE_TIME : SIGN_TIME);
    out.push({ x: DOOR.x, z: DOOR.z, r: 0.5 + left, h: 0.5, color: this.owned ? [0.45, 0.8, 1] : [0.75, 0.45, 1] });
  }
}
