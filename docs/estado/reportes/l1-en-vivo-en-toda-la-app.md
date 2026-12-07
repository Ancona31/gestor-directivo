# l1 · En vivo en toda la app del piso

Rama local `l1-en-vivo-en-toda-la-app`, sale de `origin/foundation`. Sin push ni PR. Migración
`0690`. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS. No se tocó VPO
(`resultado.ts`) ni «Censos anteriores».

**Origen:** `docs/especificacion/origen/tiempo-real-pase.md`, sección nueva «Etapa 3: en vivo en
toda la app» con la cita de Ángel: «La función de en tiempo real… la íbamos a aplicar para toda la
app».

## Qué se hizo

Lo que en u4 era solo del pase de visita ahora vale para todas las pantallas del piso. Si alguien
del mismo servicio cambia algo, la pantalla se pone al día sola. Se usa la misma maquinaria:
- una sola conexión por pestaña (`suscribirEnVivo`);
- broadcast privado por servicio, solo con ids;
- la huella `app.en_vivo_version()` como respaldo cuando no hay canal;
- el aviso `SinConexionEnVivo`.

### Base de datos (0690)

- **`app.en_vivo_enviar(servicio, estancia)`**
  - Es el cuerpo que antes vivía en `app.en_vivo_avisar`: deduplica por transacción, servicio y
    paciente, y manda.
  - Ningún rol puede llamarla.
  - `en_vivo_avisar()` la llama. El argumento `'-'` indica que la tabla no es de un paciente y
    manda `estancia = null`, que significa «refresca todo».
- **Disparadores nuevos en 23 tablas de estancia:** resultados y agregados, envíos, aplazamientos,
  cambios de serie, adjuntos, baterías de laboratorio, estados, egresos deshechos, salidas,
  cambios de servicio, cirugías y su preparación, programar (eventos y detenciones), excepciones
  de protocolo, formatos emitidos, «vigilar» de la entrega y valoraciones (pedidos, vueltas,
  pelotas, decisiones).
- **Disparadores sin estancia en 7 tablas:** camas, configuración del servicio, entregas de
  guardia, acuses, entregas pedidas, asignaciones de guardia y «no se pudo» de prioridad.
- **`pacientes`:** nombre, NSS y lo demás avisan por cada estancia viva del paciente en su
  servicio (`app.en_vivo_avisar_paciente`). Si no tiene estancia, no avisa; así el ingreso no
  manda un aviso de más.
- **Total:** 49 disparadores `en_vivo`.
- **`app.en_vivo_version()` reescrita:** suma a la huella de 0590 las tablas nuevas. Para cada
  una usa `count(*)` + `max(xmin)` sobre las estancias vivas del servicio, así que también detecta
  ediciones y no solo inserciones.
- **Sin disparador, a propósito:**
  - `pendientera_presencias`: late cada 8 s y haría ruido;
  - `pendientes_vistos`, `vistas_de_censo` y `preferencias_apariencia`: son de cada persona y no
    cambian lo que ven los demás.
- **Lo que va por el canal:** solo `{estancia, por}` (ids), nunca datos del paciente. El tema es
  `en-vivo:<servicio>` y RLS en `realtime.messages` deja leer solo el tema propio. Ni
  `postgres_changes` ni tablas publicadas.

### Cliente

- **`crearAplicador`** (`src/lib/en-vivo/aplicador.ts`)
  - Junta las ráfagas (400 ms, tope 1.5 s, como en u4) y solo aplica cuando la pestaña está
    visible y es «momento seguro».
  - Si no es momento, reintenta cada segundo y además al soltar la ocupación, al volver la
    pestaña, al cerrar un diálogo y al salir de un campo.
  - Con la pestaña oculta no refresca. Al volver, se pone al día una sola vez.
- **Momento seguro en vivo** (`OPCIONES_EN_VIVO` en `momento-seguro.ts`)
  - No refresca con un diálogo u hoja abiertos, ni con un envío en curso.
  - El inspector lateral no cuenta como diálogo: es donde se ve la ficha y debe ponerse al día.
  - Un texto escrito solo detiene mientras se escribe: con el campo enfocado o hasta 3 s después
    de la última tecla. Antes, un borrador olvidado congelaba la pantalla para siempre.
