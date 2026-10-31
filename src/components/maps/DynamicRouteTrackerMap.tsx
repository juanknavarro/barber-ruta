'use client';

import dynamic from 'next/dynamic';
import React from 'react';
import { Navigation } from 'lucide-react';

export const DynamicRouteTrackerMap = dynamic(
  () => import('./RouteTrackerMap'),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 sm:h-80 w-full rounded-3xl bg-neutral-900 border border-neutral-800 flex flex-col items-center justify-center text-neutral-400 text-xs gap-2 shadow-inner">
        <Navigation className="w-6 h-6 text-blue-400 animate-spin" />
        <span className="font-medium text-neutral-300">Cargando mapa de seguimiento en vivo...</span>
        <span className="text-[11px] text-neutral-500">Trazando ruta con OSRM & OpenStreetMap</span>
      </div>
    ),
  }
);

export default DynamicRouteTrackerMap;

