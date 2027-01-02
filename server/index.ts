/**
 * Serwer gry: HTTP (API + zbudowany klient z dist/).
 * Kolejny krok (2B): WebSocket ze snapshotami wyścigu na tym samym porcie.
 *
 * Zmienne środowiskowe:
 *   PORT            (domyślnie 8000)
 *   HOST            (domyślnie 127.0.0.1 — Tailscale Funnel łączy się lokalnie)
 *   DATA_DIR        (domyślnie server/data)
 *   DIST_DIR        (domyślnie dist)
 *   COOKIE_SECURE   (domyślnie 1; ustaw 0 tylko przy testach po zwykłym http)
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import usersConfig from '../src/config/users.json';
import {
  countUsers,
  deleteSession,
  findSession,
  getPasswordHash,
  insertSession,
  insertUser,
  openDb,
  type Db,
} from './db';
import { DUMMY_HASH_PROMISE, hashPassword, hashToken, newSessionToken, verifyPassword } from './auth';
import { isKnownDriver, validateLevels } from './garageRules';
import {
  FinanceError,
  changeLevels,
  ensureFinance,
  financeView,
  raceOverrides,
  recordRound,
  resetLevels,
  storedLevelsView,
} from './finance';
import { RaceHub } from './raceHub';
import {
  createSeason,
  getAssignment,
  latestSeason,
  listRounds,
  listUsers,
  replaceAssignments,
  setAssignment,
  setSeasonStatus,
} from './db';
import { DRIVERS } from '../src/data/drivers';
import { TEAMS } from '../src/data/teams';
import { buildSeasonView } from './season';
import { RACE_SPEEDS, type ClientMessage } from './protocol';
import { loadTrackSources } from './tracks';

// ---------- konfiguracja ----------

const PORT = Number(process.env.PORT ?? 8000);
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(import.meta.dirname, 'data'));
const DIST_DIR = resolve(process.env.DIST_DIR ?? 'dist');
const COOKIE_SECURE = (process.env.COOKIE_SECURE ?? '1') !== '0';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 8 * 1024;

const db: Db = openDb(join(DATA_DIR, 'game.db'));
ensureFinance(db);

// ---------- limity prób (w pamięci, okno czasowe) ----------

class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** true = próba dozwolona. */
  take(key: string): boolean {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    h.count++;
    return h.count <= this.max;
  }
}

// Funnel łączy się lokalnie, więc limit per IP byłby wspólny dla wszystkich — limitujemy per login i globalnie.
const loginPerAccount = new RateLimiter(10, 15 * 60 * 1000);
const loginGlobal = new RateLimiter(300, 15 * 60 * 1000);
const garageWrites = new RateLimiter(60, 60 * 1000);

/** Login, który może uruchamiać wyścigi (placeholder: pierwsze konto z listy). */
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'gracz1';
/** Jeden hub = jeden wyścig naraz; worker działa w osobnym wątku. */
const TRACK_IDS = loadTrackSources().map((t) => t.id);
const hub = new RaceHub(join(import.meta.dirname, 'raceWorker.ts'), ['--import', 'tsx'], (ctx, result) => {
  recordRound(db, ctx, result);
  const season = latestSeason(db);
  if (season && season.id === ctx.seasonId && ctx.round >= season.calendar.length) {
    setSeasonStatus(db, ctx.seasonId, 'finished');
    console.log(`[sezon] ${season.name} zakończony.`);
  }
});

// ---------- pomocnicze HTTP ----------

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function securityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
}

function requireJsonContent(req: IncomingMessage): void {
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('application/json')) throw new HttpError(415, 'Wymagany Content-Type: application/json');
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, rejectBody) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        rejectBody(new HttpError(413, 'Żądanie jest za duże.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolveBody(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined);
      } catch {
        rejectBody(new HttpError(400, 'Nieprawidłowy JSON.'));
      }
    });
    req.on('error', rejectBody);
  });
}

function readCookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

function sessionCookie(token: string, maxAgeS: number): string {
  return `sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeS}${COOKIE_SECURE ? '; Secure' : ''}`;
}

/** Login z sesji albo 401. */
function requireLogin(req: IncomingMessage): string {
  const token = readCookie(req, 'sid');
  if (!token) throw new HttpError(401, 'Zaloguj się.');
  const login = findSession(db, hashToken(token));
  if (!login) throw new HttpError(401, 'Sesja wygasła. Zaloguj się ponownie.');
  return login;
}

