# Acceso: registro con un enlace o un QR y bandeja de autorización (propuesta, 17 dic 2026)

Pedido de Ángel (17 dic): «un QR, un enlace que el jefe puede pasar y que cualquier usuario se pueda
registrar… todo eso va a llegar a la bandeja de acceso y… el jefe únicamente va a dar a aceptar los
accesos». **Nada construido.** Maqueta: `docs/especificacion/origen/maquetas/acceso-registro.html`
(capturas en `docs/especificacion/origen/capturas/acceso-registro/`). Rama `acceso-registro-maqueta`.

---

## Para Ángel

### Qué hay hoy y qué falta

Hoy el jefe agrega a cada persona en Jefatura › Accesos y a cada una le toca un código de 4 números
que hay que entregarle **uno por uno** (Telegram sigue apagado). Falta lo que pides: un enlace o QR
único del servicio, que cada quien se registre solo y que al jefe le llegue una bandeja para
autorizar con un toque.

### Cómo funcionaría

**El jefe, una vez:** en Accesos aparece «Invitar con un enlace» con el QR y el enlace del servicio.
«Compartir» (1 toque) lo manda al grupo del servicio, o «Imprimir cartel» para pegarlo en la
residencia. «Agregar personas» se queda como está.

**La persona** (pantalla 2 de la maqueta):

1. Abre el enlace o escanea el QR.
2. Escribe su nombre completo.
3. Toca su categoría (1 toque) y, si la categoría lo pide, un dato más (1 toque: R1–R4 o «Rotante»;
   o su servicio, eligiéndolo de la lista del hospital).
4. «Continuar» (1 toque).
5. Crea su PIN de 6 y lo repite. Al repetirlo bien, la solicitud se envía sola.
6. Ve «Tu solicitud está con Jefatura».

Total: **3 toques**, más escribir su nombre y su PIN dos veces. Nunca ve nombres de otras personas.

**El jefe, cada vez que alguien pide acceso** (pantallas 3 y 4):

1. En el tablero de Jefatura sale «3 personas esperan tu autorización» (o «Mariana Euán Pech espera
   tu autorización» si es una sola), y «Accesos» lleva el número en el menú. «Revisar» (1 toque).
2. En la bandeja, por persona: **«Autorizar» (1 toque)** o «No autorizar» (1 toque). O «Autorizar a
   todos» y confirmar (2 toques). Durante 5 segundos se puede deshacer.

El aviso se quita solo cuando la bandeja queda vacía; no hay que marcarlo «Listo».

**La persona, ya autorizada** (pantalla 5): vuelve a abrir el enlace, el QR o la app en su teléfono,
ve «Ya tienes acceso, Mariana», pone su PIN y sigue los pasos de siempre (foto si es residente,
huella). En la computadora del piso o en otro teléfono, como todos: la dirección del hospital, su
nombre y el mismo PIN. **El jefe no le manda nada.**

### Mi recomendación: que cada quien cree su PIN al registrarse

- **Recomendado:** el PIN se crea en el registro y queda guardado **sin servir** hasta que el jefe
  autorice. Al autorizar ya puede entrar. Cero entregas.
- **La alternativa:** registrarse sin PIN y que al autorizar salga un código de 4 que alguien tiene
  que entregarle. Es justo lo que quieres quitar: con 20 personas son 20 entregas.

Riesgos dichos con franqueza:

- **Nadie le avisa a la persona que ya la autorizaron.** Sin Telegram, ella tiene que volver a abrir
  el enlace (la pantalla de espera se lo dice). Si lo abre antes, ve «sigue con Jefatura». Cuando
  Telegram se encienda, se le podrá avisar; nada depende de eso.
- **Olvidar el PIN entre el registro y la autorización.** Si lo olvida, se usa el camino de hoy:
  «Olvidé mi PIN» o el código de 10 minutos que le da el jefe. Por eso conviene autorizar el mismo
  día.
