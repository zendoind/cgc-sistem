# CGC Bordados

Pedidos, cotizaciones y finanzas del taller. La página se publica en Netlify y los datos viven en Supabase. El navegador no se conecta a la base: habla con `/api` en Netlify, y esa función usa la clave secreta de Supabase.

## Antes de publicar

1. En el SQL Editor del proyecto **cgc bordados** (`https://ezwelilgzhrtgorzazuv.supabase.co`), ejecutá el archivo completo `supabase/migrations/20261203220000_esquema_cgc.sql`. El proyecto tiene que estar vacío. No hace falta crear usuarios en Authentication.
2. En Netlify → Site configuration → Environment variables, cargá estas variables y volvé a desplegar el sitio (Deploys → Trigger deploy). Las funciones las leen en el servidor. No las marques como expuestas al navegador.

| Variable | Valor |
| --- | --- |
| `SUPABASE_URL` | `https://ezwelilgzhrtgorzazuv.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave **service_role** o **secret** de Supabase → Project Settings → API Keys. No es la publishable ni la anon. |
| `CGC_CLAVE_DUENO` | `cgc` |
| `CGC_CLAVE_EMPLEADO` | `zendo` |
| `CGC_SESION_SECRETO` | Un texto largo y aleatorio, por ejemplo el resultado de `openssl rand -base64 32`. Si lo cambiás, hay que volver a entrar. |

La clave publishable (`sb_publishable_…`) no se usa. No la pongas en el sitio.

Dueño (Walt, contraseña de `CGC_CLAVE_DUENO`): ve todo, incluida Finanzas. Empleado (contraseña de `CGC_CLAVE_EMPLEADO`): solo Nuevos pedidos, Armar cotizaciones y Pedidos en curso.

## Probar en esta computadora

`npm test` revisa la lógica contra una base en memoria. `npm run dev` abre el sitio en http://127.0.0.1:4173 con las mismas contraseñas, sin tocar Supabase.
