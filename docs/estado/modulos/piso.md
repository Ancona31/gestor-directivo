# Piso · actualizado 26-dic-2026

Comprobado leyendo el código de `develop` (8c817ed); no se corrió la app ni sus pruebas. Lo marcado **[doc]** solo lo dicen documentos o la sesión anterior.

## Qué funciona hoy
- **Resumen de piso** (`/hoy`): ocupación, ingresos, quirófano, salidas, pendientes; los más antiguos en `/hoy/pendientes`.
- **Pase de visita** (`/hoy/pase`): una tarjeta por paciente, por cama; «Visto» guarda y avanza. Muestra todos los pendientes abiertos.
- **Entrega de guardia** (`/hoy/entrega`) y entregas anteriores (`/hoy/entregas`).
- **Pendientes** (`/pendientes`): la misma lista para jefe, médico de base y residentes. Con `?vista=modo` es el repaso «uno por uno», solo para residentes.
- **Censo** (`/censo`): lista o tabla, ficha del paciente, ingreso por vía y los embudos del paciente (egreso, protocolo, valoración, cama y otros).
- **Impresos:** censo, pendientes de hoy, reporte del piso, histórico de laboratorios y formatos.
- **Historial de censos** (`/jefatura/censos`, solo jefatura) y configuración del piso (`/configuracion/piso`).
- Lo del 23 y 24-dic ya está en `develop`: pendientes que se agregan sin esperar, volver a lo ya visto, miniaturas, bloqueo que lleva al PIN. Pasó la batería completa **[doc]**.

## Qué falta o falla
- **Censo dice «Sin laboratorios»** si el paciente solo tiene estudios no básicos, como creatinina: `Censo.tsx:400` solo mira Hb, TP, plaquetas, glucosa y TSH. Sin corregir.
- **Teléfonos reales:** falta probar todo, en especial fotos y PDF de varias hojas en iPhone **[doc]**.
- Las fotos tomadas desde un pendiente suben como antes (no en segundo plano), y en el pase los PDF no tienen miniatura **[doc]**.
- Si el jefe entró con su cuenta y se bloquea, confirma ahí mismo y lo de atrás no se tapa **[doc]**.
- La prueba de volver al Censo falló una vez en una entrega de Quirófano y pasó al repetirla; no se halló la causa **[doc]**.
- «A la tercera, el jefe lo ve atorado»: existe el ajuste (`pendientera/estado.ts`), no se halló pantalla que lo use. Rutinas diarias: en espera **[doc]**.
- **Hora fija de Mérida** en pantallas y base: lista completa en «Hora fija», abajo. La corrige Base en la fase 2.
- De la auditoría `docs/auditoria/2026-12-01-cierre-piso.md`, no se comprobó si se corrigieron H5, H12 y los de severidad baja.
- `docs/especificacion/censo.md` está atrasada en: recién ingresado (hoy es por corte de guardia, 0580), Hb y glucosa (0960), a quién se pide la VPA (0598) y material (1295).
- Infecciones y egresados: el tablero de mando los asigna a Piso; aquí no se revisó qué existe.

