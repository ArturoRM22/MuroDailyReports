# Decisiones e implementaciones clave

Documento de referencia del backend (`reports`). Cada decisión se explica con la
**situación** que la motivó y el **porqué** de la solución elegida, para que el
contexto no se pierda con el tiempo.

La regla que unifica todo: **cada guardia vive en la capa más baja que puede
aplicarla** (modelo > serializador > vista), y **toda escritura de resultados
pasa por un solo punto** — así ningún flujo puede romper los invariantes.

---

## 1. APIViews planas (sin ViewSets ni routers)

**Situación:** esta app no es un CRUD genérico. Los reportes tienen compuerta de
cierre, ocultamiento de campos por rol y recálculo automático. Un ViewSet habría
obligado a meter todo eso en hacks de `get_serializer_class()` /
`perform_update()`.

**Porqué:** métodos explícitos (`get`, `patch`, `delete`) hacen los flujos
especiales legibles y auditables. Menos magia, más fácil de seguir para un
equipo pequeño.

## 2. Views/serializers como paquetes con re-exports

**Situación:** un día había 3 recursos; al siguiente 8 (`reports`, `expenses`,
`orders`, `users`, `branches`, `branch_settings`, `calculate`).

**Porqué:** un `serializers.py` plano con 12 serializadores se vuelve ilegible.
Separar por dominio mantiene cada archivo pequeño, y el `__init__.py` con
re-exports hizo que `urls.py` no cambiara — refactor de riesgo cero.

## 3. Un solo cálculo, solo en el servidor

**Situación:** la tentación sería duplicar las fórmulas del Excel en JavaScript
para que la UI se sienta instantánea.

**Porqué:** dos implementaciones de la misma matemática *van* a divergir (alguien
corrige una fórmula en un lado y olvida el otro). El servidor es la única fuente
de verdad; el frontend solo muestra. Fuente: `reports/calculations.py`, portado
literalmente de `Formato Revisado.xlsx` (peculiaridades documentadas en el
docstring del módulo).

## 4. Entrada en blanco = 0 (convención Excel)

**Situación:** el personal de la tortillería llena el formulario como llena el
Excel — dejar celdas vacías es normal ("hoy no compré maseca").

**Porqué:** tratar el blanco como error bloquearía la captura todo el día. La
convención del propio Excel es blanco = 0, así que se respeta el modelo mental
que el usuario ya tiene.

## 5. Cada resultado intermedio es su propia columna (read-only)

**Situación:** alguien pregunta "¿cuánta tortilla salió de *maseca* el 4 de
noviembre?" un mes después.

**Porqué:** si los resultados solo existieran como valores derivados, esa
pregunta exigiría re-ejecutar código viejo contra inputs viejos (los inputs se
editan, el código cambia — la historia se pierde). Almacenar cada intermedio da
auditoría gratis y permite mostrar cada número en el admin. Definidos una sola
vez en `RESULT_FIELDS` / `OWNER_ONLY_FIELDS` (`calculations.py`).

## 6. Empleados jamás ven `OWNER_ONLY_FIELDS` — filtrado en el servidor

**Situación:** la "diferencia" muestra lo que la caja *debió* tener vs. lo
contado — son datos de auditoría de robo. Un empleado curioso abriendo devtools
no debería verlos (con expected_sales/difference visibles podría ajustar inputs
hasta que la diferencia dé cero).

**Porqué:** ocultar en el frontend es cosmético (las respuestas se ven en la
pestaña Network). Los campos se eliminan en `to_representation` del serializador
**y** en la vista de preview: los datos **nunca salen del servidor** para
no-dueños. Vale para toda respuesta: list, detail, create, update, preview.

## 7. Empleados con scope a su sucursal

**Situación:** un empleado de Cruz Verde lista reportes o adivina un id.

**Porqué:** el filtro de sucursal va en el queryset, no como chequeo aparte: el
filtro **es** la autorización. Los datos de otra sucursal no dan 403 — dan 404,
como si no existieran. No hay forma de fugar información por ids adivinados.

## 8. Reportes cerrados congelados (guardia en `save()`, no solo en la vista)

**Situación:** un día "cerrado" es historia financiera — puede estar conciliado
contra la caja. Al mes siguiente alguien edita un input desde el admin o el
shell y los resultados cambian en silencio.

