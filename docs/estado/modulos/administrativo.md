# Administrativo · actualizado 27-dic-2026

Comprobado leyendo el código de `develop` (58f6b8ac) y los documentos. No se abrió la app ni se corrieron pruebas. La fase 11 tiene maqueta aprobada y está en construcción (pedido 117). Lo de la migración 1409 sí se comprobó con sus pruebas en una base local.

## Qué funciona hoy
- **Tablero del jefe** (`/jefatura`): hoy por hora y tira de 14 días con guardia, cirugías, ausencias de médicos de base, festivos y junta de la colegiada. Solo lectura. Avisa si un cirujano ausente tiene cirugía.
- **Ausencias** (`/jefatura/plantilla/[id]/ausencia` y ficha de la persona): tipo, desde y hasta, para médicos de base y residentes. Se quita y se vuelve a crear; no se edita.
- **Guardias** (`/jefatura/guardias`): letras, orden, fecha ancla y calendario de 28 días con quién falta. La guardia del día se calcula, no se guarda.
- **Rol de tratante** (`/jefatura/rol`): salta al ausente.
- **Turnos de jefatura** (`/jefatura/turnos`): días, horario, cupo y turno fuera de cupo.
- **Festivos** (`/configuracion/quirofano/festivos`): 13 de fábrica más los que se agregan o quitan, por hospital.
- **Al programar en Mi servicio:** avisa si el cirujano está ausente, después de guardar. No impide.
- **Calendario** (`/administrativo`, PR 325 y el de capturar, sin publicar): día, semana y mes; el jefe captura ausencia con suplente y guardias, evento, festivo y fechas sin vacaciones, resuelve las cirugías del ausente y puede deshacer.

## Qué falta o falla
- **Base de la agenda (1409):** las reglas de residentes y la decisión de los R1 ya se guardan, pero ninguna pantalla las usa todavía.
- **Residentes:** faltan el aviso de menos de 2 en la guardia, los periodos por año y el reparto.
- **Avisos** «se va la siguiente quincena, busca suplente».
- **Pacientes a cargo de un ausente:** nada cambia ni avisa; se reasignan uno por uno en Piso.
- **Turnos:** nadie puede llamar ni cerrar un turno; falta lo del paciente y la tele. El «atendidos» del tablero nunca sube.
- **Fase 12, sin nada:** conflictos, autoconsulta, COCOIT, incapacidades prolongadas, concentrados, carpeta por caso y entrega de jefatura.

## Archivos y tablas que son suyos
- **Código:** `src/lib/dominio/calendario-servicio/`, `src/lib/dominio/agenda.ts`, `src/lib/dominio/agenda-calendario.ts`, `src/lib/datos/agenda.ts`, `src/lib/datos/agenda-calendario.ts`, `src/lib/datos/tablero-servicio.ts`, `src/componentes/calendario/` y la pantalla de ausencias (`/jefatura/plantilla/[id]/ausencia`). Avisar a Acceso y a Quirófano antes de cambiar algo que les afecte.
- **Tablas:** `ausentismos`, `suplencias_guardia`, `eventos_servicio`, `fechas_sin_vacaciones`, `reglas_residentes` y `decisiones_r1`.
- `turnos`, `turnos_jornadas`, `incapacidades` y `/jefatura/turnos` pasan de Acceso en la fase 12 (`base.md`).

## Reglas que no se ven en el código y por qué
- Lo decidido por Ángel está en `docs/decisiones/2026-12-01-vacaciones-quirofano-configuracion.md`, `2026-12-01-quirofano-y-agenda-rondas-1-6.md` y `2026-11-30-residentes-y-guardias.md`.
- Una sola agenda con capas, para todo el servicio. Los demás ven «ausente», sin motivo; el jefe ve todo.
- Festivo y ausencia **avisan, no impiden** (1 y 10-dic). Lo anterior que diga «bloquea» o «solo urgencias» ya no vale.
- Médicos de base: el jefe captura las fechas que da Personal, máximo 4 periodos al año, fuera del reparto.
- Residentes: el jefe reparte; 2 periodos de 10 días hábiles (configurable), mínimo 2 presentes por guardia y al menos uno de grado alto; bajo el mínimo solo avisa. Choque de fechas: sorteo. Rotantes fuera.
- Suplencia de guardia: solo como remedio y con autorización del jefe. No hay intercambio libre.
- Vacaciones y suplencias solo registran: no deciden ni envían nada solas.
- El aviso de suplencia va por quincena, como se rige el servicio.

## Trampas conocidas
- El día de guardia va de 07:00 a 07:00 y el día quirúrgico no es el de calendario: una cirugía de la 01:00 es del día anterior.
- Hay dos tipos `EventoCalendario`: `src/componentes/calendario/tipos.ts` y `src/lib/dominio/calendario-servicio/evento.ts`.
- Topes por lectura: guardias y tablero 62 días; ausentes 93. Un año completo no cabe.
- `ausentismos` prohíbe encimar dos ausencias de la misma persona. Desde 1409 se guarda con `fn_guardar_ausencia` y `fn_quitar_ausencia`; el permiso directo se quita días después de publicarlo.
- La agenda usa el interruptor de guardados de `acceso`, porque las ausencias ya eran de ahí: se encienden juntos.
- «La cubre» cambia `app.cobertura_personas`: también lo ven Hoy, la entrega y el calendario de guardias. El suplente de guardia **no** entra ahí: solo sale en la agenda, hasta acordarlo con Piso, porque él no podría cerrar una entrega de una guardia que no es la suya.
- El suplente de guardia solo cuenta mientras falte alguien; al quitar o acortar la ausencia se suelta solo.
- `sin_dias` de un evento semanal guarda los días quitados. «Solo este día» quita el día y crea otro evento aparte.
- Sin reglas guardadas valen 2 periodos, 10 días hábiles, mínimo 2 por guardia y grado alto R3 o más (como en la maqueta).
- Para quien no es jefe, las ausencias se leen con `app.ausentes()`, nunca de la tabla.
- `calendario_guardias` solo responde al jefe.
- Hora fija de Mérida en `src/lib/dominio/guardias.ts` y `src/componentes/calendario/useConsultaMedia.ts`.
- La cirugía guarda al cirujano, no a los ayudantes: un residente ausente solo choca si él es el cirujano. Las de otros servicios traen el nombre como texto.
- `suplencias_jefatura` es el suplente del jefe; `incapacidades` es de pacientes. Ninguna sirve para las ausencias del personal.
- Un festivo agregado vale para todo el hospital y cuenta en los días de espera quirúrgica. Un hospital sin quirófano no puede editarlos.

