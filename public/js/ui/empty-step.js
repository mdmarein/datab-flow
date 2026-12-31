// ============================================================
//  DataB Flow · ui/empty-step.js
//  Paso "Vacíos": elegir columnas, valor y filas a completar.
// ============================================================
import { $, esc } from '../modules/utils.js';
import { t } from '../modules/i18n.js';

const MAX_VALUE_OPTIONS = 30;
const SAMPLES = [4, 16, 32, 64, 0]; // 0 = todas

export function renderEmptyStep(ctx) {
  const body = $('c12-body');
  if (!body) return;
  const view = {}; // colIdx → { filter, sample }
  const viewOf = ci => (view[ci] ||= { filter: 'all', sample: SAMPLES[0] });
  const activeItems = () => ctx.items.filter(i => ctx.getActive().has(i.colIdx));

  body.innerHTML = ctx.items.length ? `
    <div style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--t2);margin-bottom:8px">${esc(t('empty.columns'))}</div>
    <div id="empty-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
      ${ctx.items.map(i => `<span class="col-chip"><label>
        <input type="checkbox" data-ci="${i.colIdx}"${ctx.getActive().has(i.colIdx) ? ' checked' : ''}><span>${esc(i.header)}</span>
        <span class="mono t-dim" style="font-size:10px">${i.emptyRows.length}</span>
        ${i.recommended ? `<span style="font-size:10px;color:var(--accent)">★ ${esc(t('homol.recommended'))}</span>` : ''}
      </label></span>`).join('')}
    </div>
    <div id="empty-table"></div>
    <div id="empty-preview"></div>`
    : `<div style="font-size:12px;color:var(--t2);padding:8px 0">${esc(t('empty.none'))}</div>`;

  // ── Tabla de columnas: valor general ──────────────────────
  function renderTable() {
    const items = activeItems();
    $('empty-table').innerHTML = items.length ? `
      <div style="font-size:12px;color:var(--t2);margin-bottom:8px">${esc(t('empty.hint'))}</div>
      <div class="twrap"><table style="width:100%;border-collapse:separate;border-spacing:0;font-size:12px">
        <thead><tr><th style="width:36px"></th><th>${esc(t('empty.col_column'))}</th><th>${esc(t('empty.col_empty'))}</th><th>${esc(t('empty.col_fill'))}</th></tr></thead>
        <tbody>${items.map(item => {
          const c = ctx.getChoice(item.colIdx);
          return `<tr data-ci="${item.colIdx}">
            <td><input type="checkbox" class="empty-all" title="${esc(t('empty.select_all'))}" style="accent-color:var(--accent)"></td>
            <td style="font-weight:500">${esc(item.header)}</td>
            <td class="mono t-dim">${esc(t('empty.count', item.emptyRows.length, item.total))}</td>
            <td>
              <select class="empty-mode">
                ${item.values.slice(0, MAX_VALUE_OPTIONS).map((v, i) => `<option value="v${i}"${c.mode === 'value' && c.value === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}
                <option value="custom"${c.mode === 'custom' ? ' selected' : ''}>${esc(t('empty.opt_custom'))}</option>
                <option value="prev"${c.mode === 'prev' ? ' selected' : ''}>${esc(t('empty.opt_prev'))}</option>
              </select>
              ${c.mode === 'custom' ? `<input type="text" class="ei empty-custom" value="${esc(c.value)}" placeholder="${esc(t('empty.custom_ph'))}" style="margin-left:6px;width:160px">` : ''}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : `<div style="font-size:12px;color:var(--t2)">${esc(t('empty.pick'))}</div>`;

    $('empty-table').querySelectorAll('tr[data-ci]').forEach(tr => {
      const item = ctx.items.find(i => i.colIdx === +tr.dataset.ci);
      tr.querySelector('.empty-all').addEventListener('change', e => {
        ctx.setChoice(item.colIdx, { selected: new Set(e.target.checked ? item.emptyRows : []) });
        renderPreview();
      });
      tr.querySelector('.empty-mode').addEventListener('change', e => {
        const sel = e.target.value;
        ctx.setChoice(item.colIdx, sel === 'custom' ? { mode: 'custom', value: '' }
          : sel === 'prev' ? { mode: 'prev' }
          : { mode: 'value', value: item.values[+sel.slice(1)] });
        renderTable();
        sync();
      });
      tr.querySelector('.empty-custom')?.addEventListener('input', e => {
        ctx.setChoice(item.colIdx, { value: e.target.value });
        sync();
      });
    });
    sync();
  }

  // ── Vista previa: una tabla por columna ───────────────────
  function renderPreview() {
    $('empty-preview').innerHTML = activeItems().map(item => {
      const { filter, sample } = viewOf(item.colIdx);
      const { selected } = ctx.getChoice(item.colIdx);
      const filtered = item.emptyRows.filter(ri => filter === 'all' || (filter === 'sel') === selected.has(ri));
      const shown = sample ? filtered.slice(0, sample) : filtered;
      const others = ctx.headers.map((h, i) => ({ h, i })).filter(c => c.i !== item.colIdx);
      const chip = (f, label) => `<button class="fb${filter === f ? ' on' : ''}" data-filter="${f}">${esc(label)}<span class="fb-cnt" data-count="${f}"></span></button>`;

      return `<div class="empty-block" data-ci="${item.colIdx}" style="margin-top:16px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
          <span style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--t2)">${esc(t('empty.preview_title', item.header))}</span>
          <span style="flex:1"></span>
          ${chip('all', t('empty.f_all'))}${chip('sel', t('empty.f_sel'))}${chip('unsel', t('empty.f_unsel'))}
        </div>
        <div class="twrap" style="max-height:300px;overflow:auto">
          <table style="width:100%;border-collapse:separate;border-spacing:0;font-size:12px">
            <thead style="position:sticky;top:0;z-index:10"><tr>
              <th style="width:36px"><input type="checkbox" class="empty-all" title="${esc(t('empty.select_all'))}" style="accent-color:var(--accent)"></th>
              <th>${esc(t('empty.row'))}</th><th>${esc(t('empty.result', item.header))}</th>
              ${others.map(c => `<th>${esc(c.h)}</th>`).join('')}
            </tr></thead>
            <tbody>${shown.map(ri => `<tr data-ri="${ri}">
              <td><input type="checkbox" class="empty-row" style="accent-color:var(--accent)"></td>
              <td class="mono t-dim">${ri + 2}</td>
              <td><input type="text" class="ei empty-cell" placeholder="${esc(t('empty.stays'))}" style="min-width:130px;font-weight:500;color:var(--accent)"></td>
              ${others.map(c => { const v = String(ctx.rows[ri][c.i] ?? '').trim(); return `<td class="t-dim" title="${esc(v)}" style="white-space:nowrap">${esc(v.length > 24 ? v.slice(0, 24) + '…' : v) || '—'}</td>`; }).join('')}
            </tr>`).join('')}</tbody>
          </table>
        </div>
        <div style="display:flex;justify-content:flex-end;align-items:center;gap:3px;margin-top:6px">
          <span style="font-size:11px;color:var(--t1);margin-right:6px">${esc(t('import.preview_count_lbl'))}</span>
          ${SAMPLES.map(n => `<button class="fb${sample === n ? ' on' : ''}" data-val="${n}">${n || '∞'}</button>`).join('')}
        </div>
      </div>`;
    }).join('');

    $('empty-preview').querySelectorAll('.empty-block').forEach(block => {
      const item = ctx.items.find(i => i.colIdx === +block.dataset.ci);
      const ci = item.colIdx;
      block.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { viewOf(ci).filter = b.dataset.filter; renderPreview(); }));
      block.querySelectorAll('[data-val]').forEach(b => b.addEventListener('click', () => { viewOf(ci).sample = +b.dataset.val; renderPreview(); }));
      block.querySelector('.empty-all').addEventListener('change', e => {
        ctx.setChoice(ci, { selected: new Set(e.target.checked ? item.emptyRows : []) });
        sync();
      });
      block.querySelectorAll('tr[data-ri]').forEach(tr => {
        const ri = +tr.dataset.ri;
        tr.querySelector('.empty-row').addEventListener('change', e => {
          const selected = new Set(ctx.getChoice(ci).selected);
          e.target.checked ? selected.add(ri) : selected.delete(ri);
          ctx.setChoice(ci, { selected });
          sync();
        });
        // Escribir en una fila la selecciona y pisa el valor general
        tr.querySelector('.empty-cell').addEventListener('input', e => {
          const { selected, overrides } = ctx.getChoice(ci);
          ctx.setChoice(ci, { selected: new Set(selected).add(ri), overrides: { ...overrides, [ri]: e.target.value } });
          sync();
        });
      });
    });
    sync();
  }

  // Actualiza valores, tildes y contadores sin reconstruir los inputs
  function sync() {
    for (const item of activeItems()) {
      const { selected } = ctx.getChoice(item.colIdx);
      const n = selected.size;
      const filled = ctx.preview(item.colIdx);
      const block = body.querySelector(`.empty-block[data-ci="${item.colIdx}"]`);
      for (const box of body.querySelectorAll(`[data-ci="${item.colIdx}"] .empty-all`)) {
        box.checked = n === item.emptyRows.length;
        box.indeterminate = n > 0 && n < item.emptyRows.length;
      }
      if (!block) continue;
      const counts = { all: item.emptyRows.length, sel: n, unsel: item.emptyRows.length - n };
      block.querySelectorAll('[data-count]').forEach(el => el.textContent = counts[el.dataset.count]);
      block.querySelectorAll('tr[data-ri]').forEach(tr => {
        const ri = +tr.dataset.ri;
        tr.querySelector('.empty-row').checked = selected.has(ri);
        const input = tr.querySelector('.empty-cell');
        if (input !== document.activeElement) input.value = filled.get(ri) || '';
      });
    }
  }

  body.querySelectorAll('#empty-chips input').forEach(cb => cb.addEventListener('change', () => {
    ctx.setActive(+cb.dataset.ci, cb.checked);
    renderTable();
    renderPreview();
  }));
  if (ctx.items.length) { renderTable(); renderPreview(); }

  $('c12-actions').innerHTML = `
    <button class="btn btn-skip btn-sm" id="btn-skip12">${esc(t('misc.skip'))}</button>
    <button class="btn btn-p btn-sm" id="btn-next12">${esc(t('misc.continuar'))} ›</button>`;
  $('btn-skip12').addEventListener('click', ctx.onSkip);
  $('btn-next12').addEventListener('click', ctx.onApply);
}
