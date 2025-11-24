# IRCTC Booking Simulation

Minimal fullstack train-booking simulation built for speed: an Express backend with SQLite storage and a lightweight React frontend (served static, React via CDN for quick setup).

**Quick Start (PowerShell)**

```powershell
cd "C:\Users\User\Desktop\Project\Assignment"
npm install
npm start
```

Open the app in your browser: `http://localhost:4000`

**What this repo contains**
- `server.js`: Express server, SQLite DB initialization, and API endpoints.
- `data.db`: SQLite file (created automatically on first run).
- `public/index.html`, `public/app.js`, `public/style.css`: Frontend UI (React via CDN + JSX via in-browser Babel for fast iteration).
- `public/admin.html`: Small admin UI to add trains and manage seeded admin.

**Seeded credentials**
- On first run a default admin is seeded: **username** `admin` / **password** `admin123`.

**Main concepts / flow**
- User signup/login → user profile stored in `users` table.
- Admin can add trains (protected endpoint + `public/admin.html` UI).
- Trains have per-class and per-quota seat tracking (`train_seats` table).
- Users save passenger master entries, search trains, choose class/quota, book passengers (mock payment), and can cancel bookings.

**APIs (summary)**
- `POST /api/signup` : { name, email, password } → returns `{ token, user }`.
- `POST /api/login` : { email, password } → returns `{ token, user }`.
- `GET /api/profile` : (x-auth-token) → current user profile.

- `POST /api/admin/login` : { username, password } → returns admin token.
- `POST /api/admin/addTrain` : (admin token) { name, source, destination, date, classes[], quota[], seats } → add train. Admin UI: `http://localhost:4000/admin.html`.

- `GET /api/searchTrains?source=&destination=&date=` → returns trains with `availability` array (per-class/quota seats available).
- `GET /api/checkAvailability?train_id=&className=&quota=` → returns `{ available }` for that combination.

- `POST /api/passengerMaster` : (x-auth-token) { name, age, gender, berth_pref } → saves passenger master for quick reuse.
- `GET /api/passengerMaster` : (x-auth-token) → list passenger master entries.

- `POST /api/book` : (x-auth-token) { train_id, passengers:[{name,age,gender,berth_pref}], amount, className, quota }
	- Performs availability check and reserves seats from `train_seats` atomically.
	- Returns `{ bookingId }` on success.

- `GET /api/bookings` : (x-auth-token) → list user bookings.
- `POST /api/cancel` : (x-auth-token) { bookingId } → cancels booking and restores seats to the correct class/quota.

- `POST /api/addPayment` : (x-auth-token) { type, details } → stores payment method info (mocked).

**Database notes & schema highlights**
- `users` – id, name, email, password(hashed)
- `admins` – id, username, password(hashed) (seeded default admin created automatically)
- `trains` – id, name, source, destination, date, classes(JSON), quota(JSON), seats (legacy total)
- `train_seats` – per-train/class/quota availability: `seats_total`, `seats_available` (used for bookings)
- `bookings` – booking records (includes `class_name` and `quota` columns; auto-migrated if missing)
- `booking_passengers` – individual passenger names tied to a booking

If you inspect `server.js` you'll see a small migration step: the server ensures `train_seats` entries exist for seeded trains and that the `bookings` table has `class_name` and `quota` columns.

**Frontend notes**
- Lightweight React UI (no build): the app is in `public/app.js` and is loaded via `index.html`.
- UI pages:
	- `http://localhost:4000` → main SPA (login/signup, search, booking, passenger master)
	- `http://localhost:4000/admin.html` → admin login and quick add-train form
- Styling: `public/style.css` — updated to a warmer palette and more natural spacing. Buttons use classes `.btn`, `.btn.primary`, `.btn.ghost` for consistent styling.

**Booking payload example**
Send this JSON to `POST /api/book` (with `x-auth-token` header):

```json
{
	"train_id": "<train-id>",
	"passengers": [{"name":"Alice","age":30,"gender":"F","berth_pref":"Lower"}],
	"amount": 120,
	"className": "AC",
	"quota": "GN"
}
```

**Admin quick example (PowerShell)**
Create a train via the admin UI (`/admin.html`) or call the API (requires admin token from `/api/admin/login`). Example using `Invoke-RestMethod` after logging in as admin:

```powershell
# login as admin and capture token in $token (example not shown here)
$body = @{ name='Test Express'; source='A'; destination='B'; date='2025-12-01'; classes=@('Sleeper','AC'); quota=@('GN'); seats=120 } | ConvertTo-Json
Invoke-RestMethod -Uri http://localhost:4000/api/admin/addTrain -Method Post -Body $body -ContentType 'application/json' -Headers @{ 'x-auth-token' = $token }
```

**Testing and validation (manual checks)**
1. Start server and open `http://localhost:4000`.
2. Sign up a user and login.
3. Admin: open `http://localhost:4000/admin.html`, login (`admin` / `admin123`), add a train with classes and quotas.
4. From main UI: Search the train, click `Book`, select `Class` and `Quota`, add passengers, and `Pay & Confirm`.
5. Verify booking success and that availability (`train_seats`) reduces.
6. Cancel the booking via `POST /api/cancel` and verify seats are restored.

**Known limitations & next steps**
- Payment gateway is mocked — payments are not processed through an external provider. Next step: add `transactions` table and a mock gateway flow.
- Frontend uses in-browser Babel (no build) for speed of iteration; for production convert the frontend to a built React app (Vite/CRA).
- Seat distribution when adding trains is a naive split across classes/quotas — can be extended to accept a seat matrix per-class/quota.
- No email verification, rate limiting, or real admin user management (seeded admin is for demo).

If you want, I can implement any of the following next: add mock payment transaction records, convert the frontend into a Vite app, add cancel/list bookings UI, or improve seat allocation logic. Tell me which and I'll continue.


 - A default admin is seeded on first run: `username=admin` `password=admin123`.
 - You can open the Admin UI at: `http://localhost:4000/admin.html` to login and add trains.

Availability by class/quota
- Booking now requires selecting a `class` and `quota`. The backend tracks seats per class/quota.
- The frontend sends `className` and `quota` with booking requests. Example payload for booking:

```json
{
	"train_id": "<train-id>",
	"passengers": [{"name":"Alice","age":30,"gender":"F"}],
	"amount": 100,
	"className": "AC",
	"quota": "GN"
}
```