// ---------- API ----------

async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  requireJsonContent(req);
  const body = (await readJsonBody(req)) as { login?: unknown; password?: unknown } | undefined;
  const login = typeof body?.login === 'string' ? body.login.trim().slice(0, 64) : '';
  const password = typeof body?.password === 'string' ? body.password.slice(0, 256) : '';
  if (!login || !password) throw new HttpError(400, 'Podaj login i hasło.');

  if (!loginGlobal.take('global') || !loginPerAccount.take(login.toLowerCase())) {
    throw new HttpError(429, 'Zbyt wiele prób logowania. Spróbuj za kilka minut.');
  }

  const stored = getPasswordHash(db, login);
  // Zawsze liczymy scrypt, także dla nieistniejącego konta (wyrównanie czasu).
  let ok = false;
  if (stored) {
    ok = await verifyPassword(password, stored);
  } else {
    await verifyPassword(password, await DUMMY_HASH_PROMISE);
  }
  if (!ok) throw new HttpError(401, 'Nieprawidłowy login lub hasło.');

  const { token, hash } = newSessionToken();
  insertSession(db, hash, login, Date.now() + SESSION_TTL_MS);
  sendJson(res, 200, { login }, { 'Set-Cookie': sessionCookie(token, SESSION_TTL_MS / 1000) });
}

function handleLogout(req: IncomingMessage, res: ServerResponse): void {
  const token = readCookie(req, 'sid');
  if (token) deleteSession(db, hashToken(token));
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
}

/** Błędy ekonomii (np. za mało środków) wracają jako 400 z czytelnym komunikatem. */
function runFinance<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof FinanceError) throw new HttpError(400, err.message);
    throw err;
  }
}

/** Gracz edytuje tylko bolidy swojego zespołu; admin — wszystkie. */
function assertCanEdit(login: string, driverId: string): void {
  if (login === ADMIN_LOGIN) return;
  const mine = getAssignment(db, login);
  if (!mine) throw new HttpError(403, 'Nie masz przypisanego zespołu — poproś administratora.');
  const driver = DRIVERS.find((d) => d.id === driverId);
  if (driver?.teamId !== mine) throw new HttpError(403, 'Ten bolid należy do innego zespołu.');
}

const ASSIGN_RE = /^\/api\/admin\/assignments\/([^/]{1,64})$/;
const DRIVER_ID_RE = /^\/api\/garage\/([A-Za-z0-9_-]{1,64})$/;

