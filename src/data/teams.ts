
import type { Team } from '../teams/Team';
import type { CarSpecification } from '../teams/CarSpecification';
import { DEFAULT_CAR_SPEC } from '../teams/CarSpecification';
import type { Levels } from '../garage/economy';

/**
 * Oficjalne zespoły Formuły 1 — sezon 2026.
 *
 * 11 zespołów, 22 kierowców.
 *
 * ID zespołów muszą odpowiadać teamId w drivers.ts.
 * Parametry samochodów są wartościami symulacyjnymi,
 * a nie oficjalnymi danymi technicznymi FIA.
 */

interface TeamSeed {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  country: string;
  constructor: string;
  driverIds: [string, string];
  /** Bazowe poziomy garażu (1–10) — słabsze i mocniejsze bolidy. */
  garageLevels: Levels;
  car: Partial<CarSpecification>;
}

const TEAM_SEEDS: TeamSeed[] = [
  // ==========================================
  // MCLAREN
  // ==========================================
  {
    id: 'McLaren',
    name: 'McLaren Mastercard F1 Team',
    color: '#ff8000',
    accentColor: '#ffc266',
    country: 'GB',
    constructor: 'MCL',
    driverIds: ['drv-mcl-01', 'drv-mcl-02'],
    garageLevels: { power: 8, downforceCoefficient: 8, brakeForceMax: 7 },
    car: {
      mass: 768,
      power: 560_000,
      dragCoefficient: 0.69,
      downforceCoefficient: 2.85,
    },
  },

  // ==========================================
  // MERCEDES
  // ==========================================
  {
    id: 'Mercedes-AMG Petronas F1 Team',
    name: 'Mercedes-AMG Petronas F1 Team',
    color: '#00d2be',
    accentColor: '#8ffff0',
    country: 'DE',
    constructor: 'MER',
    driverIds: ['drv-mer-01', 'drv-mer-02'],
    garageLevels: { power: 8, downforceCoefficient: 7, brakeForceMax: 8 },
    car: {
      mass: 770,
      power: 558_000,
      dragCoefficient: 0.70,
      downforceCoefficient: 2.82,
    },
  },

  // ==========================================
  // RED BULL RACING
  // ==========================================
  {
    id: 'Oracle Red Bull Racing',
    name: 'Oracle Red Bull Racing',
    color: '#3671c6',
    accentColor: '#8bb8ff',
    country: 'AT',
    constructor: 'RBR',
    driverIds: ['drv-red-01', 'drv-red-02'],
    garageLevels: { power: 7, downforceCoefficient: 8, brakeForceMax: 8 },
    car: {
      mass: 769,
      power: 557_000,
      dragCoefficient: 0.68,
      downforceCoefficient: 2.87,
    },
  },

  // ==========================================
  // FERRARI
  // ==========================================
  {
    id: 'Ferrari',
    name: 'Scuderia Ferrari HP',
    color: '#e80020',
    accentColor: '#ff8585',
    country: 'IT',
    constructor: 'FER',
    driverIds: ['drv-fer-01', 'drv-fer-02'],
    garageLevels: { power: 8, downforceCoefficient: 7, brakeForceMax: 7 },
    car: {
      mass: 770,
      power: 558_000,
      dragCoefficient: 0.70,
      downforceCoefficient: 2.84,
    },
  },

  // ==========================================
  // WILLIAMS
  // ==========================================
  {
    id: 'Atlassian Williams Racing',
    name: 'Atlassian Williams Racing',
    color: '#1868db',
    accentColor: '#8dbbff',
    country: 'GB',
    constructor: 'WIL',
    driverIds: ['drv-wil-01', 'drv-wil-02'],
    garageLevels: { power: 6, downforceCoefficient: 6, brakeForceMax: 6 },
    car: {
      mass: 772,
      power: 552_000,
      dragCoefficient: 0.68,
      downforceCoefficient: 2.70,
    },
  },

  // ==========================================
  // RACING BULLS
  // ==========================================
  {
    id: 'Visa Cash App Racing Bulls',
    name: 'Visa Cash App Racing Bulls',
    color: '#6692ff',
    accentColor: '#b7caff',
    country: 'IT',
    constructor: 'RBC',
    driverIds: ['drv-rb-01', 'drv-rb-02'],
    garageLevels: { power: 6, downforceCoefficient: 5, brakeForceMax: 6 },
    car: {
      mass: 773,
      power: 550_000,
      dragCoefficient: 0.71,
      downforceCoefficient: 2.75,
    },
  },

  // ==========================================
  // ASTON MARTIN
  // ==========================================
  {
    id: 'Aston Martin Aramco F1 Team',
    name: 'Aston Martin Aramco F1 Team',
    color: '#00665e',
    accentColor: '#6edbd0',
    country: 'GB',
    constructor: 'AMR',
    driverIds: ['drv-ast-01', 'drv-ast-02'],
    garageLevels: { power: 5, downforceCoefficient: 6, brakeForceMax: 6 },
    car: {
      mass: 774,
      power: 548_000,
      dragCoefficient: 0.72,
      downforceCoefficient: 2.76,
    },
  },

  // ==========================================
  // HAAS
  // ==========================================
  {
    id: 'TGR Haas F1 Team',
    name: 'TGR Haas F1 Team',
    color: '#b6babd',
    accentColor: '#eeeeee',
    country: 'USA',
    constructor: 'HAA',
    driverIds: ['drv-haa-01', 'drv-haa-02'],
    garageLevels: { power: 5, downforceCoefficient: 5, brakeForceMax: 5 },
    car: {
      mass: 775,
      power: 547_000,
      dragCoefficient: 0.73,
      downforceCoefficient: 2.72,
    },
  },

  // ==========================================
  // AUDI
  // ==========================================
  {
    id: 'Audi Revolut F1 Team',
    name: 'Audi Revolut F1 Team',
    color: '#e10600',
    accentColor: '#ff7777',
    country: 'DE',
    constructor: 'AUD',
    driverIds: ['drv-aud-01', 'drv-aud-02'],
    garageLevels: { power: 5, downforceCoefficient: 5, brakeForceMax: 4 },
    car: {
      mass: 772,
      power: 551_000,
      dragCoefficient: 0.71,
      downforceCoefficient: 2.77,
    },
  },

  // ==========================================
  // ALPINE
  // ==========================================
  {
    id: 'BWT Alpine F1 Team',
    name: 'BWT Alpine F1 Team',
    color: '#0093cc',
    accentColor: '#ff91c8',
    country: 'FR',
    constructor: 'ALP',
    driverIds: ['drv-alp-01', 'drv-alp-02'],
    garageLevels: { power: 4, downforceCoefficient: 5, brakeForceMax: 5 },
    car: {
      mass: 774,
      power: 546_000,
      dragCoefficient: 0.72,
      downforceCoefficient: 2.73,
    },
  },

  // ==========================================
  // CADILLAC
  // ==========================================
  {
    id: 'Cadillac Formula 1 Team',
    name: 'Cadillac Formula 1 Team',
    color: '#c5a45b',
    accentColor: '#f0d99c',
    country: 'USA',
    constructor: 'CAD',
    driverIds: ['drv-cad-01', 'drv-cad-02'],
    garageLevels: { power: 3, downforceCoefficient: 4, brakeForceMax: 4 },
    car: {
      mass: 778,
      power: 542_000,
      dragCoefficient: 0.75,
      downforceCoefficient: 2.65,
    },
  },
];

// ==========================================
// EXPORT TEAMS
// ==========================================

export const TEAMS: Team[] = TEAM_SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  color: seed.color,
  accentColor: seed.accentColor,
  country: seed.country,
  constructor: seed.constructor,
  driverIds: seed.driverIds,
  garageLevels: seed.garageLevels,
  car: {
    ...DEFAULT_CAR_SPEC,
    ...seed.car,
  },
}));

// ==========================================
// HELPERS
// ==========================================

export function getTeamById(id: string): Team | undefined {
  return TEAMS.find((t) => t.id === id);
}

export function getTeamByConstructor(
  constructor: string
): Team | undefined {
  return TEAMS.find((t) => t.constructor === constructor);
}

export function getTeamByDriverId(
  driverId: string
): Team | undefined {
  return TEAMS.find((t) => t.driverIds.includes(driverId));
}
