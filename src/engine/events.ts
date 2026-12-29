// Lightweight typed event bus decoupling raid simulation from audio, haptics, FX, and Co-Op.

import type { TagComboId } from '../data/combos';
import type { WeaponId } from '../types';

export interface RaidEventMap {
  blackout: { generatorId: string; x: number; z: number };
  cage_opened: { cageId: string; x: number; z: number };
  oil_ignited: { oilId: string; x: number; z: number };
  combo_triggered: { id: TagComboId; title: string; subtitle: string; xp: number; color: string };
  weapon_fired: { weapon: WeaponId; isHeadshot: boolean; x: number; y: number; z: number };
  human_killed: { humanId: string; archetype: string; method: 'bite' | 'gun' | 'fire' | 'blast' };
}

export type RaidEventName = keyof RaidEventMap;
type Listener<K extends RaidEventName> = (payload: RaidEventMap[K]) => void;

export class RaidEventBus {
  private readonly listeners = new Map<RaidEventName, Set<Listener<RaidEventName>>>();

  public on<K extends RaidEventName>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = fn as Listener<RaidEventName>;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  public emit<K extends RaidEventName>(event: K, payload: RaidEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    for (const fn of set) {
      fn(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
