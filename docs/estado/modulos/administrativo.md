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

RELEVO 27-dic-2026 (vigésima octava parte, 11:35 UTC)
**Orden del PM: 343 y 120, sin atrasarlos; mientras, el 118.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**Reglas nuevas del PM (10:45):** no lanzar corridas completas a mano (solo Rendimiento, sobre `develop`) ni cancelar las que hay. Cada parte del 118 se sube a su PR **una sola vez**, cuando ya la pasaron sus revisores. Mientras, lo corregido va en `claude/atencion-revision`, una rama sin PR y sin CI: es la punta de la parte 5 y trae la 4. El PM está de acuerdo.

**343** (`claude/agenda-5-suplente-fuera`): Acceso pasó lo nuevo. Ya trae `develop` con el 353 (chocó en `ListaPersonas.tsx` y `jefatura/lecturas.ts`); Acceso revisa solo esa unión. El PM da el número cuando Ángel apruebe las capturas; mientras, 1562.

**120: PR 369** (`claude/agenda-6-entro-a-la-guardia`, `bba62c6bc`, migración **1435**): corregido lo de Piso (corte de las 07:00, tipo, suplente repetido, prueba unitaria) y ya avisado; falta que lo vuelva a ver. Entra después del 360 (1434). Traer `develop` una sola vez, cuando el PM avise.

**118** (`docs/especificacion/atencion-a-pacientes.md`), en orden y cada PR sobre la rama del anterior:
- **356** (1), `b440bca45`: aprobado. Lleva la **1432**: cuando el PM avise (después del 347, 1431), traer `develop` una sola vez y renombrar la 1620.
- **366** (2) y **367** (3): pasan con Acceso y Quirófano; CI en verde. Su número, conforme entren.
- **368** (4): pasa con los dos, salvo una decisión de Ángel que lleva el PM (no se escribe aquí). Local, `bba01d980`: pasar a otros meses en Quejas (`app.atencion_quejas_del_mes`); Quirófano ya lo pasó y el PM tiene la captura. Se sube junto con esa decisión.
- **373** (5): Quirófano pasó `8f6682925`. Después, `87d0b06f1`: estado `pasada`, con la frase del PM «Su cirugía estaba programada para el [fecha]. Estamos actualizando su información; vuelva a consultar más tarde» y «Quiero mi fecha»; quien ya se operó sale de «Buscan fecha». Espera otra decisión de Ángel que lleva el PM (no se escribe aquí). Falta avisar a los dos revisores de `87d0b06f1`.
- `1486` fallaba cerca de la medianoche en la completa por el dato de `atencion_fechas_vistas` en `lib/dos_hospitales.sql`: su fecha va en la zona del hospital. Se comprueba con `scripts/bd-reloj.sh "2026-12-27 00:10"`.
- El renglón de privacidad está previsto en `AVISO_DE_PRIVACIDAD` (`atencion-paciente.ts`), nulo: el texto lo decide Ángel; no inventarlo.
- «Falta verla pasar» se quita de los cinco PR cuando pasen `atencion-paciente` y `atencion-turnos` (corrida 52096615047, ya lanzada).
- **Ojito:** va en `FranjaColegiada`. En `ChipMs`, `FichaMs`, `telefono/Vistas` y `telefono/Hojas`, cuando entre el 342, con `fueraDelCentro` del 359.

**Parte 6 (Suspendidos y Reprogramar), en diseño; todavía sin código.** Rama nueva sobre la parte 5.
- La lista sale de `leerColaSuspendidas` (`src/lib/datos/quirofano/cierre.ts`), sin copiarla. La base solo agrega el contacto y la persona de `atencion_personas` ligada a ese paciente (`app.atencion_pacientes_de`).
- Falta el filtro «Suspendidos» en `FILTROS`; el motivo `suspendida` ya existe. Fila: «Suspendida hoy · Piso, cama 7» y lo que la detiene; primero las de hoy. Causa: «Por qué se suspendió, solo para usted».
- «Contestar» solo sirve si esa persona ya entró alguna vez a la página; si no, no hay a quién. Un caso exige `texto` salvo en `fecha_cirugia`: hay que ampliar esa regla a `suspendida`.
- «Reprogramar» abre `/quirofano?programar=<cirugía>` y agrega el botón temporal «Regresar a Atención a pacientes», que se quita al programar o salir.
- Por acordar con Quirófano: dónde va ese botón sin tocar `MiServicio.tsx` (abierto en el 342 y otros), y las de sala de la colegiada: la mesa no acepta `programar` y `app.cola_suspendidas` no dice si la sala era de la colegiada.

Después, partes 7 (piso) y 8 (anuncios de la tele).

El CI corre `1309_guardados_revisados.sh`: toda función nueva que guarda del jefe lleva «guardado: …» en su comentario. Antes de subir: `BD_LOCAL=<base> node scripts/verificar-guardados.mjs --bd`. Una acción de servidor no se pasa como propiedad a otro componente: `sin-errores-mudos.test.ts` lo rechaza.

Al unir, los PR entran aplastados. Para no pelear conflictos: unir primero la punta de la rama del PR, comprobar que da lo mismo que lo unido, y luego `git merge -s ours` del commit aplastado. Al traer una parte a la siguiente chocan siempre `Atencion.tsx` y `999_guardas_globales.sql`: van las dos listas juntas. Si una función cambia de grupo en la 1487, se copian los renglones que pide en `lib/separacion_por_grupo.sql`.

Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`; `sessionStorage` solo por `casilla()`; un efecto no debe cambiar el estado en el mismo paso; las pantallas de muestra nunca se suben; `src/tipos/bd.ts` se edita a mano, porque aquí no hay Docker.

Días después de publicar la 1409: quitar la escritura directa en `ausentismos`.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.
