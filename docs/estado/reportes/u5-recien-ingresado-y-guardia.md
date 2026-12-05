# u5 · Recién ingresado, ingresos nuevos y la guardia que se reinicia con la entrega

Rama local `u5-recien-ingresado-y-guardia`, creada desde `origin/foundation`. No hubo push ni PR.
Solo datos ficticios. Nada de Quirófano ni de PHEDS u otros sistemas del IMSS.

**Referencias:**
- origen: `docs/especificacion/origen/recien-ingresado-y-guardia.md` (lo que dijo Ángel el 4 y el
  5 de dic, lo aceptado, lo descartado, lo que decidió el escritor y lo que no se habló);
- migraciones: `0580_recien_ingresado_e_ingresos_nuevos.sql`,
  `0581_guardia_se_reinicia_con_la_entrega.sql`, `0582_el_jefe_pide_la_entrega.sql` y, con la
  decisión de Ángel del 5 dic, `0592_entrega_tardia_y_guardia_que_se_debe.sql`;
- dominio: `src/lib/dominio/corte-guardia.ts` (pruebas en `corte-guardia.test.ts`);
- pruebas SQL: `supabase/tests/580_recien_ingresado_y_guardia.sql` (dos unidades más una tercera
  para fechas fijas) y `supabase/tests/592_entrega_tardia.sql` (seis unidades a distintas horas
  locales; la vecina no ve ni toca nada);
- pantallas: `src/componentes/censo/MarcaRecienIngresado.tsx`, `src/app/(personal)/hoy/IngresosNuevos.tsx`,
  `src/app/(personal)/_piso/GuardiaSinEntregar.tsx`, `src/app/(personal)/_piso/acciones-entrega-jefe.ts`;
- e2e: `e2e/recien-ingresado-y-guardia.spec.ts`;
- capturas: `docs/capturas/u5-recien-ingresado-y-guardia/` (390 y 1280).

## Qué había

- **Un estado «recién ingresado»**: la base lo guarda al ingresar (0137). El censo lo mostraba como
  «Recién ingresado» las primeras 12 h y luego como «Completar protocolo» (0420,
  `recien_ingresado_horas`). No había ninguna marca que conviviera con el estado.
- **Contadores del censo**: «Cirugías ayer» ya contaba el día de guardia anterior (el día 5 reporta
  el 4). «Ingresos» contaba los del día de guardia en curso.
- **«Cómo va la guardia»** (Resumen de piso) contaba desde las 07:00 del día y se reiniciaba a esa
  hora, se hubiera entregado o no.
- **Entrega de guardia**: una por relevo (0219). Se cerraba de las 05:00 del día del corte a la
  «hora de corte» del jefe (09:00 de fábrica; opciones 08, 09, 10, 12 o 19 «Todo el relevo»).
  Pasada esa hora contaba como «No se entregó» (0222), y eso solo lo veían el jefe y la guardia que
  la debía. Solo la cerraba la guardia que entrega (`entregas_guardia_cierra_la_guardia`, 0187).
- **Prioritarios del jefe** (0380): siempre sobre un paciente.

## Qué se hizo, en palabras simples

### A. La marca «Recién ingresado»

- Una sola regla: dura desde el ingreso hasta las 07:00 del día de guardia **siguiente** al de su
  ingreso, en la zona de la unidad.
  - En TS: `esRecienIngresado` y `recienIngresadoHasta` (`corte-guardia.ts`).
  - En SQL, su gemela recibe el servicio: `app.recien_ingresado_hasta(servicio, ingreso)`, con
    `app.dia_de_guardia_de` y `app.inicio_de_guardia` (0580).
  - Pruebas con relojes 06:59, 07:00, 07:01, 16:59, 03:00 y +1/+2 días. Ejemplo de Ángel: ingresa
    el 4 a las 17:00 y la marca se va el 6 a las 07:00.
