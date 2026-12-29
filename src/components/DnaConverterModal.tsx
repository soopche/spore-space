import React, { useState } from 'react';
import { ArrowRightLeft, Dna, X } from 'lucide-react';
import { DNA_PER_MONEY } from '../core/spaceEconomy';
import { spaceAudio } from '../core/audioEngine';

interface DnaConverterModalProps {
  dnaReserve: number;
  money: number;
  onConvertDna: (amount: number) => void;
  onClose: () => void;
}

export const DnaConverterModal: React.FC<DnaConverterModalProps> = ({
  dnaReserve,
  money,
  onConvertDna,
  onClose,
}) => {
  const safeReserve = Math.max(0, Math.floor(dnaReserve));
  const maxConvertible = Math.floor(safeReserve / DNA_PER_MONEY) * DNA_PER_MONEY;
  const [customAmount, setCustomAmount] = useState<number>(() =>
    Math.min(500, maxConvertible),
  );

  const effectiveCustom =
    Math.floor(Math.max(0, Math.min(maxConvertible, Math.floor(customAmount || 0))) / DNA_PER_MONEY) *
    DNA_PER_MONEY;
  const customMoneyGain = Math.floor(effectiveCustom / DNA_PER_MONEY);
  const allMoneyGain = Math.floor(maxConvertible / DNA_PER_MONEY);

  const handleConvert = (amount: number) => {
    const valid =
      Math.floor(Math.max(0, Math.min(safeReserve, Math.floor(amount))) / DNA_PER_MONEY) *
      DNA_PER_MONEY;
    if (valid < DNA_PER_MONEY) return;
    spaceAudio.playBuildStage();
    onConvertDna(valid);
    const remainingConvertible =
      Math.floor(Math.max(0, safeReserve - valid) / DNA_PER_MONEY) * DNA_PER_MONEY;
    setCustomAmount(Math.min(500, remainingConvertible));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050C12]/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Обмен ДНК"
    >
      <div
        data-testid="dna-converter-modal"
        className="hud-panel-solid rounded-2xl w-full max-w-sm p-4 space-y-3"
      >
        <div className="flex items-center justify-between border-b border-[#48BFE3]/30 pb-2.5">
          <div className="flex items-center gap-2">
            <Dna className="w-4 h-4 text-[#54B878]" />
            <h2 className="font-display font-bold text-sm text-[#EAF4FA]">Обмен ДНК</h2>
            <span className="hud-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#142933] text-[#8ECAE6] border border-[#48BFE3]/35">
              {DNA_PER_MONEY} ДНК = ✦ 1
            </span>
          </div>
          <button
            type="button"
            aria-label="Закрыть обмен ДНК"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[#22384B] text-[#A9C2D4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Балансы */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#11202D] border border-[#54B878]/40 px-3 py-2 flex items-center justify-between">
            <span className="text-[11px] font-display font-semibold text-[#8DAAC0]">ДНК</span>
            <span
              data-testid="dna-converter-reserve"
              className="hud-num font-extrabold text-lg text-[#54B878]"
            >
              {safeReserve}
            </span>
          </div>
          <div className="rounded-xl bg-[#11202D] border border-[#F5C242]/40 px-3 py-2 flex items-center justify-between">
            <span className="text-[11px] font-display font-semibold text-[#8DAAC0]">Деньги</span>
            <span
              data-testid="dna-converter-money"
              className="hud-num font-extrabold text-lg text-[#F5C242]"
            >
              ✦ {money}
            </span>
          </div>
        </div>

        {/* Быстрые кнопки обмена */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="dna-convert-50"
            disabled={safeReserve < DNA_PER_MONEY}
            onClick={() => handleConvert(DNA_PER_MONEY)}
            className="py-2 px-2 rounded-xl bg-[#182E3F] hover:bg-[#224259] disabled:opacity-40 disabled:cursor-not-allowed border border-[#48BFE3]/40 text-center transition-colors cursor-pointer"
          >
            <div className="hud-num font-bold text-[11px] text-[#54B878]">{DNA_PER_MONEY} ДНК</div>
            <div className="hud-num font-extrabold text-xs text-[#F5C242] mt-0.5">+✦ 1</div>
          </button>

          <button
            type="button"
            data-testid="dna-convert-500"
            disabled={safeReserve < DNA_PER_MONEY * 10}
            onClick={() => handleConvert(DNA_PER_MONEY * 10)}
            className="py-2 px-2 rounded-xl bg-[#182E3F] hover:bg-[#224259] disabled:opacity-40 disabled:cursor-not-allowed border border-[#48BFE3]/40 text-center transition-colors cursor-pointer"
          >
            <div className="hud-num font-bold text-[11px] text-[#54B878]">{DNA_PER_MONEY * 10} ДНК</div>
            <div className="hud-num font-extrabold text-xs text-[#F5C242] mt-0.5">+✦ 10</div>
          </button>

          <button
            type="button"
            data-testid="dna-convert-all"
            disabled={maxConvertible < DNA_PER_MONEY}
            onClick={() => handleConvert(maxConvertible)}
            className="py-2 px-2 rounded-xl bg-[#2B2516] hover:bg-[#3D341E] disabled:opacity-40 disabled:cursor-not-allowed border border-[#F5C242]/60 text-center transition-colors cursor-pointer"
          >
            <div className="font-display font-bold text-[11px] text-[#EAF4FA]">Всё</div>
            <div className="hud-num font-extrabold text-xs text-[#F5C242] mt-0.5">
              +✦ {allMoneyGain}
            </div>
          </button>
        </div>

        {/* Свободный выбор */}
        <div className="rounded-xl bg-[#11202D] border border-[#48BFE3]/25 p-2.5 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="range"
              aria-label="Количество ДНК для обмена"
              min={0}
              max={Math.max(DNA_PER_MONEY, maxConvertible)}
              step={DNA_PER_MONEY}
              disabled={maxConvertible < DNA_PER_MONEY}
              value={effectiveCustom}
              onChange={(e) => setCustomAmount(Number(e.target.value))}
              className="flex-1 accent-[#54B878] cursor-pointer"
            />
            <input
              type="number"
              aria-label="Ввести количество ДНК"
              min={0}
              max={maxConvertible}
              step={DNA_PER_MONEY}
              disabled={maxConvertible < DNA_PER_MONEY}
              value={effectiveCustom}
              onChange={(e) => setCustomAmount(Number(e.target.value))}
              className="w-20 px-2 py-1 rounded-lg bg-[#0A1520] border border-[#48BFE3]/40 text-xs hud-num text-right text-[#EAF4FA]"
            />
          </div>

          <button
            type="button"
            disabled={customMoneyGain <= 0}
            onClick={() => handleConvert(effectiveCustom)}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] border border-[#F5C242]/80 disabled:border-transparent text-white font-display font-bold text-xs transition-colors cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span className="hud-num">
              {effectiveCustom} ДНК → +✦ {customMoneyGain}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
