const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const APP_PASSWORD = process.env.APP_PASSWORD;
const JWT_SECRET = process.env.JWT_SECRET;
const GOOGLE_SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL; // tu URL de Apps Script, termina en /exec

// --- Login: comprueba contraseña y devuelve un token válido 12h ---
app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (password !== APP_PASSWORD) {
    return res.status(401).json({ error: 'Contraseña incorrecta' });
  }
  const token = jwt.sign({ ok: true }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token });
});

// --- Middleware: exige token válido para cualquier ruta de datos ---
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'Sesión caducada, vuelve a iniciar sesión' });
  }
}

// --- Proxy GET: lista de películas ---
app.get('/api/peliculas', requireAuth, async (req, res) => {
  try {
    const r = await fetch(GOOGLE_SCRIPT_URL);
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Proxy POST: crear / editar / borrar (todo pasa por Apps Script) ---
app.post('/api/accion', requireAuth, async (req, res) => {
  try {
    const r = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(req.body)
    });
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor corriendo en puerto ${PORT}`));
