import type { Metadata } from 'next';
import './globals.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import { CartProvider } from '@/components/CartProvider';
import { isChristmas } from '@/lib/season';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'MaxiSells', template: '%s | MaxiSells' },
  description: 'Electrodomésticos, tecnología y más, con envío a todo el país y garantía oficial de la marca.',
  icons: { icon: '/logo.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <body className={isChristmas() ? 'navidad' : undefined}>
        <CartProvider>
          <Header />
          <main>{children}</main>
          <Footer />
          <WhatsAppFloat />
        </CartProvider>
      </body>
    </html>
  );
}
