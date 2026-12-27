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

RELEVO 27-dic-2026 (trigésima séptima parte, 15:40 UTC)
**Orden del PM: 343 y 120, sin atrasarlos; mientras, el 118.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**Reglas nuevas del PM (10:45):** no lanzar corridas completas a mano (solo Rendimiento, sobre `develop`) ni cancelar las que hay. Cada parte del 118 se sube a su PR **una sola vez**, cuando ya la pasaron sus revisores. Mientras, lo corregido va en ramas sin PR y sin CI: `claude/atencion-revision` es la punta de la parte 5 y trae las anteriores; `claude/atencion-revision-6`, la de la 6; `claude/atencion-revision-7`, la de la 7. El PM está de acuerdo.

**Números finales del PM (14:53):** 343 → 1446; 368 → 1448; 373 → 1449; 380 → 1450 (puede entrar antes; entonces el PM lo cambia). Las partes 6, 7 y 8 piden número al estar listas.
- **369 (1438), 356 (1432) y 366 (1439): unidos.**
- **367 (1440):** subido con `develop` y la 366 (`c5eabcc3f`), base `develop`, descripción al día. **Al salir en verde, avisar al PM en un renglón.**

**343** (`claude/agenda-5-suplente-fuera`): aprobado por Ángel y por el PM, **y ya lo pasó Acceso** (`e3f532d8b`, en `claude/agenda-revision-5`). Falta pasar su migración de 1441 a **1446** en local y subirlo cuando el PM avise. La rama del PR solo trae este estado: al subir, unir las dos. Aparte, dicho al PM: a quien entró como suplente de fuera no se le puede dar de alta después como médico de base (matrícula repetida).

**Aviso de privacidad (Ángel, 15:03 y 15:06):** el texto aprobado está en el mensaje del PM de las 15:06 y va tal cual, sin nada más ni el nombre del hospital. Un renglón «Aviso de privacidad» debajo de los datos, que abre el texto ahí mismo y se cierra con un toque, sin casillas. En un PR chico detrás del 366 o dentro del 368; revisa Acceso. **Por hacer.**

**118** (`docs/especificacion/atencion-a-pacientes.md`), en orden y cada PR sobre la rama del anterior:
- Las decisiones de Ángel que faltaban para el 368, el 373 y las partes 6 y 7 ya llegaron (PM, 14:41, por mensaje; no se detallan aquí).
- **368** (4): **listo en local y en `claude/atencion-revision-4` (`908da75e6`, sin PR), con `develop`, la 366 y la 367; migración 1448.** El folio termina en cuatro letras o números al azar; al volver, el paciente ve su queja en «Ver mi queja» con su folio; lo que le contestó jefatura sale ahí. El suplente de jefatura ve todas. Pasan 1448, 1440, 1439, 1432, 999, 690, 1486, 1487, guardados, tipos y `verificar`; corren unitarias, build y `probar-vaciar.sh` (`$SP/fin4.txt`). Falta mandarlo a Acceso y la captura al PM (`$SP/quejas-folio.png`).
- **373** (5): lo decidido ya está en local (`wt-a5`, `01d8606fd`), con su prueba. **A medias:** se está uniendo la 368 nueva en `wt-a5` (once archivos en conflicto: en las pruebas y en lo que habla de `cambio` y `queja` manda la 368; en lo de la fecha, la 373). Después pasar 1624 a **1449** y mandarlo a Acceso.
- **Corrida completa 52096615047 (parte 5): lo rojo de Atención ya está corregido en local, desde la parte 2 hasta la 6, sin subir a sus PR.** La prueba del navegador tocaba «Tele» antes de que se viera la pantalla; la ficha se dibujaba dos veces, una oculta; `bd.ts` no era igual a lo que genera el CI (`atencion_turno_para`, `atencion_enlace_de`, `atencion_pacientes_de` y el orden alfabético); la fecha sembrada de `atencion_fechas_vistas` va en la zona de su hospital (1486 pasa a las 00:10 y a las 23:50 del 31-dic). Las partes 2 y 3 lo suben junto con `develop`. `atras-al-dia` también salió roja y no toca nada de esto.
- El renglón de privacidad está previsto en `AVISO_DE_PRIVACIDAD` (`atencion-paciente.ts`), nulo: el texto lo decide Ángel; no inventarlo.
- «Falta verla pasar» se quita de los cinco PR cuando `atencion-paciente` pase en una completa; `atencion-turnos` ya pasó.
- **Ojito:** va en `FranjaColegiada`. En `ChipMs`, `FichaMs`, `telefono/Vistas` y `telefono/Hojas`, cuando entre el 342, con `fueraDelCentro` del 359.