async function route(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (path === '/api/login' && method === 'POST') return handleLogin(req, res);
  if (path === '/api/logout' && method === 'POST') return handleLogout(req, res);

  if (path === '/api/me' && method === 'GET') {
    const login = requireLogin(req);
    return sendJson(res, 200, { login, admin: login === ADMIN_LOGIN, teamId: getAssignment(db, login) ?? null });
  }

  if (path === '/api/garage' && method === 'GET') {
    requireLogin(req);
    return sendJson(res, 200, { levels: storedLevelsView(db), finance: financeView(db) });
  }

  const m = DRIVER_ID_RE.exec(path);
  if (m) {
    const driverId = m[1] ?? '';
    const login = requireLogin(req);
    if (!isKnownDriver(driverId)) throw new HttpError(404, 'Nieznany kierowca.');
    assertCanEdit(login, driverId);

    if (method === 'PUT') {
      requireJsonContent(req);
      if (!garageWrites.take(login)) throw new HttpError(429, 'Zbyt wiele zmian. Poczekaj chwilę.');
      const checked = validateLevels(await readJsonBody(req));
      if (!checked.ok) throw new HttpError(400, checked.error);
      const result = runFinance(() => changeLevels(db, login, driverId, checked.value));
      return sendJson(res, 200, { driverId, ...result });
    }

    if (method === 'DELETE') {
      if (!garageWrites.take(login)) throw new HttpError(429, 'Zbyt wiele zmian. Poczekaj chwilę.');
      const result = runFinance(() => resetLevels(db, login, driverId));
      return sendJson(res, 200, { driverId, reset: true, ...result });
    }
  }

  if (path === '/api/race' && method === 'GET') {
    requireLogin(req);
    return sendJson(res, 200, {
      status: hub.status,
      raceId: hub.raceId,
      trackId: hub.trackId,
      startedBy: hub.startedBy,
      snap: hub.last,
      result: hub.result,
      clients: hub.clientCount(),
      speed: hub.speed,
      season: hub.season,
    });
  }

  if (path === '/api/admin/race/start' && method === 'POST') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator może uruchomić wyścig.');
    requireJsonContent(req);
    const body = (await readJsonBody(req)) as { trackId?: unknown } | undefined;
    const known = TRACK_IDS;
    const trackId = typeof body?.trackId === 'string' ? body.trackId : known[0];
    if (!trackId || !known.includes(trackId)) throw new HttpError(400, 'Nieznany tor.');
    if (hub.status === 'running') throw new HttpError(409, 'Wyścig już trwa.');
    const seed = randomBytes(4).readUInt32LE(0) || 1;
    const raceId = hub.start({ by: login, trackId, seed, speed: 1, overrides: raceOverrides(db), season: null });
    return sendJson(res, 202, { raceId });
  }

  if (path === '/api/season' && method === 'GET') {
    requireLogin(req);
    return sendJson(res, 200, buildSeasonView(db, hub.running));
  }

  if (path === '/api/admin/season' && method === 'POST') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator może zacząć sezon.');
    requireJsonContent(req);
    const body = (await readJsonBody(req)) as { name?: unknown } | undefined;
    const current = latestSeason(db);
    if (current?.status === 'active') throw new HttpError(409, 'Sezon już trwa. Dokończ go, zanim zaczniesz nowy.');
    const count = current ? Number(listRounds(db, current.id).length) : 0;
    const name =
      typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 40) : `Sezon ${(current ? current.id : 0) + 1}`;
    const seasonId = createSeason(db, name, TRACK_IDS, login);
    console.log(`[sezon] start: ${name} (przez ${login}), rund: ${TRACK_IDS.length}, poprzednich wyników: ${count}`);
    hub.notify({ type: 'seasonUpdated' });
    return sendJson(res, 201, { seasonId });
  }

  if (path === '/api/admin/season/round' && method === 'POST') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator może startować rundy.');
    const season = latestSeason(db);
    if (!season || season.status !== 'active') throw new HttpError(409, 'Brak aktywnego sezonu.');
    if (hub.running) throw new HttpError(409, 'Wyścig już trwa.');
    const done = listRounds(db, season.id).length;
    if (done >= season.calendar.length) throw new HttpError(409, 'Wszystkie rundy rozegrane.');
    const trackId = season.calendar[done]!;
    const seed = randomBytes(4).readUInt32LE(0) || 1;
    const raceId = hub.start({
      by: login,
      trackId,
      seed,
      speed: 1,
      overrides: raceOverrides(db),
      season: { seasonId: season.id, round: done + 1 },
    });
    return sendJson(res, 202, { raceId, round: done + 1 });
  }

  if (path === '/api/admin/race/speed' && method === 'POST') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator może zmieniać tempo.');
    requireJsonContent(req);
    const body = (await readJsonBody(req)) as { speed?: unknown } | undefined;
    const speed = body?.speed;
    if (typeof speed !== 'number' || !(RACE_SPEEDS as readonly number[]).includes(speed)) {
      throw new HttpError(400, `Dozwolone tempa: ${RACE_SPEEDS.join(', ')}.`);
    }
    if (!hub.running) throw new HttpError(409, 'Nie ma wyścigu w toku.');
    hub.setSpeed(speed);
    return sendJson(res, 200, { speed });
  }

  if (path === '/api/admin/assignments' && method === 'GET') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator.');
    return sendJson(res, 200, {
      users: listUsers(db).map((u) => ({ login: u, teamId: getAssignment(db, u) ?? null })),
      teams: TEAMS.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    });
  }

  if (path === '/api/admin/assignments/random' && method === 'POST') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator.');
    // Fisher–Yates na kryptograficznym RNG: kolejność zespołów jest nieprzewidywalna.
    const teamIds = TEAMS.map((t) => t.id);
    for (let i = teamIds.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [teamIds[i], teamIds[j]] = [teamIds[j]!, teamIds[i]!];
    }
    replaceAssignments(db, listUsers(db), teamIds);
    return sendJson(res, 200, {
      users: listUsers(db).map((u) => ({ login: u, teamId: getAssignment(db, u) ?? null })),
    });
  }

  const assign = ASSIGN_RE.exec(path);
  if (assign && method === 'PUT') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator.');
    requireJsonContent(req);
    const target = decodeURIComponent(assign[1] ?? '');
    if (!listUsers(db).includes(target)) throw new HttpError(404, 'Nie ma takiego konta.');
    const body = (await readJsonBody(req)) as { teamId?: unknown } | undefined;
    const teamId = body?.teamId === null ? null : body?.teamId;
    if (teamId !== null && (typeof teamId !== 'string' || !TEAMS.some((t) => t.id === teamId))) {
      throw new HttpError(400, 'Nieznany zespół.');
    }
    setAssignment(db, target, teamId);
    return sendJson(res, 200, { login: target, teamId });
  }

  if (path === '/api/admin/race/safety-car' && method === 'POST') {
    const login = requireLogin(req);
    if (login !== ADMIN_LOGIN) throw new HttpError(403, 'Tylko administrator może wzywać Safety Car.');
    requireJsonContent(req);
    const body = (await readJsonBody(req)) as { deploy?: unknown } | undefined;
    if (typeof body?.deploy !== 'boolean') throw new HttpError(400, 'Pole deploy musi być true albo false.');
    if (!hub.running) throw new HttpError(409, 'Nie ma wyścigu w toku.');
    hub.setSafetyCar(body.deploy);
    return sendJson(res, 200, { deploy: body.deploy });
  }

  throw new HttpError(404, 'Nie ma takiego zasobu.');
}

