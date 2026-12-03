import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  Send,
  X,
} from 'lucide-react';
import { jarvisApi } from '../client/api';
import type { GroundingSource } from '../shared/types';
import { SafeMarkdown } from './SafeMarkdown';

interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  rating?: number;
  userRatingCount?: number;
}

interface RouteSummaryInfo {
  distanceKm: string;
  durationMins: number;
  travelMode: TravelModeOption;
}

type TravelModeOption = 'DRIVING' | 'WALKING' | 'BICYCLING' | 'TRANSIT';

interface MapsLatLngBounds {
  readonly south?: number;
}

interface MapsPolyline {
  setMap: (map: unknown | null) => void;
  setOptions: (opts: { strokeColor?: string; strokeWeight?: number }) => void;
}

interface MapsAutocompleteSuggestion {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => {
      id?: string;
      displayName?: string;
      formattedAddress?: string;
      location?: { lat: () => number; lng: () => number };
      viewport?: MapsLatLngBounds;
      rating?: number;
      userRatingCount?: number;
      fetchFields: (opts: { fields: string[] }) => Promise<void>;
    };
  };
}

function dispatchQuotaIfNeeded(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('OVER_QUERY_LIMIT')
  ) {
    window.dispatchEvent(
      new CustomEvent('gmp-quota-exceeded', {
        detail: { message: msg },
      }),
    );
  }
}

