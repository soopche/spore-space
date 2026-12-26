import React, { useState } from 'react';
import {
  Users,
  Globe,
  Wrench,
  Home,
  Volume2,
  VolumeX,
  Pause,
  Crown,
  X,
  ExternalLink,
  Trophy,
  Sparkles,
  Package,
  Shield,
  Terminal,
  RotateCcw,
} from 'lucide-react';
import {
  AdventureToSpaceResult,
  ShipComputedStats,
  SpaceGameMode,
  SpaceSaveState,
  computeCaptainBonuses,
  getDietLabel,
  getShipBuildBudget,
  getSquadRoleLabel,
} from '../core/spaceContract';
import { STAGE2_URL } from '../core/missionBridge';
import { spaceAudio } from '../core/audioEngine';

interface SpaceHUDProps {
  save: SpaceSaveState;
  mode: SpaceGameMode;
  shipStats: ShipComputedStats;
  paused: boolean;
  toast: string | null;
  missionResult: { result: AdventureToSpaceResult; planetName: string } | null;
  onChangeMode: (next: SpaceGameMode) => void;
  onTogglePause: () => void;
  onCloseMissionResult: () => void;
  onResetEmpire: () => void;
  onReturnTitle: () => void;
  onDevAddCredits: () => void;
  onDevCompleteSpaceport: () => void;
  onDevRaisePlanetT: () => void;
  onDevUpgradeShip: () => void;
  onDevTestVictoryReturn: () => void;
}

