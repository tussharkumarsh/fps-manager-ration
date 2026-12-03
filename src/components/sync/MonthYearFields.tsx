import { getMonthName } from "@/lib/utils";

interface MonthYear {
  month: string;
  year: string;
}

/** The month dropdown and year box of a sync form (two grid cells). */
export function MonthYearFields({
  value, onChange, monthLabel, yearLabel,
}: {
  value: MonthYear;
  onChange: (value: MonthYear) => void;
  monthLabel: string;
  yearLabel: string;
}) {
  return (
    <>
      <div>
        <label className="text-xs font-semibold text-gray-500 block mb-1">{monthLabel}</label>
        <select value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })}
          className="input-field">
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {getMonthName(i + 1)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-xs font-semibold text-gray-500 block mb-1">{yearLabel}</label>
        <input value={value.year} onChange={(e) => onChange({ ...value, year: e.target.value })}
          className="input-field" />
      </div>
    </>
  );
}
