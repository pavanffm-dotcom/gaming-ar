import type { GameMode } from './engine/rules';

export type AvatarId = 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet' | 'slate';

export interface AvatarPreset {
  id: AvatarId;
  label: string;
  bgClass: string;
  ringClass: string;
  textClass: string;
  hex: string;
}

export const AVATAR_ORDER: AvatarId[] = ['cyan', 'amber', 'emerald', 'rose', 'violet', 'slate'];

export const AVATAR_PRESETS: Record<AvatarId, AvatarPreset> = {
  cyan: {
    id: 'cyan',
    label: 'Vanguard',
    bgClass: 'bg-cyan-500/20',
    ringClass: 'border-cyan-400',
    textClass: 'text-cyan-200',
    hex: '#06B6D4',
  },
  amber: {
    id: 'amber',
    label: 'Striker',
    bgClass: 'bg-amber-500/20',
    ringClass: 'border-amber-400',
    textClass: 'text-amber-200',
    hex: '#F59E0B',
  },
  emerald: {
    id: 'emerald',
    label: 'Recon',
    bgClass: 'bg-emerald-500/20',
    ringClass: 'border-emerald-400',
    textClass: 'text-emerald-200',
    hex: '#10B981',
  },
  rose: {
    id: 'rose',
    label: 'Ghost',
    bgClass: 'bg-rose-500/20',
    ringClass: 'border-rose-400',
    textClass: 'text-rose-200',
    hex: '#F43F5E',
  },
  violet: {
    id: 'violet',
    label: 'Pulse',
    bgClass: 'bg-violet-500/20',
    ringClass: 'border-violet-400',
    textClass: 'text-violet-200',
    hex: '#8B5CF6',
  },
  slate: {
    id: 'slate',
    label: 'Titan',
    bgClass: 'bg-slate-500/25',
    ringClass: 'border-slate-300',
    textClass: 'text-slate-100',
    hex: '#94A3B8',
  },
};

export interface SquadOccupant {
  id: string;
  name: string;
  avatarId: AvatarId;
  photoUrl?: string;
  slotIndex?: number;
  team: 'ffa' | 'alpha' | 'bravo';
  weapon: string;
  beamHex: string;
  score: number;
  hp: number;
  ready?: boolean;
  isHost?: boolean;
}

export interface SquadSlotView<T extends SquadOccupant = SquadOccupant> {
  slotIndex: number;
  teamLabel: 'ALPHA' | 'BRAVO' | null;
  occupant: T | null;
}

export function getSquadCapacity(mode: GameMode): number {
  return mode === 'teams' ? 6 : mode === 'ffa' ? 4 : 1;
}

export function getPlayerInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'AG';
  const parts = cleaned.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function pickNextOpenSlotIndex(occupants: Pick<SquadOccupant, 'slotIndex'>[], capacity: number): number {
  const used = new Set<number>();
  for (const o of occupants) {
    if (typeof o.slotIndex === 'number' && o.slotIndex >= 0 && o.slotIndex < capacity) {
      used.add(o.slotIndex);
    }
  }
  for (let i = 0; i < capacity; i++) {
    if (!used.has(i)) return i;
  }
  return Math.max(0, capacity - 1);
}

export function assignTeamForSlot(mode: GameMode, slotIndex: number): 'ffa' | 'alpha' | 'bravo' {
  if (mode !== 'teams') return 'ffa';
  return slotIndex % 2 === 0 ? 'alpha' : 'bravo';
}

export function buildSquadSlots<T extends SquadOccupant>(
  mode: GameMode,
  occupants: T[]
): SquadSlotView<T>[] {
  const capacity = getSquadCapacity(mode);
  const slots: SquadSlotView<T>[] = Array.from({ length: capacity }, (_, slotIndex) => ({
    slotIndex,
    teamLabel: mode === 'teams' ? (slotIndex % 2 === 0 ? 'ALPHA' : 'BRAVO') : null,
    occupant: null,
  }));

  const unplaced: T[] = [];
  for (const player of occupants) {
    const idx = player.slotIndex;
    if (typeof idx === 'number' && idx >= 0 && idx < capacity && !slots[idx].occupant) {
      slots[idx].occupant = player;
    } else {
      unplaced.push(player);
    }
  }

  for (const player of unplaced) {
    const empty = slots.find((s) => !s.occupant);
    if (empty) {
      empty.occupant = player;
    }
  }

  return slots;
}

export function sanitizeDisplayName(raw: string, fallback = 'Agent-01'): string {
  const trimmed = raw.trim().slice(0, 20);
  return trimmed.length > 0 ? trimmed : fallback;
}
