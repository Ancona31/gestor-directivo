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

RELEVO 27-dic-2026 (decimoquinta parte)
Pedido en curso: **117**, construir la agenda, en PR chicos y en este orden:
1. Base: PR 323, **unido**, 1409.
2. Calendario: PR 325, **unido** (`f15b7eb38`), sin migración.
3. Capturar: PR 331, rama `claude/agenda-3-capturar`, en `5f3dd215f`: con `develop`, su migración ya es **1417**, y se agregó «al volver con «atrás» se ve lo que dice la dirección» (pedido de Quirófano; `CalendarioServicio` y `e2e/administrativo-direccion-al-volver.spec.ts`, lanzado a mano en CI, sin ver pasar). Acceso y Quirófano lo pasaron antes de esto. **Espera su turno por el número: el PM avisa.**
4. Avisos: PR 337, rama `claude/agenda-4-avisos`, en `ff4ad9ce6`, con la 3 nueva. **Quirófano lo pasó en `94c462414`.** Se une después del 331.
5. **Suplente de fuera:** PR 343, visto de Acceso en `d4fa3ed78` (27-dic). Falta su CI en verde; luego avisar al PM: pide número final para la 1562 y mandarle las capturas de lo que no está en la maqueta («Es la misma persona» y «ya no tiene acceso»). Si al traer `develop` o al renumerar cambia algo más que el número, mandárselo a Acceso. La rama de Piso `piso/suplente-de-fuera` sale de esta y ya pasó mi revisión.
El PM ya sabe que el 331 y el 337 quedaron listos; el 331 espera el turno que dé el PM.
Días después de publicar la 1: quitar el permiso directo de `ausentismos`.
El PM dijo: los e2e largos no se esperan, corren de noche; el aviso de los R1 en la lista se queda.

PR 3, ya escrito:
- Migración 1417: `fn_quitar_ausencia` contesta lo que había y `fn_regresar_evento`; con su prueba de dos hospitales. Los dos pendientes de Acceso (deshacer con suplente; Personas y Plantilla avisan si otra persona cambió la ausencia), hechos.
- Reglas en `src/lib/dominio/agenda-captura.ts`, con pruebas; operaciones en `src/lib/datos/agenda-captura.ts`; acciones en `src/app/(personal)/administrativo/acciones.ts` (una acción con `refresh` no puede vivir en `src/lib`: lo impide `verificar-capas`).
- Pantallas en `src/componentes/calendario/servicio/captura/`: `useCaptura` (lo que se hace en un toque y qué hoja abre), `Hojas`, `useFormAusencia`, `useFormEvento`, `useFormFechas` (festivo y sin vacaciones), `HojaCirugias`, `partes`, `useLeido`, `useCambiosAgenda` (guardar, avisar y deshacer). «Agregar» en el encabezado; el jefe agrega al tocar un día vacío o una hora.

PR 3, comprobado: visto en el navegador con datos ficticios armados a mano (1280 y 390 px): ausencia con suplente y cirugías, residente con guardias, evento semanal, choque, festivo y sin vacaciones. Los e2e no corren aquí (no hay Docker): se lanzan a mano en `ci.yml`; el suyo es `e2e/administrativo-captura.spec.ts`.


E2e, corridas a mano (una por rama, la nueva espera a la anterior; ver con `gh api …/actions/workflows/ci.yml/runs?branch=<rama>`). En la 52038242065 (rama 2, commit viejo) fallaron por el menú `quirofano-barra-personal` (3) y `barra-lateral-modulos` (tira plegada): corregidos en `dfd4d7ac0`. Fallaron también, y no parecen del calendario: `primer-arranque:145` y `rendimiento-pantallas:137` («relevo por inactividad»: el bloqueo gana al clic). Pasaron en `develop` el 26-dic (56fb7a562), antes de los PR 309, 267 y 313: comprobar si se repiten en la corrida nueva y, si sí, contárselo al PM.

