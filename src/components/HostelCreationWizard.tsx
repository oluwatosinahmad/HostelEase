import React, { useState, useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  Building2, 
  MapPin, 
  Bed, 
  CheckSquare, 
  DollarSign, 
  Camera, 
  Eye, 
  Send, 
  Save, 
  AlertTriangle, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft, 
  Upload, 
  Video, 
  Trash2, 
  Star, 
  Info,
  ShieldCheck,
  Footprints,
  Plus,
  Search,
  X,
  Sparkles,
  SlidersHorizontal,
  Tag,
  Navigation,
  Compass,
  Check,
  Clock,
  Route,
  Home,
  Layers,
  Locate,
  WifiOff,
  Globe,
  Maximize2,
  Minimize2,
  Cloud,
  CloudOff,
  RefreshCw
} from 'lucide-react';
import { Area, MediaCategory, PropertyType, GenderPreference, Property } from '../types/hostelEase';
import { api } from '../services/api';
import { DEFAULT_PROPERTIES } from '../services/offlineFallback';
import { useAuth } from '../context/AuthContext';
import { safeStorage } from '../utils/safeStorage';
import { formatNaira, formatDistance, calculateHostelTravelTime, formatTravelTime, formatTravelClarification } from '../utils/formatters';
import { findClosestCampusGate, LAUTECH_CAMPUS_GATES } from '../utils/distance';
import { compressImageFile } from '../utils/mediaOptimizer';
import { FourKVideoUploader, FourKVideoData, checkIs4KResolution } from './FourKVideoUploader';
import {
  StoredHostelDraft,
  DraftSyncStatus,
  DraftMediaUploadStatus,
  createDraftId,
  hasGenuineDraftContent,
  isDefaultPlaceholderPhoto,
  getDraftSyncMessage,
  saveAgentDraft,
  deleteAgentDraft,
  saveLocalDraftMedia,
  listLocalDraftMedia,
  deleteLocalDraftMedia
} from '../utils/draftStorage';
import { syncLocalDraftToServer, uploadPendingDraftMedia } from '../utils/draftSync';

export const LAUTECH_AREAS_COORDS: Record<string, { lat: number; lng: number; name: string }> = {
  'area-under-g': { lat: 8.1485, lng: 4.2625, name: 'Under G' },
  'area-adenike': { lat: 8.1360, lng: 4.2750, name: 'Adenike' },
  'area-college-road': { lat: 8.1385, lng: 4.2695, name: 'College Road' },
  'area-stadium': { lat: 8.1510, lng: 4.2690, name: 'Stadium / Senate' },
  'area-aroje': { lat: 8.1600, lng: 4.2550, name: 'Aroje' },
  'area-general': { lat: 8.1390, lng: 4.2560, name: 'General / Papa' },
};

export const LAUTECH_NEIGHBORHOOD_PRESETS = [
  { label: 'Under G (Behind Bovas)', lat: 8.1485, lng: 4.2625, areaId: 'area-under-g' },
  { label: 'Under G (Main Junction)', lat: 8.1455, lng: 4.2635, areaId: 'area-under-g' },
  { label: 'Adenike (Central)', lat: 8.1360, lng: 4.2750, areaId: 'area-adenike' },
  { label: 'College Road (2nd Gate)', lat: 8.1385, lng: 4.2695, areaId: 'area-college-road' },
  { label: 'Stadium Road', lat: 8.1510, lng: 4.2690, areaId: 'area-stadium' },
  { label: 'Papa Gate Area', lat: 8.1410, lng: 4.2580, areaId: 'area-under-g' },
  { label: 'Aroje Area', lat: 8.1600, lng: 4.2550, areaId: 'area-aroje' },
  { label: 'Sekona / Olopomeji', lat: 8.1330, lng: 4.2810, areaId: 'area-adenike' },
];

export const POPULAR_LAUTECH_FACILITIES = [
  { key: 'toilet', label: 'Private Toilet & Bathroom (Ensuite)', icon: '🚽', category: 'Comfort', keywords: 'toilet bathroom ensuite bath washroom restroom' },
  { key: 'water', label: 'Borehole / Continuous Running Water', icon: '💧', category: 'Utilities', keywords: 'water borehole pipe running tap well tank' },
  { key: 'electricity', label: 'Constant Electricity (Dedicated Line)', icon: '⚡', category: 'Utilities', keywords: 'electricity power light nepa ibedc current' },
  { key: 'solar', label: 'Solar / Inverter 24/7 Power Backup', icon: '☀️', category: 'Utilities', keywords: 'solar inverter battery backup panel green' },
  { key: 'generator', label: 'Standby Generator Backup', icon: '🔌', category: 'Utilities', keywords: 'generator gen plant fuel soundproof' },
  { key: 'security', label: 'Gated Compound & Security Guard', icon: '🛡️', category: 'Security', keywords: 'security guard gate watchman gateman fence fenced' },
  { key: 'wifi', label: 'High-Speed Student Wi-Fi Internet', icon: '📶', category: 'Internet', keywords: 'wifi internet connection hotspot broadband network' },
  { key: 'wardrobe', label: 'Fitted Wardrobe & Shelves', icon: '🚪', category: 'Furniture', keywords: 'wardrobe closet cupboard cabinet hanger shelf' },
  { key: 'kitchen', label: 'Private / Fitted Kitchen Space', icon: '🍳', category: 'Comfort', keywords: 'kitchen cooking cabinet sink gas stove' },
  { key: 'tiled', label: 'Fully Tiled Flooring & Modern Finish', icon: '✨', category: 'Comfort', keywords: 'tiles tiled floor ceramic granite clean marble' },
  { key: 'cctv', label: 'CCTV 24/7 Surveillance Cameras', icon: '📹', category: 'Security', keywords: 'cctv camera surveillance recording security monitor' },
  { key: 'parking', label: 'Secure Compound Parking (Cars / Bikes)', icon: '🚗', category: 'Convenience', keywords: 'parking car bike motorcycle vehicle garage compound' },
  { key: 'fan', label: 'Installed Ceiling Fan', icon: '🌀', category: 'Comfort', keywords: 'fan ceiling wall ventilation cooling' },
  { key: 'ac', label: 'Air Conditioner / AC Port Installed', icon: '❄️', category: 'Comfort', keywords: 'ac air conditioner cooling split unit' },
  { key: 'waste', label: 'Regular Waste Disposal & Sanitation', icon: '🗑️', category: 'Convenience', keywords: 'waste trash disposal refuse dustbin sanitation' },
  { key: 'balcony', label: 'Private Balcony / Veranda Space', icon: '🌅', category: 'Comfort', keywords: 'balcony veranda porch terrace view' },
  { key: 'prepaid_meter', label: 'Personal Prepaid Electric Meter', icon: '📟', category: 'Utilities', keywords: 'prepaid meter electric token recharge card unit' },
  { key: 'water_heater', label: 'Water Heater in Bathroom', icon: '🚿', category: 'Comfort', keywords: 'water heater hot shower heater bathroom bath' },
  { key: 'reading_desk', label: 'Study Table & Reading Chair', icon: '🪑', category: 'Furniture', keywords: 'reading table study desk chair student furniture' },
  { key: 'laundry', label: 'Dedicated Laundry Area / Washing Basin', icon: '🧺', category: 'Convenience', keywords: 'laundry washing machine basin clothes lines drying' },
  { key: 'fence', label: 'High Perimeter Fence with Razor Wire', icon: '🧱', category: 'Security', keywords: 'fence perimeter wall wire security barrier' },
  { key: 'dstv', label: 'DSTV / Cable TV Connection', icon: '📺', category: 'Convenience', keywords: 'dstv gotv tv television cable decoder dish' }
];

interface HostelCreationWizardProps {
  areas: Area[];
  onComplete: (wasDraft?: boolean) => void;
  onCancel: () => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  initialData?: any;
  editingProperty?: any;
  editingDraft?: StoredHostelDraft | null;
}

interface MediaUploadItem {
  id: string;
  url: string;
  filename: string;
  originalName: string;
  mediaType: 'IMAGE' | 'VIDEO';
  category: MediaCategory;
  caption: string;
  isCover: boolean;
  uploadStatus: DraftMediaUploadStatus;
  localMediaId?: string;
  fileSize?: number;
  mimeType?: string;
  isDefaultPlaceholder?: boolean;
  warning?: string;
}

interface RoomConfig {
  name: string;
  type: PropertyType;
  maxOccupants: number | string;
  total: number | string;
  available: number | string;
  isEnsuite: boolean;
  isFurnished: boolean;
}

