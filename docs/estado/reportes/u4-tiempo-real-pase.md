# u4 · Pase de visita en vivo y candado contra el doble trabajo

Rama `u4-tiempo-real-pase` (desde `foundation`). Origen y puntos: `docs/especificacion/origen/tiempo-real-pase.md`.

## Qué se hizo

Ángel, 4 dic: «Mientras el jefe marca pendientes, a los demás no les aparece … Tendría que actualizarse solo en todos los dispositivos que estén viendo esa pantalla … Inclusive pueden seleccionar “yo voy por ese pendiente” cuando el jefe ya lo cerró».

Son dos piezas independientes.

1. **El pase de visita se pone al día solo** (etapa 1: solo `/hoy/pase`, teléfono y computadora).
   - Lo que otra persona del mismo servicio agrega, cierra, asigna o avanza aparece en los demás aparatos en 1–2 s (en la prueba, menos de 5 s).
   - Nadie cambia de paciente: tras datos frescos se sigue al mismo paciente por su id, aunque entren o salgan otros de la lista. La tarjeta «Fin» sigue siendo el final.
   - El carril del teléfono ya no se recoloca con cada lectura fresca. Se recoloca solo si cambió quién está en él, y nunca con el dedo encima. Respeta el arreglo de t5 (`indiceRef`).
   - No se cierran la ficha, las hojas («¿Quedó hecho?», asignar, cierre) ni los embudos, y no se pierde lo escrito: la lectura fresca es un `router.refresh` en transición, sin desmontar nada.
   - La lista congelada de «Faltan de ver» se respeta: un paciente nuevo no se mete en ella.
   - El renglón que agregó o cambió otra persona se tiñe de acento un instante (1.8 s, solo color, sin desplazamiento). En la computadora también se tiñe la cama en la lista. Con movimiento reducido el tinte queda quieto mientras dura.
   - «Sin conexión en vivo»: punto naranja y texto gris, discreto. Sale solo tras 5 s sin canal: en el teléfono bajo la tira, en la computadora junto a «faltan N de ver».
   - El gancho es reutilizable: `useEnVivo({ yo })` en `src/app/(personal)/_piso/useEnVivo.ts`. No está conectado a modo pendientes ni a Pendientes de hoy (eso es la etapa 2).

2. **Candado contra el doble trabajo, en todos los caminos** (no depende del tiempo real).
   - Cerrar (Hecho, No aplica, cierre del segundo tiempo, «Otro», «Ya están» de labs), solicitar o imprimir la solicitud (avanzar al segundo tiempo), asignar, anular, tomar o marcar un prioritario y capturar la VPO o VPA de un pendiente: si otra persona (o el sistema) ya lo hizo, la base lo rechaza diciendo quién y cuándo:
     - «Ya lo cerró Dra. Cámara · hace 2 min»
     - «Ya lo cerró R4 Chan · hace un momento»
     - «Ya la imprimió R2 Tun · …»
     - «Ya la entregó …»
     - «Ya lo anuló …»
     - «Ya se cerró · hace 5 min» (lo cerró el sistema)
   - Si dos cierran a la vez, uno gana y el otro recibe ese rechazo. Bajo el candado de la fila, sin abrazos mortales (probado con 8 cierres simultáneos).
   - El doble toque de la misma persona, aunque sea desde otro aparato suyo, sigue siendo idempotente: devuelve lo que ya estaba, sin filas ni auditoría doble.
   - En la pantalla es un aviso amable, no un error rojo:
     - Ícono de personas, tono de acento, «Ya está al día».
     - La hoja que estaba abierta se cierra.
     - El renglón queda en su estado real: la acción pide datos frescos en la misma respuesta.
     - En modo pendientes la tarea cerrada sale de la tanda y se pasa a la siguiente, por el mismo `piso.resolver`.
   - Antes, `fn_decidir_pendiente` devolvía en silencio lo que otro ya había cerrado: los dos creían haberlo hecho.
   - Antes, `fn_capturar_valoracion` no sabía de qué pendiente venía: dos personas capturaban dos valoraciones. Ahora recibe `p_pendiente` (opcional, desde la hoja de cierre) y lo bloquea.

