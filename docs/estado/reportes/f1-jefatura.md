# F1 · Jefatura: entrada del jefe, plantilla, rol, servicio y turnos

Rama `f1-jefatura`, creada desde `foundation` (9d00ea4). Datos 100 % ficticios. Migraciones en el rango asignado (0030–0031). No se empujó ni se fusionó.

Todo se construyó con los componentes de `src/componentes/ui/` y sus tokens, con la misma composición que `src/app/muestra/`: en el teléfono, `Pantalla` con listas agrupadas, la ficha entra con `PantallaEmpujada`, las ediciones van en una tarjeta centrada (`Modal`) y las altas son `Embudo` a pantalla completa. En escritorio, la plantilla usa `MarcoEscritorio` con `BarraHerramientas`, `TablaDatos` e `Inspector`. Ambiente `administrativo`.

## 1. Hecho

### Acceso del jefe (F0-13)

- **No cambió el modelo de acceso.** El jefe ya estaba modelado como la única cuenta con login (`personal.auth_user_id`, `app.jefe()`, `app.es_jefe()`; Parte XI §11.2). La RLS de la jefatura ya exigía esa cuenta. Una sesión de dispositivo no basta, porque el enlace se comparte y cualquiera puede elegir el nombre del jefe.
- `/entrar` (público) pide correo y contraseña. Usa el freno de intentos por IP (8 cada 15 min, con `registrarIntento`) y da el mismo mensaje para todo fallo. Si el navegador traía una sesión de dispositivo, la revoca al entrar. El correo no se borra tras un intento fallido.
- `/jefatura/*` vive dentro de `(personal)`:
  - El proxy exige la cuenta del jefe; sin ella manda a `/entrar?siguiente=…`, y al entrar regresa ahí (solo a rutas de la jefatura).
  - Las rutas del personal ahora aceptan también al jefe; antes el proxy le cerraba la sesión.
  - `exigirSesion` manda al jefe a `/jefatura`.
  - `exigirJefe()` es la guarda de las páginas.
- **Inicio** (`/jefatura`) muestra:
  - personas en la plantilla, cuántas están en el rol y cuántas ausentes hoy;
  - quién recibe el siguiente ingreso;
  - turnos de hoy contra el cupo y la ocupación de camas;
  - los ausentes de hoy, con accesos a cada sección y "Salir".
- **Accesos** (`/jefatura/accesos`):
  - crear el enlace nuevo del personal: se muestra una sola vez, con "Copiar", y saca a todos los que entraron con el anterior;
  - lista de dispositivos con sesión vigente (persona, aparato, ámbito, último uso);
  - cerrar un dispositivo.

### Plantilla (`/jefatura/plantilla`)

- **Lista:** activos e inactivos, búsqueda por nombre o matrícula, agrupada por médicos de base y residentes. En escritorio es una tabla densa con copiado y el inspector a la derecha.
- **Alta** en embudo (`/jefatura/plantilla/alta`): tipo → nombre → matrícula (base) o grado (residente) → turno (opcional) → "¿recibe pacientes por rol?" (base; entra al final) → resumen → guardar. Tiene "Deshacer alta", que es una baja lógica.
  - Caso normal de un médico de base: **6 toques más escribir nombre y matrícula**.
- **Edición de un dato por tarjeta:** nombre, matrícula, grado, turno y Telegram, con control de versión (si alguien lo cambió a la vez, avisa y recarga). Cada cambio ofrece **Deshacer**.
- **Días de quirófano y de consulta** (médico de base): se marcan en una tarjeta. Por debajo se dan de alta los días nuevos y se anulan los que se quitaron (tabla `asignaciones_semanales`, sin delete). Tiene deshacer.
- **Ausencias:** embudo de tres preguntas (tipo → desde, que viene en hoy → hasta) y "Quitar ausencia" (anulación). Con la tabla `ausentismos` de 0016, que ya excluye traslapes. Mientras dura, el médico no entra al rol.
- **Baja lógica y reactivación:**
  - la baja saca a la persona de la lista de nombres y del rol;
  - al reactivar recupera su lugar si sigue libre o entra al final.
- **"Cerrar sus dispositivos":** revoca las sesiones donde esa persona eligió su nombre.

### Rol de médico tratante (`/jefatura/rol`)

- Muestra quién sigue, el orden (1, 2, 3…), el ausente con "Ausente hasta el …" (no recibe pacientes y conserva su lugar) y quién recibió el último ingreso.
- Se reordena con flechas (subir y bajar), y desde ahí se saca o agrega a alguien del rol. Cada movimiento se guarda al instante, se pinta optimista y tiene deshacer.
- SQL nuevo:
  - `app.fn_ordenar_rol(orden uuid[])`: fija el orden completo de una vez; difiere la unicidad para poder intercambiar lugares; acepta solo médicos de base activos del servicio.
  - `app.rol_del_servicio(fecha)`: para la pantalla. Calcula "sigue" con **la misma regla** que `app.asignar_medico_rol` (0016) y sin mover el puntero. La prueba 030 compara la previsión con 5 ingresos reales.
