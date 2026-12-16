import LoginForm from './LoginForm';

export const metadata = { title: 'Admin' };

export default function Login() {
  return (
    <div className="container section narrow">
      <h1>Panel de administración</h1>
      <LoginForm />
    </div>
  );
}
