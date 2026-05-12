const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = 3000;
const DATA_DIR = path.join(__dirname, 'data');

// ─── 中间件 ──────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// 确保 data 目录存在
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ─── 工具函数 ──────────────────────────────────────────────────────────
function readJson(file, fallback) {
  const fp = path.join(DATA_DIR, file);
  if (!fs.existsSync(fp)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(fp, 'utf-8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  const fp = path.join(DATA_DIR, file);
  fs.writeFileSync(fp, JSON.stringify(data, null, 2), 'utf-8');
}

// CSV 行转义：字段含逗号、引号、换行时用双引号包裹
function csvEscape(val) {
  const s = String(val == null ? '' : val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

// CSV 行解析（处理引号内逗号）
function parseCsvLine(line) {
  const result = [];
  let cur = '', inQuote = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      if (inQuote && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuote = !inQuote;
    } else if (line[i] === ',' && !inQuote) {
      result.push(cur.trim()); cur = '';
    } else {
      cur += line[i];
    }
  }
  result.push(cur.trim());
  return result;
}

// ─── API：生产规格 ────────────────────────────────────────────────────
app.get('/api/specs', (req, res) => {
  res.json(readJson('production-specs.json', []));
});

app.put('/api/specs', (req, res) => {
  writeJson('production-specs.json', req.body);
  res.json({ ok: true });
});

// ─── API：耗材类型 ────────────────────────────────────────────────────
app.get('/api/materials', (req, res) => {
  res.json(readJson('material-options.json', ['PLA', 'PETG', 'ABS', 'TPU', '树脂', '尼龙', '其他']));
});

app.put('/api/materials', (req, res) => {
  writeJson('material-options.json', req.body);
  res.json({ ok: true });
});

// ─── API：打印任务（CSV 存储）────────────────────────────────────────
const TASK_HEADER = 'rowId,orderNo,productCode,productName,qty,discIndex,discName,duration,materials,craft,orderTime,remark,urgent,status';

app.get('/api/tasks', (req, res) => {
  const fp = path.join(DATA_DIR, 'print-tasks.csv');
  if (!fs.existsSync(fp)) return res.json([]);

  const lines = fs.readFileSync(fp, 'utf-8').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return res.json([]);

  const tasks = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    if (cells.length < 14) continue;
    tasks.push({
      rowId: cells[0],
      orderNo: cells[1],
      productCode: cells[2],
      productName: cells[3],
      qty: parseInt(cells[4]) || 1,
      discIndex: cells[5],
      discName: cells[6],
      duration: parseInt(cells[7]) || 0,
      materials: cells[8] ? cells[8].split(',') : [],
      craft: cells[9],
      orderTime: parseInt(cells[10]) || 0,
      remark: cells[11],
      urgent: cells[12] === 'true',
      status: cells[13] || 'pending'
    });
  }
  res.json(tasks);
});

app.put('/api/tasks', (req, res) => {
  const fp = path.join(DATA_DIR, 'print-tasks.csv');
  const lines = [TASK_HEADER];
  for (const t of req.body) {
    lines.push([
      csvEscape(t.rowId), csvEscape(t.orderNo), csvEscape(t.productCode),
      csvEscape(t.productName), t.qty, csvEscape(t.discIndex), csvEscape(t.discName),
      t.duration, csvEscape(t.materials?.join(',') || ''), csvEscape(t.craft), t.orderTime,
      csvEscape(t.remark), t.urgent ? 'true' : 'false', csvEscape(t.status)
    ].join(','));
  }
  fs.writeFileSync(fp, lines.join('\n'), 'utf-8');
  res.json({ ok: true });
});

// ─── API：已导入订单号集合 ────────────────────────────────────────────
app.get('/api/imported', (req, res) => {
  res.json(readJson('imported-order-nos.json', []));
});

app.put('/api/imported', (req, res) => {
  writeJson('imported-order-nos.json', req.body);
  res.json({ ok: true });
});

// ─── API：操作密码 ────────────────────────────────────────────────────
app.get('/api/password', (req, res) => {
  res.json(readJson('password.json', { hash: '', salt: '' }));
});

app.post('/api/password', (req, res) => {
  const { action, password } = req.body;
  const current = readJson('password.json', { hash: '', salt: '' });

  if (action === 'set') {
    const salt = crypto.randomBytes(8).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('hex');
    writeJson('password.json', { hash, salt });
    return res.json({ ok: true });
  }

  if (action === 'verify') {
    if (!current.salt) return res.json({ ok: false, msg: '未设置密码' });
    const hash = crypto.pbkdf2Sync(password, current.salt, 1000, 32, 'sha256').toString('hex');
    return res.json({ ok: hash === current.hash });
  }

  res.status(400).json({ error: 'action must be set or verify' });
});

// ─── 启动 ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`订单生产打印管理系统已启动`);
  console.log(`访问地址: http://localhost:${PORT}`);
  console.log(`数据目录: ${DATA_DIR}`);
});