// ---------- klient (dist/) ----------

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
  let rel: string;
  try {
    rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
  } catch {
    throw new HttpError(400, 'Zła ścieżka.');
  }
  const file = resolve(DIST_DIR, rel);
  if (file !== DIST_DIR && !file.startsWith(DIST_DIR + sep)) throw new HttpError(403, 'Zabronione.');

  let target = file;
  const isDir = await stat(target).then((s) => s.isDirectory()).catch(() => false);
  if (isDir) target = join(target, 'index.html');

  let data: Buffer;
  try {
    data = await readFile(target);
  } catch {
    // Brak pliku bez rozszerzenia = ścieżka klienta → index.html.
    if (extname(target) === '') {
      try {
        target = join(DIST_DIR, 'index.html');
        data = await readFile(target);
      } catch {
        throw new HttpError(404, 'Brak zbudowanego klienta — uruchom `npm run build`.');
      }
    } else {
      throw new HttpError(404, 'Nie znaleziono pliku.');
    }
  }

  const hashedAsset = target.startsWith(join(DIST_DIR, 'assets') + sep);
  res.writeHead(200, {
    'Content-Type': MIME[extname(target)] ?? 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': hashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') res.end();
  else res.end(data);
}

// ---------- serwer ----------

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  securityHeaders(res);
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      await route(req, res, url);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(req, res, url.pathname);
    } else {
      throw new HttpError(405, 'Metoda niedozwolona.');
    }
  } catch (err) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.message });
    } else {
      console.error('[server] błąd:', err);
      sendJson(res, 500, { error: 'Błąd serwera.' });
    }
  }
}

/** Pierwsze uruchomienie: konta z users.json trafiają do bazy jako hasze. Potem plik nie jest już czytany. */
async function seedUsersIfEmpty(): Promise<void> {
  if (countUsers(db) > 0) return;
  const list = (usersConfig as { users: { login: string; password: string }[] }).users;
  for (const u of list) {
    insertUser(db, u.login, await hashPassword(u.password));
  }
  console.log(`[server] zasiano ${list.length} kont z users.json (hasła jako hasze scrypt).`);
}

async function main(): Promise<void> {
  await seedUsersIfEmpty();
  const server = createServer((req, res) => {
    void handle(req, res);
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;

  // WebSocket na tym samym porcie. Cookie SameSite=Strict nie idzie z żądaniem cross-site,
  // więc obca strona nie otworzy tu sesji gracza.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on('upgrade', (req, socket, head) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const token = readCookie(req, 'sid');
    const login = path === '/ws' && token ? findSession(db, hashToken(token)) : undefined;
    if (!login) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws: WebSocket) => {
    hub.addClient(ws);
    hub.sendState(ws);
    const limiter = new RateLimiter(20, 1000);
    ws.on('message', (raw) => {
      if (!limiter.take('msg')) return;
      let msg: ClientMessage | undefined;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        return;
      }
      if (msg?.type === 'hello') hub.sendState(ws);
      else if (msg?.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
    });
    ws.on('error', () => undefined);
  });
  server.listen(PORT, HOST, () => {
    console.log(`[server] http://${HOST}:${PORT}  (dist: ${DIST_DIR}, baza: ${join(DATA_DIR, 'game.db')})`);
  });
}

void main();
