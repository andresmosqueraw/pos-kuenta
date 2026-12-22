'use client';

import { useEffect, useState } from 'react';

/** Pinta primero los primeros elementos y el resto justo después, para que la página aparezca al instante. */
export function ListaDiferida({ items, primeros = 8 }: { items: React.ReactNode[]; primeros?: number }) {
  const [todos, setTodos] = useState(items.length <= primeros);

  useEffect(() => {
    if (todos) {
      return;
    }
    const id = requestAnimationFrame(() => setTimeout(() => setTodos(true), 0));
    return () => cancelAnimationFrame(id);
  }, [todos]);

  return <>{todos ? items : items.slice(0, primeros)}</>;
}
