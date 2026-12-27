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

RELEVO 27-dic-2026 (vigésima cuarta parte, 09:10 UTC)
**Orden del PM: 331 → 337 → 343, sin atrasarlos; mientras esperan pruebas, construir el 118; el detalle de guardia del 120, después del 331.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**331** (`claude/agenda-3-capturar`, `208a02898`): su corrida del PR, 52078122879, en **verde**. Sin el 331 (52073716250, rama 1 del 118), `entrega-todo-lo-operado:190` **no falla**. Falta verla con el 331: e2e 3 de 52073750183, trabajo 161024772086, empezó a las 07:52 y tarda cerca de hora y media. En cuanto termine, avisar al PM con el sha y ese resultado; si falla, es mía y se corrige. Si hacia las 09:45 UTC no está claro, decírselo para que pase antes a los otros.
- En el e2e 3 de la rama 1 fallaron también `material-relectura`, `pase-no-cambia-de-paciente` (se quedan esperando `.finished()` de una respuesta) y `mi-servicio-celular:109` (no sale la ficha). No tocan nada mío; compararlas con el e2e 3 del 331 y con la completa de `develop` (52079673707) antes de decirlo.

**118, PR 1 (turnos y tele): PR 356 abierto**, `claude/atencion-1-base`, `13e734383`. **Acceso ya lo revisó y pasa** (en `ad1e5a42e`). Después solo cambió: trae `develop`, ejemplo «Nombre y apellidos» en «Agregar turno» (lo pidió Acceso) y `quirofano-barra-personal`, que ahora espera «Atención a pacientes». Falta el verde de su corrida (52083263764). Preguntar al PM si la tele deja de enseñar a quien no pasó un rato después de cerrar (hoy, hasta la medianoche).

**118, PR 2 (entrada del paciente)**, `claude/atencion-2-entrada`: terminado y con la parte 1 al día. Falta su corrida completa y abrir el PR después del 1. Revisa Acceso.
- Decir en el PR: bajo el QR no va aún «Fecha de cirugía, piso, papeles y quejas»; en «Escribe» se agregó el aviso de que ya no hay turnos, con textos de la maqueta. Preguntar al PM dónde ve el jefe la dirección fija del paciente y si hace falta aviso de privacidad.

**118, PR 3 (Incapacidad)**, `claude/atencion-3-incapacidad`: terminado y con la parte 2 al día. `bd:todo` 360 de 360 y `probar-vaciar.sh` en verde. Falta su corrida y el PR (Acceso y Quirófano).
- Decir en el PR: en la 1487 cambian las cuentas de los grupos 23 y 24, porque el médico del comprobante se busca con la unidad. El comprobante se hace también desde casa y sin teléfono; el turno sí lo pide. Sin turno no queda caso. Uno vigente por tipo, 30 días, mismo folio al corregir. No se propone el médico.

**118, PR 4 (Quejas y cambio de médico)**, `claude/atencion-4-quejas`, `e6076473a`, con la parte 3 al día: **todo escrito**, mirado contra la maqueta en teléfono y computadora; vitest completo (4940), lint, tipos y `verificar` en verde; 1620 a 1623, 999, 1486, 1487, 690 y 1392 pasan. Compila. `bd:todo` corriendo en `a4t` (`$SP/bdt4.log`). Falta `probar-vaciar.sh`, su corrida y el PR (Acceso y Quirófano).
- Decir en el PR: en la 1487 cambian los grupos 14, 23 y 2c por la misma razón (el médico se busca con la unidad). La queja y su caso se registran al enviarla y ahí se pide el teléfono; repetida el mismo día es la misma. «Ahora lo atiende» es el médico de la queja. La solicitud no se corrige y no enseña la queja; el jefe la abre solo mientras no vence.

**118, PR 5 (Mi fecha, «Buscan fecha», ojito): en construcción**, `claude/atencion-5-fecha`, `10c69fd56`, encima de la 4, migración provisional 1624.
- **Hecho:** la 1624 y su prueba de dos hospitales; pasan 1621 a 1624, 999, 1486, 1487 y 690 (en la 1487 suben los grupos 20 y 3a: el paciente es del hospital y pudo registrarlo otro servicio; las cirugías se filtran por servicio; decirlo en el PR). «Mi fecha de cirugía» del paciente (`Fecha.tsx`) y «Buscan fecha» del jefe, mirados contra la maqueta en teléfono y computadora. `src/tipos/bd.ts` a mano, porque aquí no hay Docker: lo comprueba la corrida completa.
- **Ojito, acordado con Quirófano:** ellos traen abiertos en el 342 `ChipMs.tsx`, `FichaMs.tsx`, `telefono/Vistas.tsx` y `telefono/Hojas.tsx`; esos cuatro se tocan **cuando entre el 342**. Ya van la lectura (`datos/quirofano/fechas-vistas.ts`, en el mismo `Promise.all`), `vistaEn` en los tipos y `OjoFecha` en `FranjaColegiada`. Falta: el dibujo `ojo` en `Icono.tsx` (no existe y por eso `tsc` falla), el estilo en `ojo-fecha.css` (hoy vacío) y mirarlo. No debe salir en una cirugía de otro servicio ni tapar el centro de la tarjeta: usar `fueraDelCentro`, del 359, cuando entre. Quirófano revisa esta parte.
- «Programar» sale solo si no tiene fecha ni está por autorizar, y abre `/quirofano?programar=<cirugía>`; Quirófano está de acuerdo.
- **Falta también:** e2e «Mi fecha», formato, vitest completo, compilar, `verificar`, `bd:todo`, `probar-vaciar.sh`, corrida y PR. La regla de coincidencia se cuenta al PM y a Acceso por mensaje, no en el PR. El paciente internado ve por ahora la misma pantalla (cambia en el PR 7) y «Se está reprogramando» es del PR 6.

Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`; `sessionStorage` solo por `casilla()`; un efecto no debe llamar algo que cambie el estado en el mismo paso; la muestra de pantallas (`src/app/muestra/atencion`) nunca se sube.

**337** después del 331. **343**: traer `develop` y cambiar la 1562 por el número que dé el PM. **120**: PR chico, «Entró a la guardia el 26 dic», después del 331. Después: partes 6 a 8 del 118 y, días después de publicar la 1409, quitar la escritura directa en `ausentismos`.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.
