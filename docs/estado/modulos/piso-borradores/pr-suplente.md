## Qué cambia

El suplente de fuera en Piso. Sigue a lo de Administrativo (#343) y a lo de Quirófano (#346), ya en `develop`. Lo revisa Administrativo.

- **En sus fechas:** se ofrece y se acepta como médico tratante, del primer al último día de la ausencia que suple. El día es el de su servicio.
- **Fuera de ellas:** no se ofrece al ingresar ni al reasignar, y la base no lo acepta. Tampoco queda como tratante de quien ingresa tras una cirugía.
- **Al terminar, igual que una baja:** sus pacientes siguen a su nombre y a la vista de todos hasta que el jefe los reasigne. Sus pendientes siguen abiertos. Tampoco sale en «¿Quién lo operó?» de una urgencia sin programar.
- **«Carga por médico»** cuenta también a quien ya no está (de baja o sin fechas), solo si aún lleva pacientes, con la nota «Ya no está en el servicio». Así el total cuadra con los pacientes del servicio. Al reasignar no se ofrece.
- **Atención a pacientes:** el paciente elige entre los mismos médicos que la base acepta, así que el suplente aparece solo mientras suple. Lo que ya había pedido con él conserva su nombre. Autorizado por Administrativo, que lo revisa aquí.

No entra al rol (#343). Los pendientes solo se asignan a residentes, así que ahí no cambia nada.

Si hoy suple lo dice `app.opera_ese_dia` (#346), la misma regla con la que se ofrece como cirujano; no se crea otra. La usan `medico_tratante_valido`, `datos_para_ingreso` y `carga_por_medico`. La base sirve igual a la versión anterior de la app.

Migración: 1462. Va después de la 1451 y antes que la app. No crea funciones: cambia cuatro desde su versión vigente. En `atencion_inicio` cambia solo la condición de los médicos, por reemplazo, y se detiene si no la encuentra una sola vez: puede entrar antes o después de lo que Administrativo tiene en camino.

**No se tocó:** quién puede ser cirujano (Quirófano) ni `fn_ordenar_rol` (Acceso).

## Cómo se probó

- **Base, completa y en una propia, con el `develop` de hoy (#343, #346 y #380):** 388 de 388 (antes del cambio en Atención a pacientes). La 1462 siembra dos hospitales a 25 horas de diferencia y prueba los días de antes, primero, en medio, último y después, y el mismo trato con una baja; y en Atención a pacientes, que lo ofrecido es justo lo que se acepta y que un comprobante anterior conserva a su médico. Ningún grupo de la 1487 cambia. Tras traer el #368 y el #376: 1462, 1451, 1450, 1448, 1446, 1440, 1439, 1240, 1242, 690, 999, 1486, 1487 y 1488.
- **Con lo que Administrativo tiene en camino:** en los cuatro órdenes posibles queda la misma función y las pruebas pasan.
- **App:** 5149 unitarias, tipos, lint, `verificar` y `build`, bien. `bd.ts` queda igual al de `develop` y coincide con el generador.
- **Navegador, antes de traer el `develop` de hoy:** 65 de 66 de ingreso, reasignar, carga por médico, ingreso tras cirugía, mis pacientes, acceso y jefatura. La que falla pide WebKit, que no está instalado aquí. La nueva `e2e/piso-suplente-de-fuera.spec.ts` pasa a 390 y a 1280.
- **Falta:** repetir el navegador sobre este commit.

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

**Compatible con MCP: sí.** La regla vive en la base (`app.opera_ese_dia`), la lectura en `src/lib` y la pantalla solo enseña.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
