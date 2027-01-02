# Administrativo · actualizado 30-dic-2026

Comprobado leyendo el código de `develop` (58f6b8ac) y los documentos. No se abrió la app ni se corrieron pruebas. La fase 11 tiene maqueta aprobada y está en construcción (pedido 117). Lo de la migración 1409 sí se comprobó con sus pruebas en una base local.

## Relevo, 2-ene-2027, 01:30 UTC (lo más nuevo; manda sobre lo de abajo)

- **156:** revisada dos veces la tarjeta del paciente para Piso; dada por buena. Nada pendiente.
- **160: UNIDO (PR 469, `b852d3fbd`, migración 1530).** Acceso y Seguridad, conformes. El detalle es reservado: solo por mensaje.
- **161, parte 1: terminada y unida.** Copia `$SP/wt-topes`, rama `adm-topes-paciente`, encima del 160; migración 1539. Sin texto ni pantalla nueva: solo los avisos que ya existen.
  - Quien tiene expediente en el servicio no cuenta para los topes ni lo detienen. De los demás, al día: 10 quejas por red y 20 por servicio; 20 mensajes sin turno por red y 30 por servicio (PM, 16:41 UTC). Entrar: 120 en 10 minutos por red, solo para ellos y solo la primera vez desde ese teléfono.
  - Hecho: migración (la genera `/tmp/gen.py`; ya vive en la rama), lista de la 999, y `entrada-del-paciente.ts` manda `p_ip` en la queja y el mensaje.
  - **UNIDO (PR 471, `b5a07bf32`, migración 1539).** Acceso y Seguridad conformes, con MCP; 5784 unitarias, navegador 7 de 7 y base completa 464 de 464. Nada pendiente.
  - 164 (Piso): con permiso para cambiar dos renglones de la prueba 1523; avisa antes si 1458, 1508 o 1516 no pasan.
  - Trampas: la migración va antes que la app, por eso `p_ip` es opcional; al cambiar de firma se pierden los permisos y hay que darlos otra vez; `banom.sh <números>` recrea la base `banom` con las migraciones de `wt-nombre`, no de `wt-topes`.
- **172 (parte 2 del 161): UNIDO Y PUBLICADO** (PR 493, `bd9e11522`, migración 1568, 2-ene 02:21 UTC). Pasos de prueba para Ángel, mandados al PM. Textos aprobados por Ángel: no cambiar ninguno. En GitHub solo la regla, no el motivo.
- **177 (EN CONSTRUCCIÓN): reportes del jefe.** Ángel aprobó la maqueta («Sí, así», con esas columnas; por el PM, 2-ene 06:12 UTC). Respuestas: 1. los 20 días de espera son **naturales** y el encabezado o la columna dice «días naturales»; Solicitudes sigue en hábiles y no se toca; 2. copia del Excel, «No hace falta»: no se guarda nada; 3. en espera, solo quienes no tienen fecha. Migraciones 1575 a 1577 si hacen falta (la 1574 es de Base y va antes). PR chicos; lógica en `src/lib/`, permisos en la base. Revisan Quirófano (suspendidas y procedimientos), Piso (estancias y qué falta) y Acceso (solo jefe y suplente, también la descarga). Meta de siempre al abrir, con 50 personas, sin hacer más lentos Censo ni Quirófano. Avisar al PM solo al estar listo para unir, al detenerse o si falta una decisión. Cambiar el dibujo a naturales. https://claude.ai/artifact/8WrxUPAyZQhfVAYCqFxPjp (slug `3cdb53a1-9fd5-420f-9e8c-34feaa654183`, versión `1798870152-5b15`). PM, 2-ene 06:05 UTC, literal en lo esencial: «primero estos cuatro, que ya tienen datos: estancia prolongada, en espera de cirugía y qué les falta, procedimientos del mes, y suspendidas con su causa. […] no inventes reportes, textos ni pasos que nadie pidió. Entrega: una sola maqueta con los cuatro, computadora y teléfono, datos ficticios, con el diseño que la app ya tiene, el menor número de toques y corta de leer. Compruébala tú antes. Mándame el enlace y […] máximo tres preguntas con tu recomendación. No construyas hasta que la apruebe. Fuera: reportes para directivos y tablero del mes. No me mandes avances, solo la maqueta lista.»
  - **Avance (2-ene):** copia `$SP/wt-topes`, rama `adm-reportes`, sin PR. **Hecha la base:** migración 1575, `app.reportes_del_jefe(p_mes)` (una sola lectura para los cuatro, jefe o suplente), su prueba con dos hospitales, 999 y `separacion_por_grupo.sql` (grupo 2d sube a 68, por `pacientes` y `salas`, que son de todo el hospital: decirlo en el PR). Pasan 1575, 999, 1486 y 1487. Con 60 internados, 60 de externa y 2000 operadas tarda 65 ms, lo mismo que el censo.
    - Reglas puestas: el mes sale del día en que se operó (entrada; si no, el del lugar; si no, el del cierre); la suspendida, del día de su lugar; quien ya se operó en este internamiento espera desde esa cirugía; en piso espera desde su ingreso y en externa desde que se envió; el que está en piso no se repite en externa; «Nueva fecha»: la de su reprogramación, la vigente o el día en que se operó de urgencia.
    - **Ya construido (2-ene, 07:50 UTC):** dos PR, en este orden: **500** (`adm-reportes-base`, lectura, migración 1575, sha `c13345eca`) y **501** (`adm-reportes`, pantalla y Excel, sale del 500, sha `0d7c4fa67`; al unirse el 500 se cambia su base a `develop`). La maqueta ya dice días naturales.
    - **Revisión: pasan los tres** en esas puntas, con «Compatible con MCP: sí» (Acceso revisó 3ccb4cc7c y 8b7b92a7f; lo posterior son arreglos que pidieron Quirófano y Piso). Arreglado: sale la urgencia suspendida sin internarse («Urgencias»); edad de `cirugia_urgencias`; alta demorada automática con `app.alta_demorada_desde`; «lista para programar» solo si su estado lo es o entra directo; si no, su estado y motivo como el Censo.
    - Comprobado en 26cee0862: 5969 unitarias, verificar, navegador 25 de 25, Supabase local, vaciar. Abre en 0.34 s (0.71 lejos) y vuelve en 0.09. 1569 y 1547 fallan en Supabase local por falta de permiso de superusuario, no por este cambio.
    - **Listo para unir (2-ene, 08:45 UTC), avisado al PM.** CI en verde en las dos puntas; 5970 unitarias; base 487 de 487. Falta que el PM una el 500, la 1575 se instale y luego se una el 501 (antes, su base a `develop`).
    - Con 50 personas y la base limitada a 1 GB: Reportes 0.35 s, volver 0.1. La base llega a 990 MB aun sin abrir Reportes y se reinició en algunas corridas; la lectura suma unos 3 MB por conexión. Trampa: `gentio.mjs` y `grabar.mjs` no aceptan pantallas sin consultas (pasa con la lectura por cambios).
    - Dejado a propósito: la bitácora no dice el mes bajado; una cirugía pasada sin cerrar sale con su fecha.
    - Textos que se reusan: `VENCIDO` de `quirofano/mis-solicitudes.ts`, `NOMBRE_PUNTO`, `fechaCorta` y `tituloMes` de `quirofano/dia.ts`, `ETIQUETA_TURNO`, `ETIQUETA_ESTADO`, `textoBasePendiente`, `causaDeDemora`, `formatoDiagnostico` (sin código).
    - Trampas: `batop.sh <números>` recrea la base; `una.sh <números>` corre la prueba sin recrearla; `perf1575.sql` mide.
  - Ya decidido por Ángel (`DECISIONES.md`, 26 y 30-dic; origen §7): solo el jefe los ve; se bajan en Excel; estancia prolongada es más de 7 días (ya se cambia en Configuración, `estancia_prolongada_dias`); el resumen rápido que pidió es «cuántos pacientes están en espera de cirugía más de 20 días, cuántos pacientes llevan más de 7 días en piso y la razón» y «la primera causa de suspensiones»: va como encabezado de cada reporte.
  - Suspendidas: usar `cuenta_en_estadistica` (1529): cuenta la que se cae en su día, también la cancelada; no la que quita el egreso ni la de antes de su día. Causas: lista oficial de `quirofano/causas.ts`.
  - Diseño elegido: «Reportes», tercera pestaña de Administrativo; los cuatro arriba, a un toque, con su cuenta; tarjeta con la cifra; lista en el teléfono y tabla en la computadora; «Bajar en Excel»; flechas de mes en los dos mensuales. Columnas, las de `administrativo-cocoit-y-reportes.md` §2, sin «plan» (se escribe a mano).
  - Fuera, porque lo propuso Claude y Ángel no lo aprobó: armar o guardar reportes propios y columnas a mano, gráficas y porcentajes.
  - Preguntado a Ángel por el PM: 1. los 20 días de espera, hábiles (recomendado, como en Solicitudes) o naturales; 2. si al bajar se guarda sola una copia de lo entregado (recomendado sí; aceptado en el origen §10, no está dibujado); 3. en espera, solo quienes no tienen fecha (recomendado).
  - La incapacidad solo se captura en consulta externa: en piso sale vacía.
  - Se hace en `$SP/maqueta177/index.html`, con el estilo de `$SP/maqueta172/index.html`; capturas como `$SP/shot172.cjs`. Nombres de la sesión: personas inventadas, sin nombres de hospital ni médicos reales.
  - Para la próxima: una acción se llama directo dentro de `guardarCambio` (prueba `sin-errores-mudos`), y toda función que guarda lleva «guardado: …» en su comentario (prueba 1309, `BD_LOCAL=<base> node scripts/verificar-guardados.mjs --bd`).

## Relevo, 30-dic, 16:05 UTC

