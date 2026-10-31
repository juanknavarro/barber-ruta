'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Navigation, Clock, MapPin } from 'lucide-react';
import { AppointmentStatus } from '@/types/database';

interface RouteTrackerMapProps {
  barberLat: number;
  barberLng: number;
  clientLat: number;
  clientLng: number;
  status?: AppointmentStatus;
  clientName?: string;
  className?: string;
}

// Custom Pin for Barber's Motorcycle
const createMotorcycleIcon = () => {
  return L.divIcon({
    className: 'custom-motorcycle-marker',
    html: `
      <div style="position: relative; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;">
        <div style="position: absolute; width: 44px; height: 44px; border-radius: 50%; background: rgba(59, 130, 246, 0.3); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
        <div style="position: relative; width: 34px; height: 34px; border-radius: 50%; background: #3b82f6; border: 3px solid #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 16px;">
          🛵
        </div>
      </div>
    `,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
};

// Custom Pin for Client's House
const createHomeIcon = () => {
  return L.divIcon({
    className: 'custom-home-marker',
    html: `
      <div style="position: relative; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center;">
        <div style="position: relative; width: 32px; height: 32px; border-radius: 50%; background: #f59e0b; border: 3px solid #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 15px;">
          🏠
        </div>
      </div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
};

// Map auto-bounds controller
function MapAutoBounds({
  barberPos,
  clientPos,
}: {
  barberPos: [number, number];
  clientPos: [number, number];
}) {
  const map = useMap();
  useEffect(() => {
    if (barberPos[0] && barberPos[1] && clientPos[0] && clientPos[1]) {
      const bounds = L.latLngBounds([barberPos, clientPos]);
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 16 });
    }
  }, [barberPos, clientPos, map]);

  return null;
}

export default function RouteTrackerMap({
  barberLat,
  barberLng,
  clientLat,
  clientLng,
  status = 'en_camino',
  clientName = 'Cliente',
  className = 'h-72 sm:h-80 w-full',
}: RouteTrackerMapProps) {
  const [routeCoordinates, setRouteCoordinates] = useState<[number, number][]>([]);
  const [etaMinutes, setEtaMinutes] = useState<number | null>(null);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(true);

  const motoIcon = useMemo(() => createMotorcycleIcon(), []);
  const homeIcon = useMemo(() => createHomeIcon(), []);

  const barberPos: [number, number] = [barberLat, barberLng];
  const clientPos: [number, number] = [clientLat, clientLng];

  // Fetch full street-level geometry from OSRM
  useEffect(() => {
    let isCancelled = false;

    async function fetchRoadGeometry() {
      setIsLoadingRoute(true);
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${barberLng},${barberLat};${clientLng},${clientLat}?overview=full&geometries=geojson`;
        const res = await fetch(url, { headers: { Accept: 'application/json' } });

        if (!res.ok) throw new Error('OSRM route failed');
        const data = await res.json();

        if (data.routes && data.routes.length > 0 && !isCancelled) {
          const route = data.routes[0];
          // OSRM GeoJSON is [lng, lat], Leaflet needs [lat, lng]
          const coords: [number, number][] = route.geometry.coordinates.map(
            (coord: [number, number]) => [coord[1], coord[0]]
          );
          setRouteCoordinates(coords);
          setEtaMinutes(Math.max(1, Math.ceil((route.duration ?? 0) / 60)));
          setDistanceKm(Number(((route.distance ?? 0) / 1000).toFixed(1)));
        } else if (!isCancelled) {
          // Fallback straight line
          setRouteCoordinates([barberPos, clientPos]);
        }
      } catch (err) {
        console.warn('[RouteTrackerMap] Falling back to straight line:', err);
        if (!isCancelled) {
          setRouteCoordinates([barberPos, clientPos]);
          setEtaMinutes(15);
        }
      } finally {
        if (!isCancelled) setIsLoadingRoute(false);
      }
    }

    if (barberLat && barberLng && clientLat && clientLng) {
      fetchRoadGeometry();
    }

    return () => {
      isCancelled = true;
    };
  }, [barberLat, barberLng, clientLat, clientLng]);

  return (
    <div className={`relative rounded-3xl overflow-hidden border border-neutral-800 bg-neutral-900 shadow-xl ${className}`}>
      {/* Live status badge overlay */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2 pointer-events-none">
        <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-neutral-950/90 backdrop-blur border border-neutral-800 text-xs font-semibold text-white flex items-center gap-1.5 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
          <span>Moto en Ruta</span>
        </div>

        {etaMinutes !== null && (
          <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-amber-500/90 backdrop-blur text-neutral-950 text-xs font-bold flex items-center gap-1 shadow-lg">
            <Clock className="w-3.5 h-3.5" />
            <span>Llegada en ~{etaMinutes} min ({distanceKm ?? 0} km)</span>
          </div>
        )}
      </div>

      <MapContainer
        center={barberPos}
        zoom={14}
        scrollWheelZoom={false}
        className="w-full h-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapAutoBounds barberPos={barberPos} clientPos={clientPos} />

        {/* Real road polyline */}
        {routeCoordinates.length > 0 && (
          <Polyline
            positions={routeCoordinates}
            pathOptions={{
              color: '#3b82f6',
              weight: 5,
              opacity: 0.85,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
        )}

        {/* Barber's motorcycle pin */}
        <Marker position={barberPos} icon={motoIcon} />

        {/* Client's house pin */}
        <Marker position={clientPos} icon={homeIcon} />
      </MapContainer>
    </div>
  );
}