## Mecanismo y por qué

**Supabase Realtime, broadcast PRIVADO emitido por un disparador de la base (`realtime.send`), no `postgres_changes`.**

| | `postgres_changes` | Broadcast privado por disparador (elegido) |
|---|---|---|
| Qué viaja | La fila completa: nombre, diagnóstico, notas… | Lo que decide la migración: dos ids opacos |
| Qué exige | Publicar las tablas clínicas en `supabase_realtime` | Nada publicado (la prueba 590 verifica que ninguna tabla de `public` está en la publicación) |
| Quién lo oye | Cada suscriptor; filtra RLS por fila, pero el canal es por tabla | Un tema por servicio, `en-vivo:<servicio>`, con RLS en `realtime.messages`: solo quien tiene sesión vigente de ESE servicio (`app.servicio_id()` de su sesión) y ámbito jefe o personal |
| Otra unidad | Depende de RLS en cada tabla publicada | No se puede unir aunque adivine el tema: el join se rechaza (probado en la prueba 590 y visto en el websocket) |
| Emitir desde el navegador | No aplica | Imposible: no hay política de insert para la app (42501) |
| Costo | Realtime evalúa RLS por fila y por suscriptor | Un mensaje por transacción y paciente |

El canal es solo una **señal**: «algo cambió en este paciente de tu servicio». La pantalla vuelve a leer por el camino de siempre (`router.refresh` → componentes de servidor → RLS), así que nada se salta la seguridad de siempre.

Piezas:

- **0590** (`app.en_vivo_avisar`): disparador AFTER por renglón en 16 tablas:
  - pendientes, sus asignaciones, tomas, solicitudes, prioridades y actualizaciones;
  - vistos del pase, estancias, altas iniciadas y diferidas, inicios de protocolo;
  - laboratorios y personalizados, esperas de cama, valoraciones y manejos conjuntos.

  Envía una señal por transacción y paciente. Realtime solo reparte el mensaje cuando la transacción se confirma: una escritura deshecha no avisa. Sin el esquema `realtime` (el Postgres pelado del CI) no hace nada. Un fallo al avisar nunca tumba la escritura.
- **0590**: `app.en_vivo_canal()` da el tema del servicio de la sesión; el cliente nunca elige servicio. `app.en_vivo_version()` da una huella md5 barata del servicio, para el sondeo de respaldo. `app.instalar_en_vivo()` instala la política de `realtime.messages` y es idempotente.
- **0591**: el candado. Son piezas internas más las funciones de pendientes, prioridades y valoración reemplazadas. Todas toman el servicio de la sesión en su primera línea.
- **Navegador** (`src/lib/en-vivo/`):
  - Una sola conexión por pestaña (`suscribirEnVivo`). Se cierra al salir del pase, con un respiro de 1 s para que un remontaje no la tire.
  - Cliente `createClient(url, clave pública, { accessToken })`. Con `accessToken`, supabase-js no arranca su propio manejo de sesión y no compite con el proxy que renueva las cookies.
  - El token y el tema vienen de una acción del servidor (`canalEnVivoAccion`). Es el mismo token de sesión que ya está en las cookies de esa persona. La clave de servicio no se toca.
  - realtime-js pide el token en cada latido; el canal lo renueva 45 s antes de que venza.
  - El token se fija antes de unirse: un canal privado sin token se rechaza.
  - Reconexión con espera creciente de 1 a 30 s, y al instante si vuelve la red (`online`).