function MapsWorkspaceInner() {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: 37.7749,
    lng: -122.4194,
  });
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);

  // Place Autocomplete
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<MapsAutocompleteSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const sessionTokenRef = useRef<unknown>(null);

  const [markers, setMarkers] = useState<SelectedPlaceInfo[]>([]);
  const [activeMarker, setActiveMarker] = useState<SelectedPlaceInfo | null>(null);

  // Routes API state
  const [originInput, setOriginInput] = useState('San Francisco Ferry Building, CA');
  const [destinationInput, setDestinationInput] = useState('Golden Gate Bridge, San Francisco, CA');
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [routeRequestTrigger, setRouteRequestTrigger] = useState<{
    origin: string;
    destination: string;
    mode: TravelModeOption;
  } | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummaryInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const polylinesRef = useRef<MapsPolyline[]>([]);

  // Grounding with Google Maps in Gemini API
  const [mapsPrompt, setMapsPrompt] = useState('');
  const [mapsAnswer, setMapsAnswer] = useState('');
  const [mapsSources, setMapsSources] = useState<GroundingSource[]>([]);
  const [mapsAsking, setMapsAsking] = useState(false);
  const [mapsAskError, setMapsAskError] = useState<string | null>(null);
  const askAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      askAbortRef.current?.abort();
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  // Autocomplete fetch using modern Places API (New) + Session Token
  useEffect(() => {
    if (!placesLib || !searchInput.trim()) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib as unknown as {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (req: {
            input: string;
            sessionToken: unknown;
          }) => Promise<{ suggestions?: MapsAutocompleteSuggestion[] }>;
        };
      };
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setSearchingPlaces(true);
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: searchInput.trim(),
        sessionToken: sessionTokenRef.current,
      })
        .then((res: { suggestions?: MapsAutocompleteSuggestion[] }) => {
          if (!cancelled) {
            setSuggestions(res.suggestions ?? []);
          }
        })
        .catch((err: unknown) => {
          dispatchQuotaIfNeeded(err);
        })
        .finally(() => {
          if (!cancelled) setSearchingPlaces(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: MapsAutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: [
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'rating',
            'userRatingCount',
          ],
        });

        const loc = place.location;
        if (loc) {
          const latLng = { lat: loc.lat(), lng: loc.lng() };
          const info: SelectedPlaceInfo = {
            id: place.id || `place_${Date.now()}`,
            name: place.displayName || suggestion.placePrediction.text.text,
            address: place.formattedAddress || '',
            location: latLng,
            rating: typeof place.rating === 'number' ? place.rating : undefined,
            userRatingCount:
              typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
          };
          setMarkers((prev) => [info, ...prev.filter((m) => m.id !== info.id)].slice(0, 12));
          setActiveMarker(info);
          setCenter(latLng);
          if (map) {
            if (place.viewport) {
              map.fitBounds(place.viewport as never);
            } else {
              map.panTo(latLng);
              map.setZoom(14);
            }
          }
          if (!destinationInput.trim() || markers.length > 0) {
            setDestinationInput(info.address || info.name);
          }
        }
      } catch (err) {
        dispatchQuotaIfNeeded(err);
      } finally {
        sessionTokenRef.current = null;
        setSuggestions([]);
        setSearchInput('');
      }
    },
    [placesLib, map, destinationInput, markers.length],
  );

  // Modern Route.computeRoutes effect (zero legacy DirectionsService)
  useEffect(() => {
    if (!routesLib || !map || !routeRequestTrigger) return;
    const { origin, destination, mode } = routeRequestTrigger;
    if (!origin.trim() || !destination.trim()) return;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    setRouteError(null);
    setRouteLoading(true);

    let cancelled = false;

    interface ComputeRoutesResponse {
      routes?: Array<{
        distanceMeters?: number;
        durationMillis?: number;
        viewport?: MapsLatLngBounds;
        createPolylines: () => MapsPolyline[];
      }>;
    }

    const RouteCls = routesLib.Route as unknown as {
      computeRoutes: (req: Record<string, unknown>) => Promise<ComputeRoutesResponse>;
    };

    RouteCls.computeRoutes({
      origin,
      destination,
      travelMode: mode,
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    })
      .then(({ routes }) => {
        if (cancelled) return;
        setRouteLoading(false);
        if (!routes || routes.length === 0) {
          setRouteError('No route found between these locations.');
          return;
        }
        const primaryRoute = routes[0];
        const createdPolylines = primaryRoute.createPolylines();
        createdPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: '#3b82f6',
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = createdPolylines;
        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }
        setRouteSummary({
          distanceKm: ((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(2),
          durationMins: Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000)),
          travelMode: mode,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRouteLoading(false);
        dispatchQuotaIfNeeded(err);
        setRouteError(err instanceof Error ? err.message : 'Unable to compute route.');
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [routesLib, map, routeRequestTrigger]);

  const locateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserPos(next);
        setCenter(next);
        setOriginInput(`${next.lat.toFixed(5)}, ${next.lng.toFixed(5)}`);
        if (map) {
          map.panTo(next);
          map.setZoom(14);
        }
      },
      () => {
        // Ignore user geolocation denial cleanly
      },
    );
  };

  const handleAskMapsGemini = async (e?: FormEvent) => {
    e?.preventDefault();
    const prompt = mapsPrompt.trim();
    if (!prompt || mapsAsking) return;

    askAbortRef.current?.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;

    setMapsAsking(true);
    setMapsAskError(null);
    setMapsAnswer('');
    setMapsSources([]);

    try {
      await jarvisApi.streamAssistant(
        {
          message: prompt,
          providerId: 'gemini',
          model: 'gemini-4-hydrogen',
          groundingMode: 'google_maps',
          userLocation: {
            latitude: userPos?.lat ?? center.lat,
            longitude: userPos?.lng ?? center.lng,
          },
          signal: controller.signal,
        },
        {
          onMeta: () => {},
          onDelta: (delta) => setMapsAnswer((prev) => prev + delta),
          onGrounding: (sources) => setMapsSources(sources),
          onDone: (done) => {
            const last = done.conversation.messages[done.conversation.messages.length - 1];
            if (last?.content) setMapsAnswer(last.content);
            if (last?.groundingSources) setMapsSources(last.groundingSources);
          },
          onError: (err) => setMapsAskError(err.error),
        },
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setMapsAskError(err instanceof Error ? err.message : 'Maps grounding request failed.');
      }
    } finally {
      setMapsAsking(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
      {/* Left Interactive Control Panel */}
      <div className="w-full lg:w-[390px] border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] bg-[var(--surface-bg)] overflow-y-auto p-4 sm:p-5 space-y-5 shrink-0">
        {/* Places New Autocomplete */}
        <div className="space-y-2 relative">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5" style={{ color: 'var(--accent-color)' }} />
              <span>Place Search (Places API New)</span>
            </label>
            <button
              type="button"
              onClick={locateMe}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <LocateFixed className="w-3 h-3" />
              <span>Use GPS</span>
            </button>
          </div>

          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search coffee shops, landmarks, addresses..."
            className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
          />

          {searchingPlaces && (
            <p className="text-[11px] text-[var(--text-muted)]">Searching Places...</p>
          )}

          {suggestions.length > 0 && (
            <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--canvas-bg)] divide-y divide-[var(--border-hairline)] max-h-52 overflow-y-auto shadow-lg">
              {suggestions.map((s, idx) => (
                <button
                  key={`${s.placePrediction?.placeId ?? idx}`}
                  type="button"
                  onClick={() => void handleSelectSuggestion(s)}
                  className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)] flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)]" />
                  <span className="line-clamp-2">{s.placePrediction?.text.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Routes API (Route.computeRoutes) */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5" style={{ color: 'var(--accent-color)' }} />
              <span>Route Planner (Routes API)</span>
            </span>
          </div>

          <input
            type="text"
            value={originInput}
            onChange={(e) => setOriginInput(e.target.value)}
            placeholder="Origin address or lat, lng"
            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
          />
          <input
            type="text"
            value={destinationInput}
            onChange={(e) => setDestinationInput(e.target.value)}
            placeholder="Destination address or place"
            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
          />

          <div className="flex items-center gap-2">
            <select
              value={travelMode}
              onChange={(e) => setTravelMode(e.target.value as TravelModeOption)}
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)]"
            >
              <option value="DRIVING">Driving</option>
              <option value="WALKING">Walking</option>
              <option value="BICYCLING">Bicycling</option>
              <option value="TRANSIT">Transit</option>
            </select>

            <button
              type="button"
              disabled={routeLoading || !originInput.trim() || !destinationInput.trim()}
              onClick={() =>
                setRouteRequestTrigger({
                  origin: originInput.trim(),
                  destination: destinationInput.trim(),
                  mode: travelMode,
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              {routeLoading ? 'Routing...' : 'Compute Route'}
            </button>
          </div>

          {routeError && <p className="text-[11px] text-red-400">{routeError}</p>}
          {routeSummary && (
            <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border-hairline)] text-[var(--text-secondary)]">
              <span>Distance: {routeSummary.distanceKm} km</span>
              <span>Duration: {routeSummary.durationMins} mins</span>
            </div>
          )}
        </div>

        {/* Grounding with Google Maps in Gemini API */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" style={{ color: 'var(--accent-color)' }} />
              <span>Ask JARVIS about Places</span>
            </span>
          </div>

          <form onSubmit={(e) => void handleAskMapsGemini(e)} className="flex items-center gap-1.5">
            <input
              type="text"
              value={mapsPrompt}
              onChange={(e) => setMapsPrompt(e.target.value)}
              placeholder="Best quiet cafes open late nearby..."
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={mapsAsking || !mapsPrompt.trim()}
              className="p-2 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
              aria-label="Ask Maps Grounded Gemini"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          {mapsAskError && <p className="text-[11px] text-red-400">{mapsAskError}</p>}

          {mapsAnswer && (
            <div className="space-y-2 pt-1 max-h-60 overflow-y-auto">
              <SafeMarkdown content={mapsAnswer} />
            </div>
          )}

          {mapsSources.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Google Maps Verified Sources
              </p>
              <div className="flex flex-col gap-1">
                {mapsSources.map((src, i) => (
                  <a
                    key={`${src.uri}-${i}`}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <span className="truncate">
                      {src.kind === 'review' ? 'Review: ' : ''}
                      {src.title}
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Full-Bleed Google Map Canvas */}
      <div className="flex-1 min-h-[420px] relative">
        <Map
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={center}
          defaultZoom={12}
          gestureHandling="greedy"
          disableDefaultUI={false}
          className="w-full h-full min-h-[420px]"
        >
          {userPos && (
            <AdvancedMarker position={userPos} title="Your Location">
              <Pin background="#2563eb" glyphColor="#ffffff" borderColor="#1d4ed8" />
            </AdvancedMarker>
          )}

          {markers.map((m) => (
            <AdvancedMarker
              key={m.id}
              position={m.location}
              title={m.name}
              onClick={() => setActiveMarker(m)}
            >
              <Pin background="#d97706" glyphColor="#ffffff" borderColor="#b45309" />
            </AdvancedMarker>
          ))}

          {activeMarker && (
            <InfoWindow
              position={activeMarker.location}
              onCloseClick={() => setActiveMarker(null)}
            >
              <div className="p-1 max-w-[220px] text-slate-900 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold leading-snug">{activeMarker.name}</p>
                  <button
                    type="button"
                    onClick={() => setActiveMarker(null)}
                    className="text-slate-400 hover:text-slate-700"
                    aria-label="Close"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                {activeMarker.address && (
                  <p className="text-[11px] text-slate-600">{activeMarker.address}</p>
                )}
                {activeMarker.rating !== undefined && (
                  <p className="text-[11px] font-medium text-amber-700">
                    ★ {activeMarker.rating} ({activeMarker.userRatingCount ?? 0} reviews)
                  </p>
                )}
              </div>
            </InfoWindow>
          )}
        </Map>
      </div>
    </div>
  );
}

export function MapsView() {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  if (!apiKey) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-6 space-y-3 text-center">
          <MapPin className="w-8 h-8 mx-auto" style={{ color: 'var(--accent-color)' }} />
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Google Maps API Key Required
          </h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Configure <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> via the AI Studio
            Google Maps settings panel and reload to render live interactive maps, Places New search,
            and Routes navigation.
          </p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey}>
      <MapsWorkspaceInner />
    </APIProvider>
  );
}
