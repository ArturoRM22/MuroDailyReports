import type { ReportResults } from "../api/reports";
import { RESULT_DEFS } from "../reports/fields";

type ResultsPanelProps = {
  results: ReportResults | null;
  warnings: string[];
};

function formatValue(raw: unknown, money: boolean): string {
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(raw ?? "");
  return n.toFixed(money ? 2 : 3);
}

export function ResultsPanel({ results, warnings }: ResultsPanelProps) {
  if (!results) return null;

  const raw = results as Record<string, unknown>;
  // Owner-only fields are simply absent for employees: the server omits them.
  const visible = RESULT_DEFS.filter((def) => raw[def.key] !== undefined && raw[def.key] !== null);

  return (
    <aside className="sticky top-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-base font-semibold text-slate-800">Resultados</h2>
      <dl className="flex flex-col gap-1.5">
        {visible.map((def) => (
          <div key={def.key} className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="text-slate-500">{def.label}</dt>
            <dd
              className={`m-0 tabular-nums ${
                def.money ? "font-semibold text-slate-800" : "text-slate-700"
              }`}
            >
              {formatValue(raw[def.key], def.money)}
            </dd>
          </div>
        ))}
      </dl>
      {warnings.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-amber-700">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </aside>
  );
}