- **Ráfagas**: espera 400 ms sin avisos, con tope de 1.5 s desde el primero. Si el jefe marca 10 cosas seguidas, se lee una vez y nadie espera a que termine.
- **Sondeo de respaldo**: mientras no hay canal y la pestaña está a la vista, revisa la huella cada 6 s. Al volver el canal, hace una lectura para lo que se perdió. Además siguen los refrescos de siempre de `ProveedorPiso` (al volver a la pestaña, al enfocar, al volver la red).
- **CSP**: la app no manda `Content-Security-Policy` global. Solo la tiene `/api/identidad/logo` (`default-src 'none'`, una imagen). No hay `connect-src` que bloquee `wss://`. Si un día se agrega una CSP, debe incluir `connect-src 'self' https://<proyecto>.supabase.co wss://<proyecto>.supabase.co`. `verificar-frontera` ya admite `*.supabase.co` (y no aparece ninguna URL literal nueva).

## Qué viaja por el canal

- **Tema:** `en-vivo:<id del servicio>`, un uuid opaco.
- **Evento:** `cambio`.
- **Carga:** `{"estancia": "<uuid del internamiento>", "por": "<uuid de quien lo cambió, o null>"}`. Realtime le agrega su propio `id` de mensaje.
- **Lo que no viaja:** nombres, camas, diagnósticos, textos de pendientes ni ningún dato clínico. La prueba 590 lo comprueba: la carga solo tiene esas dos llaves y ningún texto del paciente.
- **Lectura en el cliente:** el navegador (`leerAviso`) acepta solo uuids. Cualquier otra cosa se toma como «algo cambió».
- **Apikey en la URL del websocket:** es la clave publicable, que ya es pública.

## Pasos manuales (tablero de Supabase), para el orquestador

En el proyecto alojado (staging y producción):

1. **Realtime encendido.** Viene encendido por omisión. Comprobarlo en Dashboard → Realtime.
2. **Tras `db push`, comprobar la política:**

   ```sql
   select policyname from pg_policies where schemaname = 'realtime' and tablename = 'messages';
   ```

   Debe salir `en_vivo_servicio_recibe`. Si no sale (el esquema `realtime` no existía al migrar), correr como postgres `select app.instalar_en_vivo();`. Devuelve `true` si la instaló.
3. **Recomendado, no obligatorio:** Dashboard → Realtime → Settings → desactivar «Allow public access» (solo canales privados). Argus no usa canales públicos. Así nadie puede abrir un canal público en el proyecto con la clave publicable. El canal de Argus ya es privado y no depende de esto.
4. **No hay que publicar ninguna tabla** en `supabase_realtime`. No hacerlo: rompería la razón de elegir broadcast.
5. **Cupo de conexiones simultáneas de Realtime del plan:** una por pestaña con el pase abierto. Con un piso de 50 pacientes y 10–20 personas sobra, pero conviene vigilarlo si se abre a más servicios.

En local y en el CI no hay pasos: `supabase/config.toml` ahora dice `[realtime] enabled = true` (antes estaba apagado). El job e2e del CI usa ese stack. El job de base de datos usa Postgres pelado: el disparador no hace nada y las pruebas 590 y 591 corren con un esquema `realtime` sustituto.

## Cómo puede probarlo Ángel con dos aparatos

1. **Abrir el pase en dos aparatos.** En la computadora, entrar como jefe y abrir **Pase de visita**. En el teléfono, entrar con el enlace de un residente y abrir **Pase de visita**. Los dos en el mismo paciente, por ejemplo la 302.
2. **Agregar desde la computadora.** Con **＋ Pendiente** (o la tecla P), escribir «Revisar herida» y tocar **Agregar**. En el teléfono, en uno o dos segundos aparece el renglón nuevo, teñido de azul un momento, sin moverse de la 302.
3. **Cerrar desde el teléfono.** Tocar **Hecho** en un pendiente. En la computadora se quita solo.
4. **Probar el doble trabajo.** En el teléfono, abrir «¿Quedó hecho?» de un pendiente escrito y dejar la hoja abierta. Desde otro aparato, otra persona lo cierra. En el teléfono la hoja sigue abierta (se ve el renglón irse detrás). Al tocar **Hecho** sale «Ya lo cerró R4 Chan · hace un momento · Ya está al día», sin error rojo.
5. **Probar sin conexión en vivo.** Con el teléfono en modo avión unos segundos y de vuelta, sale «Sin conexión en vivo» y luego se quita solo.
6. **Probar el deslizamiento.** Deslizar el carril del teléfono mientras el otro aparato agrega cosas: la tarjeta no regresa sola ni salta de paciente.

