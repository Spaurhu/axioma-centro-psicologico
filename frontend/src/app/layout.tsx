import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import './globals.css';

export const metadata: Metadata = {
  title: 'Axioma | Centro Psicológico & Bienestar Emocional',
  description: 'Plataforma clínica para gestión psicoterapéutica, agendamiento inteligente y paquetes de salud mental.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-axioma-50 text-axiomaText-ink antialiased selection:bg-axioma-200 selection:text-axiomaText-ink">
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
