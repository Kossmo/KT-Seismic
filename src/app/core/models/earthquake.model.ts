export interface UsgsFeature {
  id: string;
  properties: {
    mag: number | null;
    place: string | null;
    time: number;
    title: string;
    tsunami: number;
    sig: number;
  };
  geometry: {
    coordinates: [number, number, number]; // [lng, lat, depth_km]
  };
}

export interface UsgsResponse {
  features: UsgsFeature[];
}

export interface Earthquake {
  id: string;
  magnitude: number;
  place: string;
  time: Date;
  lat: number;
  lng: number;
  depth: number;
  significance: number;
  tsunami: boolean;
  title: string;
}
