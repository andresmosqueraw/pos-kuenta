import { MessageCircle } from 'lucide-react';

const NUMERO = '573193651824';
const MENSAJE = 'Hola, vi la página de Kuenta y quiero saber más.';

export const MENSAJE_MENU = 'Hola, quiero probar Kuenta. Te mando el menú del restaurante para que lo montes.';

export const WHATSAPP_VISIBLE = '319 365 1824';

/** Enlace que abre WhatsApp con un mensaje ya escrito */
export function WhatsApp({ children, className = '', mensaje = MENSAJE }: { children: React.ReactNode; className?: string; mensaje?: string }) {
  return (
    <a
      href={`https://wa.me/${NUMERO}?text=${encodeURIComponent(mensaje)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e78a53] ${className}`}
    >
      <MessageCircle className="size-5 shrink-0" aria-hidden="true" />
      {children}
    </a>
  );
}