export const HostelCreationWizard: React.FC<HostelCreationWizardProps> = ({
  areas = [],
  onComplete,
  onCancel,
  onShowToast,
  initialData,
  editingProperty,
  editingDraft
}) => {
  const { user } = useAuth();
  const agentId = user?.id || null;

  // Unique stable draft identifier per unfinished listing (never duplicated across refreshes/reconnects)
  const [draftId, setDraftId] = useState<string>(() =>
    editingDraft?.draftId || (editingProperty as any)?.clientDraftId || createDraftId()
  );
  const [serverPropertyId, setServerPropertyId] = useState<string | null>(() =>
    editingDraft?.serverPropertyId || editingProperty?.id || initialData?.id || null
  );

  const init = editingDraft || editingProperty || initialData || null;
  const isResumingExistingDraft = Boolean(editingDraft);

  const [currentStep, setCurrentStep] = useState<number>(() => {
    const savedStep = Number(editingDraft?.currentStep || 1);
    return savedStep >= 1 && savedStep <= 9 ? savedStep : 1;
  });
  const [restoredFromDraftBanner, setRestoredFromDraftBanner] = useState<boolean>(isResumingExistingDraft);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(editingDraft?.savedAt || editingDraft?.updatedAt || null);
  const [syncStatus, setSyncStatus] = useState<DraftSyncStatus>(() => {
    if (editingDraft?.syncStatus) return editingDraft.syncStatus;
    if (editingProperty?.verificationStatus === 'DRAFT') return 'SYNCED';
    return typeof navigator !== 'undefined' && navigator.onLine ? 'PENDING_SYNC' : 'LOCAL_ONLY';
  });
  const [isSyncingDraft, setIsSyncingDraft] = useState<boolean>(false);
  const [hasSavedDraftOnce, setHasSavedDraftOnce] = useState<boolean>(isResumingExistingDraft || editingProperty?.verificationStatus === 'DRAFT');
  const [mediaRecoveryWarning, setMediaRecoveryWarning] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const createdObjectUrlsRef = useRef<string[]>([]);
  const createdAtRef = useRef<string>(editingDraft?.createdAt || new Date().toISOString());
  const serverPropertyIdRef = useRef<string | null>(editingDraft?.serverPropertyId || editingProperty?.id || initialData?.id || null);
  const lastSyncedFingerprintRef = useRef<string | null>(null);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      createdObjectUrlsRef.current.forEach((u) => {
        try { URL.revokeObjectURL(u); } catch {}
      });
      createdObjectUrlsRef.current = [];
    };
  }, []);

  // Track real online/offline network transitions
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncStatus('LOCAL_ONLY');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Step 1: Basic Info
  const [title, setTitle] = useState(init?.title || '');
  const [propertyType, setPropertyType] = useState<PropertyType>(init?.propertyType || 'SELF_CONTAIN');
  const [description, setDescription] = useState(init?.description || '');
  const [genderPreference, setGenderPreference] = useState<GenderPreference>(init?.genderPreference || 'ANY');

  // Step 2: Location (with custom location & custom closest standing area input!)
  const [areaId, setAreaId] = useState(init?.areaId || init?.area?.id || areas[0]?.id || 'area-under-g');
  const [isCustomArea, setIsCustomArea] = useState<boolean>(Boolean(init?.isCustomArea || (init?.areaId === 'custom')));
  const [closestStandingArea, setClosestStandingArea] = useState<string>(
    init?.closestStandingArea || init?.area?.name || init?.areaName || ''
  );

  useEffect(() => {
    if ((!areaId || areaId === 'custom') && areas && areas.length > 0) {
      const validFirst = areas.find(a => a.id && a.id !== 'custom')?.id;
      if (validFirst) setAreaId(validFirst);
    }
  }, [areas]);
  const [customLocationName, setCustomLocationName] = useState<string>(init?.customLocationName || '');
  const [address, setAddress] = useState(init?.address || '');
  const [nearbyLandmark, setNearbyLandmark] = useState(init?.nearbyLandmark || '');
  const [distanceKm, setDistanceKm] = useState(init?.distanceFromCampusKm?.toString() || '0.8');
  const [selectedGate, setSelectedGate] = useState<string>(init?.selectedGate || 'Under-G Gate');
  const [walkingMinutes, setWalkingMinutes] = useState<string>(init?.walkingMinutes?.toString() || '4');
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const [latitude, setLatitude] = useState<number>(() => {
    if (init?.latitude && !isNaN(parseFloat(init.latitude))) return parseFloat(init.latitude);
    return 8.1485;
  });
  const [longitude, setLongitude] = useState<number>(() => {
    if (init?.longitude && !isNaN(parseFloat(init.longitude))) return parseFloat(init.longitude);
    return 4.2625;
  });

  // Google Maps-style Interactive Map Controls (Search, Satellite/Street, Zoom-to-See-Hostels, GPS)
  const [mapLayerMode, setMapLayerMode] = useState<'streets' | 'satellite'>('streets');
  const [mapSearchQuery, setMapSearchQuery] = useState<string>('');
  const [mapSearchResults, setMapSearchResults] = useState<Array<{ label: string; sublabel: string; lat: number; lng: number; source: 'LAUTECH' | 'HOSTEL' | 'GOOGLE_OSM' }>>([]);
  const [isSearchingMap, setIsSearchingMap] = useState<boolean>(false);
  const [mapZoomLevel, setMapZoomLevel] = useState<number>(15);
  const [visibleNearbyCount, setVisibleNearbyCount] = useState<number>(0);
  const [allMapHostels, setAllMapHostels] = useState<Property[]>([]);
  const [mapExpanded, setMapExpanded] = useState<boolean>(false);
  const [locatingGps, setLocatingGps] = useState<boolean>(false);

  const travelEstimate = useMemo(() => {
    return calculateHostelTravelTime({ lat: latitude, lng: longitude });
  }, [latitude, longitude]);

  useEffect(() => {
    setDistanceKm(travelEstimate.distanceKm.toString());
    setWalkingMinutes(travelEstimate.minutes.toString());
    if (travelEstimate.nearestGateName) {
      setSelectedGate(travelEstimate.nearestGateName);
    }
  }, [travelEstimate]);

  // Load all verified hostels so zooming into the Pin Map displays every hostel in the area!
  useEffect(() => {
    let active = true;
    api.properties.search({ page: 1 })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.properties) && res.properties.length > 0 ? res.properties : DEFAULT_PROPERTIES;
        setAllMapHostels(list);
      })
      .catch(() => {
        if (active) setAllMapHostels(DEFAULT_PROPERTIES);
      });
    return () => { active = false; };
  }, []);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelLayerRef = useRef<L.TileLayer | null>(null);
  const nearbyHostelsLayerRef = useRef<L.LayerGroup | null>(null);

  // Render nearby hostels dynamically whenever map pans/zooms or hostel list loads!
  const renderNearbyHostelsOnMap = (map: L.Map, hostels: Property[]) => {
    if (!nearbyHostelsLayerRef.current) {
      nearbyHostelsLayerRef.current = L.layerGroup().addTo(map);
    }
    const group = nearbyHostelsLayerRef.current;
    group.clearLayers();

    const zoom = map.getZoom();
    setMapZoomLevel(zoom);
    const bounds = map.getBounds();

    const inView = hostels.filter((h) => {
      const hLat = Number((h as any).latitude);
      const hLng = Number((h as any).longitude);
      if (isNaN(hLat) || isNaN(hLng) || (hLat === 0 && hLng === 0)) return false;
      return bounds.contains([hLat, hLng]);
    });

    setVisibleNearbyCount(inView.length);

    // Show clean Google Maps-style price pills for hostels around the zoomed area!
    inView.slice(0, 60).forEach((h) => {
      const hLat = Number((h as any).latitude);
      const hLng = Number((h as any).longitude);
      const rent = Number(h.priceSummary?.rentAmount ?? (h as any).rentAmount ?? 180000);
      const shortPrice = rent >= 1000 ? `₦${Math.round(rent / 1000)}k` : `₦${rent}`;
      const est = calculateHostelTravelTime({ lat: hLat, lng: hLng });

      const pillHtml = zoom >= 15
        ? `<div style="background:#059669;color:#fff;font-size:10px;font-weight:800;padding:2px 7px;border-radius:9999px;border:1.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);white-space:nowrap;display:inline-flex;align-items:center;gap:3px;"><span>🏠</span><span>${shortPrice}</span></div>`
        : `<div style="background:#059669;width:12px;height:12px;border-radius:9999px;border:2px solid #fff;box-shadow:0 2px 5px rgba(0,0,0,0.35);"></div>`;

      const icon = L.divIcon({
        className: 'nearby-hostel-pin',
        html: pillHtml,
        iconSize: zoom >= 15 ? [66, 22] : [14, 14],
        iconAnchor: zoom >= 15 ? [33, 11] : [7, 7],
      });

      const m = L.marker([hLat, hLng], { icon });
      m.bindPopup(
        `<div style="min-width:170px;font-family:system-ui,sans-serif;">
          <div style="font-weight:800;font-size:12px;color:#0f172a;margin-bottom:2px;">${h.title || 'Verified Hostel'}</div>
          <div style="font-size:11px;color:#059669;font-weight:700;">${formatNaira(rent)} / year</div>
          <div style="font-size:10px;color:#475569;margin-top:2px;">📍 ${h.area?.name || (h as any).areaName || 'LAUTECH Area'} • ${est.minutes} mins to campus</div>
        </div>`
      );
      m.addTo(group);
    });
  };

  useEffect(() => {
    if (currentStep !== 2) return;

    const timer = setTimeout(() => {
      if (!mapContainerRef.current) return;

      if (!mapInstanceRef.current) {
        const map = L.map(mapContainerRef.current, {
          center: [latitude, longitude],
          zoom: 15,
          zoomControl: true,
          scrollWheelZoom: true,
        });

        const baseTiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(map);
        tileLayerRef.current = baseTiles;

        LAUTECH_CAMPUS_GATES.forEach(gate => {
          const gateIcon = L.divIcon({
            className: 'campus-gate-icon',
            html: `<div style="background-color: #4338ca; color: white; font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 9999px; white-space: nowrap; border: 1px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.2);">🏛️ ${gate.name}</div>`,
            iconSize: [120, 24],
            iconAnchor: [60, 12],
          });
          L.marker([gate.lat, gate.lng], { icon: gateIcon }).addTo(map);
        });

        const hostelIcon = L.divIcon({
          className: 'hostel-pin-icon',
          html: `<div style="background-color: #FD8003; color: white; width: 34px; height: 34px; border-radius: 9999px; border: 2.5px solid white; box-shadow: 0 4px 10px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center;"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 34],
        });

        const marker = L.marker([latitude, longitude], {
          draggable: true,
          icon: hostelIcon,
          zIndexOffset: 1000
        }).addTo(map);
        marker.bindTooltip('Your Hostel Pin (Drag or Click Map)', { direction: 'top', offset: [0, -32] });

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          setLatitude(Number(pos.lat.toFixed(5)));
          setLongitude(Number(pos.lng.toFixed(5)));
        });

        map.on('click', (e: L.LeafletMouseEvent) => {
          marker.setLatLng(e.latlng);
          setLatitude(Number(e.latlng.lat.toFixed(5)));
          setLongitude(Number(e.latlng.lng.toFixed(5)));
        });

        map.on('moveend zoomend', () => {
          renderNearbyHostelsOnMap(map, allMapHostels);
        });

        markerRef.current = marker;
        mapInstanceRef.current = map;
        renderNearbyHostelsOnMap(map, allMapHostels);
      } else {
        mapInstanceRef.current.invalidateSize();
        mapInstanceRef.current.setView([latitude, longitude], mapInstanceRef.current.getZoom() || 15);
        if (markerRef.current) {
          markerRef.current.setLatLng([latitude, longitude]);
        }
        renderNearbyHostelsOnMap(mapInstanceRef.current, allMapHostels);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
    };
  }, [currentStep, mapExpanded]);

  // Refresh nearby hostels on map whenever hostel catalog loads
  useEffect(() => {
    if (mapInstanceRef.current && currentStep === 2) {
      renderNearbyHostelsOnMap(mapInstanceRef.current, allMapHostels);
    }
  }, [allMapHostels, currentStep]);

  // Switch between Google-style Street Map & Satellite Hybrid tiles
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelLayerRef.current) {
      map.removeLayer(labelLayerRef.current);
      labelLayerRef.current = null;
    }
    if (mapLayerMode === 'satellite') {
      tileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Imagery &copy; Esri', maxZoom: 19 }
      ).addTo(map);
      labelLayerRef.current = L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.9 }
      ).addTo(map);
    } else {
      tileLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);
    }
  }, [mapLayerMode]);

  // Live Google-Maps-style Location & Area Search (Local LAUTECH + Hostels + Live Nominatim Geocoding)
  useEffect(() => {
    const q = mapSearchQuery.trim();
    if (!q || q.length < 2) {
      setMapSearchResults([]);
      setIsSearchingMap(false);
      return;
    }

    const qLow = q.toLowerCase();
    const localMatches: Array<{ label: string; sublabel: string; lat: number; lng: number; source: 'LAUTECH' | 'HOSTEL' | 'GOOGLE_OSM' }> = [];

    LAUTECH_NEIGHBORHOOD_PRESETS.forEach((p) => {
      if (p.label.toLowerCase().includes(qLow)) {
        localMatches.push({ label: p.label, sublabel: 'LAUTECH Campus Zone, Ogbomoso', lat: p.lat, lng: p.lng, source: 'LAUTECH' });
      }
    });

    allMapHostels.forEach((h) => {
      const hLat = Number((h as any).latitude);
      const hLng = Number((h as any).longitude);
      if (isNaN(hLat) || isNaN(hLng)) return;
      if (
        (h.title || '').toLowerCase().includes(qLow) ||
        (h.area?.name || (h as any).areaName || '').toLowerCase().includes(qLow) ||
        (h.address || '').toLowerCase().includes(qLow)
      ) {
        localMatches.push({
          label: h.title,
          sublabel: `${h.area?.name || (h as any).areaName || 'Ogbomoso'} • ${formatNaira(Number(h.priceSummary?.rentAmount || 0))}/yr`,
          lat: hLat,
          lng: hLng,
          source: 'HOSTEL'
        });
      }
    });

    setMapSearchResults(localMatches.slice(0, 6));

    // Debounced live OpenStreetMap Nominatim Geocoding (works like Google Maps Places search!)
    setIsSearchingMap(true);
    const debounce = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ng&q=${encodeURIComponent(q + ' Ogbomoso')}`,
          { headers: { Accept: 'application/json' } }
        );
        if (res.ok) {
          const geo = await res.json();
          const remote = (Array.isArray(geo) ? geo : []).map((g: any) => ({
            label: String(g.display_name || q).split(',').slice(0, 2).join(', '),
            sublabel: String(g.display_name || ''),
            lat: Number(parseFloat(g.lat).toFixed(5)),
            lng: Number(parseFloat(g.lon).toFixed(5)),
            source: 'GOOGLE_OSM' as const
          }));
          setMapSearchResults([...localMatches.slice(0, 4), ...remote].slice(0, 8));
        }
      } catch {
        // Keep local results if offline
      } finally {
        setIsSearchingMap(false);
      }
    }, 450);

    return () => clearTimeout(debounce);
  }, [mapSearchQuery, allMapHostels]);

  const handleSelectMapSearchResult = (item: { label: string; sublabel: string; lat: number; lng: number }) => {
    setLatitude(item.lat);
    setLongitude(item.lng);
    if (!closestStandingArea.trim()) {
      setClosestStandingArea(item.label);
    }
    if (isCustomArea && !customLocationName.trim()) {
      setCustomLocationName(item.label);
    }
    setMapSearchQuery(item.label);
    setMapSearchResults([]);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([item.lat, item.lng], 16, { duration: 0.9 });
    }
  };

  const handleLocateMyGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onShowToast('GPS location is not available on this device.', 'error');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLatitude(lat);
        setLongitude(lng);
        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([lat, lng], 17, { duration: 1.0 });
        }
        onShowToast('Pinned your exact live GPS location!', 'success');
        setLocatingGps(false);
      },
      () => {
        onShowToast('Unable to read GPS — please tap or search on the map.', 'info');
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  useEffect(() => {
    if (markerRef.current && mapInstanceRef.current) {
      markerRef.current.setLatLng([latitude, longitude]);
      mapInstanceRef.current.panTo([latitude, longitude]);
    }
  }, [latitude, longitude]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const handleSelectArea = (selectedId: string) => {
    setAreaId(selectedId);
    handleCheckDuplicate();
    const areaPreset = areas.find(a => a.id === selectedId);
    if (areaPreset?.centerLat && areaPreset?.centerLng) {
      setLatitude(areaPreset.centerLat);
      setLongitude(areaPreset.centerLng);
    } else if (LAUTECH_AREAS_COORDS[selectedId]) {
      setLatitude(LAUTECH_AREAS_COORDS[selectedId].lat);
      setLongitude(LAUTECH_AREAS_COORDS[selectedId].lng);
    }
  };

  const handleSelectNeighborhoodPreset = (preset: typeof LAUTECH_NEIGHBORHOOD_PRESETS[0]) => {
    setLatitude(preset.lat);
    setLongitude(preset.lng);
    if (preset.areaId && !isCustomArea) {
      setAreaId(preset.areaId);
    }
    if (isCustomArea) {
      setCustomLocationName(preset.label);
    }
  };

  // Step 3: Rooms
  const [roomsList, setRoomsList] = useState<RoomConfig[]>(init?.roomsList || init?.rooms || initialData?.roomsList || [
    { name: 'Standard Self-Contain', type: 'SELF_CONTAIN', maxOccupants: 1, total: 10, available: 10, isEnsuite: true, isFurnished: false }
  ]);

  // Step 4: Facilities with live search & autocomplete
  const [amenityKeys, setAmenityKeys] = useState<string[]>(init?.amenityKeys || initialData?.amenityKeys || [
    'toilet', 'electricity', 'water', 'security', 'kitchen'
  ]);
  const [facilitySearch, setFacilitySearch] = useState<string>('');
  const [facilityCategoryFilter, setFacilityCategoryFilter] = useState<string>('ALL');

  // Step 5: Pricing
  const [rentAmount, setRentAmount] = useState(init?.pricing?.rentAmount?.toString() || initialData?.pricing?.rentAmount?.toString() || '180000');
  const [serviceCharge, setServiceCharge] = useState(init?.pricing?.serviceCharge?.toString() || initialData?.pricing?.serviceCharge?.toString() || '15000');
  const [agencyFee, setAgencyFee] = useState(init?.pricing?.agencyFee?.toString() || initialData?.pricing?.agencyFee?.toString() || '15000');
  const [cautionFee, setCautionFee] = useState(init?.pricing?.cautionFee?.toString() || initialData?.pricing?.cautionFee?.toString() || '10000');
  const [otherCharges, setOtherCharges] = useState(init?.pricing?.otherMandatoryCharges?.toString() || initialData?.pricing?.otherMandatoryCharges?.toString() || '5000');
  const [pricingNotes, setPricingNotes] = useState(init?.pricing?.notes || initialData?.pricing?.notes || '');

  // Step 6: Photos / Images (strictly authentic images only)
  const [mediaList, setMediaList] = useState<MediaUploadItem[]>(() => {
    const raw = init?.mediaItems || init?.media || initialData?.mediaItems;
    if (Array.isArray(raw) && raw.length > 0) {
      const imagesOnly = raw.filter((m: any) => {
        const isVid = m.mediaType === 'VIDEO' || m.type === 'VIDEO' || m.category === 'VIDEO_WALKTHROUGH' || m.cat === 'VIDEO_WALKTHROUGH';
        return !isVid;
      });
      if (imagesOnly.length > 0) {
        return imagesOnly.map((m: any, idx: number) => {
          const isPlaceholder = isDefaultPlaceholderPhoto(m);
          const status: DraftMediaUploadStatus =
            m.uploadStatus || (m.localMediaId ? 'PRESERVED_LOCAL' : (m.url ? 'UPLOADED' : 'UNRECOVERABLE'));
          return {
            id: m.id || `img-${idx}-${Date.now()}`,
            url: m.url || '',
            filename: m.filename || 'photo.jpg',
            originalName: m.originalName || m.caption || 'Hostel Photo',
            mediaType: 'IMAGE',
            category: (m.category === 'VIDEO_WALKTHROUGH' ? 'EXTERIOR' : m.category) || 'EXTERIOR',
            caption: m.caption || '',
            isCover: Boolean(m.isCover || idx === 0),
            uploadStatus: status,
            localMediaId: m.localMediaId,
            fileSize: m.fileSize,
            mimeType: m.mimeType,
            isDefaultPlaceholder: isPlaceholder,
            warning: m.warning
          };
        });
      }
    }
    return [
      {
        id: 'default-ext',
        url: 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80',
        filename: 'exterior.jpg',
        originalName: 'Compound Front Elevation.jpg',
        mediaType: 'IMAGE',
        category: 'EXTERIOR',
        caption: 'Front Elevation & Gate',
        isCover: true,
        uploadStatus: 'UPLOADED',
        isDefaultPlaceholder: true
      },
      {
        id: 'default-bed',
        url: 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80',
        filename: 'bedroom.jpg',
        originalName: 'Bedroom.jpg',
        mediaType: 'IMAGE',
        category: 'BEDROOM',
        caption: 'Bedroom with Tiled Floor',
        isCover: false,
        uploadStatus: 'UPLOADED',
        isDefaultPlaceholder: true
      }
    ];
  });

  // Step 7: 4K Video Walkthrough (Single Source of Truth with Hostel Operation)
  const [fourKVideo, setFourKVideo] = useState<FourKVideoData | null>(() => {
    if (init?.fourKVideo) return init.fourKVideo;
    const vUrl = init?.videoTourUrl || init?.video_tour_url;
    if (vUrl) {
      return {
        id: `vid-${init?.id || Date.now()}`,
        videoUrl: vUrl,
        thumbnailUrl: init?.videoThumbnailUrl || init?.thumbnailUrl,
        width: 3840,
        height: 2160,
        resolution: '3840×2160 (4K UHD)',
        duration: 90,
        caption: `${init?.title || 'Accommodation'} 4K Walkthrough Tour`,
        status: (init?.videoVerificationStatus || 'PENDING') as any
      };
    }
    const raw = init?.mediaItems || init?.media;
    if (Array.isArray(raw)) {
      const vid = raw.find((m: any) => m.mediaType === 'VIDEO' || m.type === 'VIDEO' || m.category === 'VIDEO_WALKTHROUGH');
      if (vid && vid.url) {
        return {
          id: vid.id || `vid-${Date.now()}`,
          videoUrl: vid.url,
          thumbnailUrl: vid.thumbnailUrl,
          width: 3840,
          height: 2160,
          resolution: '3840×2160 (4K UHD)',
          duration: 90,
          caption: vid.caption || `${init?.title || 'Accommodation'} 4K Walkthrough Tour`,
          status: 'PENDING'
        };
      }
    }
    return null;
  });

  const [isUploading, setIsUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Capture initial untouched baseline so default values / opening form / clicking Next never create a draft
  const initialBaselineRef = useRef({
    title: init?.title || '',
    propertyType: init?.propertyType || 'SELF_CONTAIN',
    description: init?.description || '',
    genderPreference: init?.genderPreference || 'ANY',
    customLocationName: init?.customLocationName || '',
    closestStandingArea: init?.closestStandingArea || init?.area?.name || init?.areaName || '',
    address: init?.address || '',
    nearbyLandmark: init?.nearbyLandmark || '',
    rentAmount: init?.pricing?.rentAmount?.toString() || initialData?.pricing?.rentAmount?.toString() || '180000',
    serviceCharge: init?.pricing?.serviceCharge?.toString() || initialData?.pricing?.serviceCharge?.toString() || '15000',
    agencyFee: init?.pricing?.agencyFee?.toString() || initialData?.pricing?.agencyFee?.toString() || '15000',
    cautionFee: init?.pricing?.cautionFee?.toString() || initialData?.pricing?.cautionFee?.toString() || '10000',
    otherCharges: init?.pricing?.otherMandatoryCharges?.toString() || initialData?.pricing?.otherMandatoryCharges?.toString() || '5000',
    pricingNotes: init?.pricing?.notes || initialData?.pricing?.notes || '',
    roomsJson: JSON.stringify(init?.roomsList || init?.rooms || initialData?.roomsList || [
      { name: 'Standard Self-Contain', type: 'SELF_CONTAIN', maxOccupants: 1, total: 10, available: 10, isEnsuite: true, isFurnished: false }
    ]),
    amenitiesJson: JSON.stringify(init?.amenityKeys || initialData?.amenityKeys || ['toilet', 'electricity', 'water', 'security', 'kitchen']),
    latitude: init?.latitude && !isNaN(parseFloat(init.latitude)) ? parseFloat(init.latitude) : 8.1485,
    longitude: init?.longitude && !isNaN(parseFloat(init.longitude)) ? parseFloat(init.longitude) : 4.2625
  });

  // Helper to build a normalized StoredHostelDraft snapshot
  const buildCurrentDraftSnapshot = (overrideStatus?: DraftSyncStatus): Omit<StoredHostelDraft, 'storageKey' | 'agentId'> => {
    const nowIso = new Date().toISOString();
    const b = initialBaselineRef.current;
    const hasModifiedFields =
      isResumingExistingDraft ||
      title !== b.title ||
      description !== b.description ||
      address !== b.address ||
      customLocationName !== b.customLocationName ||
      closestStandingArea !== b.closestStandingArea ||
      nearbyLandmark !== b.nearbyLandmark ||
      pricingNotes !== b.pricingNotes ||
      propertyType !== b.propertyType ||
      genderPreference !== b.genderPreference ||
      rentAmount !== b.rentAmount ||
      serviceCharge !== b.serviceCharge ||
      agencyFee !== b.agencyFee ||
      cautionFee !== b.cautionFee ||
      otherCharges !== b.otherCharges ||
      JSON.stringify(roomsList) !== b.roomsJson ||
      JSON.stringify(amenityKeys) !== b.amenitiesJson ||
      Math.abs(latitude - b.latitude) > 0.0005 ||
      Math.abs(longitude - b.longitude) > 0.0005 ||
      mediaList.some((m) => !isDefaultPlaceholderPhoto(m)) ||
      Boolean(fourKVideo);

    return {
      draftId,
      serverPropertyId: serverPropertyIdRef.current || serverPropertyId,
      syncStatus: overrideStatus || (typeof navigator !== 'undefined' && !navigator.onLine ? 'LOCAL_ONLY' : syncStatus),
      hasUserEdits: hasModifiedFields,
      currentStep,
      title,
      propertyType,
      description,
      genderPreference,
      areaId,
      isCustomArea,
      customLocationName,
      closestStandingArea,
      address,
      nearbyLandmark,
      distanceFromCampusKm: travelEstimate.distanceKm,
      walkingMinutes: travelEstimate.minutes,
      selectedGate: travelEstimate.nearestGateName || selectedGate,
      latitude,
      longitude,
      roomsList,
      amenityKeys,
      pricing: {
        rentAmount,
        serviceCharge,
        agencyFee,
        cautionFee,
        otherMandatoryCharges: otherCharges,
        notes: pricingNotes
      },
      rentAmount,
      mediaItems: mediaList.map((m) => ({
        id: m.id,
        url: m.url,
        filename: m.filename,
        originalName: m.originalName,
        mediaType: m.mediaType,
        category: m.category,
        caption: m.caption,
        isCover: m.isCover,
        uploadStatus: m.uploadStatus || 'UPLOADED',
        localMediaId: m.localMediaId,
        fileSize: m.fileSize,
        mimeType: m.mimeType,
        isDefaultPlaceholder: m.isDefaultPlaceholder,
        warning: m.warning
      })),
      fourKVideo: fourKVideo ? { ...fourKVideo } : null,
      completenessScore: completeness.score,
      createdAt: createdAtRef.current,
      updatedAt: nowIso,
      savedAt: nowIso
    };
  };

  // Rehydrate preserved IndexedDB local photos & video blobs when reopening a saved draft
  useEffect(() => {
    if (!agentId || !editingDraft) return;
    let cancelled = false;

    (async () => {
      try {
        const blobs = await listLocalDraftMedia(agentId, editingDraft.draftId);
        if (cancelled) return;
        const blobById = new Map(blobs.map((b) => [b.mediaId, b]));
        const unrecoverableNames: string[] = [];

        setMediaList((prev) =>
          prev.map((m) => {
            if (m.uploadStatus !== 'PRESERVED_LOCAL' && !m.localMediaId) return m;
            if (m.uploadStatus === 'UPLOADED' && m.url && !m.url.startsWith('blob:')) return m;
            const rec = m.localMediaId ? blobById.get(m.localMediaId) : undefined;
            if (rec && rec.blob) {
              const objUrl = URL.createObjectURL(rec.blob);
              createdObjectUrlsRef.current.push(objUrl);
              return { ...m, url: objUrl, uploadStatus: 'PRESERVED_LOCAL', warning: undefined };
            }
            unrecoverableNames.push(m.originalName || m.filename || 'Photo');
            return {
              ...m,
              url: '',
              uploadStatus: 'UNRECOVERABLE',
              warning: 'Browser could not keep this local photo file. Please re-select it before submitting.'
            };
          })
        );

        setFourKVideo((prev) => {
          if (!prev || (prev.uploadStatus !== 'PRESERVED_LOCAL' && !prev.localMediaId)) return prev;
          if (prev.uploadStatus === 'UPLOADED' && prev.videoUrl && !prev.videoUrl.startsWith('blob:')) return prev;
          const rec = prev.localMediaId ? blobById.get(prev.localMediaId) : undefined;
          if (rec && rec.blob) {
            const objUrl = URL.createObjectURL(rec.blob);
            createdObjectUrlsRef.current.push(objUrl);
            return {
              ...prev,
              videoUrl: objUrl,
              thumbnailUrl: rec.thumbnailDataUrl || prev.thumbnailUrl,
              uploadStatus: 'PRESERVED_LOCAL',
              warning: undefined
            };
          }
          unrecoverableNames.push(prev.originalName || '4K Video Walkthrough');
          return {
            ...prev,
            videoUrl: '',
            uploadStatus: 'UNRECOVERABLE',
            warning: 'Browser could not preserve this local video file. Please re-select it when online.'
          };
        });

        if (unrecoverableNames.length > 0) {
          setMediaRecoveryWarning(
            `Some local media files could not be restored from browser storage (${unrecoverableNames.join(', ')}). Please re-select them before submitting.`
          );
        }
      } catch (err) {
        console.warn('Error rehydrating local draft media:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [agentId, editingDraft?.draftId]);

  const getSnapshotFingerprint = (s: Omit<StoredHostelDraft, 'storageKey' | 'agentId'>): string => {
    return JSON.stringify({
      title: s.title,
      propertyType: s.propertyType,
      description: s.description,
      genderPreference: s.genderPreference,
      areaId: s.areaId,
      isCustomArea: s.isCustomArea,
      customLocationName: s.customLocationName,
      closestStandingArea: s.closestStandingArea,
      address: s.address,
      nearbyLandmark: s.nearbyLandmark,
      latitude: s.latitude,
      longitude: s.longitude,
      roomsList: s.roomsList,
      amenityKeys: s.amenityKeys,
      pricing: s.pricing,
      mediaItems: (s.mediaItems || []).map(m => ({ id: m.id, url: m.url, uploadStatus: m.uploadStatus, caption: m.caption, isCover: m.isCover })),
      fourKVideo: s.fourKVideo ? { videoUrl: s.fourKVideo.videoUrl, uploadStatus: s.fourKVideo.uploadStatus, caption: s.fourKVideo.caption } : null
    });
  };

  // Trigger a safe background sync to the server (uploading pending media first, idempotently via clientDraftId)
  const triggerServerDraftSync = async (silent: boolean = true): Promise<boolean> => {
    if (!agentId || isSyncingDraft) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('LOCAL_ONLY');
      return false;
    }

    const snapshot = buildCurrentDraftSnapshot('PENDING_SYNC');
    if (!snapshot.hasUserEdits || !hasGenuineDraftContent(snapshot)) {
      return false;
    }

    setIsSyncingDraft(true);
    try {
      const savedLocal = await saveAgentDraft(agentId, snapshot);
      if (!savedLocal) return false;

      const res = await syncLocalDraftToServer(agentId, savedLocal);
      if (res.draft.serverPropertyId) {
        serverPropertyIdRef.current = res.draft.serverPropertyId;
        setServerPropertyId(res.draft.serverPropertyId);
      }
      // Update any media items that finished uploading to confirmed server URLs
      if (res.uploadedMediaCount > 0) {
        setMediaList((prev) =>
          prev.map((m) => {
            const updated = res.draft.mediaItems.find((um) => um.id === m.id);
            if (updated && updated.uploadStatus === 'UPLOADED' && updated.url) {
              return { ...m, url: updated.url, filename: updated.filename, uploadStatus: 'UPLOADED', localMediaId: undefined, warning: undefined };
            }
            return m;
          })
        );
        if (res.draft.fourKVideo && res.draft.fourKVideo.uploadStatus === 'UPLOADED' && res.draft.fourKVideo.videoUrl) {
          setFourKVideo(res.draft.fourKVideo);
        }
      }

      if (res.synced) {
        lastSyncedFingerprintRef.current = getSnapshotFingerprint(res.draft);
      }
      setSyncStatus(res.synced ? 'SYNCED' : (navigator.onLine ? 'PENDING_SYNC' : 'LOCAL_ONLY'));
      setLastAutoSavedAt(res.draft.updatedAt || new Date().toISOString());
      setHasSavedDraftOnce(true);

      if (!silent) {
        if (res.synced) {
          onShowToast('Draft saved.', 'success');
        } else if (!navigator.onLine) {
          onShowToast("You're offline. Your changes are saved on this device.", 'info');
        } else {
          onShowToast('Your draft is saved locally and waiting to sync.', 'info');
        }
      }
      return res.synced;
    } finally {
      setIsSyncingDraft(false);
    }
  };

  // Real-time IndexedDB Auto-Save ONLY when genuine user-entered listing information exists!
  // Never triggers on an empty form, default values, or merely clicking Next without entering data.
  useEffect(() => {
    if (!agentId) return;
    // Do not create a local draft when editing an already-submitted/approved live property
    if (editingProperty && editingProperty.verificationStatus && editingProperty.verificationStatus !== 'DRAFT') {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const preliminary = buildCurrentDraftSnapshot();
        const fp = getSnapshotFingerprint(preliminary);
        const alreadySynced = Boolean(lastSyncedFingerprintRef.current && lastSyncedFingerprintRef.current === fp);
        const desiredStatus: DraftSyncStatus =
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'LOCAL_ONLY'
            : alreadySynced
            ? 'SYNCED'
            : 'PENDING_SYNC';

        const snapshot = buildCurrentDraftSnapshot(desiredStatus);

        if (!snapshot.hasUserEdits || !hasGenuineDraftContent(snapshot)) {
          // Form has no genuine user edits — never create a draft and never set reopen flag!
          if (!hasSavedDraftOnce) {
            safeStorage.removeItem(`hostel_ease_wizard_open_${agentId}`);
          }
          return;
        }

        const saved = await saveAgentDraft(agentId, snapshot);
        if (saved) {
          setLastAutoSavedAt(saved.savedAt);
          setHasSavedDraftOnce(true);
          setSyncStatus(saved.syncStatus);
          // Mark wizard as safely resumable ONLY because a genuine draft now exists in IndexedDB
          safeStorage.setItem(`hostel_ease_wizard_open_${agentId}`, saved.draftId);
        }
      } catch {}
    }, 450);

    return () => clearTimeout(timer);
  }, [
    agentId,
    draftId,
    currentStep,
    title,
    propertyType,
    description,
    genderPreference,
    areaId,
    isCustomArea,
    customLocationName,
    closestStandingArea,
    address,
    nearbyLandmark,
    latitude,
    longitude,
    roomsList,
    amenityKeys,
    rentAmount,
    serviceCharge,
    agencyFee,
    cautionFee,
    otherCharges,
    pricingNotes,
    mediaList,
    fourKVideo
  ]);

  // Immediately persist genuine edits when network drops or page unloads, and auto-sync when connectivity returns!
  useEffect(() => {
    if (!agentId) return;
    if (editingProperty && editingProperty.verificationStatus && editingProperty.verificationStatus !== 'DRAFT') {
      return;
    }

    const handleOfflineSave = () => {
      const snap = buildCurrentDraftSnapshot('LOCAL_ONLY');
      if (snap.hasUserEdits && hasGenuineDraftContent(snap)) {
        saveAgentDraft(agentId, snap).then((saved) => {
          if (saved) {
            setLastAutoSavedAt(saved.savedAt);
            setHasSavedDraftOnce(true);
            setSyncStatus('LOCAL_ONLY');
            safeStorage.setItem(`hostel_ease_wizard_open_${agentId}`, saved.draftId);
            onShowToast("You're offline. Your changes are saved on this device.", 'info');
          }
        });
      }
    };

    const handleOnlineReconnect = () => {
      const snap = buildCurrentDraftSnapshot('PENDING_SYNC');
      if (snap.hasUserEdits && hasGenuineDraftContent(snap)) {
        triggerServerDraftSync(true).then((synced) => {
          if (synced) {
            onShowToast('Connection restored — your draft has been synchronized.', 'success');
          }
        });
      }
    };

    const handleVisibilitySave = () => {
      if (document.visibilityState === 'hidden') {
        const snap = buildCurrentDraftSnapshot(navigator.onLine ? 'PENDING_SYNC' : 'LOCAL_ONLY');
        if (snap.hasUserEdits && hasGenuineDraftContent(snap)) {
          saveAgentDraft(agentId, snap).catch(() => {});
        }
      }
    };

    window.addEventListener('offline', handleOfflineSave);
    window.addEventListener('online', handleOnlineReconnect);
    document.addEventListener('visibilitychange', handleVisibilitySave);
    return () => {
      window.removeEventListener('offline', handleOfflineSave);
      window.removeEventListener('online', handleOnlineReconnect);
      document.removeEventListener('visibilitychange', handleVisibilitySave);
    };
  }, [agentId, draftId, serverPropertyId, currentStep, title, description, address, customLocationName, closestStandingArea, nearbyLandmark, rentAmount, mediaList, fourKVideo]);

    const handleDiscardAutosave = async () => {
    if (agentId) {
      await deleteAgentDraft(agentId, draftId);
      safeStorage.removeItem(`hostel_ease_wizard_open_${agentId}`);
    }
    const freshId = createDraftId();
    setDraftId(freshId);
    serverPropertyIdRef.current = null;
    lastSyncedFingerprintRef.current = null;
    setServerPropertyId(null);
    setRestoredFromDraftBanner(false);
    setHasSavedDraftOnce(false);
    setLastAutoSavedAt(null);
    setMediaRecoveryWarning(null);
    setCurrentStep(1);
    setTitle('');
    setDescription('');
    setAddress('');
    setCustomLocationName('');
    setClosestStandingArea('');
    setNearbyLandmark('');
    setPricingNotes('');
    setFourKVideo(null);
    onShowToast('Started a fresh hostel listing form.', 'info');
  };

  // Check duplicate on blur
  const handleCheckDuplicate = async () => {
    if (title.length > 3 && areaId && areaId !== 'custom') {
      try {
        const res = await api.provider.checkDuplicate(title, areaId, address);
        if (res.isDuplicate) {
          setDuplicateWarning(res.message || 'A similar hostel is already listed in this area.');
        } else {
          setDuplicateWarning(null);
        }
      } catch (err) {
        console.error(err);
      }
    }
  };

  // Completeness score calculation
  const calculateScore = () => {
    let score = 0;
    const missing: string[] = [];

    if (title.trim().length > 5) score += 10; else missing.push('Hostel title');
    if (description.trim().length > 20) score += 10; else missing.push('Detailed description');
    if (address.trim().length > 5 || customLocationName.trim().length > 3) score += 10; else missing.push('Street address');
    if (nearbyLandmark.trim().length > 2) score += 5; else missing.push('Nearby landmark');
    if (parseFloat(distanceKm) > 0) score += 5; else missing.push('Distance to campus');
    if (parseFloat(rentAmount) > 0) score += 15; else missing.push('Annual rent amount');
    if (parseFloat(serviceCharge) > 0 || parseFloat(agencyFee) > 0 || parseFloat(cautionFee) > 0) score += 10; else missing.push('Fee breakdown');

    const hasExt = mediaList.some(m => m.category === 'EXTERIOR');
    const hasBed = mediaList.some(m => m.category === 'BEDROOM');
    const hasBath = mediaList.some(m => m.category === 'BATHROOM');
    const hasKit = mediaList.some(m => m.category === 'KITCHEN');
    const hasVid = Boolean(fourKVideo?.videoUrl);

    if (hasExt) score += 10; else missing.push('Exterior photo');
    if (hasBed) score += 10; else missing.push('Bedroom photo');
    if (hasBath) score += 5; else missing.push('Bathroom photo');
    if (hasKit) score += 5; else missing.push('Kitchen photo');
    if (hasVid) score += 5; else missing.push('4K video walkthrough tour');

    return { score: Math.min(100, score), missing };
  };

  const completeness = calculateScore();

  // Photo Upload Handler (honest upload status + IndexedDB offline preservation & resume)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (fileArray.length === 0) {
      onShowToast('Please select authentic image files (JPEG, PNG, WebP) for hostel photos.', 'error');
      return;
    }

    setIsUploading(true);

    // 1. Instant preview items marked UPLOADING (or PRESERVED_LOCAL if offline)
    const startingOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    const instantItems: MediaUploadItem[] = fileArray.map((file, idx) => {
      const hasRealCover = mediaList.some(m => !m.isDefaultPlaceholder && m.isCover);
      const isFirst = !hasRealCover && idx === 0;
      const previewUrl = URL.createObjectURL(file);
      createdObjectUrlsRef.current.push(previewUrl);
      const id = `img-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
      return {
        id,
        url: previewUrl,
        filename: file.name,
        originalName: file.name,
        mediaType: 'IMAGE',
        category: isFirst ? 'EXTERIOR' : 'BEDROOM',
        caption: file.name.replace(/\.[^/.]+$/, ''),
        isCover: isFirst,
        uploadStatus: startingOffline ? 'PRESERVED_LOCAL' : 'UPLOADING',
        localMediaId: id,
        fileSize: file.size,
        mimeType: file.type,
        isDefaultPlaceholder: false
      };
    });

    // Replace built-in default Unsplash placeholders once the agent uploads their own authentic photos
    setMediaList(prev => {
      const nonPlaceholders = prev.filter(m => !isDefaultPlaceholderPhoto(m));
      return [...nonPlaceholders, ...instantItems];
    });

    try {
      // 2. High-speed parallel client-side compression
      const compressedFiles = await Promise.all(
        fileArray.map(async (f) => {
          try {
            return await compressImageFile(f, { maxWidth: 1600, quality: 0.82, format: 'image/webp' });
          } catch {
            return f;
          }
        })
      );

      // Helper to preserve compressed files in IndexedDB if offline or upload fails
      const preserveAllLocally = async () => {
        let preservedCount = 0;
        let failedCount = 0;
        const results = await Promise.all(
          instantItems.map(async (inst, i) => {
            const compFile = compressedFiles[i] || fileArray[i];
            if (!agentId) {
              failedCount += 1;
              return { id: inst.id, preserved: false, reason: 'Please sign in to preserve local media.' };
            }
            const res = await saveLocalDraftMedia(agentId, draftId, inst.id, compFile, {
              kind: 'IMAGE',
              fileName: compFile.name || inst.filename,
              mimeType: compFile.type || 'image/webp'
            });
            if (res.preserved) preservedCount += 1;
            else failedCount += 1;
            return { id: inst.id, ...res };
          })
        );

        setMediaList(prev =>
          prev.map(m => {
            const r = results.find(x => x.id === m.id);
            if (!r) return m;
            if (r.preserved) {
              return { ...m, uploadStatus: 'PRESERVED_LOCAL', localMediaId: m.id, warning: undefined };
            }
            return {
              ...m,
              uploadStatus: 'UNRECOVERABLE',
              localMediaId: undefined,
              warning: r.reason || 'Could not save photo offline — please re-select once online.'
            };
          })
        );

        if (failedCount > 0) {
          onShowToast(
            `${preservedCount} photo(s) saved on this device; ${failedCount} could not be preserved due to browser storage limits.`,
            'error'
          );
        } else {
          onShowToast(
            `You're offline. ${preservedCount} photo(s) saved on this device and will upload automatically when online.`,
            'info'
          );
        }
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await preserveAllLocally();
        return;
      }

      // 3. Network upload with compressed payload — ONLY mark UPLOADED when server returns valid URLs
      const res = await api.upload.multiple(compressedFiles);
      if (res && Array.isArray(res.files) && res.files.length > 0) {
        let uploadedCount = 0;
        const failedIndices: number[] = [];

        setMediaList(prev =>
          prev.map(m => {
            const matchIndex = instantItems.findIndex(inst => inst.id === m.id);
            if (matchIndex >= 0) {
              const serverFile = res.files[matchIndex];
              if (serverFile?.url) {
                uploadedCount += 1;
                return {
                  ...m,
                  url: serverFile.url,
                  filename: serverFile.filename || m.filename,
                  uploadStatus: 'UPLOADED',
                  localMediaId: undefined,
                  warning: undefined
                };
              } else {
                failedIndices.push(matchIndex);
              }
            }
            return m;
          })
        );

        if (failedIndices.length > 0) {
          await preserveAllLocally();
        } else if (uploadedCount > 0) {
          onShowToast(`Uploaded ${uploadedCount} photo(s) successfully!`, 'success');
        }
      } else {
        throw new Error('Server did not confirm photo upload');
      }
    } catch (err: any) {
      console.warn('Photo upload interrupted; preserving locally in IndexedDB:', err);
      const compressedOrOriginal = fileArray;
      let preservedCount = 0;
      let failedCount = 0;
      const results = await Promise.all(
        instantItems.map(async (inst, i) => {
          const f = compressedOrOriginal[i];
          if (!agentId) {
            failedCount += 1;
            return { id: inst.id, preserved: false, reason: 'Session missing.' };
          }
          const r = await saveLocalDraftMedia(agentId, draftId, inst.id, f, {
            kind: 'IMAGE',
            fileName: f.name,
            mimeType: f.type
          });
          if (r.preserved) preservedCount += 1;
          else failedCount += 1;
          return { id: inst.id, ...r };
        })
      );
      setMediaList(prev =>
        prev.map(m => {
          const r = results.find(x => x.id === m.id);
          if (!r) return m;
          return r.preserved
            ? { ...m, uploadStatus: 'PRESERVED_LOCAL', localMediaId: m.id, warning: undefined }
            : { ...m, uploadStatus: 'UNRECOVERABLE', localMediaId: undefined, warning: r.reason };
        })
      );
      if (failedCount > 0) {
        onShowToast('Upload failed and browser storage could not preserve all photos. Please re-select once online.', 'error');
      } else {
        onShowToast(`${preservedCount} photo(s) saved on this device — waiting to upload once online.`, 'info');
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Preserve 4K video File locally in IndexedDB if selected while offline or if upload fails
  const handlePreserveOfflineVideo = async (
    file: File,
    meta: { width: number; height: number; duration: number; thumbnailUrl?: string; caption?: string }
  ): Promise<FourKVideoData> => {
    const localMediaId = `vid-local-${Date.now()}`;
    const is4K = checkIs4KResolution(meta.width, meta.height);
    const resolutionStr = `${meta.width}×${meta.height} (${is4K ? '4K UHD' : 'Standard HD'})`;
    const previewUrl = URL.createObjectURL(file);
    createdObjectUrlsRef.current.push(previewUrl);

    if (!agentId) {
      return {
        id: localMediaId,
        videoUrl: '',
        thumbnailUrl: meta.thumbnailUrl,
        width: meta.width,
        height: meta.height,
        resolution: resolutionStr,
        fileSize: file.size,
        duration: meta.duration,
        caption: meta.caption,
        status: 'PENDING',
        uploadStatus: 'UNRECOVERABLE',
        originalName: file.name,
        mimeType: file.type,
        warning: 'Please sign in before attaching local media.'
      };
    }

    const res = await saveLocalDraftMedia(agentId, draftId, localMediaId, file, {
      kind: 'VIDEO',
      fileName: file.name,
      mimeType: file.type || 'video/mp4',
      thumbnailDataUrl: meta.thumbnailUrl
    });

    if (res.preserved) {
      return {
        id: localMediaId,
        videoUrl: previewUrl,
        thumbnailUrl: meta.thumbnailUrl,
        width: meta.width,
        height: meta.height,
        resolution: resolutionStr,
        fileSize: file.size,
        duration: meta.duration,
        caption: meta.caption,
        status: 'PENDING',
        uploadStatus: 'PRESERVED_LOCAL',
        localMediaId,
        originalName: file.name,
        mimeType: file.type || 'video/mp4'
      };
    }

    return {
      id: localMediaId,
      videoUrl: '',
      thumbnailUrl: meta.thumbnailUrl,
      width: meta.width,
      height: meta.height,
      resolution: resolutionStr,
      fileSize: file.size,
      duration: meta.duration,
      caption: meta.caption,
      status: 'PENDING',
      uploadStatus: 'UNRECOVERABLE',
      originalName: file.name,
      mimeType: file.type || 'video/mp4',
      warning: res.reason
    };
  };

  const handleToggleAmenity = (key: string) => {
    setAmenityKeys(prev => 
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const handleAddCustomFacility = (customName: string) => {
    const cleanKey = customName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!cleanKey) return;
    if (!amenityKeys.includes(cleanKey)) {
      setAmenityKeys(prev => [...prev, cleanKey]);
      onShowToast(`Added "${customName.trim()}" to facilities!`, 'success');
    }
    setFacilitySearch('');
  };


  // Submit Handler — requires real server confirmation before marking submitted or removing draft
  const handleFinalSubmit = async (isDraft: boolean) => {
    if (submitting) return;

    const currentSnapshot = buildCurrentDraftSnapshot(
      typeof navigator !== 'undefined' && !navigator.onLine ? 'LOCAL_ONLY' : 'PENDING_SYNC'
    );

    if (isDraft) {
      if (!currentSnapshot.hasUserEdits || !hasGenuineDraftContent(currentSnapshot)) {
        onShowToast('Please enter some hostel information (name, location, or description) before saving a draft.', 'info');
        return;
      }
      setSubmitting(true);
      try {
        if (agentId) {
          const savedLocal = await saveAgentDraft(agentId, currentSnapshot);
          if (savedLocal) {
            setHasSavedDraftOnce(true);
            setLastAutoSavedAt(savedLocal.savedAt);
            safeStorage.removeItem(`hostel_ease_wizard_open_${agentId}`);
          }
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setSyncStatus('LOCAL_ONLY');
            onShowToast("You're offline. Your changes are saved on this device.", 'info');
            onComplete(true);
            return;
          }
          if (savedLocal) {
            const syncRes = await syncLocalDraftToServer(agentId, savedLocal);
            if (syncRes.draft.serverPropertyId) {
              setServerPropertyId(syncRes.draft.serverPropertyId);
            }
            setSyncStatus(syncRes.synced ? 'SYNCED' : 'PENDING_SYNC');
            if (syncRes.synced) {
              onShowToast('Draft saved.', 'success');
            } else {
              onShowToast('Your draft is saved locally and waiting to sync.', 'info');
            }
          }
        }
        onComplete(true);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // FINAL SUBMISSION FOR VERIFICATION
    if (!title.trim()) {
      onShowToast('Please provide a hostel title before submitting.', 'error');
      setCurrentStep(1);
      return;
    }

    // Never pretend submission succeeded while offline!
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (agentId) {
        const saved = await saveAgentDraft(agentId, { ...currentSnapshot, syncStatus: 'LOCAL_ONLY' });
        if (saved) {
          setSyncStatus('LOCAL_ONLY');
          setLastAutoSavedAt(saved.savedAt);
          setHasSavedDraftOnce(true);
          safeStorage.setItem(`hostel_ease_wizard_open_${agentId}`, saved.draftId);
        }
      }
      onShowToast(
        "You're offline. Submission has not succeeded yet — your changes are saved on this device so you can submit when internet returns.",
        'error'
      );
      return;
    }

    // Warn if any selected media file could not be recovered from browser storage
    const unrecoverableMedia = mediaList.filter(m => m.uploadStatus === 'UNRECOVERABLE');
    if (unrecoverableMedia.length > 0 || fourKVideo?.uploadStatus === 'UNRECOVERABLE') {
      onShowToast(
        'Some local media files could not be recovered from browser storage. Please remove or re-select them in Step 6 / Step 7 before submitting.',
        'error'
      );
      setCurrentStep(unrecoverableMedia.length > 0 ? 6 : 7);
      return;
    }

    setSubmitting(true);
    try {
      // Upload any preserved local photos/videos first before submitting the hostel
      let finalMediaList = mediaList;
      let finalFourKVideo = fourKVideo;
      const hasPendingLocalMedia =
        mediaList.some(m => m.uploadStatus === 'PRESERVED_LOCAL') ||
        fourKVideo?.uploadStatus === 'PRESERVED_LOCAL';

      if (hasPendingLocalMedia && agentId) {
        onShowToast('Uploading pending local photos/videos before submission...', 'info');
        const tempDraft = await saveAgentDraft(agentId, currentSnapshot);
        if (tempDraft) {
          const uploadRes = await uploadPendingDraftMedia(agentId, tempDraft);
          if (uploadRes.failedCount > 0) {
            await saveAgentDraft(agentId, {
              ...tempDraft,
              mediaItems: uploadRes.mediaItems,
              fourKVideo: uploadRes.fourKVideo,
              syncStatus: navigator.onLine ? 'PENDING_SYNC' : 'LOCAL_ONLY'
            });
            onShowToast(
              `Submission paused: ${uploadRes.failedCount} local media file(s) failed to upload. Your draft is safely preserved — please retry once your connection is stable.`,
              'error'
            );
            return;
          }
          finalMediaList = uploadRes.mediaItems as MediaUploadItem[];
          finalFourKVideo = uploadRes.fourKVideo;
          setMediaList(finalMediaList);
          setFourKVideo(finalFourKVideo);
        }
      }

      const finalAddress = isCustomArea && customLocationName.trim()
        ? `${customLocationName.trim()}${address.trim() ? `, ${address.trim()}` : ''}`
        : address.trim();

      const safeAreaId = (isCustomArea || areaId === 'custom' || !areaId)
        ? (areas.find(a => a.id && a.id !== 'custom')?.id || 'area-under-g')
        : areaId;

      const sanitizedRoomsList = roomsList.map((r, i) => {
        const total = Math.max(1, parseInt(String(r.total), 10) || 1);
        const avail = Math.min(total, Math.max(0, parseInt(String(r.available), 10) || 0));
        const maxOcc = Math.max(1, parseInt(String(r.maxOccupants), 10) || 1);
        return {
          ...r,
          name: r.name || `Unit ${i + 1}`,
          type: r.type || propertyType,
          total,
          available: avail,
          maxOccupants: maxOcc
        };
      });

      const uploadedImages = finalMediaList.filter(
        m => m.mediaType === 'IMAGE' && m.url && !m.url.startsWith('blob:')
      );
      const confirmedVideo =
        finalFourKVideo && finalFourKVideo.videoUrl && !finalFourKVideo.videoUrl.startsWith('blob:')
          ? finalFourKVideo
          : null;

      const payload = {
        clientDraftId: draftId,
        title: title.trim(),
        areaId: safeAreaId,
        areaName: closestStandingArea.trim() || customLocationName.trim() || (areas.find(a => a.id === safeAreaId)?.name) || 'Under G',
        customLocationName: isCustomArea ? customLocationName.trim() : undefined,
        closestStandingArea: closestStandingArea.trim() || undefined,
        description: description.trim(),
        address: finalAddress,
        nearbyLandmark: nearbyLandmark.trim() || closestStandingArea.trim() || undefined,
        latitude,
        longitude,
        distanceFromCampusKm: travelEstimate.distanceKm,
        selectedGate: travelEstimate.nearestGateName || selectedGate,
        walkingMinutes: travelEstimate.minutes,
        has4KVideo: Boolean(confirmedVideo?.videoUrl),
        videoTourUrl: confirmedVideo?.videoUrl || undefined,
        videoVerificationStatus: confirmedVideo?.status || (confirmedVideo?.videoUrl ? 'PENDING_AUDIT' : 'NONE'),
        fourKVideo: confirmedVideo ? {
          id: confirmedVideo.id,
          videoUrl: confirmedVideo.videoUrl,
          thumbnailUrl: confirmedVideo.thumbnailUrl,
          width: confirmedVideo.width || 3840,
          height: confirmedVideo.height || 2160,
          resolution: confirmedVideo.resolution || '3840x2160 (4K UHD)',
          fileSize: confirmedVideo.fileSize || 0,
          duration: confirmedVideo.duration || 0,
          caption: confirmedVideo.caption,
          status: confirmedVideo.status || 'PENDING'
        } : undefined,
        propertyType,
        genderPreference,
        totalRooms: sanitizedRoomsList.reduce((acc, r) => acc + r.total, 0),
        isDraft: false,
        submitForReview: true,
        pricing: {
          period: 'YEARLY',
          rentAmount: parseFloat(rentAmount) || 0,
          serviceCharge: parseFloat(serviceCharge) || 0,
          agencyFee: parseFloat(agencyFee) || 0,
          cautionFee: parseFloat(cautionFee) || 0,
          otherMandatoryCharges: parseFloat(otherCharges) || 0,
          notes: pricingNotes.trim() || undefined
        },
        amenityKeys,
        mediaItems: [
          ...uploadedImages.map(m => ({
            type: 'IMAGE',
            mediaType: 'IMAGE',
            category: m.category,
            cat: m.category,
            url: m.url,
            caption: m.caption,
            isCover: m.isCover
          })),
          ...(confirmedVideo?.videoUrl ? [{
            type: 'VIDEO',
            mediaType: 'VIDEO',
            category: 'VIDEO_WALKTHROUGH' as MediaCategory,
            cat: 'VIDEO_WALKTHROUGH' as MediaCategory,
            url: confirmedVideo.videoUrl,
            thumbnailUrl: confirmedVideo.thumbnailUrl,
            caption: confirmedVideo.caption || `${title.trim()} 4K Walkthrough Tour`,
            isCover: false
          }] : [])
        ],
        roomsList: sanitizedRoomsList
      };

      const targetPropId = serverPropertyId || editingProperty?.id || initialData?.id;

      // Require confirmed backend response before marking submitted & removing local draft!
      if (targetPropId) {
        await api.provider.updateListing(targetPropId, payload);
      } else {
        await api.provider.createListing(payload);
      }

      // Confirmed server submission — now clean up local draft & media so it never shows as both submitted and draft
      if (agentId) {
        await deleteAgentDraft(agentId, draftId);
        safeStorage.removeItem(`hostel_ease_wizard_open_${agentId}`);
      }
      onShowToast('Hostel submitted! Now visible in My Hostels & Admin Verification Queue.', 'success');
      onComplete(false);
    } catch (err: any) {
      if (err?.status === 409 || err?.isDuplicate || err?.message?.toLowerCase().includes('duplicate') || err?.message?.toLowerCase().includes('already exists')) {
        const msg = err.message || 'A hostel with this title and address already exists in your account.';
        onShowToast(msg, 'error');
        setDuplicateWarning(msg);
        setCurrentStep(1);
        return;
      }
      // Preserve unfinished work safely in IndexedDB and be honest that submission has NOT succeeded yet!
      const nextStatus: DraftSyncStatus = typeof navigator !== 'undefined' && !navigator.onLine ? 'LOCAL_ONLY' : 'PENDING_SYNC';
      if (agentId) {
        const preserved = await saveAgentDraft(agentId, {
          ...currentSnapshot,
          syncStatus: nextStatus,
          lastSyncError: err?.message || 'Submission did not reach the server.'
        });
        if (preserved) {
          setSyncStatus(nextStatus);
          setLastAutoSavedAt(preserved.savedAt);
          setHasSavedDraftOnce(true);
          safeStorage.setItem(`hostel_ease_wizard_open_${agentId}`, preserved.draftId);
        }
      }
      console.error('Hostel submission failed (draft preserved locally):', err);
      onShowToast(
        !navigator.onLine
          ? "Submission did not complete because you're offline. Your changes are safely saved on this device."
          : `Submission has not succeeded yet (${err?.message || 'network error'}). Your unfinished listing is saved locally so you can retry safely.`,
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    { num: 1, label: 'Basic Info' },
    { num: 2, label: 'Location' },
    { num: 3, label: 'Rooms' },
    { num: 4, label: 'Facilities' },
    { num: 5, label: 'Pricing' },
    { num: 6, label: 'Photos' },
    { num: 7, label: '4K Video' },
    { num: 8, label: 'Preview' },
    { num: 9, label: 'Submit' }
  ];

  const totalMandatory = (parseFloat(rentAmount) || 0) +
                         (parseFloat(serviceCharge) || 0) +
                         (parseFloat(agencyFee) || 0) +
                         (parseFloat(otherCharges) || 0);

  const selectedAreaObj = areas.find(a => a.id === areaId);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in-50 duration-200 text-slate-900 dark:text-slate-100">
      {/* Header with Progress Steps */}
      <div className="bg-slate-950 text-white p-4 sm:p-6 pb-4 border-b border-slate-800">
        <div className="flex items-center justify-between flex-wrap gap-2 sm:gap-3 mb-3 sm:mb-4">
          <div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 uppercase tracking-wide">
              Hostel Creation Wizard
            </span>
            <h2 className="text-base sm:text-xl font-black mt-0.5">
              {initialData ? 'Edit Hostel Listing' : 'List New Student Accommodation'}
            </h2>
          </div>

          {/* Completeness Indicator */}
          <div className="flex items-center gap-2 bg-white/10 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl text-[11px] sm:text-xs">
            <span className="text-slate-300 hidden xs:inline">Completeness:</span>
            <div className="w-16 sm:w-20 bg-slate-700 h-2 rounded-full overflow-hidden">
              <div 
                className={`h-full transition-all duration-300 ${
                  completeness.score >= 80 ? 'bg-emerald-400' : completeness.score >= 50 ? 'bg-amber-400' : 'bg-rose-400'
                }`}
                style={{ width: `${completeness.score}%` }}
              />
            </div>
            <span className="font-bold text-emerald-300">{completeness.score}%</span>
          </div>
        </div>

        {/* Mobile Step Header & Progress (< sm) */}
        <div className="sm:hidden pt-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-emerald-400 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-black">
                {currentStep}
              </span>
              <span className="text-white font-bold">{steps[currentStep - 1]?.label}</span>
              <span className="text-slate-400 text-[10px]">({currentStep} of {steps.length})</span>
            </span>
            <div className="flex items-center gap-1">
              {currentStep > 1 && (
                <button
                  type="button"
                  onClick={() => setCurrentStep(prev => prev - 1)}
                  className="px-2 py-1 bg-white/10 hover:bg-white/20 text-[10px] font-bold rounded-lg text-slate-200 transition-colors"
                >
                  ‹ Prev
                </button>
              )}
              {currentStep < steps.length && (
                <button
                  type="button"
                  onClick={() => setCurrentStep(prev => prev + 1)}
                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold rounded-lg text-white transition-colors"
                >
                  Next ›
                </button>
              )}
            </div>
          </div>

          {/* Smooth Step Progress Bar */}
          <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300 rounded-full"
              style={{ width: `${(currentStep / steps.length) * 100}%` }}
            />
          </div>

          {/* Quick Step Tap Pills */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-1 -mx-1 px-1">
            {steps.map(step => (
              <button
                key={step.num}
                type="button"
                onClick={() => setCurrentStep(step.num)}
                className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all ${
                  currentStep === step.num
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : currentStep > step.num
                    ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/40'
                    : 'bg-white/5 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{step.num}.</span>
                <span>{step.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Desktop Step Indicator Bar (sm+) */}
        <div className="hidden sm:grid sm:grid-cols-9 gap-1 pt-2 border-t border-slate-800 text-[10px]">
          {steps.map(step => (
            <button
              key={step.num}
              type="button"
              onClick={() => setCurrentStep(step.num)}
              className={`py-1.5 rounded-lg font-bold flex flex-col items-center transition-all ${
                currentStep === step.num
                  ? 'bg-emerald-600 text-white shadow'
                  : currentStep > step.num
                  ? 'bg-emerald-950/60 text-emerald-300'
                  : 'bg-white/5 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="text-[11px]">{step.num}</span>
              <span className="truncate max-w-full">{step.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Honest Draft Sync & Offline Status Banners */}
      {!isOnline && (
        <div className="px-4 sm:px-6 py-3 bg-amber-500/15 border-b border-amber-500/40 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 font-bold">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              {hasSavedDraftOnce
                ? "You're offline. Your changes are saved on this device."
                : "You're offline. Once you enter hostel details, your changes will be saved on this device."}
            </span>
          </div>
        </div>
      )}

      {isOnline && hasSavedDraftOnce && (
        <div
          className={`px-4 sm:px-6 py-2.5 border-b flex items-center justify-between gap-2 text-xs ${
            syncStatus === 'SYNCED'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
          }`}
        >
          <span className="font-bold flex items-center gap-1.5">
            {syncStatus === 'SYNCED' ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>
              {isSyncingDraft ? 'Syncing draft...' : getDraftSyncMessage(syncStatus, isOnline)}
            </span>
            {lastAutoSavedAt && (
              <span className="font-normal opacity-75">
                ({new Date(lastAutoSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
              </span>
            )}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {syncStatus !== 'SYNCED' && (
              <button
                type="button"
                disabled={isSyncingDraft}
                onClick={() => triggerServerDraftSync(false)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncingDraft ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
            )}
            {restoredFromDraftBanner && (
              <button
                type="button"
                onClick={handleDiscardAutosave}
                className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Start Fresh
              </button>
            )}
          </div>
        </div>
      )}

      {mediaRecoveryWarning && (
        <div className="px-4 sm:px-6 py-2.5 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
          <span className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{mediaRecoveryWarning}</span>
          </span>
          <button
            type="button"
            onClick={() => setMediaRecoveryWarning(null)}
            className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Body per Step */}
      <div className="p-6 sm:p-8 space-y-6">
        {/* STEP 1: Basic Info */}
        {currentStep === 1 && (
          <div className="space-y-4 max-w-2xl">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 1 — Basic Information</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Provide the title, accommodation type, and general description.</p>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Hostel / Lodge Name *</label>
              <input
                type="text"
                placeholder="e.g. Adeleke Royal Villa"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleCheckDuplicate}
                className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Accommodation Type *</label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                  className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="SELF_CONTAIN">Self-Contain</option>
                  <option value="SINGLE_ROOM">Single Room</option>
                  <option value="FLAT">Flat / Apartment</option>
                  <option value="SHARED_BEDSPACE">Shared Bedspace</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Gender Policy</label>
                <select
                  value={genderPreference}
                  onChange={(e) => setGenderPreference(e.target.value as GenderPreference)}
                  className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="ANY">Co-ed / Any Gender</option>
                  <option value="FEMALE_ONLY">Female Only Lodge</option>
                  <option value="MALE_ONLY">Male Only Lodge</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Description & House Rules *</label>
              <textarea
                rows={4}
                placeholder="Describe power supply schedule, borehole water setup, gate lock times, reading space, peaceful atmosphere..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                required
              />
            </div>
          </div>
        )}

        {/* STEP 2: Location */}
        {currentStep === 2 && (
          <div className="space-y-5 max-w-3xl">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-600" />
                Step 2 — Location in Ogbomoso
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Specify your exact LAUTECH hostel location. Choose a standard campus zone or type your custom neighborhood.
              </p>
            </div>

            {duplicateWarning && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-2xl text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <span>{duplicateWarning}</span>
              </div>
            )}

            {/* Clear Mode Switcher */}
            <div className="flex rounded-2xl bg-slate-100 dark:bg-slate-800 p-1 gap-1 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setIsCustomArea(false)}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  !isCustomArea
                    ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-400 shadow-sm border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Navigation className="w-3.5 h-3.5" />
                Choose Standard LAUTECH Area
              </button>
              <button
                type="button"
                onClick={() => setIsCustomArea(true)}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  isCustomArea
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                + Enter Custom Location / Neighborhood
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
              {!isCustomArea ? (
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                    Select Nearest LAUTECH Area (Walking / Commute Minutes) *
                  </label>
                  <select
                    value={areaId}
                    onChange={(e) => {
                      if (e.target.value === 'custom') {
                        setIsCustomArea(true);
                      } else {
                        handleSelectArea(e.target.value);
                        const chosen = (areas || []).find(a => a.id === e.target.value);
                        if (chosen?.name && !closestStandingArea.trim()) {
                          setClosestStandingArea(chosen.name);
                        }
                      }
                    }}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none cursor-pointer"
                  >
                    {(areas || []).map(a => {
                      const minKm = Number(a.approxDistanceMinKm ?? a.approx_distance_min_km ?? 0.5);
                      const maxKm = Number(a.approxDistanceMaxKm ?? a.approx_distance_max_km ?? 2.0);
                      const minMins = Math.max(2, Math.round(minKm * 10));
                      const maxMins = Math.max(minMins + 3, Math.round(maxKm * 10));
                      return (
                        <option key={a.id} value={a.id}>
                          {a.name} ({minMins}–{maxMins} mins to LAUTECH)
                        </option>
                      );
                    })}
                    <option value="custom">➕ + Add Custom Location / New Area...</option>
                  </select>

                  {/* Custom Closest Standing Area Input (Always editable by Agent!) */}
                  <div className="pt-1">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                      Closest Standing Area / Specific Zone (Type Your Own) *
                    </label>
                    <input
                      type="text"
                      value={closestStandingArea}
                      onChange={(e) => setClosestStandingArea(e.target.value)}
                      placeholder="Type the closest standing area (e.g. Behind Bovas Under G, Olubere Junction, Adenike Central, Stadium Road...)"
                      className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 sm:p-5 rounded-2xl border border-emerald-300 dark:border-emerald-700/80">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-950 dark:text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Type Your Custom Location / Specific Neighborhood Name *
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsCustomArea(false)}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white underline cursor-pointer"
                    >
                      Use Standard Areas
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. Behind Bovas Station (Under G), Adeshina Area (Adenike), Sekona Junction, Olopomeji..."
                    value={customLocationName}
                    onChange={(e) => setCustomLocationName(e.target.value)}
                    className="w-full text-sm bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-600 rounded-xl px-3.5 py-3 text-slate-900 dark:text-white font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    required
                  />
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Quick suggestions:</span>
                    {['Behind Bovas (Under G)', 'Adeshina Extension', 'Sekona Junction', 'Olopomeji Area', 'Alata Junction', 'General Hospital Corridor', 'Papa Gate'].map(sugg => (
                      <button
                        key={sugg}
                        type="button"
                        onClick={() => setCustomLocationName(sugg)}
                        className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700 rounded-lg text-emerald-800 dark:text-emerald-300 font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors shadow-xs cursor-pointer"
                      >
                        {sugg}
                      </button>
                    ))}
                  </div>

                  {/* Closest Standing Area — Custom Input (Replaces old rigid dropdown!) */}
                  <div className="pt-2 space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                      Closest Standing Area (Type Your Own)
                    </label>
                    <input
                      type="text"
                      value={closestStandingArea}
                      onChange={(e) => setClosestStandingArea(e.target.value)}
                      placeholder="e.g. Under G Junction, Adenike, Olubere, Stadium, Aroje, Yoaco..."
                      className="w-full text-xs bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {(areas || []).map(a => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            setClosestStandingArea(a.name);
                            handleSelectArea(a.id);
                          }}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                            closestStandingArea.toLowerCase() === a.name.toLowerCase()
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400'
                          }`}
                        >
                          {a.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* GOOGLE MAPS-STYLE INTERACTIVE SEARCHABLE PIN MAP (WITH ZOOM-TO-SEE-HOSTELS) */}
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#FD8003]" />
                  Google-Style Interactive Hostel Map (Search, Zoom & Pin) *
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                    🏠 {visibleNearbyCount} hostels in view (Zoom {mapZoomLevel})
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    {latitude.toFixed(4)}, {longitude.toFixed(4)}
                  </span>
                </div>
              </div>

              {/* Google Maps-Style Live Search Bar + Controls */}
              <div className="relative z-20 space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-3 py-2 shadow-sm focus-within:ring-2 focus-within:ring-emerald-500">
                    <Search className="w-4 h-4 text-emerald-600 mr-2 shrink-0" />
                    <input
                      type="text"
                      value={mapSearchQuery}
                      onChange={(e) => setMapSearchQuery(e.target.value)}
                      placeholder="Search any area, street, landmark, or hostel in Ogbomoso (e.g. Under G, Olubere, Bovas, Adenike)..."
                      className="w-full bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none font-medium"
                    />
                    {isSearchingMap && (
                      <div className="w-3.5 h-3.5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mr-1 shrink-0" />
                    )}
                    {mapSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setMapSearchQuery('');
                          setMapSearchResults([]);
                        }}
                        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Satellite / Map Toggle */}
                  <button
                    type="button"
                    onClick={() => setMapLayerMode(prev => (prev === 'streets' ? 'satellite' : 'streets'))}
                    className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                      mapLayerMode === 'satellite'
                        ? 'bg-slate-900 text-white border-slate-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100'
                    }`}
                    title="Switch between Street Map and Satellite View"
                  >
                    <Globe className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="hidden sm:inline">{mapLayerMode === 'satellite' ? 'Satellite' : 'Map'}</span>
                  </button>

                  {/* Live GPS My Location Button */}
                  <button
                    type="button"
                    onClick={handleLocateMyGps}
                    disabled={locatingGps}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 shadow-xs disabled:opacity-60"
                    title="Pin My Current GPS Location"
                  >
                    <Locate className={`w-3.5 h-3.5 ${locatingGps ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">My GPS</span>
                  </button>

                  {/* Expand Map Toggle */}
                  <button
                    type="button"
                    onClick={() => setMapExpanded(prev => !prev)}
                    className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer shrink-0"
                    title={mapExpanded ? 'Normal map height' : 'Expand map'}
                  >
                    {mapExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </div>

                {/* Search Autocomplete Results Dropdown */}
                {mapSearchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-11 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {mapSearchResults.map((item, idx) => (
                      <button
                        key={`${item.label}-${idx}`}
                        type="button"
                        onClick={() => handleSelectMapSearchResult(item)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/50 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MapPin className={`w-4 h-4 shrink-0 ${item.source === 'HOSTEL' ? 'text-emerald-600' : item.source === 'LAUTECH' ? 'text-amber-500' : 'text-sky-500'}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.label}</p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{item.sublabel}</p>
                          </div>
                        </div>
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                          {item.source === 'HOSTEL' ? 'Hostel' : item.source === 'LAUTECH' ? 'Campus Zone' : 'Map Place'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Leaflet map container */}
              <div 
                ref={mapContainerRef} 
                className={`w-full rounded-xl overflow-hidden shadow-inner border border-slate-300 dark:border-slate-700 relative z-0 transition-all ${
                  mapExpanded ? 'h-[440px] sm:h-[520px]' : 'h-72 sm:h-80'
                }`}
              />

              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Zoom in or pan anywhere to view all hostels around that area (green pins). Click any map point or drag the orange pin to set your exact hostel location.</span>
              </p>

              {/* Quick Landmark / Neighborhood Pins */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Quick Pin Locations:</span>
                <div className="flex flex-wrap gap-1.5">
                  {LAUTECH_NEIGHBORHOOD_PRESETS.map((preset) => {
                    const isSelected = Math.abs(latitude - preset.lat) < 0.002 && Math.abs(longitude - preset.lng) < 0.002;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          handleSelectNeighborhoodPreset(preset);
                          setClosestStandingArea(preset.label);
                          if (mapInstanceRef.current) {
                            mapInstanceRef.current.flyTo([preset.lat, preset.lng], 16, { duration: 0.7 });
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* AUTOMATICALLY CALCULATED TRAVEL TIME IN MINUTES */}
            <div className="p-4 sm:p-5 rounded-2xl border-2 border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                      {travelEstimate.primaryText}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                      {travelEstimate.clarificationText}
                    </div>
                  </div>
                </div>

                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 shadow-xs flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Auto-calculated (~{travelEstimate.minutes} mins to {travelEstimate.nearestGateName || selectedGate})
                </span>
              </div>

              <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800/60 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Travel time in minutes is automatically calculated from your pinned map location.</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Detailed Street Address *</label>
              <input
                type="text"
                placeholder="e.g. Plot 4, Adebayo Close, Off Bovas Filling Station Road, Under G, Ogbomoso"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Proximity Landmarks & Directions</label>
              <input
                type="text"
                placeholder="e.g. 150m behind Bovas Station, directly opposite Green Mosque gate"
                value={nearbyLandmark}
                onChange={(e) => setNearbyLandmark(e.target.value)}
                className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* STEP 3: Rooms & Bedspaces */}
        {currentStep === 3 && (
          <div className="space-y-4 max-w-3xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 3 — Room Configurations & Spaces</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Define the room units, occupants capacity, and available spaces.</p>
              </div>
              <button
                type="button"
                onClick={() => setRoomsList([...roomsList, {
                  name: `Unit ${roomsList.length + 1}`,
                  type: propertyType,
                  maxOccupants: 1,
                  total: 4,
                  available: 4,
                  isEnsuite: true,
                  isFurnished: false
                }])}
                className="self-start sm:self-auto px-3.5 py-2 bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-bold text-xs rounded-xl flex items-center gap-1.5 hover:bg-emerald-200 dark:hover:bg-emerald-800 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add Room Type
              </button>
            </div>

            <div className="space-y-3">
              {roomsList.map((room, idx) => (
                <div key={idx} className="bg-slate-50 dark:bg-slate-800/80 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400 uppercase">Room #{idx + 1}</span>
                    {roomsList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRoomsList(roomsList.filter((_, i) => i !== idx))}
                        className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Room Label</label>
                      <input
                        type="text"
                        value={room.name}
                        onChange={(e) => {
                          const updated = [...roomsList];
                          updated[idx].name = e.target.value;
                          setRoomsList(updated);
                        }}
                        className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Total Rooms</label>
                      <input
                        type="number"
                        min="1"
                        placeholder="10"
                        value={room.total}
                        onChange={(e) => {
                          const val = e.target.value;
                          const updated = [...roomsList];
                          updated[idx].total = val;
                          setRoomsList(updated);
                        }}
                        onBlur={() => {
                          const num = Math.max(1, parseInt(String(room.total), 10) || 1);
                          const updated = [...roomsList];
                          updated[idx].total = num;
                          const currAvail = parseInt(String(room.available), 10);
                          if (!isNaN(currAvail) && currAvail > num) {
                            updated[idx].available = num;
                          }
                          setRoomsList(updated);
                        }}
                        className="w-full text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Available Spaces</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="10"
                        value={room.available}
                        onChange={(e) => {
                          const val = e.target.value;
                          const updated = [...roomsList];
                          updated[idx].available = val;
                          setRoomsList(updated);
                        }}
                        onBlur={() => {
                          const num = Math.max(0, parseInt(String(room.available), 10) || 0);
                          const totalNum = parseInt(String(room.total), 10) || 1;
                          const updated = [...roomsList];
                          updated[idx].available = Math.min(num, totalNum);
                          setRoomsList(updated);
                        }}
                        className="w-full text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Max Occupants</label>
                      <input
                        type="number"
                        min="1"
                        placeholder="1"
                        value={room.maxOccupants}
                        onChange={(e) => {
                          const val = e.target.value;
                          const updated = [...roomsList];
                          updated[idx].maxOccupants = val;
                          setRoomsList(updated);
                        }}
                        onBlur={() => {
                          const num = Math.max(1, parseInt(String(room.maxOccupants), 10) || 1);
                          const updated = [...roomsList];
                          updated[idx].maxOccupants = num;
                          setRoomsList(updated);
                        }}
                        className="w-full text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-4 text-xs font-semibold text-slate-700 dark:text-slate-300 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer py-1">
                      <input
                        type="checkbox"
                        checked={room.isEnsuite}
                        onChange={(e) => {
                          const updated = [...roomsList];
                          updated[idx].isEnsuite = e.target.checked;
                          setRoomsList(updated);
                        }}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span>Ensuite Bathroom</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer py-1">
                      <input
                        type="checkbox"
                        checked={room.isFurnished}
                        onChange={(e) => {
                          const updated = [...roomsList];
                          updated[idx].isFurnished = e.target.checked;
                          setRoomsList(updated);
                        }}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span>Furnished (Bed / Wardrobe)</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 4: Facilities with Autocomplete */}
        {currentStep === 4 && (
          <div className="space-y-5 max-w-3xl">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-emerald-600" />
                Step 4 — Facilities & Amenities
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Search or select all utilities, sanitary facilities, power setups, and comfort amenities.
              </p>
            </div>

            {/* Smart Autocomplete Search Bar */}
            <div className="relative">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  placeholder="🔍 Type facility name (e.g. toilet, borehole, solar, generator, wifi, tiles, fan, wardrobe)..."
                  value={facilitySearch}
                  onChange={(e) => setFacilitySearch(e.target.value)}
                  className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:border-emerald-500 rounded-2xl pl-9 pr-10 py-3 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium focus:ring-2 focus:ring-emerald-500/20 focus:outline-none transition-all shadow-sm"
                />
                {facilitySearch && (
                  <button
                    type="button"
                    onClick={() => setFacilitySearch('')}
                    className="absolute right-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Live Autocomplete Suggestions Dropdown */}
              {facilitySearch.trim().length > 0 && (
                <div className="absolute z-20 top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-2 max-h-64 overflow-y-auto animate-in fade-in-50 duration-150 space-y-1">
                  {POPULAR_LAUTECH_FACILITIES.filter(f => {
                    const q = facilitySearch.toLowerCase();
                    return f.label.toLowerCase().includes(q) || 
                           f.key.toLowerCase().includes(q) || 
                           f.category.toLowerCase().includes(q) ||
                           f.keywords.toLowerCase().includes(q);
                  }).map(fac => {
                    const isSelected = amenityKeys.includes(fac.key);
                    return (
                      <button
                        key={fac.key}
                        type="button"
                        onClick={() => {
                          handleToggleAmenity(fac.key);
                          setFacilitySearch('');
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between text-left transition-colors ${
                          isSelected ? 'bg-emerald-50 dark:bg-emerald-900/50 text-emerald-950 dark:text-emerald-200 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-700/70 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-base">{fac.icon}</span>
                          <div>
                            <span className="font-semibold block">{fac.label}</span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">{fac.category}</span>
                          </div>
                        </div>
                        {isSelected ? (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Added
                          </span>
                        ) : (
                          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">+ Add</span>
                        )}
                      </button>
                    );
                  })}

                  {/* Add Custom Facility Button */}
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-700 mt-1">
                    <button
                      type="button"
                      onClick={() => handleAddCustomFacility(facilitySearch)}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Add "{facilitySearch.trim()}" as Custom Facility
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Selected Active Facilities Badges */}
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-emerald-600" />
                  Selected Facilities ({amenityKeys.length})
                </span>
                {amenityKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmenityKeys([])}
                    className="text-[11px] text-red-600 dark:text-red-400 hover:underline"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {amenityKeys.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500 italic py-2">
                  No facilities selected yet. Search above or click the badges below to add amenities.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {amenityKeys.map(key => {
                    const preset = POPULAR_LAUTECH_FACILITIES.find(f => f.key === key);
                    const label = preset ? preset.label : key.replace(/_/g, ' ').toUpperCase();
                    const icon = preset ? preset.icon : '✨';
                    return (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1.5 bg-emerald-100/90 dark:bg-emerald-950/80 text-emerald-950 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm animate-in zoom-in-95 duration-150"
                      >
                        <span>{icon}</span>
                        <span>{label}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleAmenity(key)}
                          className="w-4 h-4 rounded-full bg-emerald-200 dark:bg-emerald-800 hover:bg-emerald-300 dark:hover:bg-emerald-700 text-emerald-900 dark:text-emerald-100 flex items-center justify-center ml-0.5"
                          title="Remove facility"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Categorized Quick-Select Grid */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">Browse Popular Facilities</span>
                <div className="flex items-center gap-1 text-[11px] overflow-x-auto pb-1">
                  {['ALL', 'Utilities', 'Comfort', 'Security', 'Convenience', 'Furniture', 'Internet'].map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFacilityCategoryFilter(cat)}
                      className={`px-2.5 py-0.5 rounded-lg font-semibold transition-all ${
                        facilityCategoryFilter === cat 
                          ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-sm' 
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {POPULAR_LAUTECH_FACILITIES.filter(f => 
                  facilityCategoryFilter === 'ALL' || f.category === facilityCategoryFilter
                ).map(fac => {
                  const isChecked = amenityKeys.includes(fac.key);
                  return (
                    <label
                      key={fac.key}
                      className={`p-3 rounded-2xl border text-xs flex items-center gap-2.5 cursor-pointer transition-all ${
                        isChecked
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 dark:border-emerald-600 font-bold text-emerald-950 dark:text-emerald-200 shadow-sm'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleAmenity(fac.key)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-base flex-shrink-0">{fac.icon}</span>
                      <span className="leading-tight">{fac.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: Pricing Breakdown */}
        {currentStep === 5 && (
          <div className="space-y-4 max-w-3xl">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 5 — Transparent Pricing Breakdown</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Disclose all mandatory fees upfront so students know the true cost before visiting.
            </p>

            <div className="p-5 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Annual Rent (₦) *
                  </label>
                  <input
                    type="number"
                    value={rentAmount}
                    onChange={(e) => setRentAmount(e.target.value)}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Service Charge (₦)
                  </label>
                  <input
                    type="number"
                    value={serviceCharge}
                    onChange={(e) => setServiceCharge(e.target.value)}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Tenancy Agreement & Legal Fee (₦)
                  </label>
                  <input
                    type="number"
                    value={agencyFee}
                    onChange={(e) => setAgencyFee(e.target.value)}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Caution Deposit (₦ - Refundable)
                  </label>
                  <input
                    type="number"
                    value={cautionFee}
                    onChange={(e) => setCautionFee(e.target.value)}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Other Mandatory Levies (₦)
                  </label>
                  <input
                    type="number"
                    value={otherCharges}
                    onChange={(e) => setOtherCharges(e.target.value)}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-300 dark:border-emerald-700 flex flex-col justify-center">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Calculated Total Mandatory Cost</span>
                  <span className="text-base font-black text-emerald-800 dark:text-emerald-400">{formatNaira(totalMandatory)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: Photos & Images */}
        {currentStep === 6 && (
          <div className="space-y-4 max-w-3xl">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 6 — Photos & Images</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Upload clear, authentic photos of your accommodation (Exterior, Rooms, Kitchen, Bathroom).
                </p>
              </div>

              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  multiple
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  {isUploading ? 'Uploading Photos...' : 'Upload Photos'}
                </button>
              </div>
            </div>

            {/* Photo Quality Guidance Alert */}
            <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 rounded-2xl flex items-start gap-2.5 text-xs text-emerald-950 dark:text-emerald-200">
              <Camera className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">Student Photo Guidelines</p>
                <p className="text-[11px] leading-relaxed text-emerald-800 dark:text-emerald-300">
                  Take bright, landscape photos in natural daylight. Ensure you include the front gate, room interior, bathroom, and kitchen. 4K video walkthrough will be uploaded in the next step.
                </p>
              </div>
            </div>

            {/* Uploaded Photos Grid */}
            {mediaList.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-3xl p-6 space-y-3">
                <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-2xl flex items-center justify-center mx-auto">
                  <Camera className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">No photos uploaded yet</h4>
                  <p className="text-xs text-slate-400">Click "Upload Photos" above to add exterior, bedroom, and bathroom photos.</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {mediaList.map(item => (
                  <div key={item.id} className="bg-slate-50 dark:bg-slate-800/80 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 flex gap-3 items-start">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-700 flex-shrink-0 relative">
                      <img src={item.url} alt="media" className="w-full h-full object-cover" />
                      {item.isCover && (
                        <span className="absolute bottom-0.5 left-0.5 bg-emerald-600 text-white text-[8px] font-bold px-1 rounded shadow-xs">
                          COVER
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between">
                        <select
                          value={item.category}
                          onChange={(e) => {
                            const updated = mediaList.map(m => m.id === item.id ? { ...m, category: e.target.value as MediaCategory } : m);
                            setMediaList(updated);
                          }}
                          className="text-[10px] font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 cursor-pointer"
                        >
                          <option value="EXTERIOR">Exterior</option>
                          <option value="BEDROOM">Bedroom</option>
                          <option value="BATHROOM">Bathroom</option>
                          <option value="KITCHEN">Kitchen</option>
                          <option value="COMPOUND">Compound</option>
                          <option value="FACILITY">Facility</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => {
                            if (agentId && item.localMediaId) {
                              deleteLocalDraftMedia(agentId, draftId, item.localMediaId).catch(() => {});
                            }
                            setMediaList(mediaList.filter(m => m.id !== item.id));
                          }}
                          className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          title="Delete photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => {
                          const updated = mediaList.map(m => m.id === item.id ? { ...m, caption: e.target.value } : m);
                          setMediaList(updated);
                        }}
                        placeholder="Add photo caption..."
                        className="w-full text-[10px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-slate-900 dark:text-white placeholder:text-slate-400"
                      />

                      <div className="flex items-center justify-between gap-2">
                        {item.uploadStatus === 'PRESERVED_LOCAL' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                            Saved on device • Pending upload
                          </span>
                        )}
                        {item.uploadStatus === 'UPLOADING' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                            Uploading...
                          </span>
                        )}
                        {item.uploadStatus === 'UNRECOVERABLE' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                            Needs re-selection
                          </span>
                        )}
                        {item.uploadStatus === 'UPLOADED' && !item.isDefaultPlaceholder && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                            Uploaded
                          </span>
                        )}
                      </div>

                      {item.warning && (
                        <p className="text-[10px] text-rose-600 dark:text-rose-400 leading-tight">{item.warning}</p>
                      )}

                      {!item.isCover && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = mediaList.map(m => ({ ...m, isCover: m.id === item.id }));
                            setMediaList(updated);
                          }}
                          className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                        >
                          <Star className="w-3 h-3" /> Set Cover
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {mediaList.some(m => m.uploadStatus === 'PRESERVED_LOCAL') && isOnline && (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  {mediaList.filter(m => m.uploadStatus === 'PRESERVED_LOCAL').length} local photo(s) are waiting to upload now that you are online.
                </span>
                <button
                  type="button"
                  disabled={isSyncingDraft}
                  onClick={() => triggerServerDraftSync(false)}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isSyncingDraft ? 'Uploading...' : 'Upload Pending Media'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* STEP 7: 4K Video Walkthrough */}
        {currentStep === 7 && (
          <div className="space-y-4 max-w-3xl">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 7 — 4K Video Walkthrough</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Provide an uncut 4K video tour for the LAUTECH student Virtual Campus Inspection.
              </p>
            </div>

            <FourKVideoUploader
              initialVideo={fourKVideo}
              onVideoChange={setFourKVideo}
              onShowToast={onShowToast}
              onPreserveOfflineVideo={handlePreserveOfflineVideo}
              propertyId={serverPropertyId || editingProperty?.id || initialData?.id}
              propertyName={title}
            />
          </div>
        )}

        {/* STEP 8: Live Student Preview */}
        {currentStep === 8 && (
          <div className="space-y-4 max-w-2xl">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 8 — Student Preview</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Here is exactly how your accommodation will appear to LAUTECH students.</p>

            <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-5 shadow-lg space-y-4">
              <div className="relative h-48 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-900">
                <img
                  src={mediaList.find(m => m.isCover)?.url || mediaList[0]?.url || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=800&q=80'}
                  alt="preview"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 left-3 bg-emerald-600 text-white font-bold text-[10px] px-2.5 py-1 rounded-full shadow flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-white" />
                  Hostel Ease Verified
                </span>
                <span className="absolute top-3 right-3 bg-slate-900/80 text-white font-bold text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1">
                  <Clock className="w-3 h-3 text-emerald-400" />
                  {travelEstimate.primaryText}
                </span>
                {fourKVideo?.videoUrl && (
                  <span className="absolute bottom-3 left-3 bg-indigo-950/90 text-indigo-300 border border-indigo-400/40 font-black text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1 shadow">
                    <Sparkles className="w-3 h-3 text-indigo-400" />
                    4K Walkthrough Attached
                  </span>
                )}
              </div>

              <div>
                <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#FD8003] shrink-0" />
                  <span>{isCustomArea && customLocationName ? customLocationName : (selectedAreaObj?.name || 'Under G')} • {propertyType.replace('_', ' ')}</span>
                </span>
                <h4 className="text-lg font-black text-slate-900 dark:text-white">{title || 'Your Hostel Name'}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-1">{description || 'Hostel description'}</p>
                {address && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                    <Home className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{address}</span>
                  </p>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                  <Route className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{travelEstimate.clarificationText}</span>
                </p>

                {/* Facilities Preview Chips */}
                {amenityKeys.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {amenityKeys.slice(0, 8).map(key => {
                      const preset = POPULAR_LAUTECH_FACILITIES.find(f => f.key === key);
                      return (
                        <span key={key} className="bg-emerald-50 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700 px-2 py-0.5 rounded-lg text-[10px] font-semibold flex items-center gap-1">
                          <span>{preset?.icon || '✓'}</span>
                          <span>{preset?.label || key}</span>
                        </span>
                      );
                    })}
                    {amenityKeys.length > 8 && (
                      <span className="bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-lg text-[10px] font-semibold">
                        +{amenityKeys.length - 8} more
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 4K Video Tour Preview Card inside Preview */}
              {fourKVideo && fourKVideo.videoUrl ? (
                <div className="p-3.5 bg-slate-900 rounded-2xl border border-emerald-500/30 text-white space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <Video className="w-4 h-4 text-emerald-400" />
                      4K Virtual Campus Inspection Tour
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {fourKVideo.resolution || '4K UHD'}
                    </span>
                  </div>
                  <div className="aspect-video max-h-56 rounded-xl overflow-hidden bg-black mx-auto">
                    <video
                      src={fourKVideo.videoUrl}
                      poster={fourKVideo.thumbnailUrl}
                      controls
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500">
                  <p>No 4K Video Tour Attached</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">You can add a 4K walkthrough in Step 7 to boost student booking confidence.</p>
                </div>
              )}

              <div className="p-3 bg-slate-50 dark:bg-slate-900/80 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Annual Rent</span>
                  <span className="font-bold text-slate-900 dark:text-white text-sm">{formatNaira(parseFloat(rentAmount) || 0)}/yr</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Est. Total First Year</span>
                  <span className="font-black text-emerald-800 dark:text-emerald-400 text-sm">{formatNaira(totalMandatory)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 9: Submit & Completeness Review */}
        {currentStep === 9 && (
          <div className="space-y-6 max-w-2xl">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Step 9 — Review & Submission</h3>

            <div className="p-5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Listing Completeness Score</span>
                <span className="text-sm font-black text-emerald-700 dark:text-emerald-400">{completeness.score}%</span>
              </div>

              <div className="w-full bg-slate-200 dark:bg-slate-700 h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full ${completeness.score >= 80 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  style={{ width: `${completeness.score}%` }}
                />
              </div>

              {completeness.missing.length > 0 ? (
                <div className="pt-2 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p className="font-bold text-slate-700 dark:text-slate-200">Recommended additions before submitting:</p>
                  <ul className="list-disc list-inside text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                    {completeness.missing.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Listing is 100% complete and ready for instant audit!
                </p>
              )}
            </div>

            <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
              <p className="font-bold">What happens next?</p>
              <p className="text-[11px] leading-relaxed">
                When you click <strong>"Submit for Verification"</strong>, our LAUTECH campus team will audit your pricing and photos. Once approved, your lodge receives the <strong>"Hostel Ease Verified"</strong> badge and appears on student search.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer Controls */}
      <div className="bg-slate-50 dark:bg-slate-900 p-4 sm:p-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="order-2 sm:order-1 px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors text-center cursor-pointer"
        >
          Cancel
        </button>

        <div className="order-1 sm:order-2 flex items-center justify-end gap-2 flex-wrap sm:flex-nowrap">
          {currentStep > 1 && (
            <button
              type="button"
              onClick={() => setCurrentStep(prev => prev - 1)}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" /> Back
            </button>
          )}

          {/* Save Draft Button (always available) */}
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleFinalSubmit(true)}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl shadow flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Save Draft
          </button>

          {currentStep < 9 ? (
            <button
              type="button"
              onClick={() => setCurrentStep(prev => prev + 1)}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow flex items-center gap-1 transition-colors cursor-pointer"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleFinalSubmit(false)}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-lg flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit for Verification'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