- Es una **marca**, no un estado. Se ve como una pastilla con contorno cian y el ícono de persona
  con «+», junto al estado real, en estos lugares:
  - el censo (tabla y teléfono);
  - la ficha;
  - la tarjeta del pase;
  - el censo impreso, como «Recién ingresado.» al inicio de la celda de pendientes.
- Cuentan todas las vías: reingresos y «de otro servicio» incluidos.
- **Reconciliación:** el estado guardado `recien_ingresado` se muestra ahora siempre como
  «Completar protocolo», que es lo que es. «Recién ingresado» solo es la marca. Así no hay dos
  «Recién ingresado» con reglas distintas.
  - La regla de 12 h deja de usarse; su configuración no se borra. Ver preguntas abiertas.
  - El filtro por estado ya no ofrece «Recién ingresados» aparte: cuentan en «Completar
    protocolo».

### B. «Ingresos nuevos» a la vista

- En Resumen de piso (`/hoy`), arriba, sin desplegar nada, aparece la tarjeta **Ingresos nuevos**:
  «Guardia del jueves 3 · los entrega la Guardia X». Muestra cinco cifras:
  - ingresos nuevos;
  - con pendientes;
  - esperan cama;
  - de alta;
  - no se han ido.
- Cada cifra abre su lista con un toque. La lista trae cama, paciente, diagnóstico, hora y vía, lo
  que trae y lo que le falta.
- «De alta» y «no se han ido» salen de los mismos datos de «Salidas», sin duplicar.
- Los ingresos son los del **día de guardia anterior** y salen de la base:
  `app.guardia_anterior_del_piso()` (0580), dentro de `hoy_en_el_piso`.
- En el tablero del jefe aparece la misma tarjeta. En lugar de listas, lleva a Resumen de piso.
- «Cómo va la guardia» sigue con los «ingresos que van» de la guardia en curso.
- **Barra de contadores:** «Ingresos» ahora cuenta el día de guardia anterior, como las cirugías.
  - En pantalla se lee «Ingresos ayer».
  - En el impreso sigue «Ingresos», junto a «Cirugías».
  - `contadores.test.ts` no cambió.

### C. «Cómo va la guardia» se reinicia con la entrega

- **La regla de Ángel (5 dic):** «si los residentes de una guardia no entregan, permanezca en rojo
  en todas las aplicaciones de todos los usuarios … Cuando por fin los de la guardia A se dignen a
  entregar, entonces aparece la pantalla de la guardia B.»
- De las 07:00 del día del corte hasta que se entrega, la guardia está **atrasada**, todo el día y
  toda la noche, hasta las 07:00 del día siguiente. El cuadro muestra la guardia pasada
  (congelada) con la nota roja «No se ha entregado la guardia A · entregar guardia para
  actualizar».
  - La nota la ven todos los roles, en Resumen de piso (plegado y abierto) y en el tablero del jefe.
  - La nota dice lo que ya lleva la guardia de hoy, que acumula por debajo.
  - Quien puede cerrarla tiene ahí mismo el botón «Entregar guardia».
- **Entrega tardía (0592).** La hora de corte vuelve a las 09:00 de fábrica, con sus opciones de
  siempre (08, 09, 10, 12 o todo el relevo), y ahora solo dice hasta cuándo es «a tiempo».
  - Pasada, la guardia A todavía entrega, hasta las 07:00 siguientes. La nota y la entrega lo
    dicen («Ya pasó la hora de corte: se entrega como tardía»; «Entrega tardía: la hora de corte
    era las 09:00»).
  - Queda `entregas_guardia.tarde = true`. Cuenta en «Entregas no hechas», marcada como tardía
    («Guardia A 2 (1 tardía)»).
- **La guardia que se debe manda todo el tramo**, también de 19:00 a 07:00:
  `app.relevo_que_se_debe` y `app.relevo_para` (0592). La entrega de los residentes, «Dar por
  entregada» y «Pedir que la entreguen» apuntan a la A.
  - Desde las 05:00 del día siguiente, la B ya puede entregar su propio relevo a la C: la A no la
    bloquea.
