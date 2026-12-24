import type { Driver } from '../drivers/Driver';
import type { DriverAttributes } from '../drivers/DriverAttributes';
import { normalizeAttributes } from '../drivers/DriverAttributes';

/**
 * 20 kierowców — 2 na zespół.
 *
 * Atrybuty są w skali 0..100 (pace, consistency, braking, cornering,
 * overtaking, defending, reaction) oraz 0..1 (riskTolerance, wetWeatherSkill).
 */

interface DriverSeed {
  id: string;
  firstName: string;
  lastName: string;
  number: number;
  abbrev: string;
  teamId: string;
  country: string;
  age: number;
  attributes: Partial<DriverAttributes>;
}

const DRIVER_SEEDS: DriverSeed[] = [
  // Aurora Racing
  {
    id: 'drv-aur-01',
    firstName: 'Lukas',
    lastName: 'Brandt',
    number: 7,
    abbrev: 'BRA',
    teamId: 'team-aurora',
    country: 'DE',
    age: 28,
    attributes: { pace: 88, consistency: 84, braking: 86, cornering: 85, overtaking: 82, defending: 80, reaction: 87, riskTolerance: 0.6, wetWeatherSkill: 0.7 },
  },
  {
    id: 'drv-aur-02',
    firstName: 'Mateo',
    lastName: 'Vega',
    number: 12,
    abbrev: 'VEG',
    teamId: 'team-aurora',
    country: 'ES',
    age: 24,
    attributes: { pace: 82, consistency: 78, braking: 80, cornering: 81, overtaking: 84, defending: 76, reaction: 83, riskTolerance: 0.7, wetWeatherSkill: 0.6 },
  },
  // Meridian GP
  {
    id: 'drv-mer-01',
    firstName: 'Soren',
    lastName: 'Lindqvist',
    number: 21,
    abbrev: 'LIN',
    teamId: 'team-meridian',
    country: 'SE',
    age: 31,
    attributes: { pace: 85, consistency: 88, braking: 84, cornering: 83, overtaking: 78, defending: 82, reaction: 80, riskTolerance: 0.5, wetWeatherSkill: 0.8 },
  },
  {
    id: 'drv-mer-02',
    firstName: 'Adrien',
    lastName: 'Petit',
    number: 27,
    abbrev: 'PET',
    teamId: 'team-meridian',
    country: 'FR',
    age: 26,
    attributes: { pace: 79, consistency: 76, braking: 78, cornering: 80, overtaking: 81, defending: 74, reaction: 79, riskTolerance: 0.6, wetWeatherSkill: 0.5 },
  },
  // Vortex Motorsport
  {
    id: 'drv-vor-01',
    firstName: 'Dario',
    lastName: 'Moretti',
    number: 33,
    abbrev: 'MOR',
    teamId: 'team-vortex',
    country: 'IT',
    age: 29,
    attributes: { pace: 86, consistency: 82, braking: 85, cornering: 84, overtaking: 83, defending: 81, reaction: 84, riskTolerance: 0.65, wetWeatherSkill: 0.7 },
  },
  {
    id: 'drv-vor-02',
    firstName: 'Emil',
    lastName: 'Halvorsen',
    number: 38,
    abbrev: 'HAL',
    teamId: 'team-vortex',
    country: 'NO',
    age: 23,
    attributes: { pace: 80, consistency: 77, braking: 79, cornering: 81, overtaking: 82, defending: 75, reaction: 81, riskTolerance: 0.7, wetWeatherSkill: 0.6 },
  },
  // Obsidian Works
  {
    id: 'drv-obs-01',
    firstName: 'Romain',
    lastName: 'Dubois',
    number: 44,
    abbrev: 'DUB',
    teamId: 'team-obsidian',
    country: 'FR',
    age: 30,
    attributes: { pace: 84, consistency: 86, braking: 82, cornering: 83, overtaking: 79, defending: 84, reaction: 82, riskTolerance: 0.55, wetWeatherSkill: 0.75 },
  },
  {
    id: 'drv-obs-02',
    firstName: 'Jonas',
    lastName: 'Falk',
    number: 49,
    abbrev: 'FAL',
    teamId: 'team-obsidian',
    country: 'DE',
    age: 25,
    attributes: { pace: 78, consistency: 75, braking: 77, cornering: 79, overtaking: 80, defending: 73, reaction: 78, riskTolerance: 0.6, wetWeatherSkill: 0.5 },
  },
  // Halcyon Dynamics
  {
    id: 'drv-hal-01',
    firstName: 'Kenji',
    lastName: 'Tanaka',
    number: 55,
    abbrev: 'TAN',
    teamId: 'team-halcyon',
    country: 'JP',
    age: 27,
    attributes: { pace: 87, consistency: 85, braking: 84, cornering: 86, overtaking: 81, defending: 82, reaction: 85, riskTolerance: 0.6, wetWeatherSkill: 0.8 },
  },
  {
    id: 'drv-hal-02',
    firstName: 'Haruto',
    lastName: 'Sato',
    number: 59,
    abbrev: 'SAT',
    teamId: 'team-halcyon',
    country: 'JP',
    age: 22,
    attributes: { pace: 79, consistency: 76, braking: 78, cornering: 80, overtaking: 82, defending: 74, reaction: 80, riskTolerance: 0.7, wetWeatherSkill: 0.6 },
  },
  // Kestrel Performance
  {
    id: 'drv-kes-01',
    firstName: 'Daan',
    lastName: 'Vermeer',
    number: 63,
    abbrev: 'VER',
    teamId: 'team-kestrel',
    country: 'NL',
    age: 28,
    attributes: { pace: 85, consistency: 83, braking: 84, cornering: 85, overtaking: 83, defending: 80, reaction: 84, riskTolerance: 0.6, wetWeatherSkill: 0.7 },
  },
  {
    id: 'drv-kes-02',
    firstName: 'Sven',
    lastName: 'Kool',
    number: 67,
    abbrev: 'KOO',
    teamId: 'team-kestrel',
    country: 'NL',
    age: 24,
    attributes: { pace: 80, consistency: 77, braking: 79, cornering: 81, overtaking: 82, defending: 75, reaction: 81, riskTolerance: 0.65, wetWeatherSkill: 0.55 },
  },
  // Lycaena Grand Prix
  {
    id: 'drv-lyc-01',
    firstName: 'Pablo',
    lastName: 'Ortega',
    number: 71,
    abbrev: 'ORT',
    teamId: 'team-lycaena',
    country: 'ES',
    age: 30,
    attributes: { pace: 84, consistency: 86, braking: 83, cornering: 84, overtaking: 80, defending: 83, reaction: 82, riskTolerance: 0.55, wetWeatherSkill: 0.7 },
  },
  {
    id: 'drv-lyc-02',
    firstName: 'Iker',
    lastName: 'Ramos',
    number: 75,
    abbrev: 'RAM',
    teamId: 'team-lycaena',
    country: 'ES',
    age: 25,
    attributes: { pace: 78, consistency: 75, braking: 77, cornering: 79, overtaking: 81, defending: 73, reaction: 79, riskTolerance: 0.6, wetWeatherSkill: 0.5 },
  },
  // Terra Nova Racing
  {
    id: 'drv-ter-01',
    firstName: 'Werner',
    lastName: 'Botha',
    number: 81,
    abbrev: 'BOT',
    teamId: 'team-terra',
    country: 'ZA',
    age: 29,
    attributes: { pace: 86, consistency: 84, braking: 85, cornering: 84, overtaking: 82, defending: 81, reaction: 83, riskTolerance: 0.6, wetWeatherSkill: 0.7 },
  },
  {
    id: 'drv-ter-02',
    firstName: 'Kobus',
    lastName: 'De Wet',
    number: 85,
    abbrev: 'DEW',
    teamId: 'team-terra',
    country: 'ZA',
    age: 23,
    attributes: { pace: 80, consistency: 77, braking: 79, cornering: 81, overtaking: 82, defending: 75, reaction: 80, riskTolerance: 0.7, wetWeatherSkill: 0.6 },
  },
  // Onyx Circuit
  {
    id: 'drv-onx-01',
    firstName: 'Cole',
    lastName: 'Hartley',
    number: 91,
    abbrev: 'HAR',
    teamId: 'team-onyx',
    country: 'USA',
    age: 27,
    attributes: { pace: 85, consistency: 83, braking: 84, cornering: 85, overtaking: 83, defending: 80, reaction: 84, riskTolerance: 0.6, wetWeatherSkill: 0.7 },
  },
  {
    id: 'drv-onx-02',
    firstName: 'Mason',
    lastName: 'Reed',
    number: 95,
    abbrev: 'REE',
    teamId: 'team-onyx',
    country: 'USA',
    age: 24,
    attributes: { pace: 79, consistency: 76, braking: 78, cornering: 80, overtaking: 82, defending: 74, reaction: 80, riskTolerance: 0.65, wetWeatherSkill: 0.55 },
  },
  // Crimson Arrow
  {
    id: 'drv-cri-01',
    firstName: 'Liam',
    lastName: 'Cross',
    number: 3,
    abbrev: 'CRO',
    teamId: 'team-crimson',
    country: 'AU',
    age: 28,
    attributes: { pace: 87, consistency: 85, braking: 84, cornering: 86, overtaking: 81, defending: 82, reaction: 85, riskTolerance: 0.6, wetWeatherSkill: 0.8 },
  },
  {
    id: 'drv-cri-02',
    firstName: 'Jarred',
    lastName: 'Hale',
    number: 9,
    abbrev: 'HAL',
    teamId: 'team-crimson',
    country: 'AU',
    age: 22,
    attributes: { pace: 80, consistency: 77, braking: 79, cornering: 81, overtaking: 82, defending: 75, reaction: 81, riskTolerance: 0.7, wetWeatherSkill: 0.6 },
  },
];

export const DRIVERS: Driver[] = DRIVER_SEEDS.map((seed) => ({
  id: seed.id,
  firstName: seed.firstName,
  lastName: seed.lastName,
  number: seed.number,
  abbrev: seed.abbrev,
  teamId: seed.teamId,
  country: seed.country,
  age: seed.age,
  attributes: normalizeAttributes(seed.attributes),
}));

export function getDriverById(id: string): Driver | undefined {
  return DRIVERS.find((d) => d.id === id);
}

export function getDriversByTeam(teamId: string): Driver[] {
  return DRIVERS.filter((d) => d.teamId === teamId);
}