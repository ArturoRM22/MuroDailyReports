// Form layout mirrors the sheet's sections, ordered as the employee fills it.
export type FieldDef = { name: string; label: string };
export type FieldGroup = { title: string; fields: FieldDef[] };

export const DAY_FIELD_GROUPS: FieldGroup[] = [
  {
    title: "Precios del día",
    fields: [
      { name: "tortilla_price", label: "Precio kilo de tortillas" },
      { name: "taco_rate", label: "Taco" },
      { name: "restaurant_rate", label: "Restaurante" },
      { name: "masa_price", label: "Masa" },
    ],
  },
  {
    title: "Nixtamal y maíz",
    fields: [
      { name: "nix_cans_yesterday", label: "Botes que sobraron ayer" },
      { name: "corn_sacks_yesterday", label: "Bultos de maíz de ayer" },
      { name: "nix_cans_leftover", label: "Nixtamal sobró" },
      { name: "nix_cans_out", label: "Salida nixtamal" },
      { name: "nix_cans_in", label: "Entrada nixtamal" },
      { name: "nix_cans_hot", label: "Nixtamal caliente" },
      { name: "corn_sacks_tomorrow", label: "Bultos de maíz para mañana" },
      { name: "corn_inv_yesterday", label: "Inventario: maíz de ayer" },
      { name: "corn_inv_in", label: "Inventario: entrada de maíz" },
      { name: "corn_inv_cruz", label: "Inventario: Cruz" },
      { name: "corn_inv_muro", label: "Inventario: Muro" },
    ],
  },
  {
    title: "Maseca",
    fields: [
      { name: "maseca_yesterday_sacks", label: "Sobró ayer (bultos)" },
      { name: "maseca_yesterday_loose_kg", label: "Sobró ayer (kg sueltos)" },
      { name: "maseca_in_sacks", label: "Entrada (bultos)" },
      { name: "maseca_in_loose_kg", label: "Entrada (kg sueltos)" },
      { name: "maseca_out_sacks", label: "Salida de hoy (bultos)" },
      { name: "maseca_out_loose_kg", label: "Salida de hoy (kg sueltos)" },
      { name: "maseca_left_sacks", label: "Sobraron (bultos)" },
      { name: "maseca_left_loose_kg", label: "Sobraron (kg sueltos)" },
    ],
  },
  {
    title: "Harina",
    fields: [
      { name: "harina_yesterday_sacks", label: "Sobró ayer (bultos)" },
      { name: "harina_yesterday_loose_kg", label: "Sobró ayer (kg sueltos)" },
      { name: "harina_left_sacks", label: "Sobró hoy (bultos)" },
      { name: "harina_left_loose_kg", label: "Sobró hoy (kg sueltos)" },
    ],
  },
  {
    title: "Entradas",
    fields: [
      { name: "in_aluminio_kg", label: "Kilos en aluminio" },
      { name: "in_tortilla_kg", label: "Entrada kilos de tortillas" },
      { name: "in_masa_kg", label: "Entrada kilos de masa" },
      { name: "masa_sold_kg", label: "Kilos de masa vendida" },
      { name: "customer_payments", label: "Pagos pendientes de clientes" },
      { name: "kilo25_kg", label: "Kilo a 25" },
    ],
  },
  {
    title: "Salidas",
    fields: [
      { name: "waste_masa_kg", label: "Desperdicio de masa" },
      { name: "waste_tortilla_kg", label: "Desperdicio de tortillas" },
      { name: "customers_owe", label: "Clientes que deben" },
      { name: "out_masa_kg", label: "Salida kilos de masa" },
      { name: "out_tortilla_kg", label: "Salida kilos de tortillas" },
      { name: "unsold_kg", label: "Kilos que no se vendieron" },
      { name: "other_kg", label: "Otros kilos" },
      { name: "taco_kg", label: "Taco a 21 (kg)" },
      { name: "restaurant_kg", label: "Kilos a restaurantes" },
    ],
  },
  {
    title: "Cierre",
    fields: [
      { name: "routes_kg", label: "Rutas" },
      { name: "taco_sales", label: "Taco (pesos)" },
      { name: "counter_sales", label: "Venta del mostrador" },
    ],
  },
];

export const ALL_DAY_FIELDS = DAY_FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.name));

// Matches DailyReportSerializer.PRICE_DEFAULTS on the backend: when a report
// is created without prices, the server fills them from the settings row.
export const PRICE_DEFAULTS: Record<string, string> = {
  tortilla_price: "default_tortilla_price",
  taco_rate: "default_taco_rate",
  restaurant_rate: "default_restaurant_rate",
  masa_price: "default_masa_price",
};

export type ResultDef = { key: string; label: string; money: boolean };

export const RESULT_DEFS: ResultDef[] = [
  { key: "production_kg", label: "Producción", money: false },
  { key: "corn_kg", label: "Maíz usado", money: false },
  { key: "corn_tortilla_kg", label: "Tortilla de maíz", money: false },
  { key: "maseca_bags_used", label: "Maseca usada (bultos)", money: false },
  { key: "maseca_tortilla_kg", label: "Tortilla de maseca", money: false },
  { key: "harina_bags_used", label: "Harina usada (bultos)", money: false },
  { key: "harina_tortilla_kg", label: "Tortilla de harina", money: false },
  { key: "harina_money", label: "Harina (dinero)", money: true },
  { key: "expenses_total", label: "Gastos", money: true },
  { key: "orders_total", label: "Pedidos", money: true },
  { key: "total_in", label: "Total entradas", money: true },
  { key: "total_out", label: "Total salidas", money: true },
  { key: "sales_before_adjustments", label: "Venta antes de ajustes", money: true },
  { key: "expected_sales", label: "Venta esperada", money: true },
  { key: "actual_sales", label: "Venta real", money: true },
  { key: "difference", label: "Diferencia", money: true },
];