## Hora fija (para Base, fase 2)
Buscado en todo `src/` y en las funciones vigentes de una base local con las 405 migraciones. `C` = `src/componentes/censo`, `D` = `src/lib/dominio`.
- **`"America/Merida"` a mano (15, más la de `D/fechas.ts:2`):** `_piso/formato.ts:9` (lo usan casi todas las pantallas de Piso); `C/VisorAdjuntos.tsx:13`; `C/ingreso/EmbudoIngreso.tsx:316` y `:3463`; `D/censo/`: `laboratorios.ts:133,139`, `vigencia.ts:21`, `historial.ts:67`, `ingreso.ts:1482`, `antiguedad.ts:19`, `salidas.ts:79,85,625,890,895`.
- **`-06:00` a mano:** `D/censo/laboratorios.ts:129` y `D/censo/salidas.ts:98`. **Con `ZONA_HORARIA`:** `EmbudoIngreso.tsx:4230` y `censo/[estancia]/protocolo/page.tsx:217`.
- **Ayudantes comunes con 6 horas fijas:** `D/fechas.ts` (`fechaMerida`, `paredMerida`, `fechaHoraMerida`, `fechaBitacora`, `instanteDesdeParedMerida`). `paredEnZona` sí recibe la zona, pero sin ella usa Mérida.
- **De Piso, los usan (estos o sus copias en `D/censo`):** `_piso/{HistorialPendientes,LabsPersonalizados,AnularPendiente,LabsPorBateria}.tsx`; `configuracion/piso/guardias/rol/page.tsx`; `C/salidas/flujo-salidas.ts`; `C/bateria/CapturaBateria.tsx`; `D/censo/{bateria,vista,cirugia-programada,fuera,ingreso,salidas}.ts`; `D/{agregado,edad,guardias,tablero}.ts`; `src/lib/cartilla/procesar.ts`; `src/lib/datos/censo/impreso.ts`; `src/lib/pdf/{DocumentoPDF,plantillas/censo}.tsx` (el pie del PDF dice «hora de Mérida»).
- **Hora del aparato, no de la unidad:** `_piso/Series.tsx:148` (mañana) y `_piso/formatos/HojaFormatos.tsx:37`.
- **Base, funciones de Piso con `app.fecha_merida` o `app.fecha_bitacora` (zona fija):** `adjuntos_de_estancia`, `fn_editar_adjunto`, `censo_tratante_cama`, `vigencia_labs_de`, `lab_dias_restantes`, `fn_reservar_hoja_laboratorio`, `fn_deshacer_egreso`, `fn_preparar_cirugia`, `carga_por_medico`, `rol_del_servicio`, `fn_asignar_tratante_rol`. De otros o comunes: `avisar_alta`, `insertar_archivo`, `tomar_turno`, `fn_tomar_turno`, `fn_alta_residente`, `detalle_persona`; vistas `personal_lista` y `v_incapacidades_dias`. `unidades.zona_horaria` nace con Mérida.
- **Tarea a hora fija:** `vencer_laboratorios`, 06:02 UTC. No se buscaron funciones que fechen con la zona de la sesión.

## Archivos y tablas que son suyos
- **Pantallas** (`src/app/(personal)/`): `_piso`, `censo`, `hoy`, `pendientes`, `configuracion/piso`, `jefatura/censos`. Embudos: `src/componentes/censo`.
- **Lógica** (`src/lib/`): `dominio/{censo,pase,hoy,pendientera}`, `dominio/pendientes-*`, `entrega`, `prioritarios`, `historial-censos`, `reporte-del-piso`, `historico-labs`; `datos/censo`, `datos/pase.ts`, `datos/pendientera`; impresos en `servidor/*-impreso.ts` y `pdf/plantillas`.
- **Tablas** (reparto propuesto; confirmar con Base): `camas`, `laboratorios`, `valoraciones`, `valoracion_*`, `adjuntos`, `miniaturas_de_adjuntos`, `pendientes`, `pendiente_*`, `esperas_de_cama`, `salidas_de_unidad`, `entregas_guardia`, `guardias`, `pase_vistos`, `censos_diarios`. `pacientes` y `estancias` son compartidas.
- **Migraciones:** la última de Piso es la 1304; la 1305 y la 1306 son de Quirófano.
- **Pruebas:** SQL en `supabase/tests/`; e2e `censo-*`, `pase-de-visita`, `modo-pendientes`, `pendientes-*`, `entrega-*`, `ingreso*`.

