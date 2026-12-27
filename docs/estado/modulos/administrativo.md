# Administrativo · actualizado 26-dic-2026

Comprobado leyendo el código de `develop` (58f6b8ac) y los documentos. No se abrió la app ni se corrieron pruebas. La fase 11 tiene maqueta aprobada y se construye cuando Base termine la fase 3.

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
- **Eventos del servicio** (sesión, junta, COCOIT, clase): no hay tabla.
- **Suplente de una ausencia** y suplencia de guardia: no se guardan en ningún lado.
- **Al registrar una ausencia no se avisa** si ya hay cirugías o guardias en esas fechas.
- **Residentes:** faltan el aviso de menos de 2 en la guardia, los periodos por año y el reparto.
- **Avisos** «se va la siguiente quincena, busca suplente».
- **Pacientes a cargo de un ausente:** nada cambia ni avisa; se reasignan uno por uno en Piso.
- **Turnos:** nadie puede llamar ni cerrar un turno; falta lo del paciente y la tele. El «atendidos» del tablero nunca sube.
- **Fase 12, sin nada:** conflictos, autoconsulta, COCOIT, incapacidades prolongadas, concentrados, carpeta por caso y entrega de jefatura.

## Archivos y tablas que son suyos
Hoy ninguno. Por pedir al PM al empezar la fase 11: `src/lib/dominio/calendario-servicio/`, `src/lib/datos/tablero-servicio.ts`, `src/componentes/calendario/` (sin dueño escrito), `ausentismos` y la pantalla de ausencias (hoy de Acceso). `turnos`, `turnos_jornadas`, `incapacidades` y `/jefatura/turnos` pasan de Acceso en la fase 12 (`base.md`).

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
- `ausentismos` prohíbe encimar dos ausencias de la misma persona, se escribe sin protección de guardados y no avisa en vivo.
- Para quien no es jefe, las ausencias se leen con `app.ausentes()`, nunca de la tabla.
- `calendario_guardias` solo responde al jefe.
- Hora fija de Mérida en `src/lib/dominio/guardias.ts` y `src/componentes/calendario/useConsultaMedia.ts`.
- La cirugía guarda al cirujano, no a los ayudantes: un residente ausente solo choca si él es el cirujano. Las de otros servicios traen el nombre como texto.
- `suplencias_jefatura` es el suplente del jefe; `incapacidades` es de pacientes. Ninguna sirve para las ausencias del personal.
- Un festivo agregado vale para todo el hospital y cuenta en los días de espera quirúrgica. Un hospital sin quirófano no puede editarlos.

## Qué usa de otros módulos y qué usan de él
- **Acceso:** personas, ausencias, guardias de cada residente y rol. **Piso:** letras de guardia, entregas y pacientes a cargo. **Quirófano:** cirugías, festivos, salas y el tablero del jefe. **Base:** fechas, zona de cada hospital, avisos en vivo y guardados.
- De él usarán: Quirófano, la ausencia y el suplente al programar; Piso, quién cubre a un ausente.

RELEVO 26-dic-2026
Pedido en curso y en qué paso va:
- **116** (dos investigaciones, solo texto, para el PM; sin maqueta, código ni preguntas a Ángel): escrito en `docs/propuestas/administrativo-cocoit-y-reportes.md` y mandado al PM; espera respuesta. Ángel está cerca de su límite de uso: una sola pasada, sin ayudantes. Al terminar, no empezar nada hasta que escriba el PM.
- **107** (agenda): maqueta APROBADA por Ángel (https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX; copia en `docs/especificacion/origen/maquetas/administrativo-calendario.html`). Se construye al cerrar la fase 3.
- **112** (todo el módulo, sin construir): orden aceptado por el PM: calendario; turnos; canal con pacientes; conflictos; incapacidades y COCOIT; reportes; carpeta de respaldo; entrega de jefatura y junta rápida. El expediente del médico y las gráficas son de la fase 14. La maqueta de turnos está DETENIDA y no tiene archivo: Ángel decide ese flujo con el PM.
Rama y PR, y qué falta subir: `claude/administrativo-estado`, PR 307, solo documentos.
Decisiones tomadas que aún no están escritas en otro lado: las siete de la agenda están en `docs/especificacion/administrativo.md`. Aceptado por el PM para turnos: no pedir la dirección; quien no está en Argus puede sacar turno, pero no consultar; el jefe puede pasar a otro antes; si el paciente deja algo escrito, la pantalla le dice claro que no se le contesta por ahí.
Hallazgos del 116: el manual público del COCOITT (clave 2000-021-004, 2012) sesiona casos de más de 200 días y su reporte pide afiliación, unidad, diagnóstico, días, ramo, causas y acciones. El procedimiento 2660-003-056 define estancia prolongada por un valor de referencia, no por 7 días fijos. Las incapacidades solo se capturan en consulta externa.
Lo que se intentó y no sirvió: `docs/maquetas/agenda-servicio.html` no consta aprobada; solo referencia.
Preguntas abiertas y de quién se espera respuesta: Ángel, por el PM: si se contesta por escrito y cuándo se imprime el documento. Contestado: la tele dice número e inicial; no se saca turno desde casa; cada día empieza de cero, sin apartar turno; se piden nombre, afiliación y CURP del paciente; el COCOIT no lleva registro de sesiones. Sin verificar, para la fase 12: un director que ve todos los servicios y un coordinador que solo ve lo quirúrgico.
Primer paso de la siguiente sesión: esperar al PM.