- Las reglas 3–6 (reingreso, consulta externa, cambio manual sin mover el rol, rol único) ya estaban en 0016. Se explican en la pantalla.

### Configuración del servicio (`/jefatura/servicio`)

- Camas censables, con la ocupación de hoy. Los pacientes en cama de otro servicio no cuentan.
- Umbrales editables y parámetros de quirófano:
  - umbrales clínicos, alertas de tiempo, incapacidades y aviso de turnos;
  - quirófano: inicio de turnos, tiempo muerto y cirugías por turno sin aviso.
- Cada cambio:
  - es una versión nueva (el disparador de 0002 la guarda en `configuracion_historial`), con control de versión y deshacer;
  - aparece en la lista "Versiones" con qué cambió y cuándo.
- No se muestran los umbrales que la tercera ronda sustituyó (ver "Requiere decisión").

### Turnos de atención (`/jefatura/turnos`, migración 0031)

- El modelo los tenía en `MODELO-DE-DATOS §6`, pero no había tablas. Se crearon `turnos_jornadas` y `turnos`.
- Configuración `turnos_atencion` (días, abre, cierra y cupo), validada por `check` en la base igual que en `src/lib/dominio/turnos.ts`. Un interruptor enciende o apaga los turnos.
- Reglas en la base:
  - `app.fn_tomar_turno` (ámbito kiosko): numeración atómica por día con el candado de la jornada; respeta días, horario y cupo; un turno abierto por afiliación, y el doble envío devuelve el mismo número.
  - `app.fn_turno_jefe` es la **válvula**: entra aunque no haya cupo o esté fuera de horario, y queda marcado `fuera_de_cupo`.
- Pantalla: configuración, lista de turnos de hoy y "Dar un turno fuera de cupo…".

### Otros

- `Embudo` ganó el paso `fecha` (Campo `type="date"` ya existente, mínimo dependiente de otra respuesta, resumen con la fecha larga), con pruebas.
- Dominio puro en `src/lib/dominio/plantilla.ts`, `turnos.ts` y `configuracion.ts`, con pruebas en `jefatura.test.ts`.
- Capturas en `docs/capturas/f1-jefatura/`: 19 JPG, 1.6 MB. Teléfono 390×844 y escritorio 1440×900, claro y oscuro: inicio, plantilla con inspector, ficha empujada, alta, ausencia con fecha, rol, servicio con tarjeta, turnos y entrada.

## 2. Verificación

| Paso | Resultado |
|---|---|
| `npm run lint` | ✓ |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 258 pruebas, 22 archivos. Nuevas: dominio de la jefatura, paso de fecha del Embudo y rutas del jefe. |
| `npm run build` | ✓ |
| `npm run verificar` | ✓ Migraciones en orden (solo avisa los huecos 0006 y 0018–0029, reservados al otro escritor), frontera y secretos. |
| `npm run e2e -- --trace off` | ✓ 33 pruebas. 8 nuevas en `e2e/jefatura.spec.ts`: entrada, regreso y salida; un dispositivo del personal no entra; alta en embudo que entra al final del rol; reordenar y deshacer; una ausencia saca del rol; camas como versión nueva con deshacer; turnos con válvula; enlace nuevo, canje y cierre de dispositivo. |
| `BD_LOCAL=f1_jefatura npm run bd:todo` (×2) | ✓ ambas veces. Nuevas: `030_jefatura_plantilla.sql`, `031_turnos_atencion.sql` y `concurrencia_turnos.sh` (50 tomas simultáneas con cupo 40: números 1–40 sin repetir, 10 "ya no hay turnos", sin bloqueos; la válvula da 41–43 marcados; la cadena de auditoría queda íntegra). |
| Supabase local completo | ✓ Las mismas baterías contra un stack propio (proyecto `gestor-f1-jefatura`, puertos 54421/54422) para no tocar el compartido. `src/tipos/bd.ts` se regeneró desde ahí. |

RLS y auditoría:

- **RLS:** las tablas nuevas tienen RLS activo y forzado, sin delete y con políticas por servicio. Solo el jefe escribe; el personal lee las asignaciones; los turnos los lee solo el jefe y nadie los inserta directo.
- **Auditoría:** como en 0012/0014. `turnos_jornadas` no deja fila cuando solo se mueve el contador.
- **Guardas:** `999_guardas_globales.sql` tiene en su lista blanca las 6 funciones nuevas.

## 3. Requiere decisión del dueño (lo dejé fuera)