## Reglas que no se ven en el código y por qué
- **Una sola pregunta por pantalla:** el cuello de botella es el residente; la app decide el paso siguiente.
- **Hb menor de 10 o glucosa mayor de 190** quitan «Listo para programar» (cortes del servicio); lo demás solo avisa. Un paciente siguió «listo» con Hb 8 (0960).
- **La VPA se pide a todo el que está en protocolo**; la VPO, según edad o enfermedad crónica (0598).
- **Los tres roles completan pendientes** desde el 16-dic (1000). Los documentos del 3-dic que se lo niegan al médico de base ya no valen.
- **«Espera cama», no «sin cama»:** es un estado intermedio y siempre dice dónde está el paciente **[doc]**.
- **El material se cumple al elegirlo**, no al imprimir; si no estaba disponible, nace «Confirmar que llegó» (1295).
- **Las columnas colapsadas del censo no se imprimen:** sale lo que está abierto en pantalla.
- **El reporte del piso va sin nombres**, solo camas, porque llega a juntas directivas **[doc]**.
- **En un operado, la radiografía de la lesión no es del protocolo** (Ángel, 25-dic; 1314): solo hay dos imágenes, «Lesión, antes» y «Control, después», con foto o «No aplica». Qué pendiente manda en cada una: `dominio/censo/imagenes-del-operado.ts`.
- **«No aplica» se puede cambiar y no borra fotos:** un pendiente cerrado no se reabre; cada cambio es una fila nueva que sigue a la anterior y lee las fotos de toda la cadena. «Deshacer» regresa justo a lo que había (`app.fn_deshacer_respuesta_de_imagen`; la respuesta guarda en `datos.respuesta.antes` qué había).
- **«Con foto»** (Ángel, 25-dic; 1315): lo exige la base con `app.exige_su_foto`, que también cubre las series. El material queda fuera. La captura de laboratorios no se detiene: deja el pendiente abierto con `resultado_en`.
- **Alergias, crónicas y anticoagulante** (Ángel, 25 y 26-dic; 1339): agregar suma; quitar confirma la lista que hay (`_piso/{RenglonAntecedente,antecedentes,HojaPregunta}.tsx`, `dominio/censo/antecedentes.ts`). **Agregar suma siempre** si la pantalla manda lo visto. Quitar también se mezcla siempre: se lleva solo lo quitado. El interruptor `piso` (`app.proteger_guardados`), que nace apagado, decide si quitar y «Ninguna» se confirman en la base y si el anticoagulante choca; apagado, «Ninguna» y el anticoagulante dejan la última respuesta, como antes. Una respuesta vacía no basta: «Ninguna» llega dicha (`p_ninguna`); quitar lo último regresa a «Sin preguntar» y abre la pregunta. «Deshacer» (`app.fn_deshacer_antecedente`) protege siempre y regresa lo que ese guardado reemplazó en la base: lo lee de la bitácora por `cambio_id`, no de la pantalla, y no escribe si alguien tocó después eso mismo (`app.antecedente_tocado`). Lo tocado vive fuera de la pantalla (`_piso/cola-de-antecedentes.ts`, un solo `antecedentes` en `en-camino.ts`): sin renglón a la vista lo dice `AntecedenteSinGuardar.tsx` en el aviso de toda la app. Un paciente conocido con alergias y la pregunta abierta dice «Por confirmar»: «Sí» y «Listo» las dan por buenas.
- **«Imprimir todas» avanza cada solicitud, la imprima quien la imprima** (Ángel, 25-dic).
- **VPO y VPA en espera de sus estudios no salen en «uno por uno»** (Ángel, 24-dic; `pendientera/modo.ts:171`). Se proponen sus estudios; ella vuelve cuando toca pedirla, revalorarla o decidir.
- **«Cómo va la guardia» cuenta un solo conjunto de cirugías** (Ángel, 25-dic; 1312): total = realizadas + por operar; suspendidas aparte. Detalle en `docs/especificacion/censo.md`, 13 bis.
- Las cirugías por guardia salen solo de `app.cirugias_de_la_guardia`; no volver a contarlas por `cirugia_preparacion` (no tiene externas) ni por `actualizado_en`.
- Lo que cerró el egreso se reconoce por `pendientes.cerrado_al_egreso` (1313), nunca por la nota «Al egreso:», que cualquiera puede escribir.

