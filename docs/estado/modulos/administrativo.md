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

RELEVO 27-dic-2026 (vigésima quinta parte, 10:10 UTC)
**Orden del PM: 337 → 343, sin atrasarlos; 120 (PR chico) ya; mientras, el 118.** Avisar solo al terminar un PR, al detenerse o si hace falta una decisión.

**331: unido** (1420). `entrega-todo-lo-operado:190` no era suya: es intermitente en `develop`. Corre en la **parte 2** del e2e, no en la 3; antes de decir que una prueba pasa, comprobar en qué parte corre con `npx playwright test --list --shard=n/4`.

**337** (`claude/agenda-4-avisos`, `1a0046361`): con el 331 ya traído, su corrida del PR en verde, avisado al PM. Falta ver pasar `administrativo-captura` en la completa 52089842355. Suscrito a sus avisos. En cuanto entre, traer `develop` al **343** (`claude/agenda-5-suplente-fuera`) y cambiar la 1562 por el número que dé el PM.
- El 331 entró aplastado. Para no pelear conflictos: unir primero la punta de la rama del PR, comprobar con `git merge-tree` que da lo mismo que lo unido, y luego `git merge -s ours` del commit aplastado.

**120, en curso.** Lo aprobado está en la vista «Calendario» de https://claude.ai/artifact/DmzsUp8WgN6c8CooY1SbNG: el detalle de un día anterior enseña a quienes estaban y, al final, a quien entró después, en azul: «R2 · Entró a la guardia el 26 dic». Diseño decidido: migración provisional nueva (1650) que reemplaza `app.agenda_guardia` y agrega `entraron` (id, nombre, grado, desde), solo si el día ya pasó: residentes activos que hoy están en esa guardia, con `desde` posterior al día, y que no estaban ese día. No cuentan en «n de m» ni en «corta». Se pinta en `CuerpoGuardia` de `Detalle.tsx`. Rama nueva encima del 337, porque los dos tocan ese archivo.

**118** (`docs/especificacion/atencion-a-pacientes.md`), en orden y cada PR sobre la rama del anterior; todas traen ya el 331:
- **356** (parte 1), `b440bca45`: aprobado por Acceso en `53e8592f5`. Al cerrar el día la tele deja de enseñar turnos; mientras el jefe atienda a alguien, siguen (PM). El PM da el número final.
- **366** (2), `62e80374e`, revisa Acceso. Lleva la dirección para el paciente, junto a la de la tele: copiar, imprimir su QR y cambiarla. El renglón de privacidad está previsto en `AVISO_DE_PRIVACIDAD` (`atencion-paciente.ts`), nulo: el texto lo decide Ángel; no inventarlo.
- **367** (3), `090abbde3`, y **368** (4), `fc38dc38c`: revisan Acceso y Quirófano, ya avisados. Falta `probar-vaciar.sh` en la 4.
- Corrida completa de las cuatro: 52091367169, sobre la 4. Ver pasar `atencion-paciente` y `atencion-turnos`, y entonces quitar el «Falta verla pasar» de los cuatro PR.
- **Parte 5** (Mi fecha, «Buscan fecha», ojito), `claude/atencion-5-fecha`, `82552e15a`: escrita y mirada; 1620 a 1624, 999, 1486, 1487 y 690 pasan. Falta: e2e «Mi fecha» en `e2e/atencion-paciente.spec.ts` (espera, «Quiero mi fecha», «Buscan fecha 1» y «Programar», con fecha, «Fecha probable»), vitest completo, compilar, `probar-vaciar.sh` y abrir el PR (Acceso y Quirófano). Decir en el PR los grupos 20 y 3a de la 1487; la regla de coincidencia, solo por mensaje.
- **Ojito:** va en `FranjaColegiada`. En `ChipMs`, `FichaMs`, `telefono/Vistas` y `telefono/Hojas` se pone cuando entre el 342, con `fueraDelCentro` del 359.
- Después, partes 6 (suspendidos y Reprogramar), 7 (piso) y 8 (anuncios de la tele).

Al traer una parte a la siguiente chocan siempre `Atencion.tsx` y `999_guardas_globales.sql`: van las dos listas juntas.

Trampas: en las hojas, `guardar` de `useCambios` se recibe como `guardarCambio`; `sessionStorage` solo por `casilla()`; un efecto no debe cambiar el estado en el mismo paso; la muestra de pantallas (`src/app/muestra/atencion`) nunca se sube; `src/tipos/bd.ts` se edita a mano, porque aquí no hay Docker.

Días después de publicar la 1409: quitar la escritura directa en `ausentismos`.
- Lo acordado por mensaje sobre identidad, contacto e intentos no se escribe aquí: se pregunta al PM.
