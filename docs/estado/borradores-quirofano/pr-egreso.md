# Quirófano: egresar a un paciente con cirugía libera su lugar, y deshacer el egreso la regresa (1485)

## Qué cambia

Cuando egresa un paciente con cirugía programada, el lugar del quirófano queda libre en ese momento y la cirugía cuenta como suspendida, con el motivo del egreso (por defunción, cancelada). Si ya estaba suspendida y sin resolver, sale de «Suspendidas» sin contarse otra vez. Al deshacer el egreso regresa a su lugar solo si sigue libre, nunca encima de otra; si no, queda por programar y dice por qué.

- Son tres piezas internas (`app.egreso_cirugias`, `app.egreso_quitar_cirugias`, `app.egreso_regresar_cirugias`). **Piso todavía no las llama**: con este PR solo, egresar funciona igual que hoy.
- Aviso al jefe y a su suplente en el tablero, solo si se liberó un lugar. En el enlace público del día, «Ya no va», sin decir por qué.
- Mientras siga egresado, la base no deja que esa cirugía vuelva a la cola ni tome fecha por ningún camino.
- Su pedido de material se aparta y se regresa con las piezas de Material.
- Cerrar, suspender, mover, quitar la fecha, programar, autorizar, reprogramar y pedir material toman primero el internamiento: antes se trababan con el egreso.

Especificación: `docs/especificacion/quirofano.md`, «Egresar a un paciente con cirugía programada».

**Antes de unir:** necesita en develop las piezas de Material (`material-egreso-programado`, 1455 provisional) con su arreglo para la cirugía ya suspendida. La 1485 es un número provisional y debe quedar después de ellas.

## Cómo se probó

Sobre `b58858748` (develop con #260 y #308):

- [x] `1485`, `1486_separacion_cruzada`, `1487_separacion_reglas` (la cuenta de `sin_nada` baja de 1820 a 1819), `1488_tareas_por_servicio`, `999` y las concurrencias de egreso y de material, corridas una por una.
- [ ] `npm run bd:todo` completo: **falta**. Se detuvo a la mitad por una pausa, sin ningún fallo hasta ahí (al menos 315 pasadas).
- [ ] `npm run lint` · `npm run tipos` · `npm run pruebas` · formato: **falta repetir**. Pasaron en `778ad2de6`, antes del #260 (unitarias 4,361/4,361).
- [ ] `npm run build` · `npm run verificar`: **falta repetir**. Pasaron en `778ad2de6`.
- [ ] `npm run e2e` y revisión a 1280 y 390: pasaron 2/2 en `0188b2254`; no se han repetido.
- [ ] Unión local con las piezas reales de Material (`1d50c0781`, sin subir): **falta correrla** con el #260. La unión anterior (`c7c67c52a`) pasó `bd:todo` 336/336.

## Conteo de toques (si es flujo de médico o residente)

Ninguna pantalla pide un toque más.

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Liberar el lugar de quien egresa | Suspender aparte en Quirófano | 0 (cuando Piso llame las piezas) |

## Lista de RLS (si crea o cambia tablas)

- [x] La migración es nueva y está numerada después de la última fusionada (número provisional).
- [x] No modifica migraciones ya fusionadas.
- [x] No crea tablas: agrega dos columnas a `cirugia_suspensiones`, con llave compuesta a la estancia y el servicio.
- [x] No cambia políticas; ninguna da acceso a `anon` sin sesión.
- [x] No hay `delete` desde la app; las bajas son lógicas.
- [x] Prueba con dos hospitales en `supabase/tests/1485_quirofano_egreso_con_cirugia.sql`: el vecino no ve ni toca nada.
- [x] Las funciones nuevas son internas, sin permiso para nadie (`999_guardas_globales.sql`).
- [x] No usa la clave de servicio.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRWs5cd9RVzFAgmdX45
