-- Miniatura liviana por pedido para exportar "Pedidos en curso" sin bajar las fotos completas.
-- Solo agrega una columna. No borra ni reescribe datos existentes.
-- NULL = todavía no se generó; '' = el pedido no tiene foto de referencia; data URL JPEG = miniatura.

ALTER TABLE pedidos ADD COLUMN miniatura TEXT;
