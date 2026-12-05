(() => {
  'use strict';

  const storageKey = 'kbs.research.timing.v1';
  const scanView = document.getElementById('scanView');
  const panel = document.createElement('section');
  panel.className = 'rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 space-y-2.5';
  panel.setAttribute('aria-labelledby', 'researchTimingTitle');
  panel.innerHTML = `
    <h2 id="researchTimingTitle" class="text-sm font-bold text-slate-800">จับเวลาทดลองต่อจุด</h2>
    <p class="text-xs text-slate-600">เลือกมิเตอร์แล้วจับเวลาทั้งสองวิธีในรอบเดียวกัน กดเริ่มก่อนอ่านหรือถ่ายภาพ เมื่อจดมือเสร็จให้กดหยุด ส่วนแอปจะหยุดเมื่อบันทึกสำเร็จ</p>
    <p class="text-xs font-semibold text-slate-700" data-timing-context></p>
    <dl class="grid grid-cols-2 gap-2 text-sm text-slate-800">
      <div><dt class="text-xs text-slate-600">จดมือ</dt><dd class="font-mono font-semibold" data-manual-time>—</dd></div>
      <div><dt class="text-xs text-slate-600">ใช้แอป</dt><dd class="font-mono font-semibold" data-app-time>—</dd></div>
    </dl>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" data-manual class="rounded-xl bg-slate-800 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50">เริ่มจับเวลาจดมือ</button>
      <button type="button" data-app class="rounded-xl bg-sky-700 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50">เริ่มจับเวลาใช้แอป</button>
    </div>
    <p class="text-xs text-slate-600" role="status" data-timing-status></p>
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
      <button type="button" data-cancel class="py-1 text-rose-700 disabled:opacity-50">ยกเลิกรอบที่ค้าง</button>
      <button type="button" data-export class="py-1 text-sky-800 disabled:opacity-50">ส่งออก CSV การจับเวลา</button>
    </div>
    <p class="text-xs text-slate-600">ผลจับเวลาเก็บในเบราว์เซอร์เครื่องนี้ ส่งออก CSV เพื่อสำรองและใช้วิเคราะห์</p>`;
  const timingDetails = document.createElement('details');
  timingDetails.className = 'connection timing-controls';
  const timingSummary = document.createElement('summary');
  timingSummary.textContent = 'จับเวลาทดลองต่อจุด';
  timingDetails.append(timingSummary, panel);
  scanView.firstElementChild.after(timingDetails);

  const manualButton = panel.querySelector('[data-manual]');
  const appButton = panel.querySelector('[data-app]');
  const cancelButton = panel.querySelector('[data-cancel]');
  const exportButton = panel.querySelector('[data-export]');
  const contextLabel = panel.querySelector('[data-timing-context]');
  const statusLabel = panel.querySelector('[data-timing-status]');
  const manualTime = panel.querySelector('[data-manual-time]');
  const appTime = panel.querySelector('[data-app-time]');

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey));
      if (data && Array.isArray(data.pairs)) return data;
    } catch (_) {}
    return { pairs: [], draft: null };
  }

  let data = load();
  let notice = '';

  function persist(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch (_) {
      notice = 'บันทึกเวลาบนเครื่องไม่สำเร็จ กรุณาลองอีกครั้ง';
      render();
      return false;
    }
    data = next;
    return true;
  }

  function currentContext() {
    const { date, time } = getDateTime();
    return { meter: getMeterCode(), date, shift: getShiftFromTime(time) };
  }

  function matches(left, right) {
    return left.meter === right.meter && left.date === right.date && left.shift === right.shift;
  }

  function elapsed(start, end = Date.now()) {
    return Math.max(0, end - start) / 1000;
  }

  function formatTime(seconds) {
    return seconds == null ? '—' : `${seconds.toFixed(1)} วินาที`;
  }

  function render() {
    const current = currentContext();
    const draft = data.draft;
    const context = draft || current;
    const active = draft?.active;
    const changed = draft && !matches(draft, current);
    const missingMeter = meterPointSelect.value === 'CUSTOM' && !/[a-z0-9_-]/i.test(customMeterInput.value);
    contextLabel.textContent = `${context.meter} · ${context.date} · ${getShiftLabel(context.shift)}`;
    manualTime.textContent = formatTime(active?.method === 'manual' ? elapsed(active.startedAt) : draft?.manualSeconds);
    appTime.textContent = formatTime(active?.method === 'app' ? elapsed(active.startedAt) : draft?.appSeconds);
    manualButton.textContent = active?.method === 'manual' ? 'หยุดและบันทึกเวลาจดมือ' : 'เริ่มจับเวลาจดมือ';
    manualButton.disabled = Boolean(active?.method === 'app' || draft?.manualSeconds != null || (!active && (changed || missingMeter)));
    appButton.disabled = Boolean(active || draft?.appSeconds != null || changed || missingMeter);
    cancelButton.disabled = !draft;
    exportButton.disabled = data.pairs.length === 0;

    let status = `บันทึกครบแล้ว ${data.pairs.length} คู่`;
    if (active?.method === 'app') status = 'กำลังจับเวลาใช้แอป ถ่ายภาพและบันทึกค่ามิเตอร์ลงเครื่องเพื่อจบเวลา';
    else if (active) status = 'กำลังจับเวลาจดมือ กดหยุดเมื่อจดเสร็จ';
    else if (draft) status = 'เก็บเวลาแล้วหนึ่งวิธี กรุณาจับเวลาอีกวิธีในมิเตอร์ วัน และกะเดียวกัน';
    if (changed) status = 'มิเตอร์ วัน หรือกะต่างจากรอบที่ค้าง กรุณากลับมาที่จุดเดิมหรือยกเลิกรอบ';
    if (missingMeter && !draft) status = 'กรุณาระบุรหัสจุดตรวจก่อนเริ่มจับเวลา';
    if (statusLabel.textContent !== (notice || status)) statusLabel.textContent = notice || status;
  }

  function start(method) {
    if (method === 'app' && stillOcrPending) {
      notice = 'รอให้ประมวลผลภาพปัจจุบันเสร็จก่อนเริ่มรอบใหม่';
      render();
      return;
    }
    notice = '';
    const context = currentContext();
    const startedAt = Date.now();
    const draft = data.draft || { ...context, id: crypto.randomUUID?.() || String(startedAt), startedAt, firstMethod: method };
    if (draft.active || draft[`${method}Seconds`] != null || !matches(draft, context)) return;
    if (persist({ ...data, draft: { ...draft, active: { method, startedAt } } }) && method === 'app') prepareTimedReading();
    render();
  }

  function finish(method, reading) {
    const draft = data.draft;
    if (draft?.active?.method !== method) return null;
    const context = reading ? { ...reading, shift: getShiftFromTime(reading.time) } : currentContext();
    if (!matches(draft, context)) {
      notice = 'ยังไม่บันทึกเวลารอบนี้ เพราะมิเตอร์ วัน หรือกะต่างจากตอนเริ่ม';
      render();
      return null;
    }
    const { active, ...result } = draft;
    result[`${method}Seconds`] = elapsed(active.startedAt);
    if (reading) result.recordId = reading.id;
    const complete = result.manualSeconds != null && result.appSeconds != null;
    if (!persist({ pairs: complete ? [...data.pairs, result] : data.pairs, draft: complete ? null : result })) return null;
    notice = complete
      ? `บันทึกครบหนึ่งคู่ · จดมือ ${formatTime(result.manualSeconds)} · ใช้แอป ${formatTime(result.appSeconds)}`
      : '';
    render();
    if (complete) window.dispatchEvent(new Event('research-timing-updated'));
    return result;
  }

  function exportCsv() {
    const header = ['รหัสรอบ', 'วันที่', 'กะ', 'จุดตรวจ', 'เริ่มจากวิธี', 'จดมือ (วินาที)', 'ใช้แอป (วินาที)', 'ผลต่าง (วินาที)', 'รหัสรายการมิเตอร์'];
    const csvRow = values => values.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',');
    const rows = data.pairs.map(pair => csvRow([
      pair.id, pair.date, pair.shift, pair.meter, pair.firstMethod === 'manual' ? 'จดมือ' : 'แอป',
      pair.manualSeconds.toFixed(3), pair.appSeconds.toFixed(3),
      (pair.manualSeconds - pair.appSeconds).toFixed(3), pair.recordId
    ]));
    const url = URL.createObjectURL(new Blob(['\uFEFF', [csvRow(header), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `kbs-timing-${getDateTime().date}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  manualButton.addEventListener('click', () => {
    if (data.draft?.active?.method === 'manual') finish('manual');
    else start('manual');
  });
  appButton.addEventListener('click', () => start('app'));
  cancelButton.addEventListener('click', () => {
    if (!data.draft || !window.confirm('ยกเลิกรอบนี้และล้างค่าที่จับเวลาไว้ในรอบนี้หรือไม่?')) return;
    if (persist({ ...data, draft: null })) notice = 'ยกเลิกรอบที่ค้างแล้ว';
    render();
  });
  exportButton.addEventListener('click', exportCsv);
  for (const [element, event] of [[meterPointSelect, 'change'], [customMeterInput, 'input']]) {
    element.addEventListener(event, () => { notice = ''; render(); });
  }
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) {
      data = load();
      notice = '';
      render();
      window.dispatchEvent(new Event('research-timing-updated'));
    }
  });
  window.researchTiming = {
    clearLocal: () => {
      if (!persist({pairs: [], draft: null})) return false;
      notice = '';
      render();
      return true;
    },
    isAppActive: () => data.draft?.active?.method === 'app',
    completeApp: item => finish('app', item),
    getCompletedPairs: () => data.pairs.map(pair => ({ ...pair }))
  };
  render();
  setInterval(render, 250);
})();