- **`router.refresh()`** corre dentro de una transición: React conserva texto, foco, scroll y
  secciones abiertas, y no hay saltos.
- **Versiones por paciente** (`useVersionEnVivo(estancia)`): las secciones de la ficha que se
  cargan desde el cliente vuelven a leer solo si el aviso era de su paciente o era general:
  historial de pendientes, evolución de fotos, fotos de pendientes, laboratorios por batería,
  adjuntos y registro de cambios.
- **`ProveedorEnVivo`**
  - Se monta una vez en `MarcoPiso` (prop `enVivo`) y en el Tablero del jefe.
  - El pase lo usa en modo «directo», como en u4: aplica aunque haya una hoja abierta.
  - El aviso «Sin conexión en vivo» flota abajo al centro (sobre la barra de pestañas en
    teléfono) y no empuja nada.

## Pantallas cubiertas

| Pantalla | Cómo |
| --- | --- |
| Censo: tabla (jefe e iPad) y lista (teléfono), con la vista previa | `MarcoPiso enVivo` |
| Ficha (inspector y hoja), todas las secciones | refresco del servidor más versiones por paciente |
| Pase de visita | igual que en u4, ahora con el proveedor compartido |
| Modo pendientes (propuesta y lista) | `MarcoPiso enVivo` |
| Pendientes de hoy | `MarcoPiso enVivo` en `/pendientes` y `/hoy` |
| Pendientes más antiguos (`/hoy/pendientes`) | `MarcoPiso enVivo` |
| Resumen del piso (`/hoy`) | `MarcoPiso enVivo` |
| Tablero del jefe (`/jefatura`) | `ProveedorEnVivo` |

## Pantallas no cubiertas y por qué

- **Tarjetas y tablero de camas:** ya no existen (se quitaron el 1 dic). Si regresan, quedan
  dentro de `MarcoPiso` y se ponen al día solas.
- **Reporte del piso y vistas previas de impresión:** son una foto de un momento, para imprimir
  o mandar. Si cambiaran solos mientras se leen, el papel ya no coincidiría con lo que se revisó.
- **Entrega de guardia:** tiene su propio flujo de firma y acuse. Un cambio a media firma
  confundiría. Sus tablas sí avisan, así que el censo y el resumen sí se enteran.
- **Entregas anteriores, embudos y «Más»:** son historia o ajustes, no datos vivos del censo.

## Decisiones del escritor (para que Ángel las confirme)

1. **El pase sigue «directo»:** aplica aunque haya una hoja abierta, como en u4. El resto de la
   app es «cuidadoso».
2. **El inspector no cuenta como diálogo:** si contara, la ficha abierta en el inspector nunca se
   pondría al día.
3. **Un texto escrito solo detiene mientras se escribe:** campo enfocado o 3 s desde la última
   tecla. Con una hoja abierta no se mueve nada, escriba o no.
4. **El modo pendientes conserva su latido de 8 s** de presencia (quién está en la pendientera).
   Ese latido no avisa por el canal.
5. **Pacientes:** un cambio en `pacientes` avisa por cada estancia viva o egresada hace menos de
   un día. Así se refresca solo su ficha.
6. **Configuración, camas, guardia y entregas avisan «todo»** (`estancia = null`): no son de un
   paciente y cambian lo que se ve en todas las fichas.
7. **El aviso sin conexión flota** en vez de ocupar un renglón en cada pantalla: así no empuja el
   contenido.
8. **Trailer de los commits:** se usó el que pidió la tarea.

## Verificación

