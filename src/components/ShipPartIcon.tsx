import React from 'react';
import { ShipModuleCategory } from '../core/spaceEconomy';

interface ShipPartIconProps {
  category: ShipModuleCategory;
  partId: number;
  selected?: boolean;
  className?: string;
}

/**
 * Стилизованный SVG-силуэт конкретной детали корабля (корпус, кабина, крылья,
 * двигатели, оружие, обвес, баки, ракетные поды, терраформ-пушки),
 * чтобы игрок сразу видел визуальную форму детали в карточке Редактора.
 */
export const ShipPartIcon: React.FC<ShipPartIconProps> = ({
  category,
  partId,
  selected = false,
  className = 'w-8 h-8',
}) => {
  const main = selected ? '#F5C242' : '#7CE2FF';
  const body = selected ? '#FDE68A' : '#CFE9F7';
  const dim = selected ? '#D97706' : '#3B6580';
  const glow = selected ? '#FF9F43' : '#38BDF8';

  const renderShape = () => {
    switch (category) {
      case 'hull':
        switch (partId) {
          case 0: // Мини-капсула «Искра»
            return (
              <>
                <ellipse cx="18" cy="19" rx="7" ry="10" fill={dim} stroke={main} strokeWidth="1.6" />
                <path d="M18 6 L22 12 L14 12 Z" fill={body} />
                <circle cx="18" cy="17" r="2.5" fill={glow} />
              </>
            );
          case 1: // Капсула «Звезда»
            return (
              <>
                <circle cx="18" cy="19" r="9.5" fill={dim} stroke={main} strokeWidth="1.6" />
                <path d="M18 6 L23 13 L13 13 Z" fill={body} />
                <ellipse cx="18" cy="19" rx="5" ry="3.2" fill={glow} opacity="0.85" />
              </>
            );
          case 2: // Стрела-Перехватчик
            return (
              <>
                <path
                  d="M18 4 L25 27 L18 23 L11 27 Z"
                  fill={dim}
                  stroke={main}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path d="M18 8 L20.5 20 L18 18 L15.5 20 Z" fill={body} />
              </>
            );
          case 3: // Бастион-Крейсер
            return (
              <>
                <path
                  d="M12 7 L24 7 L28 16 L25 29 L11 29 L8 16 Z"
                  fill={dim}
                  stroke={main}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <rect x="13.5" y="12" width="9" height="11" rx="2" fill={body} opacity="0.85" />
                <line x1="10" y1="18" x2="26" y2="18" stroke={main} strokeWidth="1.3" />
              </>
            );
          case 4: // Био-Наутилус
            return (
              <>
                <ellipse cx="18" cy="18" rx="12" ry="9" fill={dim} stroke={main} strokeWidth="1.6" />
                <circle cx="18" cy="18" r="5" fill="none" stroke={body} strokeWidth="1.5" />
                <circle cx="18" cy="18" r="2.3" fill="#4ADE80" />
                <path d="M9 14 Q18 8 27 14" fill="none" stroke={glow} strokeWidth="1.2" />
              </>
            );
          default: // 5: Титан-Дредноут
            return (
              <>
                <path
                  d="M10 6 L15 6 L16 12 L20 12 L21 6 L26 6 L29 17 L26 30 L10 30 L7 17 Z"
                  fill={dim}
                  stroke={main}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <rect x="14" y="15" width="8" height="10" rx="1.5" fill={body} />
                <line x1="18" y1="12" x2="18" y2="29" stroke={dim} strokeWidth="1.3" />
              </>
            );
        }

      case 'cockpit':
        switch (partId) {
          case 0: // Малый купол
            return (
              <>
                <path d="M11 23 A7 7 0 0 1 25 23 Z" fill={glow} opacity="0.85" stroke={main} strokeWidth="1.5" />
                <rect x="9" y="23" width="18" height="4" rx="2" fill={dim} stroke={main} strokeWidth="1.3" />
              </>
            );
          case 1: // Панорамный купол
            return (
              <>
                <path d="M8 23 A10 10 0 0 1 28 23 Z" fill={glow} opacity="0.85" stroke={main} strokeWidth="1.6" />
                <path d="M12 16 A6 6 0 0 1 18 13" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
                <rect x="7" y="23" width="22" height="4.5" rx="2" fill={dim} stroke={main} strokeWidth="1.3" />
              </>
            );
          case 2: // Визор Пилота
            return (
              <>
                <path
                  d="M7 23 L13 13 L23 13 L29 23 Z"
                  fill={dim}
                  stroke={main}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path d="M11 20 L14.5 15 L21.5 15 L25 20 Z" fill={glow} />
              </>
            );
          case 3: // Мостик Адмирала
            return (
              <>
                <rect x="9" y="15" width="18" height="12" rx="2" fill={dim} stroke={main} strokeWidth="1.6" />
                <rect x="12" y="18" width="12" height="4" rx="1" fill={glow} />
                <line x1="18" y1="7" x2="18" y2="15" stroke={body} strokeWidth="1.6" />
                <circle cx="18" cy="7" r="2" fill={main} />
              </>
            );
          case 4: // Био-Сфера
            return (
              <>
                <circle cx="18" cy="18" r="7.5" fill={glow} opacity="0.85" stroke={main} strokeWidth="1.6" />
                <ellipse
                  cx="18"
                  cy="18"
                  rx="13"
                  ry="4.5"
                  fill="none"
                  stroke={body}
                  strokeWidth="1.4"
                  transform="rotate(-22 18 18)"
                />
              </>
            );
          default: // 5: Квантовая Рубка
            return (
              <>
                <polygon
                  points="18,7 28,16 24,27 12,27 8,16"
                  fill={dim}
                  stroke={main}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <polygon points="18,11 23,17 18,23 13,17" fill="#C084FC" opacity="0.9" />
              </>
            );
        }

      case 'wings':
        switch (partId) {
          case 0: // Короткие закрылки
            return (
              <>
                <rect x="15" y="10" width="6" height="16" rx="3" fill={dim} stroke={main} strokeWidth="1.3" />
                <path d="M15 15 L7 19 L15 23 Z M21 15 L29 19 L21 23 Z" fill={body} stroke={main} strokeWidth="1.2" />
              </>
            );
          case 1: // Стреловидные крылья
            return (
              <>
                <path d="M15 12 L4 24 L15 22 Z M21 12 L32 24 L21 22 Z" fill={body} stroke={main} strokeWidth="1.4" />
                <rect x="15.5" y="9" width="5" height="18" rx="2.5" fill={dim} stroke={main} strokeWidth="1.3" />
              </>
            );
          case 2: // Двойные X-плавники
            return (
              <>
                <path d="M16 16 L6 8 L9 15 Z M20 16 L30 8 L27 15 Z" fill={body} stroke={main} strokeWidth="1.3" />
                <path d="M16 20 L6 28 L9 21 Z M20 20 L30 28 L27 21 Z" fill={body} stroke={main} strokeWidth="1.3" />
                <circle cx="18" cy="18" r="3.8" fill={dim} stroke={main} strokeWidth="1.4" />
              </>
            );
          case 3: // Кольцевой стабилизатор
            return (
              <>
                <circle cx="18" cy="18" r="11.5" fill="none" stroke={main} strokeWidth="2.4" />
                <circle cx="18" cy="18" r="4.5" fill={dim} stroke={body} strokeWidth="1.4" />
                <line x1="6.5" y1="18" x2="13.5" y2="18" stroke={body} strokeWidth="1.5" />
                <line x1="22.5" y1="18" x2="29.5" y2="18" stroke={body} strokeWidth="1.5" />
              </>
            );
          case 4: // Грузовые пилоны
            return (
              <>
                <rect x="5" y="11" width="7" height="14" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <rect x="24" y="11" width="7" height="14" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <rect x="12" y="16" width="12" height="4" fill={body} />
              </>
            );
          case 5: // Солнечные паруса
            return (
              <>
                <polygon points="15,15 4,9 4,27 15,21" fill={glow} opacity="0.7" stroke={main} strokeWidth="1.4" />
                <polygon points="21,15 32,9 32,27 21,21" fill={glow} opacity="0.7" stroke={main} strokeWidth="1.4" />
                <line x1="9" y1="12" x2="9" y2="24" stroke="#FFFFFF" strokeWidth="1" opacity="0.7" />
                <line x1="27" y1="12" x2="27" y2="24" stroke="#FFFFFF" strokeWidth="1" opacity="0.7" />
                <rect x="15.5" y="12" width="5" height="12" rx="2" fill={dim} stroke={main} strokeWidth="1.3" />
              </>
            );
          default: // 6: Крылья «Серафим»
            return (
              <>
                <path d="M15 11 L4 13 L15 16 Z M21 11 L32 13 L21 16 Z" fill={body} />
                <path d="M15 17 L6 20 L15 21 Z M21 17 L30 20 L21 21 Z" fill={main} />
                <path d="M15 22 L9 27 L15 26 Z M21 22 L27 27 L21 26 Z" fill={glow} />
                <rect x="15.5" y="9" width="5" height="18" rx="2.5" fill={dim} stroke={main} strokeWidth="1.3" />
              </>
            );
        }

      case 'engine':
        switch (partId) {
          case 0: // Малый ионник
            return (
              <>
                <path d="M13 10 L23 10 L25 20 L11 20 Z" fill={dim} stroke={main} strokeWidth="1.6" />
                <path d="M14 21 L18 30 L22 21 Z" fill={glow} />
              </>
            );
          case 1: // Сдвоенная плазма
            return (
              <>
                <rect x="8" y="9" width="7.5" height="11" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <rect x="20.5" y="9" width="7.5" height="11" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <path d="M9.5 21 L11.7 29 L14 21 Z M22 21 L24.2 29 L26.5 21 Z" fill="#FF9F43" />
              </>
            );
          case 2: // Квадро-Форсаж
            return (
              <>
                {[7, 13.5, 19.5, 26].map((cx) => (
                  <g key={cx}>
                    <rect x={cx - 2} y="9" width="4" height="11" rx="1.2" fill={dim} stroke={main} strokeWidth="1.2" />
                    <path d={`M${cx - 1.5} 21 L${cx} 28 L${cx + 1.5} 21 Z`} fill="#FF7D45" />
                  </g>
                ))}
              </>
            );
          case 3: // Квантовая турбина
            return (
              <>
                <circle cx="18" cy="18" r="10" fill={dim} stroke={main} strokeWidth="1.7" />
                <circle cx="18" cy="18" r="5" fill={glow} />
                <path d="M18 8 L18 28 M8 18 L28 18" stroke={body} strokeWidth="1.3" opacity="0.7" />
              </>
            );
          case 4: // Грави-Ядро
            return (
              <>
                <circle cx="18" cy="18" r="5.5" fill="#4ADE80" stroke={body} strokeWidth="1.4" />
                <circle cx="18" cy="18" r="9.5" fill="none" stroke={main} strokeWidth="1.4" strokeDasharray="4 2.5" />
                <circle cx="18" cy="18" r="12.5" fill="none" stroke={glow} strokeWidth="1.1" opacity="0.7" />
              </>
            );
          default: // 5: Привод Антиматерии
            return (
              <>
                <ellipse cx="18" cy="18" rx="12" ry="5.5" fill="none" stroke="#C084FC" strokeWidth="1.6" transform="rotate(35 18 18)" />
                <ellipse cx="18" cy="18" rx="12" ry="5.5" fill="none" stroke={main} strokeWidth="1.6" transform="rotate(-35 18 18)" />
                <circle cx="18" cy="18" r="4" fill="#FDE68A" />
              </>
            );
        }

      case 'weapon':
        switch (partId) {
          case 0: // Базовый эмиттер
            return (
              <>
                <rect x="14.5" y="8" width="7" height="18" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <circle cx="18" cy="7.5" r="2.2" fill="#FF7D45" />
              </>
            );
          case 1: // Импульсный лазер
            return (
              <>
                <rect x="15" y="7" width="6" height="21" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <line x1="11" y1="14" x2="25" y2="14" stroke={body} strokeWidth="2" strokeLinecap="round" />
                <line x1="11" y1="19" x2="25" y2="19" stroke={body} strokeWidth="2" strokeLinecap="round" />
                <circle cx="18" cy="6.5" r="2.2" fill="#F5C242" />
              </>
            );
          case 2: // Спаренные плазмаганы
            return (
              <>
                <rect x="9" y="8" width="5.5" height="19" rx="1.8" fill={dim} stroke={main} strokeWidth="1.5" />
                <rect x="21.5" y="8" width="5.5" height="19" rx="1.8" fill={dim} stroke={main} strokeWidth="1.5" />
                <rect x="14.5" y="18" width="7" height="5" fill={body} />
                <circle cx="11.8" cy="7" r="2" fill="#FF7D45" />
                <circle cx="24.2" cy="7" r="2" fill="#FF7D45" />
              </>
            );
          case 3: // Грави-Захват МК-II
            return (
              <>
                <path d="M10 15 Q18 7 26 15" fill="none" stroke={glow} strokeWidth="2" strokeLinecap="round" />
                <path d="M13 19 Q18 14 23 19" fill="none" stroke={body} strokeWidth="1.6" strokeLinecap="round" />
                <path d="M12 21 L24 21 L21 29 L15 29 Z" fill={dim} stroke={main} strokeWidth="1.5" />
              </>
            );
          case 4: // Кристальная пушка
            return (
              <>
                <polygon points="18,5 24,15 21,28 15,28 12,15" fill="#C084FC" opacity="0.85" stroke={main} strokeWidth="1.5" />
                <line x1="18" y1="5" x2="18" y2="28" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.7" />
              </>
            );
          default: // 5: Орбитальная «Нова»
            return (
              <>
                <rect x="13" y="6" width="10" height="23" rx="2.5" fill={dim} stroke={main} strokeWidth="1.6" />
                <path d="M8 12 L13 12 M23 12 L28 12 M8 18 L13 18 M23 18 L28 18" stroke="#FF7D45" strokeWidth="2" strokeLinecap="round" />
                <circle cx="18" cy="9" r="3" fill="#FDE68A" />
              </>
            );
        }

      case 'accessory':
        switch (partId) {
          case 0: // Без обвеса
            return (
              <>
                <circle cx="18" cy="18" r="9.5" fill="none" stroke={dim} strokeWidth="1.6" strokeDasharray="3.5 3" />
                <line x1="12" y1="24" x2="24" y2="12" stroke={dim} strokeWidth="1.6" strokeLinecap="round" />
              </>
            );
          case 1: // Сенсорный шпиль
            return (
              <>
                <path d="M18 7 L21 28 L15 28 Z" fill={dim} stroke={main} strokeWidth="1.5" />
                <path d="M11 12 A8 8 0 0 1 25 12" fill="none" stroke={glow} strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="18" cy="7" r="2.2" fill={body} />
              </>
            );
          case 2: // Генератор щита
            return (
              <>
                <path
                  d="M18 6 L28 11 L27 21 C27 26 18 30 18 30 C18 30 9 26 9 21 L8 11 Z"
                  fill={dim}
                  stroke="#4ADE80"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <circle cx="18" cy="18" r="4" fill="#4ADE80" opacity="0.85" />
              </>
            );
          case 3: // Грузовые контейнеры
            return (
              <>
                <rect x="7" y="10" width="9.5" height="16" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <rect x="19.5" y="10" width="9.5" height="16" rx="2" fill={dim} stroke={main} strokeWidth="1.5" />
                <line x1="9" y1="15" x2="14.5" y2="15" stroke={body} strokeWidth="1.3" />
                <line x1="21.5" y1="15" x2="27" y2="15" stroke={body} strokeWidth="1.3" />
              </>
            );
          case 4: // Плазменный реактор
            return (
              <>
                <circle cx="18" cy="18" r="10" fill={dim} stroke={main} strokeWidth="1.6" />
                <path d="M19 10 L13.5 19 L18 19 L17 26 L22.5 17 L18 17 Z" fill="#F5C242" />
              </>
            );
          default: // 5: Бортовые турели
            return (
              <>
                <circle cx="11" cy="21" r="4.5" fill={dim} stroke={main} strokeWidth="1.4" />
                <circle cx="25" cy="21" r="4.5" fill={dim} stroke={main} strokeWidth="1.4" />
                <line x1="11" y1="16.5" x2="11" y2="9" stroke="#FF7D45" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="25" y1="16.5" x2="25" y2="9" stroke="#FF7D45" strokeWidth="2.2" strokeLinecap="round" />
              </>
            );
        }

      case 'fuelTank':
        switch (partId) {
          case 0:
            return (
              <>
                <rect x="12" y="8" width="12" height="20" rx="5" fill={dim} stroke="#F5C242" strokeWidth="1.6" />
                <line x1="12" y1="15" x2="24" y2="15" stroke="#F5C242" strokeWidth="1.4" />
                <line x1="12" y1="21" x2="24" y2="21" stroke="#F5C242" strokeWidth="1.4" />
              </>
            );
          case 1:
            return (
              <>
                <rect x="7.5" y="8" width="9" height="20" rx="4" fill={dim} stroke="#F5C242" strokeWidth="1.5" />
                <rect x="19.5" y="8" width="9" height="20" rx="4" fill={dim} stroke="#F5C242" strokeWidth="1.5" />
                <rect x="16.5" y="16" width="3" height="4" fill={body} />
              </>
            );
          case 2:
            return (
              <>
                <rect x="6" y="9" width="7" height="18" rx="3" fill={dim} stroke="#38BDF8" strokeWidth="1.4" />
                <rect x="14.5" y="7" width="7" height="22" rx="3" fill={dim} stroke="#7CE2FF" strokeWidth="1.5" />
                <rect x="23" y="9" width="7" height="18" rx="3" fill={dim} stroke="#38BDF8" strokeWidth="1.4" />
              </>
            );
          default:
            return (
              <>
                <circle cx="18" cy="18" r="10.5" fill={dim} stroke="#C084FC" strokeWidth="1.7" />
                <circle cx="18" cy="18" r="5" fill="#F5C242" />
                <line x1="8" y1="18" x2="28" y2="18" stroke={body} strokeWidth="1.3" opacity="0.8" />
              </>
            );
        }

      case 'missilePod':
        switch (partId) {
          case 0: // ×2
            return (
              <>
                <rect x="8" y="10" width="20" height="16" rx="3.5" fill={dim} stroke="#FF7D45" strokeWidth="1.5" />
                <circle cx="14" cy="18" r="3" fill="#FF7D45" />
                <circle cx="22" cy="18" r="3" fill="#FF7D45" />
              </>
            );
          case 1: // ×3
            return (
              <>
                <rect x="7" y="9" width="22" height="18" rx="3.5" fill={dim} stroke="#FF7D45" strokeWidth="1.5" />
                <circle cx="18" cy="14" r="2.6" fill="#F5C242" />
                <circle cx="13" cy="21" r="2.6" fill="#FF7D45" />
                <circle cx="23" cy="21" r="2.6" fill="#FF7D45" />
              </>
            );
          case 2: // ×4
            return (
              <>
                <rect x="7" y="8" width="22" height="20" rx="3.5" fill={dim} stroke="#FF7D45" strokeWidth="1.5" />
                {[
                  [13.5, 14],
                  [22.5, 14],
                  [13.5, 22],
                  [22.5, 22],
                ].map(([cx, cy], idx) => (
                  <circle key={idx} cx={cx} cy={cy} r="2.5" fill="#FF7D45" />
                ))}
              </>
            );
          default: // ×6
            return (
              <>
                <rect x="5.5" y="8" width="25" height="20" rx="3.5" fill={dim} stroke="#C084FC" strokeWidth="1.6" />
                {[11.5, 18, 24.5].map((cx) => (
                  <g key={cx}>
                    <circle cx={cx} cy="14.2" r="2.1" fill="#F5C242" />
                    <circle cx={cx} cy="21.8" r="2.1" fill="#FF7D45" />
                  </g>
                ))}
              </>
            );
        }

      case 'terraformGun':
        switch (partId) {
          case 0:
            return (
              <>
                <rect x="14" y="13" width="8" height="15" rx="2" fill={dim} stroke="#4ADE80" strokeWidth="1.5" />
                <path d="M12 10 Q18 5 24 10" fill="none" stroke="#4ADE80" strokeWidth="1.8" strokeLinecap="round" />
              </>
            );
          case 1:
            return (
              <>
                <path d="M11 10 L11 19 L25 19 L25 10" fill="none" stroke="#FF7D45" strokeWidth="2.2" strokeLinecap="round" />
                <rect x="14" y="18" width="8" height="10" rx="2" fill={dim} stroke="#4ADE80" strokeWidth="1.5" />
                <circle cx="18" cy="12" r="3" fill="#38BDF8" />
              </>
            );
          default:
            return (
              <>
                <circle cx="18" cy="14" r="6" fill="#4ADE80" opacity="0.85" stroke={body} strokeWidth="1.4" />
                <ellipse cx="18" cy="14" rx="11" ry="3.8" fill="none" stroke="#38BDF8" strokeWidth="1.4" />
                <rect x="14" y="21" width="8" height="8" rx="2" fill={dim} stroke="#4ADE80" strokeWidth="1.4" />
              </>
            );
        }
    }
  };

  return (
    <svg
      viewBox="0 0 36 36"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {renderShape()}
    </svg>
  );
};
