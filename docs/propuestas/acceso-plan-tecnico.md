# Acceso — plan técnico (9 dic 2026)

Rama `acceso`, migraciones 0800–0849. Manda `docs/especificacion/acceso.md` y la maqueta
`docs/especificacion/origen/maquetas/acceso.html`. Los nombres y firmas de este plan quedan fijos:
si un escritor necesita cambiarlos, lo reporta en vez de improvisar.

De Piso: se parte de origin/develop (última migración 0711). Toda redefinición de
`app.servicio_id()`, `app.unidad_id()` y `app.ambito()` parte de la versión de 0680 (respaldo
`privado.servicio_de_tarea`). `app.en_vivo_version()` (0701) toma el servicio de la sesión. Cada
función nueva se anota en la lista blanca de `supabase/tests/999_guardas_globales`.
`e2e/apoyo/supabase.ts` lo usan ~677 pruebas: sus firmas no cambian. `e2e/residentes-guardias.spec.ts`
falla entre 05:00 y 07:00 de Mérida; no es nuestro.

## 1. Modelo de datos

**Hospital.** `privado.codigos_hospital (id, unidad_id, codigo text unique, creado_en, revocado_en)`,
`codigo` tipo slug (`hgz-demo`). Dirección fija `/h/[codigo]`. El servidor lo canjea con
`app.unidad_de_codigo` y fija la cookie httpOnly `gd_hospital` (solo el código, nunca un uuid). Toda
función previa a la sesión recibe `p_hospital text` y resuelve la unidad en SQL.

**Colegiada: fila en `personal` del servicio anfitrión.**
- Valores nuevos en `tipo_personal`: `colegiada_medico`, `colegiada_asistente`, `moderador`.
- `public.colegiada_miembros (personal_id pk, unidad_id, servicio_id anfitrión, tipo,
  servicio_origen_id uuid null, servicio_origen_nombre text)`, llave compuesta
  `(personal_id, servicio_id, tipo)` a `personal`; `servicio_origen_id` a `servicios (id, unidad_id)`
  de la misma unidad cuando ese servicio usa la app; si no, basta el nombre.
- Blindaje contra Piso: sus sesiones nacen con ámbito nuevo `colegiada`; `app.servicio_id()` y
  `app.unidad_id()` devuelven **nulo** para ese ámbito (toda política de Piso filtra por ellas). Se
  ajustan las lecturas que listan personal con `tipo <> 'jefe'` (0081/0173, 0596, 0691) y la política
  `personal_leer_dispositivo` para que Piso solo vea `jefe`, `medico_base`, `residente`.
- Moderador: cuenta (contraseña, passkey, PIN de 4) como el jefe. Se amplía el check
  `personal_cuenta_jefe_o_suplente`; `app.moderador()` gemela de `app.jefe()` con el mismo segundo
  factor. `app.jefe()` no se toca: el moderador nunca es jefe. El jefe del servicio es moderador de
  fábrica y puede nombrar a otros (decisión de Ángel vía Quirófano).
- Acceso NO referencia objetos 0850+. El directorio y el catálogo de servicios viven en Quirófano.

**Equipos recordados (por persona).** En `sesiones_dispositivo`: `enlace_id` nulable (check: exigido
si `origen = 'enlace'`); columnas `origen` (`enlace`, `pin`, `passkey`, `codigo`, `piso`),
`recordado` boolean (`false` = «Entrar solo esta vez», cierre a las 12 h), `equipo bytea` (SHA-256
de la cookie `gd_equipo`), `migrada_en`. Máximo 2 sesiones `recordado` + `nombre_fijo` vigentes por
persona. `revocar_sesiones_de_enlace` deja de tumbar sesiones con `migrada_en`.

**Passkeys por persona.** En `privado.credenciales_webauthn`: `personal_id` dueño; `sesion_id` solo
«dónde se registró»; check `num_nonnulls(personal_id, auth_user_id) = 1`.
`privado.manejadores_webauthn (personal_id pk, manejador bytea unique)`: userHandle opaco
(`residentKey: 'required'`). Cerrar un equipo no revoca la passkey; «Cerrar todos mis accesos» y la
baja sí.

**PIN.** En `privado.pines`: `version` (1 = 4 dígitos heredado; 2 = 6 con pimienta),
`pimienta_version`, `apagado_en`. `privado.pin_intentos` queda en desuso; la reemplaza
`privado.pin_fallos (personal_id, unidad_id, servicio_id, clase, fallos_tanda, tandas,
fallos_desde_ok, pausado_hasta)`, pk `(personal_id, clase)`; `clase` = `propio` (equipo recordado de
esa persona) u `otros` (equipo desconocido o computadora del piso). `privado.pines_cuenta` (PIN de 4
del jefe) no cambia.

**Códigos de un solo uso.** `privado.codigos_acceso (id, unidad_id, servicio_id, personal_id, tipo
('alta','pin'), huella bytea, creado_por, creado_en, vence_en, usado_en, anulado_en)`. Alta: 8
caracteres, 7 días. PIN: 6 caracteres, 10 min. Alfabeto `ACDEFGHJKMNPQRTUVWXY34679`. `huella` = HMAC
del código con la pimienta (en el servidor). Un solo código vigente por persona y tipo.

**Topes.** Siguen en `privado.limites_intentos`; la clave siempre lleva unidad, HMAC de IP o equipo y
persona.

**Foto de perfil.** `public.fotos_perfil (id, unidad_id, servicio_id, personal_id, ruta, bytes,
creado_en, retirada_en, retirada_por)`, RLS forzada, llave compuesta, índice único de una vigente por
persona. Bucket privado `perfiles`, ruta `<unidad>/<servicio>/<persona>/<uuid>.webp`. No se reutiliza
`public.archivos` (clínico); sí el patrón reservar → subida firmada → confirmar y
`comprimir.ts`/`fotoOrientada`. Storage solo deja leer la ruta vigente a quien tiene sesión en esa
unidad.

**Transición.** `privado.transicion_acceso (servicio_id, unidad_id, enlaces_hasta date)`, sembrada
con hoy + 30. Tipos nuevos en `public.eventos_acceso`: `entrada_pin`, `entrada_passkey`,
`equipo_nuevo`, `pin_pausado`, `pin_apagado`, `codigo_alta_creado`, `codigo_pin_dado`,
`codigo_usado`, `foto_cambiada`, `foto_quitada`, `accesos_cerrados_por_persona`, `tope_hospital`,
`enlace_migrado`.

## 2. Funciones SQL

Todas security definer; primera línea: servicio o unidad de la sesión o del código.

- `app.hoy_del_servicio(p_servicio) → date` (zona de la unidad). Sustituye a `app.fecha_merida` en
  `estado_de_sesion`, `canjear_enlace`, `crear_enlace_persona`, `fn_desbloquear_piso`,
  `mantener_accesos`.
- `app.buscar_personas(p_hospital, p_texto, p_equipo) → (ref uuid, nombre, grupo, detalle)`: mínimo 3
  letras, sin acentos ni mayúsculas, por nombre o apellido en cualquier orden, máx. 6; nunca foto ni
  si tiene PIN; 30 búsquedas / 10 min por equipo y unidad. `app.buscar_en_piso(p_texto)`: igual con
  la sesión del piso, solo `medico_base` y `residente`. Se retira `personal_para_piso`.
