/**
 * Сетевой слой кооператива для Этапа 3 (Космическая Эра),
 * единый стандарт с Сайтом 2 (mqttRoom.ts) и Сайтом 4:
 * - Код комнаты: строго 2 цифры (10–99), максимум 4 игрока (2–4).
 * - Топики Сайта 3: artur-spore-space-coop-v1/room/{code}/{presence,state,events,snapshot}
 * - Сквозной маячок экосистемы (Сайты 2, 3, 4): artur-spore-eco-v1/room/{code}/presence
 * - Брокеры WSS: primary EMQX + автоматический фоллбэк на HiveMQ по ошибке или таймауту 5 сек.
 * - Динамический выбор хоста (electSpaceHost): preferHost -> минимальный joinedAt -> peerId (только среди игроков в Сайте 3).
 * - Сверка worldVersion через presence для автоматического подтягивания актуальной общей цивилизации.
 */

import mqtt, { type MqttClient } from 'mqtt';
import type { CoopRole, CoopSessionInfo, SpaceGameMode } from '../core/spaceContract';
import {
  formatEcoLocationTag,
  packAllyShipState,
  type AllyShipStatePacket,
  type EcoPresencePacket,
  type EcoSiteId,
} from './spaceWorldSync';

export const COOP_SESSION_STORAGE_KEY = 'evo_space_coop_session_v1';
export const COOP_TOPIC_PREFIX = 'artur-spore-space-coop-v1/room';
export const ECO_TOPIC_PREFIX = 'artur-spore-eco-v1/room';
export const COOP_MAX_PLAYERS = 4;
export const COOP_HEARTBEAT_MS = 3000;
export const COOP_PEER_TIMEOUT_MS = 8000;
export const COOP_ECO_PEER_TIMEOUT_MS = 12000;
export const COOP_STATE_SEND_INTERVAL_MS = 90;
export const COOP_BROKER_FALLBACK_TIMEOUT_MS = 5000;

export const COOP_MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
] as const;

export type CoopConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface CoopTopics {
  presence: string;
  state: string;
  events: string;
  snapshot: string;
  ecoPresence: string;
}

export interface CoopPeerPresence {
  peerId: string;
  playerName: string;
  joinedAt: number;
  preferHost: boolean;
  role: CoopRole;
  location: string;
  mode: SpaceGameMode;
  systemId?: string;
  planetId?: string;
  color?: string;
  worldVersion?: number;
  lastSeen: number;
  isSelf?: boolean;
}

export interface CoopEcoPeer {
  peerId: string;
  playerName: string;
  site: EcoSiteId;
  location: string;
  locationTag: string;
  role: CoopRole;
  inSpace: boolean;
  isSelf: boolean;
  color: string;
  systemId?: string;
  planetId?: string;
  lastSeen: number;
}

export interface CoopPresenceMessage {
  type: 'heartbeat' | 'leave';
  peerId: string;
  playerName: string;
  joinedAt: number;
  preferHost: boolean;
  location: string;
  mode: SpaceGameMode;
  systemId?: string;
  planetId?: string;
  color?: string;
  worldVersion?: number;
  ts: number;
}

export interface CoopEnvelope<T = unknown> {
  peerId: string;
  playerName: string;
  role: CoopRole;
  ts: number;
  type?: string;
  payload: T;
}

export interface CoopClientSnapshot {
  status: CoopConnectionStatus;
  session: CoopSessionInfo | null;
  peerId: string;
  hostPeerId: string | null;
  isHost: boolean;
  pingMs: number | null;
  maxPlayers: number;
  /** Пиры, находящиеся прямо сейчас в Сайте 3 (участвуют в electSpaceHost) */
  peers: CoopPeerPresence[];
  /** Полный список игроков комнаты по всей экосистеме (Сайты 2, 3 и 4) */
  roomPeers: CoopEcoPeer[];
  brokerUrl: string | null;
  error: string | null;
}

export interface CoopLocationInfo {
  location: string;
  mode: SpaceGameMode;
  systemId?: string;
  planetId?: string;
  /** Короткое название локации для сквозного маячка ('Галактика' | planetName) */
  ecoLocation?: string;
}

