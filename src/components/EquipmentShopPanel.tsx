import React, { useState } from 'react';
import {
  Flame,
  Crosshair,
  Building2,
  CheckCircle2,
  Fuel,
  Rocket,
  Thermometer,
  Wind,
  Users,
  Utensils,
} from 'lucide-react';
import {
  ATMO_GUN_LEVELS,
  BOOSTER_LEVELS,
  CREW_BAY_LEVELS,
  EconomyCost,
  FOOD_BAY_LEVELS,
  FUEL_TANK_LEVELS,
  LASER_LEVELS,
  MISSILE_LEVELS,
  RESOURCE_DOT_COLORS,
  RESOURCE_META,
  RESOURCE_TYPES,
  ResourceBag,
  SHOP_CONSUMABLES,
  ShipTechLevels,
  ShopConsumableId,
  SpaceInventory,
  THERMO_GUN_LEVELS,
  canAffordCost,
  getEffectiveCrewCapacity,
  getShipFoodCharges,
} from '../core/spaceEconomy';
import { spaceAudio } from '../core/audioEngine';

export type EquipmentShopTab = 'consumables' | 'combat' | 'bays' | 'terraform';

interface EquipmentShopPanelProps {
  money: number;
  resources: ResourceBag;
  inventory: SpaceInventory;
  tech: ShipTechLevels;
  isCoopActive?: boolean;
  onBuyConsumable: (id: ShopConsumableId) => void;
  onUpgradeLaser: () => void;
  onUpgradeBooster: () => void;
  onUpgradeFuelTank: () => void;
  onUpgradeMissile: () => void;
  onUpgradeThermoGun: () => void;
  onUpgradeAtmoGun: () => void;
  onUpgradeCrewBay: () => void;
  onUpgradeFoodBay: () => void;
  compact?: boolean;
}

const SHOP_TABS: Array<{ id: EquipmentShopTab; icon: string; label: string }> = [
  { id: 'consumables', icon: '⚡', label: 'Расходники' },
  { id: 'combat', icon: '🔫', label: 'Бой и Ход' },
  { id: 'bays', icon: '📦', label: 'Отсеки и Баки' },
  { id: 'terraform', icon: '🌍', label: 'Терраформинг' },
];

export function ResourceLegendBar({ testId }: { testId?: string }) {
  return (
    <div
      data-testid={testId}
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-1.5 rounded-xl bg-[#0B1620] border border-[#48BFE3]/20 text-[11px] text-[#9AB6CA]"
    >
      <span className="inline-flex items-center gap-1 font-display font-semibold text-[#F5C242]">
        <span>✦</span>
        <span>Деньги</span>
      </span>
      {RESOURCE_TYPES.map((rk) => {
        const meta = RESOURCE_META[rk];
        return (
          <React.Fragment key={rk}>
            <span className="text-[#48BFE3]/35" aria-hidden="true">
              •
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#CFE4F2]">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: RESOURCE_DOT_COLORS[rk] }}
                aria-hidden="true"
              />
              <span>{meta.shortName}</span>
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
}

function CompactPriceRow({
  cost,
  money,
  resources,
}: {
  cost: EconomyCost;
  money: number;
  resources: ResourceBag;
}) {
  const enoughMoney = money >= cost.money;
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span
        title="Космические Деньги"
        className={`hud-num inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-full border ${
          enoughMoney
            ? 'bg-[#252112] border-[#F5C242]/50 text-[#F5C242]'
            : 'bg-[#2E191B] border-[#EF4444]/65 text-[#FCA5A5]'
        }`}
      >
        <span>✦</span>
        <span>{cost.money}</span>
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
            className="hud-num inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-full border"
            style={{
              backgroundColor: enough ? meta.bgColor : 'rgba(127, 29, 29, 0.36)',
              borderColor: enough ? `${dotColor}88` : '#EF4444',
              color: enough ? '#EAF4FA' : '#FCA5A5',
            }}
          >
            {/* Цвет кружочка ВСЕГДА жёстко закреплён за ресурсом */}
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: dotColor }}
              aria-hidden="true"
            />
            <span>{req}</span>
          </span>
        );
      })}
    </div>
  );
}

