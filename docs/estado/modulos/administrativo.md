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
- **Código:** `src/lib/dominio/calendario-servicio/`, `src/lib/dominio/agenda.ts`, `src/lib/datos/agenda.ts`, `src/lib/datos/tablero-servicio.ts`, `src/componentes/calendario/` y la pantalla de ausencias (`/jefatura/plantilla/[id]/ausencia`). Avisar a Acceso y a Quirófano antes de cambiar algo que les afecte.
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

RELEVO 27-dic-2026
Pedido en curso y en qué paso va: **117**, construir la agenda, en cuatro PR chicos y en este orden:
1. Base (tablas, funciones, lectura y capa de datos): escrita y probada, rama `claude/agenda-1-base`, PR 323, sin ver su CI. El PM y Acceso ya están avisados. Revisa Acceso.
2. Calendario día, semana y mes con capas, en Administrativo: en curso, rama `claude/agenda-2-calendario`, salida de la 1 (al unirse la 1, ponerla al día con `develop`). Solo se leyó; falta escribir todo. Revisa Quirófano.
3. Capturar: ausencia con suplente y la lista de sus cirugías, festivo y evento. Revisa Acceso.
4. Avisos: buscar suplente, guardia con poca gente y R1. Revisa Quirófano.
Al final, si se complica: el suplente de fuera con acceso solo por sus fechas, acordado con Acceso.
Maqueta aprobada: https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX; copia en `docs/especificacion/origen/maquetas/administrativo-calendario.html`. En teléfono, solo funcional.
Reglas del PM para el 117: gastar poco, sin ayudantes, solo las pruebas de lo tocado, subir la rama en cada avance y escribirle al terminar cada PR. Migraciones con número provisional; él da el final.
Después, con maqueta y cuando avise el PM: turnos, canal con pacientes y conflictos (112). El 116 está terminado: `docs/propuestas/administrativo-cocoit-y-reportes.md`.
Decidido para turnos: no pedir la dirección; quien no está en Argus puede sacar turno, pero no consultar; el jefe puede pasar a otro antes; si el paciente deja algo escrito, la pantalla le dice claro que no se le contesta por ahí.
Lo que se intentó y no sirvió: `docs/maquetas/agenda-servicio.html` no consta aprobada; solo referencia.
Preguntas abiertas, de Ángel por el PM: si se contesta por escrito y cuándo se imprime el documento. Sin verificar, para la fase 12: un director que ve todos los servicios y un coordinador que solo ve lo quirúrgico.
Plan del PR 2 (lo leído, para no repetirlo):
- La maqueta dibuja su propio calendario (renglones 395 a 640 de su archivo: `pastillas`, `carriles`, `mesAncho`, `semanaAncha`, `diaAncho` y las listas del teléfono). `src/componentes/calendario/` es FullCalendar y solo lo usa la muestra; el censo y otros toman de ahí `useConsultaMedia`. Hacer componentes propios.
- Datos: `leerAgenda` (62 días, alcanza para las 6 semanas del mes) más `app.tablero_servicio` para cirugías y festivos. Las cirugías vienen desde un día antes: acomodarlas con su día quirúrgico.
- Menú: en `src/lib/navegacion/bloques.ts` pasar «administrativo» de `BLOQUES_PRONTO` a `BLOQUES` (es de Base: avisar), con el destino Calendario. Médicos y residentes también lo ven; en la maqueta, sin avisos, sin «Agregar» y sin motivo. Hay pruebas en `bloques.test.ts`. En el teléfono no tienen selector de módulo: entran por «Más», como a Quirófano (`quirofanoEnMas`).
- Mes: cirugías juntas («3 cx»), la del ausente aparte en rojo, ausencias y fechas sin vacaciones como barras de varios días (3 carriles) y «+n» si no caben. Semana y Día por hora, de 07:00 a 20:00. La letra de la guardia sale naranja si queda corta, solo para el jefe.
- Este PR solo lee: «Agregar», «Cambiar» y «Quitar» van en el 3 y los avisos en el 4.
Para probar en local: Postgres con clave `postgres`, `BD_LOCAL=<nombre> npm run bd:reiniciar`, y una copia de la base (`create database … template …`) por prueba, a la vez. Los tipos salen sin Docker: `npx supabase@3.4.0 gen types typescript --db-url … --schema public --schema app`, quitando `dearmor`, `gen_random_uuid`, `gen_salt` y `pgp_armor_headers` de `public`.
Primer paso de la siguiente sesión: ver el CI del PR 323 y seguir con el 2.
