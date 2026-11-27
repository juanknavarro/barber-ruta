'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Navigation, MapPin } from 'lucide-react';
import { reverseGeocodeNominatim } from '@/services/routing';

interface LocationPickerProps {
  initialLat?: number;
  initialLng?: number;
  onChange: (lat: number, lng: number) => void;
  className?: string;
  label?: string;
  onAddressResolved?: (address: string) => void;
  currentAddress?: string;
}

// Custom modern SVG marker to eliminate broken Leaflet default icon issues in Next.js Turbopack
const createCustomPinIcon = () => {
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="position: relative; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; cursor: grab;">
        <div style="position: absolute; width: 36px; height: 36px; border-radius: 50%; background: rgba(245, 158, 11, 0.25); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
        <div style="position: relative; width: 30px; height: 30px; border-radius: 50%; background: #f59e0b; border: 3px solid #ffffff; box-shadow: 0 4px 10px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; color: #171717; font-weight: bold; font-size: 14px;">
          ✂️
        </div>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
};

// Component to handle map clicks and moving the marker
function MapEventsHandler({
  onLocationSelect,
}: {
  onLocationSelect: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

// Controller to smoothly pan/fly when position changes programmatically
function MapRecenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    try {
      if (map && map.getContainer()) {
        map.flyTo([lat, lng], map.getZoom(), { duration: 1.2 });
      }
    } catch {
      // Ignore flyTo errors if map is unmounting
    }
  }, [lat, lng, map]);
  return null;
}

export default function LocationPicker({
  initialLat = 8.7509, // Montería default as requested
  initialLng = -75.8814,
  onChange,
  className = 'h-72 w-full',
  label,
  onAddressResolved,
  currentAddress,
}: LocationPickerProps) {
  const [isMounted, setIsMounted] = useState(false);
  const [mapKey] = useState(
    () => `leaflet-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const [position, setPosition] = useState<[number, number]>([initialLat, initialLng]);
  const [isLocating, setIsLocating] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(currentAddress || null);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Ensure Leaflet only mounts after client DOM commit and tears down cleanly on unmount
  useEffect(() => {
    setIsMounted(true);
    return () => setIsMounted(false);
  }, []);

  // Sync state if props change from outside (e.g. phone auto-recognition)
  useEffect(() => {
    if (initialLat && initialLng) {
      setPosition([initialLat, initialLng]);
    }
  }, [initialLat, initialLng]);

  // Sync address text from parent (e.g. manual typing in input or phone lookup)
  useEffect(() => {
    if (currentAddress !== undefined) {
      setResolvedAddress(currentAddress);
    }
  }, [currentAddress]);

  const customIcon = useMemo(() => createCustomPinIcon(), []);

  const triggerReverseGeocode = async (lat: number, lng: number) => {
    setIsGeocoding(true);
    try {
      const address = await reverseGeocodeNominatim(lat, lng);
      if (address) {
        setResolvedAddress(address);
        onAddressResolved?.(address);
      }
    } catch (err) {
      console.warn('Error in reverse geocoding:', err);
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleMarkerDragEnd = (event: L.DragEndEvent) => {
    const marker = event.target;
    if (marker) {
      const newPos = marker.getLatLng();
      setPosition([newPos.lat, newPos.lng]);
      onChange(newPos.lat, newPos.lng);
      triggerReverseGeocode(newPos.lat, newPos.lng);
    }
  };

  const handleLocationSelect = (lat: number, lng: number) => {
    setPosition([lat, lng]);
    onChange(lat, lng);
    triggerReverseGeocode(lat, lng);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('La geolocalización no está soportada en tu navegador.');
      return;
    }

    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        setPosition([latitude, longitude]);
        onChange(latitude, longitude);
        triggerReverseGeocode(latitude, longitude);
      },
      (err) => {
        setIsLocating(false);
        console.warn('Geolocation error:', err);
        setGeoError('No se pudo obtener tu ubicación actual. Puedes mover el pin manualmente.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="relative space-y-2">
      <div className={`relative rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-900 shadow-inner ${className}`}>
        {isMounted ? (
          <MapContainer
            key={mapKey}
            center={position}
            zoom={15}
            scrollWheelZoom={false}
            className="w-full h-full z-0"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapEventsHandler onLocationSelect={handleLocationSelect} />
            <MapRecenter lat={position[0]} lng={position[1]} />
            <Marker
              position={position}
              draggable={true}
              icon={customIcon}
              eventHandlers={{
                dragend: handleMarkerDragEnd,
              }}
            />
          </MapContainer>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-neutral-500">
            Inicializando mapa...
          </div>
        )}

        {/* Floating Quick Action Button & Address Preview */}
        <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col gap-2 pointer-events-none">
          {(resolvedAddress || currentAddress || isGeocoding) && (
            <div className="pointer-events-auto bg-neutral-950/90 border border-neutral-700/80 rounded-xl px-3 py-1.5 shadow-lg backdrop-blur flex items-center gap-2 text-xs">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              {isGeocoding ? (
                <span className="text-amber-300 animate-pulse flex items-center gap-1 font-medium">
                  <Navigation className="w-3 h-3 animate-spin" />
                  Detectando dirección con OpenStreetMap...
                </span>
              ) : (
                <span className="text-neutral-200 font-medium truncate">
                  📍 {resolvedAddress || currentAddress}
                </span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between">
            <div className="pointer-events-auto">
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={isLocating}
                className="px-3.5 py-2 rounded-xl bg-neutral-900/95 hover:bg-neutral-800 border border-neutral-700 text-amber-400 hover:text-amber-300 text-xs font-semibold shadow-lg backdrop-blur flex items-center gap-2 transition disabled:opacity-50"
              >
                <Navigation className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
                {isLocating ? 'Obteniendo GPS...' : '📍 Usar mi ubicación actual'}
              </button>
            </div>

            <div className="pointer-events-none hidden sm:block">
              <span className="px-2.5 py-1 rounded-lg bg-neutral-950/80 border border-neutral-800 text-[11px] text-neutral-400 backdrop-blur">
                Arrastra el pin o toca el mapa
              </span>
            </div>
          </div>
        </div>
      </div>

      {geoError && (
        <p className="text-xs text-rose-400 px-1">{geoError}</p>
      )}

      <div className="flex flex-wrap items-center justify-between text-[11px] text-neutral-500 px-1 gap-1">
        <span>Coordenadas fijadas: {position[0].toFixed(5)}, {position[1].toFixed(5)}</span>
        {isGeocoding ? (
          <span className="text-amber-400 flex items-center gap-1 animate-pulse font-medium">
            <Navigation className="w-3 h-3 animate-spin" />
            Detectando dirección con Nominatim...
          </span>
        ) : (resolvedAddress || currentAddress) ? (
          <span className="text-neutral-300 font-medium truncate max-w-[260px] sm:max-w-md">
            📍 {resolvedAddress || currentAddress}
          </span>
        ) : (
          <span className="text-amber-400/80">{label || 'Entrega exacta a domicilio'}</span>
        )}
      </div>
    </div>
  );
}

