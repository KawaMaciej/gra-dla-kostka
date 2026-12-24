import type { Team } from '../teams/Team';
import type { CarSpecification } from '../teams/CarSpecification';
import { DEFAULT_CAR_SPEC } from '../teams/CarSpecification';

/**
 * 10 fikcyjnych zespołów + 20 kierowców.
 *
 * Kolory są dobrane tak, aby na ciemnym tle Canvas 2D każdy był rozróżnialny.
 * Numery kierowców są unikalne (1–99).
 */

interface TeamSeed {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  country: string;
  constructor: string;
  driverIds: [string, string];
  car: Partial<CarSpecification>;
}

const TEAM_SEEDS: TeamSeed[] = [
  {
    id: 'team-aurora',
    name: 'Aurora Racing',
    color: '#e63946',
    accentColor: '#f4a8a8',
    country: 'GB',
    constructor: 'AUR',
    driverIds: ['drv-aur-01', 'drv-aur-02'],
    car: { mass: 795, power: 525_000, dragCoefficient: 0.72, downforceCoefficient: 2.5 },
  },
  {
    id: 'team-meridian',
    name: 'Meridian GP',
    color: '#2a9d8f',
    accentColor: '#8fd4cb',
    country: 'DE',
    constructor: 'MER',
    driverIds: ['drv-mer-01', 'drv-mer-02'],
    car: { mass: 800, power: 520_000, dragCoefficient: 0.78, downforceCoefficient: 2.3 },
  },
  {
    id: 'team-vortex',
    name: 'Vortex Motorsport',
    color: '#f4a261',
    accentColor: '#f7c59f',
    country: 'IT',
    constructor: 'VOX',
    driverIds: ['drv-vor-01', 'drv-vor-02'],
    car: { mass: 792, power: 530_000, dragCoefficient: 0.7, downforceCoefficient: 2.6 },
  },
  {
    id: 'team-obsidian',
    name: 'Obsidian Works',
    color: '#264653',
    accentColor: '#6c8a96',
    country: 'FR',
    constructor: 'OBS',
    driverIds: ['drv-obs-01', 'drv-obs-02'],
    car: { mass: 805, power: 515_000, dragCoefficient: 0.8, downforceCoefficient: 2.2 },
  },
  {
    id: 'team-halcyon',
    name: 'Halcyon Dynamics',
    color: '#8ecae6',
    accentColor: '#cfe6f2',
    country: 'JP',
    constructor: 'HAL',
    driverIds: ['drv-hal-01', 'drv-hal-02'],
    car: { mass: 798, power: 522_000, dragCoefficient: 0.74, downforceCoefficient: 2.4 },
  },
  {
    id: 'team-kestrel',
    name: 'Kestrel Performance',
    color: '#e9c46a',
    accentColor: '#f2d99a',
    country: 'NL',
    constructor: 'KES',
    driverIds: ['drv-kes-01', 'drv-kes-02'],
    car: { mass: 797, power: 524_000, dragCoefficient: 0.73, downforceCoefficient: 2.45 },
  },
  {
    id: 'team-lycaena',
    name: 'Lycaena Grand Prix',
    color: '#9b5de5',
    accentColor: '#c4a3f2',
    country: 'ES',
    constructor: 'LYC',
    driverIds: ['drv-lyc-01', 'drv-lyc-02'],
    car: { mass: 802, power: 518_000, dragCoefficient: 0.76, downforceCoefficient: 2.35 },
  },
  {
    id: 'team-terra',
    name: 'Terra Nova Racing',
    color: '#f15bb5',
    accentColor: '#f5a3d0',
    country: 'ZA',
    constructor: 'TER',
    driverIds: ['drv-ter-01', 'drv-ter-02'],
    car: { mass: 799, power: 521_000, dragCoefficient: 0.75, downforceCoefficient: 2.4 },
  },
  {
    id: 'team-onyx',
    name: 'Onyx Circuit',
    color: '#00bbf9',
    accentColor: '#7ad6f7',
    country: 'USA',
    constructor: 'ONX',
    driverIds: ['drv-onx-01', 'drv-onx-02'],
    car: { mass: 801, power: 519_000, dragCoefficient: 0.77, downforceCoefficient: 2.3 },
  },
  {
    id: 'team-crimson',
    name: 'Crimson Arrow',
    color: '#00f5d4',
    accentColor: '#7ff5e0',
    country: 'AU',
    constructor: 'CRI',
    driverIds: ['drv-cri-01', 'drv-cri-02'],
    car: { mass: 796, power: 526_000, dragCoefficient: 0.71, downforceCoefficient: 2.55 },
  },
];

export const TEAMS: Team[] = TEAM_SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  color: seed.color,
  accentColor: seed.accentColor,
  country: seed.country,
  constructor: seed.constructor,
  driverIds: seed.driverIds,
  car: { ...DEFAULT_CAR_SPEC, ...seed.car },
}));

export function getTeamById(id: string): Team | undefined {
  return TEAMS.find((t) => t.id === id);
}