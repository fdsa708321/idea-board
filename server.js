const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'board.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function readBoard() {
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

function writeBoard(data) {
  const payload = {
    names: data.names || { me: '나', friend: '친구' },
    cards: Array.isArray(data.cards) ? data.cards : [],
    updatedAt: new Date().toISOString()
  };
  const tmpFile = DATA_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
  return payload;
}

// 현재 보드 데이터 조회
app.get('/api/board', (req, res) => {
  const board = readBoard();
  if (!board) {
    return res.json({ empty: true });
  }
  res.json(board);
});

// 보드 데이터 저장 및 동기화
app.put('/api/board', (req, res) => {
  const { names, cards } = req.body || {};
  if (!Array.isArray(cards)) {
    return res.status(400).json({ error: 'cards 배열이 필요합니다.' });
  }
  try {
    const saved = writeBoard({ names, cards });
    res.json({ ok: true, updatedAt: saved.updatedAt });
  } catch (err) {
    console.error('Failed to save board.json:', err);
    res.status(500).json({ error: '서버 저장 중 오류가 발생했습니다.' });
  }
});

app.listen(PORT, () => {
  console.log(`아이디어 보드 서버가 실행 중입니다: http://localhost:${PORT}`);
});