- `app.comprobar_pin(persona, clase, prehash) → 'ok'|'incorrecto'|'pausado'|'apagado'` (interna):
  siempre corre bcrypt (hash ficticio si no hay PIN, apagado o no existe); cuenta fallo también a
  quien no tiene PIN. 5 fallos → pausa 10 min; tandas siguientes 20, 40, 60. **Clase `otros`: 10
  fallos sin acierto apagan el PIN y avisan al dueño. Clase `propio`: nunca se apaga, solo esperas
  crecientes.** Los fallos de `otros` nunca pausan `propio` ni la passkey.
- `app.entrar_con_pin(p_hospital, p_persona, p_prehash, p_equipo, p_navegador, p_ip) → (resultado,
  boleto, pausado_hasta)`: solo `service_role`; tope del hospital (200 fallos/h desde equipos
  desconocidos pausan la entrada por PIN en equipos nuevos de esa unidad 15 min y avisan a los
  jefes); «ok» entrega boleto de un solo uso (60 s); «terminado» solo tras PIN correcto. El PIN v1
  (4 dígitos) nunca sirve aquí.
- `app.canjear_boleto(boleto, usuario_anonimo, recordar) → sesiones_dispositivo`: sesión con
  `nombre_fijo`, máximo 2 recordados, aviso a los otros equipos.
  `app.entrar_con_passkey(p_hospital, credencial, contador) → boleto` (passkey reconocible; persona
  de esa unidad).
- PIN desde sesión abierta (`authenticated`): `app.fn_definir_pin(prehash)` (sesión propia
  desbloqueada, o paso de primer ingreso u olvido); `app.fn_desbloquear_con_pin(prehash)` (clase
  `propio`); `app.fn_desbloquear_piso(persona, prehash)` (clase `otros`; el v1 de 4 dígitos sirve
  solo hasta `enlaces_hasta`). SQL valida prehash `^[0-9a-f]{64}$`; 6 dígitos y PIN obvio en
  `src/lib/acceso/pin.ts`. El PIN de 4 del jefe (`app.pin_es_obvio`, `pin_cuenta_*`) no se toca.
- Passkeys: `app.passkey_registrar(...)`, `app.passkeys_de_persona(persona)`,
  `app.persona_de_credencial(id)`, `app.passkey_usada(credencial, sesion, contador)` (desbloquea
  cualquier sesión de esa persona).
- Olvido: `app.fn_olvide_con_passkey()`; `app.fn_dar_codigo_pin(persona) → texto` (solo jefe o
  suplente con segundo factor fresco por passkey, o moderador para la colegiada; avisa al afectado y
  registra); `app.fn_anular_codigo(persona)`.
- Códigos: `app.canjear_codigo(p_hospital, codigo_huella, ...) → (persona, tipo, boleto)` (misma
  respuesta para vencido/usado/inexistente salvo los estados del código de alta que pide la
  maqueta); `app.fn_agregar_personas(nombres text[], grupo, fin date) → (persona, codigo)` (marca a
  quien ya está; inserta con lo mínimo; **la matrícula de médico de base queda pendiente y se
  completa en Plantilla: se relaja la regla**; restringida a médico de base y residente);
  `app.fn_agregar_colegiada(personas jsonb) → (persona, codigo)` invocable por jefe o moderador (para
  que Quirófano dé de alta en bloque a su directorio); `app.fn_nuevo_codigo_alta(persona)`.
- Mi acceso: `app.mis_equipos()`, `app.fn_cerrar_mi_equipo(sesion)`,
  `app.fn_cerrar_todos_mis_accesos()`.
- Jefatura: `app.fn_cerrar_equipos_de(persona)` (la computadora del piso solo se bloquea);
  `app.accesos_del_servicio()` (estado por persona: Activo, Falta crear PIN, Código vencido, PIN
  apagado, Termina rotación, Falta su foto; último ingreso; contador de transición);
  `app.fn_quitar_foto(persona)`.
- `app.revocar_sesion(sesion, nueva)` exige mismo servicio y unidad.
- `app.mantener_accesos()`: servicio por servicio con `begin … exception`; cierra «solo esta vez» de
  más de 12 h; tras `enlaces_hasta` apaga enlaces de persona y cierra sesiones no migradas y sin
  nombre; equipo recordado con más de 30 días sin uso → estado «requiere PIN»; a los 180 días se
  cierra.
- Foto: `app.fn_reservar_foto()`, `app.fn_confirmar_foto(id)`, `app.fotos_de(personas uuid[]) →
  (persona, ruta)`.
- **Contrato con Quirófano:** `app.contexto_acceso() → (personal_id, nombre, unidad_id, grupo,
  servicio_id, servicio_origen_id, servicio_origen_nombre, via)`; `grupo` ∈ `medico_base | residente
  | colegiada_medico | colegiada_asistente | jefe | suplente | moderador`; `via` ∈ `sesion | cuenta`.
  `app.unidad_de_acceso()` (nunca nula), `app.servicio_colegiada()` (anfitrión, para colegiada y
  moderador), `app.moderador()`, `app.fn_agregar_colegiada`. En la app: `src/lib/datos/acceso.ts`
  con `contextoAcceso()` y `exigirGrupo()`.

**Pimienta.** Variable de entorno `ACCESO_PIMIENTA` (32 bytes base64) del servidor; distinta en
producción y preview; nunca en la base ni en el repo. El servidor manda `HMAC-SHA256(pimienta,
personal_id ‖ ':' ‖ pin)` y SQL aplica `crypt(…, gen_salt('bf',10))`. Helper en
`src/lib/servidor/privilegiado/pimienta.ts`. Rotación con `ACCESO_PIMIENTA_ANTERIOR`. Sin la variable
en producción, falla cerrada. En local, `scripts/supabase-local.sh` genera una aleatoria en
`.env.local`; en CI se genera por corrida. Las pruebas SQL pasan cualquier prehash de 64 hex.

## 3. Flujos

1. **Nombre + PIN en equipo nuevo.** `/h/[codigo]` → cookie → `/entrada`. 3 letras →
   `buscar_personas`. `entrarConPin` (`privilegiado/entrada.ts`): límite por IP y equipo → prehash →
   `entrar_con_pin` → solo con «ok» `signInAnonymously` → `canjear_boleto`. Con 2 equipos: cerrar uno
   o «Entrar solo esta vez». Al final, oferta de huella.
2. **Teléfono recordado.** Sesión viva y bloqueada: `/desbloquear` con passkey o «Usar mi PIN»
   (`propio`). Tras 30 días, «requiere PIN».
3. **Passkey sincronizada en equipo nuevo.** Opciones sin `allowCredentials` →
   `persona_de_credencial` → verificar firma → `entrar_con_passkey` → boleto → sesión y aviso.
4. **Computadora del piso.** Enlace del piso registrado por jefatura. `buscar_en_piso` →
   `fn_desbloquear_piso`. 3 min; nunca huella ni recordar.
5. **Primer ingreso con código.** `/h/[codigo]?c=XXXX-XXXX` o «Tengo un código» → `canjear_codigo` →
   «Hola, [nombre]» / «No soy yo» → boleto → sesión `origen = 'codigo'` → `/bienvenida`
   (`FlujoCrearPin`): PIN dos veces → foto (obligatoria en residente) → huella → listo.
