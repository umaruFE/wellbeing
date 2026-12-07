// Q6W digitizer report 7 (USB 28bd:2901). WebHID omits the report ID from data.
(function () {
  'use strict';
  const filter = {vendorId: 0x28bd, productId: 0x2901, usagePage: 0x0d, usage: 0x02};
  // Serialize close/open when a teacher leaves one case and immediately opens the next.
  const operations = new WeakMap();
  function useDevice(device, operation) {
    const next = (operations.get(device) || Promise.resolve()).then(operation);
    operations.set(device, next.catch(() => {}));
    return next;
  }
  function isPen(device) {
    return device.vendorId === filter.vendorId && device.productId === filter.productId &&
      device.collections.some(c => c.usagePage === filter.usagePage && c.usage === filter.usage);
  }
  // Use the layout advertised by this pen interface. HID coordinates are bit-packed and little-endian.
  function penReports(device) {
    const layouts = new Map();
    function visit(collection) {
      for (const report of collection.inputReports || []) {
        if (!report.items?.length) continue;
        const fields = new Map();
        let offset = 0;
        for (const item of report.items) {
          const size = item.reportSize, count = item.reportCount;
          if (!item.isConstant && !item.isArray && size > 0 && size <= 32) {
            for (let i = 0; i < count; i++) {
              const usage = item.isRange ? item.usageMinimum + i : item.usages?.[i];
              if (usage) fields.set(usage, {offset: offset + i * size, size, min: item.logicalMinimum, max: item.logicalMaximum});
            }
          }
          offset += size * count;
        }
        const x = fields.get(0x10030), y = fields.get(0x10031), tip = fields.get(0xd0042);
        const pressure = fields.get(0xd0030), range = fields.get(0xd0032);
        if (x && y && x.max > x.min && y.max > y.min && (tip || pressure)) {
          layouts.set(report.reportId, {x, y, tip, range, pressure, bytes: Math.ceil(offset / 8)});
        }
      }
      (collection.children || []).forEach(visit);
    }
    device.collections.filter(c => c.usagePage === filter.usagePage && c.usage === filter.usage).forEach(visit);
    return layouts;
  }
  function readField(data, field) {
    let value = 0;
    for (let i = 0; i < field.size; i++) {
      const bit = field.offset + i;
      value += ((data.getUint8(bit >> 3) >> (bit % 8)) & 1) * 2 ** i;
    }
    return field.min < 0 && value >= 2 ** (field.size - 1) ? value - 2 ** field.size : value;
  }
  function pressureContact(slot, value, min, max) {
    // Ignore idle noise, with a smaller release threshold to keep a light stroke continuous.
    const start = Math.min(2, Math.max(1, Math.ceil((max - min) * 0.0005)));
    return max > min && value - min >= (slot.down ? 1 : start);
  }
  function decode(slot, {reportId, data}) {
    const layout = slot.layouts.get(reportId);
    if (layout) {
      if (data.byteLength < layout.bytes) return null;
      const axis = field => Math.max(0, Math.min(1, (readField(data, field) - field.min) / (field.max - field.min)));
      const inRange = !layout.range || !!readField(data, layout.range);
      const pressure = layout.pressure;
      const value = pressure ? readField(data, pressure) : null;
      const down = !!(layout.tip && readField(data, layout.tip)) ||
        !!(inRange && pressure && pressureContact(slot, value, pressure.min, pressure.max));
      return {x: axis(layout.x), y: axis(layout.y), down, near: down || inRange,
        pressure: pressure ? Math.max(0,value-pressure.min) : null, maximum: pressure ? pressure.max-pressure.min : null};
    }
    // The wired Q6W's standard pen report, for browsers that omit report item details.
    if (slot.layouts.size || reportId !== 7 || data.byteLength < 7) return null;
    const flags = data.getUint8(0), inRange = !!(flags & 32);
    const pressure = data.getUint16(5, true) & 0x3fff;
    const down = !!(flags & 1) || (inRange && pressureContact(slot, pressure, 0, 16383));
    return {x: Math.min(1, data.getUint16(1, true) / 15999), y: Math.min(1, data.getUint16(3, true) / 8999),
      down, near: down || inRange, pressure, maximum: 16383};
  }
  function mount({button, send, active}) {
    const hid = navigator.hid;
    const slots = [null, null];
    const group = button.parentElement;
    const status = group.querySelector('[data-tablet-status]') || document.createElement('span');
    const signals = group.querySelector('[data-tablet-signal]') || document.createElement('span');
    if (!status.parentNode) { status.dataset.tabletStatus = ''; button.before(status); }
    if (!signals.parentNode) { signals.dataset.tabletSignal = ''; status.after(signals); }
    let feedback = '';
    function setFeedback(message) {
      feedback = message;
      showSignal();
    }
    function showSignal() {
      const labels = slots.flatMap((slot, i) =>
        slot?.ready ? [(i + 1) + ' 号板' + slot.signal] : []);
      const summary = '手写板已连接 ' + labels.length + '/2 块';
      const detail = feedback || (slots.some(slot => slot && !slot.ready) ? '正在打开 Q6W…' : '');
      const next = detail ? summary + ' · ' + detail : summary;
      if (status.textContent !== next) status.textContent = next;
      const details = labels.join('\n');
      if (signals.textContent !== details) signals.textContent = details;
      signals.hidden = !details;
    }
    let disposed = false, choosing = false;
    const presence = () => slots.map(slot => !!slot?.ready);
    function update() {
      if (disposed) return;
      const connected = presence();
      const count = connected.filter(Boolean).length;
      button.textContent = ['连接手写板', '已连 1 块 · 添加手写板', '已连接 2 块手写板'][count];
      button.disabled = choosing || count === 2;
      showSignal();
      send('tablet-state', {connected});
    }
    function read(event) {
      const index = slots.findIndex(slot => slot?.device === event.currentTarget && slot.ready);
      if (index < 0) return;
      const slot = slots[index], sample = decode(slot, event);
      if (!sample) {
        if (slot.signal === '待移动') { slot.signal = '已通信，待笔信号'; showSignal(); }
        return;
      }
      const {down, near} = sample;
      slot.down = down;
      const signal = down ? '已落笔' : near ? '已移动' : '已抬笔';
      if (signal !== slot.signal) {
        slot.signal = signal;
        showSignal();
      }
      if (!active()) {
        if (!slot.suspended) send('tablet-reset');
        slot.suspended = true;
        slot.blocked = down;
        return;
      }
      slot.suspended = false;
      if (!down) slot.blocked = false;
      if (slot.blocked) return;
      send('tablet-input', {index, ...sample});
    }
    async function add(device) {
      if (disposed || !isPen(device) || slots.some(slot => slot?.device === device)) return;
      const index = slots.indexOf(null);
      if (index < 0) return;
      const slot = {device, signal: '待移动', ready: false, blocked: false, suspended: false};
      slots[index] = slot;
      if (!choosing) feedback = '';
      showSignal();
      try {
        slot.layouts = penReports(device);
        await useDevice(device, () => { if (!disposed && slots[index] === slot && !device.opened) return device.open(); });
        if (disposed || slots[index] !== slot) return;
        device.addEventListener('inputreport', read);
        slot.ready = true;
      } catch (error) {
        if (slots[index] !== slot) return;
        slots[index] = null;
        if (!disposed) setFeedback('Q6W 已授权，打开失败（' + (error.name || '设备错误') + '）。请重新连接。');
      }
      update();
    }
    function remove(device) {
      const index = slots.findIndex(slot => slot?.device === device);
      if (index < 0) return;
      slots[index] = null;
      device.removeEventListener('inputreport', read);
      useDevice(device, () => { if (device.opened) return device.close(); });
      update();
    }
    async function choose() {
      if (choosing || disposed) return;
      if (!hid) { setFeedback('请用电脑版 Chrome 或 Edge 连接 Q6W。'); return; }
      choosing = true;
      setFeedback('请在设备列表中选择 Q6W，再点「连接」。');
      button.disabled = true;
      try {
        const devices = await hid.requestDevice({filters: [filter]});
        if (disposed) return;
        const pens = devices.filter(isPen);
        if (!devices.length) { setFeedback('未选择设备。'); return; }
        if (!pens.length) { setFeedback('已选择设备，但浏览器没有提供可读取的 Q6W 笔接口。'); return; }
        if (pens.every(d => slots.some(s => s?.device === d && s.ready))) {
          setFeedback('这块 Q6W 已连接，请在列表中选择另一块。');
          return;
        }
        setFeedback('');
        await Promise.all(pens.map(add));
        if (!disposed && pens.length && !document.hidden) {
          button.closest('.doodle-session')?.querySelector('.doodle-runtime-frame')?.focus({preventScroll: true});
        }
      } catch (error) {
        if (!disposed) setFeedback(error.name === 'NotFoundError' ? '未选择设备。' :
          '未能获取设备授权（' + (error.name || '浏览器错误') + '）。请点「连接手写板」重试。');
      } finally {
        choosing = false;
        update();
      }
    }
    const connect = event => { void add(event.device); };
    const disconnect = event => remove(event.device);
    button.addEventListener('click', choose);
    if (hid) {
      hid.addEventListener('connect', connect);
      hid.addEventListener('disconnect', disconnect);
      hid.getDevices().then(devices => Promise.all(devices.map(add))).catch(() => {
        if (!disposed && !choosing && !slots.some(Boolean) && !feedback) setFeedback('无法读取已授权设备，请点「连接手写板」。');
      });
    } else feedback = '请用电脑版 Chrome 或 Edge 连接 Q6W。';
    update();
    return () => {
      disposed = true;
      status.textContent = '正在准备手写板连接…';
      signals.textContent = '';
      signals.hidden = true;
      button.removeEventListener('click', choose);
      hid?.removeEventListener('connect', connect);
      hid?.removeEventListener('disconnect', disconnect);
      for (const slot of slots) if (slot) remove(slot.device);
    };
  }
  window.DoodlePenTablets = Object.freeze({mount});
})();