1. **Enlace por persona.** El modelo tiene un enlace por servicio y ámbito, no uno por persona. Por persona hice lo que el modelo permite: ver sus dispositivos y cerrarlos.
   - Un enlace individual cambiaría el modelo de acceso.
   - Tampoco se puede **volver a ver** el enlace vigente: solo se guarda su huella, así que compartirlo con alguien nuevo obliga a crear otro y saca a todos.
   - ¿Se quiere guardar el enlace recuperable, o enlaces individuales?
2. **Segundo factor del jefe (E-19)** sigue abierto. La entrada es solo correo y contraseña.
3. **Cómo se crea la cuenta del jefe.** No hay pantalla. Hoy la crea quien administra: un usuario de Auth con contraseña y `personal.auth_user_id`, con la clave de servicio, como en `e2e/apoyo/supabase.ts`. Falta decidir el flujo: invitación por correo, script de alta o recuperación de contraseña.
4. **Umbrales de fábrica desactualizados en la base** (`app.umbrales_de_fabrica`, 0002). No los muestro para editar porque contradicen la tercera ronda:
   - siguen TP ≤ 12 s, INR, TTPa y plaquetas ≥ 100,000;
   - falta glucosa > 200;
   - `regiones_control_hb` ya se sustituyó por la regla de sangrado > 100 ml.

   Lo corrige el dueño de 0002 o el escritor del censo.
5. **Turnos (agregados de Claude sin confirmar).** Quedaron fuera:
   - desenlaces al cerrar un turno;
   - aviso a los 20 min;
   - cierre automático del anterior y del día;
   - hora estimada;
   - nombre o número en la tele;
   - qué pasa con los que no pasaron.

   El kiosko, el panel con "siguiente" y la pantalla (C-05…C-07) son otras tareas. **Conflictos** (C-08) no se tocaron: el texto del documento es E-11.
6. **Tipos de ausencia.** El enum de 0016 ya trae incapacidad, permiso, comisión y otro, y los ofrezco. La especificación dice que "otros ausentismos además de vacaciones" no se habló.
   - Tampoco se limita a 4 periodos vacacionales por año: es un dato que dio Ángel, no una regla de bloqueo.
   - El suplente (C-02) no está modelado en `ausentismos`.
7. **Guardias, actividad "piso" y ficha del residente** (no se habló). `asignaciones_semanales` solo admite quirófano y consulta.
8. **Membrete y banderas.** Están en la configuración versionada, pero no los expuse:
   - los logos dependen de E-16;
   - el membrete lo usa el equipo de PDF.

## 4. Lo que no se pudo probar sin Supabase real

- Todo corrió contra Supabase **local** (Auth, PostgREST y Postgres 17), no contra staging. Pendiente de probar en staging:
  - `signInWithPassword` del jefe con la configuración real de Auth (confirmación de correo, límites de tasa de Auth y política de contraseñas);
  - el refresco de su sesión con `jwt_expiry` real;
  - el supuesto de 0005 de que el dueño de las funciones `security definer` salta la RLS.
- El origen del enlace nuevo se arma con `x-forwarded-host` y `x-forwarded-proto`. En Vercel debe dar el dominio público; no se probó detrás de su proxy.
- El freno de intentos de `/entrar` usa la IP que pone la plataforma (`x-forwarded-for`). Fuera de Vercel esa cabecera la controla el cliente.

## 5. Para integrar

- **Equipo del censo:** el jefe ahora puede abrir `/inicio` y las rutas del personal con su cuenta, pero `exigirSesion` lo manda a `/jefatura`. Si el censo debe servirle también al jefe, sus páginas tienen que aceptar `jefeVigente()` además de la sesión de dispositivo.
- **Escritor de 0018–0029:** `999_guardas_globales.sql` tendrá conflicto en la lista blanca; basta con unir ambas listas.
- **`src/tipos/bd.ts`:** se regeneró con 0030–0031. Al integrar, hay que regenerarlo con todas las migraciones.

## 6. Integración con foundation (F0-14/F0-16)

- Se hizo `git merge foundation`. En `999_guardas_globales.sql` quedaron las dos listas blancas (archivos y jefatura). `src/tipos/bd.ts` no se resolvió a mano: se regeneró con 0001–0031 aplicadas. Contra la versión de foundation solo cambian los enums nuevos.
- La semilla (`npm run bd:semilla` y `supabase:semilla`) y su prueba 020 pasan con 0030/0031; no hubo choque con el rol.
- La plantilla de escritorio usa la nueva API de columnas fijas. El nombre es la columna fija y se dibuja antes de la casilla; las capturas ya muestran cómo queda.
- Verificación de nuevo, todo en verde:
  - lint, tipos y build;
  - 265 pruebas unitarias y `verificar`;
  - 36 E2E;
  - `bd:todo` dos veces, incluidas 018, 020 y `semilla_guardas.sh`;
  - las baterías SQL contra el Supabase propio.
