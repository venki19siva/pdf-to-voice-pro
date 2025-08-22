/**
 * PDF → Voice Pro v6 (Neon Dark) - Express backend
 */
const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

let fetchFn = global.fetch;
if (typeof fetchFn !== 'function') {
  fetchFn = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
}
const gTTS = require('gtts');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const nameOK = /\.pdf$/i.test(file.originalname || '');
    const typeOK = (file.mimetype || '').toLowerCase().includes('pdf');
    cb(null, nameOK || typeOK);
  }
});

app.post('/api/extract-text', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const data = await pdfParse(req.file.buffer);
    const text = (data.text || '').trim();
    res.json({ pages: data.numpages || 0, text });
  } catch (err) {
    console.error('Extract error:', err);
    res.status(500).json({ error: 'Failed to extract text from PDF' });
  }
});

app.post('/api/translate', async (req, res) => {
  try {
    const { text, from = 'auto', to = 'en' } = req.body || {};
    if (!text || !text.trim()) return res.status(400).json({ error: 'No text to translate' });
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from||'auto')}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
    const response = await fetchFn(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!response.ok) {
      const msg = await response.text();
      console.error('Translate HTTP error:', response.status, msg.slice(0,200));
      return res.status(500).json({ error: 'Google translation request failed' });
    }
    const data = await response.json();
    const segments = Array.isArray(data?.[0]) ? data[0] : [];
    const translatedText = segments.map(s => (Array.isArray(s) ? s[0] : '')).join('');
    res.json({ translatedText });
  } catch (err) {
    console.error('Translate error:', err);
    res.status(500).json({ error: 'Translation failed' });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, lang = 'en', slow = false } = req.body || {};
    if (!text || !text.trim()) return res.status(400).json({ error: 'No text to speak' });

    const outDir = path.join(__dirname, 'tmp');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const outPath = path.join(outDir, `speech-${id}.mp3`);

    const tts = new gTTS(text, lang, slow);
    tts.save(outPath, function (err) {
      if (err) {
        console.error('TTS error:', err);
        return res.status(500).json({ error: 'TTS generation failed' });
      }
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', `attachment; filename="speech-${id}.mp3"`);
      const stream = fs.createReadStream(outPath);
      stream.pipe(res);
      stream.on('close', () => fs.unlink(outPath, () => {}));
    });
  } catch (err) {
    console.error('TTS error:', err);
    res.status(500).json({ error: 'TTS generation failed' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => console.log(`✅ Server running at http://localhost:${PORT}`));