export interface SpaceCoopCallbacks {
  onChange?: (snapshot: CoopClientSnapshot) => void;
  onState?: (msg: CoopEnvelope<Record<string, unknown>>) => void;
  onEvent?: (msg: CoopEnvelope<Record<string, unknown>>) => void;
  onSnapshot?: (msg: CoopEnvelope<Record<string, unknown>>) => void;
  onPeerWorldVersion?: (peerId: string, peerWorldVersion: number) => void;
  onPeerLeft?: (peerId: string) => void;
}

// ============================================================================
// Чистые функции (тестируются напрямую через node:test)
// ============================================================================

const ROOM_CODE_REGEX = /^[1-9][0-9]$/;

export function normalizeRoomCode(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\D/g, '').slice(0, 2);
}

export function isValidRoomCode(code: string | number | null | undefined): boolean {
  return ROOM_CODE_REGEX.test(normalizeRoomCode(code));
}

export function generateRoomCode(): string {
  return String(10 + Math.floor(Math.random() * 90));
}

export function sanitizePilotName(raw: string | null | undefined, fallback = 'Пилот'): string {
  const trimmed = String(raw ?? '').trim().slice(0, 20);
  return trimmed || fallback;
}

export function normalizeCoopRole(raw: string | null | undefined): CoopRole {
  return String(raw ?? '').toLowerCase() === 'host' ? 'host' : 'client';
}

export function buildEcoPresenceTopic(roomCode: string): string {
  const code = normalizeRoomCode(roomCode);
  return `${ECO_TOPIC_PREFIX}/${code}/presence`;
}

export function buildCoopTopics(roomCode: string): CoopTopics {
  const code = normalizeRoomCode(roomCode);
  return {
    presence: `${COOP_TOPIC_PREFIX}/${code}/presence`,
    state: `${COOP_TOPIC_PREFIX}/${code}/state`,
    events: `${COOP_TOPIC_PREFIX}/${code}/events`,
    snapshot: `${COOP_TOPIC_PREFIX}/${code}/snapshot`,
    ecoPresence: buildEcoPresenceTopic(code),
  };
}

/**
 * Динамический выбор хоста среди активных игроков в Сайте 3 (по принципу Сайта 2):
 * 1) preferHost === true
 * 2) минимальный joinedAt
 * 3) лексикографически минимальный peerId
 */
export function electSpaceHost(
  peers: Array<Pick<CoopPeerPresence, 'peerId' | 'joinedAt' | 'preferHost'>>,
): string | null {
  if (!peers.length) return null;
  let winner = peers[0];
  for (let i = 1; i < peers.length; i++) {
    const candidate = peers[i];
    if (candidate.preferHost !== winner.preferHost) {
      if (candidate.preferHost) winner = candidate;
      continue;
    }
    if (candidate.joinedAt !== winner.joinedAt) {
      if (candidate.joinedAt < winner.joinedAt) winner = candidate;
      continue;
    }
    if (candidate.peerId < winner.peerId) {
      winner = candidate;
    }
  }
  return winner.peerId;
}

export function pruneStalePeers<T extends { lastSeen: number; isSelf?: boolean }>(
  peers: Record<string, T>,
  nowMs: number,
  timeoutMs = COOP_PEER_TIMEOUT_MS,
): Record<string, T> {
  let changed = false;
  const next: Record<string, T> = {};
  for (const [id, peer] of Object.entries(peers)) {
    if (peer.isSelf || nowMs - peer.lastSeen < timeoutMs) {
      next[id] = peer;
    } else {
      changed = true;
    }
  }
  return changed ? next : peers;
}

export function loadCoopSession(): CoopSessionInfo | null {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(COOP_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CoopSessionInfo>;
    const roomCode = normalizeRoomCode(parsed.roomCode);
    if (!isValidRoomCode(roomCode)) return null;
    return {
      roomCode,
      role: normalizeCoopRole(parsed.role),
      playerName: sanitizePilotName(parsed.playerName),
    };
  } catch {
    return null;
  }
}

