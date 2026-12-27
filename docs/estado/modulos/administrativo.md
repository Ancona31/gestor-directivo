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

RELEVO 27-dic-2026 (decimoctava parte)
**Orden del PM: 331 → 337 → 343, sin atrasarlos; mientras esperan pruebas, construir el 118 en `claude/atencion-1-base`; el detalle de guardia del 120, después del 331.**

**118, PR 1 (turnos y tele), en `claude/atencion-1-base`.** Especificación aceptada: `docs/especificacion/atencion-a-pacientes.md`.
- **Hecho y subido:** migración 1620 con su prueba en verde (llamar y cerrar, límite de un día, mensaje, dirección de la tele, días cerrados y minutos del aviso), `src/tipos/bd.ts` a mano, `src/lib/dominio/atencion.ts`, `src/lib/datos/atencion.ts`, `src/lib/servidor/atencion.ts` y `src/lib/servidor/privilegiado/enlace-de-la-tele.ts`. El código de app no ha pasado `lint` ni `tsc`.
- **Falta:**
  - Pública: `src/app/api/atencion/tele/route.ts` (POST con el token, `ipDelCliente`, `responder` y `esRobot` como en `api/quirofano/dia/leer.ts`), `src/app/(publico)/tele/[token]` que pregunta cada 5 segundos y a los 2 minutos sin red se tapa. En `src/proxy.ts`, `esRutaTele` con sin rastro y sin marco; `/tele` en `RUTAS_APARIENCIA_DE_FABRICA`. La recarga por versión nueva ya la hace la app sola.
  - Jefe: `src/app/(personal)/administrativo/atencion` (página, acciones, lista «Afuera», caso, «Agregar turno», «Horario de turnos», parte Tele). `useCambios` y `useTarjetaDeChoque` se importan de `jefatura/_componentes`. En «Horario», cada parte lleva su clave, que se conserva al reintentar; si choca, `parte` dice cuál.
  - Navegación: `RUTA_ATENCION` en `bloques.ts` (solo jefe), `CON_MARCO` de `barra-modulos.ts` y pestañas del teléfono para el jefe. Avisar a Base.
  - `/jefatura/turnos`: quitar la lista de hoy y «Dar un turno fuera de cupo», que se mudan; `turnoFueraDeCupo` debe usar el `MotivoTurno` nuevo. Actualizar `e2e/jefatura.spec.ts`.
  - Pruebas unitarias y un e2e; `npm run lint`, tipos, `npm run verificar`, `bd:todo` y PR a `develop` (revisa Acceso).
- **Decidido:** hasta el PR 2 no hay QR, así que la tele dice «Pida el suyo en jefatura». Los filtros por motivo llegan con los demás motivos. Cierre 24:00 se captura como 00:00. El mensaje vacío usa el de fábrica, que salta los días con límite 0. En el PR hay que decir que «Que pase» fuera de orden lo pidió Ángel y la maqueta no lo enseñaba, y que el grupo 38 de `separacion_por_grupo.sql` pasó de 42/11 a 44/13 por `tele_de_turnos`.

**331:** la corrida completa 52069194944 (`b76f2617c`) seguía con los e2e a las 07:05 UTC; lo demás, en verde, con la 1403 07:05. Al terminar, decirle al PM si pasaron `administrativo-captura` y `administrativo-direccion-al-volver`, y si las otras dos fallan igual en `develop` (52068415537).

**Después:** PR 2 a 8 del 118 en el orden de la especificación §9; 120 («Entró a la guardia el 26 dic»), PR chico tras el 331; 343 espera el número final de la 1562.

RELEVO 27-dic-2026 (decimoséptima parte)
**Orden del PM (27-dic, 06:23 UTC): 331 → 337 → 343, sin atrasarlos; mientras esperan pruebas, construir el 118 en otra rama; el detalle de guardia del 120, después del 331.**