6. **Olvido con huella.** Firma → `fn_olvide_con_passkey` → PIN nuevo → aviso al otro equipo.
7. **Olvido con código de jefatura.** «⋯» → passkey del jefe → `fn_dar_codigo_pin`. La persona:
   «Olvidé mi PIN › Ya tengo el código» → `canjear_codigo` (tipo `pin`) → PIN nuevo.
8. **Enlaces viejos.** `/e/[token]` canjea hasta `enlaces_hasta`; sin PIN v2, aviso → `FlujoCrearPin`
   → `migrada_en`, `recordado = true`. «Después» deja entrar esta vez. Luego: «Este enlace ya no
   sirve».
9. **Sesiones sin nombre.** Las cierra `mantener_accesos` tras `enlaces_hasta`.

## 4. App

**Rutas nuevas:** `src/app/(publico)/h/[codigo]/route.ts`;
`src/app/(publico)/entrada/{page,Entrada,PasoPin,TengoCodigo,Olvide}.tsx`;
`src/app/(personal)/bienvenida/` con `FlujoCrearPin` y `PasoFoto` en `(personal)/_acceso/`;
`src/app/(personal)/jefatura/accesos/{Accesos,AgregarPersonas,HojaCodigos}.tsx` (QR con `qrcode`);
`src/app/(personal)/colegiada/page.tsx` (marcador que Quirófano reemplaza).

**Librerías nuevas:** `src/lib/acceso/pin.ts`; `src/lib/acceso/recorte-circulo.ts`;
`src/lib/servidor/origen.ts` (IP de `x-vercel-forwarded-for` solo si `VERCEL=1`, si no nula; host de
`URL_PUBLICA` o lista blanca `WEBAUTHN_ORIGENES`; lo usan `enlaces.ts`, `jefatura.ts`,
`recuperacion.ts`, `webauthn-config.ts`, `canje.ts::ipDeCabeceras`); `src/lib/servidor/entrada.ts`;
`src/lib/servidor/privilegiado/{entrada,pimienta,fotos}.ts`; `src/lib/datos/acceso.ts`.

**Se tocan:** `passkeys.ts`; `acceso-personal.ts`; `src/proxy.ts` (rutas públicas `/h`, `/entrada`;
colegiada a `/colegiada`; residente sin foto a `/bienvenida`); `canje.ts`; `e/[token]/route.ts`;
`desbloquear/`, `mi-acceso/`, `proteger/` (redirige a `FlujoCrearPin`), `_acceso/CampoPin.tsx` (largo
como parámetro); `jefatura/acciones.ts`, `datos.ts`; `jefatura/plantilla/{Plantilla,alta/AltaPersonal}.tsx`;
`jefatura/dispositivos/Dispositivos.tsx` (solo computadoras del piso); `/entrar` y
`fn_estado_cuenta` (moderador); `componentes/ui/Avatar.tsx` (prop opcional `foto`).

**De Piso (una línea cada uno, última tanda):** prop `foto` en `BarraLateralBloques.tsx`,
`FranjaGuardias.tsx`, `EntregaGuardia.tsx`, `jefatura/rol/Rol.tsx`.

**`e2e/apoyo/supabase.ts`:** mismas firmas; `PIN_DE_PRUEBA = "246810"`; `darPin` con HMAC y versión
2; `sembrarServicio` fija `enlaces_hasta = hoy + 365` (las pruebas que entran por `/e/` siguen
igual).

## 5. Migraciones y tandas

| Nº | Contenido |
|---|---|
| 0800 | Enums (`ambito_acceso.colegiada`, tipos de personal), `hoy_del_servicio`, `codigos_hospital`, eventos, `contexto_acceso()` v1 |
| 0801 | Arreglos: zona, `revocar_sesion`, `fn_cerrar_equipos_de`, `mantener_accesos` por servicio |
| 0802 | PIN de 6, prehash, `pin_fallos`, tope del hospital, `comprobar_pin`, búsquedas |
| 0803 | Sesiones por persona, boletos, `entrar_con_pin`, máximo 2, «requiere PIN» |
| 0804 | Passkeys por persona y reconocibles, olvido con huella |
| 0805 | Códigos de alta y de PIN, `fn_agregar_personas` |
| 0806 | Mi acceso |
| 0807 | Lecturas de Jefatura › Accesos |
| 0808 | Transición |
| 0809 | Foto de perfil y bucket |
| 0810 | Colegiada, moderador, contrato v2, filtro de tipo en Piso |

Cada migración: grants, alta en `999_guardas_globales`, línea en `vaciar-pacientes.sql`
(«conservar»), pruebas SQL con dos unidades.

- **Tanda 0 (1 escritor):** 0800, 0801, `origen.ts`. Pruebas `800_acceso_base.sql`,
  `801_acceso_arreglos.sql`, unidad de `origen.ts`.
- **Tanda 1 (3):** A: 0802 + pruebas SQL. B: `pin.ts`, `pimienta.ts`, `acceso-personal.ts`,
  `CampoPin`, búsqueda en `desbloquear/`, pimienta en `supabase-local.sh`. C: `e2e/apoyo`, las pruebas
  e2e que escriben PIN, `acceso-seguridad` del piso. Fusión: A, luego B y C.
- **Tanda 2 (4):** D: 0803, 0804. E: 0805, 0807. F: `/h`, `/entrada`, `privilegiado/entrada.ts`,
  `passkeys.ts`, proxy. G: código, olvido, `/bienvenida`, `FlujoCrearPin` sin foto. e2e
  `acceso-entrada.spec.ts`.
- **Tanda 3 (4):** H: 0809, `recorte-circulo`, `PasoFoto`, `Avatar`, `privilegiado/fotos.ts` (solo
  imágenes generadas). I: Jefatura › Accesos, plantilla, dispositivos. J: 0806, mi-acceso,
  desbloquear. K: 0808 y transición en `/e/[token]`.
- **Tanda 4 (3):** L: 0810, `datos/acceso.ts`, `/colegiada`, moderador en `/entrar`, prueba de que la
  colegiada lee cero filas de Piso. M: fotos en avatares de Piso. N: endurecimiento
  (`concurrencia_acceso.sh`, tiempos parejos), reporte y documentación.

Cada tanda cierra con `lint`, `tipos`, `formato:verificar`, `pruebas`, `BASE_REF=origin/develop npm
run verificar`, `build`, `bd:todo` y la suite e2e completa.

## 6. Decisiones tomadas por el orquestador (avisadas a Ángel)

1. El apagado a los 10 fallos cuenta solo fallos desde otros equipos; el teléfono propio nunca se
   apaga, solo espera más (10, 20, 40, 60 min).
2. El PIN de 4 de hoy sigue valiendo en la computadora del piso hasta que se apaguen los enlaces;
   nunca sirve para entrar en un equipo nuevo.
3. La matrícula del médico de base queda pendiente en «Agregar personas» y se completa en Plantilla.
4. Equipo recordado sin uso: PIN a los 30 días, cierre a los 180.
5. Dirección `…/h/<código-del-hospital>`.
6. Tope del hospital: 200 fallos por hora.

## 7. Riesgos

