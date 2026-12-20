const label = document.querySelector('#offline');
const update = document.querySelector('#update');
let generation = 0;

function status(ok) {
  label.toggleAttribute('data-ready', ok);
  label.textContent = ok ? 'Siap digunakan offline' : 'Akses offline belum tersedia';
}

function verify() {
  const worker = navigator.serviceWorker.controller;
  if (!worker) return;
  const current = ++generation;
  const channel = new MessageChannel();
  const finish = ok => {
    clearTimeout(timer);
    channel.port1.close();
    if (current === generation) status(ok);
  };
  const timer = setTimeout(() => finish(false), 30000);
  channel.port1.onmessage = event => finish(event.data);
  worker.postMessage('verify', [channel.port2]);
}

async function start() {
  label.textContent = 'Menyiapkan akses offline…';
  navigator.serviceWorker.addEventListener('controllerchange', verify);
  verify();
  const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  const watch = () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && reg.active) update.hidden = false;
      if (worker.state === 'redundant' && !reg.active) status(false);
    });
  };
  reg.addEventListener('updatefound', watch);
  watch();
  if (reg.waiting && reg.active) update.hidden = false;
  if (!reg.active && !reg.installing && !reg.waiting) status(false);
  verify();
  window.addEventListener('online', () => {
    verify();
    reg.update().catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) verify();
  });
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
    navigator.storage?.persist?.().catch(() => {});
  }
}

if ('serviceWorker' in navigator) start().catch(() => navigator.serviceWorker.controller ? verify() : status(false));