**Porqué:** el chequeo en la vista solo protege la API; la guardia a nivel de
modelo protege **todos** los escritores (admin, shell, código futuro). Reabrir
es una acción explícita del dueño que limpia `closed_at` y recalcula — así
reabrir nunca deja resultados obsoletos. Única excepción deliberada: el comando
de backfill vía `.update()` (ver #13).

## 9. Signals mantienen los resultados frescos (Expense/Order → recálculo)

**Situación:** la UX es autosave por fila: agregar un gasto → guardar → los
totales del reporte deben actualizarse de inmediato.

**Porqué:** sin signals, cada endpoint de hijo tendría que acordarse de
recalcular al padre. El signal hace que olvidarlo sea imposible — es un hook en
la frontera de la capa de BD, así cualquier escritor lo recibe.

## 10. `recalculate()` es el ÚNICO escritor de columnas de resultado

**Situación:** seis flujos distintos necesitan producir los mismos números:
crear/editar reporte, agregar/editar/borrar gasto, lo mismo con pedidos, cerrar
el día, reabrir. Cada uno tendría su propia versión del cálculo.

**Porqué:** una función concentra el candado (`select_for_update`), la
cuantización (ROUND_HALF_UP, una vez por columna, como Excel) y la regla de día
cerrado (no-op). Cuando se arregla un bug de escritura, un solo arreglo cubre
todos los flujos — los dos bugs del smoke test inicial (orden del cierre y el
`int 0` en cuantización) estaban en la ruta de escritura, y ambos se arreglaron
en un solo archivo. Nuance: `force=True` solo lo usa la compuerta de cierre,
porque cerrar debe escribir resultados finales **mientras la fila sigue
abierta** (la guardia de congelación los rechazaría después); el cambio de
status es una segunda escritura de solo dos campos, dentro de
`transaction.atomic()`.

## 11. Preview tolerante (`POST /reports/calculate/`)

**Situación:** el personal llena el formulario por la mañana; a medio día la
mitad de los campos sigue vacía.

**Porqué:** un preview que dé 400 por incompletitud los molestaría todo el día.
Solo rechaza números **no parseables** (p. ej. "abc") — esos son errores de
dedo, no incompletitud. Nada se persiste jamás: arma un pseudo-report
(`SimpleNamespace`), así los signals nunca disparan y no hay fila.

## 12. Compuerta de cierre: 400 → congelar → reabrir recalcula

**Situación:** el dueño intenta cerrar un día con `unsold_kg` negativo (typo) o
una diferencia de -12,000.

**Porqué:** cerrar convierte un borrador en un registro oficial. `validate_for_close()`
(nada negativo) fuerza a corregir los errores **mientras aún se puede editar**;
una vez congelado, el único camino de regreso es el reabrir explícito del dueño,
que además recalcula desde los inputs guardados.

## 13. El comando `recalculate_reports` escribe vía `.update()`

**Situación:** se corrige una fórmula cuando ya existen 200 reportes. `save()`
se negaría en los cerrados — por diseño.

**Porqué:** el backfill es la **única excepción deliberada, ruidosa y opt-in**:
registra `difference old -> new` por reporte, de modo que reescribir historia
sea visible, no silencioso. Flags: `--branch`, `--from`, `--to`,
`--include-closed`.

## 14. Configuración de harina por sucursal (`harina_sack_kg`, `harina_yield`)

**Situación:** el Excel tenía `*25*2` escrito a mano; el tamaño de bulto cambia
por sucursal/proveedor (default histórico era 44).

**Porqué:** cambiar el tamaño del bulto es una edición de la fila de
`BranchSettings`, no un cambio de código. `BranchSettings` se versiona con
`effective_from`: los reportes viejos conservan sus settings viejos, y la fila
vigente **nunca la elige el cliente** — la resuelve `settings_for(branch, date)`
en el servidor.

---

## Cómo verificar: `POST /reports/calculate/` desde Insomnia

Setup: `POST /reports/api-token-auth/` → header `Authorization: Token <token>`;
`GET /reports/branches/` para el id; confirmar que hay fila de settings vigente.

Casos en orden (del más simple al más específico), todos ya verificados en
Insomnia:

| # | Caso | Qué demuestra | Resultado esperado |
|---|------|---------------|--------------------|
| 1 | Solo `branch` + `report_date` | blanco = 0, preview tolerante | 200, todo en 0, aviso "La venta del mostrador es 0." |
| 2 | Repetir y luego `GET /reports/?date=...` | el preview no persiste nada | lista vacía |
| 3 | `counter_sales: 100` | fórmula de venta real (J39 en blanco) | `actual_sales: 100` = counter + taco |
| 4 | `nix_cans_yesterday: 5`, `corn_sacks_yesterday: 2` | settings resueltos en el servidor | `corn_kg: 152.5` (5×10.5+2×50), `corn_tortilla_kg: 233.325` (×1.53) |
| 5 | maseca (10 bultos + 5 sueltos, salida 2, sobran 3) y luego repetir con `maseca_in_sacks: 4` | portado literal de I8 | `bags_used: 5.25`, `tortilla_kg: 204.75`; **el resultado no cambia** con `in_*` (quirk) |
| 6 | harina (ayer 4, sobran 1, `tortilla_price: 22`) | settings por sucursal | `bags: 3`, `kg: 150` (3×25×2), `money: 3300` |
| 7 | Caso 6 + expenses `[50]` + orders `[200]` + `routes_kg: 50` + `in_tortilla_kg: 10` + ventas (100/50) | la cadena completa de dinero | `production: 438.075` (sin harina, quirk I34), `total_in: 3520`, `total_out: 50`, `expected: 12007.65`, `actual: 150`, `difference: -11857.65` |
| 8 | Caso 7 con token de empleado | `OWNER_ONLY_FIELDS` server-side | los 5 campos de dueño **ausentes** del JSON; `production_kg` presente |
| 9 | Empleado con `branch` de otra sucursal | scope = autorización | **404**, no 403 |
| 10 | `counter_sales: "abc"` | tolerante pero tipado | 400 con el campo culpable |
| 11 | Fecha anterior a la settings (p. ej. `2025-06-01`) | resolución de settings | 400 "No existe una configuración vigente" |
| 12 | Falta `branch` | compuerta barata | 400 "branch y report_date son obligatorios." |

Nuance conocido (pendiente de decisión): en el **preview**, un precio no enviado
queda en 0; al **guardar**, el serializador lo llena con los defaults de
settings. Preview ≠ save para precios faltantes — si molesta en la UI, hacer que
el preview también use los defaults es un cambio pequeño.

---

## Supuestos por validar con un día real

Peculiaridades del Excel portadas tal cual (cada una citada en
`calculations.py`); si alguna no cuadra con un día real, ajustar la línea citada:

- C11 (salida nixtamal), C13 (nixtamal caliente) y C25 (pagos pendientes)
  contribuyen **0** (fórmulas en blanco en la hoja).
- C24: la masa vendida entra a `total_in` **en bruto** (kg tratados como pesos).
- I8: el `in_*` de maseca **no** forma parte de los bultos usados.
- J39 en blanco → `venta_real = mostrador + taco` nada más.
