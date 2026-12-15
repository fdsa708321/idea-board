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

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    ...extra
  };
}

function normalizeHtmlFiles(card) {
  if (Array.isArray(card.htmlFiles) && card.htmlFiles.length > 0) {
    return card.htmlFiles.map((f) => ({
      name: String(f.name || 'index.html'),
      code: String(f.code || '')
    }));
  }
  if (card.htmlCode) {
    return [{
      name: String(card.htmlFilename || 'index.html'),
      code: String(card.htmlCode)
    }];
  }
  return [];
}

function splitCardPayload(card) {
  const htmlFiles = normalizeHtmlFiles(card);
  const htmlFilenames = htmlFiles.length > 0
    ? htmlFiles.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.code, 'utf8') }))
    : (Array.isArray(card.htmlFilenames) ? card.htmlFilenames : []);

  const data = {
    id: card.id,
    column: card.column || 'idea',
    author: card.author || 'me',
    favorite: Boolean(card.favorite),
    title: card.title || '',
    description: card.description || '',
    attachType: card.attachType || 'none',
    url: card.url || '',
    createdAt: card.createdAt || '',
    comments: Array.isArray(card.comments) ? card.comments : [],
    mindmap: card.mindmap || null,
    steps: Array.isArray(card.steps) ? card.steps : [],
    htmlFilenames
  };

  const htmlBytes = htmlFiles.length > 0
    ? Buffer.byteLength(JSON.stringify(htmlFiles), 'utf8')
    : Number(card.htmlBytes || 0);

  return { data, htmlFiles, htmlBytes };
}

async function supabaseFetch(relPath, options = {}) {
  const url = `${SUPABASE_URL}${relPath}`;
  const res = await fetch(url, {
    ...options,
    headers: supabaseHeaders(options.headers || {})
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase ${options.method || 'GET'} ${res.status}: ${text}`);
  }
  return res;
}

async function readMetaFromSupabase() {
  const res = await supabaseFetch('/rest/v1/idea_board?id=eq.meta&select=data');
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length > 0 && rows[0].data) {
    return {
      names: rows[0].data.names || { me: '나', friend: '친구' },
      weeklyTodos: Array.isArray(rows[0].data.weeklyTodos) ? rows[0].data.weeklyTodos : []
    };
  }
  return { names: { me: '나', friend: '친구' }, weeklyTodos: [] };
}

async function writeMetaToSupabase(metaPatch) {
  const current = await readMetaFromSupabase();
  const nextMeta = {
    names: metaPatch && metaPatch.names ? metaPatch.names : current.names,
    weeklyTodos: Array.isArray(metaPatch && metaPatch.weeklyTodos)
      ? metaPatch.weeklyTodos
      : current.weeklyTodos
  };
  await supabaseFetch('/rest/v1/idea_board', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify({
      id: 'meta',
      data: nextMeta,
      updated_at: new Date().toISOString()
    })
  });
}

async function readCardsFromSupabase() {
  const res = await supabaseFetch(
    '/rest/v1/idea_board_cards?select=id,sort_order,data,html_bytes,updated_at&order=sort_order.asc,updated_at.desc'
  );
  const rows = await res.json();
  return rows.map((row) => {
    const cardData = row.data || {};
    return {
      ...cardData,
      id: row.id,
      sortOrder: row.sort_order,
      htmlBytes: row.html_bytes || 0,
      hasRemoteHtml: (row.html_bytes || 0) > 2 || (Array.isArray(cardData.htmlFilenames) && cardData.htmlFilenames.length > 0)
    };
  });
}

async function readCardHtmlFromSupabase(cardId) {
  const res = await supabaseFetch(
    `/rest/v1/idea_board_cards?id=eq.${encodeURIComponent(cardId)}&select=html_files`
  );
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length > 0) {
    return Array.isArray(rows[0].html_files) ? rows[0].html_files : [];
  }
  return [];
}

async function upsertCardToSupabase(card, includeHtml, sortOrder = 0) {
  const { data, htmlFiles, htmlBytes } = splitCardPayload(card);
  const now = new Date().toISOString();

  if (includeHtml) {
    await supabaseFetch('/rest/v1/idea_board_cards', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({
        id: card.id,
        sort_order: sortOrder,
        data,
        html_files: htmlFiles,
        html_bytes: htmlBytes,
        updated_at: now
      })
    });
  } else {
    // Check if row exists first so we don't overwrite existing html_files
    const checkRes = await supabaseFetch(
      `/rest/v1/idea_board_cards?id=eq.${encodeURIComponent(card.id)}&select=id`
    );
    const existing = await checkRes.json();
    if (Array.isArray(existing) && existing.length > 0) {
      await supabaseFetch(`/rest/v1/idea_board_cards?id=eq.${encodeURIComponent(card.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          sort_order: sortOrder,
          data,
          updated_at: now
        })
      });
    } else {
      await supabaseFetch('/rest/v1/idea_board_cards', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          id: card.id,
          sort_order: sortOrder,
          data,
          html_files: htmlFiles,
          html_bytes: htmlBytes,
          updated_at: now
        })
      });
    }
  }
}

async function deleteCardFromSupabase(cardId) {
  await supabaseFetch(`/rest/v1/idea_board_cards?id=eq.${encodeURIComponent(cardId)}`, {
    method: 'DELETE'
  });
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
  res.json({ ok: true, storage: USE_SUPABASE ? 'supabase-v2' : 'file' });
});

