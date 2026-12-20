import { api } from "./client";

export type BranchSettingsRow = {
  id: number;
  branch: number;
  effective_from: string;
  [key: string]: string | number;
};

export const SETTINGS_FIELDS: { name: string; label: string }[] = [
  { name: "nixtamal_can_kg", label: "Kg por bote de nixtamal" },
  { name: "corn_sack_kg", label: "Kg por bulto de maíz" },
  { name: "corn_yield", label: "Rendimiento maíz" },
  { name: "maseca_sack_kg", label: "Kg por bulto de maseca" },
  { name: "maseca_yield", label: "Rendimiento maseca" },
  { name: "harina_sack_kg", label: "Kg por bulto de harina" },
  { name: "harina_yield", label: "Rendimiento harina" },
  { name: "default_tortilla_price", label: "Precio tortilla" },
  { name: "default_taco_rate", label: "Taco" },
  { name: "default_restaurant_rate", label: "Restaurante" },
  { name: "default_masa_price", label: "Masa" },
  { name: "aluminio_rate", label: "Tarifa aluminio" },
  { name: "kilo25_rate", label: "Tarifa kilo a 25" },
  { name: "masa_out_rate", label: "Tarifa salida masa" },
];

// Mirrors the model defaults, used only when a branch has no settings row yet.
export const SETTINGS_DEFAULTS: Record<string, string> = {
  nixtamal_can_kg: "10.5",
  corn_sack_kg: "50",
  corn_yield: "1.53",
  maseca_sack_kg: "20",
  maseca_yield: "39",
  harina_sack_kg: "25",
  harina_yield: "2",
  default_tortilla_price: "0",
  default_taco_rate: "0",
  default_restaurant_rate: "0",
  default_masa_price: "0",
  aluminio_rate: "2",
  kilo25_rate: "5",
  masa_out_rate: "21",
};

export function getBranchSettings(): Promise<BranchSettingsRow[]> {
  return api<BranchSettingsRow[]>("/branch_settings/");
}

export function createBranchSettings(body: Record<string, unknown>): Promise<BranchSettingsRow> {
  return api<BranchSettingsRow>("/branch_settings/", { method: "POST", body });
}
