-- Deja entrar a la cuenta de jefe de la demo con correo y contraseña, sin segundo factor.
-- SOLO LOCAL: lo corre montar.sh contra 127.0.0.1, con una contraseña al azar (:contrasena).
update public.personal set requiere_segundo_factor = false where tipo = 'jefe';

update auth.users
   set instance_id = '00000000-0000-0000-0000-000000000000',
       aud = 'authenticated',
       role = 'authenticated',
       email_confirmed_at = now(),
       encrypted_password = extensions.crypt(:'contrasena', extensions.gen_salt('bf')),
       raw_app_meta_data = '{"provider":"email","providers":["email"]}',
       raw_user_meta_data = '{}',
       created_at = coalesce(created_at, now()),
       updated_at = now(),
       confirmation_token = '',
       recovery_token = '',
       email_change = '',
       email_change_token_new = '',
       email_change_token_current = '',
       phone_change = '',
       phone_change_token = '',
       reauthentication_token = ''
 where email = 'jefe.staging@ejemplo.invalid';

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now()
  from auth.users
 where email = 'jefe.staging@ejemplo.invalid'
on conflict do nothing;