## Trampas conocidas
- El paso de un pendiente se calcula en un solo lugar, `pasoDe` (`dominio/censo/hilo.ts`). Tarjeta, lista, PDF y repaso deben decir lo mismo: lo cuida `pendientes-dicen-lo-mismo.test.tsx`.
- Un pendiente puede tener varias solicitudes: una consulta que esperaba una sola tiró la lista de todo el servicio (1296).
- Una regla del protocolo (VPO, VPA, TSH) nace una sola vez por ingreso: si «Deshacer» de una crónica la cancela, `app.antecedente_volver_a_pedir` la abre de nuevo al volver a anotarla.
- Lo abierto y lo que se confirma en un renglón de antecedentes vive en `ProveedorPiso`, no en el renglón: al contestarse, cambia de lista en Pendientes y se perdería.
- Un antecedente vacío solo se lee como «no» si alguien lo contestó: `antecedentes_sin_contestar` se calcula al leer el censo, porque quitar después la pregunta de `pendientes` (al contestarse, o con «No aplica») no la contesta. Contestar una de «No aplica» crea la pregunta que le sigue y la cierra.
- Lo que contestó la base manda sobre el censo leído antes (`leido_en` contra `generadoEn`); quien pinte `ProveedorPiso` pasa `versionCenso`.
- El censo y la ficha (historial y fotos) se leen por separado. En las imágenes del operado, si una de las dos trae el pendiente cerrado, esa es la más nueva; y recién contestada aquí, el renglón no ofrece nada hasta que llegan las dos (`ResultadoCirugia.tsx`).
- Nada debe abrirse encima de un «Deshacer», que se va solo: quien lo pinta lo anuncia con `useAnunciaDeshacer` y el aviso de prioritarios espera (`_piso/deshacer-a-la-vista.ts`).
- Lo que pidieron VPO y VPA llega dos veces con el mismo id.
- Una lectura que falla no es «no hay», y sin respuesta no es sesión cerrada. Al reintentar se usa la misma clave **[doc]**.
- Lo ya visto se recuerda 15 minutos (`_piso/memoria-de-modulos.ts`) y se borra al bloquear o cambiar de persona **[doc]**.
- `e2e/entrega-clinica.spec.ts` se salta fuera del horario de entrega: en verde puede no haber corrido.

## Qué usa de otros módulos y qué usan de él
- **Usa:** en vivo, protección de guardados y permisos (base común); catálogos y programación de Quirófano; panel de Material; sesión y PIN de Acceso.
- **Lo usan:** `_piso/MarcoPiso.tsx` y `_piso/datos.ts` sirven a Quirófano, Colegiada y Jefatura; cambiarlos afecta a todos. Conviene que Base decida de quién son.

## RELEVO 26-dic-2026
- **EN QUÉ VA (26-dic, 09:25 UTC). Vale esto sobre lo de abajo. Relevo más nuevo: `piso/relevo` (sin PR; carpeta principal); se pasa al siguiente PR.**
  - **Unido:** 263 (guardia, entrega, imágenes y «Con foto»; 1312 a 1315). Cerrados 240, 241, 242 y 248.
  - **PR 269, alergias, crónicas y anticoagulante** (`/home/user/piso-ant`, `piso/antecedentes`, 3837c4d4, migración 1339): corre en GitHub, sin fallas; faltan tres partes de e2e. Lo revisa Acceso. No subirle nada salvo lo que halle Acceso o una falla propia. En verde, avisar al Project Manager (PM). Revisión programada 09:51 UTC.
  - **Completar pendientes, opción A con círculo** (`/home/user/piso-com`, `piso/completar-circulo`, migración 1344): construido, revisado y corregido. Un ayudante termina la unión con el 269, la espera contra el doble toque en el pase, que «Deshacer» de una crónica respete los pendientes con foto o resultado, y que las funciones de la 1339 y la 1344 comparen el servicio en cada tabla (prueba 1487 del PR 260 de Base: las cuentas `sin_nada` y `sin_servicio` no deben subir). Después: revisar, subir y abrir su PR **solo cuando se una el 269**.
  - **Preguntado al PM (09:25 UTC):** orden entre 269, completar y el 260 de Base; el segundo en unirse falla por esas cuentas. Recomendado: 269, completar, 260.
  - **Después:** guardados de cama, estado, alta y traslado con la regla de Base, en su propio PR (pedir número); al unirse, avisar a Base (`session_01SFKuRUemeSW1rkjuQ37WxE`), que enciende la protección de `piso` en todos los servicios del mismo hospital. Luego, «Cirugías hoy» del tablero del jefe (`datos-tablero-servicio.ts`).
  - **Decidido:** al quitar la última crónica, sus valoraciones y TSH se quedan y se cierran a mano; solo «Deshacer» quita las que nacieron con ella y nadie ha tocado. «Transfundir» conserva su hoja (pregunta paquetes). Con la protección apagada, «Ninguna» y anticoagulante siguen guardando como antes.
  - **Esperan a Ángel (las lleva el PM; no construir):** dos cirugías del mismo paciente en la entrega (`piso/entrega-dos-cirugias`, `/home/user/piso-dos`), operado que nunca se interna, aviso de la que entró antes de las 07:00 y se cerró después.
  - **Trampas:** `git commit -a` guarda choques sin resolver: buscar marcas antes. Tras unirse un PR como un solo commit, unir su padre, luego `git merge -s ours <ese commit>` y al final `origin/develop`, solo si la rama ya lo contiene entero. El Supabase de 54321 es compartido y trae funciones viejas: para e2e, uno propio en otros puertos. Desde aquí no se pueden borrar ramas remotas: `piso/antecedentes-respaldo` sobra y se borra a mano. Los ayudantes se pierden si se apaga el contenedor: relanzarlos con esto y lo que haya en sus carpetas.