**Parte 6 (Suspendidos y Reprogramar): lista en local (`wt-a6`)**; la rama `claude/atencion-revision-6` sigue en `fa1d2e4f7`. Pasan 1625, 1624, 999 y 690. Falta traerle la 368 y la 373 nuevas y subirla una vez junto con la 7. Abrir su PR una sola vez, cuando suba el 373, sobre su rama.
- Lo corregido: se le contesta a quien vio el jefe (`p_persona`); el caso guarda `cirugia_id`; «Antes» ya sale; el nombre vale en cualquier orden (1621, parte 2, bajado a todas); si falla la lista de Quirófano, la página da error. Dos frases nuevas para el jefe, avisadas al PM.
- 1625: `app.atencion_suspendidas()` agrega a la lista de Quirófano (`app.cola_suspendidas`) cómo va cada una, el contacto y lo que se le ha dicho; `app.fn_contestar_suspendida` le escribe. «Contestar» solo sale si el paciente ya entró a la página y dejó su teléfono.
- «Reprogramar» y «Programar» abren `/quirofano?programar=<id>&regreso=<id>`. Mi servicio quita `programar` de la dirección; por eso `regreso` lleva el id. `RegresoAtencion.tsx` va en `quirofano/page.tsx` y se quita cuando el paciente ya no está en la cola.
- Acordado con Quirófano: no tocar `MiServicio.tsx` ni `MiServicioTelefono.tsx`. En el teléfono, el botón no se quita solo hasta que ellos agreguen su aviso «ya se programó», después del 370.
- De sala de la colegiada: lo hace Quirófano (`colegiada` en `app.cola_suspendidas`, la cola de la mesa y `programar` en `/quirofano/colegiada`). Cuando entre, usar `colegiada === true` → `/quirofano/colegiada?programar=<cirugía>`; antes no.
- Pasan 1620 a 1625, 690, 999, 1486, 1487, guardados, unitarias, lint, tipos, capas y build; visto en 1280, 820 y 390. La prueba del navegador se amplió y falta verla correr.

**Parte 7 («Mi paciente está en piso»): lista en local (`wt-a7`, `f4ff56243` y la 6 encima)**; la rama `claude/atencion-revision-7` sigue en `4bc6929da`. Ya trae todo lo de Piso y Acceso. Pasan 1624 a 1626, 690, 999, 1486, 1487, guardados, `probar-vaciar.sh`, tipos y unitarias (4,960). `verificar` se queja de `guardados-permitidos.json` solo porque le falta `develop`. Falta traerle la 368 y la 373 nuevas, subir 6 y 7 una vez y avisar a Piso (solo lo tocado) y a Acceso.
- 1626: `app.atencion_en_piso` lee las reglas de Piso (`protocolo_juicio`, `protocolo_propuesto_de`, `material_destino`, `material_estado_de`), nunca una copia. Lo decidido por el PM está en la especificación §3.3.
- Regla del PM: «ya está» solo con un resultado o una valoración de verdad; lo de «No aplica» o por excepción del jefe no sale en ninguna lista.
- La hora nunca retrocede y solo cambia si cambió lo que ve: `privado.atencion_piso_dicho` guarda lo último enseñado a cada persona (`app.atencion_decir_piso`). Está en `privado` para no avisarle al jefe en cada consulta. Por eso `app.atencion_inicio` es volátil. Ahora guarda también la estancia: en otra estancia se empieza de nuevo, y al salir de piso se borra. Si no se puede guardar, la página contesta igual.
- «Mi fecha de cirugía», si está internado, usa la misma lista y la misma cirugía.
- Pasan 1624 a 1626, 690, 999, 1486, 1487, guardados, `probar-vaciar.sh`, tipos, unitarias y build. Falta ver correr su prueba de navegador.