export function saveCoopSession(session: CoopSessionInfo): void {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return;
  const roomCode = normalizeRoomCode(session.roomCode);
  if (!isValidRoomCode(roomCode)) return;
  try {
    const payload: CoopSessionInfo = {
      roomCode,
      role: normalizeCoopRole(session.role),
      playerName: sanitizePilotName(session.playerName),
    };
    window.sessionStorage.setItem(COOP_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Игнорируем ограничения storage в приватных вкладках
  }
}

export function clearCoopSession(): void {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return;
  try {
    window.sessionStorage.removeItem(COOP_SESSION_STORAGE_KEY);
  } catch {
    // Игнорируем ограничения storage
  }
}

function createPeerId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `p_${Date.now().toString(36)}_${rand}`;
}

interface RawEcoPeerEntry {
  peerId: string;
  playerName: string;
  site: EcoSiteId;
  location: string;
  lastSeen: number;
  isSelf?: boolean;
}

function resolveEcoLocationFromInfo(info: CoopLocationInfo): string {
  if (info.ecoLocation && info.ecoLocation.trim()) return info.ecoLocation.trim();
  if (info.mode === 'galaxy') return 'Галактика';
  const cleaned = info.location.replace(/^Орбита:\s*/i, '').replace(/^Ангар корабля$/i, 'Ангар');
  return cleaned || 'Галактика';
}

// ============================================================================
// MQTT Кооп-клиент (единый стандарт с Сайтом 2 + сквозной маячок экосистемы)
// ============================================================================

export class SpaceCoopClient {
  private readonly peerId: string;
  private joinedAt: number;
  private preferHost = false;
  private shipColor = '#48BFE3';
  private worldVersion = 0;
  private client: MqttClient | null = null;
  private session: CoopSessionInfo | null = null;
  private topics: CoopTopics | null = null;
  private status: CoopConnectionStatus = 'disconnected';
  private brokerIndex = 0;
  private brokerUrl: string | null = null;
  private pingMs: number | null = null;
  private error: string | null = null;
  private peersMap: Record<string, CoopPeerPresence> = {};
  private ecoPeersMap: Record<string, RawEcoPeerEntry> = {};
  private locationInfo: CoopLocationInfo = {
    location: 'Орбита',
    mode: 'planet_flight',
    ecoLocation: 'Галактика',
  };
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pruneTimer: ReturnType<typeof setInterval> | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: SpaceCoopCallbacks;

  constructor(callbacks: SpaceCoopCallbacks = {}) {
    this.peerId = createPeerId();
    this.joinedAt = Date.now();
    this.callbacks = callbacks;
  }

  public getPeerId(): string {
    return this.peerId;
  }

  public setCallbacks(callbacks: SpaceCoopCallbacks): void {
    this.callbacks = callbacks;
  }

  public setShipColor(color: string): void {
    const clean = color && color.startsWith('#') ? color : '#48BFE3';
    if (this.shipColor === clean) return;
    this.shipColor = clean;
    if (this.session) {
      this.upsertSelfPeer();
      this.emitChange();
    }
  }

  public setWorldVersion(version: number): void {
    const normalized = Math.max(0, Math.floor(Number(version) || 0));
    if (this.worldVersion === normalized) return;
    this.worldVersion = normalized;
    if (this.session) {
      this.upsertSelfPeer();
    }
  }