- **En qué va (26-dic, después de las 04:25 UTC). Rama con el relevo más nuevo: `piso/relevo` (sin PR; carpeta principal). Se pasa al siguiente PR que se suba.**
  - **PR 263 unido a `develop` (26-dic, 07:05 UTC): guardia, entrega, imágenes y «Con foto», 1312 a 1315.** Sigue abrir alergias (1339) y después completar (1344), al terminar sus ayudantes. 240, 241, 242 y 248 cerrados. Falla conocida que ya venía en el 242: `contexto.tsx:1521` recarga fotos y censo por separado; si llegan antes las fotos, `ResultadoCirugia.tsx:174` manda el estado viejo y «No aplica» se rechaza con aviso (`imagenes-del-operado.spec.ts:141`). Va en el PR de alergias (confirmado por el PM); al 263 no se le sube nada más. Si solo falla esa prueba en GitHub, repetir esa parte una vez.
  - **Orden desde el 26-dic, 07:06 UTC (Project Manager):** 1) alergias (1339), que Acceso revise en particular la alergia sin guardar que desaparece al cambiar de pantalla y el «Deshacer» que borra lo repuesto por otra persona; 2) completar pendientes (1344); 3) **guardados de cama, estado, alta y traslado** con la regla de Base (fase 1; pedir número), en su propio PR; 4) «Cirugías hoy» del jefe. La protección de `piso` no se enciende hasta terminar el 3 (acordado con Base): al unirse, avisar a Base (`session_01SFKuRUemeSW1rkjuQ37WxE`), que la enciende en todos los servicios del mismo hospital.
  - **Regla de «Deshacer» en la fase 1** (Project Manager): regresa a lo que ese guardado reemplazó, en su mismo lugar, y no se ofrece si ya estaba igual. Probar los dos casos con dos personas.
  - **Un solo PR para el 240, 241, 242 y 248** (Project Manager, 26-dic): rama `piso/guardia-entrega-foto`, `/home/user/piso-jun`. Números finales: 1312 «Cómo va la guardia», 1313 entrega de guardia, 1314 y 1315 imágenes del operado y «Con foto». Lo que abajo diga otro número u otro orden de unión ya no vale. No se le agrega nada más.
  - Falla menor para el siguiente PR de la entrega (el de dos cirugías, si Ángel dice que sí): un operado en otra parte, sin cirugía registrada, ingresa 06:50, lo capturan tarde, cuando ya entró a una reoperación (12:00), y deja de salir como operado en la primera entrega. Causa: `c.entro <= e.creado_en` en la 1313.
  - **Espera a Ángel (la lleva el PM; no construir):** si la entrega enseña las dos cirugías del mismo paciente en una guardia (la consulta queda lista en la rama local `piso/entrega-dos-cirugias`, `/home/user/piso-dos`; si dice que sí, va en el 248); si sale un operado que nunca se interna; si la siguiente entrega avisa de una que entró antes de las 07:00 y se cerró después. Ya decidido: la realizada sin ninguna hora se queda fuera.
  - **Pedido 2026-12-26-18, alergias, crónicas y anticoagulante** (`/home/user/piso-ant`, rama `piso/antecedentes`, 1339): PR abierto; lo revisa Acceso, en particular la alergia sin guardar que desaparecía al cambiar de pantalla y el «Deshacer» que borraba lo repuesto. La protección de `piso` la enciende Base hasta adaptar cama, estado, alta y traslado.
  - **Pedido 2026-12-26-19, completar pendientes, opción A con círculo** (`/home/user/piso-com`, rama `piso/completar-circulo`, 8c8c5c36, subida, sin PR; provisional 1411, final 1344): construido y corregido con sus cuatro decisiones. Falta: traer alergias y `develop`, renumerar, una revisión corta y abrir el PR después del de alergias.
    - Redefine `pendiente_datos_pedido` (1315) y `pendiente_historial_json` (1314): al unir, comprobar que parten de esas versiones. Por hacer ahí mismo: en el pase, la misma espera contra el doble toque. «Transfundir» conserva su hoja porque pregunta paquetes.
    - Para traer `develop` sin choques falsos (el 263 se unió como un solo commit, e6efa70d): unir primero eddb2ab6, luego `git merge -s ours e6efa70d` y al final `origin/develop`. Vale solo si la rama ya contiene 08bd8e15.
    - Decidido (26-dic): asignar, solo jefe y médico de base, y al residente no se le enseña; en ficha y Resumen de piso tampoco sale primero «Asignar» (mismo PR si es chico); recabar sin foto ni números se completa directo, con «Deshacer»; quien tomó una foto la deshace en 10 minutos si el pendiente no quedó hecho con ella, límite puesto en la base.
  - Los ayudantes se pierden si el contenedor se apaga: relanzarlos con lo de aquí y lo que haya en sus carpetas.
