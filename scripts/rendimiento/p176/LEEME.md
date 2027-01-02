# Prototipo del pedido 176 (desechable, no se une)

Simula leer solo al paciente que entra o sale, y los recortes de consultas. Solo para medir, con datos ficticios.

- `renglones.parche`: B, las listas aceptan al que entra y quitan al que sale.
- `variantes.sql`, `z_novedades.sql`: A, menos consultas y lo del pase solo del paciente.
- `gentio.mjs`: el guion de 50 personas con las variantes. `rafaga.mjs`: 24 relecturas a la vez.
- `zz-real.test.ts`: compara lo juntado con la lectura completa. `sin-nav.mjs`, `toca.mjs`: apoyo.
- C, la espera de 400 a 150 ms, está en `rafaga.ts` de la app.
