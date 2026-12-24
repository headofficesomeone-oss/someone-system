import { CONFIG } from './config.js';
import { diagnose } from './diagnostics.js';
const el = (id) => document.getElementById(id);
let busy = false;

function run() {
  if (busy) return;
  busy = true;
  el('run').disabled = true;
  el('status').textContent = '端末内の診断中…';
  el('status').className = 'status';
  // 先に状態表示を更新する。バックグラウンドでは実行を待つ。
  requestAnimationFrame(() => setTimeout(() => {
    const start = performance.now();
    try {
      const env = {
        pageVersion: document.querySelector('meta[name="common-core-version"]')?.content,
        protocol: location.protocol,
        secureContext: window.isSecureContext,
        styleVersion: getComputedStyle(document.documentElement).getPropertyValue('--core-version').trim()
      };
      const results = diagnose(env);
      const rows = results.map(({label, ok}) => {
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = label;
        const state = document.createElement('strong');
        state.className = ok ? 'ok' : 'ng';
        state.textContent = ok ? 'OK' : 'NG';
        li.append(name, state);
        return li;
      });
      el('results').replaceChildren(...rows);
      const good = results.filter(x => x.ok).length;
      const all = good === results.length;
      el('summary').textContent = `${good} / ${results.length} 項目 OK`;
      el('version').textContent = 'Ver.' + CONFIG.version;
      el('mode').textContent = '開発';
      el('connection').textContent = '接続禁止（未接続）';
      el('duration').textContent = (performance.now()-start).toFixed(1) + ' ms';
      el('status').textContent = all ? '起動確認 OK' : '確認が必要な項目があります。';
      el('status').className = 'status ' + (all ? 'ok' : 'ng');
    } catch {
      el('status').textContent = '診断できませんでした。再実行してください。';
      el('status').className = 'status ng';
      el('summary').textContent = '診断中断';
      el('results').replaceChildren();
      el('duration').textContent = '—';
    } finally {
      busy = false;
      el('run').disabled = false;
    }
  }, 0));
}
el('run').addEventListener('click', run);
run();