**0. Lo último (06:50 UTC).** Ya avisé al PM que el 331 (`b76f2617c`, 1420) tiene en verde las rápidas; `develop` avanzó al 348 y entra sin choques. Falta ver, en la corrida completa 52069194944, mis dos pruebas (captura y dirección al volver) y la 1403 de las 07:05, y avisarle. Comparar con 52068415537 de `develop`.
**118: especificación final y reparto en ocho PR, aceptados por el PM en ese orden** (`docs/especificacion/atencion-a-pacientes.md`, rama `claude/atencion-1-base`, desde `develop`). Construyendo el **PR 1, turnos y tele**; todavía sin código. Lo que voy a hacer:
   - Migración 1620: motivos nuevos (`incapacidad`, `piso`, `suspendida`; `conflicto` es Queja); `turnos_jornadas.cupo` para el límite de un solo día (0 = sin turnos; `app.tomar_turno` usa ese y, si no hay, el del horario); mensaje del jefe cuando se acaban, junto al horario; llamar al siguiente o a otro y cerrar al anterior en un solo paso, con lo visto y clave contra repetidos; lectura del día para el jefe; dirección fija de la tele con su huella, igual que 1415 pero en tabla propia y solo de la jefatura; lectura pública solo para el servidor.
   - `turnos` y `turnos_jornadas` avisan en vivo: sumarlas a `app.en_vivo_version`, a la lista de la prueba 690, a los permisos de la 999 y a los casos de la 1486; prueba propia con dos hospitales.
   - Pantalla `/administrativo/atencion`, solo del jefe y su suplente (`src/lib/navegacion/bloques.ts` es de Base: avisarle). La hoja «Horario de turnos» guarda con lo que ya existe (`guardarAjustesDelServicio`); los días de la semana siguen en Configuración. «Agregar turno» se muda aquí desde `/jefatura/turnos`.
   - Mensaje de fábrica: «Regrese mañana desde las 8:00.», y si mañana no se atiende, el día que sigue.
   - Pasar a alguien fuera de orden lo pidió Ángel, pero la maqueta no lo enseña: un botón en su caso; decirlo en el PR.
   - **Del PM:** «Abrir en la tele» da una dirección fija que se puede cambiar; al cambiarla, la anterior deja de enseñar. En la pantalla, una línea que explique cómo ponerla en la tele. La tele enseña solo número, nombre e inicial, y lo del día. El turno sale **solo** con el QR del día: desde la dirección fija se consulta y se escribe, pero no se saca turno, tampoco con la de ayer (PR 2).
   - El QR del paciente no aparece en la tele hasta el PR 2, porque antes no abre nada.
**1. PR 331** (`claude/agenda-3-capturar`, `b76f2617c`): trae `develop` hasta el 335 y su migración es la **1420**. Corrida rápida del PR y corrida completa (lanzada a mano) en marcha. Comparar con la corrida completa de `develop`, 52068415537 (`1f2b23764`). Las cinco fallas de la corrida anterior (52055820522):
   - `administrativo-captura` y `administrativo-direccion-al-volver`: eran errores de mis pruebas («Guardar» está en el pie de la hoja; el radio va oculto bajo su letrero). Corregidas, sin ver pasar todavía.
   - `1403` a las 07:05: la rama no traía el 341. Ya lo trae.
   - `terminar-a-la-vista` a 1024 × 480: es de Acceso; ya se lo mandé con la causa probable (cuenta un renglón recortado por la lista de la barra).
   - `rendimiento-pantallas:137`: **me toca con Rendimiento hasta tener la causa.** Ver abajo.
   Si las dos últimas también fallan en `develop`, no detienen el 331 (dicho por el PM). Avisarle con las rápidas en verde y la 1420.
