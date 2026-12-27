## Qué cambia

El suplente de fuera (#343) en Piso. Depende del #343 y va después de él. Lo revisa Administrativo.

- **En sus fechas:** se ofrece y se acepta como médico tratante, del primer al último día de la ausencia que suple. El día es el de su servicio.
- **Fuera de ellas:** no se ofrece al ingresar ni al reasignar, y la base no lo acepta. Tampoco queda como tratante de quien ingresa tras una cirugía.
- **Al terminar, igual que una baja:** sus pacientes siguen a su nombre y a la vista de todos hasta que el jefe los reasigne. Sus pendientes siguen abiertos.
- **«Carga por médico»** cuenta también a quien ya no está (de baja o sin fechas), solo si aún lleva pacientes, con la nota «Ya no está en el servicio». Así el total cuadra con los pacientes del servicio. Al reasignar no se ofrece.

No entra al rol (#343). Los pendientes solo se asignan a residentes, así que ahí no cambia nada.

La regla vive en una sola función, `app.de_fuera_en_fechas`, que usan `medico_tratante_valido`, `datos_para_ingreso` y `carga_por_medico`. La base sirve igual a la versión anterior de la app.

Migración provisional: 1563. Va después de la 1562 y antes que la app.

**No se tocó:** quién puede ser cirujano (Quirófano) ni `fn_ordenar_rol` (Acceso).

## Cómo se probó

- **Base, en una propia:** la 1563 nueva, con dos hospitales a 25 horas de diferencia y los días de antes, primero, en medio, último y después; también el mismo trato con una baja. Además 999, 1486, 1487 (sin cambio en sus cuentas), 1562, 016, 071, 076, 180, 593, 630, 1005, 1133, 1134, 1140, 1240, 1242, 1243, 1260, 1324, 1331, 1345, 1409 y 1417.
- **Con `develop` unido (por la rama del #343):** 1563, 1562, 999, 1486, 1487 (ningún grupo cambia), 1488 y 076.
- **App:** `verificar`, tipos, lint de lo tocado y `build`, bien. Unitarias: 4691 antes de unir; después, las del censo y las de `scripts`.
- **Navegador, sobre el commit final:** 65 de 66 de ingreso, reasignar, carga por médico, ingreso tras cirugía, mis pacientes, acceso y jefatura. La que falla pide WebKit, que no está instalado aquí. La nueva `e2e/piso-suplente-de-fuera.spec.ts` pasa a 390 y a 1280.
- **Falta:** la batería completa de la base (la corre GitHub en este PR).

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Ingresar o reasignar | igual | igual |

## Lista de RLS (si crea o cambia tablas)

- [x] La migración es nueva; se numera después de la última fusionada al unir.
- [x] No modifica migraciones ya fusionadas.
- No crea ni cambia tablas ni políticas.
- [x] Las funciones toman el servicio de la sesión y lo comparan en cada tabla.
- [x] No hay `delete` desde la app.
- [x] La prueba de la base siembra dos hospitales: el vecino no ve ni toca nada.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
