import { RouteCalculationResult } from '@/types/database';
import { APP_NAME } from '@/lib/brand';

/**
 * Calculates Haversine distance in kilometers between two geographical points.
 * Used for fallback calculations and quick local approximations.
 */
function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Calculates travel time and distance between two coordinates using the public OSRM API.
 * In motorcycle/driving routing, urban traffic and detours are accounted for.
 * 
 * If the external API fails or is unreachable, falls back to a 15-minute security buffer
 * with a straight-line Haversine distance approximation.
 *
 * @param originLat - Latitude of origin
 * @param originLng - Longitude of origin
 * @param destLat - Latitude of destination
 * @param destLng - Longitude of destination
 * @returns {Promise<RouteCalculationResult>} Object with distanceKm, durationMinutes, and isFallback status
 */
export async function calculateTravelTime(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number
): Promise<RouteCalculationResult> {
  // If points are identical, travel time is zero
  if (originLat === destLat && originLng === destLng) {
    return {
      distanceKm: 0,
      durationMinutes: 0,
      isFallback: false,
    };
  }

  // Fallback values in case of API failure or network issue
  const approximateDistance = calculateHaversineDistance(originLat, originLng, destLat, destLng);
  const fallbackResult: RouteCalculationResult = {
    distanceKm: approximateDistance,
    durationMinutes: 15, // 15-minute default fallback as requested
    isFallback: true,
  };

  try {
    // Note: OSRM expects coordinates in format {longitude},{latitude}
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=false&steps=false`;

    // Timeout of 5 seconds to avoid freezing the booking flow
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(osrmUrl, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
      next: {
        // Cache route calculation for 30 minutes in Next.js data cache if identical coords
        revalidate: 1800,
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`[OSRM] Request failed with status ${response.status}. Using fallback.`);
      return fallbackResult;
    }

    const data = await response.json();

    if (!data.routes || data.routes.length === 0) {
      console.warn('[OSRM] No route found between coordinates. Using fallback.');
      return fallbackResult;
    }

    const route = data.routes[0];
    const durationSeconds = route.duration ?? 0;
    const distanceMeters = route.distance ?? 0;

    // Convert meters to kilometers (rounded to 2 decimal places)
    const distanceKm = Number((distanceMeters / 1000).toFixed(2));

    // Convert seconds to minutes, rounding up to guarantee sufficient travel buffer
    const durationMinutes = Math.max(1, Math.ceil(durationSeconds / 60));

    return {
      distanceKm,
      durationMinutes,
      isFallback: false,
    };
  } catch (error) {
    console.error('[OSRM] Error calculating route:', error);
    return fallbackResult;
  }
}

/**
 * Performs reverse geocoding using the public OpenStreetMap Nominatim API.
 * Extracts a clean readable address string (street, neighborhood, city).
 */
export async function reverseGeocodeNominatim(
  lat: number,
  lng: number
): Promise<string | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': `${APP_NAME.replace(/\s+/g, '-')}-App/1.0`,
      },
    });

    if (!response.ok) {
      console.warn(`[Nominatim] Reverse geocode request failed with status ${response.status}`);
      return null;
    }

    const data = await response.json();
    if (!data) return null;

    if (data.address) {
      const addr = data.address;
      const road = addr.road || addr.pedestrian || addr.street || addr.path || addr.footway || '';
      const number = addr.house_number ? ` # ${addr.house_number}` : '';
      const neighborhood = addr.neighbourhood || addr.suburb || addr.residential || addr.quarter || '';
      const city = addr.city || addr.town || addr.municipality || addr.village || 'Montería';

      const parts: string[] = [];
      if (road) {
        parts.push(`${road}${number}`);
      }
      if (neighborhood && neighborhood !== road) {
        parts.push(neighborhood);
      }
      if (city && city !== neighborhood) {
        parts.push(city);
      }

      if (parts.length > 0) {
        return parts.join(', ');
      }
    }

    if (data.display_name) {
      const displayParts = data.display_name.split(',').map((s: string) => s.trim());
      return displayParts.slice(0, 3).join(', ');
    }

    return null;
  } catch (err) {
    console.warn('[Nominatim] Error during reverse geocoding:', err);
    return null;
  }
}