PR 4, ya escrito (rama `claude/agenda-4-avisos`, sin migración):
- `src/lib/dominio/agenda-avisos.ts`, con pruebas: `ventanaDeAvisos(hoy)` (de hoy al fin de la siguiente quincena) y `avisosDeLaAgenda`. No dependen del mes a la vista: la página los lee aparte y solo para el jefe. Si esa lectura falla, el calendario sale igual y lo dice.
- `Avisos.tsx`: uno o dos a la vista; con más, «N por resolver». Primero las cirugías de un ausente y luego por fecha.
- «Ver» abre todas las guardias con poca gente (`HojaGuardias`) y se resuelven de corrido, como en la maqueta.
- R1: recordatorio en el calendario el 15 de febrero, con sus dos opciones, choque y Deshacer. Solo guarda la decisión: no mueve ninguna guardia. Que salga además en la lista del 15 de febrero al 1 de marzo es mío, no está en la maqueta.
- Comprobado: 4,594 pruebas, `build`, lint, tipos, `verificar`, y en el navegador con datos ficticios (1280 claro y oscuro, 390 px). Falta: e2e, revisión de Quirófano.

PR 5, suplente de fuera. Lo decidido por Ángel: se da de alta como médico de base solo por esas fechas, se le puede programar, y al terminar su acceso se cierra solo sin borrar lo que hizo. En la maqueta (`camposFuera`, `altaFuera`, `cerrarFuera`): opción «De fuera del servicio» entre los suplentes, con Nombre y Matrícula y el texto «Médico de base del… al…. Su acceso se cierra solo.»; en el detalle, «de fuera, acceso hasta el…». Si se agrega una pantalla que no está en la maqueta, mandar capturas al PM antes de unir.
- **Acordado con Acceso (27-dic); lo escribo yo y él lo revisa**, en una migración aparte y desde la última versión de cada función:
  - Marca «de fuera» en `medicos_base`, sin escritura directa: solo la cambian funciones. Índice en `ausentismos(suplente_id)` de las no anuladas.
  - `app.fin_de_acceso(persona)`, solo para los de fuera: si hoy (`app.hoy_del_servicio`) cae en una ausencia no anulada que suple, el último día de esa; si no, una fecha normal ya pasada (nunca nulo ni `-infinity`). `app.estado_de_sesion` pasa a usarla en sus dos lugares. `entrar_con_pin` no se toca.
  - El alta va en la misma transacción que la ausencia (`fn_guardar_ausencia`), con su clave de repetición. No entra al rol. No se marca `activo = false` al terminar.
  - Su código se crea en Personal desde 6 días antes y sirve desde el primer día (`persona_para_codigo`); el mensaje dice desde qué día sirve.
  - Matrícula repetida: si es de fuera y del mismo servicio, se reusa enseñando primero el nombre que ya tiene y con un toque para confirmar, sin cambiárselo. De baja: se dice, y se reactiva en Personal. De otro servicio: se rechaza sin decir quién ni de cuál.
  - `rotante_por_vencer` no se manda para él: excluirlo en `mantener_accesos_servicio`.
  - Fuera de sus fechas no se ofrece como cirujano (lo ve Quirófano), tratante ni para pendientes (Piso), ni como suplente ya listo. Tampoco puede ser suplente de la jefatura ni moderador de la colegiada.
  - Pruebas que pide, con dos hospitales: antes, primer día, último, en medio de dos ausencias y después; acortar, quitar y deshacer la ausencia con su sesión abierta; matrícula repetida en el mismo servicio, en otro y en el hospital vecino; repetir el alta sin respuesta.
- Sus cirugías después de su fecha salen en rojo («ya no tiene acceso», en la maqueta).