## Límites

- **Teléfono bloqueado o Safari en segundo plano.** iOS suspende el websocket. Al volver, `ProveedorPiso` refresca al ver la pestaña y el canal se reconecta. El «en vivo» es mientras la pantalla está a la vista.
- **Qué renglón se resalta.** La señal no dice qué renglón cambió, solo el paciente. El resalte compara lo que había con lo que llegó en ese paciente: resalta lo nuevo o cambiado. Lo que se fue simplemente desaparece (en la computadora se tiñe la cama).
- **Cambios propios.** Los de la misma persona desde otro aparato suyo se actualizan, pero no se resaltan (es «yo»).
- **Cambio propio con otra persona en el mismo paciente.** Si alguien más tocó ese paciente en los últimos 12 s, un cambio propio también puede resaltarse. Es cosmético.
- **El candado es por pendiente.** No cubre dos personas escribiendo a la vez la misma actualización de estado del paciente. Eso ya tenía su propio control de versión (`conflicto_version`).
- **Etapa 2 sin hacer.** Modo pendientes y Pendientes de hoy no están conectados al canal: siguen con su sondeo de 8 s y los refrescos de siempre. Sí tienen el candado.
- **Modo pendientes sin e2e propio del rechazo.** Que pase a la siguiente tarea tras «Ya lo cerró …» sale del mismo `piso.resolver` y de los datos frescos. Las e2e de modo pendientes siguen en verde, pero ninguna provoca ese rechazo ahí.
- **Sondeo de respaldo cada 6 s.** Sin canal, un cambio puede tardar hasta unos 6 s más la lectura.

## Decisiones

- **[Claude] Señal por transacción y paciente, no por renglón.** «Quitar 3 y agregar 2» en una sola acción es un aviso, y la ráfaga junta las acciones seguidas.
- **[Claude] Disparadores AFTER simples, no diferidos.** Un contador por servicio con disparadores diferidos chocaba con la cadena de la auditoría (abrazos mortales en `concurrencia_censo.sh`). Además, un disparador diferido impedía los `ALTER TABLE` de las pruebas. La huella del sondeo es una lectura (md5 de `max(actualizado_en)` y conteos), sin tabla nueva.
- **[Claude] Idempotencia por persona.** La misma persona desde otro aparato cuenta como «la misma persona»: recibe lo que ya estaba, no un rechazo.
- **[Claude] «Ya están» de laboratorios.** «Hecho» de laboratorios con una solicitud viva es el cierre legítimo, por cualquiera. Ese camino se dejó como estaba; sí se rechaza si ya está cerrado por otro.
- **[Claude] El disparador es `security definer`** (para llamar a `realtime.send`). Toma el servicio de la fila ya escrita, que RLS ya validó, no del cliente. Es la excepción natural de los disparadores a «el servicio de la sesión en la primera línea»; las tres funciones que llama la app sí lo toman de la sesión.
- **[Claude] El gancho vive en `_piso/`**, junto a sus acciones del servidor, y lo de transporte en `src/lib/en-vivo/`. El transporte se puede sustituir: `fijarTransporteEnVivo` en pruebas, o `NEXT_PUBLIC_EN_VIVO=sondeo` para quedarse solo con el sondeo.

## Preguntas abiertas

1. **Etapa 2.** Al conectar modo pendientes, ¿se quita su sondeo de 8 s de `modo_version` (el canal lo cubre y el sondeo queda de respaldo), o se dejan los dos?
2. **Presencia.** ¿Quiere Ángel ver quién está en el mismo paciente («R2 Tun está aquí»)? No se pidió y no se construyó. Cabe en el mismo canal (presence) sin datos clínicos.
3. **Canales públicos.** ¿Desactivar «Allow public access» de Realtime en staging y producción (paso 3)? Lo recomiendo; es decisión del dueño del proyecto.
4. **Pie de los commits.** El encargo pedía «Claude Fable 5.2». Seguí el precedente de u3: el pie de atribución que da el entorno.
5. **Resalte.** Es un tinte de acento de 1.8 s en el renglón. Si Ángel lo quiere más visible (por ejemplo, un punto «nuevo» que dure hasta que se vea), es un cambio chico.