**2. PR 337** (`claude/agenda-4-avisos`, `ff4ad9ce6`): se une después; traerle la 3 y `develop`. Visto de Quirófano en `94c462414`.
**3. PR 343** (suplente de fuera): visto de Acceso en `d4fa3ed78`; CI en verde en `95de7e639`. Después agregué `6198235cd`: al pasar a otro la cirugía de quien ya no entra ese día no se ofrece «Deshacer», porque la base del 346 lo rechaza (solo `HojaCirugias.tsx`). El PM da el número final de la 1562 cuando le toque. Capturas para Ángel, ya enviadas: https://claude.ai/artifact/4aEGWhYXm6Y7qWnkNTYXit. El **346** de Quirófano se une justo detrás: contesté REVISIÓN PASA en `3d45f6c3a`.

**Relevo por inactividad (`e2e/rendimiento-pantallas.spec.ts:137`, variante «por inactividad»), lo que sé:** la captura del error enseña «¿Quién eres?»: el bloqueo sí funcionó. El vigilante (`VigiladorSesion`) ganó antes del clic en «Resumen de piso» y la prueba se quedó esperando un enlace que ya no existía, aunque su propio comentario dice que puede ganar cualquiera de los dos. El primer clic lo tapa `<html>`, seguramente por la animación entre pantallas. Pasaba en `develop` `56fb7a562` (26-dic); falla desde `53cd872f0`, que ya traía el 309 y el 313, no el 324. Falta: por qué ahora gana siempre (sospecha sin comprobar: el 309 cambió la animación de la barra) y si a una persona se le pierden toques en la barra mientras dura la animación. Arreglo de la prueba: aceptar que el enlace ya no esté.

**4. 118 · Atención a pacientes: APROBADA por Ángel el 27-dic** («Aprobar las dos»), maqueta https://claude.ai/artifact/GBdWyw8fKVBPLXmUwV3oAg, versión `1798351577-ab57`. Lo pedido:
   - Primero la especificación final (`docs/especificacion/`), con cada punto aprobado y las palabras de Ángel, y el reparto en PR chicos, cada uno útil por sí solo. Mandar el reparto al PM en ocho renglones y empezar el primero sin esperar respuesta.
   - Nada que no esté en la maqueta. Textos en Jefe → Textos como quedaron; los del comprobante, fijos. Quien no tenga impresora lo imprime en el TAOD con el QR.
   - Lo público (entrada del paciente, su página, documentos con QR y tele) cumple lo acordado por mensaje: aquí solo la regla, nunca el detalle. **La maqueta no se copia al repositorio** sin quitarle esa parte: preguntar al PM. Nada de otro servicio y nada clínico al paciente.
   - «Reprogramar» y los suspendidos usan lo que ya existe en Quirófano, sin copiarlo. Logos: los dos de Configuración (hospital a la izquierda, servicio a la derecha).
   - Migraciones provisionales de la **1620 a la 1659**. Pruebas SQL con dos unidades. Revisan: Acceso, lo público y la entrada; Quirófano, programación y documentos.
   - Teléfono (10 números) y correo se comprueban también en la base. El correo avisa mientras se escribe y es opcional.
   - Últimos cambios: «Me hacen falta días» lleva las últimas 3 incapacidades en foto o copia; «Tiene un error», copia o foto, con un solo campo «¿Qué está mal y cómo debe decir?» y un solo renglón «Corrección que solicita»; membrete de la familia de `src/lib/pdf/plantillas/formatos/piezas.tsx`, sin clave de formato.
**5. 120:** el detalle de la guardia en el calendario dirá «Entró a la guardia el 26 dic». PR chico, después del 331.

Avisar al PM solo al terminar un PR, al detenerme o si necesito una decisión. Ángel duerme hasta la mañana.
Días después de publicar la 1: quitar el permiso directo de `ausentismos`.

