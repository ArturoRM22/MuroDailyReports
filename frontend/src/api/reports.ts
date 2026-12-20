import { api } from "./client";

export type ResultValue = string | number;
export type Scalar = string | number | null;

export type ReportStatus = "open" | "closed";

// Owner-only fields are optional: the server omits them for employees.
export type ReportResults = {
  corn_kg: ResultValue;
  corn_tortilla_kg: ResultValue;
  maseca_bags_used: ResultValue;
  maseca_tortilla_kg: ResultValue;
  harina_bags_used: ResultValue;
  harina_tortilla_kg: ResultValue;
  harina_money: ResultValue;
  expenses_total: ResultValue;
  orders_total: ResultValue;
  production_kg: ResultValue;
  actual_sales: ResultValue;
  total_in?: ResultValue;
  total_out?: ResultValue;
  sales_before_adjustments?: ResultValue;
  expected_sales?: ResultValue;
  difference?: ResultValue;
  warnings?: string[];
};

export type Report = {
  id: number;
  branch: number;
  report_date: string;
  status: ReportStatus;
  branch_settings: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  warnings?: string[];
  [key: string]: Scalar | string[] | undefined;
};

const RESULT_KEYS = [
  "corn_kg", "corn_tortilla_kg", "maseca_bags_used", "maseca_tortilla_kg",
  "harina_bags_used", "harina_tortilla_kg", "harina_money", "expenses_total",
  "orders_total", "total_in", "total_out", "sales_before_adjustments",
  "production_kg", "expected_sales", "actual_sales", "difference",
] as const;

// Extracts only the result columns the server actually sent, so a closed or
// open report feeds the same ResultsPanel as a preview response.
export function resultsFromReport(report: Report): ReportResults {
  const out: Record<string, ResultValue> = {};
  for (const key of RESULT_KEYS) {
    const value = report[key];
    if (typeof value === "string" || typeof value === "number") out[key] = value;
  }
  return out as unknown as ReportResults;
}

export function findReport(branch: number, date: string): Promise<Report[]> {
  return api<Report[]>(`/reports/?branch=${branch}&date=${date}`);
}

export function createReport(body: Record<string, unknown>): Promise<Report> {
  return api<Report>("/reports/", { method: "POST", body });
}

export function patchReport(
  id: number,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Report> {
  return api<Report>(`/reports/${id}/`, { method: "PATCH", body, signal });
}

export function previewReport(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ReportResults> {
  return api<ReportResults>("/reports/calculate/", { method: "POST", body, signal });
}

export type ExpenseCategory =
  | "limpieza" | "gasolina" | "aceite" | "agua" | "bolsa" | "harina" | "otros";

export type Expense = {
  id: number;
  report: number;
  category: ExpenseCategory;
  amount: string;
  note: string;
};

export type ExpensePayload = {
  category?: string;
  amount?: string;
  note?: string;
};

export type Order = {
  id: number;
  report: number;
  customer_name: string;
  delivery_date: string | null;
  kg: string;
  address: string;
  delivery_time: string;
  cost: string;
};

export type OrderPayload = {
  customer_name?: string;
  delivery_date?: string | null;
  kg?: string;
  address?: string;
  delivery_time?: string;
  cost?: string;
};

export function getExpenses(reportId: number): Promise<Expense[]> {
  return api<Expense[]>(`/reports/${reportId}/expenses/`);
}

export function createExpense(
  reportId: number,
  body: ExpensePayload,
): Promise<{ expense: Expense; report: Report }> {
  return api(`/reports/${reportId}/expenses/`, { method: "POST", body });
}

export function updateExpense(
  reportId: number,
  id: number,
  body: ExpensePayload,
  signal?: AbortSignal,
): Promise<{ expense: Expense; report: Report }> {
  return api(`/reports/${reportId}/expenses/${id}/`, { method: "PATCH", body, signal });
}

export function deleteExpense(
  reportId: number,
  id: number,
): Promise<{ report: Report }> {
  return api(`/reports/${reportId}/expenses/${id}/`, { method: "DELETE" });
}

export function getOrders(reportId: number): Promise<Order[]> {
  return api<Order[]>(`/reports/${reportId}/orders/`);
}

export function createOrder(
  reportId: number,
  body: OrderPayload,
): Promise<{ order: Order; report: Report }> {
  return api(`/reports/${reportId}/orders/`, { method: "POST", body });
}

export function updateOrder(
  reportId: number,
  id: number,
  body: OrderPayload,
  signal?: AbortSignal,
): Promise<{ order: Order; report: Report }> {
  return api(`/reports/${reportId}/orders/${id}/`, { method: "PATCH", body, signal });
}

export function deleteOrder(
  reportId: number,
  id: number,
): Promise<{ report: Report }> {
  return api(`/reports/${reportId}/orders/${id}/`, { method: "DELETE" });
}