## Archivos

Base de datos

- `supabase/migrations/0590_en_vivo.sql`: disparador de señal, tema, huella y política de `realtime.messages`.
- `supabase/migrations/0591_candado_doble_trabajo.sql`: el candado en todos los caminos.
- `supabase/tests/590_en_vivo.sql`. Siembra dos unidades y cubre:
  - privilegios y los 16 disparadores;
  - que no hay publicación;
  - el tema y la huella por sesión;
  - que la huella de la vecina no cambia;
  - que la carga son solo ids, con un aviso por transacción y paciente;
  - RLS: el propio tema sí; tema falsificado, de la vecina o sin sesión, no; insertar da 42501.
- `supabase/tests/591_candado_doble_trabajo.sql`. Siembra dos unidades y cubre:
  - cada camino: cerrar, no aplica, anular, solicitar, imprimir, asignar, prioritarios y valoración;
  - mismo y distinto usuario;
  - lo cerrado por el sistema;
  - que la vecina recibe «no encontrado» sin nombres;
  - auditoría sin duplicados.
- `supabase/tests/concurrencia_doble_trabajo.sh`. Dos sesiones reales a la vez y dos unidades:
  - 8 cierres simultáneos: 8 ganan, 8 reciben «Ya lo cerró», sin abrazos mortales, un cierre auditado por pendiente;
  - misma persona en dos aparatos: idempotente;
  - solicitud simultánea: una sola solicitud y «Ya la entregó»;
  - la vecina no encuentra nada.
- `supabase/tests/999_guardas_globales.sql`: privilegios de las funciones nuevas y de la firma nueva de `fn_capturar_valoracion`.
- `supabase/config.toml`: `[realtime] enabled = true`.
- `src/tipos/bd.ts`: regenerado.

Aplicación

- `src/lib/en-vivo/` (`tipos.ts`, `rafaga.ts`, `conexion.ts`, `en-vivo.test.ts`).
- `src/app/(personal)/_piso/useEnVivo.ts`, `acciones-en-vivo.ts`, `SinConexionEnVivo.tsx`.
- `src/lib/dominio/pase/en-vivo.ts` (+ prueba): qué resaltar y en qué paciente seguir.
- `src/app/(personal)/hoy/pase/PaseDeVisita.tsx` y `TarjetaPase.tsx`: en vivo, seguir por id, carril sin saltos, resalte e indicador.
- `src/app/globals.css`: `resalte-en-vivo` y su versión con movimiento reducido.
- `src/lib/dominio/censo/ya-hecho.ts` (+ prueba): el aviso corto con quién y cuándo.
- `src/lib/datos/censo/errores.ts`: `ya_hecho`, `ErrorCenso.yaHecho` y `fallaCenso`. `details` en los `llamar()`. `operaciones.ts` agrega `pendiente` en `capturarValoracion`.
- `src/lib/servidor/formatos.ts`: 409 con el aviso si la hoja ya la entregó otra persona.
- Acciones (`_piso/acciones*.ts`, `hoy/pase/acciones.ts`, `pendientes/acciones.ts`): `Resultado.yaHecho` y datos frescos.
- `_piso/contexto.tsx`, `CicloPendiente.tsx`, `MarcarPrioritario.tsx`, `Prioritarios.tsx`: el aviso amable y el cierre de la hoja.
- `e2e/pase-en-vivo.spec.ts`: dos aparatos, el doble trabajo y el respaldo sin canal.

Documentos

- `docs/especificacion/origen/tiempo-real-pase.md` (+ README de la carpeta).
- `docs/capturas/u4-tiempo-real-pase/`.

## Verificación real