interface UpgradeCardProps {
  testId?: string;
  btnTestId: string;
  icon: React.ReactNode;
  accent: string;
  title: string;
  subtitle: string;
  levelBadge: string;
  transitionText: string;
  cost: EconomyCost | null;
  canAfford: boolean;
  actionLabel: string;
  maxedLabel?: string;
  money: number;
  resources: ResourceBag;
  onAction: () => void;
}

function UpgradeCard({
  testId,
  btnTestId,
  icon,
  accent,
  title,
  subtitle,
  levelBadge,
  transitionText,
  cost,
  canAfford,
  actionLabel,
  maxedLabel = 'Максимум',
  money,
  resources,
  onAction,
}: UpgradeCardProps) {
  return (
    <div
      data-testid={testId}
      className="rounded-xl bg-[#122230] border border-[#48BFE3]/25 p-3 flex flex-col justify-between gap-2"
    >
      <div className="space-y-1.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `${accent}20`,
              borderColor: `${accent}55`,
              color: accent,
            }}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                {title}
              </span>
              <span
                className="hud-num text-[11px] font-extrabold px-1.5 py-0.5 rounded-md border shrink-0 whitespace-nowrap"
                style={{
                  backgroundColor: `${accent}1A`,
                  borderColor: `${accent}55`,
                  color: accent,
                }}
              >
                {levelBadge}
              </span>
            </div>
            <div className="hud-num text-xs font-bold text-[#CBE4F4] mt-0.5 truncate">
              {transitionText}
            </div>
          </div>
        </div>
        <p className="text-[12px] text-[#8FAEC4] leading-snug">{subtitle}</p>
      </div>

      {cost ? (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
          <CompactPriceRow cost={cost} money={money} resources={resources} />
          <button
            type="button"
            data-testid={btnTestId}
            disabled={!canAfford}
            onClick={() => {
              spaceAudio.playVictory();
              onAction();
            }}
            className="px-3 py-1.5 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 whitespace-nowrap cursor-pointer transition-colors"
          >
            {actionLabel}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 text-[11px] text-[#4ADE80] font-semibold pt-2 border-t border-white/10">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{maxedLabel}</span>
        </div>
      )}
    </div>
  );
}

interface MergedConsumableCardProps {
  testId: string;
  icon: React.ReactNode;
  accent: string;
  title: string;
  subtitle: string;
  ownedBadge: string;
  packs: Array<{ id: ShopConsumableId; btnLabel: string }>;
  money: number;
  resources: ResourceBag;
  onBuyConsumable: (id: ShopConsumableId) => void;
}

