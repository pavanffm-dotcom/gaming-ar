import type { GameMode } from './engine/rules';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from './engine/rules';
import type { AvatarId } from './squadSlots';

export type TeamSide = 'alpha' | 'bravo' | 'ffa';

export interface PeerPlayer {
  id: string;
  name: string;
  team: TeamSide;
  score: number;
  hp: number;
  weapon: string;
  beamHex: string;
  lastSeen: number;
  avatarId?: AvatarId;
  photoUrl?: string;
  slotIndex?: number;
  isHost?: boolean;
  ready?: boolean;
}

export type NetMessage =
  | { type: 'presence:announce'; player: PeerPlayer; room: string; mode: GameMode }
  | { type: 'presence:leave'; playerId: string; room: string }
  | { type: 'score:update'; playerId: string; name: string; score: number; hp?: number; weapon?: string; avatarId?: AvatarId; room: string }
  | { type: 'match:start'; room: string; mode: GameMode; hostId: string; countdown?: number }
  | {
      type: 'tag:event';
      room: string;
      attackerId: string;
      attackerName: string;
      targetLabel: string;
      damage: number;
      isCrit: boolean;
      ts: number;
    }
  | { type: 'aim:lock'; room: string; playerId: string; yaw: number; pitch: number; targetName: string };

export interface NetTransportHook {
  name: string;
  connect: (room: string, onMessage: (msg: NetMessage) => void) => void;
  send: (msg: NetMessage) => void;
  disconnect: () => void;
}

const SESSION_KEY = 'pulsegrid_ar_session_v1';

export interface SavedRoomSession {
  roomCode: string;
  mode: GameMode;
  playerId: string;
  playerName: string;
  team: TeamSide;
}

export function getOrCreatePlayerId(): string {
  if (typeof window === 'undefined') return 'local';
  try {
    const raw = window.sessionStorage.getItem('pulsegrid_player_id');
    if (raw) return raw;
    const id = `p-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem('pulsegrid_player_id', id);
    return id;
  } catch {
    return `p-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function saveRoomSession(session: SavedRoomSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage issues
  }
}

export function loadRoomSession(): SavedRoomSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedRoomSession>;
    if (!parsed.roomCode || !isValidRoomCode(parsed.roomCode)) return null;
    return {
      roomCode: parsed.roomCode,
      mode: parsed.mode === 'ffa' || parsed.mode === 'teams' ? parsed.mode : 'solo',
      playerId: parsed.playerId || getOrCreatePlayerId(),
      playerName: parsed.playerName || 'Agent-01',
      team: parsed.team === 'alpha' || parsed.team === 'bravo' ? parsed.team : 'ffa',
    };
  } catch {
    return null;
  }
}

export function createRoomSession(mode: GameMode, playerName: string, requestedCode?: string): SavedRoomSession {
  const cleaned = requestedCode ? normalizeRoomCode(requestedCode) : '';
  const roomCode = isValidRoomCode(cleaned) ? cleaned : generateRoomCode();
  const team: TeamSide = mode === 'teams' ? 'alpha' : 'ffa';
  const session: SavedRoomSession = {
    roomCode,
    mode,
    playerId: getOrCreatePlayerId(),
    playerName: playerName.trim().slice(0, 16) || 'Agent-01',
    team,
  };
  saveRoomSession(session);
  return session;
}

export class RoomNetcode {
  private room = 'SOLO';
  private mode: GameMode = 'solo';
  private channel: BroadcastChannel | null = null;
  private socket: WebSocket | null = null;
  private customTransport: NetTransportHook | null = null;
  private peers = new Map<string, PeerPlayer>();
  private selfPlayer: PeerPlayer | null = null;
  private listeners = new Set<(peers: PeerPlayer[]) => void>();
  private tagListeners = new Set<(msg: Extract<NetMessage, { type: 'tag:event' }>) => void>();
  private startListeners = new Set<(msg: Extract<NetMessage, { type: 'match:start' }>) => void>();
  private heartbeatId: number | null = null;
  private connectionState: 'local' | 'ws-connected' | 'ws-connecting' = 'local';