- **Alguien podría registrarse con el nombre de otro.** El jefe es quien autoriza, y para eso sirven
  el aviso de «se parece a…» y la categoría. Pasa igual con cualquier alta: la última palabra es
  del jefe.

### Riesgos y cómo se cubren

| Riesgo | Cómo se cubre |
|---|---|
| Cualquiera con el enlace puede mandar solicitudes (basura, nombres falsos) | Mandar una solicitud no da entrada a nada. Tope de solicitudes por red y por teléfono, y como máximo **30 esperando** por servicio: con 30, el enlace deja de recibir hasta que el jefe revise. Las basura se quitan con «No autorizar». |
| Suplantar a alguien que ya existe | Si el nombre se parece a alguien del servicio (sin importar acentos ni mayúsculas), la bandeja lo avisa: «Se parece a Dr. Luis Fernando Cámara Ruiz, ya entra desde el 11 dic». «Autorizar a todos» se salta esos renglones. |
| Duplicados (la misma persona se registra dos veces) | Un teléfono tiene como máximo una solicitud esperando. Dos solicitudes con el mismo nombre se marcan entre sí. |
| El enlace se filtra fuera del hospital | «Recibir solicitudes» se apaga con un interruptor, y «Cambiar enlace…» hace uno nuevo y deja sin servir el anterior y su cartel. Nada de eso afecta a quien ya entra ni a la dirección del hospital. |
| Ver la lista del personal desde el formulario | El formulario no busca nombres ni dice si un nombre ya existe: siempre responde «Tu solicitud está con Jefatura». Lo único que muestra es la lista de servicios del hospital, para elegir el suyo. |
| Solicitudes viejas | Sin respuesta, caducan a los 14 días. Al «No autorizar», el PIN se borra en ese momento; el nombre se limpia a los 30 días. Nada depende de que alguien se acuerde: lo hace la tarea diaria de acceso. |

### Categorías

| Lo que ve la persona | Grupo en la app | Qué ve después | ¿Pide un dato más? |
|---|---|---|---|
| Residente | Residente (`residente`) | Lo de hoy (Piso) | R1, R2, R3, R4 o Rotante |
| Médico de base de Ortopedia (el nombre del servicio) | Médico de base (`medico_base`) | Lo de hoy (Piso) | No |
| Médico de otra especialidad u otro servicio | Médico de la colegiada (`colegiada_medico`) | Solo el modo colegiado; nunca Piso | Su servicio, de la lista del hospital |
| Asistente de la colegiada (enfermería, almacén, CEyE y otros) | Asistente de la colegiada (`colegiada_asistente`) | Solo el calendario de la colegiada y sus compromisos | Su servicio, de la lista del hospital |

- «Médico de base de otra especialidad» y «de otro servicio» los junté en una sola opción porque en
  la app son el mismo grupo (decisión 3).
- Al rotante el jefe le pone su fecha de fin desde «⋯», como hoy (el formulario no la pide).
- **No se puede pedir por el enlace:** jefe, suplente, moderador (entran con cuenta y contraseña) ni
  proveedores (necesitan su empresa; los sigue agregando el jefe).

**Lo que choca con cómo está hecho hoy:**

- A la gente de la colegiada **hoy la da de alta el moderador**, no el jefe («A la colegiada no la
  agrega esa pantalla», aceptado el 9 dic). Tú eres moderador de fábrica, pero si nombras otro
  moderador, ¿quién autoriza a la colegiada? (decisión 2).
- La ficha de cada persona de la colegiada (cargo y servicio del hospital) ya la lleva Quirófano en
  `/colegiada/personas` (tabla `colegiada_personas`). Autorizar a alguien de la colegiada tiene que
  crear también esa ficha, y eso se coordina con Quirófano. Por eso propongo que **la colegiada entre
  en la segunda entrega**: en la primera, el formulario solo ofrece residente y médico de base.