- Los enums nuevos cambian `src/tipos/bd`; algún `switch` exhaustivo de Piso puede romper `tipos`.
- Una 07xx de Piso fusionada después de 0800 la rechazaría `verificar-migraciones`.
- `app.servicio_id()` nulo para la colegiada toca una función crítica en rendimiento: medir
  `censo_del_dia`.
- Un PIN obvio solo se frena en el servidor de la app (SQL recibe el prehash).

## 8. Ajuste por las decisiones de Quirófano (sustituye lo de colegiada y moderador en §1, §2 y §5)

**Moderador: cuenta propia y nombramiento como membresía.**
- `moderador` en `tipo_personal`. Check de 0082: `auth_user_id is null or tipo in
  ('jefe','medico_base','moderador')`. Instalación por enlace de un solo uso:
  `fn_puede_instalar_suplente` → `fn_puede_instalar_cuenta(persona)` (instalan el jefe titular del
  anfitrión o un moderador vigente, solo a personas de la colegiada). Mismo segundo factor que el
  jefe (passkey, 12 h, PIN de 4 de 0597).
- `public.moderadores_colegiada (id, unidad_id, servicio_id anfitrión, personal_id,
  personal_servicio_id, desde, anulado_en, nombrado_por)`, llave `(personal_id,
  personal_servicio_id)` a `personal (id, servicio_id)`; misma unidad por llave compuesta a
  `servicios (id, unidad_id)`; RLS forzada; «conservar».
  - Jefe con cuenta en un servicio que ya usa la app: se le nombra sobre su propia fila (sin segunda
    cuenta); con `app.jefe()` sigue viendo solo su servicio.
  - Persona sin cuenta en la app: fila `personal` de tipo `moderador` en el anfitrión; `app.jefe()` y
    `app.servicio_id()` nulos; no ve nada de Piso.
- `app.moderador()`: fila de personal de la cuenta autenticada con membresía vigente y segundo
  factor; no depende de `tipo`. `app.fn_nombrar_moderador(persona, servicio_de_la_persona)`,
  `app.fn_quitar_moderador(id)` (jefe titular del anfitrión o moderador vigente).
- `fn_estado_cuenta` y `/entrar` agregan `grupo`. El moderador sin jefatura cae en `RUTA_COLEGIADA`
  (constante; Acceso deja un marcador `/colegiada`).

**Anfitrión.** `privado.colegiada_anfitrion (unidad_id unique, servicio_id)`: una colegiada por
unidad, sembrada por operador o por el jefe que la estrena; nunca del cliente. Ahí cuelgan las filas
`personal` de la colegiada y de los moderadores sin cuenta en otro servicio.

**Alta en bloque para Quirófano (reemplaza `fn_agregar_colegiada`).**
- `app.fn_alta_colegiada_en_bloque(p_personas jsonb) → table (referencia uuid, personal_id uuid,
  codigo text, ya_existia boolean)`; cada elemento `{referencia uuid, nombre text, grupo
  'colegiada_medico'|'colegiada_asistente', servicio_origen_nombre text}`. La llama el jefe titular
  del anfitrión o un moderador. Idempotente por `(servicio_id, referencia_externa)` (texto opaco en
  `colegiada_miembros.referencia_externa`, índice único).
- `app.fn_nuevo_codigo_alta(persona)` y `app.fn_dar_codigo_pin(persona)`: para la colegiada, también
  el moderador. `app.fn_baja_colegiada(persona)`, `app.fn_cambiar_datos_colegiada(persona, nombre,
  grupo, servicio_origen_nombre)`.
- Referencias en un solo sentido: Quirófano guarda `personal_id` (llave desde 0850+); Acceso no
  menciona ningún objeto 0850+.
- La hoja imprimible es componente reutilizable `src/app/(personal)/_acceso/HojaCodigos.tsx`
  (`{nombre, grupo, codigo, venceEn}[]` + dirección del hospital).
- En Jefatura › Accesos, el filtro «Colegiada» solo lista.

**Contrato (definitivo).** `app.contexto_acceso() → (personal_id, nombre, unidad_id, grupo,
servicio_id, servicio_anfitrion_id, servicio_origen_nombre, via, es_moderador)`;
`app.unidad_de_acceso()`; `app.servicio_colegiada()`; `app.es_moderador()`. App:
`src/lib/datos/acceso.ts` exporta `contextoAcceso(cliente)`, `exigirGrupo(grupos)`, `esModerador`.
La colegiada y el moderador sin jefatura no leen nada de Piso (prueba SQL tabla por tabla). El enlace
público semanal es de Quirófano: ruta pública, sin sesión de dispositivo.

**0810** contiene: `colegiada_anfitrion`, `colegiada_miembros` (con `referencia_externa`),
`moderadores_colegiada`, check de cuenta, `app.moderador()`, `fn_puede_instalar_cuenta`, alta en
bloque, contrato v2 y el filtro de tipo en lecturas de Piso. **Adelanto:** las firmas del contrato y
de `fn_alta_colegiada_en_bloque` se publican como stubs en 0800 (devuelven los grupos actuales o
rechazan con 42501) para que Quirófano programe contra ellas.

**Confirmado por Quirófano (9-dic):** le basta `referencia` uuid opaca y `servicio_origen_nombre`
texto. Dos peticiones aceptadas para 0810: (1) `fn_cambiar_datos_colegiada` cambia grupo y
`servicio_origen_nombre` sin generar código nuevo; (2) `app.contexto_acceso()` devuelve
`servicio_anfitrion_id` también para médicos de base, residentes y jefe cuando su servicio es el
anfitrión de la unidad.

## 9. Como quedó construido (cierre, 10 dic)

Rama `acceso-cierre` (desde `acceso`); reporte `docs/estado/reportes/acceso-cierre.md`. Lo que
cambió respecto a este plan:

**Migraciones.** Además de 0800–0810: **0811** (lo que `/entrada` pide a la base:
`hospital_de_codigo`, `revisar_codigo`; el boleto solo se canjea en el equipo para el que se
emitió), **0812** (dirección del hospital para la hoja), **0813** (candidatos a moderador y
hospital de la colegiada), **0814** (`codigo_vencio_en` en `accesos_del_servicio` y
`personas_de_la_colegiada`; `maximo` en `mis_equipos`) y **0815** (rotación de la pimienta).
Siguiente libre: 0816.

**Contrato con Quirófano (firmas reales).**
- `app.contexto_acceso() → (personal_id, nombre, unidad_id, grupo, servicio_id,
  servicio_anfitrion_id, servicio_origen_nombre, via, es_moderador)`; `app.unidad_de_acceso()`,
  `app.servicio_colegiada()`, `app.es_moderador()`.
- `app.fn_alta_colegiada_en_bloque(p_personas jsonb) → table (referencia uuid, personal_id uuid,
  vence_en timestamptz, ya_existia boolean)`: devuelve **`vence_en`, no el código**. Cada elemento
  lleva `{referencia, nombre, grupo, servicio_origen_nombre, huella}`; `huella` (64 hex) es la del
  código que genera el servidor con la pimienta. Por eso Quirófano no la llama desde el
  navegador: en el servidor, como `agregarALaColegiada` (`src/lib/servidor/colegiada.ts`), pide
  los códigos a `codigosParaModerador` (`privilegiado/codigos-colegiada.ts`, que primero comprueba
  al moderador), manda sus propias `referencia` y con la respuesta arma las tiras de
  `_acceso/HojaCodigos.tsx` (el código en claro solo vive en esa respuesta).