app.get('/api/board', async (req, res) => {
  try {
    if (USE_SUPABASE) {
      const [meta, cards] = await Promise.all([
        readMetaFromSupabase(),
        readCardsFromSupabase()
      ]);
      if (cards.length === 0) {
        return res.json({
          empty: true,
          names: meta.names || { me: '나', friend: '친구' },
          weeklyTodos: meta.weeklyTodos || []
        });
      }
      return res.json({
        names: meta.names || { me: '나', friend: '친구' },
        weeklyTodos: meta.weeklyTodos || [],
        cards
      });
    }
    const board = readBoardFile();
    if (!board) return res.json({ empty: true });
    res.json(board);
  } catch (err) {
    console.error('GET /api/board error:', err);
    res.status(500).json({ error: err.message || '보드 데이터를 불러오는 중 오류가 발생했습니다.' });
  }
});

app.get('/api/cards/:id/html', async (req, res) => {
  try {
    const cardId = req.params.id;
    if (USE_SUPABASE) {
      const htmlFiles = await readCardHtmlFromSupabase(cardId);
      return res.json({ htmlFiles });
    }
    const board = readBoardFile();
    const card = board && Array.isArray(board.cards) ? board.cards.find((c) => c.id === cardId) : null;
    res.json({ htmlFiles: card ? normalizeHtmlFiles(card) : [] });
  } catch (err) {
    console.error('GET /api/cards/:id/html error:', err);
    res.status(500).json({ error: err.message || 'HTML 파일을 불러오는 중 오류가 발생했습니다.' });
  }
});

app.put('/api/cards/:id', async (req, res) => {
  const { card, includeHtml = false, sortOrder = 0 } = req.body || {};
  if (!card || !card.id) {
    return res.status(400).json({ error: 'card 객체가 필요합니다.' });
  }
  try {
    if (USE_SUPABASE) {
      await upsertCardToSupabase(card, Boolean(includeHtml), Number(sortOrder) || 0);
    } else {
      const board = readBoardFile() || { names: { me: '나', friend: '친구' }, cards: [] };
      const idx = board.cards.findIndex((c) => c.id === card.id);
      if (idx >= 0) {
        const existingHtml = board.cards[idx].htmlFiles;
        board.cards[idx] = includeHtml ? card : { ...card, htmlFiles: existingHtml };
      } else {
        board.cards.unshift(card);
      }
      board.updatedAt = new Date().toISOString();
      writeBoardFile(board);
    }
    res.json({ ok: true, updatedAt: new Date().toISOString() });
  } catch (err) {
    console.error('PUT /api/cards/:id error:', err);
    res.status(500).json({ error: err.message || '카드 저장 중 오류가 발생했습니다.' });
  }
});

app.delete('/api/cards/:id', async (req, res) => {
  const cardId = req.params.id;
  try {
    if (USE_SUPABASE) {
      await deleteCardFromSupabase(cardId);
    } else {
      const board = readBoardFile();
      if (board && Array.isArray(board.cards)) {
        board.cards = board.cards.filter((c) => c.id !== cardId);
        board.updatedAt = new Date().toISOString();
        writeBoardFile(board);
      }
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/cards/:id error:', err);
    res.status(500).json({ error: err.message || '카드 삭제 중 오류가 발생했습니다.' });
  }
});

app.put('/api/meta', async (req, res) => {
  const { names, weeklyTodos } = req.body || {};
  if (!names && !Array.isArray(weeklyTodos)) {
    return res.status(400).json({ error: 'names 또는 weeklyTodos가 필요합니다.' });
  }
  try {
    if (USE_SUPABASE) {
      await writeMetaToSupabase({ names, weeklyTodos });
    } else {
      const board = readBoardFile() || { names: { me: '나', friend: '친구' }, weeklyTodos: [], cards: [] };
      if (names) board.names = names;
      if (Array.isArray(weeklyTodos)) board.weeklyTodos = weeklyTodos;
      board.updatedAt = new Date().toISOString();
      writeBoardFile(board);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('PUT /api/meta error:', err);
    res.status(500).json({ error: err.message || '설정 저장 중 오류가 발생했습니다.' });
  }
});

// Legacy full-board endpoint (used for initial local-to-server push if empty)
app.put('/api/board', async (req, res) => {
  const { names, cards } = req.body || {};
  if (!Array.isArray(cards)) {
    return res.status(400).json({ error: 'cards 배열이 필요합니다.' });
  }
  try {
    if (USE_SUPABASE) {
      await writeMetaToSupabase({ names: names || { me: '나', friend: '친구' }, weeklyTodos: req.body.weeklyTodos });
      for (let i = 0; i < cards.length; i++) {
        await upsertCardToSupabase(cards[i], true, i);
      }
    } else {
      writeBoardFile({
        names: names || { me: '나', friend: '친구' },
        cards,
        updatedAt: new Date().toISOString()
      });
    }
    res.json({ ok: true, updatedAt: new Date().toISOString() });
  } catch (err) {
    console.error('PUT /api/board error:', err);
    res.status(500).json({ error: err.message || '서버 저장 중 오류가 발생했습니다.' });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`아이디어 보드 서버 실행 중 (http://localhost:${PORT}) | 저장소: ${USE_SUPABASE ? 'Supabase V2 (카드별 분리)' : '로컬 파일'}`);
  });
}

module.exports = app;