### Decisiones para Ángel

1. **¿Dónde se crea el PIN?**
   - **A (recomendada):** al registrarse; al autorizar, ya puede entrar. Es lo único que quita las
     entregas.
   - B: al autorizar sale un código de 4 que hay que entregar.
2. **¿Quién autoriza a la gente de la colegiada?**
   - **A (recomendada):** el jefe en su bandeja **y** el moderador en `/colegiada`; vale lo que haga
     el primero. Así no se queda esperando si uno no está.
   - B: solo el moderador, como hoy.
   - C: solo el jefe.
3. **«Médico de base de otra especialidad»:**
   - **A (recomendada):** entra como médico de la colegiada (solo modo colegiado, nunca Piso). Si en
     realidad trabaja en tu Piso, al autorizar se cambia a «Médico de base» desde «⋯». Respeta la
     regla aceptada de que los de fuera nunca ven Piso.
   - B: entra como médico de base del servicio y ve Piso.
4. **¿Caduca el enlace?**
   - **A (recomendada):** no caduca; se apaga o se cambia a mano, con el tope de 30 esperando. Así el
     cartel pegado sigue sirviendo y nadie tiene que acordarse de renovarlo.
   - B: caduca solo a los 7 días y hay que volver a compartirlo.

### Alcance

**Primera entrega:** el enlace y el QR del servicio (compartir, copiar, cartel, apagar y cambiar);
el formulario con residente y médico de base, con el PIN incluido; el aviso en el tablero y el número
en el menú; la bandeja (autorizar, no autorizar, a todos, deshacer, posible duplicado, filtro, no
autorizadas); la entrada de la persona autorizada; los frenos y la limpieza automática.

**Después:** la colegiada (médico y asistente) en el formulario, la bandeja del moderador y la ficha
de Quirófano (segunda entrega, coordinada con Quirófano; la maqueta ya las muestra para que veas el
cuadro completo); aviso por Telegram a la persona autorizada
cuando Telegram se encienda.

**Tamaño estimado (primera entrega):** 2 migraciones, 2 tablas, unas 9 funciones de base, 4
pantallas o piezas (tarjeta «Invitar», formulario público con su espera, bandeja y aviso del
tablero), 1 batería SQL, 2 archivos de pruebas unitarias y 1 recorrido e2e.

---

## Parte técnica (para quien construya)

Reglas: `CLAUDE.md` (varias unidades, RLS activo y forzado, sin `delete` desde la app, clave de
servicio solo en `src/lib/servidor/privilegiado/`), especificación `docs/especificacion/acceso.md`.
**Numeración:** rango de Acceso 0828–0849. La 0828 («orígenes de confianza») existe solo en la rama
de respaldo `acceso-arranque` y **no se usa** (origen, 11 dic); para no chocar con ella, esta obra
**numera desde 0829**. **Al construir (17 dic):** develop ya iba en 1002 y staging aplica en orden, así que quedaron como **1003** y **1004** (prueba `supabase/tests/1003_acceso_registro.sql`).

### Migraciones

**1003_acceso_registro_invitacion.sql** (planeada como 0829)

- `privado.invitaciones_registro`: `id`, `unidad_id`, `servicio_id` (obligatorios, llave compuesta a
  `servicios`), `codigo` (al azar, 12 símbolos como la dirección del hospital de 0822, único global,
  nunca reasignado), `recibe boolean`, `caduca_en timestamptz null` (solo si Ángel elige 4B),
  `creado_por`, `creado_en`, `revocado_en`. Índice único de la vigente por servicio
  `(servicio_id) where revocado_en is null`. Nace sola con cada servicio, en la misma transacción
  (como `codigo_hospital_siempre` de 0822), y se siembra para los servicios existentes. RLS activo y
  forzado, sin privilegios para `anon` ni `authenticated`.