export const SpaceHUD: React.FC<SpaceHUDProps> = ({
  save,
  mode,
  shipStats,
  paused,
  toast,
  missionResult,
  onChangeMode,
  onTogglePause,
  onCloseMissionResult,
  onResetEmpire,
  onReturnTitle,
  onDevAddCredits,
  onDevCompleteSpaceport,
  onDevRaisePlanetT,
  onDevUpgradeShip,
  onDevTestVictoryReturn,
}) => {
  const [showSquadModal, setShowSquadModal] = useState(false);
  const [squadTab, setSquadTab] = useState<'squad' | 'cargo' | 'captain'>('squad');
  const [showDevMenu, setShowDevMenu] = useState(false);
  const [muted, setMuted] = useState(spaceAudio.isMuted());

  const captainBonuses = computeCaptainBonuses(save.stats);
  const canFlySpace = save.spaceportStage >= 3;

  const hullPct = Math.min(100, Math.round((save.shipHullHp / Math.max(1, shipStats.shield)) * 100));
  const energyPct = Math.min(
    100,
    Math.round((save.shipEnergy / Math.max(1, shipStats.maxEnergy)) * 100),
  );

  const ownedPlanetsCount = save.galaxy.reduce(
    (sum, sys) => sum + sys.planets.filter((p) => p.owner === 'player').length,
    0,
  );

  const modeLabel: Record<SpaceGameMode, string> = {
    spaceport: 'Космодром столицы',
    ship_builder: 'Ангар · Редактор корабля',
    planet_flight: 'Орбита и терраформинг',
    galaxy: 'Звёздная карта',
  };

  const toggleMute = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const next = !muted;
    spaceAudio.setMuted(next);
    setMuted(next);
  };

  return (
    <>
      {/* Верхняя левая панель игрока (в духе скриншота 1 Игры 2) */}
      <div className="pointer-events-none fixed left-4 top-3.5 z-30 flex items-center gap-2.5">
        <div className="pointer-events-auto hud-panel rounded-2xl px-3.5 py-2 flex items-center gap-3.5">
          {/* Значок вида в цветах существа */}
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/25 shrink-0"
            style={{
              backgroundColor: save.appearance.primaryColor || '#E87A30',
              boxShadow: `inset 0 -3px 0 ${save.appearance.secondaryColor || '#F5C242'}`,
            }}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
              <path
                d="M12 2L15.5 9.5L22 12L15.5 14.5L12 22L8.5 14.5L2 12L8.5 9.5L12 2Z"
                fill="#0D1B24"
                fillOpacity="0.82"
              />
            </svg>
          </div>

          <div className="min-w-[164px] space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-display font-bold text-[#EAF4FA] truncate max-w-[128px]">
                {save.species}
              </span>
              <span
                data-testid="hud-ship-level"
                className="hud-num text-[11px] font-bold text-[#48BFE3] whitespace-nowrap"
                title={`Капитан Ур.${save.heroLevel} · Бюджет сборки: ${getShipBuildBudget(save.shipLevel, save.shipBuildBonusPoints)} очк.`}
              >
                Корабль Ур.{save.shipLevel}
              </span>
            </div>

            {/* Щит/корпус и энергия */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="h-1.5 rounded-full bg-[#0E1924] overflow-hidden">
                  <div
                    className="h-full bg-[#54B878] transition-all"
                    style={{ width: `${hullPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9px] text-[#8FAEC4] mt-0.5 hud-num">
                  <span>ЩИТ</span>
                  <span>
                    {Math.round(save.shipHullHp)}/{shipStats.shield}
                  </span>
                </div>
              </div>
              <div>
                <div className="h-1.5 rounded-full bg-[#0E1924] overflow-hidden">
                  <div
                    className="h-full bg-[#F5C242] transition-all"
                    style={{ width: `${energyPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9px] text-[#8FAEC4] mt-0.5 hud-num">
                  <span>ЭН.</span>
                  <span>
                    {Math.round(save.shipEnergy)}/{shipStats.maxEnergy}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="hidden md:block border-l border-[#48BFE3]/25 pl-3">
            <div className="text-[11px] font-display font-semibold text-[#8ECAE6] whitespace-nowrap">
              {modeLabel[mode]}
            </div>
            <div className="text-[10px] text-[#7E9CB2] whitespace-nowrap">
              Сборка: {getShipBuildBudget(save.shipLevel, save.shipBuildBonusPoints)} очк. · Отряд:{' '}
              {save.squad.length} · Планет: {ownedPlanetsCount}
            </div>
          </div>
        </div>
      </div>

      {/* Верхняя правая группа: золотой счётчик кредитов + круглые иконки (строго по скриншотам 1 и 3!) */}
      <div className="pointer-events-none fixed right-4 top-3.5 z-30 flex items-center gap-2">
        <div
          className="pointer-events-auto hud-panel rounded-full px-3.5 py-1.5 flex items-center gap-2"
          title="Космо-кредиты империи"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
            <polygon
              points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9"
              fill="#F5C242"
              stroke="#0B141D"
              strokeWidth="1.2"
            />
          </svg>
          <span
            data-testid="credits-counter"
            className="hud-num font-extrabold text-sm text-[#F5C242]"
          >
            {save.credits}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            title="Отряд десанта и трюм"
            aria-label="Отряд десанта и трюм"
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
            title={canFlySpace ? 'Звёздная карта галактики' : 'Постройте космодром (3/3), чтобы открыть галактику'}
            aria-label="Звёздная карта галактики"
            disabled={!canFlySpace}
            onClick={(e) => {
              e.currentTarget.blur();
              spaceAudio.playClick();
              onChangeMode(mode === 'galaxy' ? 'planet_flight' : 'galaxy');
            }}
            className={`w-9 h-9 rounded-full hud-panel flex items-center justify-center transition-colors ${
              !canFlySpace
                ? 'opacity-45 cursor-not-allowed text-[#7D97AB]'
                : mode === 'galaxy'
                  ? 'border-[#F5C242] text-[#F5C242] cursor-pointer'
                  : 'text-[#CFE4F2] hover:border-[#F5C242] hover:text-[#F5C242] cursor-pointer'
            }`}
          >
            <Globe className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            title={canFlySpace ? 'Редактор корабля' : 'Доступно после 3-го этапа космодрома'}
            aria-label="Редактор корабля"
            disabled={!canFlySpace}
            onClick={(e) => {
              e.currentTarget.blur();
              spaceAudio.playClick();
              onChangeMode(mode === 'ship_builder' ? 'planet_flight' : 'ship_builder');
            }}
            className={`w-9 h-9 rounded-full hud-panel flex items-center justify-center transition-colors ${
              !canFlySpace
                ? 'opacity-45 cursor-not-allowed text-[#7D97AB]'
                : mode === 'ship_builder'
                  ? 'border-[#F5C242] text-[#F5C242] cursor-pointer'
                  : 'text-[#CFE4F2] hover:border-[#F5C242] hover:text-[#F5C242] cursor-pointer'
            }`}
          >
            <Wrench className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            title="Космодром родной планеты"
            aria-label="Космодром родной планеты"
            onClick={(e) => {
              e.currentTarget.blur();
              spaceAudio.playClick();
              onChangeMode('spaceport');
            }}
            className={`w-9 h-9 rounded-full hud-panel flex items-center justify-center transition-colors cursor-pointer ${
              mode === 'spaceport'
                ? 'border-[#F5C242] text-[#F5C242]'
                : 'text-[#CFE4F2] hover:border-[#F5C242] hover:text-[#F5C242]'
            }`}
          >
            <Home className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            title={muted ? 'Включить звук' : 'Выключить звук'}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            onClick={toggleMute}
            className="w-9 h-9 rounded-full hud-panel hover:border-[#F5C242] flex items-center justify-center text-[#CFE4F2] hover:text-[#F5C242] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            title="Меню и пауза [Esc]"
            aria-label="Меню и пауза"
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

      {/* Аккуратная свёрнутая кнопка Dev в углу (по ТЗ) */}
      <div className="fixed left-4 bottom-4 z-30">
        {showDevMenu && (
          <div className="mb-2 hud-panel-solid rounded-xl p-2.5 w-[238px] space-y-1.5">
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
              +5000 кредитов
            </button>
            <button
              type="button"
              onClick={() => {
                onDevCompleteSpaceport();
                setShowDevMenu(false);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#1A2D3D] hover:bg-[#243E54] text-xs font-medium text-[#54B878] cursor-pointer"
            >
              Построить космодром сразу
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
              +1 Ур. корабля (+200 очк. сборки)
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
          onClick={() => setShowDevMenu((v) => !v)}
          aria-expanded={showDevMenu}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#13212E]/90 hover:bg-[#1E3345] border border-[#48BFE3]/40 text-[11px] font-display font-semibold text-[#8ECAE6] cursor-pointer"
        >
          <Terminal className="w-3 h-3" />
          <span>Dev</span>
        </button>
      </div>

      {/* Уведомление-тост (в стиле уведомлений Игры 2) */}
      {toast && (
        <div className="pointer-events-none fixed top-[70px] left-1/2 -translate-x-1/2 z-40 px-4">
          <div className="hud-panel-solid rounded-full px-4 py-1.5 text-xs font-medium text-[#EAF4FA] text-center shadow-lg max-w-[90vw]">
            {toast}
          </div>
        </div>
      )}

      {/* МОДАЛКА ОТРЯДА, ТРЮМА И КАПИТАНА (по скриншоту 2!) */}
      {showSquadModal && (
        <div
          className="fixed inset-0 z-50 bg-[#050C12]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Отряд десанта и империя"
        >
          <div className="hud-panel-solid rounded-2xl w-full max-w-2xl max-h-[84vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#48BFE3]/30">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#F5C242]" />
                <h2 className="font-display font-bold text-lg text-[#EAF4FA]">
                  Флагман «{save.species}»
                </h2>
                <span className="text-xs text-[#48BFE3] font-semibold">Эп. 3 · Космос</span>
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

            {/* 3 вкладки как на скриншоте 2 */}
            <div className="grid grid-cols-3 gap-2 px-5 pt-3.5">
              {(
                [
                  { id: 'squad', label: `Отряд (${save.squad.length}/${shipStats.maxSquadSize})` },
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
                          <span className="hud-num text-[#54B878] font-semibold">
                            {unit.maxHp}
                          </span>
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
                    <div className="text-xs font-display font-semibold text-[#8ECAE6] mb-2 flex items-center gap-1.5">
                      <Package className="w-4 h-4" />
                      <span>Био-образцы в трюме (для высадки [6])</span>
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
                      {save.cargo.length === 0 && (
                        <div className="text-xs text-[#8DAAC0] col-span-2 py-4 text-center">
                          Трюм пуст. Используйте Луч захвата [2] на орбите планеты.
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-display font-semibold text-[#F5C242] mb-2 flex items-center gap-1.5">
                      <Trophy className="w-4 h-4" />
                      <span>Коллекция реликвий ({save.relics.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {save.relics.map((rel, idx) => (
                        <span
                          key={`${rel}-${idx}`}
                          className="text-xs bg-[#1E2C36] border border-[#F5C242]/45 text-[#F5C242] px-3 py-1.5 rounded-xl font-medium"
                        >
                          {rel}
                        </span>
                      ))}
                    </div>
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
                        Уровень капитана {save.heroLevel} · Опыт {save.heroXp}/1000 · ДНК:{' '}
                        {save.dnaPoints}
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
                      <div className="text-[#8DAAC0]">Лидерство ({save.stats.leadership})</div>
                      <div className="font-display font-bold text-[#E87A30] mt-0.5">
                        Десант до {captainBonuses.maxSquadSize} бойцов
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА ИТОГОВ ВЫСАДКИ (при возврате по #result= или Dev-тесте) */}
      {missionResult && (
        <div
          className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Итоги наземной миссии"
        >
          <div className="hud-panel-solid rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#1D4B43] border border-[#54B878] flex items-center justify-center">
                <Trophy className="w-6 h-6 text-[#F5C242]" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#54B878] uppercase tracking-wide">
                  {missionResult.result.status === 'victory'
                    ? 'Победа в наземной миссии!'
                    : missionResult.result.status === 'evacuated'
                      ? 'Эвакуация завершена'
                      : 'Отступление на орбиту'}
                </div>
                <h2 className="font-display font-bold text-xl text-[#EAF4FA]">
                  {missionResult.planetName}
                </h2>
              </div>
            </div>

            {missionResult.result.planetConquered && (
              <div className="rounded-xl bg-[#193B2F] border border-[#54B878]/60 px-3.5 py-2.5 text-xs font-semibold text-[#89F0B0] flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Планета покорена и присоединена к вашей космической империи!</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#111E2A] rounded-xl p-2.5">
                <div className="text-[11px] text-[#8DAAC0]">Кредиты</div>
                <div className="hud-num font-extrabold text-base text-[#F5C242]">
                  +{missionResult.result.creditsLoot}
                </div>
              </div>
              <div className="bg-[#111E2A] rounded-xl p-2.5">
                <div className="text-[11px] text-[#8DAAC0]">Опыт</div>
                <div className="hud-num font-extrabold text-base text-[#48BFE3]">
                  +{missionResult.result.xpGained}
                </div>
              </div>
              <div className="bg-[#111E2A] rounded-xl p-2.5">
                <div className="text-[11px] text-[#8DAAC0]">ДНК</div>
                <div className="hud-num font-extrabold text-base text-[#54B878]">
                  +{missionResult.result.dnaLoot}
                </div>
              </div>
            </div>

            {(missionResult.result.relics.length > 0 ||
              missionResult.result.capturedCreatures.length > 0) && (
              <div className="text-xs text-[#A8C2D6] space-y-1 bg-[#111E2A] rounded-xl p-3">
                {missionResult.result.relics.length > 0 && (
                  <div>
                    <span className="text-[#F5C242] font-semibold">Реликвии: </span>
                    {missionResult.result.relics.join(', ')}
                  </div>
                )}
                {missionResult.result.capturedCreatures.length > 0 && (
                  <div>
                    <span className="text-[#54B878] font-semibold">В трюме: </span>
                    {missionResult.result.capturedCreatures.join(', ')}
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
      )}

      {/* МЕНЮ ПАУЗЫ (со ссылкой «← Родная планета (Этап 2)») */}
      {paused && (
        <div
          className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Меню паузы"
        >
          <div className="hud-panel-solid rounded-2xl w-full max-w-sm p-6 space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#48BFE3]/25 pb-3">
              <h2 className="font-display font-bold text-xl text-[#EAF4FA]">Пауза</h2>
              <button
                type="button"
                aria-label="Закрыть паузу"
                onClick={onTogglePause}
                className="p-1 text-[#8DAAC0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onTogglePause}
              className="w-full py-2.5 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] border border-[#F5C242] text-white font-display font-bold text-sm cursor-pointer"
            >
              Продолжить полёт
            </button>

            <a
              href={STAGE2_URL}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#1A3042] hover:bg-[#23415A] border border-[#48BFE3]/50 text-[#EAF4FA] font-display font-semibold text-sm"
            >
              <span>← Родная планета (Этап 2)</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#48BFE3]" />
            </a>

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
              WASD — полёт · Колесо / Q,E — высота · 1–7 — инструменты · Пробел/Клик — применить · Esc — пауза
            </p>
          </div>
        </div>
      )}
    </>
  );
};