- **Esta sesión sigue siendo la única de Piso** (Ángel, 26-dic); el relevo es para ella misma al resumirse su conversación. Orden: 1) terminar los PR 241, 240 y 242; 2) entrega de guardia (pedido 2026-12-26-16, abajo); 3) alergias (fase 1) junto con los antecedentes en su renglón, ya unidos el 234 y el 242; 4) completar pendientes, opción A; 5) «Cirugías hoy» del jefe. Cada uno espera su pedido.
- **Cómo se une (Project Manager, 26-dic):** el 240 y el 242 pasaron la revisión de Rendimiento. Todo entra por el 242, que ya incluye el 240; no gastar pruebas en el 240 y cerrarlo cuando se una el 242. Al avisar que entró el 234: poner al día el 242 (1314 y 1315, `verificar:guardados`) y el 241 (1313) en la misma tanda, una sola corrida cada uno.
- **Regla de Ángel:** corregir, buscar, probar y leer archivos largos lo hacen ayudantes que regresan 15 renglones o menos.
- **Pedido 2026-12-26-1 (correcciones), en tres PR. Se unen en este orden, después del 238 de Material (1312):**
  1. **241** `piso/como-va-la-guardia`: aprobado por Quirófano; ya lleva su número final, 1313. Falta su corrida en GitHub.
  2. **240** `piso/imagen-evidencia-impresion`: en verde (762b8dad); Rendimiento comprueba los cuatro puntos que pidió. Su número: **1314**.
  3. **242** `piso/con-foto` (contiene el 240): lo de Rendimiento ya está corregido; falta que GitHub acabe. Su número: **1315**.
