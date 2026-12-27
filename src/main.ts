/** start-up, menus and the frame loop */
import { Audio } from './audio/audio.ts';
import { buildCoffin, buildGnome, buildPerson, buildStatue, buildVehicle, type VehicleType } from './entities/models.ts';
import { buildProp, PROPS, type PropId } from './entities/props.ts';
import { buildWeapon, HELD, IN_HAND, type WeaponId } from './entities/weapons.ts';
import { Game, type Instances } from './game/game.ts';
import { LOADING_TIPS } from './game/lines.ts';
import { STORY } from './game/missions.ts';
import { Renderer, type Instanced, type Quality } from './gfx/renderer.ts';
import { paintLayers, paintSigns } from './gfx/textures.ts';
import { Hud } from './ui/hud.ts';
import { Input } from './ui/input.ts';
import { Jukebox } from './ui/jukebox.ts';
import { TownMap } from './ui/map.ts';
import { Panels } from './ui/panels.ts';
import { pick } from './core/rng.ts';
import { buildCity } from './world/city.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const QUALITY: Record<string, Quality> = {
  nizka: { scale: 0.75, maxDpr: 1.5, msaa: 0, shadow: 1024, light: 256 },
  stredni: { scale: 0.9, maxDpr: 1.6, msaa: 2, shadow: 1536, light: 384 },
  vysoka: { scale: 1, maxDpr: 2.25, msaa: 4, shadow: 2048, light: 512 },
};
const QUALITY_NAMES: Record<string, string> = { auto: 'Grafika: auto', nizka: 'Grafika: nízká', stredni: 'Grafika: střední', vysoka: 'Grafika: vysoká' };

interface Settings { quality: string; sound: boolean; voice: boolean }

const loadSettings = (): Settings => {
  try {
    return { quality: 'auto', sound: true, voice: true, ...JSON.parse(localStorage.getItem('kseft.settings') ?? '{}') };
  } catch {
    return { quality: 'auto', sound: true, voice: true };
  }
};

const paintFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** one mesh for every kind of weapon; bare hands need none */
const weapons = (renderer: Renderer, scale: number, cap: number, grow: Partial<Record<WeaponId, number>> = {}) =>
  ({ fists: null, ...Object.fromEntries(HELD.map((id) => [id, renderer.addInstanced(buildWeapon(id, scale * (grow[id] ?? 1)), 'vehicle', cap)])) }) as Record<WeaponId, Instanced | null>;

