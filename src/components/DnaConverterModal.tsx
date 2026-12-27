import React, { useState } from 'react';
import { ArrowRightLeft, Dna, Sparkles, X } from 'lucide-react';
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
      aria-label="Обмен ДНК из Этапа 2 на космические Деньги"
    >
      <div
        data-testid="dna-converter-modal"
        className="hud-panel-solid rounded-2xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#48BFE3]/30 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1A3B36] border border-[#54B878]/60 flex items-center justify-center">
              <Dna className="w-5 h-5 text-[#54B878]" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-[#EAF4FA]">
                Обмен ДНК на Деньги
              </h2>
              <p className="text-[11px] text-[#8ECAE6]">
                Строгий курс: {DNA_PER_MONEY} ДНК = 1 Деньги
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Закрыть обмен ДНК"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#22384B] text-[#A9C2D4] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Текущие балансы */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-[#11202D] border border-[#54B878]/40 p-3">
            <div className="text-[11px] text-[#8DAAC0]">Запас ДНК (Этап 2)</div>
            <div
              data-testid="dna-converter-reserve"
              className="hud-num font-extrabold text-xl text-[#54B878] mt-0.5"
            >
              {safeReserve}
            </div>
          </div>
          <div className="rounded-xl bg-[#11202D] border border-[#F5C242]/40 p-3">
            <div className="text-[11px] text-[#8DAAC0]">Космические Деньги</div>
            <div
              data-testid="dna-converter-money"
              className="hud-num font-extrabold text-xl text-[#F5C242] mt-0.5"
            >
              {money}
            </div>
          </div>
        </div>

        {/* Быстрые кнопки обмена */}
        <div className="space-y-2">
          <div className="text-xs font-display font-semibold text-[#A5C0D4]">
            Быстрый обмен (кратно {DNA_PER_MONEY} ДНК)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              data-testid="dna-convert-50"
              disabled={safeReserve < DNA_PER_MONEY}
              onClick={() => handleConvert(DNA_PER_MONEY)}
              className="py-2.5 px-2 rounded-xl bg-[#182E3F] hover:bg-[#224259] disabled:opacity-40 disabled:cursor-not-allowed border border-[#48BFE3]/40 text-center transition-colors cursor-pointer"
            >
              <div className="hud-num font-bold text-xs text-[#54B878]">{DNA_PER_MONEY} ДНК</div>
              <div className="hud-num font-extrabold text-xs text-[#F5C242] mt-0.5">+1 Деньги</div>
            </button>

            <button
              type="button"
              data-testid="dna-convert-500"
              disabled={safeReserve < DNA_PER_MONEY * 10}
              onClick={() => handleConvert(DNA_PER_MONEY * 10)}
              className="py-2.5 px-2 rounded-xl bg-[#182E3F] hover:bg-[#224259] disabled:opacity-40 disabled:cursor-not-allowed border border-[#48BFE3]/40 text-center transition-colors cursor-pointer"
            >
              <div className="hud-num font-bold text-xs text-[#54B878]">{DNA_PER_MONEY * 10} ДНК</div>
              <div className="hud-num font-extrabold text-xs text-[#F5C242] mt-0.5">+10 Денег</div>
            </button>

            <button
              type="button"
              data-testid="dna-convert-all"
              disabled={maxConvertible < DNA_PER_MONEY}
              onClick={() => handleConvert(maxConvertible)}
              className="py-2.5 px-2 rounded-xl bg-[#2B2516] hover:bg-[#3D341E] disabled:opacity-40 disabled:cursor-not-allowed border border-[#F5C242]/60 text-center transition-colors cursor-pointer"
            >
              <div className="font-display font-bold text-xs text-[#EAF4FA]">Обменять всё</div>
              <div className="hud-num font-extrabold text-xs text-[#F5C242] mt-0.5">
                +{allMoneyGain} Д. ({maxConvertible})
              </div>
            </button>
          </div>
        </div>

        {/* Произвольная сумма с шагом 50 */}
        <div className="rounded-xl bg-[#11202D] border border-[#48BFE3]/25 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9AB6CA] font-medium">Выбрать вручную:</span>
            <span className="hud-num font-bold text-[#EAF4FA]">
              {effectiveCustom} ДНК →{' '}
              <span className="text-[#F5C242]">+{customMoneyGain} Денег</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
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
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#E87A30] hover:bg-[#F38C45] disabled:bg-[#233443] disabled:text-[#7D97AB] border border-[#F5C242]/80 disabled:border-transparent text-white font-display font-bold text-sm transition-colors cursor-pointer"
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>
              Обменять {effectiveCustom} ДНК на +{customMoneyGain} Денег
            </span>
          </button>
        </div>

        <p className="text-[11px] text-[#83A2B8] leading-snug flex items-start gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#48BFE3] shrink-0 mt-0.5" />
          <span>
            Остаток меньше {DNA_PER_MONEY} ДНК не сгорает и остаётся в запасе для найма отряда на
            Родной планете (Этап 2).
          </span>
        </p>
      </div>
    </div>
  );
};
