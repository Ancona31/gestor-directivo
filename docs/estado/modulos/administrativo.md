# Administrativo · actualizado 27-dic-2026

Comprobado leyendo el código de `develop` (58f6b8ac) y los documentos. No se abrió la app ni se corrieron pruebas. La fase 11 tiene maqueta aprobada y está en construcción (pedido 117). Lo de la migración 1560 sí se comprobó con sus pruebas en una base local.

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
- **Base de la agenda (1560, número provisional):** las reglas de residentes y la decisión de los R1 ya se guardan, pero ninguna pantalla las usa todavía.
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
- `ausentismos` prohíbe encimar dos ausencias de la misma persona. Desde 1560 se guarda con `fn_guardar_ausencia` y `fn_quitar_ausencia`; el permiso directo se quita días después de publicarlo.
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

RELEVO 27-dic-2026 (octava parte)
Pedido en curso: **117**, construir la agenda, en cuatro PR chicos y en este orden:
1. Base: PR 323, rama `claude/agenda-1-base`. Acceso lo pasó en `e08d6af99`. Número final: **1409**; entra después del 302 (1406), 321 (1407) y 318 (1408). El renombrado está hecho en un commit local sin subir (`5b0365037`); si se pierde, es solo renombrar la 1560 y sus menciones. El PM avisa cuando entre el 318: traer `develop`, `bd:todo` y subir una sola vez. Cuidado con `src/tipos/bd.ts` y las pruebas 999 y 1487, que también cambia el 324 de Acceso. En la prueba 1245 «1560» es un minuto: no se toca. Al traerla a las ramas 2 y 3, cambiar «1560» en `src/lib/datos/agenda-calendario.ts`, `src/lib/dominio/agenda-calendario.ts`, el 999 y este archivo.
2. Calendario día, semana y mes: PR 325, rama `claude/agenda-2-calendario`, después del 323. **Quirófano lo pasó en `0c8e0fb45`** y Acceso ya había dado el visto a `canje.ts` y `proxy.ts`. Después se le trajo `develop` (`useDireccionPropia`) y se corrigieron e2e del menú: `dfd4d7ac0`. Falta ver pasar los e2e.
3. Capturar: PR 331, rama `claude/agenda-3-capturar`, sale de la 2. **Acceso lo pasó en `18b8786b8`.** Quirófano revisa lo de cirugías y festivos (pedido el 27-dic). Número final de su migración: la 1561 pasa a **1417** (renombrar también su prueba). Orden del PM: 323 (1409), 325 y 331; avisa cuando entre el 318 para subir el 323.
4. Avisos (empezando, rama `claude/agenda-4-avisos`, sale de la 3; en la maqueta: `avisos()`, `htmlAvisos()`, `DIA_R1`): buscar suplente, guardia con poca gente y R1 (el recordatorio en el calendario también va aquí). Revisa Quirófano.
Al final, si se complica: el suplente de fuera con acceso solo por sus fechas, acordado con Acceso. Y días después de publicar la 1: quitar el permiso directo de `ausentismos`.

PR 3, ya escrito:
- Migración 1561 (provisional): `fn_quitar_ausencia` contesta lo que había y `fn_regresar_evento`; con su prueba de dos hospitales. Los dos pendientes de Acceso (deshacer con suplente; Personas y Plantilla avisan si otra persona cambió la ausencia), hechos.
- Reglas en `src/lib/dominio/agenda-captura.ts`, con pruebas; operaciones en `src/lib/datos/agenda-captura.ts`; acciones en `src/app/(personal)/administrativo/acciones.ts` (una acción con `refresh` no puede vivir en `src/lib`: lo impide `verificar-capas`).
- Pantallas en `src/componentes/calendario/servicio/captura/`: `useCaptura` (lo que se hace en un toque y qué hoja abre), `Hojas`, `useFormAusencia`, `useFormEvento`, `useFormFechas` (festivo y sin vacaciones), `HojaCirugias`, `partes`, `useLeido`, `useCambiosAgenda` (guardar, avisar y deshacer). «Agregar» en el encabezado; el jefe agrega al tocar un día vacío o una hora.

PR 3, comprobado: visto en el navegador con datos ficticios armados a mano (1280 y 390 px): ausencia con suplente y cirugías, residente con guardias, evento semanal, choque, festivo y sin vacaciones. Los e2e no corren aquí (no hay Docker): se lanzan a mano en `ci.yml`; el suyo es `e2e/administrativo-captura.spec.ts`.

PR 3, lo que falta: la revisión de Quirófano, ver pasar los e2e (corrida 52045530941) y renombrar la 1561 a 1417. Al PM ya no hace falta escribirle: sabe que Acceso lo pasó.

E2e, corridas a mano (una por rama, la nueva espera a la anterior; ver con `gh api …/actions/workflows/ci.yml/runs?branch=<rama>`). En la 52038242065 (rama 2, commit viejo) fallaron por el menú `quirofano-barra-personal` (3) y `barra-lateral-modulos` (tira plegada): corregidos en `dfd4d7ac0`. Fallaron también, y no parecen del calendario: `primer-arranque:145` y `rendimiento-pantallas:137` («relevo por inactividad»: el bloqueo gana al clic). Pasaron en `develop` el 26-dic (56fb7a562), antes de los PR 309, 267 y 313: comprobar si se repiten en la corrida nueva y, si sí, contárselo al PM.

