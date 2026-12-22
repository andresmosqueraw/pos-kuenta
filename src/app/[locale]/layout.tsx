import type { Metadata } from 'next';
import type React from 'react';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { NextIntlClientProvider } from 'next-intl';
import { SCRIPT_TEMA } from '@/utils/TemaScript';
import './globals.css';

export const metadata: Metadata = {
  title: 'Kuenta',
  description: 'Punto de venta para restaurantes',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <style>
          {`
html {
  font-family: ${GeistSans.style.fontFamily};
  --font-sans: ${GeistSans.variable};
  --font-mono: ${GeistMono.variable};
}
        `}
        </style>
        {/* Claro por defecto; oscuro solo si el usuario lo eligió en Ajustes (antes de pintar, sin parpadeo) */}
        {/* eslint-disable-next-line react-dom/no-dangerously-set-innerhtml */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body suppressHydrationWarning>
        {/* Makes translations available to Client Components (useTranslations) */}
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
