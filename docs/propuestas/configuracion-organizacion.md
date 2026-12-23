# Organización de la configuración — propuesta

**Estado:** **aprobada por Ángel el 17-dic-2026** (las siete partes como en la maqueta y las cuatro recomendaciones de la sección 7). Construcción pendiente de coordinar con Quirófano y Piso.
**Fecha:** 17-dic-2026 · **Maqueta:** `docs/maquetas/configuracion-organizacion.html`

## 1. El problema

Ángel: la configuración «ya se hizo demasiado grande, está demasiado pesada y regada por todas partes… se va a perder fácilmente».

Lo que confirma el inventario (hecho sobre `develop`, con lo que reportaron Piso, Acceso, Material y Telegram):

1. Hay **dos «Configuración»** con el mismo engrane: la de Jefatura y la de Quirófano.
2. **Dar de alta a una persona tiene tres puertas** (Médicos de base o Residentes › Alta; Accesos › Agregar personas; la colegiada), cada una con datos distintos. El acceso de una misma persona se ve en tres pantallas (ficha de plantilla, ficha de accesos, dispositivos).
3. **La colegiada está en cinco lugares**; los moderadores solo se nombran en uno, y la lista de personas cambia de sitio según si el quirófano ya se estrenó.
4. **«Servicio» es un cajón** con más de 20 bloques en una pantalla.
5. **Lo del hospital está mezclado con lo del servicio**: tipo de hospital, dirección para entrar e identidad.
6. **El logo** hoy lo cambia también el suplente, se guarda por servicio, y el acta de la colegiada sale con el logo de quien la imprime (o sin logo).
7. **«Turnos» significa tres cosas** (atención de la jefatura, quirófano, turno laboral).
8. Hay ajustes del servicio **fuera** de Configuración (columnas oficiales del censo) y la cuenta propia está partida («Mi acceso», «Tema», «PIN de la computadora»; el jefe no tiene «Mi acceso»).

## 2. Decisiones de Ángel (17-dic, entrevista)

| Decisión | Respuesta |
|---|---|
| ¿Una sola Configuración? | **Sí, una sola**, con un atajo desde Quirófano a su parte. |
| ¿Cómo ver a las personas? | **Pestañas por tipo** dentro de «Personas y acceso». |
| ¿Quién cambia logo y membrete? | **Solo el jefe titular**; los demás lo heredan (incluida el acta de la colegiada). |
| ¿Qué ve el moderador que no es jefe? | **Solo lo de la colegiada.** |

Dicho antes por Ángel y respetado aquí: «todo en un panel nada más… no tiene sentido la misma lista dos veces»; lista + editor (opción A) para personas y salas; Configuración «al fondo», un renglón con engrane; «el residente no configura nada»; el encargado «ya tiene demasiada sobrecarga de configuración».

## 3. La propuesta: una Configuración, siete partes

Un solo engrane. En computadora: lista de partes a la izquierda, contenido a la derecha y buscador. En teléfono: lista de partes; tocar abre la parte, con «‹ Configuración» para volver.

### 3.1 Personas y acceso
Pestañas: **Solicitudes · Médicos de base · Residentes · Colegiada · Proveedores · Equipos**.

- **Solicitudes** — la bandeja del autorregistro (la diseña la sesión de Acceso; aquí solo se le reserva el lugar). Personas que se registraron con el enlace del servicio y esperan autorización: autorizar o no con un toque, filtro por categoría, «Invitar con un enlace». El aviso del tablero («N personas esperan tu autorización») lleva aquí.
- **Médicos de base** y **Residentes** — lista + ficha. **Una sola alta** por pestaña (pide lo mínimo; lo demás se completa en la ficha).
- **Ficha única por persona**: Datos · Acceso (PIN, código, teléfono, Telegram, «Acceso hasta») · Equipos · Papeles (suplente por fechas, moderador) · Ausencias · Baja. Sustituye a la ficha de plantilla, la de accesos y la lista de dispositivos por persona.
- **Colegiada** — moderadores arriba (nombrar y quitar) y personas externas abajo, con su servicio de origen y su medio para el enlace semanal. Siempre en el mismo lugar, se haya estrenado o no el quirófano.
- **Proveedores** — personas de las empresas con acceso. Contratos y precios siguen en Material.
- **Equipos** — computadora del piso y equipos abiertos.

