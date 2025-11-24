const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'data.db');
const db = new sqlite3.Database(DB_FILE);

// Initialize DB tables
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT,
    email TEXT UNIQUE,
    password TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    type TEXT,
    details TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS passenger_master (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    name TEXT,
    age INTEGER,
    gender TEXT,
    berth_pref TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS trains (
    id TEXT PRIMARY KEY,
    name TEXT,
    source TEXT,
    destination TEXT,
    date TEXT,
    classes TEXT,
    quota TEXT,
    seats INTEGER
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS train_seats (
    id TEXT PRIMARY KEY,
    train_id TEXT,
    class_name TEXT,
    quota TEXT,
    seats_total INTEGER,
    seats_available INTEGER,
    UNIQUE(train_id,class_name,quota)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    password TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    train_id TEXT,
    status TEXT,
    amount REAL,
    created_at TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS booking_passengers (
    id TEXT PRIMARY KEY,
    booking_id TEXT,
    name TEXT,
    age INTEGER,
    gender TEXT,
    berth_pref TEXT
  )`);

  // Insert a sample train if none exists
  db.get('SELECT COUNT(1) as c FROM trains', (err, row) => {
    if (!err && row && row.c === 0) {
      const stmt = db.prepare(`INSERT INTO trains (id, name, source, destination, date, classes, quota, seats) VALUES (?,?,?,?,?,?,?,?)`);
      stmt.run(uuidv4(), 'Mumbai Express', 'Mumbai', 'Delhi', '2025-12-01', JSON.stringify(['Sleeper','AC']), JSON.stringify(['GN','TQ']), 120);
      stmt.run(uuidv4(), 'Coastal Express', 'Chennai', 'Bengaluru', '2025-12-02', JSON.stringify(['Sleeper','AC']), JSON.stringify(['GN']), 80);
      stmt.finalize();
    }
  });

  // Seed default admin if none
  db.get('SELECT COUNT(1) as c FROM admins', (err, r2) => {
    if (!err && r2 && r2.c === 0) {
      const adminId = uuidv4();
      const hashed = bcrypt.hashSync('admin123', 8);
      db.run('INSERT INTO admins (id,username,password) VALUES (?,?,?)', [adminId, 'admin', hashed]);
      console.log('Seeded default admin: username=admin password=admin123');
    }
  });

  // Ensure train_seats entries exist for existing trains (split seats evenly)
  db.all('SELECT id, classes, quota, seats FROM trains', (err, trainRows) => {
    if (err || !trainRows) return;
    trainRows.forEach(tr => {
      let classes = [];
      let quotas = [];
      try { classes = JSON.parse(tr.classes||'[]'); } catch(e) { classes = []; }
      try { quotas = JSON.parse(tr.quota||'[]'); } catch(e) { quotas = []; }
      if (classes.length === 0) classes = ['Default'];
      if (quotas.length === 0) quotas = ['GN'];
      const slots = Math.max(1, Math.floor((tr.seats||0) / (classes.length * quotas.length)));
      classes.forEach(cn => {
        quotas.forEach(qn => {
          const id = uuidv4();
          db.run('INSERT OR IGNORE INTO train_seats (id,train_id,class_name,quota,seats_total,seats_available) VALUES (?,?,?,?,?,?)', [id, tr.id, cn, qn, slots, slots]);
        });
      });
    });
  });

  // Ensure bookings table has columns for class_name and quota (migration)
  db.all("PRAGMA table_info(bookings)", (err, cols) => {
    if (err || !cols) return;
    const names = cols.map(c => c.name);
    if (!names.includes('class_name')) {
      db.run('ALTER TABLE bookings ADD COLUMN class_name TEXT');
    }
    if (!names.includes('quota')) {
      db.run('ALTER TABLE bookings ADD COLUMN quota TEXT');
    }
  });
});

const app = express();
app.use(cors());
app.use(bodyParser.json());

// simple in-memory token sessions
const sessions = {};

app.use(express.static(path.join(__dirname, 'public')));

// Admin auth helper
function requireAdmin(req, res, next) {
  const token = req.headers['x-auth-token'];
  if (!token || !sessions[token] || !sessions[token].isAdmin) return res.status(401).json({ error: 'Admin unauthorized' });
  req.admin = sessions[token];
  next();
}

// Auth helpers
function requireAuth(req, res, next) {
  const token = req.headers['x-auth-token'];
  if (!token || !sessions[token]) return res.status(401).json({ error: 'Unauthorized' });
  req.user = sessions[token];
  next();
}

app.post('/api/signup', (req, res) => {
  const { name, email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email/password required' });
  const id = uuidv4();
  const hashed = bcrypt.hashSync(password, 8);
  db.run('INSERT INTO users (id,name,email,password) VALUES (?,?,?,?)', [id, name||'', email, hashed], function(err) {
    if (err) return res.status(400).json({ error: err.message });
    const token = uuidv4();
    sessions[token] = { id, email, name };
    res.json({ token, user: { id, name, email } });
  });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM users WHERE email = ?', [email], (err, user) => {
    if (err || !user) return res.status(400).json({ error: 'Invalid credentials' });
    if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: 'Invalid credentials' });
    const token = uuidv4();
    sessions[token] = { id: user.id, email: user.email, name: user.name };
    res.json({ token, user: { id: user.id, email: user.email, name: user.name } });
  });
});

app.get('/api/profile', requireAuth, (req, res) => {
  db.get('SELECT id,name,email FROM users WHERE id = ?', [req.user.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ user: row });
  });
});

app.post('/api/addPayment', requireAuth, (req, res) => {
  const { type, details } = req.body;
  const id = uuidv4();
  db.run('INSERT INTO payments (id,user_id,type,details) VALUES (?,?,?,?)', [id, req.user.id, type, JSON.stringify(details||{})], err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id });
  });
});

app.post('/api/passengerMaster', requireAuth, (req, res) => {
  const { name, age, gender, berth_pref } = req.body;
  const id = uuidv4();
  db.run('INSERT INTO passenger_master (id,user_id,name,age,gender,berth_pref) VALUES (?,?,?,?,?,?)', [id, req.user.id, name, age, gender, berth_pref], err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id });
  });
});

app.get('/api/passengerMaster', requireAuth, (req, res) => {
  db.all('SELECT * FROM passenger_master WHERE user_id = ?', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/admin/addTrain', requireAdmin, (req, res) => {
  const { name, source, destination, date, classes, quota, seats } = req.body;
  if (!name || !source || !destination || !date) return res.status(400).json({ error: 'name/source/destination/date required' });
  const id = uuidv4();
  db.run('INSERT INTO trains (id,name,source,destination,date,classes,quota,seats) VALUES (?,?,?,?,?,?,?,?)', [id,name,source,destination,date,JSON.stringify(classes||[]),JSON.stringify(quota||[]), seats||100], err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id });
  });
});

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'username/password required' });
  db.get('SELECT * FROM admins WHERE username = ?', [username], (err, admin) => {
    if (err || !admin) return res.status(400).json({ error: 'Invalid credentials' });
    if (!bcrypt.compareSync(password, admin.password)) return res.status(400).json({ error: 'Invalid credentials' });
    const token = uuidv4();
    sessions[token] = { isAdmin: true, id: admin.id, username: admin.username };
    res.json({ token, admin: { id: admin.id, username: admin.username } });
  });
});

app.get('/api/searchTrains', (req, res) => {
  const { source, destination, date } = req.query;
  db.all('SELECT * FROM trains WHERE source = ? AND destination = ? AND date = ?', [source, destination, date], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!rows || rows.length === 0) return res.json([]);
    const results = [];
    let pending = rows.length;
    rows.forEach(r => {
      db.all('SELECT class_name,quota,seats_available FROM train_seats WHERE train_id = ?', [r.id], (err2, seats) => {
        const mapped = {
          ...r,
          classes: JSON.parse(r.classes||'[]'),
          quota: JSON.parse(r.quota||'[]'),
          availability: seats || []
        };
        results.push(mapped);
        pending--;
        if (pending === 0) res.json(results);
      });
    });
  });
});

app.get('/api/checkAvailability', (req, res) => {
  const { train_id, className, quota } = req.query;
  if (!train_id || !className || !quota) return res.status(400).json({ error: 'train_id,className,quota required' });
  db.get('SELECT seats_available FROM train_seats WHERE train_id = ? AND class_name = ? AND quota = ?', [train_id, className, quota], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(400).json({ error: 'No availability info for that class/quota' });
    res.json({ available: row.seats_available });
  });
});

app.post('/api/book', requireAuth, (req, res) => {
  const { train_id, passengers, amount, className, quota } = req.body;
  if (!train_id || !Array.isArray(passengers) || passengers.length === 0 || !className || !quota) return res.status(400).json({ error: 'train_id, passengers, className and quota required' });

  const needed = passengers.length;
  db.get('SELECT seats_available FROM train_seats WHERE train_id = ? AND class_name = ? AND quota = ?', [train_id, className, quota], (err, seatRow) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!seatRow) return res.status(400).json({ error: 'No availability info for selected class/quota' });
    if (seatRow.seats_available < needed) return res.status(400).json({ error: 'Not enough seats available' });

    const bookingId = uuidv4();
    const created_at = new Date().toISOString();
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      db.run('INSERT INTO bookings (id,user_id,train_id,status,amount,created_at,class_name,quota) VALUES (?,?,?,?,?,?,?,?)', [bookingId, req.user.id, train_id, 'CONFIRMED', amount||0, created_at, className, quota], function(insertErr) {
        if (insertErr) { db.run('ROLLBACK'); return res.status(500).json({ error: insertErr.message }); }

        const stmt = db.prepare('INSERT INTO booking_passengers (id,booking_id,name,age,gender,berth_pref) VALUES (?,?,?,?,?,?)');
        let passengerError = null;
        try { passengers.forEach(p => { stmt.run(uuidv4(), bookingId, p.name, p.age, p.gender, p.berth_pref); }); }
        catch (e) { passengerError = e; }
        stmt.finalize(errFinal => {
          if (passengerError || errFinal) { db.run('ROLLBACK'); return res.status(500).json({ error: (passengerError && passengerError.message) || (errFinal && errFinal.message) || 'Failed to save passengers' }); }

            // deduct seats simple (backwards compatibility) -- keep trains.seats in sync
            db.run('UPDATE train_seats SET seats_available = seats_available - ? WHERE train_id = ? AND class_name = ? AND quota = ?', [needed, train_id, className, quota], function(updateErr) {
            if (updateErr) { db.run('ROLLBACK'); return res.status(500).json({ error: updateErr.message }); }
            db.run('COMMIT');
            res.json({ bookingId });
          });
        });
      });
    });
  });
});

app.post('/api/cancel', requireAuth, (req, res) => {
  const { bookingId } = req.body;
  if (!bookingId) return res.status(400).json({ error: 'bookingId required' });
  db.get('SELECT * FROM bookings WHERE id = ? AND user_id = ?', [bookingId, req.user.id], (err, booking) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!booking) return res.status(400).json({ error: 'Booking not found' });
    if (booking.status === 'CANCELLED') return res.json({ ok: true });

    // count passengers and update seats atomically
    db.get('SELECT COUNT(1) as c FROM booking_passengers WHERE booking_id = ?', [bookingId], (err2, cntRow) => {
      if (err2) return res.status(500).json({ error: err2.message });
      const count = (cntRow && cntRow.c) ? cntRow.c : 0;
      const className = booking.class_name;
      const quota = booking.quota;
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        db.run('UPDATE bookings SET status = ? WHERE id = ?', ['CANCELLED', bookingId], function(uErr) {
          if (uErr) { db.run('ROLLBACK'); return res.status(500).json({ error: uErr.message }); }

          db.run('UPDATE train_seats SET seats_available = seats_available + ? WHERE train_id = ? AND class_name = ? AND quota = ?', [count, booking.train_id, className, quota], function(u2Err) {
            if (u2Err) { db.run('ROLLBACK'); return res.status(500).json({ error: u2Err.message }); }
            db.run('COMMIT');
            res.json({ ok: true });
          });
        });
      });
    });
  });
});

app.get('/api/bookings', requireAuth, (req, res) => {
  db.all('SELECT * FROM bookings WHERE user_id = ?', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log('Server running on port', PORT));
