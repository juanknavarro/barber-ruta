'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { Navigation } from 'lucide-react';

export const DynamicLocationPicker = dynamic(
  () => import('./LocationPicker'),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 w-full rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-col items-center justify-center text-neutral-500 text-xs gap-2">
        <Navigation className="w-5 h-5 text-amber-400 animate-spin" />
        <span>Cargando mapa interactivo...</span>
      </div>
    ),
  }
);

export default DynamicLocationPicker;