### 3.2 Hospital e identidad
Logo y membrete (**solo jefe titular**; uno para toda la aplicación) · dirección para entrar (solo titular) · tipo de hospital · horario de atención de la jefatura.

### 3.3 Piso
La pantalla «Servicio» se reparte en grupos: **Camas y censo · Guardias y rol · Alertas y umbrales · Laboratorios · Impresos y formatos · Archivo · Historial de cambios**. Ningún ajuste cambia de significado; solo de lugar.

### 3.4 Quirófano
Salas y turnos del quirófano · Servicios del hospital · Festivos · Vigencias del protocolo · Junta colegiada (ciclo, enlace público, actas).

### 3.5 Material
Catálogo de claves · Sistemas de osteosíntesis · Proveedores y contratos. Igual que hoy, como parte propia. (Ángel dijo que por ahora se queda en Jefatura y después valorará pasarlo a Administrativo.)

### 3.6 Avisos
Telegram y correo: grupos del servicio, qué avisos salen y a quién, estado del canal. **En planeación** por la sesión de Telegram; aquí solo se le reserva el lugar. El Telegram y el teléfono de cada persona van en su ficha.

### 3.7 Mi cuenta
Foto, PIN, huella o cara, mis equipos, tema, cerrar sesión. **La tienen todos**, también el jefe. Sustituye a «Mi acceso», «Tema» y «PIN de la computadora». El proveedor no tiene tema.

### Nombres que cambian
«Turnos» deja de usarse solo: **Horario de atención de la jefatura**, **Turnos del quirófano** y **Turno laboral** (en la ficha).

## 4. Quién ve qué

| Parte | Jefe titular | Suplente | Médico de base | Residente | Moderador (no jefe) | Externo de la colegiada | Proveedor |
|---|---|---|---|---|---|---|---|
| Personas y acceso | Todo | Todo, salvo nombrar suplente | — | — | Solo pestaña Colegiada | — | — |
| Hospital e identidad | Todo | Solo ver logo, membrete y dirección | — | — | — (hereda el logo) | — | — |
| Piso | Todo | Todo, salvo depurar censos | — | — | — | — | — |
| Quirófano | Todo | Todo | — (Vigencias, solo lectura, desde Quirófano) | — | Solo Junta colegiada | — | — |
| Material | Todo | Todo | — | — | — | — | — |
| Avisos | Todo | Todo | — | — | — | — | — |
| Mi cuenta | Sí | Sí | Sí | Sí | Sí | Sí | Sí, sin tema |

Quien solo tiene «Mi cuenta» no ve la lista de partes: el engrane abre directo su cuenta.

Nota: salas, servicios y festivos son del hospital y hoy solo los edita la jefatura del servicio anfitrión del quirófano; eso no cambia.

## 5. Cómo se llega

- **Computadora:** engrane al fondo de la barra (y ⌘,). Buscador arriba de la lista de partes.
- **Teléfono:** «Configuración» en el menú; lista de partes → parte → detalle, siempre con regreso arriba.
- **Atajos que se quedan** (llevan al mismo lugar, no son copias):
  - Tablero: «N personas esperan tu autorización» → Solicitudes.
  - Quirófano: «Ajustes de quirófano» → parte Quirófano.
  - Censo: «Columnas» → Piso › Camas y censo.
  - Fila de la persona en la barra → Mi cuenta.

## 6. Qué se mueve

| Hoy está en | Quedará en |
|---|---|
| Jefatura › Médicos de base | Personas y acceso › Médicos de base |
| Jefatura › Residentes | Personas y acceso › Residentes |
| Jefatura › Accesos (personal) | Personas y acceso (alta única + ficha) |
| Jefatura › Accesos (proveedores) | Personas y acceso › Proveedores |
| Jefatura › Dispositivos | Personas y acceso › Equipos y ficha |
| Quirófano › Configuración › Personas; Colegiada › Personas | Personas y acceso › Colegiada |
| Colegiada › Moderadores | Personas y acceso › Colegiada |
| Jefatura › Accesos › Dirección para entrar | Hospital e identidad |
| Jefatura › Identidad (logo, membrete) | Hospital e identidad |
| Jefatura › Identidad (catálogos de formatos) | Piso › Impresos y formatos |
| Jefatura › Servicio › Tipo de hospital | Hospital e identidad |
| Jefatura › Servicio (camas, umbrales, laboratorios, impreso, archivo) | Piso, por grupos |
| Jefatura › Guardias y Rol | Piso › Guardias y rol |
| Jefatura › Turnos | Hospital e identidad › Horario de atención de la jefatura |
| Censo › Columnas (orden oficial) | Piso › Camas y censo (con atajo desde el censo) |
| Quirófano › Configuración (salas, servicios, festivos, vigencias, colegiada) | Quirófano |
| Ciclo de la colegiada (hoy en dos pantallas) | Quirófano › Junta colegiada |
| Jefatura › Material | Material |
| Mi acceso, Tema, PIN de la computadora | Mi cuenta |

