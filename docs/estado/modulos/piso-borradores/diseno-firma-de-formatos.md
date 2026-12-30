# 127 c · A nombre de quién sale cada formato (diseño, sin código)

Leído en develop abcc61076 y en la rama de Acceso `acceso-matricula-del-jefe` f753702b3, luego confirmado en 5221e514d (PR 409, migración 1480). Rutas de SQL: `supabase/migrations/`. No se levantó base ni se ejecutó nada.

## 1. La regla
1. **Titular del formato**, el primero que exista:
   a. el médico tratante de la estancia;
   b. sin tratante y cirugía de consulta externa: el médico que la manda;
   c. sin tratante y cirugía de urgencia: el cirujano de la urgencia.
2. Si el titular está **disponible hoy**, firma él.
3. Si está ausente por cualquier ausencia vigente del calendario, firma **su suplente**, si está disponible.
4. Si no hay titular, no tiene suplente o el suplente tampoco está: **el jefe** (quien suple la jefatura hoy, o el jefe). No se busca al suplente del suplente.

**Tratante de baja, o suplente de fuera que ya terminó, con pacientes a su nombre (decidido por el PM):** cuenta como no disponible. Si tiene en el calendario una ausencia vigente con suplente disponible, firma ese suplente; si no, firma el jefe hasta que se reasigne el paciente.

**Disponible:** persona activa, sin ausencia vigente ese día y, si es suplente de fuera, dentro de sus fechas. «Hoy» es el día del hospital.
Quien imprime **nunca** firma por serlo; sigue en el pie («Impreso… · nombre»).

## 2. La función (Piso la crea; nadie la copia)
```
app.firma_de_formato(p_servicio uuid, p_estancia uuid, p_cirugia uuid) returns jsonb
  language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp
  revoke all … from public, anon, authenticated, service_role
→ { "persona": uuid, "nombre": text, "matricula": text | null, "tipo": "medico_base"|"jefe",
    "grado": null, "suplente": boolean, "por": "titular"|"suplente"|"jefe", "falta_matricula": boolean }
```
- Interna, igual que `matricula_de(persona, servicio)`: la llama otra función `security definer` que ya sacó el servicio de la sesión en su primera línea. El navegador no puede llamarla ni mandar el servicio.
- Se pasa estancia, cirugía o las dos. Busca ambas con `servicio_id = p_servicio`; lo ajeno da P0002. Si solo llega la cirugía, usa su estancia.
- `suplente` es solo «suple la jefatura»: así `personaEnFirma` (src/lib/pdf/plantillas/formatos/hojas.tsx:110) no le pone «Encargado de la jefatura» al suplente del médico. Este sale «Médico de base · Mat. …».
- `por` es para pruebas y soporte. No lleva el motivo ni las fechas de la ausencia: son privados (0270).
- Null solo si el servicio no tiene ni jefe activo: la hoja sale con el renglón en blanco.

## 3. De dónde sale cada dato
| Dato | Origen |
|---|---|
| Tratante | `estancias.medico_tratante_id` (0016; se lee así en 1140:1537) |
| Médico que manda (externa) | `cirugias.solicitante_id` con `origen = 'externa'` (0013:272; lo pone la sesión: 1136:1659 y 1260:335). Coincide con `solicitudes_externa.declarado_por` (0890:217) |
| Cirujano de la urgencia | `cirugias.cirujano_id` con `origen = 'urgencia'` (0850:40; obligatorio al registrarla: 1136:1796-1804, 1915). Al cerrar puede cambiar por quien operó (1262:274) |
| Ausencia, cualquier tipo | `app.personal_ausente(persona, fecha)` (0016:288). Solo puede haber una vigente a la vez (exclude, 0016:267) |
| Su suplente | `ausentismos.suplente_id` de esa ausencia vigente (1409:21) |
| Suplente de fuera en sus fechas | `app.opera_ese_dia(servicio, persona, día)` (1448:7) |
| Jefe o quien suple la jefatura | `suplencias_jefatura`, luego `personal.tipo = 'jefe'` activo: el mismo bloque de 1140:1495-1504, que se mueve aquí |
| Hoy | `app.hoy_del_servicio(servicio)` (0800) |
| Nombre | `personal.nombre_completo` |
| Matrícula | `app.matricula_de(persona, servicio)` (1480 del PR 409). Nuestra migración va **después** |

