import React, { useState } from 'react';
import {
  Users,
  Globe,
  Wrench,
  Volume2,
  VolumeX,
  Pause,
  Crown,
  X,
  Trophy,
  Sparkles,
  Package,
  Shield,
  Terminal,
  RotateCcw,
  Radio,
  ShoppingBag,
  Dna,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import {
  AdventureToSpaceResult,
  ShipComputedStats,
  SpaceGameMode,
  SpaceSaveState,
  computeCaptainBonuses,
  getDietLabel,
  getSquadRoleLabel,
} from '../core/spaceContract';
import {
  DNA_PER_MONEY,
  RESOURCE_META,
  RESOURCE_TYPES,
  getEffectiveCrewCapacity,
  groupRelics,
} from '../core/spaceEconomy';
import { spaceAudio } from '../core/audioEngine';
import type { CoopClientSnapshot } from '../multiplayer/spaceCoop';
import { CoopPanel } from './CoopPanel';

export type HudVisibilityMode = 'full' | 'minimal' | 'clean';

interface SpaceHUDProps {
  save: SpaceSaveState;
  mode: SpaceGameMode;
  shipStats: ShipComputedStats;
  paused: boolean;
  hudVisibility: HudVisibilityMode;
  isFullscreen: boolean;
  toast: string | null;
  missionResult: { result: AdventureToSpaceResult; planetName: string } | null;
  coopSnapshot: CoopClientSnapshot;
  showCoopPanel: boolean;
  defaultPilotName: string;
  onToggleCoopPanel: () => void;
  onCreateCoopRoom: (pilotName: string) => void;
  onJoinCoopRoom: (roomCode: string, pilotName: string) => void;
  onLeaveCoopRoom: () => void;
  onChangeMode: (next: SpaceGameMode) => void;
  onTogglePause: () => void;
  onCycleHudVisibility: () => void;
  onToggleFullscreen: () => void;
  onCloseMissionResult: () => void;
  onOpenDnaConverter: () => void;
  onOpenDiplomacy: () => void;
  onOpenShop: () => void;
  onSellOneRelic: (relicName: string) => void;
  onSellDuplicateRelics: () => void;
  onSellAllRelics: () => void;
  onResetEmpire: () => void;
  onReturnTitle: () => void;
  onDevAddCredits: () => void;
  onDevAddAllResources: () => void;
  onDevAddDnaReserve: () => void;
  onDevResetAllWars: () => void;
  onDevRaisePlanetT: () => void;
  onDevUpgradeShip: () => void;
  onDevSpawnBossWave: () => void;
  onDevResetQuestCooldowns: () => void;
  onDevTestVictoryReturn: () => void;
}

export const SpaceHUD: React.FC<SpaceHUDProps> = ({
  save,
  mode,
  shipStats,
  paused,
  hudVisibility,
  isFullscreen,
  toast,
  missionResult,
  coopSnapshot,
  showCoopPanel,
  defaultPilotName,
  onToggleCoopPanel,
  onCreateCoopRoom,
  onJoinCoopRoom,
  onLeaveCoopRoom,
  onChangeMode,
  onTogglePause,
  onCycleHudVisibility,
  onToggleFullscreen,
  onCloseMissionResult,
  onOpenDnaConverter,
  onOpenDiplomacy,
  onOpenShop,
  onSellOneRelic,
  onSellDuplicateRelics,
  onSellAllRelics,
  onResetEmpire,
  onReturnTitle,
  onDevAddCredits,
  onDevAddAllResources,
  onDevAddDnaReserve,
  onDevResetAllWars,
  onDevRaisePlanetT,
  onDevUpgradeShip,
  onDevSpawnBossWave,
  onDevResetQuestCooldowns,
  onDevTestVictoryReturn,
}) => {
  const [showSquadModal, setShowSquadModal] = useState(false);
  const [squadTab, setSquadTab] = useState<'squad' | 'cargo' | 'captain'>('squad');
  const [showDevMenu, setShowDevMenu] = useState(false);
  const [muted, setMuted] = useState(spaceAudio.isMuted());

  const isCoopActive = Boolean(coopSnapshot.session);
  const captainBonuses = computeCaptainBonuses(save.stats);
  const crewCapacity = getEffectiveCrewCapacity(save.tech?.crewBayLevel ?? 1, isCoopActive);
  const maxCrewCapacity = isCoopActive ? 3 : 6;
  const aliveReadySquad = Math.min(save.squad.length, crewCapacity);
  const relicStacks = groupRelics(save.relics);
  const duplicateRelicsCount = relicStacks.reduce((sum, s) => sum + s.duplicateCount, 0);
  const duplicateRelicsValue = relicStacks.reduce((sum, s) => sum + s.duplicateValue, 0);
  const allRelicsValue = relicStacks.reduce((sum, s) => sum + s.totalValue, 0);

  const toggleMute = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const next = !muted;
    spaceAudio.setMuted(next);
    setMuted(next);
  };

  return (
    <>
      {/* Верхняя правая группа: крупная читаемая панель ресурсов (15-16px) + Деньги + ДНК + круглые иконки */}
      {hudVisibility !== 'clean' && (
        <div className="pointer-events-none fixed right-4 top-3 z-30 flex items-center gap-2 flex-wrap justify-end max-w-[96vw]">
          {/* Крупная и чёткая панель 4 планетарных ресурсов + Деньги + ДНК (Панель 1!) */}
          <div
            data-testid="hud-resources-bar"
            className="pointer-events-auto hud-panel rounded-2xl px-3 py-1.5 flex items-center gap-2.5 flex-wrap"
          >
            {RESOURCE_TYPES.map((rk) => {
              const meta = RESOURCE_META[rk];
              return (
                <div
                  key={rk}
                  className="flex items-center gap-1.5"
                  title={meta.name}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/40 shadow-sm"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="hidden 2xl:inline text-xs font-medium text-[#B9D3E6]">
                    {meta.shortName}
                  </span>
                  <span
                    data-testid={`hud-res-${rk}`}
                    className="hud-num font-extrabold text-[15px] leading-none text-[#F4FAFF]"
                  >
                    {save.resources[rk]}
                  </span>
                </div>
              );
            })}

            <div className="h-5 w-px bg-[#48BFE3]/30" aria-hidden="true" />

            {/* Золотой счётчик Денег */}
            <div className="flex items-center gap-1.5" title="Космические Деньги">
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                <polygon
                  points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9"
                  fill="#F5C242"
                  stroke="#0B141D"
                  strokeWidth="1.2"
                />
              </svg>
              <span
                data-testid="credits-counter"
                className="hud-num font-extrabold text-[16px] leading-none text-[#F5C242]"
              >
                {save.money}
              </span>
            </div>

            {/* Кнопка обмена ДНК (50 ДНК = 1 Деньги) */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="open-dna-converter-btn"
              title={`Обмен ДНК (${DNA_PER_MONEY} ДНК = 1 Деньги)`}
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onOpenDnaConverter();
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#142D26] hover:bg-[#1C4036] border border-[#54B878]/60 text-[#54B878] hover:text-[#89F0B0] transition-colors cursor-pointer"
            >
              <Dna className="w-4 h-4 shrink-0" />
              <span className="hud-num font-extrabold text-[15px] leading-none">
                {save.stage2DnaReserve}
              </span>
              <span className="text-[11px] font-display font-bold text-[#9EC7B2]">ДНК</span>
            </button>
          </div>

          {/* Круглые иконки навигации (без кнопки быстрого телепорта домой!) */}
          <div className="pointer-events-auto flex items-center gap-1">
            {/* Компактная кнопка Коопа (Соло / Номер комнаты 10–99 · X/4 · пинг) */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-coop-btn"
              title={
                coopSnapshot.session
                  ? `Комната #${coopSnapshot.session.roomCode} · Игроков: ${coopSnapshot.roomPeers.length || coopSnapshot.peers.length}/${coopSnapshot.maxPlayers}${coopSnapshot.pingMs !== null ? ` · Пинг ${coopSnapshot.pingMs} мс` : ''}${coopSnapshot.roomPeers.length > 0 ? ` · ${coopSnapshot.roomPeers.map((p) => `${p.playerName}: ${p.locationTag}`).join(' | ')}` : ''}`
                  : 'Кооператив (Соло)'
              }
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onToggleCoopPanel();
              }}
              className={`h-9 px-2.5 rounded-full hud-panel flex items-center gap-1.5 text-xs font-display font-bold transition-colors cursor-pointer ${
                coopSnapshot.session
                  ? 'border-[#4ADE80]/75 text-[#E6FFF0] hover:border-[#4ADE80]'
                  : showCoopPanel
                    ? 'border-[#F5C242] text-[#F5C242]'
                    : 'text-[#CFE4F2] hover:border-[#F5C242] hover:text-[#F5C242]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: !coopSnapshot.session
                    ? '#7D97AB'
                    : coopSnapshot.status === 'connected'
                      ? '#4ADE80'
                      : '#F5C242',
                }}
              />
              {coopSnapshot.session ? (
                <span className="font-mono tracking-tight flex items-center gap-1">
                  <span>#{coopSnapshot.session.roomCode}</span>
                  <span className="text-[#8DAAC0]">·</span>
                  <span>
                    {coopSnapshot.roomPeers.length || coopSnapshot.peers.length}/{coopSnapshot.maxPlayers}
                  </span>
                  {coopSnapshot.pingMs !== null && (
                    <>
                      <span className="text-[#8DAAC0]">·</span>
                      <span className="text-[11px] text-[#8ECAE6]">{coopSnapshot.pingMs}мс</span>
                    </>
                  )}
                </span>
              ) : (
                <span>Кооп</span>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-diplomacy-btn"
              title="Дипломатия [T]"
              aria-label="Дипломатия"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onOpenDiplomacy();
              }}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              <Radio className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-shop-btn"
              title="Магазин"
              aria-label="Магазин"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onOpenShop();
              }}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-cargo-btn"
              title="Трюм"
              aria-label="Трюм"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                setShowSquadModal(true);
              }}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-galaxy-btn"
              title="Карта"
              aria-label="Карта"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onChangeMode(mode === 'galaxy' ? 'planet_flight' : 'galaxy');
              }}
              className={`w-9 h-9 rounded-full hud-panel flex items-center justify-center transition-colors cursor-pointer ${
                mode === 'galaxy'
                  ? 'border-[#F5C242] text-[#F5C242]'
                  : 'text-[#CFE4F2] hover:border-[#F5C242] hover:text-[#F5C242]'
              }`}
            >
              <Globe className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-builder-btn"
              title="Редактор"
              aria-label="Редактор"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onChangeMode(mode === 'ship_builder' ? 'planet_flight' : 'ship_builder');
              }}
              className={`w-9 h-9 rounded-full hud-panel flex items-center justify-center transition-colors cursor-pointer ${
                mode === 'ship_builder'
                  ? 'border-[#F5C242] text-[#F5C242]'
                  : 'text-[#CFE4F2] hover:border-[#F5C242] hover:text-[#F5C242]'
              }`}
            >
              <Wrench className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-visibility-btn"
              title="HUD [H]"
              aria-label="HUD [H]"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onCycleHudVisibility();
              }}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              {hudVisibility === 'full' ? (
                <Eye className="w-4 h-4" />
              ) : (
                <EyeOff className="w-4 h-4 text-[#F5C242]" />
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-fullscreen-btn"
              title={isFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
              aria-label={isFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onToggleFullscreen();
              }}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-sound-btn"
              title={muted ? 'Звук (выкл.)' : 'Звук'}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              onClick={toggleMute}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-pause-btn"
              title="Пауза [Esc]"
              aria-label="Пауза"
              onClick={(e) => {
                e.currentTarget.blur();
                spaceAudio.playClick();
                onTogglePause();
              }}
              className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Маленькая кнопка возврата HUD в режиме «Чистый экран» */}
      {hudVisibility === 'clean' && (
        <button
          type="button"
          data-testid="hud-restore-btn"
          onClick={onCycleHudVisibility}
          title="Вернуть интерфейс [H]"
          className="fixed right-3 top-3 z-30 px-2.5 py-1 rounded-full bg-[#13212E]/75 hover:bg-[#1E3345] border border-[#48BFE3]/40 text-[11px] font-display font-semibold text-[#9BC4DC] cursor-pointer"
        >
          [H] Интерфейс
        </button>
      )}

      {/* Свёрнутая кнопка Dev в левом нижнем углу */}
      {hudVisibility === 'full' && (
        <div className="fixed left-4 bottom-4 z-30">
          {showDevMenu && (
            <div
              data-testid="dev-menu-panel"
              className="mb-2 hud-panel-solid rounded-xl p-2.5 w-[252px] space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-display font-bold text-[#8ECAE6] px-1 pb-1 border-b border-[#48BFE3]/25">
                <span>Инструменты Dev</span>
                <button
                  type="button"
                  aria-label="Свернуть Dev"
                  onClick={() => setShowDevMenu(false)}
                  className="text-[#8DAAC0] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onDevAddCredits();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#F5C242] cursor-pointer"
              >
                +5000 Денег
              </button>
              <button
                type="button"
                onClick={() => {
                  onDevAddAllResources();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#B57BFF] cursor-pointer"
              >
                +20 всех 4 ресурсов
              </button>
              <button
                type="button"
                onClick={() => {
                  onDevAddDnaReserve();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#54B878] cursor-pointer"
              >
                +500 ДНК (в запас)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDevResetAllWars();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#8ECAE6] cursor-pointer"
              >
                Сбросить войну со всеми расами
              </button>
              <button
                type="button"
                onClick={() => {
                  onDevRaisePlanetT();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#48BFE3] cursor-pointer"
              >
                Повысить T-уровень планеты
              </button>
              <button
                type="button"
                onClick={() => {
                  onDevUpgradeShip();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#7CE2FF] cursor-pointer"
              >
                +1 Ур. корабля
              </button>
              <button
                type="button"
                data-testid="dev-spawn-boss-btn"
                onClick={() => {
                  onDevSpawnBossWave();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#2B1926] hover:bg-[#3B2135] border border-[#FF595E]/40 text-xs font-semibold text-[#FF9496] cursor-pointer"
              >
                Вызвать Босс-волну с крейсерами
              </button>
              <button
                type="button"
                data-testid="dev-reset-cooldowns-btn"
                onClick={() => {
                  onDevResetQuestCooldowns();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#F5C242] cursor-pointer"
              >
                Сбросить КД высадок
              </button>
              <button
                type="button"
                onClick={() => {
                  onDevTestVictoryReturn();
                  setShowDevMenu(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#E87A30] cursor-pointer"
              >
                Тест возврата с победой
              </button>
            </div>
          )}
          <button
            type="button"
            data-testid="dev-menu-btn"
            onClick={() => setShowDevMenu((v) => !v)}
            aria-expanded={showDevMenu}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#13212E]/90 hover:bg-[#1E3345] border border-[#48BFE3]/40 text-[11px] font-display font-semibold text-[#8ECAE6] cursor-pointer"
          >
            <Terminal className="w-3 h-3" />
            <span>Dev</span>
          </button>
        </div>
      )}

      {/* Компактная панель кооператива */}
      {showCoopPanel && (
        <CoopPanel
          snapshot={coopSnapshot}
          defaultPilotName={defaultPilotName}
          onCreateRoom={onCreateCoopRoom}
          onJoinRoom={onJoinCoopRoom}
          onLeaveRoom={onLeaveCoopRoom}
          onClose={onToggleCoopPanel}
        />
      )}

      {/* Уведомление-тост (над нижним доком, чтобы никогда не перекрывать полоску HP Босса сверху) */}
      {toast && (
        <div
          data-testid="sync-toast"
          className="pointer-events-none fixed bottom-[114px] left-1/2 -translate-x-1/2 z-40 px-4"
        >
          <div className="hud-panel-solid rounded-full px-4 py-1.5 text-xs font-medium text-[#EAF4FA] text-center shadow-lg max-w-[90vw]">
            {toast}
          </div>
        </div>
      )}

      {/* МОДАЛКА ОТРЯДА, ТРЮМА И КАПИТАНА */}
      {showSquadModal && (
        <div
          className="fixed inset-0 z-50 bg-[#050C12]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Отряд десанта и империя"
        >
          <div className="hud-panel-solid rounded-2xl w-full max-w-3xl max-h-[84vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#48BFE3]/30">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#F5C242]" />
                <h2 className="font-display font-bold text-lg text-[#EAF4FA]">
                  Флагман «{save.species}»
                </h2>
                <span className="text-xs text-[#48BFE3] font-semibold">
                  Корабль Ур.{save.shipLevel}
                </span>
              </div>
              <button
                type="button"
                aria-label="Закрыть окно отряда"
                onClick={() => setShowSquadModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#22384B] text-[#A9C2D4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 px-5 pt-3.5">
              {(
                [
                  { id: 'squad', label: `Отряд (${aliveReadySquad}/${crewCapacity})` },
                  { id: 'cargo', label: `Трюм и Реликвии (${save.relics.length})` },
                  { id: 'captain', label: 'Капитан и Бонусы' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSquadTab(tab.id)}
                  className={`py-2 rounded-xl font-display font-semibold text-xs border transition-colors cursor-pointer ${
                    squadTab === tab.id
                      ? 'bg-[#1D4B43] border-[#54B878] text-[#EAF4FA]'
                      : 'bg-[#12202C] border-[#48BFE3]/25 text-[#9AB6CA] hover:bg-[#1B2F40]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {squadTab === 'squad' && (
                <>
                  <div className="rounded-xl bg-[#11202D] border border-[#54B878]/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-display font-bold text-[#EAF4FA]">
                        Десантный отсек Ур.{save.tech?.crewBayLevel ?? 1}/4 · Десант:{' '}
                        <span className="hud-num text-[#54B878]">
                          {aliveReadySquad}/{crewCapacity}
                        </span>
                        {isCoopActive && (
                          <span className="ml-1.5 text-[11px] font-semibold text-[#F5C242]">
                            (лимит коопа: до 3)
                          </span>
                        )}
                      </div>
                      {aliveReadySquad < crewCapacity ? (
                        <div className="text-[11px] text-[#F5C242] mt-0.5">
                          Слетайте на родную планету, чтобы добрать бойцов
                        </div>
                      ) : save.squad.length > crewCapacity ? (
                        <div className="text-[11px] text-[#F5C242] mt-0.5">
                          {isCoopActive
                            ? `В коопе на высадку идут первые ${crewCapacity} бойца (лимит до 3)`
                            : `На высадку пойдут первые ${crewCapacity} бойца — улучшите отсек в Магазине`}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#8DAAC0] mt-0.5">
                          Отряд полностью укомплектован для наземной высадки
                        </div>
                      )}
                    </div>
                    <span className="hud-num text-xs font-extrabold text-[#54B878] shrink-0">
                      {crewCapacity}/{maxCrewCapacity} мест
                    </span>
                  </div>
                  {save.squad.map((unit) => (
                    <div
                      key={unit.id}
                      className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 ${
                        unit.isCommander
                          ? 'bg-[#212D2B] border-[#F5C242]'
                          : 'bg-[#12202C] border-[#48BFE3]/25'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          {unit.isCommander && <Crown className="w-4 h-4 text-[#F5C242]" />}
                          <span
                            className={`font-display font-bold text-sm ${
                              unit.isCommander ? 'text-[#F5C242]' : 'text-[#48BFE3]'
                            }`}
                          >
                            {unit.name}
                          </span>
                          {unit.isCommander && (
                            <span className="text-[11px] font-semibold text-[#F5C242]">
                              Полководец десанта
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#9AB6CA]">
                          {getSquadRoleLabel(unit.role)} · Ур.{unit.level} · HP{' '}
                          <span className="hud-num text-[#54B878] font-semibold">{unit.maxHp}</span>
                        </div>
                      </div>
                      <div className="text-xs text-[#F5C242] font-display font-bold">
                        {'★'.repeat(Math.max(1, unit.upgradeTier ?? 1))}
                      </div>
                    </div>
                  ))}
                  {save.squad.length === 0 && (
                    <div className="text-sm text-[#8DAAC0] text-center py-8">
                      Отряд десанта пока пуст.
                    </div>
                  )}
                </>
              )}

              {squadTab === 'cargo' && (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-display font-semibold text-[#F5C242] mb-2">
                      Планетарные ресурсы (для улучшений и дипломатии)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {RESOURCE_TYPES.map((rk) => {
                        const meta = RESOURCE_META[rk];
                        return (
                          <div
                            key={rk}
                            className="bg-[#12202C] border border-[#48BFE3]/25 rounded-xl p-2.5 flex items-center justify-between"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: meta.color }}
                              />
                              <span className="text-xs font-semibold text-[#EAF4FA] truncate">
                                {meta.name}
                              </span>
                            </div>
                            <span className="hud-num font-bold text-sm" style={{ color: meta.color }}>
                              {save.resources[rk]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-display font-semibold text-[#8ECAE6] mb-2 flex items-center gap-1.5">
                      <Package className="w-4 h-4" />
                      <span>Био-образцы в трюме (для высадки [5])</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {save.cargo.map((item) => (
                        <div
                          key={item.id}
                          className="bg-[#12202C] border border-[#48BFE3]/25 rounded-xl p-3 flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#EAF4FA] truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-[#7E9DB3]">
                                {item.kind === 'flora' ? 'Флора' : 'Существо'}
                              </div>
                            </div>
                          </div>
                          <span className="hud-num font-bold text-sm text-[#54B878]">
                            ×{item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div data-testid="relics-section" className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-display font-semibold text-[#F5C242] flex items-center gap-1.5">
                        <Trophy className="w-4 h-4 shrink-0" />
                        <span>Коллекция реликвий ({save.relics.length})</span>
                      </div>
                      {relicStacks.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="sell-duplicate-relics-btn"
                            disabled={duplicateRelicsCount <= 0}
                            onClick={() => {
                              spaceAudio.playBuildStage();
                              onSellDuplicateRelics();
                            }}
                            className="hud-num px-2.5 py-1 rounded-lg bg-[#1E2E3B] hover:bg-[#284052] disabled:opacity-45 disabled:hover:bg-[#1E2E3B] border border-[#F5C242]/45 text-[11px] font-bold text-[#F5C242] whitespace-nowrap cursor-pointer transition-colors"
                          >
                            Продать дубли (+{duplicateRelicsValue} ✦)
                          </button>
                          <button
                            type="button"
                            data-testid="sell-all-relics-btn"
                            onClick={() => {
                              spaceAudio.playBuildStage();
                              onSellAllRelics();
                            }}
                            className="hud-num px-2.5 py-1 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] text-[11px] font-bold text-white whitespace-nowrap cursor-pointer transition-colors"
                          >
                            Продать всё (+{allRelicsValue} ✦)
                          </button>
                        </div>
                      )}
                    </div>

                    {relicStacks.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {relicStacks.map((stack) => (
                          <div
                            key={stack.name}
                            data-testid="relic-stack-card"
                            className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 ${
                              stack.isRare
                                ? 'bg-[#222934] border-[#F5C242]/60'
                                : 'bg-[#12202C] border-[#48BFE3]/25'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Trophy
                                className={`w-4 h-4 shrink-0 ${
                                  stack.isRare ? 'text-[#F5C242]' : 'text-[#D4A359]'
                                }`}
                              />
                              <span
                                title={stack.name}
                                className="text-xs font-semibold text-[#EAF4FA] truncate"
                              >
                                {stack.name}
                              </span>
                              <span className="hud-num text-[11px] font-extrabold text-[#F5C242] shrink-0">
                                ×{stack.count}
                              </span>
                            </div>
                            <button
                              type="button"
                              data-testid="sell-one-relic-btn"
                              onClick={() => {
                                spaceAudio.playBuildStage();
                                onSellOneRelic(stack.name);
                              }}
                              className="hud-num px-2 py-1 rounded-lg bg-[#1A2D3E] hover:bg-[#254057] border border-[#F5C242]/45 text-[11px] font-bold text-[#F5C242] shrink-0 whitespace-nowrap cursor-pointer transition-colors"
                            >
                              Продать +{stack.unitPrice} ✦
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[#7E9DB3] bg-[#12202C] border border-[#48BFE3]/20 rounded-xl px-3 py-2.5">
                        Реликвий пока нет.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {squadTab === 'captain' && (
                <div className="space-y-3">
                  <div className="bg-[#12202C] rounded-xl p-3.5 border border-[#48BFE3]/25 flex items-center justify-between">
                    <div>
                      <div className="font-display font-bold text-sm text-[#EAF4FA]">
                        {save.species} · {getDietLabel(save.diet)}
                      </div>
                      <div className="text-xs text-[#8DAAC0]">
                        Уровень капитана {save.heroLevel} · Опыт {save.heroXp}/1000 · Запас ДНК:{' '}
                        {save.stage2DnaReserve}
                      </div>
                    </div>
                    <Shield className="w-6 h-6 text-[#48BFE3]" />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-[#12202C] rounded-xl p-3 border border-[#48BFE3]/20">
                      <div className="text-[#8DAAC0]">Интеллект ({save.stats.intellect})</div>
                      <div className="font-display font-bold text-[#48BFE3] mt-0.5">
                        +{captainBonuses.warpRangeBonus} пк варп · ×
                        {captainBonuses.terraformingSpeedMult} терраформинг
                      </div>
                    </div>
                    <div className="bg-[#12202C] rounded-xl p-3 border border-[#48BFE3]/20">
                      <div className="text-[#8DAAC0]">Телосложение ({save.stats.physique})</div>
                      <div className="font-display font-bold text-[#54B878] mt-0.5">
                        +{captainBonuses.armorBonus} к броне корпуса
                      </div>
                    </div>
                    <div className="bg-[#12202C] rounded-xl p-3 border border-[#48BFE3]/20">
                      <div className="text-[#8DAAC0]">Ловкость ({save.stats.agility})</div>
                      <div className="font-display font-bold text-[#F5C242] mt-0.5">
                        +{captainBonuses.maneuverBonus}% манёвренность
                      </div>
                    </div>
                    <div className="bg-[#12202C] rounded-xl p-3 border border-[#48BFE3]/20">
                      <div className="text-[#8DAAC0]">Десантный отсек (Ур.{save.tech?.crewBayLevel ?? 1}/4)</div>
                      <div className="font-display font-bold text-[#E87A30] mt-0.5">
                        Десант: {aliveReadySquad}/{crewCapacity} бойцов
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА ИТОГОВ ВЫСАДКИ (единственная итоговая табличка после возврата с 4-го сайта) */}
      {missionResult && (() => {
        const res = missionResult.result;
        const isDefeat = res.status === 'defeat';
        const safeXp = Math.max(0, Math.round(Number(res.xpGained) || 0));
        const shownCredits = isDefeat ? 0 : Math.max(0, Math.round(Number(res.creditsLoot) || 0));
        const shownDna = isDefeat ? 0 : Math.max(0, Math.round(Number(res.dnaLoot) || 0));
        const shownConquered = isDefeat ? false : Boolean(res.planetConquered);
        const shownRelics = isDefeat || !Array.isArray(res.relics) ? [] : res.relics.filter(Boolean);
        const shownCreatures =
          isDefeat || !Array.isArray(res.capturedCreatures)
            ? []
            : res.capturedCreatures.filter(Boolean);
        const rawKills =
          typeof res.enemiesKilled === 'number'
            ? res.enemiesKilled
            : typeof res.kills === 'number'
              ? res.kills
              : null;
        const shownKills =
          rawKills !== null && Number.isFinite(rawKills) && rawKills >= 0
            ? Math.round(rawKills)
            : null;
        const shownSurvivors = Array.isArray(res.squadSurvivors)
          ? res.squadSurvivors
          : Array.isArray(res.squad)
            ? res.squad
            : null;

        return (
          <div
            data-testid="mission-result-modal"
            className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Итоги наземной миссии"
          >
            <div className="hud-panel-solid rounded-2xl w-full max-w-md p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${
                    isDefeat
                      ? 'bg-[#3A1C20] border-[#F05D5E]'
                      : 'bg-[#1D4B43] border-[#54B878]'
                  }`}
                >
                  {isDefeat ? (
                    <AlertTriangle className="w-6 h-6 text-[#FF8D8E]" />
                  ) : (
                    <Trophy className="w-6 h-6 text-[#F5C242]" />
                  )}
                </div>
                <div>
                  <div
                    className={`text-xs font-semibold uppercase tracking-wide ${
                      isDefeat ? 'text-[#FF8D8E]' : 'text-[#54B878]'
                    }`}
                  >
                    {res.status === 'victory'
                      ? 'Победа в наземной миссии!'
                      : res.status === 'evacuated'
                        ? 'Эвакуация завершена'
                        : 'Поражение на планете'}
                  </div>
                  <h2 className="font-display font-bold text-xl text-[#EAF4FA]">
                    {missionResult.planetName}
                  </h2>
                </div>
              </div>

              {isDefeat && (
                <div
                  data-testid="defeat-safeguard-banner"
                  className="rounded-xl bg-[#2E191B] border border-[#F05D5E]/60 px-3.5 py-2.5 text-xs font-semibold text-[#FFB4B5] leading-snug"
                >
                  Поражение на планете: ресурсы не получены, начислен только опыт (+{safeXp} XP)
                </div>
              )}

              {shownConquered && (
                <div className="rounded-xl bg-[#193B2F] border border-[#54B878]/60 px-3.5 py-2.5 text-xs font-semibold text-[#89F0B0] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Планета покорена и присоединена к вашей космической империи!</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-[#111E2A] rounded-xl p-2.5">
                  <div className="text-[11px] text-[#8DAAC0]">Деньги</div>
                  <div
                    data-testid="mission-result-credits"
                    className={`hud-num font-extrabold text-base ${
                      isDefeat ? 'text-[#7D97AB]' : 'text-[#F5C242]'
                    }`}
                  >
                    +{shownCredits}
                  </div>
                </div>
                <div className="bg-[#111E2A] rounded-xl p-2.5">
                  <div className="text-[11px] text-[#8DAAC0]">Опыт</div>
                  <div
                    data-testid="mission-result-xp"
                    className="hud-num font-extrabold text-base text-[#48BFE3]"
                  >
                    +{safeXp}
                  </div>
                </div>
                <div className="bg-[#111E2A] rounded-xl p-2.5">
                  <div className="text-[11px] text-[#8DAAC0]">ДНК (запас)</div>
                  <div
                    data-testid="mission-result-dna"
                    className={`hud-num font-extrabold text-base ${
                      isDefeat ? 'text-[#7D97AB]' : 'text-[#54B878]'
                    }`}
                  >
                    +{shownDna}
                  </div>
                </div>
              </div>

              {(shownKills !== null || shownSurvivors !== null) && (
                <div className="bg-[#111E2A] rounded-xl p-3 space-y-2 text-xs">
                  {shownKills !== null && (
                    <div
                      data-testid="mission-result-kills"
                      className="flex items-center justify-between text-[#C5DCEA]"
                    >
                      <span className="text-[#8DAAC0]">Убито врагов</span>
                      <span className="hud-num font-bold text-[#FF9B6A]">{shownKills}</span>
                    </div>
                  )}
                  {shownSurvivors !== null && (
                    <div data-testid="mission-result-survivors" className="space-y-1.5">
                      <div className="flex items-center justify-between text-[#8DAAC0]">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#48BFE3]" />
                          <span>Выживший отряд</span>
                        </span>
                        <span className="hud-num font-bold text-[#EAF4FA]">
                          {shownSurvivors.length}
                        </span>
                      </div>
                      {shownSurvivors.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {shownSurvivors.map((member, idx) => (
                            <span
                              key={member.id || `surv-${idx}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#1A2D3E] border border-[#48BFE3]/25 px-2 py-0.5 text-[11px] text-[#DCEEF8]"
                            >
                              {member.isCommander && (
                                <Crown className="w-3 h-3 text-[#F5C242] shrink-0" />
                              )}
                              <span>{member.name}</span>
                              <span className="text-[#7FA4BD]">Ур.{member.level}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#FF9E9F]">Отряд погиб в бою</div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(shownRelics.length > 0 || shownCreatures.length > 0) && (
                <div className="text-xs text-[#A8C2D6] space-y-1 bg-[#111E2A] rounded-xl p-3">
                  {shownRelics.length > 0 && (
                    <div>
                      <span className="text-[#F5C242] font-semibold">Реликвии: </span>
                      {shownRelics.join(', ')}
                    </div>
                  )}
                  {shownCreatures.length > 0 && (
                    <div>
                      <span className="text-[#54B878] font-semibold">В трюме: </span>
                      {shownCreatures.join(', ')}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onCloseMissionResult}
                className="w-full py-2.5 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-sm cursor-pointer"
              >
                Продолжить на орбите
              </button>
            </div>
          </div>
        );
      })()}

      {/* МЕНЮ ПАУЗЫ / МЕНЮ КООПА (без кнопки телепорта на Родную планету — летим вручную!) */}
      {paused && (
        <div
          className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isCoopActive ? 'Меню кооператива' : 'Меню паузы'}
        >
          <div className="hud-panel-solid rounded-2xl w-full max-w-sm p-6 space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#48BFE3]/25 pb-3">
              <h2 className="font-display font-bold text-xl text-[#EAF4FA]">
                {isCoopActive ? 'Меню' : 'Пауза'}
              </h2>
              <button
                type="button"
                aria-label="Закрыть меню"
                onClick={onTogglePause}
                className="p-1 text-[#8DAAC0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isCoopActive && (
              <div
                data-testid="coop-no-pause-notice"
                className="rounded-xl bg-[#102330] border border-[#4ADE80]/40 px-3 py-2 text-[11px] font-semibold text-[#89F0B0]"
              >
                В коопе мир не ставится на паузу — колонии, таймеры и флот продолжают работать.
              </div>
            )}

            <button
              type="button"
              onClick={onTogglePause}
              className="w-full py-2.5 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-sm cursor-pointer"
            >
              Продолжить полёт
            </button>

            <button
              type="button"
              onClick={() => {
                onTogglePause();
                onReturnTitle();
              }}
              className="w-full py-2.5 rounded-xl bg-[#152533] hover:bg-[#1E3346] text-[#B8D0E0] font-display font-semibold text-sm cursor-pointer"
            >
              На стартовый экран
            </button>

            <button
              type="button"
              onClick={() => {
                onResetEmpire();
                onTogglePause();
              }}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-[#271C20] hover:bg-[#38252B] border border-[#E87A30]/40 text-[#F29C78] text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Начать новую империю (сброс)</span>
            </button>

            <p className="text-[11px] text-[#7D9BB0] text-center pt-1 leading-relaxed">
              WASD — полёт · Space ↑ / Z ↓ — высота · Shift — форсаж · ЛКМ — огонь / луч · ПКМ — ±климат · R — ракета · E — сбор · T — дипломатия · H — интерфейс · 1–8 — инструменты · Esc — пауза
            </p>
          </div>
        </div>
      )}
    </>
  );
};
