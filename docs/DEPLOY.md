# Wdrożenie na Debianie

Wymagania: Debian 12, Node **22.13+** (wbudowany `node:sqlite`; Debianowe `nodejs` jest za stare — użyj NodeSource), git, sqlite3.

## 1. Pakiety i użytkownik
```
apt update && apt install -y git curl sqlite3 ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
node -v   # powinno być v22.x
useradd --system --create-home --home-dir /opt/f1game --shell /usr/sbin/nologin f1game
mkdir -p /var/lib/f1game && chown f1game:f1game /var/lib/f1game
```

## 2. Kod
```
runuser -u f1game -- git clone https://github.com/KawaMaciej/gra-dla-kostka /opt/f1game
runuser -u f1game -- bash -c 'cd /opt/f1game && npm ci && npm run build'
```
`npm ci` celowo instaluje też `tsx` (worker wyścigu uruchamiany jest przez `tsx`) — nie używaj `--omit=dev`.

## 3. Konfiguracja i usługa
```
cp /opt/f1game/deploy/f1game.env.example /etc/f1game.env
chown root:f1game /etc/f1game.env && chmod 640 /etc/f1game.env
cp /opt/f1game/deploy/f1game.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now f1game
journalctl -u f1game -f
```
Pierwsze uruchomienie zasiewa 11 kont z `src/config/users.json` (hasła jako hasze scrypt).

## 4. Hasła — PRZED wystawieniem na świat
Domyślne hasła `haslo1…haslo11` są w repo i każdy je zna. Zmień je, zanim włączysz Funnel:
```
cd /opt/f1game
runuser -u f1game -- env DATA_DIR=/var/lib/f1game npx tsx server/setPassword.ts gracz1 'nowe-haslo-min-8'
```
Powtórz dla każdego konta. Nie ma jeszcze panelu do zmiany hasła przez przeglądarkę.

## 5. Zapora
```
ufw allow OpenSSH
ufw enable
```
Port 8000 nie musi być otwarty: serwer słucha tylko na `127.0.0.1`, a dostęp z internetu daje Funnel.

## 6. Tailscale Funnel (po odłożonej konfiguracji)
```
curl -fsSL https://tailscale.com/install.sh | sh
tailscale up
```
W panelu Tailscale włącz HTTPS i Funnel dla tego urządzenia, potem wystaw port lokalny. Składnia zależy od wersji — sprawdź `tailscale funnel --help`; celem jest `http://127.0.0.1:8000`.

## 7. Kopie zapasowe
```
crontab -e   # jako root
15 3 * * * /opt/f1game/deploy/backup.sh
```

## 8. Aktualizacja
```
sudo /opt/f1game/deploy/update.sh
```

## Uwagi
- Wyścig działa w pamięci. Restart usługi przerywa trwający wyścig, a po restarcie wyścig trzeba uruchomić od nowa (sezon i wyniki rund zostają w bazie).
- `users.json` jest w repo. Jeśli repo jest publiczne, usuń konta z pliku po zmianie haseł albo przenieś repo do prywatnego.
