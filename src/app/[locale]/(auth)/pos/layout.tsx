import type { Metadata } from 'next';
import type React from 'react';
import { CartProviderWrapper } from './components/CartProviderWrapper';

export const metadata: Metadata = {
  title: 'Punto de venta · Kuenta',
  description: 'Punto de venta',
};

export default function POSLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <CartProviderWrapper>{children}</CartProviderWrapper>;
}
