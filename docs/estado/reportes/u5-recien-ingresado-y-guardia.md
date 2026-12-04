# u5 · Recién ingresado, ingresos nuevos y la guardia que se reinicia con la entrega

Rama local `u5-recien-ingresado-y-guardia`, creada desde `origin/foundation`. No hubo push ni PR.
Solo datos ficticios. Nada de Quirófano ni de PHEDS u otros sistemas del IMSS.

**Referencias:**
- origen: `docs/especificacion/origen/recien-ingresado-y-guardia.md` (lo que dijo Ángel el 4-dic,
  lo aceptado, lo que decidió el escritor y lo que no se habló);
- migraciones: `0580_recien_ingresado_e_ingresos_nuevos.sql`,
  `0581_guardia_se_reinicia_con_la_entrega.sql`, `0582_el_jefe_pide_la_entrega.sql`;
- dominio: `src/lib/dominio/corte-guardia.ts` (pruebas en `corte-guardia.test.ts`);
- prueba SQL: `supabase/tests/580_recien_ingresado_y_guardia.sql` (dos unidades más una tercera
  para fechas fijas);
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

- De las 07:00 del día del corte hasta que se entrega, la guardia está **atrasada**. El cuadro
  muestra la guardia pasada (congelada) con la nota roja «No se ha entregado la guardia · entregar
  guardia para actualizar».
  - La nota la ven todos, en Resumen de piso y en el tablero del jefe.
  - La nota dice lo que ya lleva la guardia de hoy, que acumula por debajo.
  - Quien puede cerrarla tiene ahí mismo el botón «Entregar guardia».
- Al entregarse, el cuadro pasa a la guardia nueva con lo acumulado desde las 07:00.
- **El jefe la da por entregada** con un toque: `app.fn_dar_por_entregada` (0581).
  - Queda una entrega con `cierre = 'jefe'`, auditada, sin quien recibe.
  - La regla de los residentes no se debilitó: la restricción solo suma el caso del jefe.
  - En el historial se lee «La dio por entregada el jefe».
  - Para la cuenta de «no entregadas» (0222), cuenta como no entregada por la guardia.
- **El jefe pide la entrega** con un toque: `app.fn_pedir_entrega` (0582).
  - El texto propuesto es «Entregar la guardia · la pidió el jefe» y se puede editar antes de
    mandar (hasta 140 caracteres).
  - Les sale a todos los residentes en la franja roja de prioritarios, con «Entregar».
  - Se quita solo cuando la guardia se entrega, cuando el jefe la da por entregada o cuando pasa la
    hora de corte.
- **Cadena:** la hora de corte de fábrica pasa de 09:00 a **19:00** («Todo el relevo»). A las 19:00
  le toca entregar a la guardia siguiente.
  - La guardia que no entregó se cierra sola como «no se entregó» y queda en el historial.
  - El cuadro pasa a la siguiente: nunca hay dos guardias atrasadas.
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
2. **Hora de corte de fábrica 19:00.** Es la única manera de cumplir a la vez «no se reinicia hasta
   que se entregue» y «nunca dos guardias atrasadas».
   - Afecta a los servicios que no la habían cambiado: su límite pasa de 09:00 a 19:00.
   - Si el jefe eligió otra hora, se respeta.
3. **«Recién ingresado» como estado visible desaparece**: queda solo la marca (punto A).
4. **«Ingresos» de la barra = día anterior** (punto B).
5. La nota de la guardia atrasada es para todos. «No se entregó» (pasada la hora de corte) sigue
   viéndose como antes: el jefe y la guardia que la debía.
6. **Dónde se ve la nota sin desplegar.** En Resumen de piso, el título de «Cómo va la guardia» se
   pone en rojo con «No se ha entregado la guardia X» aunque la sección esté plegada; al abrirla
   está la nota completa con «Entregar guardia». En el tablero del jefe sale en «Solo tú lo
   resuelves» («Guardia sin entregar»); un toque la abre con «Dar por entregada» y «Pedir que la
   entreguen». Con la guardia pasada a la vista, la línea plegada ya no dice «sin cirugías hoy» (no
   es de hoy), y así cabe la línea del pase del jefe.
7. **Encontrado, sin tocar:** `hoy_en_el_piso.guardia.fecha` sale de `app.fecha_merida(...)` desde
   antes de u5. En una unidad lejos de Mérida puede dar otro día que `app.dia_de_guardia`. Lo nuevo
   de u5 usa la zona de la unidad; la prueba 580 compara contra `app.dia_de_guardia`. Las pantallas
   también formatean las horas en la zona de fábrica (por eso en las capturas, cuya unidad de
   prueba está en otra zona para no depender de la hora real, la entrega dice «hasta las 21:00» o
   «22:00» en vez de 19:00). Con unidades en Mérida no se nota.

