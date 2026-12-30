
import type { Driver } from '../drivers/Driver';
import type { DriverAttributes } from '../drivers/DriverAttributes';
import { normalizeAttributes } from '../drivers/DriverAttributes';

/**
 * Oficjalna stawka F1 2026.
 * 22 kierowców — 11 zespołów.
 *
 * Atrybuty:
 * pace, consistency, braking, cornering,
 * overtaking, defending, reaction: 0..100
 * riskTolerance, wetWeatherSkill: 0..1
 *
 * Oceny umiejętności są szacunkami do symulacji,
 * nie oficjalnymi statystykami FIA.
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
  // ==========================================
  // MCLAREN
  // ==========================================
  {
    id: 'drv-mcl-01',
    firstName: 'Lando',
    lastName: 'Norris',
    number: 4,
    abbrev: 'NOR',
    teamId: 'McLaren',
    country: 'GBR',
    age: 27,
    attributes: {
      pace: 91,
      consistency: 94,
      braking: 88,
      cornering: 87,
      overtaking: 91,
      defending: 87,
      reaction: 91,
      riskTolerance: 0.5,
      wetWeatherSkill: 0.3,
    },
  },
  {
    id: 'drv-mcl-02',
    firstName: 'Oscar',
    lastName: 'Piastri',
    number: 81,
    abbrev: 'PIA',
    teamId: 'McLaren',
    country: 'AUS',
    age: 25,
    attributes: {
      pace: 86,
      consistency: 96,
      braking: 85,
      cornering: 93,
      overtaking: 86,
      defending: 84,
      reaction: 89,
      riskTolerance: 0.3,
      wetWeatherSkill: 0.4,
    },
  },

  // ==========================================
  // MERCEDES
  // ==========================================
  {
    id: 'drv-mer-01',
    firstName: 'George',
    lastName: 'Russell',
    number: 63,
    abbrev: 'RUS',
    teamId: 'Mercedes-AMG Petronas F1 Team',
    country: 'GBR',
    age: 28,
    attributes: {
      pace: 86,
      consistency: 84,
      braking: 83,
      cornering: 88,
      overtaking: 88,
      defending: 85,
      reaction: 85,
      riskTolerance: 0.6,
      wetWeatherSkill: 0.6,
    },
  },
  {
    id: 'drv-mer-02',
    firstName: 'Kimi',
    lastName: 'Antonelli',
    number: 12,
    abbrev: 'ANT',
    teamId: 'Mercedes-AMG Petronas F1 Team',
    country: 'ITA',
    age: 20,
    attributes: {
      pace: 89,
      consistency: 85,
      braking: 85,
      cornering: 86,
      overtaking: 90,
      defending: 86,
      reaction: 83,
      riskTolerance: 0.6,
      wetWeatherSkill: 0.4,
    },
  },

  // ==========================================
  // RED BULL RACING
  // ==========================================
  {
    id: 'drv-red-01',
    firstName: 'Max',
    lastName: 'Verstappen',
    number: 3,
    abbrev: 'VER',
    teamId: 'Oracle Red Bull Racing',
    country: 'NLD',
    age: 29,
    attributes: {
      pace: 95,
      consistency: 91,
      braking: 99,
      cornering: 93,
      overtaking: 97,
      defending: 98,
      reaction: 86,
      riskTolerance: 0.8,
      wetWeatherSkill: 0.9,
    },
  },
  {
    id: 'drv-red-02',
    firstName: 'Isack',
    lastName: 'Hadjar',
    number: 6,
    abbrev: 'HAD',
    teamId: 'Oracle Red Bull Racing',
    country: 'FRA',
    age: 22,
    attributes: {
      pace: 84,
      consistency: 83,
      braking: 83,
      cornering: 86,
      overtaking: 86,
      defending: 85,
      reaction: 88,
      riskTolerance: 0.8,
      wetWeatherSkill: 0.6,
    },
  },

  // ==========================================
  // FERRARI
  // ==========================================
  {
    id: 'drv-fer-01',
    firstName: 'Charles',
    lastName: 'Leclerc',
    number: 16,
    abbrev: 'LEC',
    teamId: 'Ferrari',
    country: 'MCO',
    age: 29,
    attributes: {
      pace: 90,
      consistency: 87,
      braking: 81,
      cornering: 90,
      overtaking: 89,
      defending: 92,
      reaction: 95,
      riskTolerance: 0.8,
      wetWeatherSkill: 0.5,
    },
  },
  {
    id: 'drv-fer-02',
    firstName: 'Lewis',
    lastName: 'Hamilton',
    number: 44,
    abbrev: 'HAM',
    teamId: 'Ferrari',
    country: 'GBR',
    age: 41,
    attributes: {
      pace: 90,
      consistency: 95,
      braking: 91,
      cornering: 89,
      overtaking: 90,
      defending: 89,
      reaction: 88,
      riskTolerance: 0.6,
      wetWeatherSkill: 0.9,
    },
  },

  // ==========================================
  // WILLIAMS
  // ==========================================
  {
    id: 'drv-wil-01',
    firstName: 'Alexander',
    lastName: 'Albon',
    number: 23,
    abbrev: 'ALB',
    teamId: 'Atlassian Williams Racing',
    country: 'THA',
    age: 30,
    attributes: {
      pace: 81,
      consistency: 80,
      braking: 78,
      cornering: 83,
      overtaking: 81,
      defending: 79,
      reaction: 86,
      riskTolerance: 0.6,
      wetWeatherSkill: 0.6,
    },
  },
  {
    id: 'drv-wil-02',
    firstName: 'Carlos',
    lastName: 'Sainz',
    number: 55,
    abbrev: 'SAI',
    teamId: 'Atlassian Williams Racing',
    country: 'ESP',
    age: 32,
    attributes: {
      pace: 87,
      consistency: 87,
      braking: 88,
      cornering: 86,
      overtaking: 89,
      defending: 87,
      reaction: 89,
      riskTolerance: 0.6,
      wetWeatherSkill: 0.8,
    },
  },

  // ==========================================
  // RACING BULLS
  // ==========================================
  {
    id: 'drv-rb-01',
    firstName: 'Liam',
    lastName: 'Lawson',
    number: 30,
    abbrev: 'LAW',
    teamId: 'Visa Cash App Racing Bulls',
    country: 'NZL',
    age: 24,
    attributes: {
      pace: 85,
      consistency: 86,
      braking: 83,
      cornering: 84,
      overtaking: 85,
      defending: 86,
      reaction: 83,
      riskTolerance: 0.7,
      wetWeatherSkill: 0.7,
    },
  },
  {
    id: 'drv-rb-02',
    firstName: 'Arvid',
    lastName: 'Lindblad',
    number: 41,
    abbrev: 'LIN',
    teamId: 'Visa Cash App Racing Bulls',
    country: 'GBR',
    age: 19,
    attributes: {
      pace: 83,
      consistency: 81,
      braking: 85,
      cornering: 84,
      overtaking: 85,
      defending: 83,
      reaction: 84,
      riskTolerance: 0.8,
      wetWeatherSkill: 0.5,
    },
  },

  // ==========================================
  // ASTON MARTIN
  // ==========================================
  {
    id: 'drv-ast-01',
    firstName: 'Fernando',
    lastName: 'Alonso',
    number: 14,
    abbrev: 'ALO',
    teamId: 'Aston Martin Aramco F1 Team',
    country: 'ESP',
    age: 45,
    attributes: {
      pace: 90,
      consistency: 93,
      braking: 86,
      cornering: 88,
      overtaking: 96,
      defending: 91,
      reaction: 91,
      riskTolerance: 0.7,
      wetWeatherSkill: 0.8,
    },
  },
  {
    id: 'drv-ast-02',
    firstName: 'Lance',
    lastName: 'Stroll',
    number: 18,
    abbrev: 'STR',
    teamId: 'Aston Martin Aramco F1 Team',
    country: 'CAN',
    age: 28,
    attributes: {
      pace: 79,
      consistency: 75,
      braking: 80,
      cornering: 81,
      overtaking: 85,
      defending: 83,
      reaction: 83,
      riskTolerance: 0.8,
      wetWeatherSkill: 0.9,
    },
  },

  // ==========================================
  // HAAS
  // ==========================================
  {
    id: 'drv-haa-01',
    firstName: 'Rafael',
    lastName: 'Camara',
    number: 50,
    abbrev: 'CAM',
    teamId: 'TGR Haas F1 Team',
    country: 'BRA',
    age: 22,
    attributes: {
      pace: 79,
      consistency: 82,
      braking: 83,
      cornering: 81,
      overtaking: 84,
      defending: 80,
      reaction: 82,
      riskTolerance: 0.7,
      wetWeatherSkill: 0.5,
    },
  },
  {
    id: 'drv-haa-02',
    firstName: 'Oliver',
    lastName: 'Bearman',
    number: 87,
    abbrev: 'BEA',
    teamId: 'TGR Haas F1 Team',
    country: 'GBR',
    age: 21,
    attributes: {
      pace: 84,
      consistency: 82,
      braking: 80,
      cornering: 84,
      overtaking: 85,
      defending: 86,
      reaction: 88,
      riskTolerance: 0.7,
      wetWeatherSkill: 0.6,
    },
  },

  // ==========================================
  // AUDI
  // ==========================================
  {
    id: 'drv-aud-01',
    firstName: 'Nico',
    lastName: 'Hulkenberg',
    number: 27,
    abbrev: 'HUL',
    teamId: 'Audi Revolut F1 Team',
    country: 'GER',
    age: 39,
    attributes: {
      pace: 84,
      consistency: 86,
      braking: 82,
      cornering: 85,
      overtaking: 84,
      defending: 89,
      reaction: 85,
      riskTolerance: 0.5,
      wetWeatherSkill: 0.8,
    },
  },
  {
    id: 'drv-aud-02',
    firstName: 'Gabriel',
    lastName: 'Bortoleto',
    number: 5,
    abbrev: 'BOR',
    teamId: 'Audi Revolut F1 Team',
    country: 'BRA',
    age: 22,
    attributes: {
      pace: 83,
      consistency: 84,
      braking: 84,
      cornering: 83,
      overtaking: 86,
      defending: 83,
      reaction: 85,
      riskTolerance: 0.7,
      wetWeatherSkill: 0.5,
    },
  },

  // ==========================================
  // ALPINE
  // ==========================================
  {
    id: 'drv-alp-01',
    firstName: 'Pierre',
    lastName: 'Gasly',
    number: 10,
    abbrev: 'GAS',
    teamId: 'BWT Alpine F1 Team',
    country: 'FRA',
    age: 30,
    attributes: {
      pace: 87,
      consistency: 85,
      braking: 83,
      cornering: 85,
      overtaking: 86,
      defending: 84,
      reaction: 85,
      riskTolerance: 0.6,
      wetWeatherSkill: 0.7,
    },
  },
  {
    id: 'drv-alp-02',
    firstName: 'Franco',
    lastName: 'Colapinto',
    number: 43,
    abbrev: 'COL',
    teamId: 'BWT Alpine F1 Team',
    country: 'ARG',
    age: 23,
    attributes: {
      pace: 82,
      consistency: 81,
      braking: 83,
      cornering: 84,
      overtaking: 85,
      defending: 83,
      reaction: 86,
      riskTolerance: 0.7,
      wetWeatherSkill: 0.6,
    },
  },

  // ==========================================
  // CADILLAC
  // ==========================================
  {
    id: 'drv-cad-01',
    firstName: 'Sergio',
    lastName: 'Perez',
    number: 11,
    abbrev: 'PER',
    teamId: 'Cadillac Formula 1 Team',
    country: 'MEX',
    age: 36,
    attributes: {
      pace: 86,
      consistency: 87,
      braking: 85,
      cornering: 85,
      overtaking: 86,
      defending: 85,
      reaction: 84,
      riskTolerance: 0.5,
      wetWeatherSkill: 0.7,
    },
  },
  {
    id: 'drv-cad-02',
    firstName: 'Valtteri',
    lastName: 'Bottas',
    number: 77,
    abbrev: 'BOT',
    teamId: 'Cadillac Formula 1 Team',
    country: 'FIN',
    age: 37,
    attributes: {
      pace: 78,
      consistency: 84,
      braking: 79,
      cornering: 82,
      overtaking: 81,
      defending: 82,
      reaction: 88,
      riskTolerance: 0.5,
      wetWeatherSkill: 0.5,
    },
  },
];

// ==========================================
// EXPORT
// ==========================================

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