| Comando | Resultado |
| --- | --- |
| `npm run lint` | 0 errores |
| `npm run tipos` | limpio |
| `npm run formato:verificar` | limpio |
| `npm run pruebas` | 141 archivos, 1548 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | en verde (solo avisos de huecos) |
| `npm run build` | en verde |
| `npm run tipos:bd:verificar` | al día |
| `BD_LOCAL=gd_l1 npm run bd:todo` | en verde (132 ✓, incluye 590, 690 y 999) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | ✓ 07:02, ✓ 23:55 |
| `scripts/probar-vaciar.sh` | en verde |
| E2E nuevas (`en-vivo-en-toda-la-app.spec.ts`) | 8 de 8 |
| `pase-en-vivo.spec.ts` (u4) | 3 de 3 |
| E2E completa (`--trace off`, 3 workers) | 521 pasaron, 1 falló (ajena e intermitente), 137 se saltaron |

### La E2E completa y lo que se corrigió

- **Primera corrida:** 517 pasaron y 5 fallaron. Repetí cada falla sola 3 veces y comparé con
  una compilación de la rama base (`0c6e709`).
  - `pase-de-visita.spec.ts:323` era mía. Con l1 falló 3 de 3; en la base pasó 3 de 3.
    - **Causa:** soltar el foco o cerrar una hoja adelantaba lo que la ráfaga todavía juntaba.
      El pase pedía datos dos veces seguidas mientras la tarjeta cambiaba la dirección
      (`?paciente=`), y Next recargaba la página entera: se perdía la hoja «Agregar pendiente».
    - **Arreglo:** el aplicador distingue «anotado» de «ya intentado y esperando»
      (`esperando()`). Solo lo que espera se reintenta al soltar el foco, cerrar una hoja o
      volver a la pestaña. Hay una prueba unitaria nueva.
    - Después del arreglo pasó 3 de 3, y su archivo junto con el pase en vivo, el modo
      pendientes y lo nuevo pasó 27 de 27.
  - Las otras cuatro pasaron solas 3 de 3 y no son mías:
    - `antiguedad-alerta.spec.ts:136`, «el elemento no hidrató»;
    - `modo-pendientes.spec.ts:214`: lee la base sin esperar después de «Empezar», porque el
      título «Lo mío, en curso» siempre está;
    - `barra-pegada-abajo.spec.ts:159` (chromium y webkit): 6 de 6 sola y también 6 de 6 en la
      base. Falla con carga, cuando la navegación devuelve el scroll arriba justo después de
      medir.
- **Segunda corrida completa, con el arreglo:** 521 pasaron y 1 falló:
  `pendientes-de-hoy.spec.ts:231`, «un toque desde el final del pase», donde la dirección no
  cambió. Repetida sola pasó 3 de 3, y su archivo completo con 3 workers pasó 9 de 9.
- **`npm run supabase:probar`** (no se pide; corrió sobre la base del stack con datos de las e2e)
  falló en 002, 020, 050 y 244, que esperan una base limpia («más de una fila», «29 servicios»).
  `bd:todo` sobre la base propia `gd_l1` pasó entero.

- **Prueba SQL 690** (dos unidades):
  - comprueba la lista exacta de tablas con disparador;
  - comprueba que toda tabla con `estancia_id` avisa y que las excluidas no tienen disparador;
  - comprueba un aviso por cambio de estado y que los avisos solo llevan ids;
  - comprueba que la vecina no recibe nada;
  - comprueba que la huella cambia con lo de 0690 y que la de la vecina no se mueve.
- **E2E nuevas, cada una con dos contextos de navegador:**
  - censo (tabla del jefe y lista del teléfono);
  - ficha (llega lo del propio paciente y no lo del otro);
  - ficha (las lecturas separadas solo se repiten para el paciente que cambió);
  - modo pendientes;
  - Pendientes de hoy;
  - Resumen;
  - «no estorba mientras escribo»: hoja abierta con texto, 3 s sin cambios, texto y foco
    intactos, y al cancelar se pone al día;
  - sin canal: el aviso flota y la huella trae un cambio hecho por psql.
- **Control negativo:** con las versiones por paciente apagadas, la prueba de la ficha falla.
- **Capturas:** `CAPTURAS_L1=1` deja 5 en `docs/capturas/l1-en-vivo-en-toda-la-app/` (censo en
  1440 y 390, hoja abierta sin moverse, después de cerrar y aviso flotante).