  public getSnapshot(): CoopClientSnapshot {
    const rawPeers = Object.values(this.peersMap);
    const hostPeerId = electSpaceHost(rawPeers);
    const isHost = Boolean(hostPeerId && hostPeerId === this.peerId);

    const peersWithRoles: CoopPeerPresence[] = rawPeers
      .map((p) => ({
        ...p,
        role: (p.peerId === hostPeerId ? 'host' : 'client') as CoopRole,
      }))
      .sort((a, b) => {
        if (a.peerId === hostPeerId) return -1;
        if (b.peerId === hostPeerId) return 1;
        if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
        return a.peerId.localeCompare(b.peerId);
      });

    // Формируем объединённый список игроков комнаты (Сайты 2, 3 и 4) без дублей
    const roomPeersById = new Map<string, CoopEcoPeer>();
    for (const p of peersWithRoles) {
      const ecoLoc =
        p.mode === 'galaxy'
          ? 'Галактика'
          : p.location.replace(/^Орбита:\s*/i, '').trim() || 'Галактика';
      roomPeersById.set(p.peerId, {
        peerId: p.peerId,
        playerName: p.playerName,
        site: 'space',
        location: ecoLoc,
        locationTag: formatEcoLocationTag('space', ecoLoc),
        role: p.role,
        inSpace: true,
        isSelf: Boolean(p.isSelf),
        color: p.color || (p.isSelf ? this.shipColor : '#48BFE3'),
        systemId: p.systemId,
        planetId: p.planetId,
        lastSeen: p.lastSeen,
      });
    }

    for (const eco of Object.values(this.ecoPeersMap)) {
      if (eco.peerId === this.peerId) continue;
      if (roomPeersById.has(eco.peerId)) continue;
      // Если пир на другом сайте (Сайт 2 / Сайт 4) или только что отправил эко-маячок
      const normalizedSite = String(eco.site || 'space').toLowerCase();
      const inSpace = normalizedSite === 'space';
      roomPeersById.set(eco.peerId, {
        peerId: eco.peerId,
        playerName: eco.playerName,
        site: eco.site,
        location: eco.location,
        locationTag: formatEcoLocationTag(eco.site, eco.location),
        role: 'client',
        inSpace,
        isSelf: false,
        color: inSpace ? '#48BFE3' : normalizedSite === 'home' || normalizedSite === 'stage2' ? '#54B878' : '#F5C242',
        lastSeen: eco.lastSeen,
      });
    }

    const roomPeers = Array.from(roomPeersById.values()).sort((a, b) => {
      if (a.peerId === hostPeerId) return -1;
      if (b.peerId === hostPeerId) return 1;
      if (a.inSpace !== b.inSpace) return a.inSpace ? -1 : 1;
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      return a.playerName.localeCompare(b.playerName, 'ru');
    });

    const effectiveSession: CoopSessionInfo | null = this.session
      ? {
          roomCode: this.session.roomCode,
          role: isHost ? 'host' : 'client',
          playerName: this.session.playerName,
        }
      : null;

    return {
      status: this.status,
      session: effectiveSession,
      peerId: this.peerId,
      hostPeerId,
      isHost,
      pingMs: this.status === 'connected' ? this.pingMs : null,
      maxPlayers: COOP_MAX_PLAYERS,
      peers: peersWithRoles,
      roomPeers,
      brokerUrl: this.brokerUrl,
      error: this.error,
    };
  }

  public createRoom(playerName: string, initialLocation?: CoopLocationInfo): CoopSessionInfo {
    const session: CoopSessionInfo = {
      roomCode: generateRoomCode(),
      role: 'host',
      playerName: sanitizePilotName(playerName),
    };
    this.preferHost = true;
    this.joinedAt = Date.now();
    this.connectWithSession(session, initialLocation);
    return session;
  }

  public joinRoom(
    roomCode: string,
    playerName: string,
    initialLocation?: CoopLocationInfo,
    role: CoopRole = 'client',
  ): CoopSessionInfo | null {
    const normalized = normalizeRoomCode(roomCode);
    if (!isValidRoomCode(normalized)) {
      this.error = 'Введите 2-значный код комнаты (от 10 до 99).';
      this.emitChange();
      return null;
    }
    const normalizedRole = normalizeCoopRole(role);
    const session: CoopSessionInfo = {
      roomCode: normalized,
      role: normalizedRole,
      playerName: sanitizePilotName(playerName),
    };
    this.preferHost = normalizedRole === 'host';
    this.joinedAt = Date.now();
    this.connectWithSession(session, initialLocation);
    return session;
  }

  public reconnectSession(
    session: CoopSessionInfo,
    initialLocation?: CoopLocationInfo,
  ): CoopSessionInfo | null {
    return this.joinRoom(session.roomCode, session.playerName, initialLocation, session.role);
  }