async function boot() {
  $('tip').textContent = pick(LOADING_TIPS);
  await paintFrame();

  const settings = loadSettings();
  const saveSettings = () => {
    try {
      localStorage.setItem('kseft.settings', JSON.stringify(settings));
    } catch {
      /* fine without it */
    }
  };
  let autoLevel = 'stredni';
  const quality = () => QUALITY[settings.quality === 'auto' ? autoLevel : settings.quality] ?? QUALITY.stredni;

  const now = new Date();
  const christmas = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
  const city = buildCity(christmas);
  const types: VehicleType[] = ['kuna', 'jezevec', 'rys', 'mravenec', 'bizon', 'policie', 'taxi', 'sanitka', 'hasici', 'popelari', 'traktor', 'tram', 'tramMid', 'loco', 'wagon'];
  const meshes = types.map((t) => buildVehicle(t));
  // (built before the signs are painted: some of them carry one)
  const props = PROPS.map((id) => buildProp(id));
  await paintFrame();
  const canvas = $<HTMLCanvasElement>('gl');
  const renderer = new Renderer(canvas, quality(), paintLayers(), paintSigns());
  for (const c of city.chunks) renderer.addChunk(c.data, c.minX, c.minZ, c.maxX, c.maxZ);
  const inst: Instances = {
    vehicles: Object.fromEntries(types.map((t, i) => [t, renderer.addInstanced(meshes[i], 'vehicle', 40)])) as Record<VehicleType, Instanced>,
    person: renderer.addInstanced(buildPerson(), 'person', 96),
    woman: renderer.addInstanced(buildPerson(true), 'person', 64),
    held: weapons(renderer, 1.45, 14, IN_HAND),
    loose: weapons(renderer, 2.3, 4),
    gnome: renderer.addInstanced(buildGnome(), 'vehicle', 12),
    statue: renderer.addInstanced(buildStatue(), 'vehicle', 1),
    coffin: renderer.addInstanced(buildCoffin(), 'vehicle', 1),
    props: Object.fromEntries(PROPS.map((id, i) => [id, renderer.addInstanced(props[i], 'vehicle', 8)])) as Record<PropId, Instanced>,
  };
  // the chunk buffers live on the GPU now
  city.chunks.length = 0;

  const input = new Input($('controls'));
  const audio = new Audio();
  audio.muted = !settings.sound;
  const game = new Game(city, renderer, inst, audio, input);
  const map = new TownMap(game);
  const hud = new Hud(game, input, map);
  const panels = new Panels(game);
  game.voices.enabled = settings.voice;
  // closing the list in a paused game puts the sound back to sleep
  const jukebox = new Jukebox(audio, () => {
    if (state === 'pause') audio.suspend();
  });
  document.querySelectorAll('[data-songs]').forEach((b) => b.addEventListener('click', () => jukebox.open()));

  let state: 'menu' | 'play' | 'pause' = 'menu';
  let sinceSave = 0;

  const labels = () => {
    document.querySelectorAll('[data-quality]').forEach((b) => (b.textContent = QUALITY_NAMES[settings.quality]));
    document.querySelectorAll('[data-sound]').forEach((b) => (b.textContent = settings.sound ? 'Zvuk: zapnutý' : 'Zvuk: vypnutý'));
    document.querySelectorAll('[data-voice]').forEach((b) => (b.textContent = settings.voice ? 'Dabing: zapnutý' : 'Dabing: vypnutý'));
    // (the songs sit at the very end of the page and may arrive after the first menu)
    document.querySelectorAll<HTMLElement>('[data-songs]').forEach((b) => (b.hidden = !audio.radio.songs.length));
  };
  document.querySelectorAll('[data-quality]').forEach((b) =>
    b.addEventListener('click', () => {
      const order = ['auto', 'nizka', 'stredni', 'vysoka'];
      settings.quality = order[(order.indexOf(settings.quality) + 1) % order.length];
      renderer.setQuality(quality());
      saveSettings();
      labels();
    }),
  );
  document.querySelectorAll('[data-sound]').forEach((b) =>
    b.addEventListener('click', () => {
      settings.sound = !settings.sound;
      audio.start();
      audio.setMuted(!settings.sound);
      saveSettings();
      labels();
    }),
  );
  document.querySelectorAll('[data-voice]').forEach((b) =>
    b.addEventListener('click', () => {
      settings.voice = game.voices.enabled = !settings.voice;
      if (!settings.voice) game.voices.stop();
      saveSettings();
      labels();
    }),
  );
  labels();

  const goFullscreen = () => {
    const el = document.documentElement;
    if (matchMedia('(pointer: coarse)').matches && el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {});
  };

  const openMenu = () => {
    state = 'menu';
    $('menu').hidden = false;
    $('hud').hidden = $('controls').hidden = $('pausemenu').hidden = $('panels').hidden = $('shop').hidden = true;
    $('continue').hidden = !Game.hasSave();
    input.clear();
    game.attractStart();
  };

  const play = (saved: boolean, trial?: string) => {
    audio.start();
    sinceSave = 0;
    goFullscreen();
    $('menu').hidden = true;
    $('hud').hidden = $('controls').hidden = false;
    input.clear();
    hud.reset();
    panels.reset();
    game.begin(saved, trial);
    state = 'play';
  };
  $('continue').addEventListener('click', () => play(true));
  $('new').addEventListener('click', () => {
    if (Game.hasSave() && !$('new').dataset.sure) {
      $('new').dataset.sure = '1';
      $('new').textContent = 'OPRAVDU? SMAŽE POSTUP';
      setTimeout(() => {
        delete $('new').dataset.sure;
        $('new').textContent = 'NOVÁ HRA';
      }, 3000);
      return;
    }
    delete $('new').dataset.sure;
    $('new').textContent = 'NOVÁ HRA';
    play(false);
  });

  const drawPause = () => {
    const mapCv = $<HTMLCanvasElement>('bigmap');
    const size = Math.round(Math.max(300, mapCv.clientWidth * Math.min(2, devicePixelRatio || 1)));
    mapCv.width = mapCv.height = size;
    map.full(mapCv.getContext('2d')!, size);
    const s = game.stats;
    const rows = [
      `Úkoly: ${STORY.filter((m) => game.missions.done.has(m.id)).length}/${STORY.length}`,
      `Trpaslíci: ${game.missions.gnomes.size}/12`,
      `Sražení důchodci: ${s.knocked}`,
      `Natažené bačkory: ${s.killed}`,
      `Omluvy: 0`,
      `Půjčená auta: ${s.stolen}`,
      `Vraky: ${s.wrecked}`,
      `Obarveno: ${s.painted}`,
      `Špitál: ${s.wasted}×`,
      `Služebna: ${s.busted}×`,
      `Pokuty: ${s.fines.toLocaleString('cs-CZ')} Kč`,
      `Najeto: ${s.km.toFixed(1)} km`,
    ];
    $('stats-list').replaceChildren(...rows.map((r) => Object.assign(document.createElement('div'), { textContent: r })));
  };
  const pause = () => {
    if (state !== 'play') return;
    state = 'pause';
    input.clear();
    audio.suspend();
    $('pausemenu').hidden = false;
    $('controls').hidden = true;
    drawPause();
    game.save();
  };
  const resume = () => {
    if (state !== 'pause') return;
    jukebox.close();
    state = 'play';
    $('pausemenu').hidden = true;
    $('controls').hidden = false;
    audio.resume();
    input.clear();
  };
  input.onPause = () => (jukebox.shown ? jukebox.close() : state === 'pause' ? resume() : game.shop ? game.goods.close() : pause());
  input.onTap = (x, y) => {
    if (state === 'play') game.focus.tapAt(x, y);
  };
  $('pause').addEventListener('click', pause);
  $('resume').addEventListener('click', resume);
  $('quit').addEventListener('click', () => {
    game.save();
    audio.resume();
    openMenu();
  });
  $('unstuck').addEventListener('click', () => {
    game.unstuck();
    resume();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      audio.radio.stop();
      if (state === 'play') pause();
      else audio.suspend();
    } else if (state !== 'pause') audio.resume();
  });
  addEventListener('keydown', (e) => {
    if (state === 'play' && game.dialog && (e.code === 'Enter' || e.code === 'Space')) {
      input.pressed.clear();
      hud.tapDialog();
    }
  });

  // ---------- loop ----------
  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;
  let slow = 0, frames = 0, span = 0;
  const frame = (t: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
    last = t;
    jukebox.update();
    if (state === 'pause') return;
    input.inCar = !!game.player.vehicle;
    input.poll(dt);
    acc = Math.min(acc + dt, STEP * 4);
    while (acc >= STEP) {
      if (state === 'play') game.update(STEP);
      else game.attract(STEP);
      acc -= STEP;
    }
    // a story picture covers the whole screen, so the town behind it can rest
    if (!(state === 'play' && hud.covered)) renderer.render(game.frame());
    if (state === 'play') {
      hud.update(dt);
      panels.update();
      // money and gnomes should survive a closed tab
      if ((sinceSave += dt) > 20) {
        sinceSave = 0;
        game.save();
      }
      // step the picture down if the phone cannot keep up
      if (settings.quality === 'auto' && autoLevel !== 'nizka') {
        span += dt;
        frames++;
        if (span > 4) {
          if (span / frames > 0.024) slow++;
          else slow = 0;
          if (slow >= 2) {
            autoLevel = autoLevel === 'stredni' ? 'nizka' : 'stredni';
            renderer.setQuality(quality());
            slow = 0;
          }
          span = frames = 0;
        }
      }
    }
  };

  openMenu();
  $('loading').hidden = true;
  requestAnimationFrame(frame);
  // unpacking the recorded lines takes a moment; do it while the menu is up
  setTimeout(() => {
    game.voices.warm();
    labels();
  }, 300);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', labels, { once: true });

  // a trial build (see tools/pack.py) offers single jobs straight from the menu and keeps its hands off the save
  const trial = document.body.dataset.trial;
  if (trial) {
    const row = Object.assign(document.createElement('div'), { className: 'row' });
    for (const id of trial.split(',')) {
      const job = STORY.find((m) => m.id === id);
      const b = Object.assign(document.createElement('button'), { className: 'small', textContent: job?.title ?? 'Hrob s výhledem' });
      b.addEventListener('click', () => play(false, id));
      row.appendChild(b);
    }
    $('new').parentElement!.after(Object.assign(document.createElement('div'), { className: 'tag', textContent: 'Vyzkoušej rovnou nový úkol:' }), row);
  }

  // when a new version of the page replaces the running one, carry straight on
  type Kept = { playing?: boolean };
  const hot = (window as unknown as { claude?: { hot?: { snapshot?: (f: () => Kept) => void; ready?: (f: (d?: Kept) => void) => void; data?: Kept } } }).claude?.hot;
  hot?.snapshot?.(() => {
    if (state !== 'menu') game.save();
    return { playing: state !== 'menu' };
  });
  const carryOn = (data?: Kept) => {
    if (!data?.playing || !Game.hasSave()) return;
    play(true);
    addEventListener('pointerdown', () => audio.start(), { once: true });
  };
  if (hot?.ready) hot.ready(carryOn);
  else carryOn(hot?.data);
  // handles for automated tests
  Object.assign(window, { kseft: { game, renderer, input, hud, panels, voices: game.voices, audio: game.audio, play, pause, resume, get state() { return state; } } });
}

boot().catch((e) => {
  console.error(e);
  const msg = String(e?.message ?? e);
  $('loading').hidden = false;
  $('loading').querySelector('.spin')?.remove();
  $('loading').querySelector('h2')!.textContent = msg.includes('WebGL2') ? 'Tenhle prohlížeč neumí WebGL2.' : 'Něco se rozbilo.';
  $('tip').textContent = msg.includes('WebGL2') ? 'Zkus to v Chromu nebo v novějším Safari.' : msg;
});