- **A las 07:00 del día siguiente** la A queda «no entregada» (cuenta en el historial) y el cuadro
  pasa a la B. Nunca hay dos guardias atrasadas.
- Al entregarse (a tiempo o tarde), el cuadro pasa a la guardia nueva con lo acumulado desde las
  07:00.
- **El jefe la da por entregada** con un toque, a cualquier hora del tramo:
  `app.fn_dar_por_entregada` (0581, 0592).
  - Queda una entrega con `cierre = 'jefe'`, auditada, sin quien recibe.
  - La regla de los residentes no se debilitó: la restricción solo suma el caso del jefe.
  - En el historial se lee «La dio por entregada el jefe».
  - Para la cuenta de «no entregadas» (0222), cuenta como no entregada por la guardia.
- **El jefe pide la entrega** con un toque: `app.fn_pedir_entrega` (0582, 0592).
  - El texto propuesto es «Entregar la guardia · la pidió el jefe» y se puede editar antes de
    mandar (hasta 140 caracteres).
  - Les sale a todos los residentes en la franja roja de prioritarios, con «Entregar».
  - Se quita solo cuando la guardia se entrega, cuando el jefe la da por entregada o cuando pasan
    las 07:00 siguientes.
- **Servicio sin residentes en la guardia:** no hay nota roja ni se reclama a nadie.
  - Sale una nota gris, «Guardia sin entregar · la cierra el jefe», y el jefe la cierra con el
    mismo toque.
  - La base lo distingue con `app.relevo_con_residentes`. `fn_pedir_entrega` no deja pedirla ahí.
- Quién entrega no cambió.

## Decisiones (declaradas)

1. **Cómo se ancla el pedido de entrega.** Los prioritarios del jefe son por paciente y este no
   tiene paciente.
   - Va en su propia tabla, `public.entregas_pedidas` (0582). Tiene `unidad_id` y `servicio_id`,
     una fila por relevo, es inmutable, tiene RLS forzado y auditoría.
   - Se lee por el **mismo camino** que los prioritarios: `app.prioritarios_en` devuelve
     `entrega_pedida`, `prioritarios_version` cambia con él y la franja lo pinta.
   - No necesita «cerrarse»: deja de leerse en cuanto hay entrega del relevo o pasa la hora de
     corte. Así no hace falta ninguna tarea programada.
2. **Hora de corte: de vuelta a 09:00** (Ángel, 5 dic). La primera versión la subía a 19:00 para
   cerrar la guardia sola a esa hora; eso quedó descartado. Ahora la hora de corte solo marca «a
   tiempo» y la guardia se debe hasta las 07:00 siguientes (punto C).
3. **«Recién ingresado» como estado visible desaparece**: queda solo la marca (punto A).
4. **«Ingresos» de la barra = día anterior** (punto B).
5. La nota de la guardia atrasada es para todos, con la letra de la guardia. Pasadas las 07:00
   siguientes, la de ayer ya no sale en el tablero como «No se entregó»: queda en la cuenta del mes
   de «Entregas no hechas» y el tablero pasa a la guardia que se debe ahora.
6. **Dónde se ve la nota sin desplegar.** En Resumen de piso, el título de «Cómo va la guardia» se
   pone en rojo con «No se ha entregado la guardia X» aunque la sección esté plegada; al abrirla
   está la nota completa con «Entregar guardia». En el tablero del jefe sale en «Solo tú lo
   resuelves» («Guardia sin entregar»); un toque la abre con «Dar por entregada» y «Pedir que la
   entreguen». Con la guardia pasada a la vista, la línea plegada ya no dice «sin cirugías hoy» (no
   es de hoy), y así cabe la línea del pase del jefe.
7. **La deuda vale para todos los servicios**, también los que nunca han entregado (como en 0581).
   Así, en un servicio nuevo, la nota roja sale desde el primer día.
8. **`app.guardia_en` con un instante explícito** sigue con la regla de siempre (cambia a las
   19:00). Sin instante (lo de ahora, lo que ven las pantallas) usa `app.relevo_para`. Así no
   cambian las consultas históricas.
