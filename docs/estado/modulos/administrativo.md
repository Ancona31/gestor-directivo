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

RELEVO 27-dic-2026 (decimonovena parte)
**Orden del PM: 331 → 337 → 343, sin atrasarlos; mientras esperan pruebas, construir el 118; el detalle de guardia del 120, después del 331.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**331** (`claude/agenda-3-capturar`, `2e7fdad47`, ya con `develop` del #350; lleva la 1420). Mis dos pruebas pasaron en la corrida 52069194944, y la 1403 de las 07:05 también. Ya se le dijo al PM. Falta la corrida completa **52073750183**. Mirar ahí `entrega-todo-lo-operado:190`: falló dos veces en la corrida anterior y pasó en `develop`; si vuelve a fallar, buscar la causa antes de pedir que se una. `terminar-a-la-vista` y `rendimiento-pantallas:137` fallan también en `develop`. `supabase` fallaba por los tipos, igual que en `develop`; el #348 ya entró.

**118, PR 1 (turnos y tele)**, `claude/atencion-1-base`, `54c5fd880`: base, pantalla del jefe, tele y pruebas, todo subido y con `develop` del #350. Corrida completa: **52073716250**. `bd:todo` corre en la base local `a118`; aún sin resultado. Falta abrir el PR a `develop`, pedir la revisión de Acceso y avisar a Base de la navegación y de lo que cambia en vivo.
- En el PR hay que decir: «Que pase» fuera de orden lo pidió Ángel y la maqueta no lo enseñaba; hasta la parte 2 no hay QR y la tele dice «Pida el suyo en jefatura»; los filtros por motivo llegan con los demás motivos; las acciones van en el renglón de abajo del título, por la regla del 16-dic; cambió la cuenta del grupo 38 de `separacion_por_grupo.sql` por `tele_de_turnos` (revisarla al traer el 331); el aviso de 20 minutos usa el umbral que ya existía.
- Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`, o falla `sin-errores-mudos`. `aLaDerecha` de `Pantalla` mide a lo más 23rem: es para buscadores, no para una barra de botones.

**118, PR 2 (entrada del paciente, contacto, «Otro asunto», turno con el QR del día y respuestas del jefe)**, `claude/atencion-2-entrada`, encima de la 1. Escrita la migración 1621, **sin probar**; lee su encabezado. Falta: su prueba con dos hospitales; tipos; dominio y datos; `src/lib/servidor/privilegiado/entrada-del-paciente.ts` (dirección fija, sello del día y sesión firmada del paciente, con el mismo trato que `enlace-de-la-tele.ts`); la página pública; el QR en la tele, y en el jefe el caso, «Contestar», «Mis respuestas» y «Escribieron desde su casa».
- Decidido al construir: el QR es la dirección fija más un sello que solo vale ese día, así que quien guardó la de ayer entra pero no saca turno. En el inicio solo salen las opciones que ya funcionan. «Antes, vea si es uno de estos» sale cuando exista al menos una de las otras cuatro. Lo que se manda se escribe una vez: si lo vuelve a mandar sin respuesta, queda lo último. Un turno que ese día no pasó regresa a la lista de quienes escribieron.
- La maqueta no dice dónde ve el jefe la dirección fija del paciente; por ahora se obtiene al abrir el QR.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.

**337** tras el 331. **343** después: traer `develop`, renumerar la 1562 con el número del PM y, si cambia algo más, a Acceso.
**Después:** 120 («Entró a la guardia el 26 dic», PR chico), partes 3 a 8 del 118 y, días después de publicar la 1409, quitar la escritura directa en `ausentismos`.

RELEVO 27-dic-2026 (vigésima parte)
**118, PR 2** (`claude/atencion-2-entrada`, subida): ya está escrita completa. Base 1621 con su prueba y las vecinas en verde, y `probar-vaciar` en verde. De la app: dominio (`atencion-paciente.ts`), servidor (`privilegiado/entrada-del-paciente.ts`), `/atencion/<token>` con `api/atencion/paciente`, el QR en la tele, y en el jefe la ficha con contacto, «Contestar», «Mis respuestas» y «Escribieron desde su casa». Los tipos de la base se escribieron con un generador comprobado contra las tablas que ya había.
- **Falta:** mirar las pantallas en teléfono, computadora y tele frente a la maqueta; e2e de la entrada; `bd:todo` de esta rama; lint, vitest completo, `build` y `verificar`; corrida completa en GitHub, y abrir el PR después del 1. Revisa Acceso, con lo público primero.
- Decidido: la sesión del paciente vive en su pestaña, sin cookies; se acaba al cerrarla o a las 3 horas sin uso, así un teléfono sirve para dos pacientes. El sello del QR se quita de la barra al abrir. Entra por una ruta de API, no por acciones, igual que la tele. `trazoQR` se separó a `src/lib/pdf/trazo-qr.ts` para no cargar el generador de PDF en la tele.
- Bajo el QR no va todavía «Fecha de cirugía, piso, papeles y quejas»: sale cuando existan esas partes. El aviso «Antes, vea si es uno de estos», igual.
- Por decirle al PM: la maqueta no dice dónde ve el jefe la dirección fija del paciente, y si hace falta un aviso de privacidad al pedir CURP y teléfono.

**118, PR 1:** la corrida 52073716250 falló solo en «demo y worker» por una tabla sin clasificar, ya corregido en un commit posterior: hay que lanzar otra. `bd:todo` en `a118` seguía en verde, sin terminar.
**331:** sigue faltando ver la corrida 52073750183.
