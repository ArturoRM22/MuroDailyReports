import { DAY_FIELD_GROUPS } from "../reports/fields";

type DayFormProps = {
  values: Record<string, string>;
  errors: Record<string, string>;
  onChange: (name: string, value: string) => void;
  disabled: boolean;
};

export function DayForm({ values, errors, onChange, disabled }: DayFormProps) {
  return (
    <div className="flex flex-col gap-4">
      {DAY_FIELD_GROUPS.map((group) => (
        <section
          key={group.title}
          className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="mb-3 text-base font-semibold text-slate-800">{group.title}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {group.fields.map((field) => {
              const error = errors[field.name];
              return (
                <label key={field.name} className="flex flex-col gap-1 text-xs text-slate-500">
                  <span>{field.label}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={values[field.name] ?? ""}
                    onChange={(e) => onChange(field.name, e.target.value)}
                    disabled={disabled}
                    aria-invalid={error ? true : undefined}
                    className={`w-full rounded border bg-white px-2 py-1 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-300 disabled:bg-slate-100 disabled:text-slate-500 ${
                      error ? "border-red-500" : "border-slate-300"
                    }`}
                  />
                  {error && <small className="text-xs text-red-700">{error}</small>}
                </label>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
