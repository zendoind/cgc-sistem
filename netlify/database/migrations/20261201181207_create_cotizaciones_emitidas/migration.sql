CREATE TABLE "cotizaciones_emitidas" (
	"solicitud" uuid PRIMARY KEY,
	"numero" integer NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE FUNCTION public.emitir_cotizacion(id_solicitud uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  numero_asignado integer;
BEGIN
  LOCK TABLE public.cotizaciones_emitidas IN SHARE ROW EXCLUSIVE MODE;

  SELECT numero INTO numero_asignado
  FROM public.cotizaciones_emitidas WHERE solicitud = id_solicitud;
  IF FOUND THEN
    RETURN numero_asignado;
  END IF;

  SELECT COALESCE(MAX(numero) + 1, 4644) INTO numero_asignado
  FROM public.cotizaciones_emitidas;
  INSERT INTO public.cotizaciones_emitidas (solicitud, numero)
  VALUES (id_solicitud, numero_asignado);
  RETURN numero_asignado;
END;
$$;
