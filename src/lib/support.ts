// Usuarios de soporte de la plataforma (ver api/ops/access). Uno por negocio:
// soporte+<id del account>@enuno.app. El antiguo soporte@enuno.app era uno solo para
// todos y su account_id se re-sellaba en cada acceso, así que una sesión suya abierta en un
// negocio pasaba a otro al refrescar el token. Ninguno se puede suplantar.
const SUPPORT = /^soporte(\+[a-z0-9-]+)?@enuno\.app$/i;

export function isSupportEmail(email: string) {
  return SUPPORT.test(email);
}

export function supportEmailFor(accountId?: string) {
  return accountId
    ? `soporte+${accountId.toLowerCase()}@enuno.app`
    : "soporte@enuno.app";
}
