-- Pedido 98 · Lo que pide quien valora y el laboratorio escrito a mano se guardan como laboratorio
-- (pedido 98; Ángel, 26 dic: «Sí, propuesta 3»: docs/especificacion/origen/labs-por-pendiente-y-listo.md).
--
-- Una glucosa de 260 pedida al aceptar la VPO se cerraba con texto: nunca llegaba a Laboratorios, no detenía al
-- paciente y el jefe lo programaba sin aviso. Cambia lo del 6 dic («no entra a la pestaña de laboratorios»).
--
--  · Al nacer, TODO «Laboratorio» (lab_especial) sabe qué pide: lo que se reconoce con seguridad va a
--    `datos.estudios` y lo demás a `datos.raro` (separado por comas). Si salió del texto y no de los botones, lleva
--    `datos.del_texto`. Los que ya estaban abiertos se completan aquí igual; lo cerrado no se toca.
--  · Un estudio sin renglón propio (proBNP) se captura por la misma app.fn_capturar_bateria: entra a
--    public.laboratorios_personalizados, queda anotado en `datos.raro_capturados` ({lo pedido: [{nombre, valor, unidad,
--    laboratorio_id, en}]}) y cierra su pendiente en el mismo guardado. Cada renglón puede decir a qué parte de lo
--    pedido contesta (`de`): lo dudoso lo contesta la persona, no se adivina.
--  · Ya no se cierra solo con texto. Con pura foto sí (lo del texto), y la nota dice que no cuenta para los avisos.
--    Lo marcado con botón sigue pidiendo su número (Ángel, 11 dic).
--  · «Deshacer» regresa también los estudios sin renglón propio.
--
--  · Glucosa capilar (Ángel, 26 dic: «Solo avisa»): arriba del corte del servicio, el aviso que ya existe; no detiene.
--
-- Varias unidades: sin tablas nuevas. Todo sale de app.fn_capturar_bateria y app.fn_deshacer_bateria, que toman el
-- servicio de la sesión; cada búsqueda filtra por la estancia y su servicio.

