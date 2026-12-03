import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

interface GrnDateTimePickerProps {
  value: string; // YYYY-MM-DDTHH:mm
  disabled?: boolean;
  onChange: (next: string) => void;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

const parseIsoLocal = (val: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(val || '');
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1, // 0-indexed
      day: Number(match[3]),
      hour: Number(match[4]),
      minute: Number(match[5]),
    };
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(),
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
  };
};

const formatIsoLocal = (y: number, m: number, d: number, hh: number, mm: number) =>
  `${y}-${pad2(m + 1)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}`;

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const GrnDateTimePicker: FC<GrnDateTimePickerProps> = ({
  value,
  disabled = false,
  onChange,
}) => {
  const parsed = parseIsoLocal(value);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const handleOpenToggle = () => {
    if (disabled) return;
    if (!open) {
      const p = parseIsoLocal(value);
      setViewYear(p.year);
      setViewMonth(p.month);
    }
    setOpen((prev) => !prev);
  };

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayJs = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
  const leadingBlanks = (firstDayJs + 6) % 7; // Mon=0..Sun=6

  const calendarCells: Array<number | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const now = new Date();
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();
  const nowDay = now.getDate();
  const nowHour = now.getHours();
  const nowMinute = now.getMinutes();

  const isNextMonthFuture =
    viewYear > nowYear || (viewYear === nowYear && viewMonth >= nowMonth);

  const isSelectedToday =
    parsed.year === nowYear &&
    parsed.month === nowMonth &&
    parsed.day === nowDay;

  const isDayInFuture = (y: number, m: number, d: number) =>
    y > nowYear ||
    (y === nowYear && m > nowMonth) ||
    (y === nowYear && m === nowMonth && d > nowDay);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isNextMonthFuture) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    if (isDayInFuture(viewYear, viewMonth, day)) return;
    let nextHour = parsed.hour;
    let nextMinute = parsed.minute;
    if (viewYear === nowYear && viewMonth === nowMonth && day === nowDay) {
      if (nextHour > nowHour) {
        nextHour = nowHour;
        nextMinute = nowMinute;
      } else if (nextHour === nowHour && nextMinute > nowMinute) {
        nextMinute = nowMinute;
      }
    }
    onChange(formatIsoLocal(viewYear, viewMonth, day, nextHour, nextMinute));
  };

  const handleSelectToday = () => {
    const current = new Date();
    setViewYear(current.getFullYear());
    setViewMonth(current.getMonth());
    onChange(
      formatIsoLocal(
        current.getFullYear(),
        current.getMonth(),
        current.getDate(),
        current.getHours(),
        current.getMinutes()
      )
    );
  };

  const displayText = `${pad2(parsed.day)}/${pad2(parsed.month + 1)}/${parsed.year} ${pad2(parsed.hour)}:${pad2(parsed.minute)}`;

  const years: number[] = [];
  for (let y = 2020; y <= nowYear; y++) years.push(y);

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <button
        type="button"
        disabled={disabled}
        onClick={handleOpenToggle}
        aria-label="Chọn ngày giờ nhập"
        style={{
          width: '100%',
          height: 30,
          padding: '0 8px',
          borderRadius: 6,
          border: open ? '1px solid #0066FF' : '1px solid #cbd5e1',
          backgroundColor: disabled ? '#f8fafc' : '#ffffff',
          color: '#0f172a',
          fontSize: 12,
          fontFamily: "'JetBrains Mono', Consolas, monospace",
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          cursor: disabled ? 'default' : 'pointer',
          boxSizing: 'border-box',
        }}
      >
        <span>{displayText}</span>
        <Calendar size={14} color="#64748b" />
      </button>

      {open && !disabled && (
        <div
          role="dialog"
          aria-label="Bảng chọn ngày giờ nhập"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            right: 0,
            zIndex: 850,
            width: 304,
            backgroundColor: '#FFFFFF',
            border: '1px solid #DBE9FE',
            borderRadius: 8,
            boxShadow: '0 16px 38px rgba(0, 30, 90, 0.16)',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {/* Month / Year Select Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
            }}
          >
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Tháng trước"
              style={{
                width: 28,
                height: 28,
                borderRadius: 6,
                border: '1px solid #E2E8F0',
                backgroundColor: '#F8FAFC',
                color: '#334155',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <ChevronLeft size={14} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
              <select
                value={viewMonth}
                aria-label="Chọn tháng"
                onChange={(e) => setViewMonth(Number(e.target.value))}
                style={{
                  flex: 1,
                  height: 28,
                  padding: '0 6px',
                  borderRadius: 8,
                  border: '1px solid #CBD5E1',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#0f172a',
                  backgroundColor: '#FFFFFF',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {Array.from({ length: 12 }, (_, m) => (
                  <option key={m} value={m} disabled={viewYear === nowYear && m > nowMonth}>
                    Tháng {m + 1}
                  </option>
                ))}
              </select>

              <select
                value={viewYear}
                aria-label="Chọn năm"
                onChange={(e) => {
                  const nextY = Number(e.target.value);
                  setViewYear(nextY);
                  if (nextY === nowYear && viewMonth > nowMonth) {
                    setViewMonth(nowMonth);
                  }
                }}
                style={{
                  width: 78,
                  height: 28,
                  padding: '0 6px',
                  borderRadius: 8,
                  border: '1px solid #CBD5E1',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#0f172a',
                  backgroundColor: '#FFFFFF',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              disabled={isNextMonthFuture}
              aria-label="Tháng sau"
              style={{
                width: 28,
                height: 28,
                borderRadius: 6,
                border: '1px solid #E2E8F0',
                backgroundColor: isNextMonthFuture ? '#F1F5F9' : '#F8FAFC',
                color: isNextMonthFuture ? '#CBD5E1' : '#334155',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: isNextMonthFuture ? 'not-allowed' : 'pointer',
              }}
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Calendar Date Table */}
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              textAlign: 'center',
              fontSize: 12,
            }}
          >
            <thead>
              <tr>
                {WEEKDAYS.map((wd) => (
                  <th
                    key={wd}
                    style={{
                      padding: '4px 0',
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#64748b',
                    }}
                  >
                    {wd}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.ceil(calendarCells.length / 7) }, (_, rowIdx) => (
                <tr key={rowIdx}>
                  {Array.from({ length: 7 }, (_, colIdx) => {
                    const dayNum = calendarCells[rowIdx * 7 + colIdx] ?? null;
                    if (!dayNum) {
                      return <td key={colIdx} style={{ padding: 2 }} />;
                    }
                    const isSelected =
                      viewYear === parsed.year &&
                      viewMonth === parsed.month &&
                      dayNum === parsed.day;
                    const isFuture = isDayInFuture(viewYear, viewMonth, dayNum);
                    return (
                      <td key={colIdx} style={{ padding: 2 }}>
                        <button
                          type="button"
                          disabled={isFuture}
                          onClick={() => handleSelectDay(dayNum)}
                          title={isFuture ? 'Không thể chọn ngày trong tương lai' : undefined}
                          style={{
                            width: 32,
                            height: 28,
                            borderRadius: 6,
                            border: 'none',
                            backgroundColor: isSelected ? '#0066FF' : 'transparent',
                            color: isSelected
                              ? '#FFFFFF'
                              : isFuture
                                ? '#CBD5E1'
                                : '#0f172a',
                            fontWeight: isSelected ? 700 : 500,
                            fontSize: 12,
                            cursor: isFuture ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {dayNum}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {/* Hour / Minute Select + Footer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingTop: 8,
              borderTop: '1px solid #F1F5F9',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Clock size={13} color="#64748b" />
              <select
                value={parsed.hour}
                aria-label="Chọn giờ"
                onChange={(e) => {
                  const nextH = Number(e.target.value);
                  const nextM =
                    isSelectedToday && nextH === nowHour && parsed.minute > nowMinute
                      ? nowMinute
                      : parsed.minute;
                  onChange(
                    formatIsoLocal(
                      parsed.year,
                      parsed.month,
                      parsed.day,
                      nextH,
                      nextM
                    )
                  );
                }}
                style={{
                  height: 26,
                  padding: '0 4px',
                  borderRadius: 6,
                  border: '1px solid #CBD5E1',
                  fontSize: 11.5,
                  fontFamily: "'JetBrains Mono', Consolas, monospace",
                  color: '#0f172a',
                  backgroundColor: '#FFFFFF',
                }}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h} disabled={isSelectedToday && h > nowHour}>
                    {pad2(h)}
                  </option>
                ))}
              </select>
              <span style={{ fontWeight: 700, color: '#64748b' }}>:</span>
              <select
                value={parsed.minute}
                aria-label="Chọn phút"
                onChange={(e) =>
                  onChange(
                    formatIsoLocal(
                      parsed.year,
                      parsed.month,
                      parsed.day,
                      parsed.hour,
                      Number(e.target.value)
                    )
                  )
                }
                style={{
                  height: 26,
                  padding: '0 4px',
                  borderRadius: 6,
                  border: '1px solid #CBD5E1',
                  fontSize: 11.5,
                  fontFamily: "'JetBrains Mono', Consolas, monospace",
                  color: '#0f172a',
                  backgroundColor: '#FFFFFF',
                }}
              >
                {Array.from({ length: 60 }, (_, m) => (
                  <option
                    key={m}
                    value={m}
                    disabled={isSelectedToday && parsed.hour === nowHour && m > nowMinute}
                  >
                    {pad2(m)}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={handleSelectToday}
                style={{
                  height: 26,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: '1px solid #DBE9FE',
                  backgroundColor: '#F0F6FF',
                  color: '#0066FF',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{
                  height: 26,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid #0066FF',
                  backgroundColor: '#0066FF',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Xong
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
