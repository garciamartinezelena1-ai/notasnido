/* NIDO · configuración de Supabase
   1. Entra en supabase.com → tu proyecto → Project Settings → API (o "Data API").
   2. Copia "Project URL" y la clave "anon public" (también llamada "publishable").
   3. Pégalas aquí abajo, entre las comillas, y guarda.
   La clave anon es pública por diseño: la seguridad la dan los permisos (RLS) del schema.sql.
   NUNCA pegues aquí la clave "service_role" / "secret". */
window.NIDO_CONFIG = {
  SUPABASE_URL: 'https://TU_PROYECTO.supabase.co',
  SUPABASE_ANON_KEY: 'PEGA_AQUI_TU_CLAVE_ANON'
};
