import React, { useState } from 'react';
import { Copy, Check, LogOut, PlusCircle, Radio, Users, X, Crown, Wifi } from 'lucide-react';
import {
  CoopClientSnapshot,
  isValidRoomCode,
  normalizeRoomCode,
} from '../multiplayer/spaceCoop';
import { spaceAudio } from '../core/audioEngine';

interface CoopPanelProps {
  snapshot: CoopClientSnapshot;
  defaultPilotName: string;
  onCreateRoom: (pilotName: string) => void;
  onJoinRoom: (roomCode: string, pilotName: string) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const CoopPanel: React.FC<CoopPanelProps> = ({
  snapshot,
  defaultPilotName,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onClose,
}) => {
  const [pilotName, setPilotName] = useState<string>(
    () => snapshot.session?.playerName || defaultPilotName || 'Пилот',
  );
  const [roomInput, setRoomInput] = useState<string>('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeSession = snapshot.session;
  const statusMeta =
    snapshot.status === 'connected'
      ? { label: 'Подключено', dot: '#4ADE80', text: '#89F0B0' }
      : snapshot.status === 'connecting'
        ? { label: 'Подключение…', dot: '#F5C242', text: '#FDE68A' }
        : snapshot.status === 'reconnecting'
          ? { label: 'Переподключение…', dot: '#F59E0B', text: '#FCD34D' }
          : { label: 'Соло', dot: '#7D97AB', text: '#9AB6CA' };

  const handleCopyCode = async () => {
    if (!activeSession) return;
    spaceAudio.playClick();
    try {
      await navigator.clipboard.writeText(activeSession.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleCreate = () => {
    spaceAudio.playBuildStage();
    setLocalError(null);
    onCreateRoom(pilotName);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(roomInput);
    if (!isValidRoomCode(code)) {
      setLocalError('Введите 2-значный код комнаты (от 10 до 99).');
      return;
    }
    spaceAudio.playClick();
    setLocalError(null);
    onJoinRoom(code, pilotName);
  };

  const shownError = localError || snapshot.error;

  return (
    <div
      data-testid="coop-panel"
      role="dialog"
      aria-label="Кооператив"
      className="pointer-events-auto fixed right-4 lg:right-[348px] top-14 z-40 w-[336px] max-w-[92vw] hud-panel-solid rounded-2xl p-3.5 shadow-2xl border border-[#48BFE3]/45 space-y-3"
    >
      {/* Заголовок */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#48BFE3]/25">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-4 h-4 text-[#48BFE3] shrink-0" />
          <span className="font-display font-bold text-sm text-[#EAF4FA] truncate">
            Кооператив
          </span>
          <span
            data-testid="coop-status-badge"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#10202D] border border-white/10 shrink-0"
            style={{ color: statusMeta.text }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: statusMeta.dot }}
            />
            <span>{statusMeta.label}</span>
          </span>
        </div>
        <button
          type="button"
          aria-label="Закрыть панель кооператива"
          onClick={() => {
            spaceAudio.playClick();
            onClose();
          }}
          className="p-1 rounded-lg hover:bg-[#1E3346] text-[#8DAAC0] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!activeSession ? (
        <div className="space-y-2.5">
          {/* Имя пилота */}
          <div className="space-y-1">
            <label
              htmlFor="coop-pilot-name"
              className="block text-[11px] font-semibold text-[#9AB6CA]"
            >
              Ваше имя в комнате (2–4 игрока)
            </label>
            <input
              id="coop-pilot-name"
              data-testid="coop-name-input"
              type="text"
              maxLength={20}
              value={pilotName}
              onChange={(e) => setPilotName(e.target.value)}
              placeholder="Пилот"
              className="w-full px-3 py-1.5 rounded-xl bg-[#0D1A26] border border-[#48BFE3]/35 focus:border-[#F5C242] focus:outline-none text-xs font-semibold text-[#EAF4FA]"
            />
          </div>

          {/* Создать комнату (10–99) с бейджем Хост */}
          <button
            type="button"
            data-testid="coop-create-btn"
            onClick={handleCreate}
            className="w-full py-2 px-3 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242]/80 text-white font-display font-bold text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Создать комнату (10–99)</span>
            </span>
            <span className="px-1.5 py-0.5 rounded-md bg-[#2A1708]/65 border border-[#F5C242]/60 text-[10px] font-bold text-[#FDE68A]">
              Хост
            </span>
          </button>

          {/* Войти по коду комнаты (10–99) */}
          <div className="space-y-1 pt-0.5">
            <div className="text-[11px] font-semibold text-[#9AB6CA]">
              Войти по коду комнаты (10–99)
            </div>
            <form onSubmit={handleJoin} className="flex items-center gap-1.5">
              <input
                data-testid="coop-code-input"
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={roomInput}
                onChange={(e) => {
                  setRoomInput(normalizeRoomCode(e.target.value));
                  if (localError) setLocalError(null);
                }}
                placeholder="10–99"
                aria-label="Код комнаты (10–99)"
                className="w-20 px-2.5 py-1.5 rounded-xl bg-[#0D1A26] border border-[#48BFE3]/35 focus:border-[#48BFE3] focus:outline-none text-center text-xs font-mono font-extrabold tracking-widest text-[#EAF4FA]"
              />
              <button
                type="submit"
                data-testid="coop-join-btn"
                className="flex-1 py-1.5 px-3 rounded-xl bg-[#1D5C8A] hover:bg-[#2472AB] border border-[#48BFE3]/70 text-white font-display font-bold text-xs cursor-pointer transition-colors"
              >
                Войти в комнату
              </button>
            </form>
          </div>

          {shownError && (
            <div className="text-[11px] font-semibold text-[#FCA5A5] bg-[#3B151A]/80 border border-[#EF4444]/40 rounded-lg px-2.5 py-1.5">
              {shownError}
            </div>
          )}

          <div className="text-[11px] text-[#7D9BB0] leading-snug">
            В коопе мир не ставится на паузу · десант до 3 бойцов
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Номер комнаты (10–99) + Пинг + Копировать */}
          <div className="rounded-xl bg-[#0D1A26] border border-[#4ADE80]/40 px-3 py-2 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold text-[#8DAAC0] uppercase tracking-wider">
                  Комната
                </span>
                <span
                  data-testid="coop-ping-badge"
                  className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#8ECAE6]"
                  title="Задержка до MQTT-брокера"
                >
                  <Wifi className="w-3 h-3 text-[#48BFE3]" />
                  <span>{snapshot.pingMs !== null ? `${snapshot.pingMs} мс` : '— мс'}</span>
                </span>
              </div>
              <div
                data-testid="coop-room-code"
                className="font-mono font-extrabold text-lg tracking-[0.14em] text-[#4ADE80] leading-tight"
              >
                {activeSession.roomCode}
              </div>
            </div>
            <button
              type="button"
              data-testid="coop-copy-btn"
              onClick={handleCopyCode}
              className="px-2.5 py-1.5 rounded-lg bg-[#162C3D] hover:bg-[#204057] border border-[#48BFE3]/40 text-[11px] font-display font-bold text-[#DCEEF8] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span className="text-[#89F0B0]">Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#48BFE3]" />
                  <span>Копировать</span>
                </>
              )}
            </button>
          </div>

          {/* Список пилотов в комнате по всей экосистеме (Сайты 2, 3 и 4) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#9AB6CA] font-semibold px-0.5">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#48BFE3]" />
                <span>Игроки в комнате</span>
              </span>
              <span data-testid="coop-peer-count" className="hud-num font-bold text-[#EAF4FA]">
                {(snapshot.roomPeers.length || snapshot.peers.length)}/{snapshot.maxPlayers}
              </span>
            </div>

            <div data-testid="coop-peers-list" className="space-y-1">
              {(snapshot.roomPeers.length > 0
                ? snapshot.roomPeers
                : snapshot.peers.map((p) => ({
                    peerId: p.peerId,
                    playerName: p.playerName,
                    site: 'space' as const,
                    location: p.location,
                    locationTag: p.mode === 'galaxy' ? 'Космос · Галактика' : `Космос · ${p.location.replace(/^Орбита[·:\s]*/i, '') || 'Орбита'}`,
                    role: p.role,
                    inSpace: true,
                    isSelf: Boolean(p.isSelf),
                    color: p.color || '#48BFE3',
                    lastSeen: p.lastSeen,
                  }))
              ).map((peer) => {
                const isHostPeer = peer.inSpace && peer.peerId === snapshot.hostPeerId;
                return (
                  <div
                    key={peer.peerId}
                    data-testid="coop-peer-row"
                    className="rounded-xl bg-[#112230] border border-[#48BFE3]/20 px-2.5 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0 border border-white/30"
                          style={{ backgroundColor: peer.color || '#48BFE3' }}
                        />
                        {isHostPeer && (
                          <Crown className="w-3 h-3 text-[#F5C242] shrink-0" />
                        )}
                        <span className="text-xs font-bold text-[#EAF4FA] truncate">
                          {peer.playerName}
                          {peer.isSelf ? ' (вы)' : ''}
                        </span>
                      </div>
                      <div
                        data-testid="coop-peer-location"
                        className="text-[10px] text-[#96BED6] truncate mt-0.5 pl-3.5"
                      >
                        {peer.locationTag}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-display font-bold px-1.5 py-0.5 rounded-md border shrink-0 ${
                        isHostPeer
                          ? 'bg-[#2B2514] border-[#F5C242]/50 text-[#F5C242]'
                          : peer.inSpace
                            ? 'bg-[#122938] border-[#48BFE3]/40 text-[#48BFE3]'
                            : 'bg-[#1A2922] border-[#54B878]/45 text-[#89F0B0]'
                      }`}
                    >
                      {isHostPeer ? 'Хост' : peer.inSpace ? 'Космос' : 'В сети'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {shownError && (
            <div className="text-[11px] font-semibold text-[#FCD34D] bg-[#2D2412]/80 border border-[#F59E0B]/40 rounded-lg px-2.5 py-1">
              {shownError}
            </div>
          )}

          {/* Кнопка выхода */}
          <button
            type="button"
            data-testid="coop-leave-btn"
            onClick={() => {
              spaceAudio.playClick();
              onLeaveRoom();
            }}
            className="w-full py-2 px-3 rounded-xl bg-[#2A181D] hover:bg-[#3B2027] border border-[#EF4444]/45 text-[#FCA5A5] font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Выйти из комнаты</span>
          </button>
        </div>
      )}
    </div>
  );
};
