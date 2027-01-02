/**
 * Stałe modelu fizycznego (ETAP 2). Wszystkie wartości w układzie SI.
 *
 * Uproszczenia są świadome i opisane w RAPORT_ETAP2.md:
 *  - jedna przekładnia o stałym przełożeniu (zamiast skrzyni biegów),
 *  - opony jako pojedyncza para osi (model rowerowy),
 *  - temperatura i zużycie opon jako wartości jednej para (nie per koło).
 */

/** Przyspieszenie ziemskie (m/s²). */
export const GRAVITY = 9.81;

/** Gęstość powietrza na poziomie morza, ~15 °C (kg/m³). */
export const AIR_DENSITY = 1.225;

/** Uproszczone przełożenie napędu (moment silnika → koło). */
export const GEAR_RATIO = 12;

/** Sprawność silnika (moc na kołach / moc silnika). */
export const ENGINE_EFFICIENCY = 0.92;

/** Udział docisku przypadający na oś przednią (reszta na tylną). */
export const DOWNFORCE_FRONT_SHARE = 0.45;

/** Środek ciężkości od osi przedniej jako ułamek rozstawu osi. */
export const CG_FROM_FRONT_RATIO = 0.54;

/** Sztywność poślizgu opony: Cα = k · Fz (1/rad). */
export const CORNER_STIFFNESS_PER_LOAD = 25;

/** Maksymalny kąt skrętu kół przednich (rad) ≈ 23°. */
export const MAX_STEER_ANGLE = 0.4;

/** Maksymalna szybkość zmiany kąta skrętu (rad/s). */
export const STEER_RATE_LIMIT = 1.5;

/** Podkroków fizyki na jeden tik gry (stabilność całkowania). */
export const PHYSICS_SUBSTEPS = 4;

/** Dolna granica prędkości w mianowniku kąta poślizgu (m/s). */
export const LOW_SPEED_FLOOR = 3;

/** Mnożnik przyczepności poza asfaltem (pobocze / żwir). */
export const OFF_TRACK_GRIP_FACTOR = 0.7;

/** Zużycie paliwa na metr (kg/m) ≈ 1,8 kg na okrążenie. */
export const FUEL_BURN_PER_METER = 0.0006;

/** Zużycie opon na metr (0..1 na metr). ~30 okrążeń do zużycia 100 %. */
export const TIRE_WEAR_PER_METER = 0.000012;

/** Temperatura otoczenia (°C) — chłodzenie opon. */
export const AMBIENT_TEMP = 35;

/** Optymalna temperatura opon (°C) i szerokość okna pracy. */

/** Nagrzewanie opon: moc (W) ≈ (|Fy|+|Fx|) · v · HEAT_COEF. */
export const TIRE_HEAT_COEF = 0.000015;
/** Chłodzenie opon: 1/s · (T − T_otocz.) · (1 + v/50). */
export const TIRE_COOL_COEF = 0.04;

/** Ograniczenie prędkości w profilu (m/s) — zabezpieczenie dla prostych. */
export const PROFILE_VMAX = 120;

/** Maksymalna odległość boczna linii wyścigowej od osi toru (m). Połowa toru = 6 m. */
export const RACING_LINE_MAX_OFFSET = 4.5;

/** Krzywizna (1/m), przy której linia wyścigowa dochodzi do maksymalnego odchylenia. */
export const RACING_LINE_REF_CURVATURE = 0.02;

/** Jak daleko w przód kierowca "widzi" zakręt, by ustawić się na jego zewnątrz (m). */
export const RACING_LINE_LOOKAHEAD_M = 30;

/** Długość wygładzania linii wyścigowej (m) — zapobiega gwałtownym przeskokom przez szykany. */
export const RACING_LINE_SMOOTH_M = 60;

// ── ETAP 4: kolizje i wyprzedzanie ────────────────────────────────────────────

/** Promień dysku kolizyjnego bolidu (m). Bolid F1: ~2 m szer. × 5,6 m dł. */
export const CAR_RADIUS = 1.6;

/** Współczynnik restytucji kontaktu (0 = perfectly inelastic, 1 = sprężysty). */
export const COLLISION_RESTITUTION = 0.2;

/** Tłumienie różnicy prędkości stycznej przy kontakcie (0..1). */
export const COLLISION_FRICTION = 0.3;

/** Największa zmiana prędkości bolidu w jednym kontakcie (m/s). */
export const COLLISION_MAX_DV = 3;

/** Maksymalne pozycyjne rozdzielenie bolidów w jednym kroku (m). */
export const COLLISION_PUSH = 0.5;

/** Dystans (m), z którego kierowca „widzi” bolid przed sobą. */
export const OVERTAKE_LOOKAHEAD_M = 60;

/** Prędkość zbliżenia (m/s) uznawana za kontakt / „bitwę” (do statystyk). */
export const CONTACT_SPEED_THRESHOLD = 0.5;