- **Diseño que sigo (27-dic):**
  - `medicos_base.de_fuera boolean not null default false`, solo lectura para la app, con `check (not de_fuera or orden_rol is null)`: así nunca entra al rol y no hay que reescribir `fn_ordenar_rol` ni `fn_reactivar_persona`. El índice `ausentismos_suplente` ya existe (1409).
  - `fn_guardar_ausencia` acepta en `p_datos` la clave `fuera` = `{nombre, matricula, misma?}`, solo si se ausenta un médico de base o el jefe. Se resuelve a `suplente` después de `guardado_repetido`, y la respuesta guarda el suplente para que repetir no vuelva a darlo de alta. `misma` es el id que el jefe confirmó. Pistas de error: `confirmar_suplente` (con id y nombre en el detalle), `suplente_de_baja`, `ya_es_del_servicio`, `matricula_ocupada` (otro servicio o residente: sin decir quién).
  - Por id sí se acepta uno de fuera ya dado de alta: «Deshacer» lo necesita. La pantalla solo no lo ofrece.
  - `persona_para_codigo` lo admite si alguna ausencia que suple empieza de hoy a 6 días o está en curso. `comprobar_codigo` no cambia: antes del primer día contesta «incorrecto», y por eso el mensaje del código dice desde qué día sirve.
  - No suplente de jefatura: `validar_suplencia`. No moderador: `candidatos_a_moderador` y `fn_nombrar_moderador`. Aviso de fin: `mantener_accesos_servicio`.
  - `leerParaCapturar` trae `de_fuera` para no ofrecerlos en la lista; en el calendario, sus cirugías fuera de sus fechas en rojo. Falta ver qué enseña Accesos (`accesos-jefatura.ts`, usa `fin_acceso`) y avisar a Quirófano y a Piso.

PR 5, cómo va:
- **Base, hecha:** 1562 con su prueba (pasa), 999 y 1487 (`sin_nada` 1797 y `sin_servicio` 3287: son búsquedas por el id de la persona ya comprobada y la de matrícula, que es de todo el hospital; decirlo en el PR). También `resumen_accesos_del_servicio`: el de fuera sin acceso no cuenta en «X de Y con PIN». Esto último falta en la prueba.
- **App, hecha y en verde (tipos, lint, unitarias de `src/lib`):** `captura/DeFuera.tsx` (nombre, matrícula y «Es la misma persona»), en Agregar, Cambiar ausencia y Poner suplente; `Resultado` lleva `confirmar`; aviso «ya no tiene acceso y tiene…» y «Resolver»; detalle «de fuera, acceso hasta el…»; en Personal, `insigniasDe`, `recibeCodigo` y `textoSinCodigo` (`accesos-jefatura.ts`) y el mensaje del código con su primer día. El rol no lo lista (`leerRol` lo filtra).
- **Falta:** Personal no se vio en el navegador. Aparte: antes de su primer día, quien ya tiene PIN lee «Tu acceso terminó».
- **Para Quirófano y Piso:** fuera de sus fechas todavía se ofrece como cirujano al programar, como tratante (`medico_tratante_valido`, `carga_por_medico`) y para pendientes. La regla: `not app.es_de_fuera(id)` o que ese día supla a alguien.

Falla ajena, ya avisada al PM: «base-de-datos-horas (07:05)» falla en `1403_entrega_todo_lo_operado.sql:335`, de Piso (PR 305). Comprobado en local con el reloj a las 07:05: falla igual sin las migraciones de la agenda.

Decisiones del PR 3: si chocan los suplentes de guardia al guardar, la base no dice qué día: se avisa, se sueltan los elegidos y se vuelve a leer. Una cirugía que cambia a un festivo se confirma en la misma hoja. Al apagar «se repite» de una serie no se ofrece Deshacer: se perderían los días quitados. «De fuera del servicio» no se pone hasta acordar el acceso por fechas con Acceso. No se crean operaciones nuevas de cirugía. El aviso con «Deshacer» va dentro de la hoja abierta: fuera no se podría tocar.