- **Qué falta en el 240 y el 242:** cuando el Project Manager avise que se unió el 234 de Base, ponerlos al día con `develop` y pasar `verificar:guardados`. Las migraciones ya llevan su número final (1314 y 1315) en la rama del 242. Los guardados nuevos: `fn_responder_estudio_de_imagen` ya se protege con la fila y el estado vistos (pista `ya_cambio`); `fn_deshacer_respuesta_de_imagen` solo actúa si su fila sigue siendo la vigente. Lleva una sola corrida de GitHub por PR.
- **Ocupado por los tres PR hasta que se unan:**
  - Pantallas, 241: `hoy/{HoyEnElPiso,tablero}.tsx`, `hoy/pase/AccesoPase.tsx`.
  - Pantallas, 240 y 242: en `_piso/`, `BarraSigue`, `CicloPendiente`, `Ficha`, `FotoDelPendiente`, `FotosDePendientes`, `HistorialPendientes`, `HojaEstudioDeImagen`, `HojaLabEspecial`, `MarcarPrioritario`, `PedidoConPreguntas`, `PlacasDelPaciente`, `Prioritarios`, `ResultadoCirugia`, `Series`, `acciones-adjuntos`, `contexto`, `deshacer-a-la-vista`; `pendientes/vista/{DocumentosPendientes,ImprimirTodas}`; `api/formatos/todas`; `componentes/censo/salidas/{PaginaSalida,flujo-salidas}`; `HoyEnElPiso`.
  - Lógica: `dominio/censo/{fila,agregar-pendiente,historial,imagenes-del-operado,index,ingreso,pedido,salidas,siguiente-paso}`, `dominio/hoy/secciones`, `dominio/{formatos,pendientes-recurrentes}`, `dominio/pendientera/desde-censo`, `datos/censo/estudios-de-imagen`, `servidor/formatos`, `tipos/bd.ts`.
  - Base, 241: `cirugias_de_la_guardia`, `guardia_anterior_del_piso`, `hoy_en_el_piso`, `pase_de_visita_en`. 240: `cadena_de_estudio`, `estudio_vigente`, `nota_de_estudio`, `fn_{cerrar,preparar,responder}_estudio_de_imagen`, `fn_deshacer_respuesta_de_imagen`, `fotos_de_pendientes`, `fotos_guardadas`, `historial_pendientes`, `pendiente_historial_json`, `protocolo_pendiente`. 242: `censo_capturar_fijos`, `exige_su_foto`, `le_falta_su_foto`, `lab_especial_pide_resultado`, `lab_pendiente_falta`, `pendiente_datos_pedido`, `tipos_con_foto_de_vuelta`.
  - **Libre desde ya:** `HojaPregunta`, `OpcionesAntecedente`, `fn_contestar_antecedente`, `entrega_de_guardia` y `datos-tablero-servicio.ts`. La maqueta y la parte de alergias que toca `Ficha` o `contexto` esperan al 242.
- **Pedido 2026-12-26-2 (maqueta): Ángel la aprobó el 26-dic. Se construye al llegar su pedido.** https://claude.ai/artifact/Fmn6ZE4cNkHdENBJ2sA8yR (privada).
  - **Completar pendientes: opción A.** El círculo completa con un toque; tocar la tarjeta la abre ahí mismo con sus fotos y tres botones: Completar (o Imprimir, o Capturar), Foto y Asignar. Si pide foto, el círculo abre la cámara y al guardarla queda hecho. Todo con «Deshacer». Igual para residente, jefe y médico de base: al jefe ya no le sale primero «asignar», que era lo pedido el 3-dic; Ángel lo sabe.
  - **Alergias, crónicas y anticoagulante** se contestan en su renglón, en la ficha y en Pendientes: «Ninguna» o «No» con un toque; «Sí» abre las opciones. Agregar no pide confirmar; quitar una alergia o una crónica, sí.
