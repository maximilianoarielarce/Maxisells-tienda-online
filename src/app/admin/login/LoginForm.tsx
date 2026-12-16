'use client';

import { useActionState } from 'react';
import { login } from '../actions';

export default function LoginForm() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="form-card">
      <label className="field"><span>Clave</span><input type="password" name="password" required autoFocus /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn btn-primary" disabled={pending}>Entrar</button>
    </form>
  );
}