- `app.fn_nuevo_codigo_alta(p_persona, p_huella bytea)` y `app.fn_dar_codigo_pin(p_persona,
  p_huella bytea)` devuelven `timestamptz` (vence); `app.fn_anular_codigo(p_persona) → integer`.
  `app.fn_cambiar_datos_colegiada(p_persona, p_nombre, p_grupo, p_servicio_origen_nombre)`,
  `app.fn_baja_colegiada(p_persona)`, `app.fn_nombrar_moderador(p_persona, p_servicio) → uuid`,
  `app.fn_quitar_moderador(p_id)`, `app.fn_alta_moderador(p_nombre) → uuid`,
  `app.fn_estrenar_colegiada() → uuid`, `app.personas_de_la_colegiada()`,
  `app.moderadores_de_la_colegiada()`.
- `src/lib/datos/acceso.ts` exporta `contextoAcceso(cliente)`, `esModerador(cliente)`,
  `exigirGrupo(grupos)`, `pantallaDelGrupo(contexto)` y `dentroDeGrupos(...)`; `RUTA_COLEGIADA`
  vive en `src/lib/acceso/colegiada.ts`. `app.fn_agregar_colegiada` (§2) no existe: la reemplazó
  el alta en bloque (§8).

**Otras firmas que cambiaron.** `app.fn_agregar_personas(p_nombres, p_huellas bytea[], p_grupo,
p_fin)`; `app.canjear_codigo(p_hospital, p_huella, p_equipo, p_navegador, p_ip) → (resultado,
persona, nombre, tipo, boleto)`; `app.canjear_boleto(p_boleto, p_usuario, p_recordar,
p_equipo)`; `app.entrar_con_passkey(p_hospital, p_credencial, p_contador, p_equipo, p_navegador,
p_ip)`.

**Desviaciones.**
- Foto de perfil solo para la gente de Piso (la colegiada no tiene foto ni ese paso), no
  «opcional para la colegiada».
- El máximo de equipos recordados es el parámetro `dispositivos_por_persona` del servicio (2 de
  fábrica), también en los textos («Mis equipos · N de M»).
- Búsqueda en la computadora del piso: 60 / 10 min por computadora (no 30).
- Pimienta: la versión no es un número que se lleve a mano; se deriva de la pimienta (HMAC, 2…32767)
  y viaja en el prehash (`«<hex>:<v>»`, y `«,<hex>:<v_ant>»` durante una rotación). Los códigos no
  guardan versión: se buscan con la huella de las dos. Ver `.env.example` para rotar.
- Freno por IP, además de PIN y código, en buscar nombre, huella en equipo nuevo y `/h`.
- Pantallas de acceso con `Cache-Control: no-store` y `Referrer-Policy: no-referrer` desde el proxy.
- La hoja de la colegiada usa la misma hoja de Jefatura (`_acceso/HojaCodigos.tsx`, en su diálogo).

### 9.1 Códigos por Telegram: base y entrada (tanda `acceso-telegram-base`, 10 dic)

Origen: `docs/especificacion/origen/acceso.md` «Códigos por Telegram (10 dic 2026)» y la maqueta
`docs/especificacion/origen/maquetas/acceso-telegram.html` (secciones 2, 4B y 7). Migración
**0816** (siguiente libre: 0817).

**Cambio de formato de los códigos.** Los dos códigos de un solo uso (alta, 7 días; PIN nuevo, 10
minutos) son ahora de **8 números** (`src/lib/acceso/codigos.ts`; se escriben «0000 0000»; desde
el 10 dic son de 4, §9.4). La
huella NO cambia de fórmula (`HMAC-SHA256(ACCESO_PIMIENTA, 'codigo:' ‖ CÓDIGO)`), así que el campo
`huella` del alta en bloque de Quirófano sigue igual. Lo que cambia es la búsqueda: el código ya no
encuentra a la persona; se elige primero a la persona (la búsqueda de nombre de la entrada) y el
código se compara solo contra los de ESA persona. La huella deja de ser única por unidad. Los
códigos de letras vigentes al aplicar 0816 se anulan (`anulado_motivo = 'formato'`).

- `app.revisar_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea) →
  (resultado, nombre, tipo, restantes)` y `app.canjear_codigo(p_hospital, p_persona, p_huella,
  p_equipo, p_navegador, p_ip) → (resultado, persona, nombre, tipo, boleto, restantes)` [solo
  service_role]. `resultado`: `ok`, `incorrecto` (con `restantes` 1–4), `anulado` (el quinto
  fallo, o un código anulado por fallos), `vencido` (también reemplazado o anulado por la
  jefatura), `usado`. Se retiran las versiones sin persona y `app.codigo_de`.
- Fallos por persona (`privado.codigo_fallos`): al quinto se anulan sus códigos vigentes, evento
  `codigo_anulado_fallos`, aviso a la jefatura y a la persona si tiene un equipo abierto. Un código
  correcto o uno nuevo dejan la cuenta en cero. La persona inexistente, de otra unidad o sin acceso
  cuenta igual (en `privado.limites_intentos`) y recibe las mismas respuestas.

**QR de la hoja.** Lleva a la persona y su código en el fragmento:
`/h/<hospital>#p=<uuid sin guiones>&c=<8 números>`. El fragmento no llega al servidor ni al
Referer; el navegador lo conserva al seguir la redirección a `/entrada`, que lo lee, lo manda por
acción de servidor y lo borra con `history.replaceState`. Se quitaron `?c=` y la cookie `gd_codigo`.

**Teléfono.** `privado.telefonos_personal` (10 dígitos; el +52 lo pone el servidor). Solo por
función: `app.telefono_de(p_persona) → text` y `app.fn_poner_telefono(p_persona, p_telefono) →
text` (tapado; nulo o '' quita) [authenticated; jefe/suplente su gente de Piso, moderador su
colegiada]. Único entre personas activas del servicio (23505). Eventos `telefono_cambiado` /
`telefono_quitado` con el tapado y quién.

**Alta en bloque con teléfono.** `app.fn_agregar_personas(p_nombres, p_huellas, p_grupo, p_fin,
p_telefonos text[] default null)` y `app.fn_alta_colegiada_en_bloque(jsonb)` (misma firma y
resultado; campo nuevo opcional `"telefono"` por elemento). Errores 22023 por renglón («Renglón 3:
el teléfono lleva 10 números», «Renglones 2 y 5: el mismo teléfono», «Persona 4: ese teléfono ya es
de otra persona del servicio»).

**Bitácora de envíos.** `public.envios_codigo` (persona, tipo de código, canal `telegram` |
`compartido` | `hoja`, estado `pendiente` | `entregado` | `sin_telegram` | `fallo` | `sin_saldo` |
`compartido`, `proveedor_id`, últimos 4 del teléfono, quién y cuándo; nunca el código ni el
teléfono). La lee la jefatura (política) y el moderador (función). `app.fn_registrar_envio(p_persona,
p_tipo, p_canal, p_estado, p_proveedor_id default null) → uuid`, `app.fn_actualizar_envio(p_envio,
p_estado) → boolean`, `app.envios_del_servicio(p_limite default 100)`,
`app.envios_de_la_colegiada(p_limite default 100)`. `app.accesos_del_servicio()` y
`app.personas_de_la_colegiada()` agregan `tiene_telefono`, `telefono_tapado`, `envio_canal`,
`envio_estado`, `envio_en` (último envío del código vigente).

