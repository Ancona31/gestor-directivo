# «Completar protocolo»: la base tampoco guarda encima de lo que no se vio

Va encima de `develop` abcc61076, que ya trae el #388, el #401, el #385, el #389 y el #411.

## Qué cambia

Entre la lectura previa y el guardado quedaba un momento en que otra persona podía capturar algo y no se notaba. Ahora la base compara y no guarda: se ve el mismo aviso, lo contestado sigue ahí y con otro toque sí se guarda.

| Lo que hace la otra persona | Antes | Ahora |
| --- | --- | --- |
| Pone «No apto» en la VPO o la VPA, con pendiente abierto o sin él | un «Apto» lo tapaba | avisa «Ahora: No apto · …» |
| Captura otra toma de laboratorio | se agregaba la segunda sin decirlo | avisa; con otro toque quedan las dos |
| Apenas pidió los laboratorios, el electrocardiograma o la tele de tórax | «Se tomaron» o «Ya está» los cerraba | avisa que ya se pidieron y siguen pendientes |

- **El «Apto» desde el pendiente** (lista, pase, uno por uno, ficha y Resumen usan la misma hoja) enseña la última respuesta y manda lo que se vio. Un «No apto» que no se vio se avisa y pide otro toque. Si no se pudo leer, lo dice y no guarda.
- **Un ingreso que se reintenta** tampoco tapa la valoración que otra persona ya contestó: la deja y lo avisa.
- **Lo propio no se pregunta, pero no esconde lo ajeno:** un «No apto» que no se vio se avisa aunque después uno mismo haya guardado algo en otra pantalla.
- **Laboratorios y otros pendientes fuera de «Completar protocolo» siguen igual:** solo se compara si la pantalla manda lo que vio.
- **Repetir** con la misma clave contesta lo que ya quedó. «Se tomaron» repetido ya no cierra lo que ese mismo toque dejó pedido.

Migración `1591_piso_protocolo_lo_visto.sql`: `p_visto` opcional en `fn_capturar_valoracion`, `fn_capturar_bateria` y `fn_decidir_pendiente` (se quita la firma anterior, mismos permisos), y `app.revisar_lo_visto` compara también VPO, VPA, laboratorios y estudios. No toca `fn_egresar_censo`.

**Orden de publicación:** la migración antes que la app. Una app vieja con la base nueva guarda como antes; la app nueva con la base vieja no guarda «Completar protocolo» y lo dice.

## Cierra la tabla «Lo que queda» del #388

| Dato | Ahora |
| ---- | ----- |
| VPO y VPA con «No apto», o sin pendiente abierto | cerrado: la base lo rechaza |
| Laboratorios, otra toma | cerrado: avisa; con otro toque quedan las dos |
| Electrocardiograma y tórax que apenas pidieron | cerrado: avisa y siguen pendientes. También «Se tomaron» en laboratorios |

Conserva lo del #388: se relee en el servidor antes de escribir, el siguiente toque cuenta cuando el aviso lleva un segundo a la vista y lo propio no se avisa como ajeno. La base compara al final, con el paciente ya apartado. Si el cambio llega cuando una parte ya se guardó, lo dice («Una parte sí se guardó…») y al repetir no se duplica.

## Compatible con MCP: sí

- **La regla está en la base**, igual para la web que para otro proceso.
- **`guardarProtocoloCompleto(cliente, entrada)`** exige `visto` (#388), lo compara con una lectura nueva y lo manda en cada parte a la base; contesta `cambio` si otra persona cambió algo y `enParte` si ya se había guardado una parte. No conoce Next.
- **`capturarValoracion`, `capturarBateria` y `decidirPendiente`** reciben `visto` tal cual y lo limpian dentro.
- **La acción** solo crea el cliente, comprueba la sesión y la llama.
- **La unidad y el servicio** salen de la sesión; los ids de otro servicio no cuentan como vistos ni dicen nada de allá.
- `verificar-capas` pasa sin subir ninguna excepción.

## Lo que queda

- «Hecho» o «No aplica» sobre el pendiente de una VPO o VPA lo cierra sin mandar lo visto. No captura resultado: el «No apto» sigue siendo el vigente.
- «Se tomaron, falta el resultado» sobre laboratorios que ya estaban pedidos cierra el pendiente, aunque la opción dice «Queda "¿Ya llegaron?"». Ya pasaba; no se cambió.

## Cómo se probó

- `1591_protocolo_lo_visto.sql`: dos hospitales y otro servicio; cinco guardados contra seis cambios ajenos, lo propio, lo anulado, dos tomas del mismo día, claves repetidas, sin lo visto, permisos y firmas únicas.
- `1591_protocolo_lo_visto.sh`: dos conexiones de verdad, una prueba por función, más el «Apto» desde el pendiente y el ingreso que se reintenta. Con la comparación anulada a propósito, las dos fallan.
- Con `develop` abcc61076: 143, 145, 591, 593, 985, 999, 1459, 1461, 1463, 1486, 1487, 1488 y 1591, tipos, formato, lint sin errores, `verificar`, unitarias 5234 de 5234 y `build`.
- Antes, con 422cbf860: `npm run bd:todo` completo, 402 de 402 (en la 1487 no cambió ningún número); unitarias 5234 de 5234, tipos, formato, lint sin errores (2 avisos), `verificar` y `build`.
- Ensayada junto con «egresar con cirugía», aplicada antes: 19 de 19 pruebas de base de las dos.
- La prueba de la base entra con la computadora del piso del #385 (`lib/computadora_del_piso.sql`).
- Firmas al día en 143, 145, 591, 593 y 999: solo se agregó `jsonb` al final.
- Falta el navegador: `e2e/protocolo-sin-pisar.spec.ts` trae siete pruebas nuevas (cinco con el cambio entre la lectura y el guardado, dos desde el pendiente), aún sin correr.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| «Completar protocolo», si nadie cambió nada | igual | igual |
| Si otra persona cambió algo en el instante de guardar | se guardaba encima | uno más: volver a tocar |

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