**118, quinta vuelta (en curso, va primero):** cada opción de Incapacidad tiene su final. «No me han pagado»: solo la indicación. «Error», «Me hacen falta días» y «ST-2»: el paciente llena sus datos y sale un comprobante para su médico (teléfono y carta, con Descargar e Imprimir), con folio propio que no cuenta como queja; dice «refiere», sin diagnóstico; en ST-2 la copia de la ST-7 calificada es obligatoria. Encabezado con los dos logos de Configuración: el del hospital y, en el segundo, el del servicio. Los textos se cambian en Jefe › Textos. Está en la maqueta del mismo enlace al terminar; avisar al PM con máximo dos dudas. No se construye hasta el sí de Ángel.

**120, investigado y contestado al PM el 27-dic, sin corregir nada:** el calendario cuenta a los integrantes de la guardia igual que el censo y la entrega (`cobertura_guardia`), por día y sin tope. Quien entra hoy no sale en los días anteriores; y a un rotante con fecha de fin pasada ya no lo cuentan, pero Personas y Guardias sí lo enseñan (de Acceso). Falta que Ángel diga qué día abrió. Posible arreglo: decir en el detalle «Entró a la guardia el…».

**118, cuarta vuelta: hecha y avisada al PM el 27-dic**, mismo enlace; espera a Ángel (el documento de cambio de médico ya lo aprobó). Cambios: teléfono de exactamente 10 números, correo con formato correcto (al construir, los dos se comprueban también en la base), una sola frase sobre incapacidades y el logo. Duda enviada: hoy el logo es del hospital, no de cada servicio. Dudas enviadas: días que sirve el QR de la solicitud (30 en la maqueta), si la solicitud lleva el folio de la queja (así está) y otra que va solo por mensaje. Al aprobarse, copiarla a `docs/especificacion/origen/maquetas/`.

**118**, segunda vuelta, maqueta «Atención a pacientes» (paciente, tele, jefe y ojito en Quirófano, conectados): hecha y avisada al PM el 27-dic, mismo enlace https://claude.ai/artifact/GBdWyw8fKVBPLXmUwV3oAg. Espera a Ángel; nada se construye hasta su sí. Dudas enviadas: si los suspendidos le salen solos al jefe (así está), si lo que contesta el jefe queda como «lo que se acordó» (así está) y qué papeles se piden de verdad (los de la maqueta son de ejemplo). Al aprobarse, copiarla a `docs/especificacion/origen/maquetas/`. Una parte del pedido va solo por mensaje, no se escribe aquí.

Reglas del PM para el 117: sin ayudantes que no hagan falta, solo las pruebas de lo tocado, subir la rama en cada avance y escribirle al terminar cada PR o si algo detiene. Migraciones con número provisional.
Maqueta aprobada: https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX; copia en `docs/especificacion/origen/maquetas/administrativo-calendario.html`. En teléfono, solo funcional.

Decisiones mías del PR 2: la cirugía pasada que nadie cerró dice «Sin cerrar», no «Realizada»; la rejilla se alarga si algo cae fuera de 07:00 a 20:00; el evento ocupa una hora (solo se guarda su inicio).

Lo que se intentó y no sirvió: `docs/maquetas/agenda-servicio.html` no consta aprobada; solo referencia. `src/componentes/calendario/` (FullCalendar) no da la maqueta: solo lo usa la muestra.
Preguntas abiertas, de Ángel por el PM: si se contesta por escrito y cuándo se imprime el documento. Sin verificar, para la fase 12: un director que ve todos los servicios y un coordinador que solo ve lo quirúrgico.
Para probar en local: Postgres con clave `postgres`, `BD_LOCAL=<nombre> npm run bd:reiniciar`, y una copia de la base (`create database … template …`) por prueba, a la vez. Los tipos salen sin Docker: `npx supabase@3.4.0 gen types typescript --db-url … --schema public --schema app`, quitando `dearmor`, `gen_random_uuid`, `gen_salt` y `pgp_armor_headers` de `public`.
Primer paso de la siguiente sesión: leer mensajes; CI del 331 y del 337 y avisar al PM; luego lo que falta del PR 5.
