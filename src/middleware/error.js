export function notFound(_req, res) {
  res.status(404).json({ error: 'Ruta no encontrada' });
}

export function errorHandler(error, _req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  let status = Number(error.status) || 500;
  let message = error.message || 'Error interno del servidor';
  let details = error.details;

  if (error.name === 'ValidationError') {
    status = 422;
    message = 'Revisa los datos ingresados';
    details = Object.fromEntries(
      Object.entries(error.errors).map(([field, value]) => [field, value.message])
    );
  }

  if (error.name === 'CastError') {
    status = 404;
    message = 'El recurso solicitado no existe';
  }

  if (error.code === 11000) {
    status = 409;
    message = 'Ya existe un registro con esos datos';
  }

  if (error.type === 'entity.too.large') {
    status = 413;
    message = 'La imagen es demasiado grande';
  }

  if (status >= 500) {
    console.error(error);
    message = 'Error interno del servidor';
    details = undefined;
  }

  res.status(status).json({
    error: message,
    ...(details ? { details } : {}),
  });
}