function MergedConsumableCard({
  testId,
  icon,
  accent,
  title,
  subtitle,
  ownedBadge,
  packs,
  money,
  resources,
  onBuyConsumable,
}: MergedConsumableCardProps) {
  return (
    <div
      data-testid={testId}
      className="rounded-xl bg-[#122230] border border-[#48BFE3]/25 p-3 flex flex-col justify-between gap-2"
    >
      <div className="space-y-1.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `${accent}22`,
              borderColor: `${accent}55`,
              color: accent,
            }}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                {title}
              </span>
              <span className="hud-num text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[#0E1B26] text-[#4ADE80] border border-[#4ADE80]/40 shrink-0 whitespace-nowrap">
                {ownedBadge}
              </span>
            </div>
            <p className="text-[12px] text-[#8FAEC4] leading-snug mt-0.5">{subtitle}</p>
          </div>
        </div>
      </div>

      <div className="space-y-1.5 pt-2 border-t border-white/10">
        {packs.map((pack) => {
          const def = SHOP_CONSUMABLES.find((c) => c.id === pack.id);
          if (!def) return null;
          const affordable = canAffordCost(money, resources, def.cost);
          return (
            <div
              key={pack.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1A25] px-2 py-1.5 border border-white/5"
            >
              <CompactPriceRow cost={def.cost} money={money} resources={resources} />
              <button
                type="button"
                data-testid={`buy-${pack.id}`}
                disabled={!affordable}
                onClick={() => {
                  spaceAudio.playBuildStage();
                  onBuyConsumable(pack.id);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                {pack.btnLabel}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const EquipmentShopPanel: React.FC<EquipmentShopPanelProps> = ({
  money,
  resources,
  inventory,
  tech,
  isCoopActive = false,
  onBuyConsumable,
  onUpgradeLaser,
  onUpgradeBooster,
  onUpgradeFuelTank,
  onUpgradeMissile,
  onUpgradeThermoGun,
  onUpgradeAtmoGun,
  onUpgradeCrewBay,
  onUpgradeFoodBay,
  compact = false,
}) => {
  const [activeTab, setActiveTab] = useState<EquipmentShopTab>('consumables');

  const crewBayLvl = Math.max(1, Math.min(4, tech.crewBayLevel ?? 1));
  const crewCapacity = getEffectiveCrewCapacity(crewBayLvl, isCoopActive);
  const crewBayCoopCapped = isCoopActive && crewCapacity >= 3;
  const nextCrewBay = !crewBayCoopCapped && crewBayLvl < 4 ? CREW_BAY_LEVELS[crewBayLvl + 1] : null;
  const nextCrewCapacity = nextCrewBay
    ? getEffectiveCrewCapacity(nextCrewBay.level, isCoopActive)
    : crewCapacity;
  const maxCrewCapacity = isCoopActive ? 3 : 6;

  const foodBayLvl = Math.max(1, Math.min(3, tech.foodBayLevel ?? 1));
  const nextFoodBay = foodBayLvl < 3 ? FOOD_BAY_LEVELS[foodBayLvl + 1] : null;
  const foodCharges = getShipFoodCharges(foodBayLvl);

  const curFuel = FUEL_TANK_LEVELS[tech.fuelTankLevel] ?? FUEL_TANK_LEVELS[1];
  const nextFuel = tech.fuelTankLevel < 4 ? FUEL_TANK_LEVELS[tech.fuelTankLevel + 1] : null;

  const curMissile = MISSILE_LEVELS[tech.missileLevel] ?? MISSILE_LEVELS[1];
  const nextMissile = tech.missileLevel < 4 ? MISSILE_LEVELS[tech.missileLevel + 1] : null;

  const curLaser = LASER_LEVELS[tech.laserLevel] ?? LASER_LEVELS[1];
  const nextLaser = tech.laserLevel < 5 ? LASER_LEVELS[tech.laserLevel + 1] : null;

  const curBooster = BOOSTER_LEVELS[tech.boosterLevel] ?? BOOSTER_LEVELS[1];
  const nextBooster = tech.boosterLevel < 5 ? BOOSTER_LEVELS[tech.boosterLevel + 1] : null;

  const curThermo = THERMO_GUN_LEVELS[tech.thermoGunLevel] ?? THERMO_GUN_LEVELS[0];
  const nextThermo = tech.thermoGunLevel < 4 ? THERMO_GUN_LEVELS[tech.thermoGunLevel + 1] : null;

  const curAtmo = ATMO_GUN_LEVELS[tech.atmoGunLevel] ?? ATMO_GUN_LEVELS[0];
  const nextAtmo = tech.atmoGunLevel < 4 ? ATMO_GUN_LEVELS[tech.atmoGunLevel + 1] : null;

  const gridClass = compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';

  return (
    <div data-testid="equipment-shop-panel" className="space-y-3">
      {/* Верхняя горизонтальная панель из 4 вкладок */}
      <div
        role="tablist"
        aria-label="Разделы снаряжения"
        className={`grid ${compact ? 'grid-cols-2 gap-1' : 'grid-cols-2 sm:grid-cols-4 gap-1.5'} p-1 rounded-xl bg-[#0D1A25] border border-[#48BFE3]/25`}
      >
        {SHOP_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`shop-tab-${tab.id}`}
              onClick={() => {
                spaceAudio.playClick();
                setActiveTab(tab.id);
              }}
              className={`px-2.5 py-2 rounded-lg font-display font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#1D4B43] text-[#EAF4FA] border border-[#4ADE80]/80 shadow-sm'
                  : 'text-[#9AB6CA] hover:bg-[#162836] hover:text-[#EAF4FA] border border-transparent'
              }`}
            >
              <span aria-hidden="true">{tab.icon}</span>
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. ⚡ Расходники: 4 объединённые карточки (2×2 без скролла!) */}
      {activeTab === 'consumables' && (
        <div data-testid="shop-panel-consumables" className={gridClass}>
          <MergedConsumableCard
            testId="consumable-card-missiles"
            icon={<Rocket className="w-4 h-4" />}
            accent="#E87A30"
            title="Ракеты"
            subtitle="Сильный урон и оглушение 1с [R]"
            ownedBadge={`${inventory.missilesCount} шт`}
            packs={[
              { id: 'missiles_5', btnLabel: '+5 шт' },
              { id: 'missiles_10', btnLabel: '+10 шт' },
            ]}
            money={money}
            resources={resources}
            onBuyConsumable={onBuyConsumable}
          />

          <MergedConsumableCard
            testId="consumable-card-thermo"
            icon={<Thermometer className="w-4 h-4" />}
            accent="#FF7D45"
            title="Заряд Термо"
            subtitle="Топливо луча нагрева/охлаждения"
            ownedBadge={`${Math.round(inventory.thermoSeconds)} с`}
            packs={[
              { id: 'thermo_30', btnLabel: '+30с' },
              { id: 'thermo_60', btnLabel: '+60с' },
            ]}
            money={money}
            resources={resources}
            onBuyConsumable={onBuyConsumable}
          />

          <MergedConsumableCard
            testId="consumable-card-atmo"
            icon={<Wind className="w-4 h-4" />}
            accent="#4ADE80"
            title="Заряд Атмо"
            subtitle="Топливо сгущения/очистки атмосферы"
            ownedBadge={`${Math.round(inventory.atmoSeconds)} с`}
            packs={[
              { id: 'atmo_30', btnLabel: '+30с' },
              { id: 'atmo_60', btnLabel: '+60с' },
            ]}
            money={money}
            resources={resources}
            onBuyConsumable={onBuyConsumable}
          />

          <MergedConsumableCard
            testId="consumable-card-colony"
            icon={<Building2 className="w-4 h-4" />}
            accent="#38BDF8"
            title="Набор Колонии"
            subtitle="База для добычи ресурсов [8]"
            ownedBadge={`${inventory.colonyKits} шт`}
            packs={[{ id: 'colony_kit', btnLabel: '+1 шт' }]}
            money={money}
            resources={resources}
            onBuyConsumable={onBuyConsumable}
          />
        </div>
      )}

      {/* 2. 🔫 Бой и Ход */}
      {activeTab === 'combat' && (
        <div data-testid="shop-panel-combat" className={gridClass}>
          <UpgradeCard
            btnTestId="upgrade-laser-btn"
            icon={<Crosshair className="w-4 h-4" />}
            accent={curLaser.beamColor}
            title="Лазеры"
            subtitle="Быстрый огонь по кораблям и турелям"
            levelBadge={`Ур. ${tech.laserLevel}/5`}
            transitionText={
              nextLaser
                ? `×${curLaser.damageMult.toFixed(2)} → ×${nextLaser.damageMult.toFixed(2)} урон`
                : `×${curLaser.damageMult.toFixed(2)} урон · ${curLaser.range} м`
            }
            cost={nextLaser?.upgradeCost ?? null}
            canAfford={Boolean(nextLaser?.upgradeCost && canAffordCost(money, resources, nextLaser.upgradeCost))}
            actionLabel="Улучшить"
            money={money}
            resources={resources}
            onAction={onUpgradeLaser}
          />

          <UpgradeCard
            btnTestId="upgrade-missile-btn"
            icon={<Rocket className="w-4 h-4" />}
            accent="#E87A30"
            title="Ракетные поды"
            subtitle="Сильный урон и оглушение 1с [R]"
            levelBadge={`Ур. ${tech.missileLevel}/4`}
            transitionText={
              nextMissile
                ? `${curMissile.damage} → ${nextMissile.damage} урон`
                : `${curMissile.damage} урон · ${curMissile.blastRadius} м`
            }
            cost={nextMissile?.upgradeCost ?? null}
            canAfford={Boolean(nextMissile?.upgradeCost && canAffordCost(money, resources, nextMissile.upgradeCost))}
            actionLabel="Улучшить"
            money={money}
            resources={resources}
            onAction={onUpgradeMissile}
          />

          <UpgradeCard
            btnTestId="upgrade-booster-btn"
            icon={<Flame className="w-4 h-4" />}
            accent={curBooster.trailColor}
            title="Ускорители"
            subtitle="Скорость форсажа и манёвры [Shift]"
            levelBadge={`Ур. ${tech.boosterLevel}/5`}
            transitionText={
              nextBooster
                ? `×${curBooster.boostSpeedMult.toFixed(2)} → ×${nextBooster.boostSpeedMult.toFixed(2)} форсаж`
                : `×${curBooster.boostSpeedMult.toFixed(2)} форсаж`
            }
            cost={nextBooster?.upgradeCost ?? null}
            canAfford={Boolean(nextBooster?.upgradeCost && canAffordCost(money, resources, nextBooster.upgradeCost))}
            actionLabel="Улучшить"
            money={money}
            resources={resources}
            onAction={onUpgradeBooster}
          />
        </div>
      )}

      {/* 3. 📦 Отсеки и Баки */}
      {activeTab === 'bays' && (
        <div data-testid="shop-panel-bays" className={gridClass}>
          <UpgradeCard
            btnTestId="upgrade-fuel-tank-btn"
            icon={<Fuel className="w-4 h-4" />}
            accent="#38BDF8"
            title="Топливные баки"
            subtitle="Запас топлива на прыжки и форсаж"
            levelBadge={`Ур. ${tech.fuelTankLevel}/4`}
            transitionText={
              nextFuel
                ? `${curFuel.capacity} → ${nextFuel.capacity} топл.`
                : `${curFuel.capacity} топл.`
            }
            cost={nextFuel?.upgradeCost ?? null}
            canAfford={Boolean(nextFuel?.upgradeCost && canAffordCost(money, resources, nextFuel.upgradeCost))}
            actionLabel="Улучшить"
            money={money}
            resources={resources}
            onAction={onUpgradeFuelTank}
          />

          <UpgradeCard
            testId="shop-crew-bay-card"
            btnTestId="upgrade-crew-bay-btn"
            icon={<Users className="w-4 h-4" />}
            accent="#4ADE80"
            title="Десантный отсек"
            subtitle={
              crewBayCoopCapped
                ? `Максимум ${crewCapacity} бойца в отряде коопа`
                : nextCrewBay
                  ? isCoopActive
                    ? `Лимит коопа: ${crewCapacity} → ${nextCrewCapacity} (до 3 бойцов)`
                    : `Бойцов на высадке: ${crewCapacity} → ${nextCrewCapacity}`
                  : `Максимум ${crewCapacity} бойцов на высадке`
            }
            levelBadge={isCoopActive ? `Ур. ${Math.min(crewBayLvl, 3)}/3` : `Ур. ${crewBayLvl}/4`}
            transitionText={
              nextCrewBay
                ? `${crewCapacity} → ${nextCrewCapacity} мест`
                : `${crewCapacity}/${maxCrewCapacity} мест`
            }
            cost={nextCrewBay?.upgradeCost ?? null}
            canAfford={Boolean(nextCrewBay?.upgradeCost && canAffordCost(money, resources, nextCrewBay.upgradeCost))}
            actionLabel="Улучшить"
            maxedLabel={crewBayCoopCapped ? 'Лимит коопа: до 3 бойцов' : 'Максимум'}
            money={money}
            resources={resources}
            onAction={onUpgradeCrewBay}
          />

          <UpgradeCard
            testId="shop-food-bay-card"
            btnTestId="upgrade-food-bay-btn"
            icon={<Utensils className="w-4 h-4" />}
            accent="#F5C242"
            title="Припасы еды"
            subtitle="Лечение героя на планете [C]"
            levelBadge={`Ур. ${foodBayLvl}/3`}
            transitionText={
              nextFoodBay ? `${foodCharges} → ${nextFoodBay.charges} порц.` : `${foodCharges}/3 порц.`
            }
            cost={nextFoodBay?.upgradeCost ?? null}
            canAfford={Boolean(nextFoodBay?.upgradeCost && canAffordCost(money, resources, nextFoodBay.upgradeCost))}
            actionLabel="Улучшить"
            money={money}
            resources={resources}
            onAction={onUpgradeFoodBay}
          />
        </div>
      )}

      {/* 4. 🌍 Терраформинг */}
      {activeTab === 'terraform' && (
        <div data-testid="shop-panel-terraform" className={gridClass}>
          <UpgradeCard
            btnTestId="upgrade-thermo-gun-btn"
            icon={<Thermometer className="w-4 h-4" />}
            accent="#FF7D45"
            title="Термо-излучатель"
            subtitle="Нагрев и охлаждение климата [6]"
            levelBadge={`Ур. ${tech.thermoGunLevel}/4`}
            transitionText={
              nextThermo
                ? `${curThermo.shiftPerSec > 0 ? curThermo.shiftPerSec.toFixed(3) : '0'} → ${nextThermo.shiftPerSec.toFixed(3)}/с`
                : `${curThermo.shiftPerSec.toFixed(3)}/с · ${Math.round(inventory.thermoSeconds)} с`
            }
            cost={nextThermo?.upgradeCost ?? null}
            canAfford={Boolean(nextThermo?.upgradeCost && canAffordCost(money, resources, nextThermo.upgradeCost))}
            actionLabel={tech.thermoGunLevel === 0 ? 'Купить' : 'Улучшить'}
            money={money}
            resources={resources}
            onAction={onUpgradeThermoGun}
          />

          <UpgradeCard
            btnTestId="upgrade-atmo-gun-btn"
            icon={<Wind className="w-4 h-4" />}
            accent="#4ADE80"
            title="Атмо-генератор"
            subtitle="Сгущение и очистка атмосферы [7]"
            levelBadge={`Ур. ${tech.atmoGunLevel}/4`}
            transitionText={
              nextAtmo
                ? `${curAtmo.shiftPerSec > 0 ? curAtmo.shiftPerSec.toFixed(3) : '0'} → ${nextAtmo.shiftPerSec.toFixed(3)}/с`
                : `${curAtmo.shiftPerSec.toFixed(3)}/с · ${Math.round(inventory.atmoSeconds)} с`
            }
            cost={nextAtmo?.upgradeCost ?? null}
            canAfford={Boolean(nextAtmo?.upgradeCost && canAffordCost(money, resources, nextAtmo.upgradeCost))}
            actionLabel={tech.atmoGunLevel === 0 ? 'Купить' : 'Улучшить'}
            money={money}
            resources={resources}
            onAction={onUpgradeAtmoGun}
          />
        </div>
      )}

      {/* Тонкая строка-легенда валюты и 4 ресурсов */}
      <ResourceLegendBar testId="shop-resource-legend" />
    </div>
  );
};