  public updateLocation(info: CoopLocationInfo): void {
    const prev = this.locationInfo;
    const nextEco = resolveEcoLocationFromInfo(info);
    const prevEco = resolveEcoLocationFromInfo(prev);
    const changed =
      prev.location !== info.location ||
      prev.mode !== info.mode ||
      prev.systemId !== info.systemId ||
      prev.planetId !== info.planetId ||
      prevEco !== nextEco;
    this.locationInfo = { ...info, ecoLocation: nextEco };

    if (this.session) {
      this.upsertSelfPeer();
      if (changed) {
        this.publishPresence('heartbeat');
        this.publishEcoPresence('heartbeat');
        this.emitChange();
      }
    }
  }

  /**
   * Уведомить комнату о временном уходе на Сайт 2/4, чтобы хост мгновенно перешёл
   * оставшемуся игроку, но НЕ очищать sessionStorage.
   */
  public notifyTransitionAway(): void {
    if (this.session && this.topics && this.client?.connected) {
      this.publishPresence('leave');
    }
  }

  public sendState(payload: Record<string, unknown>): boolean {
    return this.publishEnvelope('state', payload);
  }

  public sendAllyState(packet: Omit<AllyShipStatePacket, 'peerId' | 'playerName'>): boolean {
    if (!this.session) return false;
    const packed = packAllyShipState({
      ...packet,
      peerId: this.peerId,
      playerName: this.session.playerName,
    });
    return this.publishEnvelope('state', packed as unknown as Record<string, unknown>);
  }

  public sendEvent(type: string, payload: Record<string, unknown> = {}): boolean {
    return this.publishEnvelope('events', payload, type);
  }

  public sendSnapshot(payload: Record<string, unknown>): boolean {
    return this.publishEnvelope('snapshot', payload);
  }

  /**
   * Явный выход из комнаты по кнопке «Выйти из комнаты»:
   * уведомляет остальных, рвёт сокет и очищает sessionStorage.
   */
  public leaveRoom(): void {
    if (this.session && this.topics && this.client?.connected) {
      this.publishPresence('leave');
      this.publishEcoPresence('leave');
    }
    clearCoopSession();
    this.teardownSocket();
    this.session = null;
    this.topics = null;
    this.peersMap = {};
    this.ecoPeersMap = {};
    this.status = 'disconnected';
    this.brokerUrl = null;
    this.pingMs = null;
    this.error = null;
    this.preferHost = false;
    this.emitChange();
  }

  /**
   * Отключение сокета при размонтировании / переходе на другой сайт.
   * НЕ очищает sessionStorage, чтобы комната автоматически восстановилась при возврате!
   */
  public destroy(): void {
    this.teardownSocket();
  }

  private connectWithSession(session: CoopSessionInfo, initialLocation?: CoopLocationInfo): void {
    this.teardownSocket();
    if (initialLocation) {
      this.locationInfo = {
        ...initialLocation,
        ecoLocation: resolveEcoLocationFromInfo(initialLocation),
      };
    }
    this.session = session;
    this.topics = buildCoopTopics(session.roomCode);
    this.peersMap = {};
    this.ecoPeersMap = {};
    this.error = null;
    this.pingMs = null;
    this.status = 'connecting';
    this.brokerIndex = 0;

    saveCoopSession(session);
    this.upsertSelfPeer();
    this.emitChange();

    this.openMqttConnection();
    this.startTimers();
  }

  private switchToFallbackBroker(): void {
    if (!this.session || !this.topics) return;
    if (COOP_MQTT_BROKERS.length <= 1) return;
    this.brokerIndex = (this.brokerIndex + 1) % COOP_MQTT_BROKERS.length;
    this.status = 'reconnecting';
    this.teardownSocketOnly();
    this.openMqttConnection();
    this.emitChange();
  }