**Servidor.** `src/lib/servidor/privilegiado/telegram-codigos.ts` (Telegram Gateway:
`checkSendAbility` y luego `sendVerificationMessage` con su `request_id`, sin reintentos; `ttl`
3600 el de alta y 600 el de PIN; sin `TELEGRAM_GATEWAY_TOKEN`, «no configurado»),
`privilegiado/sello-codigo.ts` (el código cifrado para «No le llegó: ver el código») y las acciones
de `src/lib/servidor/envio-codigos.ts` para la tanda de pantallas.

### 9.2 Proveedores (tanda `acceso-proveedores`, base; 10 dic)

Origen: `docs/especificacion/origen/acceso.md` «Grupo «Proveedores» (10 dic 2026)» y la nota de
coordinación con Quirófano. Migraciones **0818** (valores de enum: `tipo_personal.proveedor` y
`ambito_acceso.proveedor`; van solos porque Postgres no deja usar un valor nuevo en la misma
transacción) y **0819** (todo lo demás). Las pantallas de Jefatura › Accesos para proveedores son de
la tanda siguiente; las acciones de servidor ya están.

**Modelo.** El proveedor de material es una fila de `public.personal` de tipo `proveedor` en el
servicio que lo da de alta, con su fila en `public.proveedores_miembros (personal_id, unidad_id,
servicio_id, tipo, empresa_nombre, referencia_externa uuid, creado_por, …)` (llave compuesta a
`personal (id, servicio_id, tipo)` y a `servicios (id, unidad_id)`; RLS forzada; la lee directo solo
la jefatura de su servicio; «conservar» en el vaciado). `referencia_externa` es la `referencia` de
Quirófano: el id de su tabla de proveedores, o sea **la empresa**, así que NO es única (varias
personas de la misma empresa la comparten); es opcional. Lo dan de alta, le cambian datos y lo dan
de baja **solo el jefe titular o el suplente** del servicio de la sesión (ni el moderador ni un
médico de base). Sin foto de perfil y sin computadora del piso.

**Blindaje (como la colegiada).** Toda sesión de un proveedor nace con ámbito `proveedor`
(disparador `app.sesion_de_proveedor`; rechaza la computadora del piso, un compartido, un enlace y
el ámbito `proveedor` sin proveedor). Para esa sesión `app.servicio_id()`, `app.unidad_id()` y
`app.personal_declarado()` son nulos: lee cero filas de Piso y de la colegiada (prueba 818, tabla por
tabla). Piso no lo ve (Plantilla, `accesos_del_servicio`, «ya estaba», búsqueda del piso) ni la
colegiada (`personas_de_la_colegiada`).

**Contrato para Quirófano.**
- `app.contexto_acceso() → (personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id
  uuid, servicio_anfitrion_id uuid, servicio_origen_nombre text, via text, es_moderador boolean,
  referencia uuid, empresa text)`. **Cambio de forma:** `referencia` y `empresa` se agregan al final
  (las demás columnas siguen igual y en el mismo orden). Para un proveedor: `grupo = 'proveedor'`,
  `servicio_id` **nulo** (no tiene Piso), `servicio_anfitrion_id` y `servicio_origen_nombre` nulos,
  `via = 'sesion'`, `es_moderador = false`, `referencia` = la uuid que se le dio en el alta (o nula),
  `empresa` = el nombre de su empresa. La colegiada también trae su `referencia` (empresa nula); los
  demás, las dos nulas.
- `app.unidad_de_acceso() → uuid`: la unidad del proveedor (sin cambio).
- `app.servicio_proveedor() → uuid` (nueva, análoga a `app.servicio_colegiada()`): para el proveedor,
  el servicio que lo dio de alta; para el jefe o el suplente (cuenta), el suyo (el que administra a
  sus proveedores); nulo para todos los demás. Con ella filtra Quirófano las solicitudes de material
  en sus políticas.
- La referencia se **pasa** en el alta (`"referencia"` de cada elemento de
  `app.fn_alta_proveedores_en_bloque`, o la acción `agregarProveedores`) y se cambia con
  `app.fn_cambiar_datos_proveedor`; se **lee** en `app.contexto_acceso().referencia` (en la app,
  `contexto.referencia` de `src/lib/datos/acceso.ts`) y, para la jefatura, en
  `app.proveedores_del_servicio().referencia`.
- App: grupo `proveedor` en `GRUPOS_ACCESO`; `exigirGrupo(["proveedor"])`; `pantallaDelGrupo` lo
  manda a `RUTA_PROVEEDOR = "/proveedor"` (`src/lib/acceso/proveedor.ts`). El proxy deja a una sesión
  de proveedor solo en `/proveedor`, `/mi-acceso`, `/bienvenida` y `/desbloquear` (cualquier otra
  pantalla del personal lo regresa a `/proveedor`) y saca de `/proveedor` a todos los demás (cada
  quien a su pantalla; sin sesión, `/sin-acceso`).
- **Hueco reservado:** `src/app/(personal)/proveedor/VistaProveedor.tsx` tiene
  `<section data-reservado-quirofano aria-label="Solicitudes de material">` con un texto discreto
  («Aquí verás las solicitudes de material.»). Quirófano reemplaza su contenido; el saludo, la
  empresa, los avisos y la fila «Mi acceso» son de Acceso.

**Funciones de la jefatura (jefe titular o suplente; el servicio sale de la sesión).**
- `app.fn_alta_proveedores_en_bloque(p_personas jsonb) → table (orden integer, personal_id uuid,
  nombre text, ya_estaba boolean, vence_en timestamptz)`; cada elemento `{nombre (3–200),
  empresa_nombre (1–120), huella (64 hex, la del código de alta que genera el servidor), telefono?
  (10 números, como 0816), referencia? (uuid)}`, de 1 a 200. `ya_estaba`: ya hay un proveedor activo
  del servicio con ese nombre (sin acentos ni mayúsculas): sin código nuevo ni cambio de datos. Todo
  o nada; errores 22023 por persona («Persona 2: el teléfono lleva 10 números»).
- `app.fn_cambiar_datos_proveedor(p_persona uuid, p_nombre text, p_empresa_nombre text, p_referencia
  text) → void`: nulo = no cambia; `p_referencia = ''` la quita.
- `app.fn_baja_proveedor(p_persona uuid) → void`: cierra sus equipos, apaga sus huellas o caras y
  anula sus códigos; idempotente.
- `app.proveedores_del_servicio() → table (personal_id, nombre, empresa_nombre, referencia uuid,
  activo, estado, tiene_pin, codigo_tipo, codigo_vence_en, ultimo_ingreso, equipos,
  codigo_vencio_en, tiene_telefono, telefono_tapado, envio_canal, envio_estado, envio_en)`; `estado`:
  `baja` | `pin_apagado` | `codigo_vencido` | `falta_pin` | `activo`.