**Después, 18:15 UTC. Vale esto sobre lo que sigue:**
- **151: terminado del todo.** Unido (447) y las pruebas completas sobre el commit final pasaron: base 457 de 457, 5569 unitarias y vaciar.
- **153: UNIDO (450, `76cbff893`); lo de la saturación, mandado al PM. Sin pedido en curso. Acceso, Base y Quirófano, bien.** Con el siguiente cambio, decir en la especificación §5.1 que, apagada, el sello del QR se queda en la barra hasta encender y recargar. Cómo se hizo: Rama `adm-apagar-atencion`, `7daec38bf`, copia `$SP/wt-apagar`. Se pidió revisión a Acceso (navegador y MCP) y ensayo a Base. Corriendo `$SP/tras153.sh`: `unit-153.txt`, `nav-153.txt`, `supa-153.txt`, `vac-153.txt`, `bdtodo-153.txt` (terminan en «FIN»). Pantallas ya miradas, iguales a la maqueta; falta lo que contesten, y mandar el sha en verde al PM. Migración `1526_atencion_apagar.sql` y su prueba con tres servicios de dos hospitales.
  - Base: `privado.atencion_pagina` (historia por servicio; sin renglón, encendida), `app.atencion_apagada`; la revisan `atencion_canal`, `atencion_entrar`, `atencion_documento`, `atencion_canal_de_la_tele`, `fn_direccion_para_el_paciente` y `atencion_persona_de` (de ahí parten las doce funciones del paciente). El jefe: `fn_pagina_de_pacientes(encendida, visto, clave)` y `fn_hoja_del_paciente`; `atencion_del_dia` trae `pagina`; la huella en vivo la cuenta.
  - App: `PaginaDePacientes.tsx` (la tarjeta de arriba), `DireccionFija` con `renovar` y `apagada`, ruta nueva `api/atencion/solicitud/[token]` con la sesión del jefe, `usePaciente` (si se apaga a medio escribir, el aviso sale ahí y no se pierde), `HojaPorDireccion`. Especificación §5.1. Navegador: prueba «Apagada» en `e2e/atencion-paciente.spec.ts`.
  - Los renglones 09, 14 y 24 de `separacion_por_grupo.sql` cambiaron: decirlo en el PR (nombre de quien la apagó y médico de la hoja, por hospital; la hoja se separó en su función).
  - PM (18:08): la tele sin QR se queda con «Pida su turno en jefatura». A Quirófano se le avisó del comprobante impreso (no se toca su archivo); falta su respuesta.
  - Hecho: SQL 1526, 999, 1487, 590, 690, 701, 1309, 1432, 1439, 1440, 1451, 1456, 1457, 1458, 1483 y 1523; unitarias de lo que toca, tipos y eslint. `bash $SP/bapag.sh <números>` recrea la base `bapag` y las corre.
  - Falta: `nav.sh` con `atencion-paciente`, `atencion-turnos` y `quirofano-comprobante`; `supa.sh`; unitarias completas, vaciar y `bd:todo`; mirar las pantallas (claro, oscuro, teléfono); subir, PR a `develop`; Acceso revisa (navegador y MCP), Base ensaya; sha en verde al PM. Qué frena y qué no ante una saturación, solo por mensaje al PM. Nada nuevo después de esto.

**Después, 17:40 UTC. Vale esto sobre lo que sigue:**
- **146: unido** (443, `233ae746f`).
- **151: Ángel aprobó las frases («Quedan así», 17:11 UTC). No cambiar ningún texto;** si una revisión lo pide, decírselo antes al PM. **Unido por el PM (447, `4ea280832`), sobre `1f3aadf79`;** las cuatro revisiones y el ensayo pasaron, con MCP. CI en verde y sha mandado al PM (17:50 UTC); unir lo hace él. Página en el mismo enlace, 30 frases en una sola vista: https://claude.ai/artifact/4kgmyXx9Qkvn6gkLBgJpG9 . `wt-prog`, rama `adm-piso-ya-programada`, `1f3aadf79`, con `develop` hasta el 443, sin PR, migración 1523.
  - «Revise bien el nombre y el número», solo si no se encontró a nadie (`conocido` de `app.atencion_inicio` → `sinPendientes`). Encontrado y sin nada pendiente: «En este momento no tiene una cirugía pendiente con [servicio]…». Falleció: «Pase con su médico tratante a recibir informes.» y nada más (Á, 30-dic; `general` → `SIN_INFORMACION`).
  - Consulta externa: las dos pantallas pintan `Fecha.tsx`. Lo vencido, por su nombre y a jefatura (`vencidos`, `loVencido`); suspendida y le faltó algo: «Le falta: …. Acuda por favor a jefatura.». Al internado nunca se le pide traer nada, y hay prueba.
  - Trasladado o que se fue estando grave: «ya no está en piso» y el día, sin su cirugía (`solo`), salvo la que le pidieron después de irse. 98 y 99: eso y debajo su cirugía, en las dos.
  - Alta demorada: «Su salida está en trámite.» (`tramite`), menos si falta el familiar. Operado con pendientes ya no dice «Protocolo incompleto». Urgencia de quien no se ha internado: «está en programación».
  - Piso, Acceso y Quirófano revisaron `687322d5e` y pidieron arreglos; todos hechos en `8f7654872`, y se les pidió revisar solo la diferencia (`git diff 687322d5e 1f3aadf79`). No llevar protocolo ya no calla la fecha: la calla `sin_cirugia` en un pendiente cancelado, si la cirugía es de antes. Traslado, también por la razón de su estado. Prealta vencida: ya se puede ir. Urgencia sin cerrar no tapa a la que sí espera; reprogramada y por autorizar, en programación. La de quien se fue trasladado o grave no regresa pasados los 30 días (`app.atencion_calla_su_cirugia`). La página recibe `pide`, ya no `urgencia`.
  - «Gracias por venir», solo a quien entró hoy con el jefe (`paso` de `app.atencion_inicio`); a los demás, «Su turno ya pasó.» (Á, 30-dic)
  - Suspendida que se queda abierta después de operar la nueva: la corrige Quirófano (154). No tocarlo aquí. La 1523 va primero; la de Piso pasó a 1524 y la 1522 queda sin usar.
  - Decidido por el PM (17:07): si le ponen fecha después de irse (`programada_en`), se dice debajo de su aviso, también a quien lleva otro servicio; la que ya tenía, no. Una defunción no cuenta si el mismo expediente tiene una estancia abierta y posterior (`app.atencion_defuncion`); otro expediente fallecido que coincida sigue callando. Se lo cuenta el PM a Ángel; si no lo quiere, se quita.
  - En verde: SQL 1523, 1439, 1440, 1451, 1456, 1457, 1458, 1508, 1516, 999, 690, 1486 y 1487; `verificar`. Sobre `b3d578239`: 5568 unitarias, vaciar, navegador 6 de 6 y 109 situaciones. Corriendo sobre `1f3aadf79` (`$SP/tras2.sh`): navegador, 109 situaciones, Supabase local y base completa (`$SP/bdtodo-151c.txt`, termina en «FIN»).
  - En el PR hay que decir: en la 1487 sube el grupo 17 (`atencion_defuncion` mira todo el hospital, como antes, porque el expediente es de la unidad).  El título lo pone el PM.
- **153 (botón de apagado de la página de pacientes), pedido de Ángel.** **EN CONSTRUCCIÓN: Ángel autorizó la maqueta (PM, 17:55 UTC). Tal como está en ella: el jefe sigue bajando quejas, el comprobante de cirugía impreso mientras está apagada sale sin dirección, solo jefe y suplente. Migración 1526, copia `$SP/wt-apagar`, rama `adm-apagar-atencion`. Comprobante ya entregado, literal: «Por el momento no se puede consultar este comprobante. Pregunte en jefatura.» Texto que no esté en la maqueta, al PM antes. Lo del impreso, acordarlo con Quirófano. Revisa Acceso (navegador y MCP); ensaya Base; mandar sha en verde. Nada nuevo después de esto.** Lista y maqueta entregadas al PM (16:40 UTC): https://claude.ai/artifact/YZAJJ45B1c8TLoYYPtdsR5 , fuente en `$SP/maqueta153`; faltan su sí y tres respuestas (texto del comprobante, hoja de la queja para el jefe, comprobante impreso sin dirección). No construir hasta entonces. Acceso y Rendimiento ya contestaron por mensaje y están de acuerdo con el plan, con ajustes. Lo que debe cumplir:
  - El dato va por servicio, aparte de las direcciones, para que renovar no la encienda; con historia; solo jefe o suplente; se manda el estado que se quiere, con lo que se vio. Apagada se contesta antes de leer nada más y sin contar como intento.
  - Conservar lo que el paciente estaba escribiendo. La tele sigue sin QR y sin crear dirección. El comprobante impreso de consulta externa (`quirofano/impresos.ts`) sale sin la dirección mientras esté apagada. `DireccionFija` dice que está apagada.
  - Las hojas usan la misma ruta que el jefe para bajar la de una queja (`ParteQuejas.tsx`): él la debe poder abrir. Texto propuesto por Acceso para un comprobante vigente: «Por el momento no se puede consultar este comprobante. Pregunte en jefatura.» Lo decide el PM o Ángel.
  - Qué frena y qué no ante una saturación, solo por mensaje al PM.
- Trampas: si Docker se cae, `rm -f /var/run/docker.pid; setsid dockerd &` y `scripts/supabase-local.sh arrancar` antes de `nav.sh`. En una prueba SQL, contar en el mismo `assert` que llama a la función que escribe no ve lo escrito. `src/tipos/bd.ts` va en orden alfabético.

**Después, 15:50 UTC. Vale esto sobre lo que sigue:**
- **Se levantó el alto: 151 en construcción** con las decisiones de Ángel sobre el 152 (mensaje del PM, 15:29 UTC; está completo en `ReadNotifications`/transcripción y resumido aquí). Copia `wt-prog`, rama `adm-piso-ya-programada`, sin PR. Migración **1523** (era 1520). Nunca «urgencia», «sin protocolo» ni el motivo.
  1. Fallecido, como hoy. Grave: «El paciente está delicado. Pase con su médico tratante a recibir informes.», con el nombre del tratante. Siempre visible el tratante del internado, o su suplente si está ausente.
  2. Protocolo completo o incompleto y lo que falta: estudios, interconsulta, donadores, material, fecha. Con fecha, también interconsulta y donadores.
  3. Lo detiene algo no nombrado (27, 30, 34, 35, 38, radiografía de control del 82): «protocolo incompleto», sin motivo; nunca «Listo».
  4. En evolución (18, 39, 57, 80): solo evolución y que se acerque a su tratante; el 57 también su fecha.
  5. Suspendida sin día (11, 12, 65, 66): las dos con el texto de «Mi fecha».
  6. Programada: la fecha y ya. Día pasado (68, 69): «Estamos actualizando su información; vuelva a consultar más tarde.»; la urgencia, desde las 07:00 del día siguiente.
  7. No se opera (44, 58, 67) y ya operado (79): solo su estado. Con otra cirugía (83 a 85), cómo va esa.
  8. Alta (87 a 95): prealta, ya se puede ir, ya de alta esperando ambulancia. Traslado (46, 61): en espera de traslado, sin fecha.
  9. Pasó a otro servicio (45, 59, 102): ya no está con el servicio (nombre de la configuración), que acuda a donde está internado. Manejo conjunto (22): sus pendientes del piso.
  10. Internado sin cirugía: su estado también en «Mi fecha». Egresó (96, 97, 100): ya no está en piso y el día de egreso. 19 a 21, 60 y 62: lo mismo en las dos.
