import React, { useState } from 'react';
import {
  Handshake,
  ShieldAlert,
  Swords,
  Wrench,
  Coins,
  X,
  Radio,
  Fuel,
} from 'lucide-react';
import { StarSystemData } from '../core/spaceContract';
import {
  EconomyCost,
  RESOURCE_DOT_COLORS,
  RESOURCE_META,
  RESOURCE_TYPES,
  ResourceBag,
  ResourceType,
  canAffordCost,
  getRefuelCost,
} from '../core/spaceEconomy';
import {
  FACTION_CATALOG,
  FactionRelationsMap,
  SPACE_FACTION_IDS,
  SpaceFactionId,
  getFactionPlanetCount,
  getFactionSystemCount,
  getRelationColor,
  getRelationLabel,
} from '../core/spaceFactions';
import { spaceAudio } from '../core/audioEngine';
import { ResourceLegendBar } from './EquipmentShopPanel';

interface DiplomacyModalProps {
  initialFactionId?: SpaceFactionId | null;
  galaxy: StarSystemData[];
  factionRelations: FactionRelationsMap;
  money: number;
  resources: ResourceBag;
  fuelCurrent: number;
  fuelMax: number;
  needsRepair: boolean;
  onMakeAlliance: (factionId: SpaceFactionId) => void;
  onPayTruce: (factionId: SpaceFactionId) => void;
  onDeclareWar: (factionId: SpaceFactionId) => void;
  onSellResource: (factionId: SpaceFactionId, resourceType: ResourceType, amount: number) => void;
  onFreeRepair: (factionId: SpaceFactionId) => void;
  onRefuelAtFaction: (factionId: SpaceFactionId) => void;
  onClose: () => void;
}

function CostBadges({
  cost,
  money,
  resources,
}: {
  cost: EconomyCost;
  money: number;
  resources: ResourceBag;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={`hud-num text-[11px] font-bold px-2 py-0.5 rounded-md border ${
          money >= cost.money
            ? 'bg-[#262313] border-[#F5C242]/50 text-[#F5C242]'
            : 'bg-[#2E191B] border-[#F05D5E]/60 text-[#FF8D8E]'
        }`}
      >
        ✦ {cost.money}
      </span>
      {RESOURCE_TYPES.map((rk) => {
        const req = cost.resources[rk] || 0;
        if (req <= 0) return null;
        const meta = RESOURCE_META[rk];
        const dotColor = RESOURCE_DOT_COLORS[rk];
        const enough = (resources[rk] || 0) >= req;
        return (
          <span
            key={rk}
            title={`${meta.name}: ${resources[rk] || 0}/${req}`}
            className="inline-flex items-center gap-1 hud-num text-[11px] font-bold px-2 py-0.5 rounded-md border"
            style={{
              backgroundColor: enough ? meta.bgColor : 'rgba(127, 29, 29, 0.36)',
              borderColor: enough ? `${dotColor}88` : '#EF4444',
              color: enough ? '#EAF4FA' : '#FCA5A5',
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: dotColor }}
            />
            {req}
          </span>
        );
      })}
    </div>
  );
}