- Con las funciones de siempre (porque `app.persona_para_codigo` ahora incluye a los proveedores del
  servicio): `fn_nuevo_codigo_alta`, `fn_dar_codigo_pin` (huella del jefe de hace menos de 5 min),
  `fn_anular_codigo`, `fn_cerrar_equipos_de`, `telefono_de`, `fn_poner_telefono`,
  `fn_registrar_envio`, `fn_actualizar_envio`, `pines_bloqueados` y `fn_desbloquear_pin`. Sus envíos
  salen en `envios_del_servicio`.
- Servidor: `src/lib/servidor/proveedores.ts` (`agregarProveedores`, que devuelve el código en claro
  una sola vez; `cambiarDatosProveedor`, `bajaProveedor`, `leerProveedores`); los códigos sueltos, el
  teléfono y los envíos, con `codigos-jefatura.ts` y `envio-codigos.ts`.

**El proveedor desde su teléfono.** Entra por la dirección de su hospital (búsqueda: grupo
`proveedor`, detalle = su empresa; nombre + PIN, huella o código), crea su PIN en `/bienvenida` (sin
foto ni «computadora del piso»), ve `/mi-acceso` (su PIN, su huella y sus equipos; sin foto ni tema)
y cierra sus accesos. Sus avisos: `app.avisos_del_proveedor()` y `app.fn_marcar_aviso_proveedor(
p_aviso uuid) → boolean` (42501 desde otra sesión).

### 9.3 Códigos por Telegram: pantallas (tanda `acceso-telegram-pantallas`, 10 dic)

Maqueta `acceso-telegram.html`, secciones 1, 3, 4A, 5 y 6. Migración **0817** (siguiente libre:
0818, reservada para Proveedores).

**Pantallas (piezas comunes en `src/app/(personal)/_acceso/`).** `AgregarYEnviar.tsx` (un renglón
por persona con nombre y teléfono, revisión al escribir con `src/lib/acceso/formulario-personas.ts`,
«Pegar una lista de nombres», «Revisa antes de enviar», «Enviando códigos…» y el resultado con
«Entregados» / «Faltan por entregar», reintento, sondeo corto de los pendientes e «Imprimir hoja
(N)» solo de los que faltan), `Compartir.tsx` (`navigator.share` o «Copiar mensaje», y «¿Le
enviaste su código a …?»), `MandarCodigo.tsx` (PIN nuevo con huella y alta, «Código enviado…»,
«No le llegó: ver el código», «Anular este código», variante sin Telegram), `CambiarTelefono.tsx`
y `PiezasEnvio.tsx`. Jefatura › Accesos y `/colegiada` solo ponen sus campos (grupo y «Termina el»;
grupo y servicio de origen) y su acción. En las listas, donde iba «Código hasta el…», va cómo va la
entrega («Entregado por Telegram · 10:42», «Falta entregar su código»). Sin
`TELEGRAM_GATEWAY_TOKEN`, el botón es «Agregar» y todo queda en «Faltan por entregar».

**Arreglos.** El sello lleva el servicio y la unidad de quien lo creó (`servicioId` nulo: el
moderador de esa unidad) y solo lo abre la jefatura de ESE servicio o un moderador de ESA unidad,
si aún administra a la persona. 0817: al quinto fallo, evento y avisos solo si se anuló un código
vigente; las cuentas de fallos (`privado.codigo_fallos` y `codigo_persona:*`) caducan cada día UTC y
la tarea diaria borra las viejas de su unidad; estado `codigo_anulado` («Código anulado: mándale
otro») en `app.accesos_del_servicio()` y `app.personas_de_la_colegiada()` (misma firma), que es como
se entera el moderador.

**Pruebas.** El proveedor simulado (`TELEGRAM_GATEWAY_SIMULADO=1`, solo fuera de Vercel) responde por
los dos últimos números del teléfono (…91 sin Telegram, …92 falla la primera vez, …93 sin saldo,
…94 pendiente y luego entregado). `e2e/acceso-telegram.spec.ts` y las capturas
`e2e/capturas-acceso-telegram.spec.ts` (con `CAPTURAS_ACCESO=1`) en
`docs/especificacion/origen/capturas/acceso-telegram/`.

### 9.4 Códigos de 4 números (decisión del jefe, 10 dic)

Origen: `docs/especificacion/origen/acceso.md`, «Código de un solo uso de 4 números». El código de
alta y el de PIN nuevo pasan de 8 a **4 números**; el PIN personal sigue de 6. El largo se fija en
un solo lugar (`LARGO_CODIGO` en `src/lib/acceso/codigos.ts`) y de ahí salen la generación, la
forma, el campo de captura (`maxlength` 4, `0000`, `inputmode=numeric`,
`autocomplete="one-time-code"`), los textos, el mensaje para compartir, la hoja y el QR. Se escribe
«0000», sin espacio. Al generarlo se evitan los triviales con la misma regla del PIN de 4 del jefe
(`pinObvio`: 0000, 1234, 1212, 1122, 2580, años): si sale uno, se genera otro al azar. Telegram
Gateway acepta de 4 a 8 números. Sin migración: la base solo guarda la huella (la fórmula no
cambia) y no revisa el largo. Lo que protege a un código corto sigue igual: atado a la persona
(nombre primero), anulado al quinto fallo, un solo uso, vencimiento (7 días y 10 minutos) y los
frenos por equipo, unidad e IP. Lo dicho arriba sobre «8 números» queda sustituido por esto.

### 9.5 Proveedores en Jefatura, «Entregar códigos» y acceso estandarizado (tanda `acceso-proveedores-pantallas`, 10 dic)

Origen: `docs/especificacion/origen/acceso.md`, «Grupo «Proveedores»», «PIN de 6 definitivo y acceso
estandarizado» y las decisiones del 10 dic («1A, y apruebo la sección 9»); maqueta
`acceso-telegram.html`, sección 9. Migración **0820** (siguiente libre: 0821). Reporte:
`docs/estado/reportes/acceso-telegram-proveedores.md`.

**0820.** `app.nombres_de_proveedores_con_equipo() → table (personal_id uuid, nombre text,
empresa_nombre text)` [authenticated]: para Jefatura › Dispositivos, el nombre y la empresa de los
proveedores del servicio de la sesión con una sesión abierta (la RLS de `personal` no los deja ver);
solo jefe o suplente (`app.exigir_jefatura_de_proveedores`, 42501 a los demás). Y
`app.proveedores_del_servicio()` (misma firma) agrega el estado `codigo_anulado`, como el personal
desde 0817. Prueba `supabase/tests/820_acceso_proveedores_pantallas.sql` (dos unidades: la vecina no
ve nada; tampoco otro servicio de la misma unidad).

**Pantallas.** En Jefatura › Accesos los proveedores son `PersonaAcceso` de grupo `proveedor`
(detalle = empresa) y usan el MISMO renglón, menú (`accionesDe`, más `cambiar_datos`) y ficha
(`FichaAcceso`, más la vista `datos`: `CambiarDatosProveedor.tsx`) que el personal. «Agregar
proveedores» (`AgregarProveedores.tsx`) es `_acceso/AgregarYEnviar.tsx` con el campo
`CampoEmpresa.tsx` (sugerencias con `empresasParaSugerir`; al guardar, `empresaElegida` conserva el
nombre y la referencia de Quirófano de una empresa existente; una empresa nueva va sin referencia).
`AgregarYEnviar` gana `titulo`, `faltaEnCampos`, `textoYaEsta` y `dondeYaEstan`, y su resultado se
separó en `useEnvios` + `VistaResultado`, que también usa `EntregarCodigos` (mismo archivo).