  private openMqttConnection(): void {
    if (!this.session || !this.topics) return;
    this.clearFallbackTimer();

    const brokerUrl = COOP_MQTT_BROKERS[this.brokerIndex % COOP_MQTT_BROKERS.length];
    this.brokerUrl = brokerUrl;

    const clientId = `evo3_${this.session.roomCode}_${this.peerId}`;
    let client: MqttClient;
    try {
      client = mqtt.connect(brokerUrl, {
        clientId,
        clean: true,
        connectTimeout: COOP_BROKER_FALLBACK_TIMEOUT_MS,
        reconnectPeriod: 3500,
        keepalive: 25,
      });
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Не удалось подключиться к MQTT-брокеру.';
      if (this.brokerIndex === 0 && COOP_MQTT_BROKERS.length > 1) {
        this.switchToFallbackBroker();
      } else {
        this.status = 'reconnecting';
        this.emitChange();
      }
      return;
    }

    this.client = client;
    const activeTopics = this.topics;
    let hasConnectedOnce = false;

    this.fallbackTimer = setTimeout(() => {
      if (this.client !== client || hasConnectedOnce || client.connected) return;
      if (COOP_MQTT_BROKERS.length > 1) {
        this.switchToFallbackBroker();
      }
    }, COOP_BROKER_FALLBACK_TIMEOUT_MS);

    client.on('connect', () => {
      if (this.client !== client) return;
      hasConnectedOnce = true;
      this.clearFallbackTimer();
      this.status = 'connected';
      this.error = null;

      client.subscribe(
        [
          activeTopics.presence,
          activeTopics.state,
          activeTopics.events,
          activeTopics.snapshot,
          activeTopics.ecoPresence,
        ],
        { qos: 0 },
        () => {
          if (this.client !== client) return;
          this.publishPresence('heartbeat');
          this.publishEcoPresence('heartbeat');
          this.emitChange();
        },
      );
      this.emitChange();
    });

    client.on('reconnect', () => {
      if (this.client !== client) return;
      this.status = 'reconnecting';
      this.pingMs = null;
      this.emitChange();
    });

    client.on('offline', () => {
      if (this.client !== client) return;
      if (this.session) {
        this.status = 'reconnecting';
        this.pingMs = null;
        this.emitChange();
      }
    });

    client.on('error', (err) => {
      if (this.client !== client) return;
      this.error = err?.message || 'Ошибка соединения с кооп-сервером';
      if (!hasConnectedOnce && COOP_MQTT_BROKERS.length > 1) {
        this.switchToFallbackBroker();
        return;
      }
      if (this.status === 'connecting') {
        this.status = 'reconnecting';
      }
      this.emitChange();
    });

    client.on('message', (topic, payloadBuf) => {
      if (this.client !== client || !this.topics) return;
      this.handleIncomingMessage(topic, payloadBuf.toString());
    });
  }