-- ── Reconocer lo pedido ────────────────────────────────────────────────────────
-- Espejo: src/lib/dominio/censo/lectura-de-laboratorios.ts. Lo seguro va a su renglón; lo que se parece o no se reconoce se
-- pregunta. Las tablas de formas de supabase/tests/*_resultado_del_valorador.sql se comprueban en los dos lados.

-- Qué es una frase ya sin acentos ni palabras de más: {hb}…, {otro} (conocido, sin renglón) o null.
create function app.lab_frase(n text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when n ~ '^(hb|hgb|hemoglobina|bh|bhc|biometria|biometria hematica|citometria|citometria hematica|'
            'citologia hematica|cuadro hematico|formula roja|hemograma|hemoleucograma)$' then '{hb}'::text[]
    when n ~ '^(tp|pt|protrombina|tiempo protrombina)$' then '{tp}'::text[]
    when n ~ '^(ttp|ttpa|ttp a|tpt|tpta|aptt|ptta?|tromboplastina|tiempo tromboplastina|'
            'tiempo tromboplastina parcial( activad[oa])?|tiempo parcial tromboplastina( activad[oa])?)$' then '{ttpa}'::text[]
    when n ~ '^(tiempos|tiempos? coagulacion|coagulacion|coagulograma)$' then '{tp,ttpa}'::text[]
    when n ~ '^(inr|rin)$' then '{inr}'::text[]
    when n ~ '^(plaquetas?|plt|trombocitos)$' then '{plaquetas}'::text[]
    when n ~ '^(glucosa|glucemia|glicemia)$' then '{glucosa}'::text[]
    when n ~ '^(quimica|quimica sanguinea|quimica clinica|qs|bioquimic[oa])$' then '{glucosa,creatinina}'::text[]
    when n ~ '^(creatinina|creat|crea|cr|renal|funcion renal|pfr|azoados)$' then '{creatinina}'::text[]
    when n ~ '^(tsh|hormona estimulante tiroides|tirotropina|tiroideo|tiroides|funcion tiroidea)$' then '{tsh}'::text[]
    when n ~ '^((pcr|proteina c reactiva)( cuantitativa)?)$' then '{pcr}'::text[]
    when n ~ '^(procalcitonina|pct)$' then '{procalcitonina}'::text[]
    when n ~ '^(prequirurgicos?|preoperatorios?|preop|preqx|quirurgico|preoperatoria|prequirurgica)$' then '{hb,tp,plaquetas,glucosa}'::text[]
    when n ~ '^(capilar|capilares|glucosa capilar|glucemia capilar|glucemias capilares|glicemia capilar|dxtx?|'
            'dextrostix|destrostix|dextrostick|destrostick|glucometria|probnp|pro bnp|nt probnp|nt pro bnp|'
            'ntprobnp|bnp|hba1c|a1c|(hb|hemoglobina) (a1c|glucosilada|glicosilada|glucosidada|glicada)|sodio|na|'
            'potasio|k|cloro|cl|calcio|ca|calcio ionico|magnesio|mg|fosforo|electrolitos|es|ionograma|'
            'troponinas?|troponinas? (i|t|us|hs|ultrasensible)|ck|cpk|ck ?mb|cpk ?mb|enzimas|enzimas cardiacas|'
            'mioglobina|dimero d|ferritina|hierro|transferrina|cinetica hierro|vitamina (d|c|b12)|b12|'
            'acido folico|folatos|urea|bun|nitrogeno ureico|acido urico|albumina|proteinas totales|globulinas|'
            'tgo|tgp|ast|alt|ggt|fa|fosfatasa alcalina|dhl|ldh|bilirrubinas?|bilirrubina total|hepatico|'
            'funcion hepatica|pfh|amilasa|lipasa|amonio|lipidos|lipidico|colesterol|trigliceridos|hdl|ldl|'
            'lactato|acido lactico|gasometria|gasometria (arterial|venosa)|gases arteriales|ego|general orina|'
            'urocultivo|hemocultivos?|cultivos?|coprocultivo|coprologico|vsg|velocidad sedimentacion|'
            'velocidad sedimentacion globular|fibrinogeno|leucocitos|reticulocitos|hto|hematocrito|frotis|t3|t4|'
            't4 libre|t3 libre|cortisol|pth|paratohormona|hcg|fraccion beta|embarazo|prolactina|testosterona|'
            'grupo|grupo sanguineo|grupo rh|grupo sanguineo rh|rh|factor rh|tipo|cruce|cruzadas|tiempo sangrado|'
            'tiempo sangria|vih|hiv|vdrl|hepatitis|hepatitis (b|c)|hbsag|viral|serologia|factor reumatoide|'
            'antiestreptolisinas|complemento|c3|c4|factor (ii|v|vii|viii|ix|x|xi|xii|xiii)|viii|ix|proteina s|'
            'antitrombina|toxicologico|digoxina|vancomicina|ceruloplasmina|antigeno prostatico|ape|psa)$' then '{otro}' end
$$;

-- Sin «mg/dL», cuya diagonal no separa estudios, ni la hora de la toma («10:30 h», «a las 8 am»); «c/8 h» es «cada 8 h» y
-- «c/ diferencial», «con diferencial»; «B.H.» y «T.P.T.» son BH y TPT.
create function app.lab_sin_unidades(p text) returns text
language plpgsql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
declare
  c_h constant text := '( *(hrs?|hs|h|horas?|am|pm)(?![a-z]))?';
  t text := coalesce(p, '');
begin
  t := regexp_replace(t, '(^|[^a-z])(mg|g|ng|pg|mcg|ug|mmol|meq|ui|mui|miu|u|mil|k) *\/ *(dl|ml|l|ul|mm3)(?![a-z])', '\1 ', 'gi');
  t := regexp_replace(t, '(^|[^a-z0-9:.,])((a|de) +las? +)?([01]?[0-9]|2[0-3]):[0-5][0-9](?![0-9]|:[0-9])' || c_h, '\1 ', 'gi');
  t := regexp_replace(t, '(^|[^a-z])(a|de) +las? +[0-9]{1,2}(?![0-9]|[.,:][0-9])' || c_h, '\1 ', 'gi');
  t := regexp_replace(t, '(^|[^a-z])c *\/ *([0-9])', '\1cada \2', 'gi');
  t := regexp_replace(t, '(^|[^a-z])(?<!(?:hepatitis|prote[ií]na|vitamina) )c *\/ *', '\1con ', 'gi');
  return regexp_replace(t, '(^|[^A-Za-z])([A-Za-z])\. ?([A-Za-z])\.(?: ?([A-Za-z])\.)?', '\1\2\3\4 ', 'g');
end $$;

-- La glucosa capilar solo avisa: no es la de laboratorio ni ocupa su renglón (Ángel, 26 dic).
create function app.lab_es_capilar(p text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(n ~ '\m(dxt|dextro|destro|glucometr)'
      or n ~ '\mcapilar(es)?\M' and (n ~ '^(capilar|capilares|glucosa capilar|glucemia capilar|glucemias capilares|glicemia capilar|dxtx?|'
            'dextrostix|destrostix|dextrostick|destrostick|glucometria)$' or n ~ '\m(glu|glic|azucar)'), false)
    from (select app.lab_nombre_normal(p)) x (n)
$$;

-- Los estudios con renglón a los que se parece («Hb pre», «azúcar en sangre»): se pregunta cuál es.
create function app.estudios_parecidos(p text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when n is null or n ~ '\m(depuracion|aclaramiento|glucosilada|glicosilada|glucosidada|glicada|a1c|electroforesis|'
                                    'fosfato|deshidrogenasa)\M' then '{}'
    else array(select k from unnest(app.estudios_de_pendiente()) k
                where not (k = 'glucosa' and app.lab_es_capilar(p) and n !~ '\m(central|venosa|seric[oa]|plasmatic[oa]|suero)\M')
                  -- En orina u otro líquido solo se piden estos tres, y ahí no son los de sangre.
                  and not (k in ('glucosa', 'creatinina', 'pcr') and fluido
                           and n !~ '\m(central|venosa|seric[oa]|plasmatic[oa]|suero|sangre)\M')
                  and (exists (select from regexp_split_to_table(n, ' ') w
                               where not (fluido and w ~ '^(hemat[oi].*|eritro.*|rojos?|citometr.*|tiempos?)$') and w ~ case k
                                 when 'hb' then '^(hb|hgb|bhc?|hemogl.*|hemat[oi].*|eritro(?!p).*|rojos?|anemia|biometr.*|citometr.*|hemogr.*)$'
                                 when 'tp' then '^(tp|pt|protromb.*|coagul.*|tiempos?)$'
                                 when 'plaquetas' then '^(plaq.*|plt|trombocit.*)$'
                                 when 'glucosa' then '^(gluc(?!ag).*|glice.*|glico.*|gloc.*|glu|azucar.*|quimic.*|bioquimic.*|qs)$'
                                 when 'creatinina' then '^(creatinin.*|creat?|cr|renal|renales|azoados|quimic.*|bioquimic.*|qs)$'
                                 when 'tsh' then '^(tsh|tiroid.*|tirotrop.*)$'
                                 when 'inr' then '^(inr|rin)$'
                                 when 'ttpa' then '^(ttpa?|tpta?|ptta?|aptt|tromboplas.*|coagul.*|tiempos)$'
                                 when 'pcr' then '^(pcr)$'
                                 when 'procalcitonina' then '^(procalc.*|pct)$'
                               end)
                   or k = 'pcr' and n ~ '\mproteina c\M')) end
    from (select y.n, coalesce(y.n ~ '\m(orina|urinari[oa]s?|lcr|cefalorraquideo|liquido|sinovial|pleural|peritoneal)\M', false)
            from (select app.lab_nombre_normal(app.lab_sin_unidades(p))) y (n)) x (n, fluido)
$$;

-- Lee UNA parte de lo pedido (lo que va entre comas): {seguros, raros, reconocido, vacio}. Se separa por «/», «+», «&» y
-- por «y», «con», «más», sin perder nada: lo que no es seguro queda en `raros`, tal como se escribió.
create function app.lab_leer(p text) returns jsonb
language plpgsql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
declare
  c_sobra constant text := '^(nuev[oa]s?|nuevamente|otr[oa]s?|control|controles|tomar?|pedir|solicitar|solicito|solicita|'
    'solicitud|repetir|repeticion|hoy|manana|urgentes?|urgencias?|stat|ya|en|del?|la|el|los|las|sus?|'
    'para|por|favor|ayunas?|ayuno|basal|labs?|laboratorios?|estudios?|examen|examenes|analisis|pruebas?|'
    'resultados?|reporte|traer|recabar|faltan?|pendientes?|ver|revisar|cada|diari[oa]s?|dia|tercer|turnos?|'
    'seriad[oa]s?|noche|tarde|[0-9]{1,2}(h|hs|hrs|am|pm)|actualizar|actualizad[oa]s?|'
    'recientes?|actual|actuales|nivel|niveles|cifras?|valor|valores|determinacion|cuenta|conteo|recuento|'
    'perfil|panel|paquete|bateria|rutina|complet[oa]s?|simple|basic[oa]s?|central|seric[oa]s?|venosa|'
    'plasmatica|sangre|suero|muestra|paraclinicos?|antes|cirugia|qx|vpo|vpa|valoracion|revaloracion|'
    'anestesia|diferencial)$';
  c_elementos constant text := '^(elem|elementos?|parametros?|determinaciones|analitos)$';
  c_cuantos constant text := '^([0-9]+|i|ii|iii|iv|v|vi|xii|xviii|xxiv|tres|cuatro|cinco|seis|siete|ocho|diez|doce|dieciocho|'
    'veinticuatro)$';
  c_plazo constant text := '^[0-9]{1,2}$';
  c_horas constant text := '^(h|hs|hrs?|horas?|min|minutos|dias|am|pm)$';
  c_ruido constant text := '^(pre|pos|post|preop|preqx|preoperatoria|prequirurgica|posquirurgica|postquirurgica)$';
  c_capilar constant text := '^(capilar|capilares|dxtx?|dextrostix|destrostix|dextrostick|destrostick|glucometria)$';
  c_otra constant text := '^(orina|urinari[oa]s?|lcr|cefalorraquideo|liquido|sinovial|pleural|peritoneal|depuracion|aclaramiento|'
    'glucosilada|glicosilada|glucosidada|glicada|a1c|electroforesis|fosfato|deshidrogenasa)$';
  c_fluido constant text := '^(orina|urinari[oa]s?|lcr|cefalorraquideo|liquido|sinovial|pleural|peritoneal)$';
  -- La muestra de sangre: junto a «capilar» o «en orina» son dos estudios, no uno («capilar y central»).
  c_vena constant text := '^(central|venosa|seric[oa]|plasmatic[oa]|suero)$';
  c_sangre constant text := '^(central|venosa|seric[oa]|plasmatic[oa]|suero|sangre)$';
  c_biometria constant text := '^(bh|bhc|biometria|biometria hematica|citometria hematica|citologia hematica|cuadro hematico|'
    'formula roja|hemograma|hemoleucograma)$';
  antes text[]; textos text[]; ns text[];   -- todas las palabras, con lo que las separa
  w int[] := '{}';                          -- las de la parte que se lee, y las que importan
  q int[];
  total int;
  v_seg text[] := '{}'; v_raros text[] := '{}';
  v_parecidas boolean[] := '{}'; v_reconocidas boolean[] := '{}';
  s text[]; r text[]; k text[]; t text; frase text;
  conocidos int; sueltos numeric; largo int; i int; j int; g int;
  otra boolean; abierto boolean; une boolean; biometria boolean; fluido boolean;
  v_otra text[] := '{}';   -- lo que las partes anteriores piden en capilar u orina
  v_suya text[]; tambien text[];
begin
  select array_agg(m[1] order by o), array_agg(m[2] order by o),
         array_agg(regexp_replace(app.lab_nombre_normal(m[2]), '^(qs|bh)[0-9]+e?$', '\1') order by o)
    into antes, textos, ns
    from regexp_matches(app.lab_sin_unidades(p),
                        '([^A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]*)([A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]+)', 'g') with ordinality x (m, o);
  total := coalesce(cardinality(ns), 0);
  for g in 1..total + 1 loop
    -- «vitamina E», «grupo O»: al final no une nada; «y», «con» y «más» sobran.
    une := g <= total and g > 1 and g < total and ns[g] ~ '^(y|e|con|mas|o|u)$';
    if g > total or une or antes[g] ~ '[/+&]' then
      -- Sin las palabras que acompañan.
      q := '{}';
      foreach i in array w loop
        continue when ns[i] ~ c_sobra or ns[i] ~ c_elementos
          or ns[i] ~ c_cuantos and (coalesce(ns[i + 1], '') ~ c_elementos and i + 1 = any (w)
                                    or coalesce(ns[q[cardinality(q)]], '') ~ '^(qs|quimica|sanguinea)$')
          or ns[i] ~ c_plazo and coalesce(ns[i + 1], '') ~ c_horas and i + 1 = any (w)
          or ns[i] ~ c_horas and coalesce(ns[i - 1], '') ~ c_plazo and i - 1 = any (w);
        q := q || i;
      end loop;
      -- De qué habla esta parte en capilar, orina u otro líquido.
      select coalesce(bool_or(ns[x] ~ c_fluido), false),
             array(select k2 from unnest('{glucosa,creatinina,pcr}'::text[]) k2
                    where k2 = 'glucosa' and exists (select from unnest(w) z where ns[z] ~ c_capilar)
                       or exists (select from unnest(w) z where ns[z] ~ c_fluido)
                          and exists (select from unnest(w) z where ns[z] ~ case k2
                                        when 'glucosa' then '^(gluc(?!ag).*|glice.*|glico.*|gloc.*|glu|azucar.*|quimic.*|bioquimic.*|qs)$'
                                        when 'creatinina' then '^(creatinin.*|creat?|cr|renal|renales|azoados|quimic.*|bioquimic.*|qs)$'
                                        else '^pcr$' end))
        into fluido, v_suya from unnest(w) x;
      -- «glucosa capilar y central»: la central también, en su renglón.
      tambien := '{}';
      foreach i in array w loop
        exit when ns[i] !~ c_sobra;
        if ns[i] ~ c_sangre or ns[i] = 'laboratorio' then
          tambien := v_otra;
        end if;
      end loop;
      if exists (select from unnest(w) with ordinality y (x, o)
                  where ns[x] ~ case when fluido then c_sangre else c_vena end
                    and (o = 1 or ns[w[o - 1]] !~ '^(gasometria|gases)$')) then
        tambien := tambien || v_suya;
      end if;
      v_otra := v_otra || v_suya;
      if q = '{}' and tambien <> '{}' then
        v_seg := v_seg || tambien;
        v_reconocidas := v_reconocidas || true;
        v_parecidas := v_parecidas || false;
      elsif q <> '{}' then
        biometria := false;
        s := '{}'; r := '{}'; conocidos := 0; sueltos := 0; otra := false; abierto := false;
        j := 1;
        while j <= cardinality(q) loop
          largo := 0;
          for l in reverse least(5, cardinality(q) - j + 1)..1 loop
            select string_agg(ns[x], ' ' order by o) into frase from unnest(q[j:j + l - 1]) with ordinality y (x, o);
            k := app.lab_frase(frase);
            continue when k is null;
            if k = '{otro}' then
              conocidos := conocidos + 1;
              select string_agg(case when o > 1 then antes[x] else '' end || textos[x], '' order by o) into t
                from unnest(q[j:j + l - 1]) with ordinality y (x, o);
              r := r || trim(regexp_replace(t, '\s+', ' ', 'g'));
              -- El hematocrito viene en la biometría, con la Hb, que es la que avisa.
              if frase in ('hto', 'hematocrito') then
                s := s || 'hb'::text;
              end if;
            else
              s := s || k;
              biometria := biometria or frase ~ c_biometria;
            end if;
            largo := l;
            abierto := false;
            exit;
          end loop;
          if largo = 0 then
            i := q[j];
            otra := otra or ns[i] ~ c_otra;
            if ns[i] ~ c_ruido then
              sueltos := sueltos + 0.5;
            else
              sueltos := sueltos + 1;
              if abierto then
                r[cardinality(r)] := r[cardinality(r)] || ' ' || textos[i];
              else
                r := r || textos[i];
              end if;
              abierto := true;
            end if;
          end if;
          j := j + greatest(largo, 1);
        end loop;
        s := array(select distinct unnest(s));
        -- «BH orina» son dos: la biometría nunca es de orina.
        if sueltos = 0 or cardinality(s) > 1 or cardinality(s) = 1 and conocidos > 0 or biometria and otra then
          v_seg := v_seg || s || tambien;
          v_raros := v_raros || r;
          v_reconocidas := v_reconocidas || (sueltos < 1);
          v_parecidas := v_parecidas || false;
        else
          select trim(regexp_replace(string_agg(case when o > 1 then antes[x] else '' end || textos[x], '' order by o), '\s+', ' ', 'g'))
            into t from (select x, row_number() over (order by o) as o from unnest(w) with ordinality y (x, o)
                          -- «Glucosa en orina y sangre»: la de sangre a su renglón, y la de orina con su nombre.
                          where tambien = '{}'
                             or ns[x] !~ c_sangre and not (ns[x] ~ '^(en|de)$' and coalesce(ns[w[o + 1]], '') ~ c_sangre)) y;
          v_seg := v_seg || tambien;
          v_raros := v_raros || t;
          v_parecidas := v_parecidas || (app.estudios_parecidos(t) <> '{}');
          v_reconocidas := v_reconocidas || (app.estudios_parecidos(t) = '{}' and (otra or conocidos > 0));
        end if;
      end if;
      w := '{}';
    end if;
    if g <= total and not une and ns[g] !~ '^(y|con|mas)$' and not (ns[g] = 'e' and coalesce(ns[g - 1], '') ~ c_cuantos) then
      w := w || g;
    end if;
  end loop;
  -- «glucosa capilar, central»: «central» sola no dice de qué es; se pregunta.
  if v_reconocidas = '{}' and exists (select from unnest(ns) x where x ~ c_sangre)
     and not exists (select from unnest(ns) x where x !~ c_sangre and x !~ '^(en|del?|la|el|y|e|con|mas|o|u)$') then
    return jsonb_build_object('seguros', '[]'::jsonb, 'raros', jsonb_build_array(trim(regexp_replace(p, '\s+', ' ', 'g'))),
                              'reconocido', false, 'vacio', false);
  end if;
  -- Sin nada seguro ni dudoso que separar, tal como se escribió («factor V y VIII», «TGO/TGP»).
  if v_seg = '{}' and cardinality(v_reconocidas) > 0
     and (cardinality(v_reconocidas) = 1
          or not true = any (v_parecidas) and (true = all (v_reconocidas) or false = all (v_reconocidas))) then
    v_raros := array[trim(regexp_replace(p, '\s+', ' ', 'g'))];
  end if;
  return jsonb_build_object(
    'seguros', to_jsonb(array(select x from unnest(app.estudios_de_pendiente()) x where x = any (v_seg))),
    'raros', to_jsonb(v_raros), 'reconocido', true = all (v_reconocidas), 'vacio', cardinality(v_reconocidas) = 0);
end $$;

-- El estudio con renglón que se llama así, solo si TODO el nombre es ese estudio.
create function app.estudio_de_nombre(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when jsonb_array_length(l -> 'seguros') = 1 and l -> 'raros' = '[]' then l #>> '{seguros,0}' end
    from (select app.lab_leer(p)) x (l)
$$;

-- Un resultado sin horas, diluciones (1:80) ni el tramo que es de orina, LCR o capilar: lo demás se sigue leyendo.
create function app.lab_solo_de_sangre(p text) returns text
language plpgsql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
declare
  c_num constant text := '[0-9]+(?:[.,][0-9]+)?';
  c_fin constant text := '(?= *(?:$|[,;·\n+&)]|y ))';
  -- «…capilar 240 y central 260»: ahí sí va la de laboratorio.
  c_sin_vena constant text := '(?![^a-z]*(?:(?:y|e|con|en|de|la) +)*(?:central|venosa|seric[oa]|plasmatic[oa]|suero|sangre|laboratorio))';
  -- «260 de glucosa (Dxtx 240)»: con el número antes, lo que sigue es otra cosa.
  c_no_al_reves constant text := '(?<!(?:^|[,;·\n(+]) *[0-9]+(?:[.,][0-9]+)? *(?:mg *)?(?:de +)?)(?<![0-9] *(?:mg *)?de +)';
  t text := translate(lower(coalesce(p, '')), 'áéíóúü', 'aeiouu');
  n text; m text; une text;
begin
  t := app.lab_sin_unidades(regexp_replace(t, '(^|[^0-9.,])1 *: *[0-9]+', '\1 | ', 'g'));
  t := regexp_replace(t, '(hb|hemoglobina) *(a1c|glucosilada|glicosilada|glicada)( *[0-9.]+)?|hba1c( *[0-9.]+)?', ' | ', 'g');
  for i in 0..1 loop
    n := 'glucosa|glucemia|glicemia|gluc|glu|azucar' || case i when 0 then '' else '|creatinina|creat|crea|cr|pcr|proteina c reactiva' end;
    m := case i when 0 then '(?:capilar(?:es)?|dxtx?|dextrostix|destrostix|dextrostick|destrostick|glucometria)'
                else '(?:orina|urinari[oa]s?|lcr|cefalorraquideo|liquido|sinovial|pleural|peritoneal)'
                     '(?: +(?:orina|urinari[oa]s?|lcr|cefalorraquideo|liquido|sinovial|pleural|peritoneal))*' end;
    une := 'en|de|del|la|el|una|muestra|tira|por' || case i when 0 then '|sangre' else '' end;
    -- «glucosa en orina 100»
    if i = 0 then
      t := regexp_replace(t, '(^|[^a-z])' || c_no_al_reves || '(?:' || n || ') *[:=(]* *(?:(?:' || une || ') +)*' || m || '(?![a-z])'
                             || c_sin_vena || '(?:[^0-9,;a-z]*' || c_num || c_fin || ')?', '\1 ', 'g');
      t := regexp_replace(t, '(^|[^a-z])(?:' || n || ') *[:=(]* *(?:(?:' || une || ') +)*' || m
                             || '(?![a-z])(?![^0-9,;a-z]*[0-9])' || c_sin_vena, '\1 ', 'g');
    else
      t := regexp_replace(t, '(^|[^a-z])(?:' || n || ') *[:=(]* *(?:(?:' || une || ') +)+' || m || '(?![a-z])'
                             || c_sin_vena || '(?:[^0-9,;a-z]*' || c_num || c_fin || ')?', '\1 ', 'g');
      t := regexp_replace(t, '(^|[^a-z])' || c_no_al_reves || '(?:' || n || ') *[:=(]* *' || m || '(?![a-z])'
                             || c_sin_vena || '(?:[^0-9,;a-z]*' || c_num || c_fin || ')?', '\1 ', 'g');
    end if;
    -- «glucosa 100 en orina», «glucosa 260 capilar»
    t := regexp_replace(t, '(^|[^a-z])' || c_no_al_reves || '(?:' || n || ') *[:=]* *[<>]? *' || c_num || ' *[(]* *'
                           || case i when 0 then '(?:(?:por|con|en|de|sangre) +)*' else '(?:en|de|del) +(?:la +)?' end
                           || m || '(?![a-z])' || c_sin_vena || case i when 0 then c_fin else '' end, '\1 ', 'g');
    -- «LCR: glucosa 60»
    t := regexp_replace(t, '(^|[^a-z])' || m || '(?: *:| +con +) *(?:' || n || ')(?![a-z])(?:[^0-9,;a-z]*' || c_num || c_fin || ')?',
                        '\1 ', 'g');
    t := regexp_replace(t, '(^|[,;·\n+&(]|[^a-z]y ) *(?:(?:en|de|del|la) +)*' || m || '(?: +de)? *(?:' || n
                           || ')(?![a-z])(?:[^0-9,;a-z]*' || c_num || c_fin || ')?', '\1 ', 'g');
  end loop;
  return t;
end $$;

-- Los estudios con renglón que nombra un resultado con números («Hb 8.5»): no se guarda como texto.
create function app.lab_valor_nombra(p text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when t !~ '[0-9]' then '{}'
    else array(select k from unnest(app.estudios_de_pendiente()) k where t ~ case k
      -- «BH 8.5»: el número de una biometría es su hemoglobina.
      when 'hb' then '(^|[^a-z])(hb|hgb|hemoglobina|bhc?(?= *[:=]? *[0-9]))([^a-z]|$)'
      when 'tp' then '(^|[^a-z])(tp|tiempo de protrombina|protrombina)([^a-z]|$)'
      when 'plaquetas' then '(^|[^a-z])(plaquetas|plaq|plt|trombocitos)([^a-z]|$)'
      when 'glucosa' then '(^|[^a-z])(glucosa|glucemia|glicemia|gluc|glu|azucar)([^a-z]|$)'
      when 'creatinina' then '(^|[^a-z])(creatinina|creat|crea|cr)([^a-z]|$)'
      when 'tsh' then '(^|[^a-z])(tsh)([^a-z]|$)'
      when 'inr' then '(^|[^a-z])(inr|rin)([^a-z]|$)'
      when 'ttpa' then '(^|[^a-z])(ttpa|ttp|tpta|tpt|aptt|ptta|ptt)([^a-z]|$)'
      when 'pcr' then '(^|[^a-z])(pcr|proteina c reactiva)([^a-z]|$)'
      when 'procalcitonina' then '(^|[^a-z])(procalcitonina|pct)([^a-z]|$)'
      end) end
    from (select app.lab_solo_de_sangre(p)) x (t)
$$;

-- El número de una glucosa capilar escrita dentro de un resultado («glucosa capilar 400», «260 por Dxtx»), o null.
create function app.lab_capilar_en(p text) returns numeric
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(substring(t from '(?:^|[^a-z])(?:capilar(?:es)?|dxtx?|dextrostix|destrostix|dextrostick|destrostick|glucometria)(?![a-z])[^0-9,;]*([0-9]+(?:[.][0-9]+)?)'),
                  substring(t from '([0-9]+(?:[.][0-9]+)?) *(?:mg)? *(?:de +)?(?:(?:glucosa|glucemia|glicemia|gluc|glu|azucar) +)?[(]*(?:(?:por|con|en|de|sangre) +)*(?:capilar(?:es)?|dxtx?|dextrostix|destrostix|dextrostick|destrostick|glucometria)(?![a-z])'))::numeric
    from (select translate(lower(app.lab_sin_unidades(p)), 'áéíóúü', 'aeiouu')) x (t)
$$;

-- Sin las palabras que acompañan («nueva», «tomar», «de control», «urgente»).
create function app.lab_sin_relleno(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select nullif(regexp_replace(trim(regexp_replace(regexp_replace(coalesce(app.lab_nombre_normal(p), ''),
    '\m(nueva|nuevo|otra|otro|control|tomar|toma|pedir|solicitar|repetir|hoy|manana|urgente|en|ayunas|ayuno|labs|laboratorio|laboratorios)\M',
    ' ', 'g'), '\s+', ' ', 'g')), '^((de|del|la|el)( |$))+|( (de|del|la|el))+$', '', 'g'), '')
$$;

-- Las partes de lo escrito: «proBNP, ferritina; sodio». La coma entre números no separa («1,25»).
create function app.lab_piezas(p text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(t order by o), '{}')
    from (select distinct on (lower(t)) t, o
            from (select trim(regexp_replace(x, '\s+', ' ', 'g')) as t, o
                    from regexp_split_to_table(regexp_replace(coalesce(p, ''), '^\s*(labs?|laboratorios?)\s*:', '', 'i'),
                                               ',(?![0-9])|;|·|\n') with ordinality r (x, o)) y
           where t <> '' order by lower(t), o) z
$$;

-- Los datos de un «Laboratorio» con lo que pide: `estudios` y `raro`. Lo marcado con botón no cambia.
create function app.lab_pedido_completo(p_datos jsonb, p_descripcion text) returns jsonb
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v_marcado constant boolean := p_datos ? 'estudios' and not p_datos ? 'del_texto';
  v_estudios text[] := '{}';
  v_raros text[] := '{}';
  l jsonb;
  t text;
begin
  if v_marcado then
    if not p_datos ? 'raro' then
      return p_datos;
    end if;
    v_estudios := array(select jsonb_array_elements_text(p_datos -> 'estudios'));
  end if;
  foreach t in array app.lab_piezas(case when v_marcado then p_datos ->> 'raro' else p_descripcion end) loop
    -- «glucosa y HbA1c», «BH/QS»: lo seguro a su renglón y lo demás aparte.
    l := app.lab_leer(t);
    v_estudios := v_estudios || array(select jsonb_array_elements_text(l -> 'seguros'));
    v_raros := v_raros || case when (l ->> 'vacio')::boolean then array[t] else array(select jsonb_array_elements_text(l -> 'raros')) end;
  end loop;
  return (p_datos - 'estudios' - 'raro' - 'del_texto')
      || case when v_estudios <> '{}' then jsonb_build_object('estudios',
           (select jsonb_agg(k order by array_position(app.estudios_de_pendiente(), k))
              from (select distinct unnest(v_estudios)) x (k))) else '{}' end
      || case when v_raros <> '{}' then jsonb_build_object('raro', array_to_string(v_raros, ', ')) else '{}' end
      || case when v_marcado then '{}' else '{"del_texto": true}'::jsonb end;
end $$;

-- Va después de datos_pedido (que valida lo que mandó la persona) y antes de solicitud_sigue. Sin condición: también lo que
-- vuelve con el regreso de un egreso.
create function app.lab_especial_que_pide() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Lo ya capturado va con el nombre que se pidió: al reabrir no se vuelve a repartir.
  if jsonb_typeof(new.datos) = 'object' and not new.datos ? 'raro_capturados' then
    new.datos := app.lab_pedido_completo(new.datos, new.descripcion);
  end if;
  return new;
end $$;
create trigger lab_especial_que_pide before insert on public.pendientes
  for each row when (new.tipo = 'lab_especial') execute function app.lab_especial_que_pide();

-- ── Lo que falta y lo que ya está ──────────────────────────────────────────────
create function app.raros_faltantes(p_datos jsonb) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(t order by o), '{}')
    from unnest(app.lab_piezas(p_datos ->> 'raro')) with ordinality x (t, o)
   where not coalesce(p_datos -> 'raro_capturados', '{}'::jsonb) ? t
$$;

create function app.lab_especial_completo(p_datos jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select (p_datos ? 'estudios' or p_datos ? 'raro')
     and app.estudios_faltantes(p_datos) = '{}' and app.raros_faltantes(p_datos) = '{}'
$$;

-- «glucosa 260 mg/dL · proBNP 1450 pg/mL»: la nota de cierre.
create function app.lab_especial_resumen(p_datos jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select nullif(concat_ws(' · ', app.estudios_resumen(p_datos),
    (select string_agg(concat_ws(' ', v ->> 'nombre', v ->> 'valor', v ->> 'unidad'), ' · ' order by t.o, r.n)
       from unnest(app.lab_piezas(p_datos ->> 'raro')) with ordinality t (t, o)
      cross join lateral jsonb_array_elements(coalesce(p_datos -> 'raro_capturados' -> t.t, '[]')) with ordinality r (v, n))), '')
$$;

-- El mismo estudio con otro nombre («NT-proBNP», «hemoglobina glicosilada») y lo que trae un paquete.
create function app.lab_canonico(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when n in ('probnp', 'pro bnp', 'nt probnp', 'nt pro bnp', 'ntprobnp') then 'probnp'
    when n in ('hba1c', 'hemoglobina glucosilada', 'hemoglobina glicosilada', 'hemoglobina glicada', 'hb glucosilada',
               'hb glicosilada', 'hb a1c', 'hemoglobina a1c') then 'hba1c'
    when n in ('na', 'sodio', 'sodio serico') then 'sodio'
    when n in ('k', 'potasio', 'potasio serico') then 'potasio'
    when n in ('cl', 'cloro', 'cloro serico') then 'cloro'
    when n in ('electrolitos', 'electrolitos sericos') then 'electrolitos'
    when n in ('enzimas cardiacas', 'enzimas') then 'enzimas cardiacas'
    when n in ('ck mb', 'cpk mb', 'ckmb') then 'ck mb'
    else n end
    from (select app.lab_sin_relleno(p)) x (n)
$$;

create function app.lab_responde_a(p_nombre text, p_pedido text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(n = q
      or q = 'electrolitos' and n in ('sodio', 'potasio', 'cloro', 'calcio', 'magnesio', 'fosforo')
      or q = 'enzimas cardiacas' and (n like 'troponina%' or n in ('ck mb', 'cpk', 'ck', 'mioglobina')), false)
    from (select app.lab_canonico(p_nombre), app.lab_canonico(p_pedido)) x (n, q)
$$;

-- Después de guardar una toma: cada «Laboratorio» abierto anota los estudios sin renglón que esa toma le contesta y, con
-- todo, se cierra. Cuenta lo capturado desde él (con lo que cada renglón dijo contestar) y, por su nombre, cualquier toma
-- tomada después de que se pidió, como los estudios con renglón (0962).
create function app.lab_especial_con_otros(b public.baterias_laboratorio, p_pendiente uuid, p_de jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  t text;
  cap jsonb;
  v jsonb;
begin
  for p in select * from public.pendientes x
            where x.estancia_id = b.estancia_id and x.servicio_id = b.servicio_id and x.tipo = 'lab_especial'
              and x.estado = 'abierto' and x.datos ? 'raro' and (x.id = p_pendiente or b.tomado_en >= x.creado_en)
            order by x.creado_en, x.id for update loop
    cap := '{}'::jsonb;
    foreach t in array app.raros_faltantes(p.datos) loop
      select jsonb_agg(y.j order by y.n) into v from (
        select l.secuencia as n, jsonb_build_object('nombre', l.nombre, 'valor', l.valor, 'unidad', l.unidad,
                                                    'laboratorio_id', l.id, 'en', l.tomado_en) as j
          from public.laboratorios_personalizados l
         where l.bateria_id = b.id and l.servicio_id = b.servicio_id and l.anulado_en is null
           and case when p.id = p_pendiente and p_de ? l.id::text then p_de ->> l.id::text = t
                    else app.lab_responde_a(l.nombre, t) end
        union all
        -- La persona dijo que lo pedido era un estudio con renglón («Hb pre»: es la Hb).
        select -1, jsonb_build_object('nombre', app.estudio_etiqueta(f.key), 'valor', app.num_corto(app.estudio_valor(l, f.key)),
                 'unidad', case f.key when 'hb' then 'g/dL' when 'glucosa' then 'mg/dL' end, 'laboratorio_id', l.id, 'en', l.tomado_en)
          from public.laboratorios l
          join jsonb_each_text(coalesce(p_de -> 'fijos', '{}'::jsonb)) f on f.value = t and app.estudio_valor(l, f.key) is not null
         where p.id = p_pendiente and l.bateria_id = b.id and l.servicio_id = b.servicio_id and l.anulado_en is null) y;
      if v is not null then
        cap := cap || jsonb_build_object(t, v);
      end if;
    end loop;
    continue when cap = '{}'::jsonb;
    p.datos := p.datos || jsonb_build_object('raro_capturados', coalesce(p.datos -> 'raro_capturados', '{}'::jsonb) || cap);
    if app.lab_especial_completo(p.datos) then
      update public.pendientes
         set datos = p.datos, estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = left(app.lab_especial_resumen(p.datos), 300)
       where id = p.id and servicio_id = b.servicio_id;
    else
      update public.pendientes set datos = p.datos where id = p.id and servicio_id = b.servicio_id;
    end if;
  end loop;
end $$;

-- Los estudios con renglón: la de 0962; con estudio sin renglón, también se cierra si ese ya estaba.
create or replace function app.lab_especial_progreso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  k text;
  v numeric;
  cap jsonb;
  de_pendiente text := nullif(current_setting('argus.lab_de_pendiente', true), '');
begin
  if new.anulado_en is not null then
    return null;
  end if;
  for p in select * from public.pendientes x
            where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id
              and x.tipo = 'lab_especial' and x.estado = 'abierto' and x.datos ? 'estudios'
              and (x.id::text = de_pendiente or new.tomado_en >= x.creado_en)
            order by x.creado_en, x.id
            for update loop
    cap := coalesce(p.datos -> 'capturados', '{}'::jsonb);
    foreach k in array app.estudios_faltantes(p.datos) loop
      v := app.estudio_valor(new, k);
      continue when v is null;
      cap := cap || jsonb_build_object(k, jsonb_build_object('valor', v, 'laboratorio_id', new.id, 'en', new.tomado_en));
    end loop;
    continue when cap = coalesce(p.datos -> 'capturados', '{}'::jsonb);
    p.datos := p.datos || jsonb_build_object('capturados', cap);
    if app.lab_especial_completo(p.datos) then
      update public.pendientes
         set datos = p.datos, estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = left(app.lab_especial_resumen(p.datos), 300)
       where id = p.id and servicio_id = new.servicio_id;
    else
      update public.pendientes set datos = p.datos where id = p.id and servicio_id = new.servicio_id;
    end if;
  end loop;
  return null;
end $$;

-- ── El cierre a mano ───────────────────────────────────────────────────────────
create or replace function app.lab_especial_pide_resultado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_faltan text[] := app.estudios_faltantes(new.datos);
  -- 1315: el egreso se reconoce por su marca (0670), no por el texto de la nota.
  v_egreso constant boolean := current_setting('argus.cierre_al_egreso', true)
    is not distinct from new.estancia_id::text || '@' || statement_timestamp()::text;
begin
  if coalesce(new.cierre_decision, 'hecho') <> 'hecho' or v_egreso then
    return new;
  end if;
  if app.lab_especial_completo(new.datos) then
    new.cierre_nota := coalesce(nullif(trim(new.cierre_nota), ''), left(app.lab_especial_resumen(new.datos), 300));
    return new;
  end if;
  -- Lo marcado con botón pide su número, con foto o sin ella (Ángel, 11 dic).
  if v_faltan <> '{}' and not new.datos ? 'del_texto' then
    raise exception 'Falta capturar: %', (select string_agg(app.estudio_etiqueta(k), ', ') from unnest(v_faltan) k)
      using errcode = 'P0001', hint = 'faltan_estudios';
  end if;
  if not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                  where j.pendiente_id = new.id and j.servicio_id = new.servicio_id
                    and j.estancia_id = new.estancia_id
                    and a.subido_en is not null and a.anulado_en is null) then
    raise exception 'Captura el resultado con el día de la toma, o toma foto del reporte'
      using errcode = 'P0001', hint = 'falta_resultado';
  end if;
  new.cierre_nota := left(concat_ws(' · ', app.lab_especial_resumen(new.datos), nullif(trim(new.cierre_nota), '')), 240);
  new.cierre_nota := concat_ws(' · ', nullif(new.cierre_nota, ''), 'Solo foto: no cuenta para los avisos');
  return new;
end $$;

-- Lo que le falta, con sus nombres (la captura y los laboratorios abiertos).
do $$
declare
  c record;
  d text;
begin
  for c in select * from (values
    ('app.lab_pendiente_falta(public.estancias, public.pendientes)',
     $v$  if p.tipo = 'lab_especial' and p.datos ? 'estudios' then
    f := array(select app.estudio_etiqueta(x) from unnest(app.estudios_faltantes(p.datos)) x);
    if p.datos ? 'raro' then
      f := f || (p.datos ->> 'raro');
    end if;
    return f;$v$,
     $n$  if p.tipo = 'lab_especial' then
    return array(select app.estudio_etiqueta(x) from unnest(app.estudios_faltantes(p.datos)) x)
           || app.raros_faltantes(p.datos);$n$),
    ('app.labs_abiertos(public.estancias, uuid)',
     $v$          or (p.tipo = 'lab_especial' and p.datos ? 'estudios'))$v$,
     $n$          or p.tipo = 'lab_especial')$n$),
    -- La foto que se pidió se espera también cuando lo capturado no tiene renglón propio.
    ('app.exige_su_foto()',
     $v$       or new.datos -> 'capturados' is distinct from old.datos -> 'capturados' then$v$,
     $n$       or new.datos -> 'capturados' is distinct from old.datos -> 'capturados'
       or new.datos -> 'raro_capturados' is distinct from old.datos -> 'raro_capturados' then$n$),
    -- El pedido: lo que salió del texto se vuelve a sacar de él, y lo capturado lo anota la base.
    ('app.pendiente_datos_pedido()',
     $v$  if new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo$v$,
     $n$  if new.datos ? 'raro_capturados'
     and not exists (select from public.pendientes x
                      where x.id = new.anterior_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo
                        and x.datos -> 'raro_capturados' = new.datos -> 'raro_capturados'
                        and x.datos -> 'raro' = new.datos -> 'raro') then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  if new.datos ? 'del_texto' then
    if new.tipo <> 'lab_especial' or new.anterior_id is null then
      raise exception 'Lo que pide su texto lo anota la base' using errcode = '22023';
    end if;
  elsif new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo$n$),
    -- Un número escrito a mano con el nombre de un estudio con renglón va en su renglón: ahí sí cuenta.
    ('app.lab_otro_nuevo_valido(text, text)',
     $v$  if app.lab_clave_de_nombre(p_nombre) is not null$v$,
     $n$  if coalesce(app.estudio_de_nombre(p_nombre), app.lab_clave_de_nombre(p_nombre)) is not null$n$),
    -- «Hb 8.5» escrito como resultado de otro estudio: tampoco se queda en texto.
    ('app.lab_personalizado_validar(text, text, text, timestamptz, timestamptz)',
     $v$  if length(p_unidad) > 20 then$v$,
     $n$  if app.lab_valor_nombra(p_valor) <> '{}' then
    raise exception '«%» trae un estudio que tiene su renglón: escríbelo ahí, solo el número', p_valor
      using errcode = '22023', hint = 'laboratorio_fijo';
  end if;
  if length(p_unidad) > 20 then$n$),
    -- «Azúcar en sangre» 260: se parece a uno que avisa (procalcitonina «< 0.05» no avisa: pasa). Se guarda aparte solo si la persona dijo que es otro. Con
    -- protocolo, igual con lo pedido que no se reconoce.
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$    perform app.lab_otro_nuevo_valido(v_nombre, v_valor);$v$,
     $n$    perform app.lab_otro_nuevo_valido(v_nombre, v_valor);
    if x ->> 'confirmado' is distinct from 'true' and concat_ws(' ', v_nombre, v_valor) ~ '[0-9]'
       and (app.estudios_parecidos(v_nombre) <> '{}'
            and coalesce(app.estudio_de_nombre(v_nombre), '') not in ('creatinina', 'inr', 'ttpa', 'pcr', 'procalcitonina')
            or e.requiere_protocolo and x ->> 'de' is not null and not (app.lab_leer(x ->> 'de') ->> 'reconocido')::boolean) then
      raise exception 'Di qué resultado es «%»: si es uno que avisa, va en su renglón', v_nombre
        using errcode = '22023', hint = 'laboratorio_dudoso';
    end if;$n$),
    ('app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid)',
     $v$ perform app.lab_otro_nuevo_valido(v_nombre, v_valor);$v$,
     $n$ perform app.lab_otro_nuevo_valido(v_nombre, v_valor);
  if app.estudios_parecidos(v_nombre) <> '{}' and concat_ws(' ', v_nombre, v_valor) ~ '[0-9]'
     and coalesce(app.estudio_de_nombre(v_nombre), '') not in ('creatinina', 'inr', 'ttpa', 'pcr', 'procalcitonina') then
    raise exception 'Di qué resultado es «%»: captúralo en la batería de laboratorios', v_nombre
      using errcode = '22023', hint = 'laboratorio_dudoso';
  end if;$n$),
    -- «Deshacer»: también lo capturado sin renglón propio.
    ('app.pendiente_usa_captura(public.pendientes, timestamptz, text[])',
     $v$                  where k.value ->> 'laboratorio_id' = any (p_labs))$v$,
     $n$                  where k.value ->> 'laboratorio_id' = any (p_labs))
      or exists (select from jsonb_each(coalesce(p.datos -> 'raro_capturados', '{}')) k
                  cross join lateral jsonb_array_elements(k.value) x
                  where x ->> 'laboratorio_id' = any (p_labs))$n$),
    ('app.fn_deshacer_bateria(uuid)',
     $v$    from public.laboratorios l where l.bateria_id = b.id and l.servicio_id = v_servicio;
$v$,
     $n$    from (select y.id from public.laboratorios y where y.bateria_id = b.id and y.servicio_id = v_servicio
          union all
          select y.id from public.laboratorios_personalizados y where y.bateria_id = b.id and y.servicio_id = v_servicio) l;
$n$),
    ('app.fn_deshacer_bateria(uuid)',
     $v$  -- «Corregir …»: se retira el que nació con esos números y vuelve$v$,
     $n$  update public.pendientes y
     set datos = (y.datos - 'raro_capturados')
                 || case when q.quedan <> '{}' then jsonb_build_object('raro_capturados', q.quedan) else '{}' end
    from (select z.id, coalesce(jsonb_object_agg(k.key, k.value) filter (where not exists (
                   select from jsonb_array_elements(k.value) w where w ->> 'laboratorio_id' = any (v_labs))), '{}') as quedan
            from public.pendientes z cross join lateral jsonb_each(z.datos -> 'raro_capturados') k
           where z.servicio_id = v_servicio and z.estancia_id = b.estancia_id and z.estado = 'abierto'
           group by z.id) q
   where y.id = q.id and y.servicio_id = v_servicio and y.datos -> 'raro_capturados' is distinct from q.quedan;
  -- «Corregir …»: se retira el que nació con esos números y vuelve$n$),
    -- La captura: cualquier «Laboratorio», y a qué parte de lo pedido contesta cada renglón.
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$            or (v_p.tipo = 'lab_especial' and v_p.datos ? 'estudios')) then$v$,
     $n$            or v_p.tipo = 'lab_especial') then$n$),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$  f jsonb := coalesce(p_fijos, '{}'::jsonb);$v$,
     $n$  f jsonb := case when jsonb_typeof(p_fijos) = 'object' then p_fijos - 'de' else coalesce(p_fijos, '{}'::jsonb) end;
  -- pedido 98: a qué parte de lo pedido contesta cada renglón ({"fijos": {"hb": "Hb pre"}, <id del otro>: "…"}).
  v_de jsonb := jsonb_build_object('fijos', coalesce(p_fijos -> 'de', '{}'::jsonb));$n$),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$  if exists (select from jsonb_object_keys(f) k$v$,
     $n$  if jsonb_typeof(v_de -> 'fijos') <> 'object'
     or exists (select from (select value as t from jsonb_each_text(v_de -> 'fijos')
                             union all select x.value ->> 'de' from jsonb_array_elements(o) x where jsonb_typeof(x.value) = 'object') y
                 where y.t is not null and (v_p.tipo is distinct from 'lab_especial'
                                            or y.t <> all (app.lab_piezas(v_p.datos ->> 'raro')))) then
    raise exception 'Ese resultado no es de lo que se pidió: vuelve a abrir el pendiente' using errcode = '22023';
  end if;
  if exists (select from jsonb_object_keys(f) k$n$),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$    v_ids := v_ids || to_jsonb(lp.id);
  end loop;$v$,
     $n$    v_ids := v_ids || to_jsonb(lp.id);
    if x ->> 'de' is not null then
      v_de := v_de || jsonb_build_object(lp.id::text, x ->> 'de');
    end if;
  end loop;
  perform app.lab_especial_con_otros(b, v_p.id, v_de);$n$),
    ('app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid)',
     $v$  returning * into l;
  return l;$v$,
     $n$  returning * into l;
  perform app.lab_especial_con_otros(b, null, '{}');
  return l;$n$),
    -- La revaloración lleva los resultados que pidió, no solo «se cumplió».
    ('app.hilos_nodos(uuid[])',
     $v$                   'decision', app.hilo_decision_json(m),$v$,
     $n$                   'decision', app.hilo_decision_json(m),
                   'resultados', coalesce((
                     select jsonb_agg(z.t order by z.en, z.id)
                       from (select distinct x.id, x.cerrado_en as en, app.lab_especial_resumen(x.datos) as t
                               from app.hilo_descendientes(m.id) d
                               join public.pendientes x on x.id = d.hijo_id and x.servicio_id = v_servicio
                              where x.tipo = 'lab_especial' and x.estado = 'resuelto') z
                      where z.t is not null), '[]'::jsonb),$n$)
  ) x (f, viejo, nuevo) loop
    d := pg_get_functiondef(c.f::regprocedure);
    if (length(d) - length(replace(d, c.viejo, ''))) / length(c.viejo) <> 1 then
      raise exception 'pedido 98: % cambió; revisa el resultado del valorador', c.f;
    end if;
    execute replace(d, c.viejo, c.nuevo);
  end loop;
end $$;

-- ── Glucosa capilar: solo avisa (Ángel, 26 dic) ──────────────────────────────────
-- Arriba del mismo corte del servicio que la de laboratorio sale el aviso que ya existe, al tratante y al jefe, y pide
-- confirmarla. No entra al semáforo ni al protocolo: el paciente sigue «Listo para programar». Corregida o anulada, su aviso
-- se retira.
create function app.glucosa_capilar_avisa() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_clave constant text := 'censo:glucosa_capilar:' || new.id::text;
  e public.estancias;
  v numeric;
  v_corte numeric;
  v_nombre text;
  d uuid;
begin
  if tg_op = 'UPDATE' then
    if (new.nombre, new.valor, new.unidad, new.anulado_en) is not distinct from (old.nombre, old.valor, old.unidad, old.anulado_en) then
      return null;
    end if;
    update public.notificaciones y
       set resuelta_en = coalesce(y.resuelta_en, now()), clave_dedupe = left(y.clave_dedupe || ':v' || new.version, 200)
     where y.servicio_id = new.servicio_id and y.clave_dedupe in (c_clave, c_clave || ':jefe');
  end if;
  if new.anulado_en is not null then
    return null;
  end if;
  -- «260», «> 400», «260 mg/dL»; en mmol/L, convertida.
  -- También escrita como resultado de otro: «Laboratorios de control»: «glucosa capilar 400».
  v := case when app.lab_es_capilar(new.nombre) then substring(new.valor from '[0-9]+(?:[.][0-9]+)?')::numeric
            else app.lab_capilar_en(new.valor) end
       * case when concat_ws(' ', new.unidad, new.valor) ~* 'mmol' then 18 else 1 end;
  v_corte := (app.config_censo(new.servicio_id) ->> 'glucosa_no_operable')::numeric;
  select * into e from public.estancias x where x.id = new.estancia_id and x.servicio_id = new.servicio_id;
  if v is null or v <= v_corte or e.id is null or e.egreso_en is not null then
    return null;
  end if;
  select p.nombre_completo into v_nombre from public.pacientes p where p.id = e.paciente_id and p.unidad_id = new.unidad_id;
  foreach d in array array[e.medico_tratante_id, null::uuid] loop
    insert into public.notificaciones
      (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
    values (new.unidad_id, new.servicio_id, d, 'labs_alterados_programado', 'urgente',
            left(format('Glucosa capilar %s mg/dL · %s', app.num_corto(v), coalesce('cama ' || e.cama, v_nombre)), 200),
            left(format('%s: glucosa capilar de %s mg/dL, mayor de %s. Confírmala con una glucosa de laboratorio.%s', v_nombre,
                        app.num_corto(v), app.num_corto(v_corte),
                        case when e.estado = 'programado' then ' Tiene cirugía programada: no se desprogramó.' else '' end), 2000),
            'estancia', e.id, c_clave || case when d is null then ':jefe' else '' end)
    on conflict (servicio_id, clave_dedupe) do nothing;
  end loop;
  return null;
end $$;
create trigger glucosa_capilar_avisa after insert or update on public.laboratorios_personalizados
  for each row execute function app.glucosa_capilar_avisa();

-- ── Los que ya estaban abiertos ────────────────────────────────────────────────
-- Solo aprenden qué piden; lo cerrado se queda como está.
update public.pendientes
   set datos = app.lab_pedido_completo(datos, descripcion)
 where tipo = 'lab_especial' and estado = 'abierto'
   and datos is distinct from app.lab_pedido_completo(datos, descripcion);

-- ── Privilegios ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.estudio_de_nombre(text)', 'app.lab_sin_relleno(text)', 'app.lab_piezas(text)',
                           'app.lab_frase(text)', 'app.lab_sin_unidades(text)', 'app.lab_es_capilar(text)',
                           'app.estudios_parecidos(text)', 'app.lab_leer(text)', 'app.lab_valor_nombra(text)', 'app.lab_solo_de_sangre(text)', 'app.lab_capilar_en(text)', 'app.lab_pedido_completo(jsonb, text)', 'app.raros_faltantes(jsonb)',
                           'app.lab_especial_completo(jsonb)', 'app.lab_especial_resumen(jsonb)', 'app.lab_canonico(text)',
                           'app.lab_responde_a(text, text)', 'app.lab_especial_que_pide()', 'app.glucosa_capilar_avisa()',
                           'app.lab_especial_con_otros(public.baterias_laboratorio, uuid, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
