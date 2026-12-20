import { api } from "./client";
import type { Branch } from "../types";

export function getBranches(): Promise<Branch[]> {
  return api<Branch[]>("/branches/");
}

export function createBranch(body: { name: string }): Promise<Branch> {
  return api<Branch>("/branches/", { method: "POST", body });
}

export function updateBranch(
  id: number,
  body: Partial<{ name: string; is_active: boolean }>,
): Promise<Branch> {
  return api<Branch>(`/branches/${id}/`, { method: "PATCH", body });
}

// Delete is a soft delete on the backend (is_active = false).
export function deactivateBranch(id: number): Promise<void> {
  return api<void>(`/branches/${id}/`, { method: "DELETE" });
}