- `privado.solicitudes_acceso`: `id uuid` (**será el `personal.id`**, ver PIN), `unidad_id`,
  `servicio_id` (de la invitación, nunca del cliente), `invitacion_id`, `nombre`,
  `nombre_buscable` (sin acentos ni mayúsculas, para comparar), `categoria`
  (`residente`|`medico_base`; la colegiada después), `grado` (`R1`–`R4` o nulo), `rotante bool`,
  `servicio_hospital_id` (nulo en la primera entrega), `pin_prehash text`, `pin_version smallint`,
  `boleto_hash bytea` (el del teléfono que la mandó), `origen_red bytea` (hash de la red, como 0825),
  `estado` (`pendiente`|`autorizada`|`rechazada`|`vencida`|`retirada`), `creada_en`, `resuelta_en`,
  `resuelta_por`, `personal_id`. Restricción: una `pendiente` por `boleto_hash` y servicio. RLS
  activo y forzado; nadie la lee directo.
- Tipos de `eventos_acceso` nuevos (agregados como en 0810 §2): `invitacion_cambiada`,
  `invitacion_apagada`, `solicitud_recibida`, `solicitud_autorizada`, `solicitud_rechazada`.

**1004_acceso_registro_funciones.sql** (planeada como 0830)

| Función | Quién | Qué hace |
|---|---|---|
| `app.invitacion_de_mi_servicio()` | jefe o suplente | Código, `recibe`, `caduca_en` y cuántas esperan. Servicio de la sesión. |
| `app.fn_invitacion_recibir(p_recibe boolean)` | jefe o suplente | Enciende o apaga. Registra el evento. |
| `app.fn_cambiar_invitacion()` | jefe titular | Revoca la vigente y crea otra; a lo más una vez al día, como la dirección del hospital. |
| `app.invitacion_de_codigo(p_codigo text)` | servidor (privilegiado) | Canjea el código por (unidad, servicio, nombres del hospital y del servicio, `recibe`). Misma respuesta nula si no existe, está revocado o caducó. |
| `app.fn_registrar_solicitud(p_codigo, p_nombre, p_categoria, p_grado, p_rotante, p_prehash, p_boleto, p_red)` | servidor (privilegiado) | Canjea el código en su primera línea, aplica los frenos, el tope de 30 pendientes y la regla de una por teléfono; guarda. Responde siempre igual (`recibida`), salvo `apagado` y `lleno`. |
| `app.estado_de_mi_solicitud(p_boleto)` | servidor (privilegiado) | Estado de la solicitud de ese teléfono (y el nombre, solo para su pantalla). |
| `app.fn_retirar_solicitud(p_boleto)` | servidor (privilegiado) | La persona la retira. |
| `app.solicitudes_de_mi_servicio()` | jefe o suplente | Pendientes y no autorizadas (30 días) del servicio de la sesión, con `parecido_a` (la persona activa o la otra solicitud más parecida, por similitud de `nombre_buscable` dentro del servicio). |
| `app.fn_autorizar_solicitudes(p_ids uuid[])` / `app.fn_rechazar_solicitudes(p_ids uuid[])` | jefe o suplente | Comprueban la sesión y que cada id sea del servicio de la sesión, y luego actúan (sin ids libres). Autorizar hace el mismo alta interna que «Agregar personas» (0816) con `personal.id = solicitud.id`, guarda el PIN en `privado.pines` desde `pin_prehash`, marca `autorizada` y registra el evento. Rechazar marca `rechazada` y pone `pin_prehash` en nulo. Idempotentes: lo ya resuelto se salta. |

- `app.mantener_accesos_servicio(p_servicio)`: se le suma, servicio por servicio, vencer las
  `pendiente` de más de 14 días (y su PIN a nulo) y limpiar `nombre`, `nombre_buscable` y
  `boleto_hash` de las resueltas de más de 30 días (`update`, nunca `delete`). Fechas con
  `app.hoy_del_servicio`, sin zona fija.
