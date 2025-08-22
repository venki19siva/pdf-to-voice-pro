// Robust uploader + translate + TTS (v6)
const fileInput = document.getElementById('fileInput');
const dropzone = document.getElementById('dropzone');
const fileMeta = document.getElementById('fileMeta');
const progress = document.getElementById('progress');
const bar = document.getElementById('bar');

const translateBtn = document.getElementById('translateBtn');
const convertBtn = document.getElementById('convertBtn');
const sourceLang = document.getElementById('sourceLang');
const targetLang = document.getElementById('targetLang');

const textBox = document.getElementById('textBox');
const audio = document.getElementById('audio');
const downloadLink = document.getElementById('downloadLink');
const statusEl = document.getElementById('status');

// Prevent default browser file handling globally
['dragenter','dragover','dragleave','drop'].forEach(evt => {
  window.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); }, false);
});

['dragenter','dragover'].forEach(evt => {
  dropzone.addEventListener(evt, e => { e.preventDefault(); dropzone.classList.add('is-drag'); });
});
['dragleave','drop'].forEach(evt => {
  dropzone.addEventListener(evt, e => { e.preventDefault(); dropzone.classList.remove('is-drag'); });
});

dropzone.addEventListener('click', () => {
  fileInput.value = '';
  fileInput.click();
});

fileInput.addEventListener('change', () => {
  const f = fileInput.files && fileInput.files[0];
  if (f) handleFile(f);
});

dropzone.addEventListener('drop', (e) => {
  const dt = e.dataTransfer;
  let file = dt?.files?.[0] || null;
  if (!file && dt?.items?.length) {
    const item = Array.from(dt.items).find(i => i.kind === 'file');
    if (item) file = item.getAsFile();
  }
  if (file) handleFile(file);
});

function setStatus(m){ statusEl.textContent = m; }
function humanSize(bytes){
  const u=['B','KB','MB','GB']; let i=0,s=bytes; while(s>=1024 && i<u.length-1){s/=1024;i++;} return `${s.toFixed(1)} ${u[i]}`;
}
function isPDF(file){ return /\.pdf$/i.test(file.name||'') || (file.type||'').toLowerCase().includes('pdf'); }
function resetUI(){
  translateBtn.disabled = true; convertBtn.disabled = true;
  textBox.value=''; audio.removeAttribute('src');
  downloadLink.href='#'; downloadLink.setAttribute('aria-disabled','true');
  bar.style.width='0%';
}

function handleFile(file){
  if (!isPDF(file)) return setStatus('Please choose a .pdf file.');
  fileMeta.textContent = `${file.name} • ${humanSize(file.size)}`;
  setStatus('Uploading and extracting text...');
  resetUI();
  uploadAndExtract(file);
}

function uploadAndExtract(file){
  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/extract-text', true);
  xhr.responseType='json';
  xhr.upload.addEventListener('progress', e => {
    if (e.lengthComputable){ bar.style.width = Math.min(99, Math.round(e.loaded/e.total*100)) + '%'; }
  });
  xhr.onload = () => {
    bar.style.width='100%';
    if (xhr.status >= 200 && xhr.status < 300){
      const data = xhr.response || {};
      const text = (data.text || '').trim();
      if (text){
        textBox.value = text;
        setStatus(`Extraction complete (${data.pages||0} page(s)). You can edit, translate, or convert.`);
        translateBtn.disabled = false; convertBtn.disabled = false;
      } else {
        textBox.value = 'No selectable text found (this PDF may be scanned).';
        setStatus('Extraction finished but produced no selectable text.');
      }
    } else { setStatus('Failed to extract text from PDF.'); }
  };
  xhr.onerror = () => setStatus('Network error during upload.');
  const form = new FormData(); form.append('file', file); xhr.send(form);
}

translateBtn.addEventListener('click', async () => {
  const text = (textBox.value || '').trim();
  if (!text) return setStatus('No text to translate.');
  translateBtn.disabled = true; setStatus('Translating with Google…');
  try{
    const res = await fetch('/api/translate', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text, from: sourceLang.value, to: targetLang.value }) });
    if (!res.ok) throw new Error('HTTP '+res.status);
    const data = await res.json();
    const out = (data.translatedText || '').trim();
    if (out){ textBox.value = out; setStatus('Translation complete. You can edit further or convert.'); }
    else setStatus('Translation returned empty. Try again.');
  }catch(e){ console.error(e); setStatus('Translation failed.'); }
  finally{ translateBtn.disabled = false; convertBtn.disabled = (textBox.value.trim().length===0); }
});

convertBtn.addEventListener('click', async () => {
  const text = (textBox.value || '').trim();
  if (!text) return setStatus('No text to convert.');
  convertBtn.disabled = true; setStatus('Generating speech audio...');
  try{
    const res = await fetch('/api/tts', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text, lang: targetLang.value || 'en', slow: false }) });
    if (!res.ok) throw new Error('HTTP '+res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    audio.src = url; audio.load();
    downloadLink.href = url; downloadLink.setAttribute('aria-disabled','false');
    setStatus('Audio ready. You can listen or download.');
  }catch(e){ console.error(e); setStatus('TTS failed.'); }
  finally{ convertBtn.disabled = false; }
});
