const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const BASE_ID = 'app3blZBvscF7vFhA';
const AIRTABLE_TOKEN = process.env.AIRTABLE_TOKEN;
const AIRTABLE_API = `https://api.airtable.com/v0/${BASE_ID}`;

const headers = {
  'Authorization': `Bearer ${AIRTABLE_TOKEN}`,
  'Content-Type': 'application/json'
};

// --- Helper: llama a la API de Airtable ---
async function airtableFetch(path, options = {}) {
  const res = await fetch(`${AIRTABLE_API}/${path}`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) {
    console.error('Airtable error:', data);
    throw new Error(data.error?.message || 'Error en Airtable');
  }
  return data;
}

// --- GET: todas las películas + sus ventas, ya cruzadas ---
app.get('/api/peliculas', async (req, res) => {
  try {
    const [peliculasData, ventasData, costesData] = await Promise.all([
      airtableFetch('Peliculas?pageSize=100'),
      airtableFetch('Ventas?pageSize=100'),
      airtableFetch('Costes?pageSize=100')
    ]);

    const ventasPorPelicula = {};
    ventasData.records.forEach(v => {
      const peliculaIds = v.fields.Pelicula || [];
      peliculaIds.forEach(pid => {
        if (!ventasPorPelicula[pid]) ventasPorPelicula[pid] = [];
        ventasPorPelicula[pid].push({
          id: v.id,
          plataforma: v.fields.Plataforma || '',
          tipo: v.fields.Tipo || '',
          inicio: v.fields.Inicio || '',
          fin: v.fields.Fin || '',
          ingreso: v.fields.Ingreso || 0,
          gasto: v.fields.Gasto || 0
        });
      });
    });

    const costesPorPelicula = {};
    costesData.records.forEach(c => {
      const peliculaIds = c.fields.Pelicula || [];
      peliculaIds.forEach(pid => {
        if (!costesPorPelicula[pid]) costesPorPelicula[pid] = [];
        costesPorPelicula[pid].push({
          id: c.id,
          concepto: c.fields.Concepto || '',
          importe: c.fields.Importe || 0
        });
      });
    });

    const peliculas = peliculasData.records.map(p => ({
      id: p.id,
      titulo: p.fields.Titulo || '',
      duracion: p.fields.Duracion || 0,
      inicio: p.fields['Inicio contrato'] || '',
      fin: p.fields['Fin contrato'] || '',
      free: !!p.fields.Free,
      pay: !!p.fields.Pay,
      vod: !!p.fields.VOD,
      derechos: p.fields.Derechos || [],
      ventas: ventasPorPelicula[p.id] || [],
      costes: costesPorPelicula[p.id] || []
    }));

    res.json(peliculas);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- POST: crear película nueva ---
app.post('/api/peliculas', async (req, res) => {
  try {
    const { titulo, duracion, inicio, fin, free, pay, vod, derechos } = req.body;
    const data = await airtableFetch('Peliculas', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          Titulo: titulo,
          Duracion: duracion,
          'Inicio contrato': inicio,
          'Fin contrato': fin,
          Free: !!free,
          Pay: !!pay,
          VOD: !!vod,
          Derechos: derechos || []
        }
      })
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- PATCH: editar película existente ---
app.patch('/api/peliculas/:id', async (req, res) => {
  try {
    const { titulo, duracion, inicio, fin, free, pay, vod, derechos } = req.body;
    const fields = {};
    if (titulo !== undefined) fields.Titulo = titulo;
    if (duracion !== undefined) fields.Duracion = duracion;
    if (inicio !== undefined) fields['Inicio contrato'] = inicio;
    if (fin !== undefined) fields['Fin contrato'] = fin;
    if (free !== undefined) fields.Free = !!free;
    if (pay !== undefined) fields.Pay = !!pay;
    if (vod !== undefined) fields.VOD = !!vod;
    if (derechos !== undefined) fields.Derechos = derechos;
    const data = await airtableFetch(`Peliculas/${req.params.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields })
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- POST: añadir venta/distribución a una película ---
app.post('/api/ventas', async (req, res) => {
  try {
    const { peliculaId, plataforma, tipo, inicio, fin, ingreso, gasto } = req.body;
    const data = await airtableFetch('Ventas', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          Pelicula: [peliculaId],
          Plataforma: plataforma,
          Tipo: tipo,
          Inicio: inicio,
          Fin: fin,
          Ingreso: ingreso,
          Gasto: gasto
        }
      })
    });

    // Si la nueva venta es de un tipo que la película no tenía marcado, lo actualizamos
    if (tipo === 'Free' || tipo === 'Pay' || tipo === 'VOD') {
      const fieldMap = { Free: 'Free', Pay: 'Pay', VOD: 'VOD' };
      await airtableFetch(`Peliculas/${peliculaId}`, {
        method: 'PATCH',
        body: JSON.stringify({ fields: { [fieldMap[tipo]]: true } })
      });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- PATCH: editar venta existente ---
app.patch('/api/ventas/:id', async (req, res) => {
  try {
    const { plataforma, tipo, inicio, fin, ingreso, gasto } = req.body;
    const fields = {};
    if (plataforma !== undefined) fields.Plataforma = plataforma;
    if (tipo !== undefined) fields.Tipo = tipo;
    if (inicio !== undefined) fields.Inicio = inicio;
    if (fin !== undefined) fields.Fin = fin;
    if (ingreso !== undefined) fields.Ingreso = ingreso;
    if (gasto !== undefined) fields.Gasto = gasto;

    const data = await airtableFetch(`Ventas/${req.params.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields })
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- POST: añadir coste a una película ---
app.post('/api/costes', async (req, res) => {
  try {
    const { peliculaId, concepto, importe } = req.body;
    const data = await airtableFetch('Costes', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          Pelicula: [peliculaId],
          Concepto: concepto,
          Importe: importe
        }
      })
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- PATCH: editar coste existente ---
app.patch('/api/costes/:id', async (req, res) => {
  try {
    const { concepto, importe } = req.body;
    const fields = {};
    if (concepto !== undefined) fields.Concepto = concepto;
    if (importe !== undefined) fields.Importe = importe;
    const data = await airtableFetch(`Costes/${req.params.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields })
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- DELETE: borrar coste ---
app.delete('/api/costes/:id', async (req, res) => {
  try {
    const data = await airtableFetch(`Costes/${req.params.id}`, { method: 'DELETE' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor corriendo en puerto ${PORT}`));