  private handleIncomingMessage(topic: string, rawText: string): void {
    if (!this.topics) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    // 1. Сквозной маячок экосистемы (Сайты 2, 3, 4)
    if (topic === this.topics.ecoPresence) {
      const eco = parsed as Partial<EcoPresencePacket>;
      if (!eco.peerId || eco.peerId === this.peerId) return;

      if (eco.type === 'leave') {
        if (this.ecoPeersMap[eco.peerId]) {
          const next = { ...this.ecoPeersMap };
          delete next[eco.peerId];
          this.ecoPeersMap = next;
          this.emitChange();
        }
        return;
      }

      this.ecoPeersMap = {
        ...this.ecoPeersMap,
        [eco.peerId]: {
          peerId: eco.peerId,
          playerName: sanitizePilotName(eco.playerName),
          site: typeof eco.site === 'string' && eco.site ? eco.site : 'space',
          location: typeof eco.location === 'string' ? eco.location : '',
          lastSeen: Date.now(),
          isSelf: false,
        },
      };
      this.emitChange();
      return;
    }

    // 2. Присутствие игроков в Сайте 3 (участвуют в electSpaceHost и сверке worldVersion)
    if (topic === this.topics.presence) {
      const msg = parsed as Partial<CoopPresenceMessage>;
      if (!msg.peerId) return;

      // Эхо собственного heartbeat позволяет измерить реальный RTT-пинг до MQTT-брокера
      if (msg.peerId === this.peerId) {
        if (msg.type === 'heartbeat' && typeof msg.ts === 'number' && Number.isFinite(msg.ts)) {
          const rtt = Math.max(1, Math.min(9999, Math.round(Date.now() - msg.ts)));
          if (this.pingMs !== rtt) {
            this.pingMs = rtt;
            this.emitChange();
          }
        }
        return;
      }

      if (msg.type === 'leave') {
        if (this.peersMap[msg.peerId]) {
          const next = { ...this.peersMap };
          delete next[msg.peerId];
          this.peersMap = next;
          this.syncSessionRoleAfterElection();
          this.callbacks.onPeerLeft?.(msg.peerId);
          this.emitChange();
        }
        return;
      }

      // Лимит комнаты: максимум 4 игрока
      if (!this.peersMap[msg.peerId] && Object.keys(this.peersMap).length >= COOP_MAX_PLAYERS) {
        return;
      }

      const joinedAt =
        typeof msg.joinedAt === 'number' && Number.isFinite(msg.joinedAt)
          ? msg.joinedAt
          : Date.now();
      const peerWorldVersion =
        typeof msg.worldVersion === 'number' && Number.isFinite(msg.worldVersion)
          ? Math.max(0, Math.floor(msg.worldVersion))
          : 0;

      this.peersMap = {
        ...this.peersMap,
        [msg.peerId]: {
          peerId: msg.peerId,
          playerName: sanitizePilotName(msg.playerName),
          joinedAt,
          preferHost: Boolean(msg.preferHost),
          role: 'client',
          location: typeof msg.location === 'string' && msg.location ? msg.location : 'Орбита',
          mode:
            msg.mode === 'galaxy' || msg.mode === 'ship_builder' || msg.mode === 'planet_flight'
              ? msg.mode
              : 'planet_flight',
          systemId: msg.systemId,
          planetId: msg.planetId,
          color: typeof msg.color === 'string' && msg.color.startsWith('#') ? msg.color : '#48BFE3',
          worldVersion: peerWorldVersion,
          lastSeen: Date.now(),
          isSelf: false,
        },
      };
      this.syncSessionRoleAfterElection();
      this.callbacks.onPeerWorldVersion?.(msg.peerId, peerWorldVersion);
      this.emitChange();
      return;
    }

    // 3. Потоковые сообщения Сайта 3 (/state, /events, /snapshot)
    const env = parsed as Partial<CoopEnvelope<Record<string, unknown>>>;
    if (!env.peerId || env.peerId === this.peerId) return;
    const safeEnvelope: CoopEnvelope<Record<string, unknown>> = {
      peerId: env.peerId,
      playerName: sanitizePilotName(env.playerName),
      role: normalizeCoopRole(env.role),
      ts: typeof env.ts === 'number' ? env.ts : Date.now(),
      type: typeof env.type === 'string' ? env.type : undefined,
      payload:
        env.payload && typeof env.payload === 'object'
          ? (env.payload as Record<string, unknown>)
          : {},
    };

    if (topic === this.topics.state) {
      this.callbacks.onState?.(safeEnvelope);
    } else if (topic === this.topics.events) {
      this.callbacks.onEvent?.(safeEnvelope);
    } else if (topic === this.topics.snapshot) {
      this.callbacks.onSnapshot?.(safeEnvelope);
    }
  }

  private syncSessionRoleAfterElection(): void {
    if (!this.session) return;
    const hostPeerId = electSpaceHost(Object.values(this.peersMap));
    const nextRole: CoopRole = hostPeerId === this.peerId ? 'host' : 'client';
    if (this.session.role !== nextRole) {
      this.session = { ...this.session, role: nextRole };
      saveCoopSession(this.session);
    }
  }

  private upsertSelfPeer(): void {
    if (!this.session) return;
    this.peersMap = {
      ...this.peersMap,
      [this.peerId]: {
        peerId: this.peerId,
        playerName: this.session.playerName,
        joinedAt: this.joinedAt,
        preferHost: this.preferHost,
        role: this.session.role,
        location: this.locationInfo.location,
        mode: this.locationInfo.mode,
        systemId: this.locationInfo.systemId,
        planetId: this.locationInfo.planetId,
        color: this.shipColor,
        worldVersion: this.worldVersion,
        lastSeen: Date.now(),
        isSelf: true,
      },
    };
    this.syncSessionRoleAfterElection();
  }