- Cómo queda: `app.atencion_en_piso` decide todo (`aviso` y `estado`); las dos pantallas pintan lo mismo. «Ya no está» se dice 30 días después del egreso (falta decirle al PM ese número). 98 y 99: en piso, que egresó; en fecha, su cirugía. 101 queda con el mensaje general, porque no lo nombró.
- Falta: pantallas (un componente común), pruebas SQL 1523, 1458, 1508 y 999, tipos, especificación §3.3, e2e. Luego **una captura por caso, numerada** (recorrido de `$SP/152`), que Ángel ve antes de publicar; después Acceso, Piso, Quirófano y Base (ensayo). Escribir al PM con el enlace.
- **146:** `dda39fbb8`, rama `adm-su-turno-al-recargar`. Ángel aprobó textos y «Atrás». Falta el sí de Rendimiento (lo corre después del 432); entonces abrir el PR y mandar al PM el commit en verde.

**Después, 15:15 UTC:**
- 152: el PM ya tiene, por mensaje, los renglones por decidir en 9 grupos, el punto 4 y lo que la regla ya contesta. Falta la decisión de Ángel. No se construye nada de la página de la familia.
- 146: al recargar se queda en «Su turno»; recién sacado no vuelve a preguntar. `adm-su-turno-al-recargar`, sin PR: falta que lo pase Rendimiento y el sí de Ángel a los textos.

**151 DETENIDO por el PM (orden de Ángel): no construir ni subir nada más de la página de la familia.** Guardado en `adm-piso-ya-programada`, `d18bf7e0d`, sin PR, con `develop` y la 1517. Ahí está lo de grave, «En programación» para el jefe, y «Quiero mi fecha» que no sale en urgencia ni en grave. Lo pasaron Acceso, Piso y Base (ensayo), los tres con MCP; navegador, Supabase, vaciar y 5544 unitarias en verde; base completa 456 de 456. Decidido para cuando se retome:
- Grave: «El paciente está delicado. Pase con su médico tratante a recibir informes.» (cambia lo que hoy dice la rama). Nunca manda a jefatura ni al módulo de informes. La respuesta escrita por el jefe se queda aunque esté grave.
- Si egresa estando grave, ninguna fecha de cirugía; queda el mensaje general.
- **Nunca se dice** que es urgencia, que se programó sin protocolo o con protocolo incompleto, ni explicaciones internas. Queda anulada la frase de la urgencia.
- Menores de Piso, sin hacer: mientras llega la lectura nueva no pintar lo anterior; `atencion_vio_fecha` no mira el grave.
- La 1520 ya no espera a la 1518 (el 97 se recorrió a la 1522).
- Página privada de capturas (151 y 146): https://claude.ai/artifact/RByeJXjA4miayR2vZBjxaL . Trae la frase de grave anterior.

