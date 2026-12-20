import { ApiError } from "./client";

export type ParsedError = {
  message: string | null;
  fields: Record<string, string>;
};

// Turns a DRF error body ({detail}, {field: ["msg"]}, or the close gate's
// {detail, errors}) into a general message plus per-field messages.
export function parseApiError(err: unknown): ParsedError {
  if (!(err instanceof ApiError)) {
    return { message: "Ocurrió un error inesperado.", fields: {} };
  }
  const data = (err.data && typeof err.data === "object" ? err.data : {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  let message: string | null = null;

  if (typeof data.detail === "string") message = data.detail;
  if (Array.isArray(data.errors)) {
    const list = data.errors.map(String).join(" ");
    message = message ? `${message} ${list}` : list;
  }
  for (const [key, value] of Object.entries(data)) {
    if (key === "detail" || key === "errors") continue;
    const text = Array.isArray(value)
      ? value.map(String).join(" ")
      : typeof value === "string" ? value : "";
    if (!text) continue;
    if (key === "non_field_errors") message = message ? `${message} ${text}` : text;
    else fields[key] = text;
  }
  if (!message && Object.keys(fields).length === 0) message = err.message;
  return { message, fields };
}