PR 4, cómo queda (rama `claude/agenda-4-avisos`, sin código todavía):
- Dominio puro, con pruebas: `ventanaDeAvisos(hoy)` = de hoy al fin de la siguiente quincena (1 al 15 y 16 al último) y `avisosDeLaAgenda(calendario, mirada)`. No dependen del mes a la vista: la página los lee aparte, solo para el jefe, con `leerCalendario(cliente, hoy, fin)`, y pasa la lista ya hecha.
- Avisos, en orden (primero los rojos, luego por fecha): un médico ausente con cirugías, uno por ausencia («está ausente y tiene 2 cirugías el 29 y 30 dic», Resolver → `captura.resolver`); sin suplente («está ausente», «La siguiente quincena sale…» o «sale el…», Poner suplente → `captura.ponerSuplente`); guardias cortas donde falta alguien (`corta` y `faltan`; Ver → la guardia, o el día de la primera); y R1.
- Con uno o dos se ven; con más, «N por resolver», que se abre. Va entre el encabezado y el calendario.
- R1: recordatorio en el calendario el 15 de febrero (maqueta), solo para el jefe, con la capa de guardias y si ese día hay guardia. Detalle con «Rearmar todas» o «Solo cambiar a quien entra y sale» (`decidirR1` ya existe en `src/lib/datos/agenda.ts`; falta su acción, Deshacer y choque). Además sale en la lista del 15 de febrero al 1 de marzo si no se ha decidido: es mío, no está en la maqueta; decírselo al PM.
- Se toca: `contexto.tsx` (`Elegido` con `r1`), `piezas.tsx`, `Listas.tsx`, `PorHora.tsx`, `Detalle.tsx`, `CalendarioServicio.tsx`, `useCaptura.tsx`, `calendario-servicio.css` (`.avisos`, `.av`, `.ev.plazo`), `administrativo/acciones.ts` y `page.tsx`.
- Guardas que hay que respetar: los guardados van con `guardarEnAgenda` llamada por su nombre (no `t.guardarEnAgenda`), y en un objeto con el mismo nombre que una acción, `nombre: (x) => …`, no método. La dirección se cambia con `useDireccionPropia`.

Decisiones del PR 3: si chocan los suplentes de guardia al guardar, la base no dice qué día: se avisa, se sueltan los elegidos y se vuelve a leer. Una cirugía que cambia a un festivo se confirma en la misma hoja. Al apagar «se repite» de una serie no se ofrece Deshacer: se perderían los días quitados. «De fuera del servicio» no se pone hasta acordar el acceso por fechas con Acceso. No se crean operaciones nuevas de cirugía. El aviso con «Deshacer» va dentro de la hoja abierta: fuera no se podría tocar.

**118**, segunda vuelta, maqueta «Atención a pacientes» (paciente, tele, jefe y ojito en Quirófano, conectados): hecha y avisada al PM el 27-dic, mismo enlace https://claude.ai/artifact/GBdWyw8fKVBPLXmUwV3oAg. Espera a Ángel; nada se construye hasta su sí. Dudas enviadas: si los suspendidos le salen solos al jefe (así está), si lo que contesta el jefe queda como «lo que se acordó» (así está) y qué papeles se piden de verdad (los de la maqueta son de ejemplo). Al aprobarse, copiarla a `docs/especificacion/origen/maquetas/`. Una parte del pedido va solo por mensaje, no se escribe aquí.

Reglas del PM para el 117: sin ayudantes que no hagan falta, solo las pruebas de lo tocado, subir la rama en cada avance y escribirle al terminar cada PR o si algo detiene. Migraciones con número provisional.
Maqueta aprobada: https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX; copia en `docs/especificacion/origen/maquetas/administrativo-calendario.html`. En teléfono, solo funcional.

Decisiones mías del PR 2: la cirugía pasada que nadie cerró dice «Sin cerrar», no «Realizada»; la rejilla se alarga si algo cae fuera de 07:00 a 20:00; el evento ocupa una hora (solo se guarda su inicio).

Lo que se intentó y no sirvió: `docs/maquetas/agenda-servicio.html` no consta aprobada; solo referencia. `src/componentes/calendario/` (FullCalendar) no da la maqueta: solo lo usa la muestra.
Preguntas abiertas, de Ángel por el PM: si se contesta por escrito y cuándo se imprime el documento. Sin verificar, para la fase 12: un director que ve todos los servicios y un coordinador que solo ve lo quirúrgico.
Para probar en local: Postgres con clave `postgres`, `BD_LOCAL=<nombre> npm run bd:reiniciar`, y una copia de la base (`create database … template …`) por prueba, a la vez. Los tipos salen sin Docker: `npx supabase@3.4.0 gen types typescript --db-url … --schema public --schema app`, quitando `dearmor`, `gen_random_uuid`, `gen_salt` y `pgp_armor_headers` de `public`.
Primer paso de la siguiente sesión: leer mensajes, ver los e2e de las ramas 2 y 3 y escribir el PR 4 como dice arriba.