Se corrige de paso: Vigencias dejará de mostrar a mano «Laboratorios · 30 días · no cambia aquí» y enlazará al valor real en Piso › Laboratorios.

## 7. Decisiones finales (Ángel aceptó las cuatro recomendaciones, 17-dic)

1. **¿Quién autoriza las solicitudes además del jefe titular?** Recomendado: también el suplente. (La decide con la sesión de Acceso; aquí solo se anota.)
2. **¿Dónde va «Horario de atención de la jefatura»?** Recomendado: Hospital e identidad.
3. **Tipo de hospital: ¿solo titular, como el logo?** Recomendado: sí; es un dato de todo el hospital.
4. **¿Material se queda como parte de Configuración por ahora?** Recomendado: sí.

## 8. Cosas que NO propone este documento

- No cambia qué se puede configurar ni sus valores; solo dónde vive y cómo se llega.
- No define las pantallas del autorregistro (Acceso) ni de avisos (Telegram).
- Nada de lo marcado «Descartado» en `docs/especificacion/origen/` se revive.
- El embudo de configuración inicial (se diseña al final) conserva su lugar: recorrería estas mismas partes en orden.

## 9. Para quien construya (cuando Ángel lo apruebe)

- Toca módulos de Piso, Acceso, Quirófano, Colegiada y Material: cada cambio en un módulo ajeno requiere autorización expresa de Ángel y coordinación con su sesión.
- Material ya está construido en la rama `material` (integrada en `quirofano`), aún no en `develop`.
- Pendientes técnicos que la propuesta deja a la vista:
  - El logo y el membrete se guardan hoy por servicio; «uno para toda la aplicación» pide guardarlos por unidad (sin configuraciones de una sola fila) y restringir su edición al titular.
  - El acta de la colegiada debe tomar la identidad de la unidad, no la del servicio de quien imprime.
  - Tipo de hospital y dirección para entrar son datos de la unidad que hoy cambia el jefe de cualquier servicio.
  - El suplente no ve hoy la fila «Colegiada» del engrane.
  - Los parámetros de acceso (equipos por persona, bloqueos) no tienen pantalla; si se quiere, irían en Personas y acceso › Equipos.
- Reglas de interfaz: cero colisiones ni texto recortado a 360 px; la página nunca se desplaza de lado; burbuja en todo icono sin texto; poco texto y detalle al tocar.

## 10. Construcción

### Entrega 2A (rama `configuracion-personas`)

- **Personas y acceso** en seis pestañas (`/configuracion/personas`: Solicitudes; `/medicos`,
  `/residentes`, `/colegiada`, `/proveedores`, `/equipos`). La ficha única de cada persona vive en
  `/configuracion/personas/<medicos|residentes>/<id>` (teléfono); en escritorio, al lado de la
  lista (`?persona=`). Monta las piezas y acciones de siempre (Acceso, Plantilla, Dispositivos,
  Colegiada); ninguna regla de permisos cambia.
- **Quirófano** dentro del marco: `/configuracion/quirofano/<salas|servicios|festivos|vigencias|colegiada>`.
  «Ajustes de quirófano» lleva ahí.