- Aviso del tablero: lo calcula la lectura de avisos de Jefatura a partir del conteo de pendientes
  (no se guarda un aviso por solicitud, así se va solo cuando la bandeja queda vacía).

### PIN sin persona todavía

`hmacPin(pimienta, personaId, pin)` ata el PIN a la persona. El servidor genera el `id` de la
solicitud, calcula `prehashParaBase(id, pin)` y lo guarda con su versión de pimienta. Al autorizar,
ese mismo `id` es el de `personal`, así que el PIN guardado sirve tal cual. Si la pimienta rotó y la
versión guardada ya no es ni la vigente ni la anterior, la persona queda «Falta crear PIN» y se usa el
camino de hoy (código de alta). Eso se cubre con una prueba.

### Teléfono que se registró y su entrada

`/r/[codigo]` (pública, como `/h/[codigo]`): recuerda el hospital (`gd_hospital`) y deja un boleto
al azar en una cookie httpOnly de ese teléfono (en la base solo va su hash). Al volver, el servidor
lee el estado por el boleto. Si está autorizada, la pantalla abre la entrada normal en un equipo
nuevo con la persona ya elegida («Hola, Mariana», como «Tengo un código»), pide el PIN y sigue con
foto y huella. **Es el mismo flujo de todos;** no hay entrada especial.

### Frenos

- Se reusan `app.freno_por_ip` y `privado.limites_intentos` **con claves propias**
  (`registro:red:<servicio>:<red>`, `registro:equipo:<boleto>`), por ejemplo 5 solicitudes cada hora
  por red y 2 al día por teléfono, para que llenarlas nunca frene la entrada con PIN.
- **No se toca el freno de PIN** ni sus pendientes de producción (origen, 11 dic). A diferencia del
  pendiente 4, aquí no se escribe nada en `limites_intentos` antes de canjear un código de
  invitación válido.
- El formulario no consulta nombres: no hay superficie nueva para sacar la lista del personal.
- La lista de servicios del hospital (para la colegiada, en la segunda entrega) solo se muestra con
  un código de invitación vigente.

### Pantallas (Next.js 16: leer `node_modules/next/dist/docs/` antes)

- Jefatura › Accesos: tarjeta «Invitar con un enlace» (QR generado en el servidor, «Compartir» con
  el menú del teléfono o «Copiar» en computadora, cartel imprimible como `HojaCodigos`) y sección
  «Esperan tu autorización» arriba de «Personal». El «deshacer» se resuelve en el cliente: se manda
  al terminar los 5 segundos o al salir de la página. Si se pierde, la solicitud sigue pendiente; nada
  se rompe.
- `/r/[codigo]`: formulario, PIN (mismos componentes y reglas que la bienvenida: rechaza los PIN
  obvios), espera, autorizada, no autorizada y apagado.
- Tablero: renglón en `AvisosAcceso` con «Revisar» hacia `/jefatura/accesos#solicitudes`, y número
  en el menú.
- A 360 y 390 px nada se encima ni se corta (regla del 10 dic).

### Pruebas previstas

- `supabase/tests/1003_acceso_registro.sql`: siembra **dos unidades**. La vecina no ve ni autoriza
  solicitudes ajenas y su código no sirve en otra. Cubre también: el servicio sale siempre de la
  invitación, el tope de 30, una por teléfono, el código revocado o apagado, autorizar crea la
  persona con el PIN que sirve (`comprobar_pin` da `ok`), rechazar borra el PIN, la idempotencia,
  el vencimiento a 14 días y la limpieza a 30 en `mantener_accesos_servicio`, y que nada se borra.
- Pruebas unitarias: nombre buscable y parecido; reglas del formulario (categoría y dato extra).
- e2e: compartir, registrarse en otro contexto, ver el aviso, autorizar y entrar con nombre + PIN.
- Antes de entregar: `npm run lint`, `tipos`, `pruebas`, `build` y `bd:todo`.
