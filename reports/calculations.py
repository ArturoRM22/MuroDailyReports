"""
Cálculos del reporte diario -- port of "Formato Revisado.xlsx".

Pure module: no DB writes, no side effects. Everything is Decimal; blank
inputs count as 0, exactly like an empty Excel cell. Every line cites the
cell of the sheet it was ported from so future readers can trace it.

Sheet quirks ported as-is (do NOT "fix" without checking against a real day):
- I15: harina tortilla kg = bags_used * harina_sack_kg * harina_yield. The
  sheet wrote the *2 literally; it lives on as settings.harina_yield.
- C24: "Kilos de masa vendida" is added to total_in RAW (kg treated as pesos,
  no multiplication in the sheet).
- C11 (Salida nixtamal), C13 (Nixtamal caliente) and C25 (Pagos pendientes de
  clientes) have blank formulas in the sheet: they contribute 0.
- I8: maseca_bags_used = yesterday - out - left. maseca_in_* is NOT part of
  the formula in the sheet.
- I34: production = corn + maseca tortilla kg. Harina tortilla kg is NOT part
  of production in the sheet (it enters the totals as money via C20 = I17).
"""
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP

ZERO = Decimal("0")


@dataclass(frozen=True)
class Results:
    """Exactly the stored result columns (same names as DailyReport)."""

    corn_kg: Decimal
    corn_tortilla_kg: Decimal
    maseca_bags_used: Decimal
    maseca_tortilla_kg: Decimal
    harina_bags_used: Decimal
    harina_tortilla_kg: Decimal
    harina_money: Decimal
    expenses_total: Decimal
    orders_total: Decimal
    total_in: Decimal
    total_out: Decimal
    sales_before_adjustments: Decimal
    production_kg: Decimal
    expected_sales: Decimal
    actual_sales: Decimal
    difference: Decimal
    warnings: tuple = ()


# Every stored result column, in one place. Adding an intermediate later =
# one dataclass field + one model column + one migration. Nothing else.
RESULT_FIELDS = (
    "corn_kg", "corn_tortilla_kg",
    "maseca_bags_used", "maseca_tortilla_kg",
    "harina_bags_used", "harina_tortilla_kg", "harina_money",
    "expenses_total", "orders_total", "total_in", "total_out",
    "sales_before_adjustments",
    "production_kg", "expected_sales", "actual_sales", "difference",
)

# Money columns (2 decimals); every other result is a quantity (3 decimals).
MONEY_RESULT_FIELDS = frozenset({
    "harina_money", "expenses_total", "orders_total", "total_in",
    "total_out", "sales_before_adjustments",
    "expected_sales", "actual_sales", "difference",
})

# Numbers an employee must not see: with expected_sales/difference visible
# they could tune inputs until the difference reads zero. Applied in the
# serializer's to_representation AND the preview view -- never in the frontend.
OWNER_ONLY_FIELDS = (
    "total_in", "total_out", "sales_before_adjustments",
    "expected_sales", "difference",
)

_PLACES = {name: (2 if name in MONEY_RESULT_FIELDS else 3) for name in RESULT_FIELDS}


def _d(value):
    """Blank -> 0 (Excel convention). Accepts Decimal/str/int/float."""
    if value is None or value == "":
        return ZERO
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _quantize(value, name):
    """Full precision everywhere; round once, per column, like Excel."""
    return value.quantize(Decimal(1).scaleb(-_PLACES[name]), rounding=ROUND_HALF_UP)


def results_as_dict(results):
    """Quantized dict for API responses -- the same numbers that get stored."""
    data = {name: _quantize(getattr(results, name), name) for name in RESULT_FIELDS}
    data["warnings"] = list(results.warnings)
    return data


def apply_results(report, results):
    """Set the quantized result attributes on a report instance. Does NOT save."""
    for name in RESULT_FIELDS:
        setattr(report, name, _quantize(getattr(results, name), name))


# ---- steps -----------------------------------------------------------------

def calc_corn(report, settings):
    """C14 (kg used) and C15 (tortilla kg)."""
    can = _d(settings.nixtamal_can_kg)                     # 10.5 kg per bote
    sack = _d(settings.corn_sack_kg)                       # 50 kg per bulto
    corn_kg = (
        _d(report.nix_cans_yesterday) * can                # C8
        + _d(report.corn_sacks_yesterday) * sack           # C9
        - _d(report.nix_cans_leftover) * can               # C10 (negative in the sheet)
        # C11 (Salida nixtamal) and C13 (Nixtamal caliente): blank formulas
        # in the sheet -- they contribute 0.
        + _d(report.nix_cans_in) * can                     # C12
    )
    return corn_kg, corn_kg * _d(settings.corn_yield)      # C15 = C14 * 1.53


def calc_maseca(report, settings):
    """I8 (bags used) and I9 (tortilla kg)."""
    sack = _d(settings.maseca_sack_kg)                     # 20 kg
    yesterday = (_d(report.maseca_yesterday_sacks)
                 + _d(report.maseca_yesterday_loose_kg) / sack)   # I5 = F5+H5
    out = (_d(report.maseca_out_sacks)
           + _d(report.maseca_out_loose_kg) / sack)               # I6
    left = (_d(report.maseca_left_sacks)
            + _d(report.maseca_left_loose_kg) / sack)             # I7
    bags = yesterday - out - left                          # I8 = I5-I6-I7
    return bags, bags * _d(settings.maseca_yield)          # I9 = I8 * 39


