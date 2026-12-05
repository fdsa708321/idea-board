const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'board.json');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

if (!USE_SUPABASE && !fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

async function readFromSupabase() {
  const url = `${SUPABASE_URL}/rest/v1/idea_board?id=eq.main&select=data`;
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase GET error ${res.status}: ${text}`);
  }
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length > 0 && rows[0].data) {
    return rows[0].data;
  }
  return null;
}

async function writeToSupabase(payload) {
  const url = `${SUPABASE_URL}/rest/v1/idea_board`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify({
      id: 'main',
      data: payload,
      updated_at: payload.updatedAt
    })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase PUT error ${res.status}: ${text}`);
  }
}

function readBoardFile() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.cards)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read board.json:', err);
  }
  return null;
}

function writeBoardFile(payload) {
  const tmpFile = DATA_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, storage: USE_SUPABASE ? 'supabase' : 'file' });
});

app.get('/api/board', async (req, res) => {
  try {
    const board = USE_SUPABASE ? await readFromSupabase() : readBoardFile();
    if (!board) {
      return res.json({ empty: true });
    }
    res.json(board);
  } catch (err) {
    console.error('GET /api/board error:', err);
    res.status(500).json({ error: '보드 데이터를 불러오는 중 오류가 발생했습니다.' });
  }
});

app.put('/api/board', async (req, res) => {
  const { names, cards } = req.body || {};
  if (!Array.isArray(cards)) {
    return res.status(400).json({ error: 'cards 배열이 필요합니다.' });
  }
  const payload = {
    names: names || { me: '나', friend: '친구' },
    cards,
    updatedAt: new Date().toISOString()
  };
  try {
    if (USE_SUPABASE) {
      await writeToSupabase(payload);
    } else {
      writeBoardFile(payload);
    }
    res.json({ ok: true, updatedAt: payload.updatedAt, storage: USE_SUPABASE ? 'supabase' : 'file' });
  } catch (err) {
    console.error('PUT /api/board error:', err);
    res.status(500).json({ error: '서버 저장 중 오류가 발생했습니다.' });
  }
});

app.listen(PORT, () => {
  console.log(`아이디어 보드 서버 실행 중 (http://localhost:${PORT}) | 저장소: ${USE_SUPABASE ? 'Supabase DB' : '로컬 파일'}`);
});
