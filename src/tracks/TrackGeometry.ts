import type { Vector2 } from '../utils/Vector2';

/**
 * Typy geometrii toru.
 *
 * Wszystkie współrzędne są w metrach (układ świata), nie w pikselach SVG.
 * Parser (`TrackLoader`) przystępuje krawędzie SVG do tego układu.
 */

/** Punkt próbki linii toru wraz z metadanymi. */
export interface TrackPoint {
  /** Index próbki (0..N-1). */
  index: number;
  /** Pozycja w metrach (układ świata). */
  position: Vector2;
  /** Dystans od startu linii (metry wzdłuż toru). */
  distance: number;
  /** Styczna znormalizowana (kierunek jazdy). */
  tangent: Vector2;
  /** Normala (prostopadła do stycznej, skierowana "w środek" dodatniej krzywizny). */
  normal: Vector2;
  /** Krzywizna [1/m] — 0 na prostych. */
  curvature: number;
  /** Krzywizna znaku (dodnia = lewy zakręt w kierunku jazdy). */
  signedCurvature: number;
  /** Promień zakrętu w tym punkcie (inferred z krzywizny). */
  radius: number;
  /** Szerokość toru w punkcie (metry). */
  width: number;
  /** Czy punkt leży na odcinku DRS. */
  inDRS: boolean;
  /** Czy punkt leży na wjeździe/wyjazdzie do pit lane. */
  inPitLane: boolean;
}

/** Sektor toru — zakres dystansów oraz kolor. */
export interface TrackSector {
  id: number;
  /** Krótki identyfikator (S1, S2, S3). */
  label: string;
  /** Dystans startowy w metrach. */
  startDistance: number;
  /** Dystans końcowy w metrach. */
  endDistance: number;
  /** Kolor sektora (prezentacja). */
  color: string;
}

/** Punkt pomiaru czasu. */
export interface TimingPoint {
  id: number;
  /** Dystans w metrach. */
  distance: number;
  /** Etykieta (np. `S1`, `S2`, `T1`). */
  label: string;
}

/** Liniowa krawędź toru (inner/outer edge). */
export interface TrackEdge {
  /** Nazwa krawędzi. */
  kind: 'inner' | 'outer' | 'center';
  /** Punkty (metry). */
  points: Vector2[];
  /** Czy zamknięta pętla. */
  closed: boolean;
}

/** Linia start/meta. */
export interface StartLine {
  /** Dystans na torze (metry od startu). */
  distance: number;
  /** Pozycja środka linii. */
  position: Vector2;
  /** Kierunek linii (prostopadły do stycznej toru). */
  direction: Vector2;
  /** Szerokość linii (metry). */
  width: number;
}

/** Granica toru — opis proceduralny do sprawdzania "czy bolid jest poza". */
export interface TrackLimits {
  /** Szerokość minimalna (metry). */
  minWidth: number;
  /** Szerokość maksymalna (metry). */
  maxWidth: number;
  /** Średnia szerokość (metry). */
  averageWidth: number;
  /** Prostopadła odległość od środka do krawędzi wewnętrznej. */
  innerOffsets: number[];
  /** Prostopadła odległość od środka do krawędzi zewnętrznej. */
  outerOffsets: number[];
}

/** Znormalizowany, gotowy do symulacji tor. */
export interface TrackGeometry {
  /** Identyfikator toru. */
  id: string;
  /** Nazwa wyświetlana. */
  name: string;
  /** Kraj / miasto. */
  country: string;
  /** Długość toru (metry). */
  length: number;
  /** Liczba punktów próbki. */
  sampleCount: number;
  /** Próbki linii środka. */
  points: TrackPoint[];
  /** Krawędzie (inner/outer/center). */
  edges: TrackEdge[];
  /** Sektor. */
  sectors: TrackSector[];
  /** Punkty pomiaru czasu. */
  timingPoints: TimingPoint[];
  /** Linia start/meta. */
  startLine: StartLine;
  /** Granice. */
  limits: TrackLimits;
  /** Znakowy offset (metry) — do obrotu/przesunięcia w renderze. */
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
  /** Kierunek jazdy (dodatni lub ujemny). */
  direction: 1 | -1;
  /** Strefy DRS. */
  drsZones: Array<{ start: number; end: number }>;
  /**
   * Pit lane (ETAP 5): osobna linia obok toru. `entryDistance`/`exitDistance` to
   * dystans na osi toru, w którym bolid zjeżdża i wraca. `geometry` to ramka
   * pit lane (zamknięta pętla z odcinkiem zamykającym daleko od linii) —
   * fizyka jedzie po niej, gdy bolid jest w pit lane. Brak pit lane w SVG = null.
   */
  pitLane: {
    entryDistance: number;
    exitDistance: number;
    /** Punkty linii pit lane (świat, m). */
    points: Vector2[];
    /** Geometria pasa szybkiego pit lane; null, gdy tor nie ma pit lane. */
    geometry: TrackGeometry | null;
    /** Geometria pasa roboczego (boksy, ETAP 7-a); null, gdy tor nie ma pit lane. */
    workGeometry: TrackGeometry | null;
    /** Dystans na linii pit lane, na którym kończy się część robocza (wyjście). */
    exitPitDistance: number;
    /** Dystans na linii pit lane punktu boksu (środek części roboczej). */
    boxPitDistance: number;
  };
  /** Metadane parsera. */
  meta: {
    /** Źródłowy SVG (jako string) — do debug. */
    source: string;
    /** Wersja formatu. */
    formatVersion: string;
    /** units per SVG unit. */
    unitsPerPixel: number;
    /** Czy pętla jest zamknięta. */
    closed: boolean;
  };
}