**Servidor** (`src/lib/servidor/envio-codigos.ts`). `agregarProveedoresYEnviar(personas, empresa,
referencia, porTelegram)`: como `agregarPersonasYEnviar` (alta con `fn_alta_proveedores_en_bloque` vía
`agregarProveedores`, envío por Telegram, bitácora y sello); exige sesión de jefatura. 
`entregarCodigosFaltantes(porTelegram)`: el servidor lee `app.accesos_del_servicio()` y a cada
persona del personal en `falta_pin`, `codigo_vencido` o `codigo_anulado` (hasta 200) le crea un código
de alta nuevo y, si tiene teléfono y Telegram está configurado, se lo manda; devuelve lo mismo que el
alta (código en claro una vez, sello, estado del envío). Se retiró `nuevosCodigosAlta` («Imprimir
códigos para los N»). Los mensajes para compartir también encuentran a los proveedores.

**Estandarización revisada** (médico de base, residente, colegiada y proveedor): misma `/h` →
`/entrada` (nombre primero, PIN de 6 en casillas, código de `LARGO_CODIGO` = 4), misma
`/bienvenida`, mismo `/desbloquear` y `/mi-acceso`. Corregido: «Mi acceso» decía a la colegiada y
al proveedor que su PIN sirve «en la computadora del piso» (ahora los mismos textos que la
bienvenida); los proveedores tenían otros tonos de estado (`ESTADOS_PROVEEDOR`) y les faltaba «Código
anulado»; las iniciales no quitaban «Lic.», «Ing.», «Enf.». Diferencias que quedan (aprobadas): cuenta
con contraseña de jefe, suplente y moderador; foto (residentes sí, colegiada y proveedores no); PIN
anterior de 4 de la transición. Sin cambiar (no es entrada de esos grupos, se reporta): el PIN de 4 de
la cuenta del jefe (0597).

## 10. Auditoría de arranque (10–11 dic 2026; 0822–0826)

Origen: `docs/especificacion/origen/acceso.md`, «Arranque y auditoría externa». Regla: nada del acceso
depende de un paso manual; lo que vive fuera se comprueba al desplegar.

- **0822** · `privado.codigos_hospital` se llena solo: disparador en `public.unidades` (misma
  transacción), código al azar de 12 símbolos sin ambiguos (`app.codigo_hospital_al_azar`), guarda
  diferida «nunca sin dirección», siembra para las unidades existentes y
  `app.fn_cambiar_direccion_hospital()` (jefe titular).
- **0823** · `privado.transicion_acceso.enlaces_hasta` nulo hasta el primer canje de un boleto con
  código o PIN del servicio (disparador en `privado.boletos_acceso`); `transicion_vigente` es cierto sin
  plazo. El resumen de la jefatura trae `hoy`, `plazo_iniciado` y `con_enlace`.
- **0824** · `comprobar_pin` y `comprobar_codigo` responden `configuracion` cuando la versión de
  pimienta guardada no viene en la petición (sin contar nada). Las huellas de código llevan 2 bytes de
  versión (34/68). `privado.codigos_acceso.fallos` por código, sin reinicio; `codigo_persona:` dura 8
  días; tope diario de 30 por unidad que avisa. `privado.codigo_fallos` deja de usarse. Los vivos
  sin versión se anulan (`clave`) con aviso por servicio y «Código anulado» en las listas;
  `app.fn_version_de_codigos` pone la versión a los de un alta en bloque. Al apagar un PIN se avisa
  también a la jefatura.
- **0825** · `buscar_personas` sin grado ni guardia. Freno de `entrar_con_pin` (cuarta auditoría):
  pareja (persona, origen) con 4 intentos al momento y luego 0 h, 2 h, 8 h, 24 h; contados solo los
  4 primeros de la pareja en un origen no barrido (10 contados por origen en 7 días); presupuesto de
  lo no contado (100 por unidad y 10 por persona en 24 h; dos intentos de gracia por pareja);
  avisos `origen_frenado`, `tope_pin_frenados` (urgente), `pin_persona_frenada`, `freno_ip_lleno`;
  origen IPv6 por /48 (también en el servidor); candados origen → persona → pareja → `pines` →
  `pin_fallos` y borrado de parejas con SKIP LOCKED (sin interbloqueos); `fn_quitar_espera_colegiada`
  para el moderador; `app.freno_por_ip` y `app.registrar_freno_ip`; la tarea diaria limpia también
  lo que no lleva unidad. Matriz de escenarios: `supabase/tests/825_acceso_frenos_escenarios.sql`.
- **0826** · `app.salud_acceso()` (service_role, agregado) y `app.salud_acceso_del_servicio()`
  (jefatura; trae `limite_anonimos`) y `app.registrar_limite_anonimos` (429 de Supabase). En la app:
  `privilegiado/salud-acceso.ts`, `/api/salud`, `scripts/humo.mjs` y el aviso rojo de Jefatura ›
  Accesos.
- **0827** · `app.primer_arranque` con la zona de fábrica y `app.recuperar_jefe` con la zona de la
  unidad de su jefe, sin «limit 1».
- **0828** · Orígenes de confianza (quinta auditoría; 0822–0827 quedan como estaban). Un disparador
  en `privado.boletos_acceso` apunta cada entrada buena con IP (`origen_exito:<unidad>:<red>:<persona>`,
  por día; IPv6 por /64; al aplicar se toman los boletos de 7 días). `app.es_origen_de_confianza`
  (5 personas en 7 días) y `app.origen_de_confianza(p_hospital, p_ip)` [service_role]: null si el
  hospital no existe. `entrar_con_pin` (drop y create, misma entrada, más `comprobado`): en una red
  de confianza solo la escalera de la pareja; fuera, techo diario de unidad de 30 contados
  (`pin_contados_fuera:`) y 100 sin contar (y 10 por persona), luego `en_espera`; desde un equipo
  ajeno nadie pasa de 4 fallos (sin pausa ni apagado); una pareja anterior al PIN
  (`pines.actualizado_en`) no cuenta; sin «gracia» ni «primer intento por origen». `revisar_codigo`
  y `canjear_codigo` (drop y create) con `comprobado` (`app.hay_codigo_que_probar`);
  `intento_de_codigo` sin el tope de 600 por hora de la unidad. `app.con_prefijo` (rango
  `~>=~`/`~<~`, incorporable, sin `strict`) en `liberar_frenos_de_persona`, la confianza y la tarea
  diaria; `origen_de_ip` lleva `::ffff:a.b.c.d` a la IPv4; `registrar_freno_ip` un aviso al día por
  servicio; `version_de_codigos_nuevos(p_unidad, …)` con la unidad del contexto de la sesión. En el
  servidor (`privilegiado/entrada.ts`): primero `origen_de_confianza`, luego el freno por IP (clave
  con el hospital; ×10 en red de confianza; comprobados y no comprobados aparte), sin freno de
  búsqueda por equipo (está en la base), y sin IP en producción (Vercel o `ACCESO_EXIGIR_IP=1`) no
  hay entrada. Matriz: `supabase/tests/828_acceso_frenos_confianza.sql` (C1–C10; fallaban todos
  sobre 0827).