**Parte 8 (anuncios de la tele): hecha, `5d3825dcd`, en `claude/atencion-revision-8`** (rama local `claude/atencion-8-anuncios`, sobre la parte 3, no sobre la 7: puede entrar sin esperar a la 4, la 5, la 6 ni la 7). Sin PR. Acceso ve solo ese último commit (se le mandó a las 15:10); si pasa, pedir número al PM. Es la última.
- 1627 (provisional): tabla `atencion_anuncios`, `configuracion_servicio.anuncio_del_dia`, almacén privado `anuncios`, `app.fn_anuncio` y `app.fn_anuncio_del_dia`. Lo que dice (dibujo, letras e imagen) choca junto; si sale y si se borró, cada uno por su lado. Hasta 20 por servicio.
- La imagen se sube por `api/atencion/anuncio` y se vuelve a hacer en JPG (`lib/servidor/anuncios.ts`); la sube solo el servidor (`privilegiado/imagen-de-anuncio.ts`), que de paso borra las que nadie usa, con un día de margen. El jefe solo lee la de un anuncio vigente; la tele la pide en `api/atencion/tele/imagen` con su token en el cuerpo. La ruta viene en `tele_de_turnos`, pero no sale del servidor.
- Un PNG se manda sin comprimir: el lienzo del navegador deja negro lo transparente.
- El aviso «Por hoy ya no hay turnos» va al lado del QR y no encima: encima tapaba a quien sigue.
- El renglón chico bajo el QR («Fecha de cirugía, piso, papeles y quejas») se pone cuando esas partes ya estén.
- Pasan 1627, 1432, 1621, 1622, 690, 999, 1486, 1487, guardados, tipos, unitarias, build y `probar-vaciar.sh`; visto en 1920, 1280 y 390. Falta ver correr su prueba de navegador (`atencion-turnos`, ampliada).
- Al unir con las partes 4 a 7 chocarán `Atencion.tsx`, `lib/dominio/atencion.ts`, 999, 1486, 690 y `dos_hospitales.sql`: van las dos listas juntas.

El CI corre `1309_guardados_revisados.sh`: toda función nueva que guarda del jefe lleva «guardado: …» en su comentario. Antes de subir: `BD_LOCAL=<base> node scripts/verificar-guardados.mjs --bd`. Una acción de servidor no se pasa como propiedad a otro componente: `sin-errores-mudos.test.ts` lo rechaza.

Al unir, los PR entran aplastados. Para no pelear conflictos: unir primero la punta de la rama del PR, comprobar que da lo mismo que lo unido, y luego `git merge -s ours` del commit aplastado. Al traer una parte a la siguiente chocan siempre `Atencion.tsx` y `999_guardas_globales.sql`: van las dos listas juntas. Si una función cambia de grupo en la 1487, se copian los renglones que pide en `lib/separacion_por_grupo.sql`.

Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`; `sessionStorage` solo por `casilla()`; un efecto no debe cambiar el estado en el mismo paso; las pantallas de muestra nunca se suben; `src/tipos/bd.ts` se edita a mano, porque aquí no hay Docker.

**Pedido chico (dentro del 117): PR 380** (`claude/agenda-8-suplente-en-su-rotacion`, `8f8b08bf3`, en `wt-ch`), migración 1567 provisional, abierto a `develop` y suscrito. Solo suple quien ese día está en su rotación; quien ya suplió conserva su acceso hasta el corte de la entrega aunque la ausencia se anule o se acorte en la mañana. Pasan sus pruebas SQL, tipos, `verificar` y unitarias (5,035). Acceso lo pasó; **Piso no, por una falla**, y dos bajas. El arreglo va en `wt-ch`, sin comitear al escribir esto y sin probar:
- La jefatura no ve al suplente que ya no cuenta, pero su renglón sigue: al poner a otro, con la protección encendida, chocaba sin salida. `app.agenda_visto_de_guardia` lo empareja en `fn_guardar_ausencia` y `fn_suplente_de_guardia`. Falta la prueba con la protección de «acceso» encendida.
- `fn_cambiar_periodo` ya no se detiene por una suplencia fuera de su rotación; `app.era_entonces` reconstruye la fecha de cada cambio cuando hay dos seguidos. Falta probar los dos.
- Después: 1567, 1434, 1436, 1437, 1409, 1420, 999, 1486, 1487, subir una vez y avisar a Piso. Lleva el **1450**.
Cómo quedó:
- `app.agenda_guardia`: el suplente solo cuenta si ese día cae entre su `inicio_rotacion` y su `fin_rotacion`, o en un periodo suyo de `rotaciones_residente` sin anular. Con eso `corta` ya avisa.
- `app.agenda_poner_suplente_guardia`: el mismo candado, con pista nueva y su texto en `TEXTOS_AUSENCIA` (`lib/datos/agenda.ts`). `candidatosDeGuardia` (`lib/dominio/agenda-captura.ts`) no ofrece a quien ese día no rota; `leerParaCapturar` trae las dos fechas.
- `app.agenda_soltar_suplentes`: no suelta al de una guardia ya empezada mientras no pase `app.limite_entrega` del día siguiente.
- `app.suple_ese_dia` (1437): también cuenta la ausencia anulada, o acortada, cuando esa guardia ya había empezado (`app.dia_de_guardia_de(...) >= p_dia`), como ya hace con la baja; el cambio se lee en `auditoria.cambios`.
- Trampas: en `suple_ese_dia` no se mira la rotación (rompe la 1437), y el cambio de `cubre_dias` no cuenta como que faltó (rompe la 1434).

Días después de publicar la 1409: quitar la escritura directa en `ausentismos`.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.