def calc_harina(report, settings):
    """I13-I14 (bags used), I15 (tortilla kg) and I17 (money)."""
    sack = _d(settings.harina_sack_kg)                     # 25 today; old rows keep 44
    yesterday = (_d(report.harina_yesterday_sacks)
                 + _d(report.harina_yesterday_loose_kg) / sack)   # I13
    left = (_d(report.harina_left_sacks)
            + _d(report.harina_left_loose_kg) / sack)             # I14
    bags = yesterday - left                                 # I13 - I14
    tortilla_kg = bags * sack * _d(settings.harina_yield)   # I15 = (I13-I14)*25*2
    money = tortilla_kg * _d(report.tortilla_price)         # I17 = I15 * B1
    return bags, tortilla_kg, money


def calc_money(report, settings, expenses_total, orders_total,
               harina_money, production_kg):
    """F42, J25, C27, C42, J36, J37, J40 and J41."""
    price = _d(report.tortilla_price)                       # B1
    masa_price = _d(report.masa_price)                      # B4

    total_in = (                                            # C27 = SUM(C20:C26)
        harina_money                                        # C20 = I17
        + _d(report.in_aluminio_kg) * _d(settings.aluminio_rate)   # C21 = B21*2
        + _d(report.in_tortilla_kg) * price                 # C22 = B22*B1
        + _d(report.in_masa_kg) * masa_price                # C23 = B23*B4
        + _d(report.masa_sold_kg)                           # C24 = B24 (raw, sheet as-is)
        # C25 (customer_payments): blank formula in the sheet -> 0
        + _d(report.kilo25_kg) * _d(settings.kilo25_rate)   # C26 = B26*5
    )

    total_out = (                                           # C42 = SUM(C32:C41)
        _d(report.waste_masa_kg) * masa_price               # C32 = B32*B4
        + _d(report.waste_tortilla_kg) * price              # C33 = B33*B1
        + expenses_total                                    # C34 = F42 (gastos)
        + _d(report.customers_owe)                          # C35 = B35
        + _d(report.out_masa_kg) * _d(settings.masa_out_rate)          # C36 = B36*21
        + _d(report.out_tortilla_kg) * price                # C37 = B37*B1
        + _d(report.unsold_kg) * price                      # C38 = B38*B1
        + _d(report.other_kg) * price                       # C39 = B39*B1
        + _d(report.taco_kg) * _d(report.taco_rate)         # C40 (typed in the sheet; taco_rate)
        + _d(report.restaurant_kg) * _d(report.restaurant_rate)        # C41 (29*4=116 there)
    )

    sales_before_adjustments = (
        (production_kg - _d(report.routes_kg)) * price      # J36 = (I34-I35)*B1
    )
    expected_sales = sales_before_adjustments - total_out + total_in    # J37
    actual_sales = _d(report.counter_sales) + _d(report.taco_sales)     # J40 = I40+J38+J39
    difference = actual_sales - expected_sales                          # J41 = J40-J37

    return {
        "expenses_total": expenses_total,               # F42 = SUM(F32:F41)
        "orders_total": orders_total,                   # J25 = SUM(J22:J24)
        "total_in": total_in,
        "total_out": total_out,
        "sales_before_adjustments": sales_before_adjustments,
        "expected_sales": expected_sales,
        "actual_sales": actual_sales,
        "difference": difference,
    }


def calculate(report, settings, expenses_total, orders_total):
    """Pure: returns Results. Blank -> 0; warnings never change the shape."""
    warnings = []

    corn_kg, corn_tortilla_kg = calc_corn(report, settings)
    maseca_bags, maseca_tortilla_kg = calc_maseca(report, settings)
    harina_bags, harina_tortilla_kg, harina_money = calc_harina(report, settings)

    # Data anomalies the sheet's user would eyeball. Structural quirks of the
    # port are documented in the module docstring, not repeated here.
    maseca_sack = _d(settings.maseca_sack_kg)
    if (_d(report.maseca_left_sacks) + _d(report.maseca_left_loose_kg) / maseca_sack
            > _d(report.maseca_yesterday_sacks) + _d(report.maseca_yesterday_loose_kg) / maseca_sack):
        warnings.append("Maseca: los bultos que sobraron exceden los disponibles.")
    harina_sack = _d(settings.harina_sack_kg)
    if (_d(report.harina_left_sacks) + _d(report.harina_left_loose_kg) / harina_sack
            > _d(report.harina_yesterday_sacks) + _d(report.harina_yesterday_loose_kg) / harina_sack):
        warnings.append("Harina: los bultos que sobraron exceden los disponibles.")
    if _d(report.counter_sales) == 0:
        warnings.append("La venta del mostrador es 0.")

    money = calc_money(report, settings, expenses_total, orders_total,
                       harina_money, corn_tortilla_kg + maseca_tortilla_kg)

    return Results(
        corn_kg=corn_kg,
        corn_tortilla_kg=corn_tortilla_kg,
        maseca_bags_used=maseca_bags,
        maseca_tortilla_kg=maseca_tortilla_kg,
        harina_bags_used=harina_bags,
        harina_tortilla_kg=harina_tortilla_kg,
        harina_money=harina_money,
        production_kg=corn_tortilla_kg + maseca_tortilla_kg,   # I34 = C15+I9
        warnings=tuple(warnings),
        **money,
    )


def validate_for_close(report, overrides=None):
    """
    Stricter than preview: closing freezes the day, so nothing may be left
    negative. Returns a list of Spanish error strings (empty = OK).
    """
    from .models import DailyReport   # local import: keeps this module import-light

    overrides = overrides or {}
    errors = []
    for f in DailyReport._meta.concrete_fields:
        if f.name in RESULT_FIELDS or f.get_internal_type() != "DecimalField":
            continue
        value = _d(overrides.get(f.name, getattr(report, f.name)))
        if value < 0:
            errors.append(f"{f.verbose_name}: no puede ser negativo.")
    return errors
