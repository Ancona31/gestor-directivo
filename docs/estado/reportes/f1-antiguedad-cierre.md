# F1 · Cierre de la antigüedad sin falseo

Rama local `f1-antiguedad-cierre`, desde `origin/foundation` 5205f13. Fusioné `foundation` hasta 28ae076 (solo un documento, sin conflictos). No hice push.

Migraciones:

- `0143_no_aplica_hereda.sql`
- `0144_protocolo_y_egreso_reabren.sql`

Pruebas adversarias: `supabase/tests/143_antiguedad_cierre.sql`.

## 1. «No aplica» ya no reinicia el contador

**Regla en la base.** Está en el disparador de nacimiento de 0141, regla 3 ampliada. Al pedir a mano un pendiente, manda el **último cierre del mismo pendiente** en la estancia que no se haya reabierto:

| Cómo se cerró | El nuevo |
|---|---|
| Sin hacerse (`cancelado`: «No aplica», «Sin protocolo», «Envío cancelado», «Al egreso: ya no aplica») | **Hereda el nacimiento, sin importar el tiempo** |
| Hecho (o «se resuelve en consulta externa») | Hereda solo dentro de 10 min (deshacer). Días después es nuevo y nace hoy, como un segundo ECG |
| Anulado (agregado por error, 0141) | Hereda solo dentro de 10 min |

**Por qué lo anulado no hereda pasado el plazo.** El personal solo anula lo que agregó y en sus primeros 10 minutos, así que no sirve para reiniciar nada. Además, lo anulado por error («No se pidió», «Paciente equivocado») no debe pasarle días de antigüedad a una petición legítima posterior.

**«El mismo» en pendientes libres** («Otro», «Lab especial»): mismo tipo y mismo texto normalizado. Normalizar = sin mayúsculas, sin acentos y con los espacios colapsados (`app.texto_pendiente_normalizado`, que solo usa el disparador). «Interconsulta a Cardiología» y «  INTERCONSULTA a cardiologia » son el mismo; «… a Neumología» es otro.

**«No aplica»** (`fn_decidir_pendiente` con `no_aplica` y `fn_cancelar_pendiente`):

- exige motivo corto (1 a 120 caracteres), y queda quién y cuándo;
- **decisión tomada, la que propusiste:** pasados 10 minutos de vida del pendiente (desde su nacimiento), el personal solo marca «No aplica» en los que agregó él. En los demás, incluidos los que nacen solos, solo el jefe. Es igual que anular;
- la decisión `anulado` ya no entra por aquí: se anula con su propia operación.

**En el historial** se ve «No aplica 30 nov · motivo · quién», como el anulado.

**Hoy ninguna pantalla ofrece «No aplica» por pendiente.** Solo existe en el egreso, que pone su propio motivo («Al egreso: ya no aplica»). La regla y el motivo viven en la base. Por eso no hice lista de un toque en la interfaz; cuando se agregue la pantalla, ya tiene su regla.

**Vía extra que cerré:** egresar con «Ya se resolvieron» (o «ya no aplican») y luego **deshacer el egreso**. Antes, lo que ese egreso cerró se quedaba cerrado, y al volver a pedirlo nacía de nuevo. Ahora `fn_deshacer_egreso` lo reabre con su nacimiento.

## 2. «Sin protocolo» → «Requiere protocolo» (bug previo)

`fn_requiere_protocolo(true)` reabre, como reapertura encadenada (0141), los renglones que canceló «Sin protocolo»:

- vuelven abiertos con su nacimiento original;
- lo que nunca existió nace por la regla, como siempre;
- repetirlo no duplica nada.

**Prueba:** los mismos tipos abiertos con los mismos nacimientos (de hace 5 días), antes y después.

## 3. «‹ Inicio» duplicado

`Pantalla` acepta `volver.soloTelefono`. La vista completa de pendientes antiguos lo usa: en escritorio solo queda el «Inicio» de la barra superior (lo comprueba la E2E) y en el teléfono sigue el volver.

## Pruebas adversarias (143)

Cada vía, intentada por un residente:

- «No aplica» de otro pasado el plazo: 42501.
- «No aplica» de un renglón del protocolo: 42501.
- Sin motivo, motivo de espacios o de más de 120 caracteres: 22023.
- La decisión `anulado` por `fn_decidir_pendiente`: 22023.
- El creador sí puede, y queda en el historial con motivo, quién y cuándo. Otro residente sí puede dentro de los 10 minutos de vida.
- «No aplica» hace 3 días y volver a pedirlo con otra escritura: hereda. Otro texto: nace hoy.
- Curación hecha hace 2 días: la nueva nace hoy.
- VPO marcada «No aplica» por el jefe hace 2 días: el residente la vuelve a pedir y hereda los 5 días.
- Anulado por error hace 2 días: la petición nueva nace hoy.
- «Sin protocolo» y «Requiere protocolo»: mismos renglones y nacimientos; idempotente.
- Egresar con «resueltos» y deshacer: mismos pendientes y nacimientos.

Ajusté `044_censo_decisiones.sql`: cancelaba VPO/VPA sin motivo y ahora lo pasa.

## Verificación

| Verificación | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas --maxWorkers=3` | 583 pasan |
| `npm run build` | compila |
| `npm run verificar` | migraciones en orden, frontera limpia, sin secretos |
| `formato:verificar` | todo con formato |
| `BD_LOCAL=antig npm run bd:todo` | **43 ✓, 0 ✗** |
| `scripts/bd-reloj.sh` 07:05 · 00:10 · 30-nov 23:50 | **129 ✓, 0 ✗** (43 por hora, incluida 143) |
| `supabase:probar` (base recién reiniciada) | **43 ✓, 0 ✗** |
| `src/tipos/bd.ts` | regenerado con la CLI |
| E2E completa (`--workers=3`, incluye WebKit-iPhone) | **139 pasan, 0 fallan, 40 omitidas** |
| `npm run e2e:primer-arranque` | 6 pasan, 2 omitidas |

En la corrida anterior de la E2E (en paralelo con `bd:todo`) falló una vez `censo-adjuntos.spec.ts:127`: el diálogo «Agregar laboratorio» no se cerró en 5 s. Corrida sola, 15/15. No la toqué, y la suite completa siguiente pasó sin fallas.

## Coordinación

`f1-otro-servicio-programar` (0150–0159) toca pendientes y protocolo. Mis migraciones reemplazan cuatro funciones con `create or replace`:

- `app.pendiente_nacimiento`
- `app.fn_decidir_pendiente`
- `app.fn_requiere_protocolo`
- `app.fn_deshacer_egreso`

Si esa rama también las reemplaza, debe partir de mis versiones (0143–0144), o se pierden estas reglas.

## Requiere decisión

1. ¿Una pantalla de «No aplica» por pendiente (con su lista de un toque) en el `⋯` de la ficha? Hoy no existe fuera del egreso.
