// plays the whole story by jumping to whatever the game asks for; returns a log
window.playStory = (only) => {
  const k = window.kseft, G = k.game, p = G.player, m = G.missions, log = [];
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { k.input.inCar = !!p.vehicle; k.input.poll(1 / 60); G.update(1 / 60); } };
  const jump = (x, z) => {
    const v = p.vehicle;
    if (v) { v.x = x; v.z = z; v.vx = v.vz = v.w = 0; }
    p.x = x; p.z = z; p.vx = p.vz = 0;
  };
  const talk = () => { let n = 0; while (G.dialog && n++ < 40) { G.advanceDialog(); tick(); } };
  const getInto = (car) => {
    if (p.vehicle === car) return;
    if (p.vehicle) { p.exit(true); }
    const c = Math.cos(car.a), s = Math.sin(car.a), side = car.spec.wid / 2 + 0.6;
    p.x = car.x + s * side; p.z = car.z - c * side;
    p.toggleCar();
    if (p.vehicle !== car) G.enterNow(car);
    tick(2);
  };
  G.wanted.clear();
  let guard = 0;
  while (m.next && guard++ < 40) {
    const mis = m.next;
    if (only && !only.includes(mis.id)) { m.done.add(mis.id); continue; }
    // visit the giver
    G.wanted.clear(); G.over = null; p.health = 100;
    if (p.vehicle) p.exit(true);
    tick(2);
    const at = G.city.places[mis.giver];
    jump(at.x + 12, at.z); tick(5);
    jump(at.x, at.z); tick(5);
    if (!m.active) { log.push(mis.id + ': did not start'); break; }
    const t0 = G.time, money0 = p.money;
    let steps = 0, last = '';
    while (m.active && steps++ < 900) {
      talk();
      if (!m.active) break;
      const obj = m.objective, tgt = m.target;
      if (obj !== last && !/\d+ s|brána|[0-9]\/[0-9]/.test(obj)) { log.push(mis.id + ' > ' + obj); last = obj; }
      p.health = 100;
      if (G.over) { G.over = null; }
      if (/Nasedni|Vrať se|Vezmi|Ukradni/.test(obj) && tgt && tgt.spec) getInto(tgt);
      // a hose reaches one side of the barn at a time
      else if (mis.id === 'bal' && m.trigger) { jump(600, steps % 2 ? 86 : 51); for (let i = 0; i < 60; i++) { m.trigger?.pull(); tick(); } }
      else if (/^Polep|^Vystup/.test(obj) && tgt) { if (p.vehicle) p.exit(true); jump(tgt.x + 0.5, tgt.z + 0.5); tick(40); }
      else if (mis.id === 'barva' && tgt && tgt.spec) { tgt.paint = 2; tick(3); }
      else if (/Naštvi policii/.test(obj)) { G.wanted.setStars(3); tick(3); }
      else if (/Utíkej jim|Vychládají/.test(obj)) { if (G.wanted.stars < 3) G.wanted.setStars(3); tick(60); }
      else if (/Teď se ztrať|Setřes policajty/.test(obj)) { G.wanted.clear(); tick(3); }
      else if (tgt) { for (const v of G.vehicles) if (v.driver === 'cop') { v.x += 0; } jump(tgt.x + 0.3, tgt.z + 0.3); tick(mis.id === 'zavod' ? 2 : 20); }
      else tick(20);
    }
    talk();
    log.push(`${mis.id}: ${m.done.has(mis.id) ? 'DONE' : 'FAILED'} +${p.money - money0} Kč, game ${(G.time - t0).toFixed(0)} s, banner: ${G.banner && G.banner.title + ' / ' + G.banner.sub}`);
    if (!m.done.has(mis.id)) break;
    tick(30);
  }
  return log;
};
