/**
 * Zmiana hasła konta z linii poleceń (na serwerze):
 *   npx tsx server/setPassword.ts <login> <nowe-haslo>
 * Używa tej samej bazy co serwer (DATA_DIR). Zamyka aktywne sesje konta.
 * Uwaga: hasło zostaje w historii powłoki — po zmianie wyczyść `history` albo użyj `HISTFILE=` przed poleceniem.
 */

import { join, resolve } from 'node:path';
import { getPasswordHash, openDb } from './db';
import { hashPassword } from './auth';

const [login, password] = process.argv.slice(2);
if (!login || !password || password.length < 8) {
  console.error('Użycie: npx tsx server/setPassword.ts <login> <hasło, min. 8 znaków>');
  process.exit(1);
}

const DATA_DIR = resolve(process.env.DATA_DIR ?? join(import.meta.dirname, 'data'));
const db = openDb(join(DATA_DIR, 'game.db'));

if (getPasswordHash(db, login) === undefined) {
  console.error(`Nie ma konta: ${login}`);
  process.exit(1);
}

const hash = await hashPassword(password);
db.prepare('UPDATE users SET password_hash = ? WHERE login = ?').run(hash, login);
db.prepare('DELETE FROM sessions WHERE login = ?').run(login);
console.log(`Hasło zmienione dla ${login}. Aktywne sesje konta zamknięte.`);