- **Lo que sigue después de estos tres PR:**
  1. **PEDIDO 2026-12-26-16 · Entrega de guardia: una cirugía sale dos veces** (reproducido con funciones reales y dos hospitales; nada construido). Regla: cada cirugía sale una sola vez, en la guardia en que entró a quirófano (`quirurgico.md:377`). Causa en `app.entrega_de_guardia` (`1240_piso_cirujano_que_opero.sql`):
     - Caso 1 (464-471): urgencia registrada con entrada 06:30 y cerrada con entrada 07:30 sale operada en las dos. El `or` del 471 la mete por `cirugia_urgencias.entrada_en` aunque ya esté realizada en otra guardia. Cuenta la entrada del cierre. Que la saliente la presente como abierta a las 06:55 se acepta.
     - Caso 2 (473-476): urgencia de paciente fuera del censo, 06:30 a 08:00, cerrada e ingresada como `posquirurgico` a las 08:32: sale operada en la primera, y en la segunda en ingresos y otra vez en posoperados, sin sus datos. La rama usa la hora de ingreso. En la segunda debe quedar solo en ingresos.
     - `app.cirugias_de_la_guardia` (1313) sirve de base, no tal cual: corte − 1, solo realizadas y urgencias abiertas, conservar el cruce con la estancia.
     - Bien hoy: programada que cruza las 7, urgencia sin cerrar, entrada a las 07:00 exactas. Sin comprobar dentro de la entrega: sin hora de entrada, suspendidas, reprogramadas y externas.
     - En el mismo PR: «Deshacer egreso» reabre lo cerrado desde un minuto antes si su nota empieza con «Al egreso:», aunque la haya escrito una persona. Reproducirlo y usar la marca propia (`argus.cierre_al_egreso`), que hoy no se guarda en la fila.
     - Para repetirlo: entrega previa el día anterior con `fn_entregar_guardia` (sin ella se lee el corte viejo), entregar a las 08:55 y leer la entrega ese día a las 11:30 y al siguiente a las 06:50. Prueba que falle antes, con dos hospitales de zonas horarias distintas.
  2. «Cirugías hoy» del tablero del jefe (`datos-tablero-servicio.ts`) cuenta por programación y suma suspendidas. Debe usar el conjunto de «Cómo va la guardia» (`app.cirugias_de_la_guardia`, 1313), con las suspendidas aparte. Si ahí «hoy» significa otra cosa a propósito, no se cambia y se le dice al Project Manager.
- **Alergias (fase 1), lo que se sabe; no se ha empezado:** el plan es `docs/propuestas/fase-1-guardados.md` (§ Alergias, de Base).
  - La falla: `_piso/HojaPregunta.tsx` abre vacía, no enseña lo ya anotado, y `fn_contestar_antecedente` pone la lista entera encima; con dos personas a la vez se pierde lo de una. `fn_ingresar_paciente` ya suma.
  - Lo decidido: agregar suma y no pide confirmar; quitar una alergia o una crónica, o poner «sin alergias», confirma y enseña lo que hay; si la lista cambió, se pregunta otra vez. Usa las piezas de Base (234). También entra «Preguntar por el nuevo»: al egresar, si apareció un pendiente que la persona no vio, se enseña solo ese.
  - Va junto con la maqueta de antecedentes: es la misma hoja (`HojaPregunta`, `OpcionesAntecedente`, `Ficha`). Los números 1312 a 1315 ya se usaron: pedir los nuevos.
- **Visto leyendo, sin reproducir ni corregir:** «Deshacer egreso» (`fn_deshacer_egreso`, `series_vuelven_al_deshacer`) reabre por el texto de la nota «Al egreso:»: una nota de persona que empiece así, escrita en el minuto anterior, también se reabriría. «Completar ingreso» e «Ingresar» no avisan si otra persona marcó «No aplica» mientras se subía la foto del estudio; la ficha sí.
- **Sin probar:** «Imprimir todas» por tandas en Safari, Firefox y teléfono (en Chrome, con impresora simulada); nada en teléfonos reales.
- **Decisiones aún no escritas en otro lado:** dos que tomaron los agentes, no Ángel **[doc]**: si se elige una foto y se cambia de paciente sin guardarla, se descarta; y lo visto se recuerda hasta 15 minutos.
- **Para no perder tiempo:** Safari (WebKit) no está instalado donde se construye; sus pruebas solo corren en GitHub. Las de navegador vuelven a dibujar imágenes en `docs/`: regresarlas antes de guardar. En una prueba, crear el aparato de una persona y luego entrar con su enlace le quita la sesión al aparato: usar dos personas. No se pudo reproducir la posible falla de los PDF de varias hojas en iPhone **[doc]**.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager):**
  1. ¿Se quitan del repaso uno por uno las interconsultas en espera? Hoy se proponen: la que espera estudios solo ofrece «Ver»; la ya pedida, «Ya está». La sesión anterior recomendaba quitar la que espera estudios. No se construye sin respuesta.
  2. Al suspender una cirugía por falta de material, ¿el paciente queda en «Espera material», como en Piso? Hoy no (1295). Sin prisa; toca también a Quirófano.
- **Primer paso al retomar:** ver en qué van los PR 241, 240 y 242, y leer el pedido más nuevo del Project Manager.
