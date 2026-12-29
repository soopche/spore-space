import React from 'react';
import {
  Flame,
  Crosshair,
  Building2,
  CheckCircle2,
  ShoppingBag,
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
  RESOURCE_META,
  RESOURCE_TYPES,
  ResourceBag,
  SHOP_CONSUMABLES,
  ShipTechLevels,
  ShopConsumableId,
  SpaceInventory,
  THERMO_GUN_LEVELS,
  canAffordCost,
  getShipCrewCapacity,
  getShipFoodCharges,
} from '../core/spaceEconomy';
import { spaceAudio } from '../core/audioEngine';

interface EquipmentShopPanelProps {
  money: number;
  resources: ResourceBag;
  inventory: SpaceInventory;
  tech: ShipTechLevels;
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
  onUpgradeFuelTank,
  onUpgradeMissile,
  onUpgradeThermoGun,
  onUpgradeAtmoGun,
  onUpgradeCrewBay,
  onUpgradeFoodBay,
  compact = false,
}) => {
  const crewBayLvl = Math.max(1, Math.min(4, tech.crewBayLevel ?? 1));
  const curCrewBay = CREW_BAY_LEVELS[crewBayLvl] ?? CREW_BAY_LEVELS[1];
  const nextCrewBay = crewBayLvl < 4 ? CREW_BAY_LEVELS[crewBayLvl + 1] : null;
  const crewCapacity = getShipCrewCapacity(crewBayLvl);
  const canBuyCrewBay = nextCrewBay?.upgradeCost
    ? canAffordCost(money, resources, nextCrewBay.upgradeCost)
    : false;

  const foodBayLvl = Math.max(1, Math.min(3, tech.foodBayLevel ?? 1));
  const curFoodBay = FOOD_BAY_LEVELS[foodBayLvl] ?? FOOD_BAY_LEVELS[1];
  const nextFoodBay = foodBayLvl < 3 ? FOOD_BAY_LEVELS[foodBayLvl + 1] : null;
  const foodCharges = getShipFoodCharges(foodBayLvl);
  const canBuyFoodBay = nextFoodBay?.upgradeCost
    ? canAffordCost(money, resources, nextFoodBay.upgradeCost)
    : false;

  const curFuel = FUEL_TANK_LEVELS[tech.fuelTankLevel] ?? FUEL_TANK_LEVELS[1];
  const nextFuel = tech.fuelTankLevel < 4 ? FUEL_TANK_LEVELS[tech.fuelTankLevel + 1] : null;
  const canBuyFuel = nextFuel?.upgradeCost ? canAffordCost(money, resources, nextFuel.upgradeCost) : false;

  const curMissile = MISSILE_LEVELS[tech.missileLevel] ?? MISSILE_LEVELS[1];
  const nextMissile = tech.missileLevel < 4 ? MISSILE_LEVELS[tech.missileLevel + 1] : null;
  const canBuyMissile = nextMissile?.upgradeCost
    ? canAffordCost(money, resources, nextMissile.upgradeCost)
    : false;

  const curThermo = THERMO_GUN_LEVELS[tech.thermoGunLevel] ?? THERMO_GUN_LEVELS[0];
  const nextThermo = tech.thermoGunLevel < 4 ? THERMO_GUN_LEVELS[tech.thermoGunLevel + 1] : null;
  const canBuyThermo = nextThermo?.upgradeCost
    ? canAffordCost(money, resources, nextThermo.upgradeCost)
    : false;

  const curAtmo = ATMO_GUN_LEVELS[tech.atmoGunLevel] ?? ATMO_GUN_LEVELS[0];
  const nextAtmo = tech.atmoGunLevel < 4 ? ATMO_GUN_LEVELS[tech.atmoGunLevel + 1] : null;
  const canBuyAtmo = nextAtmo?.upgradeCost
    ? canAffordCost(money, resources, nextAtmo.upgradeCost)
    : false;

  const curLaser = LASER_LEVELS[tech.laserLevel] ?? LASER_LEVELS[1];
  const nextLaser = tech.laserLevel < 5 ? LASER_LEVELS[tech.laserLevel + 1] : null;
  const canBuyLaser = nextLaser?.upgradeCost ? canAffordCost(money, resources, nextLaser.upgradeCost) : false;

  const curBooster = BOOSTER_LEVELS[tech.boosterLevel] ?? BOOSTER_LEVELS[1];
  const nextBooster = tech.boosterLevel < 5 ? BOOSTER_LEVELS[tech.boosterLevel + 1] : null;
  const canBuyBooster = nextBooster?.upgradeCost
    ? canAffordCost(money, resources, nextBooster.upgradeCost)
    : false;

  const getOwnedDisplay = (id: ShopConsumableId): string => {
    switch (id) {
      case 'missiles_5':
      case 'missiles_10':
        return `${inventory.missilesCount} шт`;
      case 'thermo_30':
      case 'thermo_60':
        return `${Math.round(inventory.thermoSeconds)} сек`;
      case 'atmo_30':
      case 'atmo_60':
        return `${Math.round(inventory.atmoSeconds)} сек`;
      case 'colony_kit':
        return `${inventory.colonyKits} шт`;
    }
  };

  return (
    <div data-testid="equipment-shop-panel" className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* 1. Терраформ-пушки (Термо и Атмо покупаются отдельно!) */}
      <div className="space-y-2">
        <div className="text-[11px] font-display font-bold uppercase tracking-wide text-[#54B878]">
          Терраформ-пушки (Ур. 0–4)
        </div>

        {/* Термо-пушка [6] */}
        <div className="rounded-xl bg-[#122230] border border-[#FF7D45]/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Thermometer className="w-4 h-4 text-[#FF7D45] shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curThermo.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  {tech.thermoGunLevel > 0
                    ? `Скорость ${curThermo.shiftPerSec.toFixed(3)}/с · Топливо: ${Math.round(inventory.thermoSeconds)}с`
                    : 'Не установлена · Инструмент [6] Темп.'}
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#2A1C16] text-[#FF7D45] border border-[#FF7D45]/50 shrink-0">
              Ур.{tech.thermoGunLevel}/4
            </span>
          </div>

          {nextThermo && nextThermo.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  {tech.thermoGunLevel === 0 ? 'Купить: ' : 'След.: '}
                  {nextThermo.name} ({nextThermo.shiftPerSec.toFixed(3)}/с)
                </div>
                <PriceRow cost={nextThermo.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-thermo-gun-btn"
                disabled={!canBuyThermo}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeThermoGun();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                {tech.thermoGunLevel === 0 ? 'Купить' : 'Улучшить'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный уровень Термо-пушки!</span>
            </div>
          )}
        </div>

        {/* Атмо-пушка [7] */}
        <div className="rounded-xl bg-[#122230] border border-[#54B878]/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Wind className="w-4 h-4 text-[#54B878] shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curAtmo.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  {tech.atmoGunLevel > 0
                    ? `Скорость ${curAtmo.shiftPerSec.toFixed(3)}/с · Топливо: ${Math.round(inventory.atmoSeconds)}с`
                    : 'Не установлена · Инструмент [7] Атмосф.'}
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#142D24] text-[#54B878] border border-[#54B878]/50 shrink-0">
              Ур.{tech.atmoGunLevel}/4
            </span>
          </div>

          {nextAtmo && nextAtmo.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  {tech.atmoGunLevel === 0 ? 'Купить: ' : 'След.: '}
                  {nextAtmo.name} ({nextAtmo.shiftPerSec.toFixed(3)}/с)
                </div>
                <PriceRow cost={nextAtmo.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-atmo-gun-btn"
                disabled={!canBuyAtmo}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeAtmoGun();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#276B4B] hover:bg-[#31855E] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                {tech.atmoGunLevel === 0 ? 'Купить' : 'Улучшить'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный уровень Атмо-пушки!</span>
            </div>
          )}
        </div>
      </div>

      {/* 2. Десантный отсек, Топливные баки, Ракеты, Лазеры, Ускорители */}
      <div className="space-y-2">
        <div className="text-[11px] font-display font-bold uppercase tracking-wide text-[#F5C242]">
          Отсек десанта, Баки, Ракеты и Системы
        </div>

        {/* Десантный отсек (Ур. 1..4 -> 3..6 мест) */}
        <div
          data-testid="shop-crew-bay-card"
          className="rounded-xl bg-[#122230] border border-[#54B878]/45 p-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Users className="w-4 h-4 text-[#54B878] shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  Десантный отсек ({crewCapacity}/6 мест)
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  {curCrewBay.name} · до {crewCapacity} бойцов в высадке
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#142D24] text-[#54B878] border border-[#54B878]/50 shrink-0">
              Ур.{crewBayLvl}/4
            </span>
          </div>

          {nextCrewBay && nextCrewBay.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  След.: {nextCrewBay.name} ({nextCrewBay.capacity} бойцов)
                </div>
                <PriceRow cost={nextCrewBay.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-crew-bay-btn"
                disabled={!canBuyCrewBay}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeCrewBay();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#276B4B] hover:bg-[#31855E] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Улучшить
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный отсек десанта (6/6 мест)!</span>
            </div>
          )}
        </div>

        {/* Отсек припасов / Еда на высадку (Ур. 1..3 -> 1..3 порции еды) */}
        <div
          data-testid="shop-food-bay-card"
          className="rounded-xl bg-[#122230] border border-[#F5C242]/45 p-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Utensils className="w-4 h-4 text-[#F5C242] shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  Припасы десанта: {foodCharges}/3 еды
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  {curFoodBay.name} · {foodCharges} {foodCharges === 1 ? 'порция' : 'порции'} на высадку
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#2A2212] text-[#F5C242] border border-[#F5C242]/50 shrink-0">
              Ур.{foodBayLvl}/3
            </span>
          </div>

          {nextFoodBay && nextFoodBay.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  След.: {nextFoodBay.name} ({nextFoodBay.charges} порции еды)
                </div>
                <PriceRow cost={nextFoodBay.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-food-bay-btn"
                disabled={!canBuyFoodBay}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeFoodBay();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#276B4B] hover:bg-[#31855E] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Улучшить
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный запас припасов (3/3 еды)!</span>
            </div>
          )}
        </div>

        {/* Топливные баки */}
        <div className="rounded-xl bg-[#122230] border border-[#48BFE3]/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Fuel className="w-4 h-4 text-[#48BFE3] shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curFuel.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  Ёмкость бака: {curFuel.capacity} ед. топлива
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#12293A] text-[#48BFE3] border border-[#48BFE3]/50 shrink-0">
              Ур.{tech.fuelTankLevel}/4
            </span>
          </div>

          {nextFuel && nextFuel.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  След.: {nextFuel.name} ({nextFuel.capacity} ед.)
                </div>
                <PriceRow cost={nextFuel.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-fuel-tank-btn"
                disabled={!canBuyFuel}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeFuelTank();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#48BFE3] hover:bg-[#62CEEE] disabled:bg-[#233443] disabled:text-[#7D97AB] text-[#0B1722] font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Улучшить
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный объём баков (420 ед.)!</span>
            </div>
          )}
        </div>

        {/* Ракеты [4] / [R] */}
        <div className="rounded-xl bg-[#122230] border border-[#E87A30]/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Rocket className="w-4 h-4 text-[#E87A30] shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curMissile.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  Урон {curMissile.damage} · Взрыв {curMissile.blastRadius} м · КД {curMissile.cooldownSec}с
                </div>
              </div>
            </div>
            <span className="hud-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#2A1C16] text-[#F5C242] border border-[#E87A30]/50 shrink-0">
              Ур.{tech.missileLevel}/4
            </span>
          </div>

          {nextMissile && nextMissile.upgradeCost ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-[10px] text-[#A8C4D8]">
                  След.: {nextMissile.name} (Урон {nextMissile.damage})
                </div>
                <PriceRow cost={nextMissile.upgradeCost} money={money} resources={resources} />
              </div>
              <button
                type="button"
                data-testid="upgrade-missile-btn"
                disabled={!canBuyMissile}
                onClick={() => {
                  spaceAudio.playVictory();
                  onUpgradeMissile();
                }}
                className="px-3 py-1.5 rounded-lg bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] text-white font-display font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Улучшить
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-[#54B878] font-semibold pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Максимальный уровень ракет!</span>
            </div>
          )}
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

        {/* Ускорители */}
        <div className="rounded-xl bg-[#122230] border border-[#48BFE3]/35 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Flame className="w-4 h-4 shrink-0" style={{ color: curBooster.trailColor }} />
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-[#EAF4FA] truncate">
                  {curBooster.name}
                </div>
                <div className="text-[10px] text-[#8DAAC0] hud-num">
                  Форсаж ×{curBooster.boostSpeedMult.toFixed(2)} · Манёвр ×{curBooster.maneuverMult.toFixed(2)}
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

      {/* 3. Расходники: ракеты, секунды лучей, наборы колоний */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-display font-bold uppercase tracking-wide text-[#8ECAE6] flex items-center gap-1.5">
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Боеприпасы, топливо лучей и колонии</span>
        </div>

        {SHOP_CONSUMABLES.map((item) => {
          const affordable = canAffordCost(money, resources, item.cost);
          const Icon =
            item.id.startsWith('missiles')
              ? Rocket
              : item.id.startsWith('thermo')
                ? Thermometer
                : item.id.startsWith('atmo')
                  ? Wind
                  : Building2;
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
                  {getOwnedDisplay(item.id)}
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
    </div>
  );
};
