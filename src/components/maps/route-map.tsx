'use client';

import React, { useEffect, useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';

interface RouteMapProps {
  originLat: number;
  originLng: number;
  destLat?: number;
  destLng?: number;
  barberCurrentLat?: number;
  barberCurrentLng?: number;
  title?: string;
  className?: string;
}

export default function RouteMap({
  originLat,
  originLng,
  destLat,
  destLng,
  barberCurrentLat,
  barberCurrentLng,
  title = 'Ruta en Mapa',
  className = 'h-72 w-full',
}: RouteMapProps) {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  if (!isClient) {
    return (
      <div className={`rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-500 text-sm ${className}`}>
        <div className="flex items-center gap-2">
          <Navigation className="w-4 h-4 text-amber-400 animate-spin" />
          <span>Cargando mapa interactivo...</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-950 ${className}`}>
      <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-neutral-900/90 backdrop-blur border border-neutral-700/60 text-xs font-medium text-neutral-200 flex items-center gap-1.5 shadow-md">
        <MapPin className="w-3.5 h-3.5 text-amber-400" />
        {title}
      </div>

      {/* Leaflet map container component placeholder ready for dynamic OpenStreetMap tiles */}
      <div className="w-full h-full flex flex-col items-center justify-center bg-neutral-900/40 text-neutral-400 p-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-3">
          🗺️
        </div>
        <p className="text-sm font-semibold text-neutral-200">OpenStreetMap & Leaflet Configurado</p>
        <p className="text-xs text-neutral-400 mt-1 max-w-sm">
          Base: [{originLat.toFixed(4)}, {originLng.toFixed(4)}]
          {destLat && destLng && ` → Destino: [${destLat.toFixed(4)}, ${destLng.toFixed(4)}]`}
        </p>
      </div>
    </div>
  );
}

