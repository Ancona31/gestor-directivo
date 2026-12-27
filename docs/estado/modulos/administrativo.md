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

## Qué falta o falla
- **Calendario propio** de día, semana y mes, con cualquier fecha. En el menú, Administrativo sale como «pronto».
- **Base de la agenda (1560, número provisional):** ya se guardan suplente, «la cubre», suplente de guardia, eventos, fechas sin vacaciones, reglas de residentes y decisión de los R1, pero ninguna pantalla los usa todavía.
- **Al registrar una ausencia no se avisa** si ya hay cirugías o guardias en esas fechas.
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

RELEVO 27-dic-2026 (cuarta parte)
Pedido en curso y en qué paso va: **117**, construir la agenda, en cuatro PR chicos y en este orden:
1. Base: PR 323, rama `claude/agenda-1-base`. Acceso lo pasó en `e08d6af99`. Número final: **1409**; entra después del 302 (1406), 321 (1407) y 318 (1408). Falta renombrar la migración, su prueba y toda mención de «1560» a 1409, y dejarlo listo sin subir: el PM avisa cuando entre el 318, y entonces se trae `develop` y se sube una sola vez. Cuidado con `src/tipos/bd.ts` y las pruebas 999 y 1487, que también cambia el 324 de Acceso. `bd:todo` pasó 340 de 340 antes de la corrección; repetirlo al traer `develop`.
2. Calendario día, semana y mes: PR 325, rama `claude/agenda-2-calendario`; entra después del 323. Acceso ya dio el visto a `canje.ts` y `proxy.ts`. **Quirófano no lo pasa en `53cd872f0`; corregir esto antes que nada y mandarle el sha:**
   - Media: de madrugada, una cirugía que no empieza o sigue en sala sale «Sin cerrar», la pastilla del mes dice «falta cerrar» y se apaga «Médico ausente» (también en `cirugiasDelAusente`). Arreglo: `Mirada` lleva además `minuto` (el de ahora, de `useMinutoDe(hoy)`; nulo al hidratar cuenta como 00:00). «Sin cerrar» solo si su día ya pasó **y** `dia + inicio + duracion` ya pasó; «Médico ausente» mientras no haya terminado. Tocan `estadoCirugia`, `conMedicoAusente` (`src/lib/dominio/agenda-calendario.ts`), `piezas.tsx:100`, `Detalle.tsx:191` y `:355`, `PorHora.tsx:89` y `CalendarioServicio`. Con su caso en la prueba.
   - Leve: una tentativa de un día pasado sigue «Tentativa».
   - Decir en el PR que las suspendidas y canceladas no se enseñan, a propósito.
   Falta ver pasar los e2e (corrida a mano 52038242065).
3. Capturar: ausencia con suplente y la lista de sus cirugías, festivo y evento. En curso, rama `claude/agenda-3-capturar`, sale de la 2. Revisa Acceso.
4. Avisos: buscar suplente, guardia con poca gente y R1 (el recordatorio en el calendario también va aquí). Revisa Quirófano.
Al final, si se complica: el suplente de fuera con acceso solo por sus fechas, acordado con Acceso. Y días después de publicar la 1: quitar el permiso directo de `ausentismos`.

El PR 3 también corrige lo que pidió Acceso, y **ya está hecho y subido**: la migración 1561 (provisional) hace que `fn_quitar_ausencia` conteste lo que había, con su prueba de dos hospitales; `quitarAusencia` y `regresarAusencia` están en `src/lib/datos/agenda.ts`; Personas y Plantilla mandan lo visto y la clave con `useGuardadosDePersona`. En verde: 1560, 1561, tipos, lint, verificar y las pruebas de `src/lib/datos`.

PR 3, lo que falta y cómo se decidió:
- Las acciones van en `src/lib/servidor/agenda.ts` (los componentes no pueden importar de `src/app`); mover ahí `quitarAusencia` y `regresarAusencia`, que hoy están en `jefatura/acciones.ts`, para tener una sola copia.
- `src/lib/datos/agenda-captura.ts`: leer personas activas con grado, las cuatro recientes y las vacaciones del año; leer varios meses en una sola acción (el calendario pequeño los pide y se juntan en pantalla); pasar una cirugía a otro cirujano; cambiarla de día.
- `src/lib/dominio/agenda-captura.ts`, puro y con pruebas: días hábiles, guardias de una persona con lo que se está capturando (equipo del día = los que cubren más los que faltan), candidatos a suplente, fines de semana pegados y hueco libre.
- Otro cirujano: `guardarDatos` manda los tres datos; leer sangre y notas de `cirugias` en el servidor, y comparar ahí el cirujano visto.
- Cambiar de día: leer la programación (sala, turno, espacio, duración), la semana destino con `leerMiServicioSemana` y sus lugares con `destinosDeTurno`; primero la misma sala y turno, luego las otras; guardar con `mover`. Pide confirmar si es festivo. Deshacer la regresa a su lugar. Las que no son de sala propia se cambian en Quirófano.
- Festivo: `cambiarFestivo(fecha, nombre o nada, lo visto)` lee el cambio vigente y su versión en el servidor y usa las operaciones que ya hay. Deshacer es lo mismo con el nombre anterior.
- Evento: hace falta una función nueva en la 1561 para deshacer sin perder los días quitados: regresar un evento quitado, o devolver un día a su serie y quitar el evento aparte que nació de «Solo este día».
- Deshacer un cambio de ausencia: lo de antes sale de lo visto; también regresa a los suplentes de guardia que se soltaron al acortarla. Deshacer una nueva: primero regresa los suplentes de guardia que había y luego la quita.
- Si chocan los suplentes de guardia al guardar la ausencia, la base no dice qué día: se avisa, se sueltan los elegidos y se vuelve a leer.
- Guardar con `guardarAccion` (su clave ya es la misma mientras se repita lo mismo), `useVisto`, `<ChoqueDeGuardado>` y `Notificacion` con Deshacer.