`app.persona_de_formato` (0391:375) lee hoy la matrícula de `medicos_base` y `residentes`; en la misma migración pasa a `matricula_de`. Con eso el directivo de la 4-30-8 también sale con la suya.

**Suplente de fuera (confirmado por Acceso):** `matricula_de` da la suya en el servicio donde suple; lo cubre su prueba 1480 (PR 409, 5221e514d). Es null solo si no la puso o si no es de ese servicio.

## 4. Qué firma en cada formato de Piso
| Formato | Hoy | Queda |
|---|---|---|
| Laboratorio · hojas.tsx:671 | tratante o quien imprime | `firma` |
| Rayos X, tomografía, resonancia · 590 | quien imprime o tratante | `firma` |
| 4-30-200 · 325 | quien imprime o tratante | `firma` |
| Donación y transfusión · 875 y 987 | quien imprime | `firma` |
| 4-30-8, médico responsable · 262 | tratante o quien imprime | `firma` |
| 4-30-8, directivo que autoriza · 267 | jefe | igual |
| Consentimiento, médico tratante · 499 | tratante o vacío | `firma` |
| Vale viejo de material (solo reimpresión) · 838 | tratante o quien imprime | `firma` |

`app.fn_datos_formato` (vigente: 1140:1456) devuelve además `firma`. `tratante`, `jefe` y `quien` se quedan: la app anterior sigue funcionando mientras se publica.

## 5. Dónde se guarda el nombre de la primera impresión
**Piso:** columna nueva `formatos_emitidos.firma jsonb` (admite nulo; lo de §2). La tabla ya es inmutable, con RLS, unidad y servicio (0391:102-140).
- `fn_emitir_formato` (0540:32) la calcula **en la base** al emitir; no la recibe del navegador. Repetir con la misma clave devuelve la misma.
- `fn_reimprimir_formato` (0391:316) copia la del original.
- El PDF usa la firma de la fila emitida, no la recién leída: así papel y registro son el mismo aunque cambie el día en medio (src/lib/servidor/formatos.ts:300-395 y 540-580). La vista previa de una reimpresión también la lee de la fila (`select` de :313).
- Hojas emitidas antes de este cambio (firma nula): la primera reimpresión usa la regla de ese día y la guarda en su fila; las siguientes toman esa. No se inventa quién firmó antes.
- Matrícula en la reimpresión: si la primera vez faltaba y ya se capturó, sale la de **esa misma persona**. El nombre no cambia.

## 6. Material y Quirófano (cada sesión hace lo suyo, con la misma función)
**Material**
- `app.vale_material` (1284:824-846): `solicita` = `coalesce(firma guardada, app.firma_de_formato(v_servicio, (d.e).id, (d.c).id))`. Quita su lectura de `medicos_base`. Sirve igual con internado, externa o urgencia.
- Dónde guardar: `solicitud_material_pedidos.firma jsonb` (tabla 1283:31), una por folio. La escribe `fn_marcar_vale_impreso` (vigente 1414:39) si está vacía. Al deshacer la única impresión con `fn_quitar_vale_impreso` (1414:75), se vacía. Un folio nuevo empieza de cero.
- src/lib/servidor/material/vale.ts:33 y 46-56 (`firmaDe` fija `suplente: false`: debe tomar el de la función), src/lib/material/pedido.ts (`ValeMaterial.solicita`).
- Del papel sale quién pidió el material (decidido por Ángel). Sigue en la app (`solicitada_por`, 1284:723).