**PEDIDO 152, ENTREGADO al PM (14:55):** https://claude.ai/artifact/CQ58JvHpAkgmzMCSoQCCuz , 104 situaciones numeradas y frases repetidas A a G. Falta que Ángel diga cuáles se quedan y cuáles se quitan; hasta entonces no se construye. Lo pedido fue: Ángel decide qué se queda y qué se quita. Entregar al PM el enlace de una página privada, en tabla, por momento (ingreso, espera de cirugía, programado, operado, salida, y antes de internarse), en español llano, fácil de leer en iPhone, cada renglón numerado: qué lee **hoy** la familia, palabra por palabra, en «Mi paciente está en piso» y en «Mi fecha de cirugía», y dónde no lee nada. Sin inventar frases; donde su regla no alcance, «lo decide Ángel»; lo solo leído en el código, marcado.
- Su regla de lo que sí se dice, literal: «El avance del protocolo quirúrgico, si está completo, si está incompleto, si el paciente tiene interconsultas, si al paciente le hacen falta donadores, si al paciente le hacen falta laboratorios, si al paciente le hace falta fecha, si le hace falta irse de alta, si ya se puede ir de alta, en qué estado está, si está en evolución porque le pusieron antibiótico, solamente eso».
- Ya contestaron Quirófano (por mensaje) y Piso (página https://claude.ai/artifact/WdyiiVw5ptRhwjuZwpU5Nw).
- El recorrido en el navegador ya existe en el scratchpad, `152/`: `casos.json.py` (104 situaciones), `pre.sql`, `zz-152.spec.ts`, `ver.py`, y lo leído en `hoy.json` (lo instalado; `wt-e2e` en `08c07b918`, que tiene esas dos pantallas iguales a `develop`). Se corre desde `wt-e2e` con `D152=<carpeta> SALIDA=hoy npx playwright test e2e/zz-152.spec.ts`. La página sale de `pag.py` y `notas.py`.
- Lo más llamativo de lo leído: operado, prealta, alta, ambulancia, antibiótico y en evolución se leen igual («está en piso»); donadores no se dicen; una interconsulta ya con fecha no se dice; en cama ajena, fuera o esperando cama las dos pantallas se contradicen; internado sin cirugía lee en «Mi fecha» «Revise bien el nombre y el número»; la suspendida solo se dice en «Mi fecha»; con tercer nivel previsto sigue «Listo, en espera de que le asignen fecha».
- «Antibiótico» no es un valor: es texto libre. Alta voluntaria y traslado esperando ambulancia se guardan igual que un alta.

**146, listo salvo revisión:** `adm-su-turno-al-recargar`, `08c07b918`, con `develop`; navegador 6/6 y 5543 unitarias. Falta el sí de Ángel a la captura, la revisión de Rendimiento con MCP y abrir su PR. Es de «Su turno», no de las dos pantallas detenidas; ya le pregunté al PM si el alto lo incluye; no moverlo hasta que conteste.

## Relevo, 30-dic, 13:45 UTC (lo más nuevo; manda sobre lo de abajo)
**Unidos a `develop`:** 430 (1505 a 1515) y 438 (1516, el nombre de la especialidad, la que sea). La 1516 ya está instalada en pruebas.

**En curso: pedido 151, migración 1520**, rama `adm-piso-ya-programada` (copia `wt-prog`), sin PR. «Mi paciente está en piso» dice que la cirugía ya está programada. Frases aprobadas por Ángel, en `docs/especificacion/atencion-a-pacientes.md` §3.3 de esa rama. Quirófano pasó 7f94096db; Base tiene pedido el ensayo; Acceso pidió arreglos. Falta:
1. **Las dos pantallas dicen lo mismo en todos los casos** (PM): «Mi fecha de cirugía» también dice «en programación» y la urgencia ya programada. Plan: quitar el parámetro `p_urgencia_de` y que `atencion_cirugia_de` cuente siempre la urgencia programada de una estancia abierta, y conteste ella `en_programacion`. Así no cambia de argumentos ni de grupo en la 1487. Revisar `atencion_quiere_fecha`, que hoy solo acepta `espera` y `pasada`, y `EstadoDeCirugia` en `lib/dominio/atencion.ts`.
2. «Actualizado» se mueve al confirmarse el lugar: en `atencion_decir_piso`, la hora de ahora si lo dicho pasa entre `en_programacion` y `con_fecha`. La prueba debe envejecer `programada_en`.
3. Correr la 1487 y la 1486.
4. La frase de la urgencia la pregunta el PM a Ángel. Propuse: durante su guardia (`cirugia_urgencias.guardia`), «Su cirugía es de urgencia y ya está solicitada.»; pasada la guardia sin cerrar, «Estamos actualizando su información; vuelva a consultar más tarde.». **No abrir el PR como listo para unir hasta que conteste.**
5. Punto 19 del 29-dic: el aviso del teléfono no sale si está en piso ni se cambia ahí. Leído en `Fecha.tsx` (`enPiso || !cirugia.llamar`): se cumple. Decirlo en el reporte del 151.
6. Unir `develop`: el 438 entró aplastado (`2bf78ac3c`), igual que `8cc993cae`; unir primero su padre y luego ese con `-s ours`.
7. Repetir pruebas, tipos (`tipos:bd` en `wt-e2e`), navegador, Supabase, vaciar y base completa; nuevo sha a Acceso, Base y Quirófano; capturas al PM.
- Decir al PM: ya con fecha, la valoración abierta sale también si el jefe programó sin protocolo completo.

**Después: pedido 146**, rama `adm-su-turno-al-recargar` (copia `wt-turno`, `a22da01ff`, sin subir). «Su turno» lee al abrir y al recargar, sin preguntar sola. Texto propuesto: «Vale solo por hoy. Esté pendiente de la pantalla de la sala. Para ver aquí cómo va, vuelva a cargar esta página.» «Es su turno» lleva ahora «Atrás»: sin actualizarse sola, no había salida. La tele no cambia. Falta: captura para Ángel, su sí, correr completas `atencion-paciente` y `atencion-turnos`, y revisión de Rendimiento con MCP.

**Trampas nuevas:** Supabase aplica todas las migraciones en una sola sesión: una función `pg_temp` lleva nombre propio y se borra al final. `src/tipos/bd.ts` ya se regenera aquí con Docker; el CI del PR no lo comprueba. Cambiar los argumentos de una función la mueve de grupo en la 1487.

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

RELEVO 30-dic-2026 (quincuagésima séptima parte, 09:52 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.

- **10:56 UTC, por el PM:** el 430 subió a `07488b7aa` con pruebas SQL que caían en Supabase (sin superusuario): 1514 (commit `738d4c77f` de Material, solo ese), 1509, 1512 y 1515. No cambia la app ni las migraciones. La 1516 quedó encima en `22bd7a4c2`. **En verde y PM avisado (11:12 UTC)**, también de que la 1503 y la 977, ya en `develop`, caen igual y necesitan dueño. Solo falta Ángel. Regla: en una función `security definer` de prueba, `set local session_replication_role = replica;`, nunca `set_config` ni `set` en la firma. Para probar así: `supa.sh` del scratchpad, con el Supabase de `wt-e2e`.
- **09:55 UTC: 430 en verde en `8fb1296d6` y PM avisado de las dos cosas** (el paso 1 de abajo ya está). Navegador de la 1516: 95 de 95. Solo falta la respuesta de Ángel; base completa con la 1516 todavía corriendo.
- **PR 430** (`bloque-lista`, copia `wt-lista`) en `8fb1296d6`: toda la lista del 30-dic, migraciones 1505 a 1515. Quién pasó cada pieza está en «BLOQUE JUNTO», abajo; Rendimiento y el 339 ya no deben nada, el PM lo unió. El ensayo de Base vale: sin SQL nuevo desde `5806c186d`. CI: solo faltaba `base-de-datos (pruebas)`. En el CI del PR no corre navegador.
- **Especialidades, 1516** (`adm-especialidades-de-valoracion`, `ced269bf4`, copia `wt-esp`, sin PR), encima del 430: la pasaron **Base** (con ensayo de la 1505 a la 1516) y **Acceso**; MCP sí. Suma Neumología al catálogo y no nombra Infectología a la familia. Material usa la 1517.
- **Falta, en este orden:**
  1. 430 en verde → avisar al PM **una sola vez** con las dos cosas (él pidió no contestar antes): 430 en verde en `8fb1296d6` y la 1516 pasada y ensayada en `ced269bf4`. Meta: antes de las 12:00 UTC.
  2. Respuesta de Ángel, por el PM. **Sí a las especialidades:** unir `adm-especialidades-de-valoracion` a `bloque-lista`, subir una vez, agregar la 1516 a la descripción del PR (`pr.md` del scratchpad) y esperar el verde. **No:** el 430 se une tal cual. Unir lo hace el PM, con el sí de Ángel a las capturas.
  3. Si cambia cualquier migración, Base repite el ensayo: mandarle sha y archivo.
- **Corriendo al escribir esto:** en `wt-fin`, base completa y vaciar sobre `5da380977` (la 1516 antes del arreglo de `c.activo`; salida en `bdesp.log`); navegador de esa rama en `nav-esp.log` (atencion-paciente, antecedentes, estado-en-la-tarjeta, interconsulta-detiene, embudos-cortos y resumen-tablero).
- **No probado, ya dicho al PM:** la suite completa de navegador sobre el sha final (fue por tandas; Piso corrió la completa en su rama) y la de iPhone (`recorte-fotos:909`), porque no hay WebKit.
- **PR 431 de Piso:** las mismas dos pruebas que ya trae el 430. La espera de 0.3 a 0.8 s contra el doble toque es a propósito (339): en las pruebas hay que dejar pasar ese tiempo entre dos toques.
- **Trampas nuevas:** no cambiar `wt-lista` ni `wt-fin` mientras corre `bd:todo` ahí, porque lee los archivos al vuelo y da fallas falsas; no dar por terminada una corrida hasta ver su línea de salida; para sumar otra especialidad, el mismo bloque de la 1516 con el nombre en `nuevas` (o en `callar` para no nombrarla), nunca al servicio sin ninguna activa.
- «Su turno» sigue sin tocarse hasta el sí de Ángel.

Relevo anterior (quincuagésima sexta parte, 07:20 UTC).

- **137 (PR 424): unido.** `develop` ya trae A, B, 424 y el bloque de Piso (`33bf3bb6a`, 1500 a 1504).
- **`bloque-lista`** `4a6acf32b` (copia `wt-lista`, sin PR): `develop` al día + 1505 (135, 138) + 1506 (139 de Quirófano, `6711bc657`, revisada) + 1511 (`qx-colegiada-guardada`, `23a8859ad`, la pasó Rendimiento). Unitarias 5420 antes de la 1511; SQL en verde. La 1486 tarda más de un minuto: no cortarla.
- **Piso dará UNA sola punta**, `piso/para-bloque-lista`: 136, 127 d, 141 (1507), 143 (1509, quizá 1510 de Quirófano) y 1512. No unir sus ramas por separado ni antes de que la entregue. Sin hora límite del PM.
- **142 en curso:** rama `adm-valoracion-en-piso` (`97cec0a54`, copia `wt-142`) = `bloque-lista` + los dos commits de la 1507 + **1508**. Al llegar la punta de Piso, pasar a `bloque-lista` solo lo mío (`cherry-pick` de los commits de la 1508).
  - 1508: grupo `int`; `app.atencion_valoraciones` (nombre del catálogo o nulo); `app.atencion_en_piso` agrega `valoraciones` y `listo`; `atencion_cirugia_de` dice `int` también al jefe («Falta: valoración por otro servicio»). Pantalla: `renglonesDeFaltas` en `dominio/atencion.ts`, `piezas.tsx`, `Fecha.tsx`, `Piso.tsx`.
  - **Hecha** (`cc3682b3a`): SQL, 5423 unitarias, tipos, `verificar`, guardados y navegador 5 de 5. **Acceso la pasó**; falta Piso. Capturas (141 y 142) enviadas al PM: https://claude.ai/artifact/Li4jtpqEpX5xEnJVpXBMRZ. Falta el sí de Ángel y `probar-vaciar`. Base local `b7` (`bash $SP/b7.sh 1508 1458 999 …`).
  - **Piso también pasó la 142** en `cc3682b3a` (MCP sí). Si Ángel pide que una especialidad salga como «otro servicio», escribirla idéntica al catálogo (acentos y mayúsculas) y probarla: si no coincide, se seguiría nombrando. Las capturas quedan solo con la 142: la 141 (corregida en `1a1c20f23`, llega en la punta única) y la 143 las manda Piso en su propia página.
- **Lo último (09:45 UTC).** PR 430 en `8fb1296d6`: sumó las dos pruebas corregidas de Piso (`344123a0c`; también van solas en el PR 431 de Piso). Esperar su CI.
  - **Rama aparte `adm-especialidades-de-valoracion` `5da380977`** (copia `wt-esp`), sin PR: la **1516** suma Neumología al catálogo (servicios nuevos y los que ya existen; no al que lo tiene vacío) y no nombra Infectología a la familia. Es lo que el PM recomendará a Ángel. **Se queda con la 1516** (Material pasa a la 1517, PM). Base la pasó con un arreglo, ya hecho en `ced269bf4` (tampoco al que las tiene todas apagadas); falta que repita el ensayo y que la pase Acceso. **Si Ángel dice que sí, se une a `bloque-lista`; si no, el 430 va tal cual.**
  - **Avisar al PM solo cuando estén las dos cosas:** 430 en verde y la 1516 ensayada por Base.
- **PR 430 ABIERTO (09:23 UTC), `bloque-lista` `2e828a6d1`.** Trae la punta confirmada de Piso `333b6f4b7`. Base completa 453 de 453 (sobre `5806c186d`, mismo SQL). **CI en verde y PM avisado (09:33 UTC).** Vaciar, en verde. Piso mandará dos pruebas corregidas (`antecedentes-en-su-renglon:326`, `estado-en-la-tarjeta:341`): sumarlas en una sola subida con lo que conteste Ángel. Falta el sí de Ángel a las capturas para unir. Si Ángel cambia las especialidades (1508), Base repite el ensayo. Lo de los toques a menos de 0.8 s lo ve Piso y va en su propio PR.
- **Lo último (09:25 UTC): `bloque-lista` `8490ca8b1`.** Trae `develop` `3533f1211` (339 y 429) y la punta de Piso `a2a6e248e`. Al unir solo chocó `e2e/formatos-imprimibles.spec.ts`: quedó la de `develop`. Sin cambios de SQL desde `5806c186d`, donde **el ensayo de Base pasó** y la base completa y vaciar salieron en verde. Unitarias 5541, tipos y eslint en verde.
  - Navegador: 99, 140 y 131 pasan. Cayeron `resumen-tablero` (ya corregida por Piso), `antecedentes-en-su-renglon:326` (toques a menos de 0.8 s; avisado a Piso) y la de iPhone (aquí no hay WebKit).
  - **El PM ya pidió abrir el PR; Piso pide esperar** su sha final (`embudos-cortos`, `estado-en-la-tarjeta:341`, que puede ser de la app). Texto del PR listo en `pr.md` del scratchpad. Al abrirlo y estar en verde: avisar al PM con sha, quién pasó cada pieza y qué cambió en la unión.
- **BLOQUE JUNTO (30-dic, 08:45 UTC): `bloque-lista` `5806c186d`**, subida, sin PR. Trae `develop` con el 428; 1505; 1506, 1510, 1511, 1513 y 1515 (127 f) de Quirófano; la punta de Piso `475252cbc` (136, 127 d, 1507, 1509, 1512 y el 339 final); 1508 (142); y 1514 (130) de Material. Solo se resolvieron textos sin choque.
  - **Quién pasó cada pieza:** 138 y 135, Quirófano y Acceso; 139, Administrativo; 1511, Rendimiento; 1513, Base; 142, Acceso y Piso; 136, Rendimiento; 141 y 1512, Quirófano; 127 d, Base; 143 y 127 f, Material; 130, Piso. **Falta:** Rendimiento en el 339.
  - **Del PM:** cierre a las 09:30 UTC; PR abierto, en verde y ensayado por Base antes de las 12:00. Al terminar, darle sha, quién pasó cada pieza y qué cambió en la unión. Lo que no llegue, después y con número mayor al último.
  - **No abrir el PR** hasta que Piso confirme sus corridas (compilación, unitarias, base completa y navegador). Unir: solo con el sí de Ángel a las capturas.
  - Navegador 99 de 99 en `a4f026376`, antes de 1514, 1515 y el 428. Base ya tiene el sha para su ensayo. Copia fija para corridas: `wt-fin`.
- **145 de Quirófano, 1513** (`02f8f0375`, el acta desempata por id): Base la pasó y ya está en `bloque-lista` `cb195b612`; en verde 1513, 1511, 1505, 1506, 999, 1486 y `verificar`. **Al tener el sha final del bloque, mandárselo a Base** antes de unir: ensaya sus migraciones como en staging. En la 142, `probar-vaciar` pasó completo.
  - Las especialidades que no se nombran van en un solo renglón de la 1508 (`s.nombre <> all ('{}'::text[])`). El PM pregunta a Ángel por Infectología y por agregar Neumología al catálogo.
  - A Piso le dije que su prueba `interconsulta-detiene` falla en los dos tamaños, y que la ficha dice «Protocolo: Completo» y «Falta: Falta valoración…».
  - Decir al PM: el catálogo de fábrica tiene 10 servicios y **no trae Neumología** (su ejemplo): saldría «Valoración por otro servicio» hasta que se agregue. Y al ya programado Piso no le cuenta la valoración: no sale en «Falta».
- **Después:** repetir todo sobre `bloque-lista` completo y armar un solo PR. Falta también el sí de Ángel a la captura de la 139.

RELEVO 30-dic-2026 (quincuagésima quinta parte, 06:50 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.

- **137, PR 424:** `0454eb7b2`, ya con `develop` hasta el bloque B (`7f499932d`). Se unió solo, sin choques ni otro cambio. Unitarias 5367, tipos y eslint en verde. Navegador local 5 de 5 y `verificar` del CI en verde. **UNIDO** a `develop` (`6be170586`).
- **`bloque-lista`** `7c435c29a`: Acceso pasó la tele (138 b). `cupo` sigue viajando a la tele **una entrega más** para las que estén abiertas al publicar (se quita después); un turno cerrado sin llamarlo no sale «No llegó». Comprobado con la tele abierta con lo de `develop` y el servidor cambiado sin recargarla. `verificar-guardados --bd` en verde.
- **`bloque-lista` ahora `076ffa413`:** trae `develop` hasta el bloque de Piso (`33bf3bb6a`, 1500 a 1504), y la **139** de Quirófano (`qx-aviso-ausente`, `6711bc657`, 1506), revisada y pasada. Unitarias 5373 y SQL en verde; navegador 10 de 10 (en `9bf0402e2`; repetirlo al final). Ya no nombra a un suplente que también falta. Falta: sí de Ángel a la captura de la 139, 136 y 141 (1507) de Piso, y mi 142 (1508).

RELEVO 30-dic-2026 (quincuagésima cuarta parte, 06:25 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.

- **137, PR 424:** `a1404b539`, ya con el bloque A y los menores. Pasó con Acceso y Rendimiento; navegador 5 de 5. **Orden del PM:** 426, 425 (bloque B) y luego el 424. **No traer nada** hasta que el PM avise que entró el B; entonces traer `develop` (toca también `Fecha.tsx` y `atencion-paciente.ts`), subir y avisarle con el sha en verde. Los vistos siguen valiendo si solo cambia la unión.
- **`bloque-lista`** `36636439f` (sin PR, con el bloque A): **135 y 138 terminadas**. 135 pasó con Quirófano. La tele, enviada a Acceso. Todo en verde en local.
  - Falta: 139 (Quirófano da la punta), 136, 141 y entrada (Piso), y la **142 (1508)**, que espera la 1507 de Piso; ver la idea abajo.
- Base local `dva` = develop hasta 1485, sin demo: sirve de plantilla.

RELEVO 30-dic-2026 (quincuagésima tercera parte, 06:05 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.

- **137, PR 424:** Ángel aprobó captura y textos; pasó con Acceso y Rendimiento; CI verde en `40517dba6`. **Entra después del bloque A (PR 423).** Al entrar el 423: traer `develop`, resolver los `import` de `Fecha.tsx`, incluir `db963b18b` y avisar al PM con el sha en verde y el visto de Rendimiento; Acceso ve solo lo de la queja.
  - `db963b18b` está en `wt-123` y en la rama de respaldo `claude/piso-corregir-datos-menores` (sin PR; **no** en el 424 todavía): la queja recién mandada se queda si «Buscar otra vez» da la misma persona; sin internet sale «No se pudo abrir» con «Volver a intentar»; con fecha se pregunta una vez y no dos; el teléfono en memoria se borra si entra otra persona. Navegador 5 de 5.
  - A Rendimiento falta contestarle: el número de afiliación en la sesión firmada es a propósito (para poder revisarlo).
- **«Su turno»:** Rendimiento propone leer solo el turno, cada 30 s y cada 10 si ya es de los siguientes, esperar la respuesta anterior y dejar de preguntar mientras está con el jefe. **No tocar** hasta que Ángel diga que sí.
- **`bloque-lista`** (copia `wt-lista`, `92fe2a0e8`, subida sin PR; trae `develop` hasta `3f2b1421e`): hechas la **138** (a y b) y la **135** con la **1505** (`atencion_del_dia` entrega `pasaron`). Código nuevo: `src/lib/dominio/atencion-dia.ts` y `atencion/ElDia.tsx`.
  - Falta de la 135: en `e2e/atencion-paciente.spec.ts` tres toques por nombre (`/María Girasol Nube/`, cerca de los renglones 148, 294 y 385) encuentran también la casilla del número; acotarlos al renglón de la lista. Ver las capturas (`cap135/`) contra la maqueta, correr todo lo de «antes de entregar» y mandar a revisar: Quirófano «Pacientes», Acceso la tele.
  - `1457_atencion_suspendidos.sql` falla en una base con la demo sembrada; no es de esto: correrla en una base sin demo.
  - **142 (1508):** sin empezar, espera la 1507 de Piso. Idea: grupo nuevo `int` en `atencion_grupo_de`, también en el `case` de `atencion_cirugia_de` (si no, el jefe leería «¿Está listo? Sí»), y los nombres leídos por `pendiente_id`, solo los de `cat_servicios_interconsulta`.
  - Después: juntar lo de Quirófano (139, aviso de vacaciones) y Piso (136, entrada, 141).

RELEVO 30-dic-2026 (quincuagésima segunda parte, 05:50 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.

- **Pedido 137:** PR **424** (`claude/piso-corregir-datos`, `40517dba6`, copia `wt-123`), sin base, todo en verde en local. Espera a Acceso, a Rendimiento y el sí de Ángel a la captura (https://claude.ai/artifact/GTJkPeUULFt6gvJbFPbhS1). Las páginas del paciente **no se actualizan solas** (Ángel): leen al entrar, al abrir la pantalla, con «Buscar otra vez» y al recargar. «Su turno» (cada 10 s) no se toca hasta que opine Rendimiento.
  - **Trampa:** choca en los `import` de `Fecha.tsx` con la 1481/1482; Base ya sabe cómo. Si el bloque A entra primero, lo resuelvo yo.
- **`bloque-lista`: un solo PR que armo yo**, después de los bloques A, B y el de Piso (1500 a 1504). Ángel ya dio la orden de construir todo:
  - **138 a)** el calendario abre en Semana, no en Mes. **138 b)** tele: «9 lugares libres para cita con jefatura de servicio»; con uno, «1 lugar libre para cita…». Lleno, igual. Revisa Acceso.
  - **135** «Pacientes», como la maqueta (rama `claude/pacientes-del-dia`). Migración **1505**. Revisa Quirófano.
  - **142** en «Mi paciente está en piso»: «Valoración por Neumología» en «falta» y «Listo, en espera de que le asignen fecha». Migración **1508**, encima de la 1507 de Piso (pedido 141). Se lee el motivo `falta_valoracion` de `app.protocolo_juicio` y se agrega en `app.atencion_grupo_de`; el nombre solo si está en `cat_servicios_interconsulta`, si no «Valoración por otro servicio»; nunca texto libre. No cuentan las que se repiten. Revisan Piso y Acceso; captura para Ángel.
  - De otros: Quirófano (139, aviso de vacaciones) y Piso (136, entrada, y 141). Capturas de lo que no estaba en maqueta.
- **Bloques A y B:** ver abajo; ayudar si algo choca va junto con esto.

RELEVO 30-dic-2026 (quincuagésima primera parte, 01:30 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.
- **Pedido en curso (PM, 00:52):** subir el 393 (1467) y, justo detrás, la tele 398 (1468); avisarle en verde con cada sha y sin contestar ese mensaje. Antes entran el 391 (1465) y el 392 (1466).
- **393 unido** (`bebb8efc0`). **398 unido** (la tele, `563a7f305`); al publicarse, Ángel recarga Atención y la tele.
- **Pedido 135** (maqueta de «Pacientes», 30-dic): hecha, https://claude.ai/artifact/EdbW3ZDrb1Qn8CZcwwUhtd (privada). Tarjeta de hoy con lugares, «Listos y sin fecha» y «Ya pasaron hoy». **Aprobada completa** (30-dic). Guardada en la especificación, rama `claude/pacientes-del-dia`, sin PR. **No construir** hasta que el PM avise que Ángel lo dijo.
- **La fila entra en bloques (PM, 30-dic 05:20):** no abro PR. Bloque A (Base): 1479 `b877d8b4f`, 1481 y 1482 `2652b3875`, 1483 `2fb3be4a3`. Bloque B (Quirófano): 1492 `6b88ab61b`. Puntas subidas y avisadas; solo contestar si algo choca. Nada nuevo se construye todavía.
- **Aviso solo con teléfono en la solicitud (final del 129):** construido en `claude/aviso-con-telefono` (`6b88ab61b`, **1492**), sobre el 129 y los teléfonos de Quirófano (1490). Lo pasó Acceso. Entra después de los dos.
- **En el aviso al PM del 398 va qué debe hacer Ángel al publicar:** la pantalla y la base salen juntas. Una pantalla de Atención abierta desde antes no tiene «Ya entró», y con ella «Siguiente paciente» deja al que estaba como «No llegó». Hay que recargar Atención y la tele, de preferencia sin un turno en atención.
- **Después, en su turno:** 125 (1479, `wt-125`), 129 (1481 y 1482, `claude/calendario-duracion` `2652b3875`, lo pasaron Acceso y Quirófano) y la 1483 (`claude/direccion-del-paciente` `2fb3be4a3`), que toma Quirófano para su comprobante.
- **Base local:** `dv` ya trae hasta la 1466 y es la plantilla. Postgres se apaga solo entre una orden y otra: antes de cada tanda, `pg_isready || service postgresql start`.

RELEVO 29-dic-2026 (quincuagésima parte, 22:45 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.
- **129, aprobado por Ángel y construido:** `claude/calendario-duracion` (`2652b3875`, **1481 y 1482**, sin PR). Lo pasaron Acceso y Quirófano. Sube en su turno (el PM ya lo sabe), después de la 1480. Queda para cuando Quirófano agregue los teléfonos (128): sin teléfono en la solicitud, no sale el aviso.
- **QR del comprobante:** `direccionParaElPaciente` en `claude/direccion-del-paciente` (`2fb3be4a3`, **1483**, sin PR). Entregada a Quirófano; la pasó Acceso.
- **125: es la 1479**, después de la 1477 (Quirófano) y la 1478 (Acceso). Lo pasó Base. Listo solo en local (`wt-125`, `b877d8b4f`); al entrar, volver a sacar el renglón 19 de `separacion_por_grupo.sql`.
- **393 (1467) y luego 398 (1468):** esperan turno del PM.

RELEVO 29-dic-2026 (cuadragésima novena parte, 22:20 UTC). Lo más nuevo; si algo de abajo no coincide, vale esto.
- **Unidos:** 402 (parte 6) y 404 (parte 7, `2c7b7c98d`). `develop` ya trae la 1459 de Piso.
- **En espera, listos en local; el PM avisa el turno. El 393 va antes que el 398** (el ambiente de pruebas rechaza un número menor al último publicado; antes van 1459 a 1467):
  - **393 (1467):** `667b3a612` en `wt-ll` y `claude/llave-revision`. «Llave» queda en 81; volver a contar si entran antes el 389 o el 392.
  - **398 (1468):** `9cf90ac4e` en `wt-123` y `claude/atencion-revision-lista`; Acceso pasó la unión. No se empuja al PR hasta su turno; se publica junto con la app.
- **Pedido 125:** hecho, `181a3d744` en `wt-125` y `claude/suplente-del-servicio`, migración 1470 provisional, sin PR; lo revisa Base. El detalle, por mensaje.
- **Pedido 2026-12-29-129, en curso** en `wt-129` (local `claude/calendario-duracion`). Primero causa al PM y **una sola página de maqueta con el sí de Ángel**; antes de eso no se sube ni se abre PR. Revisan Acceso (lo público) y Quirófano (el calendario).
  - a) Eventos con duración y nombre. Causa: la 1409 guarda solo la hora de inicio y la rejilla pinta siempre 60 minutos; el nombre solo existe en «Otro». Prototipo: 1471 provisional (`eventos_servicio.duracion`, 60 de fábrica, termina el mismo día; el nombre, opcional en todos menos «Otro»), un campo «Nombre» siempre a la vista y otro de cuánto dura. Una pantalla de antes no manda `duracion` y debe seguir guardando.
  - b) La fecha probable dice también la hora programada, con el aviso de siempre. `atencion_cirugia_de` ya trae `inicio`; falta sacarlo en `atencion_inicio` y `atencion_en_piso`. Decidir si el ojito se apaga cuando solo cambia la hora (propuesta: sí).
  - c) «Esté atento al teléfono»: es el que dio a su médico al programar, no el que dejó en la página; no se enseña el número ni se cambia ahí. Internado: no sale. Propuesta: «Esté atento al teléfono que le dio a su médico cuando programó su cirugía. Trabajo social le llamará ahí para confirmarla.» Sin teléfono en la solicitud, no sale. Quirófano (128): `solicitudes_externa.telefono_contacto` y `telefono_contacto_2`, sin construir todavía; manda sha y número.
  - d) Avances diarios del internado: **no se construyen**; Ángel prueba primero la parte 7.
  - e) QR del comprobante de cirugía solicitada: es mío `direccionParaElPaciente(cliente, origen): Promise<string | null>` en `lib/servidor/atencion.ts`, para jefe y personal, con el servicio de la sesión y sin el sello del día; Quirófano espera el sha.
- **Trampas:** al unir, primero la punta de la parte y después `develop`; al revés choca todo. Las bases locales `b9` y `b123` no traen la 1459: usar `dv` (develop) como plantilla. En un reemplazo sobre `pg_get_functiondef`, `if … case when … then` no compila en plpgsql.

RELEVO 29-dic-2026 (cuadragésima octava parte, 21:30 UTC).
- **373 ya entró** (`150a59152`). **Parte 6 (1457): PR 402**, `5beb127b2`, CI en verde y sin choques; la pasó Piso, falta Acceso.
- **Parte 7 (1458): lista**, `7d2e5e2b7` en `wt-a7` y `claude/atencion-revision-7`; la pasó Piso, falta Acceso. Descripción en `$SP/7.md`. Se abre el PR sobre `develop` cuando entre el 402.
- **398 (1468): preparado en local**, `61c0594f3` en `wt-123`, ya con la 7. No se sube hasta que entre la 7; mandar a Acceso lo que cambió. `dbc8577db` es lo que está en el PR.
- **393 (1467): preparado en local**, `2af6b975c` en `wt-ll`, ya con la 7; «llave» queda en 81. Si entran antes el 389 o el 392, se vuelve a contar.
- Al entrar cada uno: unir la punta del PR, comprobar que da lo mismo, `git merge -s ours` del aplastado y luego `develop`.

RELEVO 27-dic-2026 (cuadragésima séptima parte, 21:50 UTC).
- **Pedido en curso del PM:** el 378 ya entró (`eb50ee19b`). Subir, uno por uno: **373 → 6 (1457) → 7 (1458) → 398 (1468)**, y avisarle en verde con el sha.
- **373:** `develop` ya unido en `wt-a5`, `b0e4a1f0a`; solo chocó `separacion_por_grupo.sql`. Las SQL (999, 1486, 1487, 1488 y las de atención) pasan. Corriendo: navegador, unitarias, lint, guardados y vaciar (`run5.sh`). Falta: subirlo una vez a `claude/atencion-5-fecha`, cambiar la base del PR a `develop`, poner la descripción (`373.md`, en el scratchpad) y suscribirse. Nada de lo que pasó Acceso cambió.
- **6 y 7: las pasaron Piso y Acceso** (`2dcd48634`, `077d06e7f`). La unión del 373 en `wt-a6` está a medias: solo falta `separacion_por_grupo.sql` (tomar la del 373 y poner los renglones que diga la 1487). Al hacerla, en la 6:
  - «Reprogramar» de una suspendida que estaba en una sala de la colegiada (`colegiada === true` en `app.cola_suspendidas`) va a `/quirofano/colegiada?programar=<cirugía>`; Quirófano revisa.
  - Dos menores de «Otro asunto» (`Paciente.tsx`): si se acaban los turnos mientras escribe, no borrar su texto; y con turno ya sacado, el mensaje general, no `sinTurno`. Mandar el sha a Piso y Acceso.
- **398 (1468):** en verde y pasado por Acceso; va al último, juntando `develop`.
- **Trampa:** si el contenedor se reinicia, Postgres y Docker quedan apagados: `service postgresql start` y `dockerd` en segundo plano. La base `b4d` es `develop` hasta la 1455.

RELEVO 27-dic-2026 (cuadragésima sexta parte, 21:00 UTC).
- **123 (lista en la tele, 1468): PR 398** sobre `develop`, `dbc8577db`; la pasó Acceso y su CI está en verde. El PM la une después del 373, la 6 y la 7: ahí se junta `develop` (chocará en `Atencion.tsx`, `dominio/atencion.ts`, `datos/atencion.ts`, 999, 1486 y la prueba de funciones concedidas). El PM confirmó los 20 minutos después de la hora si alguien espera.
- **373 (1456): `2ccdf46c1`** en `claude/atencion-revision`, **la pasó Acceso**; unitarias, build y navegador en verde ahí. Se sube una sola vez a `claude/atencion-5-fecha`, base `develop`, cuando el PM avise que entró el 378. Con el 370 ya choca `separacion_por_grupo.sql`: unir, sacar los números de nuevo y repetir pruebas.
- **6 (`2dcd48634`) y 7 (`077d06e7f`)**, en `claude/atencion-revision-6` y `-7`: las pasaron Piso y Acceso en la versión anterior; falta que los dos vean la última corrección (nada se da por enviado si no se guardó). Ángel aprobó la pantalla «¿A quién le escribe?». Si la revisión cambia algo que se vea, captura antes.
- **397 de Piso (1462): revisado, pasa.** Cambia por reemplazo la lista de médicos de `app.atencion_inicio`; probado encima de la 1456 a la 1458. Que en la queja siga saliendo el suplente de fuera 30 días más quedó anotado por el PM para después; no empezarlo.

RELEVO 27-dic-2026 (cuadragésima quinta parte, 20:25 UTC).
- **380 y 368 ya entraron** a `develop` (368 en `52cdb741c`).
- **373 (parte 5, 1456):** Acceso pasó `e197e3f03`. Se sube a `claude/atencion-5-fecha`, base `develop`, una sola vez, **cuando el PM avise que entró el 378**. Antes: en `wt-a5` traer develop (primero la punta `aa2997964`, luego `-s ours` de `52cdb741c`, luego develop) y un arreglo en `app.atencion_cirugia_de`: una cirugía suspendida por el egreso (`egreso_estancia_id`/`salida_estancia_id`, 1424) ya no se anuncia como «se está reprogramando». Con prueba, y sha a Acceso por ese cambio.
- **Parte 6 (1457), `ceb826e30`:** la pasó Quirófano. Piso pidió una corrección (está en su mensaje; no se escribe aquí). Además el PM: en «Suspendidos» regresa el aviso «Entró más de una persona con sus datos», nunca se toma sola a la última y el jefe elige a quién le escribe; **captura al PM antes**, porque elegir no se vio en la maqueta. Plan: la base entrega todas las entradas posibles, la ficha las lista, y `fn_contestar_suspendida` revisa que la elegida sea una de ellas.
- **Parte 7 (1458), `f9c2dc162`:** la pasó Piso en lo suyo; hereda la corrección de la 6. Después de corregir: traer develop, repetir pruebas y pedir vuelta a Piso y Acceso con los sha nuevos (`claude/atencion-revision-6` y `-7`).
- Cuando entre el 378: suspendidas de sala de la colegiada → `/quirofano/colegiada?programar=<cirugía>`; Quirófano avisa.
- **123 (lista de turnos en la tele), 1468:** construida en `wt-123`, rama local `claude/atencion-lista-tele`, `01e0aeef6`; capturas revisadas contra la maqueta. Terminan sus pruebas; falta traer develop (368), abrir el PR sobre `develop`, avisar al PM que lleva la 1468 y pedir revisión a Acceso. Propuesta nuestra por confirmar con el PM: pasada la hora, la tele no se cierra entre un paciente y otro si alguien espera (20 minutos).
- `fn_anuncio_del_dia` y su columna quedan sin uso desde la 1468; se quitan en una limpieza.

RELEVO 27-dic-2026 (cuadragésima cuarta parte, 20:00 UTC). **Manda sobre lo de abajo donde no coincidan.**
- **Unidos:** 380 (1450), 346 (1448), 384 (1447) y 343.
- **Números vigentes:** 368 → **1451**; Quirófano, 1452 a 1454; 373 → 1456; parte 6 → 1457; parte 7 → 1458; llave (393) → 1467; lista de la tele → 1468.
- **368: SUBIDO** en `aa2997964` con la 1451 y sobre `develop`. Falta su CI: avisar al PM en verde. Acceso lo compara con `af30c4d10`.
- **373 (1456): pasa con Acceso y Ángel lo aprobó**, en `06c6dfff3` (`claude/atencion-revision`). Unido con el 368 y `develop` en local, `e197e3f03` en `wt-a5`, con las pruebas de la base en verde. Falta: cuando entre el 368, traer `develop`, unitarias, build, tipos, descripción y una sola subida al PR.
- **Regla nueva de Ángel («solo una queja»):** el detalle, por mensaje con el PM. Si algo que se ve cambia, captura antes.
- **Partes 6 (`ff7bfa4fc`, `wt-a6`) y 7 (`114885da7`, `wt-a7`):** unidas con todo, en local, con las pruebas de la base en verde. Corriendo: unitarias, vaciar y navegador de las dos. Al terminar: subir a `claude/atencion-revision-6` y `-7` y mandar a revisión (6: Acceso, Quirófano y Piso; 7: Acceso y Piso), con la pregunta a Acceso por mensaje de los dos expedientes.
- **123, lista en la tele (1468), empezada solo la lectura** en `wt-123`, rama `claude/atencion-lista-tele`, sin commits. Lo que hace falta:
  - Base: `turnos.entro_en`; `configuracion_servicio.lista_en_tele` (encendida); «Ya entró» y «Terminó» como funciones con clave de guardado (`fn_pasar_turno` siempre llama al que sigue, así que «Terminó» necesita la suya); «No llegó» es quien se llamó, se cerró y nunca entró. `tele_de_turnos` agrega la lista de hoy con el estado de cada uno, sin quitar `ahora` ni `siguen`, por la tele que se quedó abierta con la versión anterior.
  - Pantallas: `Tele.tsx` y `tele.css` (lista a dos tercios, anuncio y QR a la derecha; con la lista apagada, el acomodo de hoy), botones de `Atencion.tsx` y la tarjeta «Lista de turnos» en `Anuncios.tsx`.
  - Con más de 20 turnos, 5 columnas y letra menor. El jefe puede llamar a otro, no siempre al que sigue: el estado sale de cada turno, no del número.
  - Duda para el PM: en la maqueta no sale el anuncio automático de «Quedan 6 de 20»; ver si la lista lo sustituye.
  - Dos menores del 384: `subirImagen` comprueba también el tope de peso y `guardarAnuncio` llama a `limpiarAnuncio`, no la pantalla. Copiar la maqueta a `docs/especificacion/origen/maquetas/` y poner al día §6.
- **Trampa:** un reemplazo sobre `pg_get_functiondef` y una función `stable` leída en la misma instrucción que la que guarda ven datos viejos; en las pruebas, guardar en una instrucción y leer en otra.

RELEVO 27-dic-2026 (cuadragésima tercera parte, 19:00 UTC). **Manda sobre lo de abajo donde no coincidan.**
- **Unidos:** 384 (1447) y 343. **393** (llave, 1467) ya lo pasó Base: si entra después del 389 o el 392, juntar `develop` y ajustar el número de «llave» de la 1487. **346** de Quirófano (1448, `cd540db76`): revisado, pasa, MCP sí.
- **380 (1450), sigue en su turno:** se sube cuando el PM avise que entró el 346. En `wt-ch`, con `develop` y el mismo código revisado en `3998a86af`; probado también encima de la 1448. Falta: traer el 346, unitarias, build, `tipos-verificar`, corregir la descripción (dice 1567) y, si da tiempo, prueba de «cambiar solo el suplente y deshacer». Mandar el sha a Piso al subirlo y al unirse.
- **373 (1456): en revisión de Acceso**, `b40b84a9a` en `claude/atencion-revision`. El PR no se ha tocado: se sube una vez, cuando pase y le toque. Capturas para Ángel ya con el PM; falta que apruebe los textos nuevos.
- **Parte 6 (1457), en curso** en `wt-a6`, con la unión del 373 a medias (sin commit): conflictos resueltos, tipos y lint limpios, y la 1457 ya reescrita. Falta: su último bloque de reemplazos no encuentra el final de `app.atencion_inicio`, que ahora termina en `t.id = p.turno_id and t.cerrado_en is null));`; correr 1457, 1456, 1439, 1440, 1455, 999, 1486, 1487, 1309, 690; regenerar `bd.ts` con la base local; quitar la fecha de nacimiento de la prueba de navegador, que entra con el nombre idéntico por palabras. Ya no hay «varios».
- **Parte 7 (1458), después** en `wt-a7`: unir la 6 y usar `app.atencion_tomar_turno(p, 'piso')` en `atencion_turno_piso`, en lugar de `app.tomar_turno`.
- **Al mandar la 6 a Acceso, preguntarle por mensaje** el caso de dos expedientes que coinciden (hoy se comporta como «no se sabe cuál es»).
- **Luego:** 123 (lista en la tele, migración 1468) en un PR nuevo, y 368 en su turno.
- **Navegador:** al pedir la fecha en «Solicitar cirugía» en computadora no hay botón «Hoy»: se llena `[data-fecha=…]`. Las cookies bloqueadas se simulan con `route` + `clearCookies`.

RELEVO 27-dic-2026 (cuadragésima segunda parte, 17:55 UTC). **Manda sobre lo de abajo donde no coincidan.**
- **27-dic, 18:25. Orden y números vigentes (PM, 18:03):** 384 → **1447**; 346 de Quirófano → **1448**; 380 → 1450; 1451 a 1454, Quirófano; 368 → 1455; 373 → 1456; parte 6 → 1457; parte 7 → 1458; llave de `incapacidades` → 1467; lista de la tele → 1468. Lo que abajo diga otra cosa ya no vale.
- **384 (1447): SUBIDO** (`58b3ef257`). Falta avisar al PM en un renglón cuando su CI esté en verde. Menores para el PR de la 123: `subirImagen` también comprueba el tope de peso, y `guardarAnuncio` llama a `limpiarAnuncio`, no la pantalla.
- **Regla inviolable de Ángel (27-dic):** todo compatible con el conector MCP (`CLAUDE.md`). Cada revisión lleva «Compatible con MCP: sí / no»; sin un sí no se une. Ya con sí: 384, 368, 380, 6 y 7.
- **Lista de turnos en la tele (123): Ángel la aprobó («Aprobar maqueta»).** https://claude.ai/artifact/Dm3SuuD7c5g8wrf5fL6cj8 y pasos «Siguiente paciente», «Ya entró» y «Terminó». Construirla tal cual, después del 373, en un PR encima del 384; migración 1468 si la lleva (decírselo al PM). Copiar la maqueta a `docs/especificacion/origen/maquetas/` y poner al día la tele en la especificación. La revisa Acceso.
- **368 (1455):** aprobado y revisado; en su turno, `develop`, descripción y una sola subida.
- **373 (1456), en curso** en `wt-a5` (local `602ae3460`, sin subir): el cambio que pidió el PM **solo por mensaje**, ya acordado por letra con Acceso; no se escribe aquí. Hecho: base, servidor, pantallas y pruebas 1456, 1439, 1440, 1432, 031 y 999. **Falta:** la 1455 (una comparación al final), unitarias nuevas, `tipos-verificar`, prueba de navegador con pacientes capturados desde la app y dos teléfonos, capturas para Ángel con los textos nuevos, y mandarlo a Acceso con el sha. Espera respuesta del PM sobre dos quejas del mismo paciente el mismo día (se construye la opción A).
- **Después, 6 (1457) y 7 (1458)** se rehacen encima: `atencion_tomar_turno` ya nace en la 1456 (la 6 solo la reemplaza), se quitan `atencion_posibles_de` y `atencion_cuantos_entraron` y la fecha de nacimiento de las pruebas de navegador. De Piso, para la 6: si el paciente falleció con la hoja abierta la base contesta `otro` y el texto dice que entró otra persona: distinguirlo; y `leerAtencion` clasifica el error con `codigoDeSqlstate`.
- **Llave de `incapacidades` (1467): PR 393** (`8d79016c7`), en revisión de Base. Si pasa, no falta nada.
- **380 (1450):** `develop` ya traído en local (`wt-ch`), sin subir. Falta: traer `develop` otra vez, unitarias, build, tipos, prueba de cambiar solo el suplente, y corregir la descripción (dice 1567). Se sube cuando el PM avise; mandarle el sha a Piso al subir y al unirse. El PR sigue en `8f8b08bf3`.
- **Pruebas de navegador:** la pila completa corre aquí. Al cambiar de rama: `bash scripts/supabase-local.sh reiniciar` directo (con `npm run supabase:local -- reiniciar` NO reinicia) y comprobar la última migración; luego `tipos-verificar`: los tipos escritos a mano fallaban (`(string)[]` para arreglos).

RELEVO 27-dic-2026 (cuadragésima primera parte, 17:15 UTC). Este estado se sube a `claude/administrativo-relevo`, sin PR, para no repetir el CI del 343
**Orden del PM: 343 y 120, sin atrasarlos; mientras, el 118.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**Reglas nuevas del PM (10:45):** no lanzar corridas completas a mano (solo Rendimiento, sobre `develop`) ni cancelar las que hay. Cada parte del 118 se sube a su PR **una sola vez**, cuando ya la pasaron sus revisores. Mientras, lo corregido va en ramas sin PR y sin CI: `claude/atencion-revision` es la punta de la parte 5 y trae las anteriores; `claude/atencion-revision-6`, la de la 6; `claude/atencion-revision-7`, la de la 7. El PM está de acuerdo.

**Números finales del PM (16:26):** 343 → 1446; 384 (parte 8) → 1448; 380 → 1450; 368 → 1455; 373 → 1456; **parte 6 → 1457; parte 7 → 1458**. Orden: 343, 346 de Quirófano, 384, 380, los de Quirófano (1451 a 1454), 368, 373, 6 y 7. El 384 se renumera cuando traiga `develop` en su turno, no antes. Unidos: 369, 356, 366, 367 y 363.

**343: unido** (1446). Sigue el 346 de Quirófano (1447); luego el 384 y el 380: el PM avisa para subir cada uno. Los dos, al día en local.

**Pedido del PM (17:01) sobre el 384, urgente:** Ángel prueba la tele y pidió, literal: «la tele debe mostrar los espacios y turnos disponibles, a manera de anuncio, esta sera una plantilla obligatoria que tendra el sistema con opcion de desactivar o activar». Hay que contestarle **renglón por renglón, comprobado**: (1) ¿el de turnos se prende y se apaga?; (2) apagado, ¿la tele queda bien, también sin otro anuncio?; (3) ¿crear, editar, plantillas, imagen y prender o apagar, completos?; (4) ¿qué dice si ese día no se atiende, si no ha abierto o si ya cerró? Y mandarle **una página de capturas** de la parte Tele del jefe y de la tele, para Ángel. Dejar el 384 listo para subir justo después del 346.
- **Hecho** en `wt-a8` y `claude/atencion-revision-8` (sin subir al PR): 1448, `develop` con el 343 y el punto 4 corregido (`sinTurnosHoy`, `porQueSinTurno` y `anuncioDelDia` en `lib/dominio/atencion.ts`): «Hoy hay 20 turnos» antes de abrir, «Hoy no hay turnos», «La hora de turnos ya pasó» y «Ya no hay turnos hoy» solo si se acabaron. La página del paciente dice lo mismo. (1) sí, ya estaba; la especificación §6 ya lo dice. (2) apagado y sin otro sale «Jefatura del servicio» y el porqué va junto al QR.
- **Falta:** probar en el navegador, las capturas y su página, contestar al PM, build, unitarias, guardados y repetir 1486 y 1487 (tardaron por la carga).

**Pedido de Base (17:00), llega por mensaje y el detalle no va en GitHub:** agregar una llave de servicio en una tabla de Administrativo. Va con la siguiente migración o en un PR propio; pedir número al PM y avisar a Base con el sha.

**Aquí sí corre Docker, y con eso las pruebas de navegador de verdad:**
1. `dockerd > $SP/dockerd.log 2>&1 &`
2. En un worktree con la rama (`$SP/wt-e2e`, con `cp -al` de `node_modules`): `SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io npm run supabase:local` (el registro de fábrica rechaza por límite).
3. `npm run build` y `npx playwright test e2e/<prueba> --trace off`. Al cambiar de rama: `npm run supabase:local -- reiniciar` y otra vez el build.
4. También sirve para los tipos: `scripts/supabase-local.sh tipos-verificar`.

**Aviso de privacidad:** hecho dentro del 368 con el texto que aprobó Ángel (`AVISO_DE_PRIVACIDAD`, no se cambia ni se le agrega). Ya lo vio Acceso.

**118** (`docs/especificacion/atencion-a-pacientes.md`), en orden y cada PR sobre la rama del anterior:
- Las decisiones de Ángel que faltaban para el 368, el 373 y las partes 6 y 7 ya llegaron (PM, 14:41, por mensaje; no se detallan aquí).
- **368** (4), migración **1455**: **Ángel ya lo aprobó** («Aprobar quejas», 16:57). `8805a2cfe` en `wt-a4` y `claude/atencion-revision-4`, con `develop` hasta el 363. Entra en su turno, antes del 373. Acceso está revisando `af30c4d10`. Pasan 1455, 999, 690, 1300, 1409, 1420, 1432, 1436, 1437, 1439, 1440, 1486, 1487, guardados, vaciar, tipos, `verificar` y build. **Falta:** su prueba de navegador, `Queja: solo con el QR de hoy…`, pasa hasta la línea 295 de `e2e/atencion-paciente.spec.ts`: espera `quejas en 2026` y la pantalla ya no lo dice así; ver `ParteQuejas.tsx`, corregir la prueba y seguir. Las otras tres (turnos, entrada, Incapacidad) pasan. Al subir: base `develop`, descripción al día y una sola vez a `claude/atencion-4-quejas`.
  - La queja no crea caso; solo su turno lo crea. El servidor pasa a la base de qué día es el QR (`p_dia`) y la base lo compara con el día del hospital. «Una al día» es por afiliación y CURP, y cuenta la descartada. `app.fn_descartar_queja` descarta y deshace.
  - Trampa de la prueba: en un mismo `assert`, una consulta no ve lo que acaba de guardar una función; van separados.
- **373** (5), **1456**: `029500692` en `wt-a5` y `claude/atencion-revision`, con la 368 nueva. La pasó Acceso. Sube después del 368.
- **Corrida completa 52096615047 (parte 5): lo rojo de Atención ya está corregido en local, desde la parte 2 hasta la 6, sin subir a sus PR.** La prueba del navegador tocaba «Tele» antes de que se viera la pantalla; la ficha se dibujaba dos veces, una oculta; `bd.ts` no era igual a lo que genera el CI (`atencion_turno_para`, `atencion_enlace_de`, `atencion_pacientes_de` y el orden alfabético); la fecha sembrada de `atencion_fechas_vistas` va en la zona de su hospital (1486 pasa a las 00:10 y a las 23:50 del 31-dic). Las partes 2 y 3 lo suben junto con `develop`. `atras-al-dia` también salió roja y no toca nada de esto.
- «Falta verla pasar» se quita de los cinco PR cuando `atencion-paciente` pase en una completa; `atencion-turnos` ya pasó.
- **Ojito:** va en `FranjaColegiada`. En `ChipMs`, `FichaMs`, `telefono/Vistas` y `telefono/Hojas`, cuando entre el 342, con `fueraDelCentro` del 359.

**Parte 6 (Suspendidos y Reprogramar), 1457:** `ea3ad6a9f` en `wt-a6` y `claude/atencion-revision-6`. La pasaron Acceso y Piso. **Lo nuevo, decidido por el PM: si el paciente falleció,** su página solo contesta lo general y no se le escribe; está en la especificación §3.1 y lo cumple la base (`app.atencion_fallecio`, `app.atencion_tomar_turno`). **Mandado a Acceso a las 17:00; falta que lo pase.** Abrir su PR una sola vez, cuando suba el 373, sobre su rama.
- Lo corregido: se le contesta a quien vio el jefe (`p_persona`); el caso guarda `cirugia_id`; «Antes» ya sale; el nombre vale en cualquier orden (1621, parte 2, bajado a todas); si falla la lista de Quirófano, la página da error. Dos frases nuevas para el jefe, avisadas al PM.
- 1457: `app.atencion_suspendidas()` agrega a la lista de Quirófano (`app.cola_suspendidas`) cómo va cada una, el contacto y lo que se le ha dicho; `app.fn_contestar_suspendida` le escribe. «Contestar» solo sale si el paciente ya entró a la página y dejó su teléfono.
- «Reprogramar» y «Programar» abren `/quirofano?programar=<id>&regreso=<id>`. Mi servicio quita `programar` de la dirección; por eso `regreso` lleva el id. `RegresoAtencion.tsx` va en `quirofano/page.tsx` y se quita cuando el paciente ya no está en la cola.
- Acordado con Quirófano: no tocar `MiServicio.tsx` ni `MiServicioTelefono.tsx`. En el teléfono, el botón no se quita solo hasta que ellos agreguen su aviso «ya se programó», después del 370.
- De sala de la colegiada: lo hace Quirófano (`colegiada` en `app.cola_suspendidas`, la cola de la mesa y `programar` en `/quirofano/colegiada`). Cuando entre, usar `colegiada === true` → `/quirofano/colegiada?programar=<cirugía>`; antes no.
- Pasan 1620 a 1625, 690, 999, 1486, 1487, guardados, unitarias, lint, tipos, capas y build; visto en 1280, 820 y 390. La prueba del navegador se amplió y falta verla correr.

**Parte 7 («Mi paciente está en piso»), 1458:** `5a89d5a73` en `wt-a7` y `claude/atencion-revision-7`, sobre la 6 nueva. La pasaron Acceso y Piso. Pasan 1458, 1457, 1456, 1455, 999, 690, 1300, 1432, 1439 y 1440; también unitarias (5,106), guardados, 1486 y build.
- Menor de Acceso, que no detiene: lo último enseñado (`atencion_piso_dicho`) se queda si el familiar no vuelve a abrir la página después del alta; la tarea diaria puede quitarlo.
- 1458: `app.atencion_en_piso` lee las reglas de Piso (`protocolo_juicio`, `protocolo_propuesto_de`, `material_destino`, `material_estado_de`), nunca una copia. Lo decidido por el PM está en la especificación §3.3.
- Regla del PM: «ya está» solo con un resultado o una valoración de verdad; lo de «No aplica» o por excepción del jefe no sale en ninguna lista.
- La hora nunca retrocede y solo cambia si cambió lo que ve: `privado.atencion_piso_dicho` guarda lo último enseñado a cada persona (`app.atencion_decir_piso`). Está en `privado` para no avisarle al jefe en cada consulta. Por eso `app.atencion_inicio` es volátil. Ahora guarda también la estancia: en otra estancia se empieza de nuevo, y al salir de piso se borra. Si no se puede guardar, la página contesta igual.
- «Mi fecha de cirugía», si está internado, usa la misma lista y la misma cirugía.
- Falta ver correr su prueba de navegador.

**Parte 8 (anuncios de la tele): PR 384** (`claude/atencion-8-anuncios`), migración **1448**; ver arriba el pedido del PM. No depende de las partes 4 a 7.
- 1448: tabla `atencion_anuncios`, `configuracion_servicio.anuncio_del_dia`, almacén privado `anuncios`, `app.fn_anuncio` y `app.fn_anuncio_del_dia`. Lo que dice (dibujo, letras e imagen) choca junto; si sale y si se borró, cada uno por su lado. Hasta 20 por servicio.
- La imagen se sube por `api/atencion/anuncio` y se vuelve a hacer en JPG (`lib/servidor/anuncios.ts`); la sube solo el servidor (`privilegiado/imagen-de-anuncio.ts`), que de paso borra las que nadie usa, con un día de margen. El jefe solo lee la de un anuncio vigente; la tele la pide en `api/atencion/tele/imagen` con su token en el cuerpo. La ruta viene en `tele_de_turnos`, pero no sale del servidor.
- Un PNG se manda sin comprimir: el lienzo del navegador deja negro lo transparente.
- El aviso «Por hoy ya no hay turnos» va al lado del QR y no encima: encima tapaba a quien sigue.
- El renglón chico bajo el QR («Fecha de cirugía, piso, papeles y quejas») se pone cuando esas partes ya estén.
- Falta ver correr su prueba de navegador (`atencion-turnos`, ampliada).
- Al unir con las partes 4 a 7 chocarán `Atencion.tsx`, `lib/dominio/atencion.ts`, 999, 1486, 690 y `dos_hospitales.sql`: van las dos listas juntas.

El CI corre `1309_guardados_revisados.sh`: toda función nueva que guarda del jefe lleva «guardado: …» en su comentario. Antes de subir: `BD_LOCAL=<base> node scripts/verificar-guardados.mjs --bd`. Una acción de servidor no se pasa como propiedad a otro componente: `sin-errores-mudos.test.ts` lo rechaza.

Al unir, los PR entran aplastados. Para no pelear conflictos: unir primero la punta de la rama del PR, comprobar que da lo mismo que lo unido, y luego `git merge -s ours` del commit aplastado. Al traer una parte a la siguiente chocan siempre `Atencion.tsx` y `999_guardas_globales.sql`: van las dos listas juntas. Si una función cambia de grupo en la 1487, se copian los renglones que pide en `lib/separacion_por_grupo.sql`.

Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`; `sessionStorage` solo por `casilla()`; un efecto no debe cambiar el estado en el mismo paso; las pantallas de muestra nunca se suben; `src/tipos/bd.ts` se edita a mano, porque aquí no hay Docker.

**Pedido chico (dentro del 117): PR 380** (`claude/agenda-8-suplente-en-su-rotacion`), migración **1450**. **Lo pasaron Acceso y Piso** (`3998a86af`, `wt-ch` y `claude/agenda-revision-8`; en local ya trae `develop`). **Va después del 343, no antes** (dicho al PM): los dos cambian `fn_guardar_ausencia`, y si el 380 entra primero el 343 le quita su arreglo sin dar error. Al unirse el 343: traer `develop`, repetir 1450 y 1446, unitarias, subir una vez y corregir la descripción (dice 1567). Piso recomienda una prueba de navegador de cambiar solo el suplente y deshacer; aquí no se puede correr.
Cómo quedó:
- `app.agenda_visto_de_guardia`: la jefatura no ve al suplente que ya no cuenta, pero su renglón sigue; quien vio «nadie» puede poner a otro sin que choque. En la hoja de una ausencia se puede cambiar solo el suplente de la guardia.
- `fn_cambiar_periodo` no se detiene por una suplencia fuera de su rotación; `app.ausencia_antes_de` reconstruye la fecha de cada cambio cuando hay varios seguidos.
- `app.agenda_guardia`: el suplente solo cuenta si ese día cae entre su `inicio_rotacion` y su `fin_rotacion`, o en un periodo suyo de `rotaciones_residente` sin anular. Con eso `corta` ya avisa.
- `app.agenda_poner_suplente_guardia`: el mismo candado, con pista nueva y su texto en `TEXTOS_AUSENCIA` (`lib/datos/agenda.ts`). `candidatosDeGuardia` (`lib/dominio/agenda-captura.ts`) no ofrece a quien ese día no rota; `leerParaCapturar` trae las dos fechas.
- `app.agenda_soltar_suplentes`: no suelta al de una guardia ya empezada mientras no pase `app.limite_entrega` del día siguiente.
- `app.suple_ese_dia` (1437): también cuenta la ausencia anulada, o acortada, cuando esa guardia ya había empezado (`app.dia_de_guardia_de(...) >= p_dia`), como ya hace con la baja; el cambio se lee en `auditoria.cambios`.
- Trampas: en `suple_ese_dia` no se mira la rotación (rompe la 1437), y el cambio de `cubre_dias` no cuenta como que faltó (rompe la 1434).

Días después de publicar la 1409: quitar la escritura directa en `ausentismos`.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.