  public getConnectionState(): 'local' | 'ws-connected' | 'ws-connecting' {
    return this.connectionState;
  }

  public getRoomCode(): string {
    return this.room;
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public registerTransportHook(hook: NetTransportHook): void {
    this.customTransport = hook;
  }

  public join(params: {
    roomCode: string;
    mode: GameMode;
    player: PeerPlayer;
    wsUrl?: string;
  }): void {
    this.leave();
    this.room = normalizeRoomCode(params.roomCode) || 'SOLO';
    this.mode = params.mode;
    this.selfPlayer = params.player;
    this.peers.set(params.player.id, params.player);

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const ch = new BroadcastChannel(`pulsegrid_room_${this.room}`);
      ch.onmessage = (event: MessageEvent<NetMessage>) => {
        this.handleIncoming(event.data);
      };
      this.channel = ch;
    }

    const wsUrl = params.wsUrl || process.env.NEXT_PUBLIC_WS_URL;
    if (wsUrl && typeof window !== 'undefined' && /^wss?:\/\//.test(wsUrl)) {
      try {
        this.connectionState = 'ws-connecting';
        const ws = new WebSocket(`${wsUrl}?room=${encodeURIComponent(this.room)}`);
        ws.onopen = () => {
          this.connectionState = 'ws-connected';
          this.broadcastPresence();
        };
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(String(evt.data)) as NetMessage;
            this.handleIncoming(parsed);
          } catch {
            // Ignore malformed relay payloads
          }
        };
        ws.onerror = () => {
          this.connectionState = 'local';
        };
        ws.onclose = () => {
          this.connectionState = 'local';
        };
        this.socket = ws;
      } catch {
        this.connectionState = 'local';
      }
    }

    if (this.customTransport) {
      this.customTransport.connect(this.room, (msg) => this.handleIncoming(msg));
    }

    this.broadcastPresence();
    this.emitPeers();

    if (typeof window !== 'undefined') {
      this.heartbeatId = window.setInterval(() => {
        this.pruneStalePeers();
        this.broadcastPresence();
      }, 3000);
    }
  }

  public leave(): void {
    if (this.heartbeatId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.heartbeatId);
      this.heartbeatId = null;
    }
    if (this.selfPlayer) {
      this.sendRaw({
        type: 'presence:leave',
        playerId: this.selfPlayer.id,
        room: this.room,
      });
    }
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    if (this.customTransport) {
      this.customTransport.disconnect();
    }
    this.peers.clear();
    this.connectionState = 'local';
  }

  public updateSelf(
    patch: Partial<
      Pick<PeerPlayer, 'score' | 'hp' | 'weapon' | 'beamHex' | 'team' | 'name' | 'avatarId' | 'slotIndex' | 'isHost' | 'ready'>
    >
  ): void {
    if (!this.selfPlayer) return;
    this.selfPlayer = {
      ...this.selfPlayer,
      ...patch,
      lastSeen: Date.now(),
    };
    this.peers.set(this.selfPlayer.id, this.selfPlayer);
    this.emitPeers();
    this.sendRaw({
      type: 'score:update',
      playerId: this.selfPlayer.id,
      name: this.selfPlayer.name,
      score: this.selfPlayer.score,
      hp: this.selfPlayer.hp,
      weapon: this.selfPlayer.weapon,
      avatarId: this.selfPlayer.avatarId,
      room: this.room,
    });
  }

  public broadcastMatchStart(countdown = 10): void {
    if (!this.selfPlayer) return;
    this.sendRaw({
      type: 'match:start',
      room: this.room,
      mode: this.mode,
      hostId: this.selfPlayer.id,
      countdown,
    });
  }

  public sendTagEvent(targetLabel: string, damage: number, isCrit: boolean): void {
    if (!this.selfPlayer) return;
    const msg: Extract<NetMessage, { type: 'tag:event' }> = {
      type: 'tag:event',
      room: this.room,
      attackerId: this.selfPlayer.id,
      attackerName: this.selfPlayer.name,
      targetLabel,
      damage,
      isCrit,
      ts: Date.now(),
    };
    this.sendRaw(msg);
  }

  public sendAimLock(yaw: number, pitch: number, targetName: string): void {
    if (!this.selfPlayer) return;
    this.sendRaw({
      type: 'aim:lock',
      room: this.room,
      playerId: this.selfPlayer.id,
      yaw,
      pitch,
      targetName,
    });
  }

  public subscribePeers(cb: (peers: PeerPlayer[]) => void): () => void {
    this.listeners.add(cb);
    cb(this.getPeers());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public subscribeTags(cb: (msg: Extract<NetMessage, { type: 'tag:event' }>) => void): () => void {
    this.tagListeners.add(cb);
    return () => {
      this.tagListeners.delete(cb);
    };
  }

  public subscribeMatchStart(cb: (msg: Extract<NetMessage, { type: 'match:start' }>) => void): () => void {
    this.startListeners.add(cb);
    return () => {
      this.startListeners.delete(cb);
    };
  }

  public getPeers(): PeerPlayer[] {
    return Array.from(this.peers.values()).sort((a, b) => b.score - a.score);
  }

  private broadcastPresence(): void {
    if (!this.selfPlayer) return;
    this.selfPlayer = { ...this.selfPlayer, lastSeen: Date.now() };
    this.peers.set(this.selfPlayer.id, this.selfPlayer);
    this.sendRaw({
      type: 'presence:announce',
      room: this.room,
      mode: this.mode,
      player: this.selfPlayer,
    });
  }

  private sendRaw(msg: NetMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // Ignore closed channel
    }
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(msg));
      } catch {
        // Ignore socket send errors
      }
    }
    if (this.customTransport) {
      this.customTransport.send(msg);
    }
  }

  private handleIncoming(msg: NetMessage): void {
    if (!msg || msg.room !== this.room) return;
    if (msg.type === 'presence:announce') {
      const existing = this.peers.get(msg.player.id);
      this.peers.set(msg.player.id, { ...msg.player, lastSeen: Date.now() });
      this.emitPeers();
      if (!existing && this.selfPlayer && msg.player.id !== this.selfPlayer.id) {
        this.broadcastPresence();
      }
      return;
    }
    if (msg.type === 'presence:leave') {
      if (this.selfPlayer && msg.playerId === this.selfPlayer.id) return;
      this.peers.delete(msg.playerId);
      this.emitPeers();
      return;
    }
    if (msg.type === 'score:update') {
      const p = this.peers.get(msg.playerId);
      if (p) {
        this.peers.set(msg.playerId, {
          ...p,
          score: msg.score,
          name: msg.name,
          hp: msg.hp ?? p.hp,
          weapon: msg.weapon ?? p.weapon,
          avatarId: msg.avatarId ?? p.avatarId,
          lastSeen: Date.now(),
        });
        this.emitPeers();
      }
      return;
    }
    if (msg.type === 'match:start') {
      this.startListeners.forEach((cb) => cb(msg));
      return;
    }
    if (msg.type === 'tag:event') {
      this.tagListeners.forEach((cb) => cb(msg));
    }
  }

  private pruneStalePeers(): void {
    const cutoff = Date.now() - 12000;
    let changed = false;
    for (const [id, peer] of this.peers.entries()) {
      if (this.selfPlayer && id === this.selfPlayer.id) continue;
      if (peer.lastSeen < cutoff) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) this.emitPeers();
  }

  private emitPeers(): void {
    const list = this.getPeers();
    this.listeners.forEach((cb) => cb(list));
  }
}

export const roomNetcode = new RoomNetcode();