PR 3, ya escrito:
- Migración 1420: `fn_quitar_ausencia` contesta lo que había y `fn_regresar_evento`; con su prueba de dos hospitales. Los dos pendientes de Acceso (deshacer con suplente; Personas y Plantilla avisan si otra persona cambió la ausencia), hechos.
- Reglas en `src/lib/dominio/agenda-captura.ts`, con pruebas; operaciones en `src/lib/datos/agenda-captura.ts`; acciones en `src/app/(personal)/administrativo/acciones.ts` (una acción con `refresh` no puede vivir en `src/lib`: lo impide `verificar-capas`).
- Pantallas en `src/componentes/calendario/servicio/captura/`: `useCaptura` (lo que se hace en un toque y qué hoja abre), `Hojas`, `useFormAusencia`, `useFormEvento`, `useFormFechas` (festivo y sin vacaciones), `HojaCirugias`, `partes`, `useLeido`, `useCambiosAgenda` (guardar, avisar y deshacer). «Agregar» en el encabezado; el jefe agrega al tocar un día vacío o una hora.

PR 3, comprobado: visto en el navegador con datos ficticios armados a mano (1280 y 390 px): ausencia con suplente y cirugías, residente con guardias, evento semanal, choque, festivo y sin vacaciones. Los e2e no corren aquí (no hay Docker): se lanzan a mano en `ci.yml`; el suyo es `e2e/administrativo-captura.spec.ts`.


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

Decisiones del PR 3: si chocan los suplentes de guardia al guardar, la base no dice qué día: se avisa, se sueltan los elegidos y se vuelve a leer. Una cirugía que cambia a un festivo se confirma en la misma hoja. Al apagar «se repite» de una serie no se ofrece Deshacer: se perderían los días quitados. «De fuera del servicio» no se pone hasta acordar el acceso por fechas con Acceso. No se crean operaciones nuevas de cirugía. El aviso con «Deshacer» va dentro de la hoja abierta: fuera no se podría tocar.

**120, investigado y contestado al PM el 27-dic, sin corregir nada:** el calendario cuenta a los integrantes de la guardia igual que el censo y la entrega (`cobertura_guardia`), por día y sin tope. Quien entra hoy no sale en los días anteriores; y a un rotante con fecha de fin pasada ya no lo cuentan, pero Personas y Guardias sí lo enseñan (de Acceso). Falta que Ángel diga qué día abrió. Posible arreglo: decir en el detalle «Entró a la guardia el…».

Reglas del PM para el 117: sin ayudantes que no hagan falta, solo las pruebas de lo tocado, subir la rama en cada avance y escribirle al terminar cada PR o si algo detiene. Migraciones con número provisional.
Maqueta aprobada: https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX; copia en `docs/especificacion/origen/maquetas/administrativo-calendario.html`. En teléfono, solo funcional.

Decisiones mías del PR 2: la cirugía pasada que nadie cerró dice «Sin cerrar», no «Realizada»; la rejilla se alarga si algo cae fuera de 07:00 a 20:00; el evento ocupa una hora (solo se guarda su inicio).

Lo que se intentó y no sirvió: `docs/maquetas/agenda-servicio.html` no consta aprobada; solo referencia. `src/componentes/calendario/` (FullCalendar) no da la maqueta: solo lo usa la muestra.
Preguntas abiertas, de Ángel por el PM: si se contesta por escrito y cuándo se imprime el documento. Sin verificar, para la fase 12: un director que ve todos los servicios y un coordinador que solo ve lo quirúrgico.
Para probar en local: Postgres con clave `postgres`, `BD_LOCAL=<nombre> npm run bd:reiniciar`, y una copia de la base (`create database … template …`) por prueba, a la vez. Los tipos salen sin Docker: `npx supabase@3.4.0 gen types typescript --db-url … --schema public --schema app`, quitando `dearmor`, `gen_random_uuid`, `gen_salt` y `pgp_armor_headers` de `public`.
Primer paso de la siguiente sesión: leer mensajes; ver las dos corridas completas y avisar al PM del 331; luego el 337, el relevo por inactividad y la especificación del 118.
