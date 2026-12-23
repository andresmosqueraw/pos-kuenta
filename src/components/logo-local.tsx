import type { Restaurante } from '@/types/database';
import { Store } from 'lucide-react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

/** Logo cuadrado del local; si no tiene, un ícono de tienda. */
export function LogoLocal({ local, className }: { local?: Pick<Restaurante, 'nombre' | 'logo_url'> | null; className?: string }) {
  if (local?.logo_url) {
    return (
      <Image
        src={local.logo_url}
        alt={`Logo de ${local.nombre}`}
        width={64}
        height={64}
        className={cn('size-8 shrink-0 rounded-lg object-cover', className)}
      />
    );
  }
  return (
    <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground', className)}>
      <Store className="size-4" />
    </div>
  );
}
