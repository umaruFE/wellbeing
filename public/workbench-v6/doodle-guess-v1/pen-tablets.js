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
  function mount({button, notify, send, active}) {
    const hid = navigator.hid;
    const slots = [null, null];
    let disposed = false, choosing = false;
    const presence = () => slots.map(slot => !!slot?.ready);
    function update() {
      if (disposed) return;
      const connected = presence();
      const count = connected.filter(Boolean).length;
      button.textContent = ['连接手写板', '已连 1 块 · 添加手写板', '已连接 2 块手写板'][count];
      button.disabled = choosing || count === 2;
      send('tablet-state', {connected});
    }
    function read(event) {
      const index = slots.findIndex(slot => slot?.device === event.device && slot.ready);
      if (index < 0 || event.reportId !== 7 || event.data.byteLength < 7) return;
      const slot = slots[index], data = event.data;
      const flags = data.getUint8(0), down = !!(flags & 1), near = !!(flags & 32) || down;
      if (!active()) {
        if (!slot.suspended) send('tablet-reset');
        slot.suspended = true;
        slot.blocked = down;
        return;
      }
      slot.suspended = false;
      if (!down) slot.blocked = false;
      if (slot.blocked) return;
      send('tablet-input', {index, down, near, x: Math.min(1, data.getUint16(1, true) / 15999),
        y: Math.min(1, data.getUint16(3, true) / 8999)});
    }
    async function add(device) {
      if (disposed || !isPen(device) || slots.some(slot => slot?.device === device)) return;
      const index = slots.indexOf(null);
      if (index < 0) return;
      const slot = {device, ready: false, blocked: false, suspended: false};
      slots[index] = slot;
      try {
        await useDevice(device, () => { if (!disposed && slots[index] === slot && !device.opened) return device.open(); });
        if (disposed || slots[index] !== slot) return;
        device.addEventListener('inputreport', read);
        slot.ready = true;
      } catch (_) {
        if (slots[index] !== slot) return;
        slots[index] = null;
        if (!disposed) notify('手写板未能打开。请检查 USB 连接后重试。');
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
      if (!hid) { notify('请用电脑版 Chrome 或 Edge 打开课堂，再连接 Q6W。'); return; }
      choosing = true;
      try {
        const devices = await hid.requestDevice({filters: [filter]});
        const pens = devices.filter(isPen);
        if (!disposed && pens.length && pens.every(d => slots.some(s => s?.device === d))) {
          notify('这块手写板已连接。双人 PK 请再选另一块 Q6W。');
        }
        await Promise.all(pens.map(add));
      } catch (error) {
        if (!disposed && error.name !== 'NotFoundError') notify('无法连接手写板。请在浏览器的设备选择窗口中允许连接。');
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
      hid.getDevices().then(devices => Promise.all(devices.map(add))).catch(() => {});
    }
    update();
    return () => {
      disposed = true;
      button.removeEventListener('click', choose);
      hid?.removeEventListener('connect', connect);
      hid?.removeEventListener('disconnect', disconnect);
      for (const slot of slots) if (slot) remove(slot.device);
    };
  }
  window.DoodlePenTablets = Object.freeze({mount});
})();