## Qué usa de otros módulos y qué usan de él
- **Acceso:** personas, ausencias, guardias de cada residente y rol. **Piso:** letras de guardia, entregas y pacientes a cargo. **Quirófano:** cirugías, festivos, salas y el tablero del jefe. **Base:** fechas, zona de cada hospital, avisos en vivo y guardados.
- De él usarán: Quirófano, la ausencia y el suplente al programar; Piso, quién cubre a un ausente.

RELEVO 27-dic-2026 (vigésima primera parte)
**Orden del PM: 331 → 337 → 343, sin atrasarlos; mientras esperan pruebas, construir el 118; el detalle de guardia del 120, después del 331.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**331** (`claude/agenda-3-capturar`, `208a02898`, ya con el #338; lleva la 1420). **Es el siguiente en unirse** y detrás esperan tres con SQL. 999, 1486, 1487, 1488, 1419 y 1420 pasan en la base local con ese sha. Falta decirle al PM el sha en verde y qué salió de `entrega-todo-lo-operado:190`: mirarlo en el e2e 3 de la corrida **52073750183** (`2e7fdad47`); las corridas del sha nuevo son 52078119477 (completa) y 52078122879 (la del PR). Si esa prueba falla también sin el 331, no lo detiene. Si no queda claro pronto, decírselo al PM para que pase antes a los otros. `terminar-a-la-vista` y `rendimiento-pantallas:137` son de `develop`, confirmado por Rendimiento. En cuanto entre: traer `develop` al 337.

**118, PR 1 (turnos y tele): PR 356 abierto**, `claude/atencion-1-base`, `ad1e5a42e`. Revisión pedida a Acceso; Base avisada. `bd:todo` 357 de 357. En la corrida 52073716250 el e2e 1 pasó, el 4 solo falló en las dos de `develop` y el 2 en `jefatura:183`, ya corregido; falta ver el 3 y la completa 52077014794.

**118, PR 2 (entrada del paciente)**, `claude/atencion-2-entrada`, con la 1 dentro. Todo escrito, mirado en pantalla y con sus pruebas. `bd:todo` solo falló en la 1392, ya corregida (quien escribe a jefatura no cuenta como paciente del hospital). Falta: volver a lanzar la corrida completa (cancelé la anterior para no estorbar al 331) y abrir el PR después del 1. Revisa Acceso.
- Decir en el PR: bajo el QR no va aún «Fecha de cirugía, piso, papeles y quejas» ni «Antes, vea si es uno de estos», hasta que existan esas partes; en «Escribe» se agregó el aviso de que ya no hay turnos, con textos de la maqueta. Preguntar al PM dónde ve el jefe la dirección fija del paciente (la maqueta no lo dice; hoy sale al abrir el QR) y si hace falta aviso de privacidad.

**118, PR 3 (Incapacidad)**, `claude/atencion-3-incapacidad`, encima de la 2. Hecha y probada la base: migración 1622 con su prueba de dos hospitales; las firmas están en su encabezado. Falta: ponerla al día en las guardas (999: el único de la huella; 1487: la cuenta; 1621: la lista de lo que lee el paciente); tipos en `src/tipos/bd.ts`; dominio (las cuatro opciones `pago`, `error`, `dias`, `st2`, sus textos de fábrica de la especificación §3.4 y los textos fijos de la hoja §4); en `entrada-del-paciente.ts`, los pedidos «comprobante» y «turno de incapacidad» y cambiar cada `id` por su dirección; la hoja (una sola pieza para el teléfono, al abrir el QR y al imprimir, y su PDF en carta con los dos logos); el inicio con «Incapacidad»; y en el jefe, Textos, el filtro por motivo y la opción en el caso. Después `bd:todo`, `probar-vaciar` y e2e.
- Decidido: el comprobante se hace también desde casa y sin teléfono; el turno sí pide teléfono. Uno vigente por tipo, 30 días, se corrige con el mismo folio. Sin turno no queda caso. No se propone solo «su médico»: se elige; en el caso el jefe ve el médico del comprobante. La hoja pública irá en `/atencion/documento/…`.
- Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`; `sessionStorage` solo por `casilla()`; un efecto no debe regresar lo que contesta `window.scrollTo`.

**337** después del 331. **343**: traer `develop` y cambiar la 1562 por el número que dé el PM. **120**: PR chico, «Entró a la guardia el 26 dic», después del 331. Después: partes 4 a 8 del 118 y, días después de publicar la 1409, quitar la escritura directa en `ausentismos`.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.