9. **Una entrega tardía hecha después de las 19:00** se sigue viendo (y se puede dar «Recibido»)
   hasta las 05:00. El acuse se acepta hasta las 07:00 siguientes.
10. **El jefe que la da por entregada tarde** deja `tarde = false`: ya cuenta como no hecha por
    `cierre = 'jefe'`. Ver preguntas abiertas.
11. **`fn_pedir_entrega` sin nada que se deba** responde «La guardia ya se entregó».

## Deuda encontrada (sin tocar)

**El día de guardia con `app.fecha_merida(app.guardia_desde())`.** Se usa como día de guardia en
lugar de `app.dia_de_guardia(now())`, que es lo correcto, en:
- `supabase/migrations/0142_pendientes_antiguos_lectura.sql`, líneas 262, 268 y 310;
- `supabase/migrations/0173_residentes_lecturas_y_altas.sql`, líneas 189 y 190;
- `supabase/migrations/0230_censo_en_un_paso.sql`, línea 567.

El arreglo sería una migración nueva que use `app.dia_de_guardia(now())` (o la versión que recibe
el servicio).

En una unidad lejos de Mérida, `hoy_en_el_piso.guardia.fecha` puede dar otro día que
`app.dia_de_guardia`. Lo nuevo de u5 usa la zona de la unidad. La 580 compara contra
`app.dia_de_guardia`.

**`ZONA_HORARIA = "America/Merida"`** en `src/lib/dominio/fechas.ts`, línea 2. La importan seis
archivos de `src/` (entre ellos `src/lib/dominio/corte-guardia.ts` y
`src/componentes/censo/ingreso/EmbudoIngreso.tsx`; los demás son pruebas). Las pantallas formatean las horas en esa zona. Por eso en las capturas, cuya
unidad de prueba está en otra zona para no depender de la hora real, la entrega dice «hasta las
21:00» en vez de 19:00. Con unidades en Mérida no se nota.

## Preguntas abiertas

- La regla de 12 h del 3 de diciembre («recién ingresado» → «completar protocolo») se retiró en
  favor de la marca. ¿De acuerdo?
- En un servicio sin residentes el cuadro se queda en la guardia pasada (nota gris) hasta que el
  jefe la cierra o hasta las 07:00 siguientes. ¿Está bien?
- Si el jefe da por entregada una guardia ya pasada la hora de corte, cuenta como «la cerró el
  jefe», no además como «tardía». ¿Está bien?
- En un servicio que nunca ha entregado, la nota roja sale desde el primer día (la cuenta de «no
  hechas» empieza con su primera entrega). ¿Está bien?
- El membrete del censo impreso sigue diciendo «Ingresos» (con el conteo del día anterior, igual
  que «Cirugías»). ¿Se cambia a «Ingresos ayer»?
- El pie de commit: el encargo pedía «Claude Fable 5.2»; la sesión pide «Claude Opus 5.5». Se usó
  el de la sesión.

## Verificación real

Con una pila de Supabase propia (`gd-u5-guardia`, puertos 5998x) y un Postgres propio para
`bd-local.sh` (`BD_LOCAL=u5_base`). Todo lo de abajo se corrió con la decisión del 5 dic ya hecha
(0592), después de mezclar `origin/foundation` (trae u4: 0590 y 0591) y con `npm ci`.

- **Numeración:** la migración nueva es `0592_entrega_tardia_y_guardia_que_se_debe.sql` (staging
  ya tiene 0590 y 0591; `db push` no acepta números menores). Su prueba es
  `supabase/tests/592_entrega_tardia.sql`. No toca funciones de 0590 ni 0591. 0580–0582 no se
  editaron.
- `npm run lint`, `npm run tipos`, `npm run formato:verificar`: limpios.
- `npm run pruebas` (vitest): 121 archivos, 1347 pruebas en verde.
- `npm run build`: bien.
- `BASE_REF=origin/develop npm run verificar`: migraciones en orden, frontera, secretos y
  aislamiento (sin `America/Merida` nuevos ni caché compartida) en verde.