**118**, maqueta de turnos, canal y quejas: hecha, https://claude.ai/artifact/GBdWyw8fKVBPLXmUwV3oAg. Espera a Ángel; nada se construye hasta que la apruebe. No se construye la tablet: a quien no trae teléfono lo agrega el jefe (PM). Decidido por el PM: el texto del documento queda como está y el aviso sale a los 20 minutos. Falta que Ángel diga si el turno solo se saca con el QR de la tele. Al aprobarse, copiarla a `docs/especificacion/origen/maquetas/`. Una parte del pedido va solo por mensaje, no se escribe aquí.

PR 3, cómo va a quedar (de la maqueta aprobada, líneas 695 a 890):
- «Agregar» en el encabezado, y tocar un día vacío; solo el jefe o su suplente. Una hoja con Ausencia, Evento, Festivo y Fechas sin vacaciones.
- Ausencia: persona (recientes, médicos de base, residentes), tipo, fechas y, al pie, cuántas cirugías o guardias caen en esos días. Médico de base: suplente o «Todavía sin suplente»; avisa desde el quinto periodo del año. Residente: vacaciones por días hábiles con más y menos, aviso si son fechas sin vacaciones, y por guardia «La cubre» o suplente de guardia, diciendo quién sale o entra de guardia ese día.
- «De fuera del servicio» no se pone todavía: espera el acceso por fechas acordado con Acceso.
- Al guardar, si el médico tiene cirugías, sale su lista: pasar al suplente, otro cirujano o cambiar de día, una por una, o dejar para después. Usar las operaciones que ya tiene Quirófano (`fn_mover_programacion`, `fn_reprogramar`); no crear otras.
- Festivo: `src/lib/datos/quirofano/festivos-operaciones.ts`, que ya existe.
- Evento: tipo, día, hora y si se repite; al cambiar o quitar uno semanal, «Solo este día» o «Todos».
- En el detalle: Cambiar, Quitar, Poner suplente, Poner suplente de guardia y Resolver. Todo ofrece Deshacer y regresa también al suplente, los días cubiertos y los suplentes de guardia.
- Guardado: `useVisto`, `<ChoqueDeGuardado>` y las funciones de `src/lib/datos/agenda.ts`, que ya están escritas; faltan las acciones de la página y las pantallas.

Reglas del PM para el 117: sin ayudantes que no hagan falta, solo las pruebas de lo tocado, subir la rama en cada avance y escribirle al terminar cada PR o si algo detiene. Migraciones con número provisional.
Maqueta aprobada: https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX; copia en `docs/especificacion/origen/maquetas/administrativo-calendario.html`. En teléfono, solo funcional.

Decisiones mías del PR 2: la cirugía pasada que nadie cerró dice «Sin cerrar», no «Realizada»; la rejilla se alarga si algo cae fuera de 07:00 a 20:00; el evento ocupa una hora (solo se guarda su inicio).

Lo que se intentó y no sirvió: `docs/maquetas/agenda-servicio.html` no consta aprobada; solo referencia. `src/componentes/calendario/` (FullCalendar) no da la maqueta: solo lo usa la muestra.
Preguntas abiertas, de Ángel por el PM: si se contesta por escrito y cuándo se imprime el documento. Sin verificar, para la fase 12: un director que ve todos los servicios y un coordinador que solo ve lo quirúrgico.
Para probar en local: Postgres con clave `postgres`, `BD_LOCAL=<nombre> npm run bd:reiniciar`, y una copia de la base (`create database … template …`) por prueba, a la vez. Los tipos salen sin Docker: `npx supabase@3.4.0 gen types typescript --db-url … --schema public --schema app`, quitando `dearmor`, `gen_random_uuid`, `gen_salt` y `pgp_armor_headers` de `public`.
Primer paso de la siguiente sesión: leer mensajes; corregir las dos fallas del 325 y avisar a Quirófano; seguir con las hojas del PR 3. La 1409 está lista en un commit local de la rama del 323, sin subir hasta el aviso del PM: si se pierde, es solo renombrar la 1560.
