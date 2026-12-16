import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container section center">
      <h1>No encontramos esta página</h1>
      <p><Link href="/productos" className="btn btn-primary">Ver productos</Link></p>
    </div>
  );
}