- `npm run bd:todo`: 113 pruebas SQL y de concurrencia en verde, con la nueva
  `592_entrega_tardia.sql`. Siembra seis unidades a distintas horas locales (10, 20, 06, 08, 23 y
  06) y prueba:
  - a las 10:xx y 20:xx sigue debiéndose, se entrega como tardía y cuenta como tardía;
  - a las 06:xx la B entrega su propio relevo aunque la A deba, y luego la A entrega tarde la suya;
  - a las 08:xx la de ayer quedó no entregada y la vieja guardia ya no puede cerrarla;
  - el jefe pide la entrega y la da por entregada a las 23:xx y a las 06:xx;
  - las vecinas no ven ni tocan nada.
  La 580 prueba además, con fechas fijas, 06:59, 07:01, 19:01 y el día siguiente a las 06:59 y
  07:01.
- Pruebas SQL «a cualquier hora» (186, 219, 330, 331): de 05:00 a 07:00 la guardia que recibió ya
  entrega la suya; esa franja vive en `app.abre_el_relevo_siguiente` y estas pruebas la fijan
  dentro de su transacción, igual que ya hacían con `app.inicio_entrega`. La 592 prueba la de
  verdad. La 093 lee el periodo antes de entregar.
- `src/tipos/bd.ts` regenerado desde la pila (agrega `tarde`, `tardias` y las funciones nuevas).
- `scripts/probar-demo.sh`: en verde.
- `scripts/bd-reloj.sh` a las 07:02, 09:01, 18:59, 19:01, 23:55 y 06:59 (en paralelo): las seis en
  verde. La primera corrida falló a las 06:59 (093, 186, 219, 330, 331, por la franja de 05:00 a
  07:00); se corrigió como dice el punto anterior.
- e2e completa (`--trace off`, 2 trabajadores): **436 pasaron, 3 fallaron**, 130 omitidas (las de
  capturas). Las tres se corrigieron y se volvieron a correr:
  - `navegacion-bloques` (tablero vacío): ahora siempre hay una guardia que se debe; la prueba
    siembra la entrega a tiempo de su residente.
  - `recien-ingresado-y-guardia`, jefe a las 23:xx: el aviso «La diste por entregada» se va en
    cuanto la nota desaparece; se espera el cierre en la base.
  - `recien-ingresado-y-guardia`, 20:xx: la hora de corte se pinta en la zona de fábrica (ver la
    deuda), así que la prueba acepta cualquier HH:MM.
- Specs en modo CI (`CI=1`, `next start` sobre el build, 2 trabajadores):
  `recien-ingresado-y-guardia`, `navegacion-bloques`, `pase-de-visita`, `modo-pendientes`,
  `entrega-correcciones`, `residentes-guardias`, `entrega-clinica`, `defectos-piso` y
  `estados-automaticos`: 67 de 68 en la primera corrida; la que faltaba (`navegacion-bloques`) pasó
  sola después del arreglo (6 de 6), y `recien-ingresado-y-guardia` con capturas, 6 de 6.
- e2e nuevas, sin depender de la hora real (la unidad se pone en una zona fija):
  - 20:xx: la nota sigue roja con «Ya pasó la hora de corte: se entrega como tardía»; un toque en
    la nota y otro en «Entregar guardia»; queda `tarde`, la nota se va y cuenta como tardía;
  - 06:xx sigue roja y se puede entregar; a las 08:xx la que se debe es la del día siguiente;
  - el jefe pide y da por entregada a las 12:xx y a las 23:xx;
  - el acceso a la entrega se ve de 05:00 a las 07:00 siguientes, también pasado el corte.
- Capturas a 390 y 1280 en `docs/capturas/u5-recien-ingresado-y-guardia/`, rehechas, más tres
  nuevas: `390-10-guardia-a-las-20-sigue-roja`, `390-11-entrega-tardia` y
  `1280-12-guardia-a-las-06-sigue-roja`.