**Quirófano**
- Paquete de urgencia, solo los dos renglones «Solicita · matrícula y firma»: src/lib/pdf/plantillas/quirofano/paquete-urgencia.tsx:867 y 1066.
- `app.fn_paquete_urgencia` (0966:151) agrega `firma` al contenido. Ya guarda cada impresión en `impresos_quirofano.contenido` (0930:48): la reimpresión toma la del primer paquete de esa cirugía. Sin tabla nueva.
- src/lib/servidor/quirofano/paquete-urgencia.ts:92 pasa el dato.
- **No cambian** «Cirujano» del paquete (:751-758 y :793) ni de la hoja quirúrgica (hojas.tsx:1007-1012): dicen quién opera, no a nombre de quién sale. Tampoco «Jefe de servicio · firma» (:796).
- Aparte, y suyo: leen la matrícula directo de `medicos_base` en 1136:335-340, 0965:127 y 0989:506; conviene pasarlos a `matricula_de`.

## 7. Sin matrícula: dónde se captura
Comprobado en el código:
- **Médico de base:** Configuración › Personas y acceso › **Médicos de base** › la persona › «Matrícula» (configuracion/personas/_personas/FichaPersona.tsx:419). La pone el jefe o quien suple la jefatura. Puede faltar desde 0805.
- **Jefe:** Configuración › **Mi cuenta** › «Matrícula» (cuenta/MiMatricula.tsx, PR 409). La pone él mismo; **no está** en Personas y acceso. El borrador no servía para este caso.
- **Suplente de fuera:** se escribe al guardar la ausencia (componentes/calendario/servicio/captura/DeFuera.tsx:54) y es obligatoria.

**Sin aviso (Ángel):** no se construye el texto «Falta la matrícula». En el papel queda la raya para escribirla: «<nombre> · Médico de base · Mat. ________». Nunca la de otra persona.

## 8. Migración, MCP y pruebas
- Una de Piso, después de la 1480: función, columna, `persona_de_formato`, `fn_datos_formato`, `fn_emitir_formato` y `fn_reimprimir_formato` (parten de su versión vigente). Material y Quirófano, cada uno la suya, después.
- Compatible con MCP: sí. La regla vive en la base, la lectura en `src/lib` y la pantalla solo enseña.
- Pruebas SQL con **dos unidades en zonas distintas**: tratante; cada tipo de ausencia; primer día, último y el siguiente; suplente; suplente de fuera; suplente ausente; sin suplente; ausencia anulada; sin tratante (externa, urgencia, ninguna); tratante de baja y suplente de fuera terminado, cada uno con y sin ausencia vigente con suplente; jefe y jefatura suplida; matrícula nula sin tomar la de otro; reimpresión antes, durante y después de la ausencia; hoja vieja sin firma; la vecina no ve ni toca nada; nadie ejecuta la función desde fuera.
- Unitarias: cada formato con un residente imprimiendo no lleva su nombre en la firma y sí en el pie; «Mat. ________»; el suplente del médico no dice «Encargado de la jefatura».

## 9. Decidido y abierto
- **Vale de Material (Ángel):** en papel solo el tratante, o a quien le toque por la regla. Quién lo pidió se ve en la app.
- **Aviso de matrícula (Ángel):** no va (§7).
- **Tratante de baja o suplente de fuera que ya terminó (PM):** §1.
- **`matricula_de` da la del suplente de fuera (Acceso):** §3.
- **Abierto, Quirófano:** en el paquete de urgencia cambia solo «Solicita», no «Cirujano».

## 10. Lo construido (Piso, rama `piso/firma-de-formatos`, migración provisional 1593)
- `app.firma_de_formato(servicio, estancia, cirugia)`: la que llaman Material y Quirófano. Con solo la estancia, sin tratante, busca la cirugía de ese internamiento: la viva y, si no hay, la última no cancelada.
- `app.firma_de_hoja(servicio, hoja)` interna y `app.fn_firma_de_hoja(hoja)` para la vista previa de la reimpresión.
- `app.jefatura_de_hoy(servicio)` y `app.firma_ese_dia(servicio, persona, día)`, internas.
- `formatos_emitidos.firma`. En la app, `personaEnFirma(p, enUnRenglon, aMano)`: con `aMano` deja la raya de la matrícula; Material la pide en su vale.