/** Jak długo (s) po kontakcie kierowca unika tej samej linii (anty-„zlepanie”). */
export const AVOID_MEMORY_S = 3;

/** Bezpieczny odstęp za bolidem przed (m) — regulator followingu w DriverAI. */
export const FOLLOW_GAP_M = 12;
/** Wzmocnienie regulatora odstępu (m/s na m odchylenia od odstępu). */
export const FOLLOW_GAIN = 0.3;
/** Maksymalne odjęcie prędkości względem bolidu przed (m/s). Łagodne — bez gwałtownego „cofania się”. */
export const FOLLOW_MAX_BRAKE = 8;
/** Przewaga prędkości (m/s) nad bolidem przed, od której kierowca zawsze szuka wyprzedzania. */
export const ATTACK_SPEED_ADV_MS = 2;

/** Odległość wzdłużna (m), w której bolid stojący obok blokuje stronę do zmiany toru. */
export const ALONGSIDE_M = 8;

// ── ETAP 13: zdecydowane wyprzedzanie (budżet boczny od krawędzi asfaltu) ────────

/** Minimalne wolne miejsce po stronie (m), by zacząć zdecydowane wyprzedzanie (musi wynosić z korytarza). */
export const OVERTAKE_COMMIT_MIN_M = 4.4;
/** Boczne przesunięcie (m) zdecydowanego wyprzedzania — pół szerokości korytarza (2·CAR_RADIUS+1) z marginesem. */
export const OVERTAKE_COMMIT_SHIFT_M = 4.7;
/** Wolne miejsce (m) po stronie manewru wymagane w trakcie trwania (zamiast progu startu — histereza). */
export const OVERTAKE_COMMIT_ROOM_M = 2;
/** Czas (s) trwania zdecydowanego wyprzedzania — po nim manewr się wygasza. */
export const OVERTAKE_COMMIT_TIMEOUT_S = 8;
/** Cel dalej niż ten dystans (m) przed sobą = manewr przerwany (wygrany albo porzucony). */
export const OVERTAKE_GIVE_UP_M = 80;
/** Check krzywizny przed startem manewru na dystansie (m) — wyjście z zakrętu albo prosta. */
export const OVERTAKE_AHEAD_M = 100;
/** Spadek krzywizny (1/m) w zasięgu OVERTAKE_AHEAD_M liczący się jako „wyjście z zakrętu”. */
export const OVERTAKE_EXIT_DROP = 0.004;
/** Krzywizna (1/m) poniżej której odcinek przed sobą uznawany jest za wystarczająco prosty. */
export const OVERTAKE_STRAIGHT_KAPPA = 0.002;

/** Odstęp (m) bandy od krawędzi asfaltu — bolid nie przekracza tej linii (ETAP 4). */
export const BARRIER_MARGIN_M = 0.3;

/** Rozstaw trzech pasów ruchu na torze (m od osi): −4, 0, +4. Mieści trzy bolidy obok siebie (dysk 3,2 m) na asfalcie 12 m. */
export const TRACK_LANE_M = 4;
/** Od tego odstępu (m) bolid przed szuka sobie wolnego pasa. */
export const LANE_SEEK_GAP_M = 30;
/** O tyle metrów więcej wolnego miejsca musi dawać inny pas, żeby opłacało się zmienić. */
export const LANE_GAIN_M = 8;
/** Czas (s) prędkości zbliżania, o który wydłuża się okno szukania pasa (ograniczone OVERTAKE_LOOKAHEAD_M). */
export const LANE_CLOSING_TIME_S = 3;
/** Luka (m), poniżej której atakujący wraca do regulatora odstępu (bezpieczeństwo przy zmianie pasa). */
export const ATTACK_SAFE_GAP_M = 2 * 1.6;

// ── Atrybuty kierowcy (pace, consistency, reaction, defending, riskTolerance) ─────

/** Maksymalne opóźnienie reakcji na starcie (s), gdy reaction = 0. */
export const START_REACTION_MAX_S = 0.4;
/** Maksymalne opóźnienie ruszenia z boksu po zwolnieniu pasa (s), gdy reaction = 0. */
export const PIT_REACTION_MAX_S = 1.0;
/** Maksymalna amplituda (m) falowania linii, gdy consistency = 0. */
export const LINE_WOBBLE_MAX_M = 0.5;
/** Maksymalny wpływ pace na prędkość maksymalną (± ułamek, np. 0,02 = 2 %). */
export const PACE_SPREAD = 0.02;
/** Minimalny czas (s) między blokadami obrońcy. */
export const DEFEND_COOLDOWN_S = 4;
/** Luka (m) za obrońcą, w której reaguje na atakującego. */
export const DEFEND_SEEK_M = 8;
/** Zmniejszenie bezpiecznej luki przy ataku dla riskTolerance = 1 (ułamek). */
export const RISK_SAFE_GAP_SPREAD = 0.25;