  private publishPresence(type: 'heartbeat' | 'leave'): void {
    if (!this.client?.connected || !this.session || !this.topics) return;
    const msg: CoopPresenceMessage = {
      type,
      peerId: this.peerId,
      playerName: this.session.playerName,
      joinedAt: this.joinedAt,
      preferHost: this.preferHost,
      location: this.locationInfo.location,
      mode: this.locationInfo.mode,
      systemId: this.locationInfo.systemId,
      planetId: this.locationInfo.planetId,
      color: this.shipColor,
      worldVersion: this.worldVersion,
      ts: Date.now(),
    };
    try {
      this.client.publish(this.topics.presence, JSON.stringify(msg), { qos: 0 });
    } catch {
      // Игнорируем ошибку публикации при обрыве
    }
  }

  private publishEcoPresence(type: 'heartbeat' | 'leave'): void {
    if (!this.client?.connected || !this.session || !this.topics) return;
    const msg: EcoPresencePacket = {
      peerId: this.peerId,
      playerName: this.session.playerName,
      site: 'space',
      location: resolveEcoLocationFromInfo(this.locationInfo),
      ts: Date.now(),
      ...(type === 'leave' ? { type: 'leave' as const } : {}),
    };
    try {
      this.client.publish(this.topics.ecoPresence, JSON.stringify(msg), { qos: 0 });
    } catch {
      // Игнорируем ошибку публикации при обрыве
    }
  }

  private publishEnvelope(
    channel: 'state' | 'events' | 'snapshot',
    payload: Record<string, unknown>,
    type?: string,
  ): boolean {
    if (!this.client?.connected || !this.session || !this.topics) return false;
    const hostPeerId = electSpaceHost(Object.values(this.peersMap));
    const currentRole: CoopRole = hostPeerId === this.peerId ? 'host' : 'client';
    const envelope: CoopEnvelope<Record<string, unknown>> = {
      peerId: this.peerId,
      playerName: this.session.playerName,
      role: currentRole,
      ts: Date.now(),
      type,
      payload,
    };
    try {
      this.client.publish(this.topics[channel], JSON.stringify(envelope), { qos: 0 });
      return true;
    } catch {
      return false;
    }
  }

  private startTimers(): void {
    this.stopTimers();
    this.heartbeatTimer = setInterval(() => {
      if (!this.session) return;
      this.upsertSelfPeer();
      this.publishPresence('heartbeat');
      this.publishEcoPresence('heartbeat');
    }, COOP_HEARTBEAT_MS);

    this.pruneTimer = setInterval(() => {
      if (!this.session) return;
      const now = Date.now();
      const prevIds = Object.keys(this.peersMap);
      const prunedSpace = pruneStalePeers(this.peersMap, now, COOP_PEER_TIMEOUT_MS);
      const prunedEco = pruneStalePeers(this.ecoPeersMap, now, COOP_ECO_PEER_TIMEOUT_MS);
      let changed = false;
      if (prunedSpace !== this.peersMap) {
        this.peersMap = prunedSpace;
        this.syncSessionRoleAfterElection();
        for (const id of prevIds) {
          if (!prunedSpace[id]) {
            this.callbacks.onPeerLeft?.(id);
          }
        }
        changed = true;
      }
      if (prunedEco !== this.ecoPeersMap) {
        this.ecoPeersMap = prunedEco;
        changed = true;
      }
      if (changed) {
        this.emitChange();
      }
    }, 2000);
  }

  private stopTimers(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    this.clearFallbackTimer();
  }

  private clearFallbackTimer(): void {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private teardownSocketOnly(): void {
    this.clearFallbackTimer();
    if (this.client) {
      const old = this.client;
      this.client = null;
      try {
        old.removeAllListeners();
        old.end(true);
      } catch {
        // Игнорируем
      }
    }
  }

  private teardownSocket(): void {
    this.stopTimers();
    this.teardownSocketOnly();
  }

  private emitChange(): void {
    this.callbacks.onChange?.(this.getSnapshot());
  }
}