- **Rutas de antes:**
  - Redirigen (next.config.ts): `/jefatura/dispositivos` → Equipos; `/quirofano/configuracion`,
    `/servicios`, `/festivos`, `/colegiada` → Configuración › Quirófano; `/quirofano/configuracion/personas`
    → Personas y acceso › Colegiada. `/quirofano/configuracion/vigencias` manda al jefe a la nueva y
    sigue siendo la vista de solo lectura del médico de base.
  - Siguen sirviendo, sin cambios: `/jefatura/accesos` (dirección para entrar, plazo de los enlaces,
    hoja de códigos), `/jefatura/plantilla` y `/jefatura/residentes` (tabla densa, copiar, alta y
    ausencias). La navegación ya no lleva a ellas; sus enlaces y avisos de siempre no se rompen.
  - El aviso del tablero «N personas esperan tu autorización» lleva a Solicitudes.
  - Sin cambios: `/colegiada`, `/colegiada/personas` y `/colegiada/actas` (moderador sin jefatura y
    gente de la colegiada).
- **Mi cuenta:** «Más» del teléfono tiene un solo renglón «Mi cuenta» (`/configuracion/cuenta`). El
  proveedor sigue en `/mi-acceso`, ahora titulado «Mi cuenta». La colegiada y el moderador sin
  jefatura siguen con su acceso dentro de `/colegiada` (no se amplía el aislamiento).

## 11. Entrega 2B (rama `configuracion-titular`)

Lo decidido en §2 («¿Quién cambia logo y membrete?») y §7.3 (tipo de hospital), construido.

- **En la base** (`supabase/migrations/1100_identidad_y_tipo_de_hospital_solo_titular.sql`): escribir
  la identidad de la unidad (renglones de la institución, unidad, delegación, ciudad y los dos
  logos) y elegir el tipo de hospital exige al **jefe titular** del servicio de la sesión. Es la
  misma regla que ya usaban «estrenar colegiada» (0810), «cambiar la dirección» (0822) y «depurar
  censos» (0691): la fila de `app.jefe()` con `tipo = 'jefe'`, de ese servicio y esa unidad. Cambian
  `app.fn_configurar_identidad`, `app.fn_registrar_logo`, `app.fn_quitar_logo`,
  `app.fn_elegir_tipo_hospital` y `app.puede_subir_logo` (la política de subida del almacén
  «identidad»). `app.fn_identidad` devuelve `editable` solo al titular. Prueba:
  `supabase/tests/1100_identidad_y_tipo_de_hospital_solo_titular.sql` (dos unidades).
- **Sin cambio:** los catálogos de los formatos (lista corta de laboratorio, prequirúrgicos, riesgos
  y beneficios, plantillas en blanco; `app.fn_configurar_formatos`, otra columna) siguen para el jefe
  y su suplente; leer la identidad y los logos, igual para todos; el acta de la colegiada
  (`app.identidad_de_la_colegiada()`, 1002) no se tocó.
- **En la app:** las acciones de identidad, logo y tipo de hospital responden «Solo el jefe titular…»
  al suplente. El suplente ve logo, membrete y tipo de hospital en solo lectura con el candado «Solo
  el jefe titular» (en `/configuracion/hospital`, `/configuracion/hospital/identidad`,
  `/jefatura/identidad` y `/jefatura/servicio`), sin botones de guardar, subir ni elegir. E2E:
  `e2e/configuracion-titular.spec.ts`.
- **Pendiente (no se hace aquí):** la identidad se sigue guardando por servicio
  (`configuracion_servicio.membrete`), no por unidad. Si dos servicios del mismo hospital usan
  Argus, cada titular escribe la suya. Pasarla a la unidad es otra entrega (ver §9). El tipo de
  hospital sí vive en la unidad: ahora lo cambia el titular de cualquier servicio de ella, ya no su
  suplente.

## 12. Colegiada: un solo grupo y una sola regla de salas (rama `colegiada-correcciones-1`, 19-dic)

Pedido de Ángel: toda la configuración de la colegiada dentro de Configuración, con su formato, y la
regla nueva de «servicios que pueden usar la sala» como la única.

- **Grupo que quedó:** Quirófano › **Colegiada** (`/configuracion/quirofano/colegiada`), que funde
  los dos de antes («Junta colegiada» y «Mesa de la colegiada»). De arriba abajo: la junta (días,
  horas y ciclo), horario del hospital, reglas de los espacios, salas (horario propio, días y turnos
  que abre y servicios que pueden usarla), servicios de apoyo, iconos y siglas, y actas con el enlace
  público. `/configuracion/quirofano/mesa` redirige aquí (`next.config.ts`); el buscador reúne sus
  ajustes bajo «Quirófano › Colegiada». Son cinco grupos en la parte Quirófano.
