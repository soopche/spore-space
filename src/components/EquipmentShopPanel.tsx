import React from 'react';
import { Flame, Crosshair, Building2, Zap, CheckCircle2, ShoppingBag } from 'lucide-react';
import {
  BOOSTER_LEVELS,
  EconomyCost,
  LASER_LEVELS,
  RESOURCE_META,
  RESOURCE_TYPES,
  ResourceBag,
  SHOP_CONSUMABLES,
  ShipTechLevels,
  SpaceInventory,
  canAffordCost,
} from '../core/spaceEconomy';
import { spaceAudio } from '../core/audioEngine';

interface EquipmentShopPanelProps {
  money: number;
  resources: ResourceBag;
  inventory: SpaceInventory;
  tech: ShipTechLevels;
  onBuyConsumable: (id: 'terra_pack' | 'colony_kit') => void;
  onUpgradeLaser: () => void;
  onUpgradeBooster: () => void;
  compact?: boolean;
}

function PriceRow({
  cost,
  money,
  resources,
}: {
  cost: EconomyCost;
  money: number;
  resources: ResourceBag;
}) {
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      <span
        className={`hud-num text-[10px] font-bold px-1.5 py-0.5 rounded border ${
          money >= cost.money
            ? 'bg-[#252112] border-[#F5C242]/50 text-[#F5C242]'
            : 'bg-[#2E191B] border-[#F05D5E]/60 text-[#FF8D8E]'
        }`}
      >
        {cost.money} Д.
      </span>
      {RESOURCE_TYPES.map((rk) => {
        const req = cost.resources[rk] || 0;
        if (req <= 0) return null;
        const meta = RESOURCE_META[rk];
        const enough = (resources[rk] || 0) >= req;
        return (
          <span
            key={rk}
            className="hud-num text-[10px] font-semibold px-1.5 py-0.5 rounded border"
            style={{
              backgroundColor: enough ? meta.bgColor : 'rgba(120, 32, 32, 0.35)',
              borderColor: enough ? `${meta.color}88` : '#F05D5E',
              color: enough ? meta.color : '#FF9496',
            }}
          >
            {meta.shortName} {req}
          </span>
        );
      })}
    </div>
  );
}

export const EquipmentShopPanel: React.FC<EquipmentShopPanelProps> = ({
  money,
  resources,
  inventory,
  tech,
  onBuyConsumable,
  onUpgradeLaser,
  onUpgradeBooster,
  compact = false,
}) => {
  const curLaser = LASER_LEVELS[tech.laserLevel] ?? LASER_LEVELS[1];
  const nextLaser = tech.laserLevel < 5 ? LASER_LEVELS[tech.laserLevel + 1] : null;
  const canBuyLaser = nextLaser?.upgradeCost ? canAffordCost(money, resources, nextLaser.upgradeCost) : false;

  const curBooster = BOOSTER_LEVELS[tech.boosterLevel] ?? BOOSTER_LEVELS[1];
  const nextBooster = tech.boosterLevel < 5 ? BOOSTER_LEVELS[tech.boosterLevel + 1] : null;
  const canBuyBooster = nextBooster?.upgradeCost
    ? canAffordCost(money, resources, nextBooster.upgradeCost)
    : false;

  return (
    <div data-testid="equipment-shop-panel" className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
      {/* Расходники и постройки */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-display font-bold uppercase tracking-wide text-[#8ECAE6] flex items-center gap-1.5">
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Снаряжение и Строения</span>
        </div>

        {SHOP_CONSUMABLES.map((item) => {
          const affordable = canAffordCost(money, resources, item.cost);
          const ownedCount =
            item.id === 'terra_pack' ? inventory.terraCharges : inventory.colonyKits;
          const Icon = item.id === 'terra_pack' ? Zap : Building2;
          return (
            <div
              key={item.id}
              className="rounded-xl bg-[#122230] border border-[#48BFE3]/25 p-2.5 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-[#48BFE3] shrink-0" />
                    <span className="font-display font-bold text-xs text-[#EAF4FA]">
                      {item.name}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#8DAAC0] mt-0.5 leading-snug">{item.desc}</p>
                </div>
                <span className="hud-num text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#0E1B26] text-[#54B878] border border-[#54B878]/40 shrink-0">
                  Есть: {ownedCount}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <PriceRow cost={item.cost} money={money} resources={resources} />
                <button
                  type="button"
                  data-testid={`buy-${item.id}`}
                  disabled={!affordable}
                  onClick={() => {
                    spaceAudio.playBuildStage();
                    onBuyConsumable(item.id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
                >
                  Купить
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Технологии корабля: Усиленные лазеры и Усиленные ускорители (Ур. 1..5) */}
      <div className="space-y-2">
        <div className="text-[11px] font-display font-bold uppercase tracking-wide text-[#F5C242]">
          Боевые и лётные модули (Ур. 1–5)
        </div>

        {/* Лазеры */}
        <div className="rounded-xl bg-[#122230] border border-[#E87A30]/35 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Crosshair className="w-4 h-4 shrink-0" style={{ color: curLaser.beamColor }} />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curLaser.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  Урон ×{curLaser.damageMult.toFixed(2)} · Темп {(1 / curLaser.fireCooldown).toFixed(1)}/с · Дальн. {curLaser.range}
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#2A1C16] text-[#F5C242] border border-[#E87A30]/50 shrink-0">
              Ур.{tech.laserLevel}/5
            </span>
          </div>

          {nextLaser && nextLaser.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  След.: {nextLaser.name} (×{nextLaser.damageMult.toFixed(2)})
                </div>
                <PriceRow cost={nextLaser.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-laser-btn"
                disabled={!canBuyLaser}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeLaser();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Улучшить
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный уровень лазеров!</span>
            </div>
          )}
        </div>

        {/* Ускорители (Форсаж Shift) */}
        <div className="rounded-xl bg-[#122230] border border-[#48BFE3]/35 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Flame className="w-4 h-4 shrink-0" style={{ color: curBooster.trailColor }} />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curBooster.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  Форсаж ×{curBooster.boostSpeedMult.toFixed(2)} · Запас {curBooster.maxBoostEnergy} · Манёвр ×{curBooster.maneuverMult.toFixed(2)}
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#12293A] text-[#48BFE3] border border-[#48BFE3]/50 shrink-0">
              Ур.{tech.boosterLevel}/5
            </span>
          </div>

          {nextBooster && nextBooster.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  След.: {nextBooster.name} (×{nextBooster.boostSpeedMult.toFixed(2)})
                </div>
                <PriceRow cost={nextBooster.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-booster-btn"
                disabled={!canBuyBooster}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeBooster();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#48BFE3] hover:bg-[#62CEEE] disabled:bg-[#233443] disabled:text-[#7D97AB] text-[#0B1722] font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Улучшить
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный уровень ускорителей!</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
