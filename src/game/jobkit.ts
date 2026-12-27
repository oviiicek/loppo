/** what every job is made of */
import type { Missions } from './missions.ts';
import type { Vehicle } from './vehicle.ts';

export interface Target { x: number; z: number }
export type Script = Generator<void, void, void>;

export interface Mission {
  id: string;
  giver: string;
  who: string;
  title: string;
  reward: number;
  run: (m: Missions) => Script;
}

/** thrown anywhere in a job to end it badly */
export class Fail {
  why: string;
  constructor(why: string) {
    this.why = why;
  }
}

/** somebody drawn by a job but not living in the street: a granny on a roof */
export interface Actor {
  x: number;
  y: number;
  z: number;
  a: number;
  female: boolean;
  shirt: [number, number, number];
  trousers: [number, number, number];
  hair: [number, number, number];
  phase: number;
  swing: number;
  /** as in the person shader: 0 upright, 1 lying, -5 hands in the air */
  pose: number;
}

/** while somebody sits in this car, the trigger does this instead of shooting */
export interface Trigger { car: Vehicle; label: string; pull: () => void }
