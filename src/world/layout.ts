/** the street grid of Vraní Brod */
export const WORLD = 800;
export const SW = 3.5; // sidewalk width

export interface Street { c: number; w: number; tram?: boolean }

/** streets running north-south (their x position) */
export const VS: Street[] = [
  { c: 80, w: 15, tram: true },
  { c: 200, w: 12 },
  { c: 312, w: 12 },
  { c: 424, w: 12 },
  { c: 560, w: 12 },
  { c: 680, w: 15, tram: true },
];
/** streets running west-east (their z position) */
export const HS: Street[] = [
  { c: 90, w: 12 },
  { c: 210, w: 12 },
  { c: 320, w: 16, tram: true },
  { c: 440, w: 12 },
  { c: 560, w: 15, tram: true },
  { c: 660, w: 12 },
];

export const RIVER = { x0: 126, x1: 156 };
export const QUAY = 4;
/** horizontal streets that cross the river on a bridge */
export const BRIDGES = [90, 320, 560];
export const RAIL_Z = 726;
/** Dolní Prdelice, north of town: who walks here talks Moravian */
export const VILLAGE = { x0: 430, z0: 0, x1: 672, z1: 83 };
export const inVillage = (x: number, z: number) => x > VILLAGE.x0 && x < VILLAGE.x1 && z < VILLAGE.z1;

export const half = (s: Street) => s.w / 2 + SW;

export const enum Surf {
  Grass = 0,
  Road = 1,
  Sidewalk = 2,
  Cobble = 3,
  Field = 4,
  Water = 5,
  Dirt = 6,
  Concrete = 7,
}

export const laneOffset = (s: Street) => (s.tram ? s.w / 4 + 1.3 : s.w / 4);