Corrió en este contenedor, con mi propio Supabase local (`gd-u4-envivo`, con Realtime) y mi propio Postgres 16 (`gd-u4-pg16`, `BD_LOCAL=gd_u4`).

Antes del merge con `foundation`:

- `npm ci`: hecho.
- `npm run lint`, `npm run tipos` y `npm run formato:verificar`: en verde.
- `npm run pruebas`: 1330 de 1330, con las nuevas de `ya-hecho`, `en-vivo` (ráfaga, una conexión por pestaña, aviso solo con ids), `pase/en-vivo` (qué resaltar, seguir al mismo paciente) y `errorCenso` con `ya_hecho`.
- `npm run build`: en verde.
- `BASE_REF=origin/develop npm run verificar`: migraciones, frontera, secretos y aislamiento, en verde.
- `npm run bd:todo` sobre Postgres 16 pelado: en verde, incluidas `590_en_vivo.sql`, `591_candado_doble_trabajo.sql` y `concurrencia_doble_trabajo.sh`. Las tres siembran dos unidades y comprueban que la vecina no ve ni recibe nada.
- Las mismas pruebas SQL sobre el stack de Supabase con Realtime encendido (`supabase db reset` + `supabase:probar`): 111 en verde. Ahí el disparador sí llama a `realtime.send` y la prueba 590 lee los mensajes reales de `realtime.messages` con RLS. `tipos:bd:verificar`: al día.
- `scripts/probar-demo.sh`: en verde.
- `scripts/bd-reloj.sh "07:02" "23:55"`: las dos horas en verde.
- e2e completo con `--trace off` (3 workers): 431 pasaron, 130 se saltaron (capturas y banderas) y 1 falló, en 17.7 min.
  - La que falló es `modo-pendientes.spec.ts` «dos residentes a la vez». Lee la base sin esperar (`psql` sin `expect.poll`) justo después de ver «Lo mío, en curso», y con el contenedor cargado contó 1 toma en vez de 2.
  - No toca nada de esta rama (`fn_modo_tomar` no cambió). Sola, `--repeat-each=4`: 4 de 4. En modo CI pasó las cuatro veces.
  - La corrida completa reescribió capturas ajenas (m1, m2); las devolví como estaban.
- Modo CI (`CI=1`, build y `next start`, 2 workers) con `pase-en-vivo`, `pase-de-visita`, `modo-pendientes` y `diferir-alta-donadores-protocolo`: 26 de 26, dos veces.
- Websocket revisado con Playwright:
  - El canal privado se une con el token de la sesión.
  - Sin token, Realtime lo rechaza («Unauthorized: You do not have permissions to read from this Channel topic»). Por eso el token se fija antes de unirse.
  - Prueba aparte, no versionada: con el token local de 120 s, el canal sigue vivo a los 200 s y el cambio llega en menos de 5 s.

Después del merge de `origin/foundation` (u5: 0580–0582). Hubo dos conflictos:

- README de `origen/`: se quedaron las dos líneas.
- `src/tipos/bd.ts`: regenerado sobre todas las migraciones.

Se repitió:

- `npm ci`, `lint`, `tipos`, `formato:verificar` y `verificar`: en verde.
- `pruebas`: 1347 de 1347.
- `build`: en verde.
- `bd:todo`: en verde (112).
- `supabase:probar` con Realtime: 112 en verde. `tipos:bd:verificar`: al día.
- Los cuatro e2e en modo CI: 26 de 26, dos veces.

Las capturas de `docs/capturas/u4-tiempo-real-pase/` las revisé una por una:

- 390: llega lo del jefe (renglón teñido) y «Ya lo cerró R4 Chan · hace un momento · Ya está al día».
- 1280: se quitó lo que cerró el residente, y «Sin conexión en vivo» junto a «faltan 3 de ver».

Al terminar:

- Detuve mi stack (`gd-u4-envivo`) y borré sus volúmenes.
- Quité el contenedor `gd-u4-pg16`.
- Devolví `config.toml` a sus puertos y `project_id` (se queda solo `[realtime] enabled = true`).
- Borré `.env.local`.
