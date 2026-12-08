# CGC Bordados

Pedidos, cotizaciones y finanzas del taller. El sitio se publica en Cloudflare Pages. El navegador no se conecta a Supabase: llama a `/api`, y esa función (Cloudflare Pages Function) usa la clave secreta.

## Publicar en Cloudflare Pages

1. La migración `supabase/migrations/20261203220000_esquema_cgc.sql` ya está aplicada en el proyecto **cgc bordados**.
2. En Cloudflare, Workers y Pages → Create → Pages → Connect to Git → repositorio `zendoind/cgc-sistem`.
3. Configuración de compilación:
   - Comando de compilación: `npm run build`
   - Directorio de salida: `public`
   - Rama de producción: `main`
4. Las variables del panel son opcionales: si faltan, la función usa la URL del proyecto, la clave publishable, las contraseñas `cgc` y `zendo`, y un secreto de sesión fijo. Si las cargás en Settings → Variables and secrets (Production), pisan esos valores. `SUPABASE_SERVICE_ROLE_KEY`, si la usás, va como secreto (Encrypt).

| Variable | Valor |
| --- | --- |
| `SUPABASE_URL` | `https://ezwelilgzhrtgorzazuv.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave **service_role** o **secret** de Supabase → Project Settings → API Keys. Secreto cifrado. |
| `CGC_CLAVE_DUENO` | `cgc` |
| `CGC_CLAVE_EMPLEADO` | `zendo` |
| `CGC_SESION_SECRETO` | Un texto largo y aleatorio (`openssl rand -base64 32`). Si lo cambiás, hay que volver a entrar. |

No agregues `CGC_ALMACEN`. Esa variable solo existe en la prueba local y, si estuviera en producción, el sitio no usaría Supabase.

Si no hay clave service_role, la función usa la clave publishable del proyecto.

Dueño (contraseña de `CGC_CLAVE_DUENO`): ve todo, incluida Finanzas. Vendedor (contraseña de `CGC_CLAVE_EMPLEADO`): carga pedidos y cotizaciones, ve total, seña, saldo y el estado de cada pedido, también los entregados. No recibe costos, ganancia ni el resto de las finanzas.

## Probar en esta computadora

`npm test` revisa la lógica contra una base en memoria. `npm run pages` levanta Cloudflare Pages en local (`http://127.0.0.1:8788`) también en memoria, sin escribir en Supabase. Hace falta un archivo `.dev.vars` en la raíz:

```
CGC_ALMACEN=memoria
CGC_CLAVE_DUENO=cgc
CGC_CLAVE_EMPLEADO=zendo
CGC_SESION_SECRETO=solo-desarrollo-local
```
