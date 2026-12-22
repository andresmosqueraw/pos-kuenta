'use client';

import { useSyncExternalStore } from 'react';

import { CLAVE_TEMA as CLAVE } from './TemaScript';

export type Tema = 'light' | 'dark';
const EVENTO = 'kuenta-tema';

function suscribir(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  window.addEventListener('storage', aviso);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener('storage', aviso);
  };
}

function leer(): Tema {
  return localStorage.getItem(CLAVE) === 'dark' ? 'dark' : 'light';
}

export function cambiarTema(tema: Tema) {
  localStorage.setItem(CLAVE, tema);
  document.documentElement.classList.toggle('dark', tema === 'dark');
  document.body.classList.toggle('dark', tema === 'dark');
  window.dispatchEvent(new Event(EVENTO));
}

export function useTema(): Tema {
  return useSyncExternalStore(suscribir, leer, () => 'light' as const);
}