export const DiplomacyModal: React.FC<DiplomacyModalProps> = ({
  initialFactionId,
  galaxy,
  factionRelations,
  money,
  resources,
  fuelCurrent,
  fuelMax,
  needsRepair,
  onMakeAlliance,
  onPayTruce,
  onDeclareWar,
  onSellResource,
  onFreeRepair,
  onRefuelAtFaction,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<SpaceFactionId>(
    initialFactionId && FACTION_CATALOG[initialFactionId] ? initialFactionId : 'kron',
  );

  const race = FACTION_CATALOG[selectedId];
  const relation = factionRelations[selectedId] ?? 'neutral';
  const relColor = getRelationColor(relation);
  const sysCount = getFactionSystemCount(galaxy, selectedId);
  const planetCount = getFactionPlanetCount(galaxy, selectedId);

  const canAffordAlliance = canAffordCost(money, resources, race.allianceCost);
  const canAffordTruce = canAffordCost(money, resources, race.truceCost);
  const missingFuel = Math.max(0, Math.ceil(fuelMax - fuelCurrent));
  const refuelCost = getRefuelCost(missingFuel, relation);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Дипломатия"
    >
      <div
        data-testid="diplomacy-modal"
        className="hud-panel-solid rounded-2xl w-full max-w-3xl max-h-[84vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#48BFE3]/30">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#48BFE3]" />
            <h2 className="font-display font-bold text-base text-[#EAF4FA]">Дипломатия</h2>
          </div>
          <button
            type="button"
            aria-label="Закрыть дипломатию"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#22384B] text-[#A9C2D4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-[215px_1fr] overflow-hidden">
          {/* Левый список 6 космических рас */}
          <div className="border-b md:border-b-0 md:border-r border-[#48BFE3]/25 p-2.5 space-y-1.5 overflow-y-auto bg-[#0F1B26]/70">
            {SPACE_FACTION_IDS.map((fid) => {
              const def = FACTION_CATALOG[fid];
              const rel = factionRelations[fid] ?? 'neutral';
              const active = fid === selectedId;
              const sc = getFactionSystemCount(galaxy, fid);
              return (
                <button
                  key={fid}
                  type="button"
                  data-testid={`diplomacy-race-${fid}`}
                  onClick={() => {
                    spaceAudio.playClick();
                    setSelectedId(fid);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1D3549] border-[#F5C242]'
                      : 'bg-[#13222F] border-transparent hover:border-[#48BFE3]/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                        style={{ backgroundColor: def.color }}
                      />
                      <span className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                        {def.name}
                      </span>
                    </div>
                    <span className="hud-num text-[10px] text-[#8FAEC4] shrink-0">{sc} с.</span>
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[10px]">
                    <span className="font-semibold" style={{ color: getRelationColor(rel) }}>
                      {getRelationLabel(rel)}
                    </span>
                    <span className="hud-num text-[#F5C242]">×{def.tradeMultiplier.toFixed(2)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Правая панель переговоров и торговли */}
          <div className="p-4 overflow-y-auto space-y-3">
            {/* Карточка расы */}
            <div className="rounded-xl bg-[#11202D] border border-[#48BFE3]/30 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/30 shrink-0"
                  style={{
                    backgroundColor: race.color,
                    boxShadow: `inset 0 -3px 0 ${race.secondaryColor}`,
                  }}
                >
                  <span className="font-display font-extrabold text-xs text-[#0A131C]">
                    {race.shortName.slice(0, 2).toUpperCase()}
                  </span>
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-bold text-sm text-[#EAF4FA] truncate">
                    {race.name}
                  </h3>
                  <div className="flex items-center gap-2.5 text-[11px] text-[#8DAAC0] hud-num">
                    <span>Систем: <strong className="text-[#EAF4FA]">{sysCount}</strong></span>
                    <span>Планет: <strong className="text-[#EAF4FA]">{planetCount}</strong></span>
                    <span>Торг <strong className="text-[#F5C242]">×{race.tradeMultiplier.toFixed(2)}</strong></span>
                  </div>
                </div>
              </div>
              <span
                data-testid="diplomacy-status-badge"
                className="px-2.5 py-1 rounded-lg text-xs font-display font-bold border shrink-0"
                style={{
                  color: relColor,
                  borderColor: `${relColor}77`,
                  backgroundColor: `${relColor}1E`,
                }}
              >
                {getRelationLabel(relation)}
              </span>
            </div>

            {/* Дипломатические решения */}
            {relation === 'war' && (
              <div className="rounded-xl bg-[#27181B] border border-[#F05D5E]/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="flex items-center gap-1.5 text-xs font-display font-bold text-[#FF8D8E]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Война · флот враждебен</span>
                  </span>
                  <CostBadges cost={race.truceCost} money={money} resources={resources} />
                </div>
                <button
                  type="button"
                  data-testid="diplomacy-truce-btn"
                  disabled={!canAffordTruce}
                  onClick={() => {
                    spaceAudio.playBuildStage();
                    onPayTruce(selectedId);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#2A2628] disabled:text-[#7D8C99] border border-[#F5C242]/80 disabled:border-transparent text-white font-display font-bold text-xs cursor-pointer"
                >
                  <Handshake className="w-4 h-4" />
                  <span>Заключить перемирие</span>
                </button>
              </div>
            )}

            {relation === 'neutral' && (
              <div className="rounded-xl bg-[#122331] border border-[#54B878]/45 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-display font-semibold text-[#89F0B0]">
                    Союз · бесплатный ремонт и скидка топлива
                  </span>
                  <CostBadges cost={race.allianceCost} money={money} resources={resources} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="diplomacy-alliance-btn"
                    disabled={!canAffordAlliance}
                    onClick={() => {
                      spaceAudio.playVictory();
                      onMakeAlliance(selectedId);
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#276B4B] hover:bg-[#31855E] disabled:bg-[#1D2D38] disabled:text-[#6E889B] border border-[#54B878]/80 disabled:border-transparent text-white font-display font-bold text-xs cursor-pointer"
                  >
                    <Handshake className="w-4 h-4" />
                    <span>Союз</span>
                  </button>

                  <button
                    type="button"
                    data-testid="diplomacy-war-btn"
                    onClick={() => {
                      spaceAudio.playLaser();
                      onDeclareWar(selectedId);
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#2F1B1E] hover:bg-[#47242A] border border-[#F05D5E]/60 text-[#FF8F91] font-display font-bold text-xs cursor-pointer"
                  >
                    <Swords className="w-4 h-4" />
                    <span>Война</span>
                  </button>
                </div>
              </div>
            )}

            {relation === 'allied' && (
              <div className="rounded-xl bg-[#152E28] border border-[#54B878]/60 p-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    spaceAudio.playBuildStage();
                    onFreeRepair(selectedId);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#276B4B] hover:bg-[#31855E] border border-[#54B878] text-white font-display font-bold text-xs cursor-pointer"
                >
                  <Wrench className="w-4 h-4" />
                  <span>{needsRepair ? 'Ремонт 100%' : 'Корпус 100%'}</span>
                </button>

                <button
                  type="button"
                  data-testid="diplomacy-war-btn"
                  onClick={() => {
                    spaceAudio.playLaser();
                    onDeclareWar(selectedId);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#2F1B1E] hover:bg-[#47242A] border border-[#F05D5E]/60 text-[#FF8F91] font-display font-bold text-xs cursor-pointer"
                >
                  <Swords className="w-4 h-4" />
                  <span>Разорвать союз</span>
                </button>
              </div>
            )}

            {/* Орбитальная дозаправка */}
            {relation !== 'war' && refuelCost !== null && (
              <div className="rounded-xl bg-[#112331] border border-[#48BFE3]/40 px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <Fuel className="w-4 h-4 text-[#7CE2FF] shrink-0" />
                  <span className="hud-num font-bold text-[#EAF4FA]">
                    {Math.round(fuelCurrent)} / {fuelMax}
                  </span>
                  {missingFuel > 0 && (
                    <span className="hud-num text-[11px] text-[#8DAAC0]">(+{missingFuel})</span>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="diplomacy-refuel-btn"
                  disabled={missingFuel <= 0 || money < refuelCost}
                  onClick={() => {
                    spaceAudio.playBuildStage();
                    onRefuelAtFaction(selectedId);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#48BFE3] hover:bg-[#66CEEE] disabled:bg-[#223442] disabled:text-[#6E889B] text-[#091520] font-display font-bold text-xs whitespace-nowrap cursor-pointer"
                >
                  {missingFuel <= 0 ? 'Бак полный' : `Заправка · ✦ ${refuelCost}`}
                </button>
              </div>
            )}

            {/* Торговля: продажа 4 ресурсов */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-display font-bold uppercase tracking-wide text-[#F5C242] flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5" />
                  <span>Скупка ресурсов</span>
                </span>
                {relation === 'war' && (
                  <span className="text-[11px] text-[#FF8D8E]">Закрыто (война)</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {RESOURCE_TYPES.map((rk) => {
                  const meta = RESOURCE_META[rk];
                  const owned = resources[rk] || 0;
                  const unitPrice = Math.round(meta.sellPrice * race.tradeMultiplier);
                  const canTrade = relation !== 'war' && owned >= 1;
                  const canTrade5 = relation !== 'war' && owned >= 5;
                  return (
                    <div
                      key={rk}
                      title={meta.name}
                      className="rounded-xl bg-[#11202D] border border-[#48BFE3]/25 px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: RESOURCE_DOT_COLORS[rk] }}
                          />
                          <span className="text-xs font-display font-bold text-[#EAF4FA] truncate">
                            {meta.shortName}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#8DAAC0] hud-num mt-0.5">
                          <strong className="text-[#EAF4FA]">{owned}</strong> ·{' '}
                          <span className="text-[#F5C242]">✦ {unitPrice}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={!canTrade}
                          onClick={() => {
                            spaceAudio.playClick();
                            onSellResource(selectedId, rk, 1);
                          }}
                          className="px-2 py-1 rounded-lg bg-[#1A3346] hover:bg-[#244761] disabled:opacity-35 text-[11px] font-bold text-[#F5C242] cursor-pointer"
                        >
                          −1
                        </button>
                        <button
                          type="button"
                          disabled={!canTrade5}
                          onClick={() => {
                            spaceAudio.playClick();
                            onSellResource(selectedId, rk, 5);
                          }}
                          className="px-2 py-1 rounded-lg bg-[#2A2616] hover:bg-[#3B351E] disabled:opacity-35 border border-[#F5C242]/45 text-[11px] font-bold text-[#F5C242] cursor-pointer"
                        >
                          −5
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Тонкая строка-легенда валюты и 4 ресурсов */}
        <div className="px-4 py-2 border-t border-[#48BFE3]/25 bg-[#0C1722]/90">
          <ResourceLegendBar testId="diplomacy-resource-legend" />
        </div>
      </div>
    </div>
  );
};