## Preguntas abiertas

- La regla de 12 h del 3 de diciembre («recién ingresado» → «completar protocolo») se retiró en
  favor de la marca. ¿De acuerdo?
- Con una hora de corte más temprana elegida por el jefe (08–12), a esa hora la guardia queda «no
  entregada» y el cuadro pasa a la nueva sin nota. ¿Se deja así, o se quitan esas opciones?
- En un servicio sin residentes el cuadro se queda en la guardia pasada hasta que el jefe la cierra
  (o hasta las 19:00). ¿Está bien?
- El membrete del censo impreso sigue diciendo «Ingresos» (con el conteo del día anterior, igual
  que «Cirugías»). ¿Se cambia a «Ingresos ayer»?
- El pie de commit: el encargo pedía «Claude Fable 5.2»; la sesión pide «Claude Opus 5.5». Se usó
  el de la sesión.

## Verificación real

Con una pila de Supabase propia (`gd-u5-guardia`, puertos 5998x) y un Postgres propio para
`bd-local.sh` (`BD_LOCAL=u5_base`). Lo de abajo se corrió **después** de mezclar
`origin/foundation` (u1, u2 y u3 integrados; el único choque fue el README de origen):

- `npm ci`: al empezar la rama (la mezcla no cambió `package.json` ni el lock).
- `npm run lint`, `npm run tipos` (`tsc --noEmit`), `npm run formato:verificar`: limpios.
- `npm run pruebas` (vitest): 118 archivos, 1329 pruebas, todas en verde (incluye
  `corte-guardia.test.ts`, con relojes 06:59, 07:00, 07:01, 16:59, 03:00 y +1/+2 días).
- `npm run build`: bien.
- `BASE_REF=origin/develop npm run verificar`: migraciones en orden, frontera, secretos y
  aislamiento (sin `America/Merida` nuevos ni caché compartida) en verde.
- `bd-local.sh todo` (lo de `npm run bd:todo`): 109 pruebas SQL y de concurrencia en verde, con la
  nueva `580_recien_ingresado_y_guardia.sql` (tres unidades: la vecina no ve ni toca nada).
- `src/tipos/bd.ts` regenerado desde la pila: idéntico a lo versionado.
- `scripts/probar-demo.sh`: en verde. No se tocó la siembra de la demo (no hizo falta la corrida
  16).
- `scripts/bd-reloj.sh` a las 07:02, 23:55, 06:59, 07:01, 18:59 y 19:01: las seis en verde.
  - Antes de la mezcla, 23:55, 18:59 y 19:01 fallaron en la 580, por comparar contra
    `guardia.fecha` (ver la decisión 7). Se corrigió la prueba y las seis pasaron antes y después de
    mezclar.
- e2e completa (`--trace off`, 2 trabajadores): **432 pasaron, 0 fallaron**, 130 omitidas (las
  de capturas, que solo corren con su variable). La primera corrida, antes de la mezcla, tuvo 6
  fallas, todas corregidas:
  - `censo-mis-pacientes`: «Ingresos ayer» ahora también en la barra oculta del escritorio; se
    cuenta solo lo visible.
  - `navegacion-bloques`: el tablero vacío dependía de la hora real. Ahora la prueba pone la unidad
    a las 03:00 locales con `horaLocalDelServicio`, un apoyo nuevo en `e2e/apoyo/supabase.ts`.
  - `secciones-plegadas` (390 y 1280): la nota roja no llevaba `data-rojo`.
  - `pase-de-visita` (jefe): la línea del pase no cabía con la guardia pasada (decisión 6).
  - `campos-fecha-hora` (WebKit, plegable 720, oscuro): falló una vez y pasó en la segunda corrida
    completa sin cambios. Es ajena a u5.
- Specs nuevas y tocadas en modo CI (`CI=1`, `next start` sobre el build, 2 trabajadores):
  `recien-ingresado-y-guardia`, `estados-automaticos` y `navegacion-bloques`, 15 de 15 en verde.
- Capturas a 390 y 1280 en `docs/capturas/u5-recien-ingresado-y-guardia/`, revisadas una por una:
  - Resumen de piso con «Ingresos nuevos» y el título en rojo;
  - el cuadro abierto con la nota;
  - la lista de ingresos nuevos;
  - la marca en el censo;
  - el tablero del jefe con la nota, «Pedir que la entreguen» y ya entregada;
  - la franja del residente con el pedido del jefe.
- e2e sin depender de la hora real: cada prueba nueva pone su unidad en una zona fija donde son las
  12:xx (o las 03:00), en lugar de mover el reloj.