- **El moderador sin jefatura** no entra a `/configuracion`: sigue en `/colegiada/configuracion`, con
  la misma pieza y «‹ Colegiada». Con jefatura esa ruta lleva al grupo, y el engrane de la mesa ya
  apunta directo a él.
- **Regla vieja que se retiró:** en «Salas y turnos del quirófano» ya no se elige «¿Qué servicios
  pueden usarla? Todos / Solo estos»; esa sección se llama «De quién es en "Mi servicio"» (sala fija,
  semana tipo, ofrecer huecos: lo que programa cada servicio por horas) y enseña en un renglón los
  servicios de la mesa con enlace a Colegiada › Salas. En la base (1186) la sala fija y la casilla de
  un servicio ya no cierran la mesa a los demás; solo cuentan los chips.
- **Un solo lugar para abrir y cerrar turnos (rama `colegiada-correcciones-2`, 1187):** «Turnos que
  opera» y la opción «Sin turno» de la semana tipo salieron de Salas y turnos (editaban el mismo dato
  que la rejilla días × turnos: `salas.turnos` + «sin turno» de `sala_semana_tipo`, que leen la mesa,
  «Mi servicio», su tablero y lo que se publica). Ahí queda en lectura «Días y turnos que abre · Se
  cambia en Colegiada»; la rejilla de Colegiada abre y cierra también la sala fija, y cerrar un turno,
  quitar un servicio de una sala y quitar un servicio de apoyo avisan con «Deshacer».

## 13. Salas y horario: una sola configuración de salas (rama `ms-s5`, obra «Mi servicio por bloques», 20-dic)

- **Grupo que quedó:** Quirófano › **Salas y horario** (`/configuracion/quirofano/salas`, la misma
  dirección de antes). De arriba abajo: el horario del hospital (uno solo para «Mi servicio» y la
  mesa: en papel, primera cirugía, fin aprovechable, «2.º no antes de», con las horas aprovechables),
  las reglas (espacios por turno, espacio extra, tiempo de sala de fábrica; «Preparación entre
  cirugías: Incluida») y una tarjeta por sala: nombre, «Igual que el hospital | Horario propio» (con
  «Restablecer»), la etiqueta llana de lo que es (un solo servicio en los chips = «Sala propia de
  TyO»; varios o «Todos» = «Sala de la colegiada»), los chips, los días × turnos que abre, «Ofrecer
  sus espacios libres en la mesa» (solo sala propia), «Cerrar por fecha» (día y turno o todo el día,
  motivo; lista con «×») y «Quitar la sala» (se desactiva; nada se borra). Al final, «Lo que ya no
  está». Cambios que quitan algo avisan con «Deshacer» (también quitar la sala: `1225`,
  `fn_ms_restaurar_sala`); los que no proceden dicen por qué (p. ej. pasar a propia una sala con
  cirugías futuras de otros servicios). Agregar, renombrar y quitar salas: la jefatura del anfitrión;
  lo demás también los moderadores. Siguen cinco grupos en Quirófano.
- **Colegiada** queda con la junta (días, horas y ciclo), servicios de apoyo, iconos y siglas, y
  actas con el enlace; ya no repite horario, reglas ni salas: un renglón lleva a «Salas y horario».
  El moderador sin jefatura sigue en `/colegiada/configuracion`, que monta las mismas dos piezas.
- **Se retiró:** la pantalla «Salas y turnos del quirófano / De quién es en "Mi servicio"» (sala fija,
  semana tipo, excepciones para prestar, turnos del hospital y preparación de 45 min), sus acciones y
  funciones de datos (`fn_guardar_turnos`, semana tipo y excepciones ya no se llaman desde la app; las
  funciones SQL quedan) y sus entradas del buscador. Las direcciones viejas
  (`/quirofano/configuracion/{salas,turnos,semana-tipo,excepciones}`,
  `/configuracion/quirofano/{turnos,horario,salas-y-turnos,salas-y-horario}`) llevan a «Salas y
  horario».

## Material construido (rama `material-a`, 23-dic)

`/configuracion/material` deja de ser un lugar reservado: Proveedores y contratos, Catálogo de claves
y Sistemas de osteosíntesis, cada una en su dirección. Jefe y suplente vigente.
