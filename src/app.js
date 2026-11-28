import { SIZE, MAX_LAYERS, defaults, swatches, sphereUV, strokePoints, validateProject, History } from './model.js';
const STORAGE_KEY = new URLSearchParams(location.search).has('qa') ? 'kata-patina-v1-qa' : 'kata-patina-v1';
const $ = (id) => document.getElementById(id), stage = $('stage'), ctx = stage.getContext('2d'), uv = $('uv'), uctx = uv.getContext('2d'), composite = document.createElement('canvas');
composite.width = composite.height = SIZE;
const cctx = composite.getContext('2d', { willReadFrequently: true });
let p = { ...defaults }, layers = [], selected = 0, tool = 'brush', color = swatches[0], size = 32, flow = .8, tip = 'round', yaw = .4, stroke = null, drag = null, dirty = false, busy = false, frame = 0, history, texels, keyboardUV = { u: .5, v: .5 };
function say(s) { $('status').textContent = s; }
function layer(name) { const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE; return { name, canvas, visible: true, opacity: 1 }; }
function sample(blank = false) { layers = [layer('Ceramic base'), layer('Mineral flecks'), layer('Brushwork')]; const a = layers[0].canvas.getContext('2d'); a.fillStyle = blank ? '#d4d8ca' : '#bdcdb9'; a.fillRect(0, 0, SIZE, SIZE); if (!blank) {
    let seed = 71;
    const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const b = layers[1].canvas.getContext('2d');
    for (let i = 0; i < 6000; i++) {
        const x = r() * SIZE, y = r() * SIZE;
        b.fillStyle = i % 3 ? '#546f6028' : '#edf0cd40';
        b.fillRect(x, y, r() * 2 + .4, r() * 2 + .4);
    }
    const g = layers[2].canvas.getContext('2d');
    g.fillStyle = '#315e58';
    g.beginPath();
    g.moveTo(0, 240);
    for (let x = 0; x <= SIZE; x++)
        g.lineTo(x, 248 + Math.sin(x / SIZE * Math.PI * 4) * 25 + Math.sin(x / SIZE * Math.PI * 8) * 7);
    for (let x = SIZE; x >= 0; x--)
        g.lineTo(x, 335 + Math.sin(x / SIZE * Math.PI * 4 + 1) * 23);
    g.closePath();
    g.fill();
    g.strokeStyle = '#ddb779';
    g.lineWidth = 4;
    g.beginPath();
    for (let x = 0; x <= SIZE; x++)
        g.lineTo(x, 232 + Math.sin(x / SIZE * Math.PI * 4) * 25);
    g.stroke();
    g.strokeStyle = '#6d8c77';
    g.lineWidth = 2;
    for (let k = 0; k < 16; k++) {
        g.beginPath();
        g.moveTo(k * 32, 104);
        g.bezierCurveTo(k * 32 + 35, 143, k * 32 - 17, 172, k * 32 + 9, 204);
        g.stroke();
    }
    g.fillStyle = '#e2bd80';
    for (let i = 0; i < 270; i++) {
        const x = r() * SIZE, y = 263 + r() * 63;
        g.globalAlpha = .25 + r() * .65;
        g.fillRect(x, y, 1 + r() * 3, 1 + r() * 3);
    }
    g.globalAlpha = 1;
} p = { ...defaults, name: blank ? 'Untitled surface' : 'Tidal ceramic' }; selected = 2; yaw = p.yaw; }
function snapshot() { return { ...p, yaw, layers: layers.map(l => ({ name: l.name, visible: l.visible, opacity: l.opacity, png: l.canvas.toDataURL() })) }; }
async function fromProject(data) { const next = validateProject(data), built = []; for (const l of next.layers) {
    const im = new Image();
    im.src = l.png;
    await im.decode();
    if (im.width !== SIZE || im.height !== SIZE)
        throw Error('Each PNG layer must be 512 × 512.');
    const n = layer(l.name);
    n.visible = l.visible;
    n.opacity = l.opacity;
    n.canvas.getContext('2d').drawImage(im, 0, 0);
    built.push(n);
} p = { version: 1, name: next.name, roughness: next.roughness, metallic: next.metallic, yaw: next.yaw }; layers = built; yaw = next.yaw; selected = Math.min(selected, layers.length - 1); }
function saveLocal() { try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()));
    return true;
}
catch {
    say('Browser storage is full or unavailable. Download your project.');
    return false;
} }
function commit(message = 'Texture updated. Saved in this browser.') { history.push(snapshot()); dirty = true; sync(); if (saveLocal())
    say(message); }
function combine() { cctx.clearRect(0, 0, SIZE, SIZE); for (const l of layers) {
    if (l.visible) {
        cctx.globalAlpha = l.opacity;
        cctx.drawImage(l.canvas, 0, 0);
    }
} cctx.globalAlpha = 1; texels = cctx.getImageData(0, 0, SIZE, SIZE).data; uctx.clearRect(0, 0, SIZE, SIZE); uctx.drawImage(composite, 0, 0); renderSoon(); }
function sync() { for (const k of ['roughness', 'metallic']) {
    $(k).value = String(Math.round(p[k] * 100));
    $(k + '-value').textContent = Math.round(p[k] * 100) + '%';
} $('material-name').textContent = p.name; $('opacity').value = String(Math.round(layers[selected].opacity * 100)); $('opacity-value').textContent = Math.round(layers[selected].opacity * 100) + '%'; $('add').disabled = layers.length >= MAX_LAYERS; $('remove').disabled = layers.length === 1; $('up').disabled = selected === layers.length - 1; $('down').disabled = selected === 0; $('undo').disabled = busy || history.index === 0; $('redo').disabled = busy || history.index === history.states.length - 1; const container = $('layers'); container.replaceChildren(); [...layers].reverse().forEach((l, reverseIndex) => { const i = layers.length - 1 - reverseIndex, div = document.createElement('div'); div.className = 'layer' + (i === selected ? ' selected' : ''); const check = document.createElement('input'); check.type = 'checkbox'; check.checked = l.visible; check.setAttribute('aria-label', 'Show ' + l.name); check.onchange = () => { l.visible = check.checked; commit('Layer visibility changed.'); }; const btn = document.createElement('button'); btn.setAttribute('aria-pressed', String(i === selected)); btn.setAttribute('aria-label', 'Select ' + l.name); const thumb = document.createElement('img'); thumb.src = l.canvas.toDataURL(); thumb.className = 'thumb'; thumb.alt = ''; const span = document.createElement('span'); span.className = 'label'; span.textContent = l.name; btn.append(thumb, span); btn.onclick = () => { selected = i; sync(); }; const small = document.createElement('small'); small.textContent = Math.round(l.opacity * 100) + '%'; div.append(check, btn, small); container.append(div); }); combine(); }
function renderSoon() { cancelAnimationFrame(frame); frame = requestAnimationFrame(render); }
function layout() { const r = stage.getBoundingClientRect(); return { w: r.width, h: r.height, radius: Math.min(r.width * .37, r.height * .29), cx: r.width / 2, cy: r.height * .45 }; }
const globe = document.createElement('canvas');
globe.width = globe.height = 440;
const gctx = globe.getContext('2d'), pixels = gctx.createImageData(440, 440);
function render() {
    if (!texels)
        return;
    const { w, h, radius, cx, cy } = layout(), dpr = Math.min(devicePixelRatio || 1, 2);
    stage.width = Math.round(w * dpr);
    stage.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy + radius * .99);
    ctx.scale(1, .16);
    const sh = ctx.createRadialGradient(0, 0, 1, 0, 0, radius * .95);
    sh.addColorStop(0, '#091a16a0');
    sh.addColorStop(1, '#091a1600');
    ctx.fillStyle = sh;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
    const out = pixels.data, N = globe.width, c = Math.cos(yaw), s = Math.sin(yaw);
    const exponent = 14 + (1 - p.roughness) * 190;
    for (let py = 0; py < N; py++) {
        const y = 1 - (py + .5) / N * 2;
        for (let px = 0; px < N; px++) {
            const x = (px + .5) / N * 2 - 1, rr = x * x + y * y, i = (py * N + px) * 4;
            if (rr >= 1) {
                out[i + 3] = 0;
                continue;
            }
            const z = Math.sqrt(1 - rr), nx = c * x - s * z, nz = s * x + c * z, u = (Math.atan2(nz, nx) / (2 * Math.PI) + .5), v = Math.acos(y) / Math.PI, tx = Math.min(511, Math.floor(u * 512)), ty = Math.min(511, Math.floor(v * 512)), ti = (ty * 512 + tx) * 4, alpha = texels[ti + 3] / 255, light = .34 + .66 * Math.max(0, -x * .45 + y * .65 + z * .61), spec = Math.pow(Math.max(0, -x * .27 + y * .38 + z * .885), exponent) * (1 - p.roughness * .7), rim = Math.pow(1 - z, 3) * .17;
            for (let k = 0; k < 3; k++) {
                const base = texels[ti + k] * alpha + 150 * (1 - alpha);
                out[i + k] = Math.min(255, base * light * (1 - p.metallic * .3) + (255 * (1 - p.metallic) + base * p.metallic) * spec * (.45 + p.metallic * .9) + [135, 165, 143][k] * rim);
            }
            out[i + 3] = Math.round(Math.min(1, (1 - rr) * N * .5) * 255);
        }
    }
    gctx.putImageData(pixels, 0, 0);
    ctx.drawImage(globe, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.strokeStyle = '#83947b30';
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.ellipse(cx, cy + radius * 1.06, radius * 1.08, radius * .13, 0, 0, Math.PI * 2);
    ctx.stroke();
}
function chooseTool(t) { tool = t; document.querySelectorAll('[data-tool]').forEach(b => { b.classList.toggle('selected', b.dataset.tool === t); b.setAttribute('aria-pressed', String(b.dataset.tool === t)); }); stage.style.cursor = t === 'orbit' ? 'grab' : 'crosshair'; $('view-hint').textContent = t === 'orbit' ? 'Drag to turn the surface. Every angle is a new idea.' : t === 'eraser' ? 'Erase on the selected layer. The layers below stay intact.' : 'Paint directly on the sphere, or explore its UV map.'; }
function setColor(c) { color = c; $('color').value = c; $('color-value').textContent = c.toUpperCase(); document.querySelectorAll('[data-color]').forEach(b => { b.classList.toggle('selected', b.dataset.color === c); b.setAttribute('aria-pressed', String(b.dataset.color === c)); }); }
for (const c of swatches) {
    const b = document.createElement('button');
    b.style.background = c;
    b.dataset.color = c;
    b.setAttribute('aria-label', 'Use color ' + c);
    b.onclick = () => setColor(c);
    $('swatches').append(b);
}
setColor(color);
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => chooseTool(b.dataset.tool));
$('color').oninput = () => setColor($('color').value);
$('size').oninput = () => { size = Number($('size').value); $('size-value').textContent = size + ' px'; };
$('flow').oninput = () => { flow = Number($('flow').value) / 100; $('flow-value').textContent = Math.round(flow * 100) + '%'; };
$('brush-tip').onchange = () => tip = $('brush-tip').value;
for (const k of ['roughness', 'metallic']) {
    $(k).oninput = () => { p[k] = Number($(k).value) / 100; $(k + '-value').textContent = Math.round(p[k] * 100) + '%'; renderSoon(); };
    $(k).onchange = () => commit('Surface finish updated.');
}
document.querySelectorAll('[data-finish]').forEach(b => b.onclick = () => { [p.roughness, p.metallic] = ({ clay: [.9, 0], glaze: [.22, .05], metal: [.27, .92] })[b.dataset.finish]; commit('Finish applied.'); });
function stamp(point) { const l = layers[selected]; if (!l.visible) {
    say('Selected layer is hidden. Show it before painting.');
    return false;
} const c = l.canvas.getContext('2d'), x = point.u * SIZE, y = point.v * SIZE; c.save(); c.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'; c.globalAlpha = flow; c.fillStyle = color; for (const offset of [-SIZE, 0, SIZE]) {
    if (tip === 'grain' && tool !== 'eraser') {
        for (let i = 0; i < size * 2; i++) {
            const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * size / 2;
            c.fillRect(x + offset + Math.cos(a) * r, y + Math.sin(a) * r, .7 + Math.random() * 1.7, .7 + Math.random() * 1.7);
        }
    }
    else {
        c.beginPath();
        c.arc(x + offset, y, size / 2, 0, Math.PI * 2);
        c.fill();
    }
} c.restore(); return true; }
function pointFor(e, canvas) { const r = canvas.getBoundingClientRect(); if (canvas === uv)
    return { u: Math.max(0, Math.min(.99999, (e.clientX - r.left) / r.width)), v: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; const l = layout(); return sphereUV((e.clientX - r.left - l.cx) / l.radius, -(e.clientY - r.top - l.cy) / l.radius, yaw); }
for (const canvas of [stage, uv]) {
    canvas.addEventListener('pointerdown', e => { if (busy)
        return; if (canvas === stage && tool === 'orbit') {
        drag = { x: e.clientX, yaw };
        canvas.setPointerCapture(e.pointerId);
        return;
    } if (tool === 'orbit')
        return; const pt = pointFor(e, canvas); if (!pt)
        return; canvas.setPointerCapture(e.pointerId); stroke = { last: pt, changed: stamp(pt) }; combine(); });
    canvas.addEventListener('pointermove', e => { if (drag) {
        yaw = drag.yaw + (e.clientX - drag.x) * .012;
        renderSoon();
        return;
    } if (!stroke)
        return; const pt = pointFor(e, canvas); if (!pt) {
        stroke.last = null;
        return;
    } if (stroke.last)
        for (const q of strokePoints(stroke.last, pt, Math.max(1, size * .18)))
            stroke.changed = stamp(q) || stroke.changed;
    else
        stroke.changed = stamp(pt) || stroke.changed; stroke.last = pt; combine(); });
    const end = () => { if (drag) {
        drag = null;
        saveLocal();
    } if (stroke) {
        const changed = stroke.changed;
        stroke = null;
        if (changed)
            commit(tool === 'eraser' ? 'Erased from selected layer.' : 'Brushstroke saved.');
    } };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('keydown', e => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        if (canvas === stage) {
            yaw += (e.key === 'ArrowLeft' ? -.1 : e.key === 'ArrowRight' ? .1 : 0);
            renderSoon();
            saveLocal();
        }
        else {
            const d = e.shiftKey ? .05 : .01;
            keyboardUV.u = Math.max(0, Math.min(1, keyboardUV.u + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0)));
            keyboardUV.v = Math.max(0, Math.min(1, keyboardUV.v + (e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0)));
            say(`UV cursor: ${Math.round(keyboardUV.u * 512)}, ${Math.round(keyboardUV.v * 512)}. Space stamps.`);
        }
    } if (e.code === 'Space') {
        e.preventDefault();
        if (tool === 'orbit')
            chooseTool('brush');
        const pt = canvas === stage ? sphereUV(0, 0, yaw) : keyboardUV;
        if (stamp(pt))
            commit('Keyboard brush mark saved.');
    } });
}
$('reset-view').onclick = () => { yaw = .4; renderSoon(); saveLocal(); };
$('opacity').oninput = () => { layers[selected].opacity = Number($('opacity').value) / 100; $('opacity-value').textContent = $('opacity').value + '%'; combine(); };
$('opacity').onchange = () => commit('Layer opacity updated.');
$('add').onclick = () => { if (layers.length >= MAX_LAYERS)
    return; layers.push(layer('Paint ' + (layers.length + 1))); selected = layers.length - 1; commit('New transparent layer added.'); };
$('remove').onclick = () => { if (layers.length === 1)
    return; layers.splice(selected, 1); selected = Math.min(selected, layers.length - 1); commit('Layer removed. Undo is available.'); };
$('rename').onclick = () => { const name = prompt('Layer name', layers[selected].name); if (name?.trim()) {
    layers[selected].name = name.trim().slice(0, 60);
    commit('Layer renamed.');
} };
for (const [id, dir] of [['up', 1], ['down', -1]])
    $(id).onclick = () => { const next = selected + dir; if (next < 0 || next >= layers.length)
        return; [layers[selected], layers[next]] = [layers[next], layers[selected]]; selected = next; commit('Layer order updated.'); };
for (const direction of ['undo', 'redo'])
    $(direction).onclick = async () => { if (busy)
        return; busy = true; try {
        await fromProject(history[direction]());
        dirty = true;
        if (saveLocal())
            say(direction === 'undo' ? 'Undid the last edit.' : 'Redid the edit.');
    }
    catch (e) {
        say('Could not restore: ' + e.message);
    }
    finally {
        busy = false;
        sync();
    } };
function download(data, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function filename() { return p.name.replace(/[^a-z0-9_-]/gi, '-').slice(0, 50) || 'surface'; }
$('save').onclick = () => { download(JSON.stringify(snapshot()), filename() + '.patina', 'application/json'); dirty = false; say('Editable layered project downloaded.'); };
$('export').onclick = () => { const type = $('map').value, canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE; const c = canvas.getContext('2d'); if (type === 'color')
    c.drawImage(composite, 0, 0);
else {
    const v = Math.round(p[type] * 255);
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.fillRect(0, 0, SIZE, SIZE);
} canvas.toBlob(blob => { if (blob) {
    download(blob, filename() + '-' + type + '.png', 'image/png');
    say(`${type === 'color' ? 'Base color' : type} map downloaded as 512 × 512 PNG.`);
} }); };
$('open').onclick = () => $('file').click();
$('file').onchange = async (e) => { if (busy) {
    say('Please wait for the current project to finish opening.');
    e.target.value = '';
    return;
} const f = e.target.files[0]; e.target.value = ''; if (!f)
    return; try {
    if (f.size > 18000000)
        throw Error('Project must be smaller than 18 MB.');
    const data = JSON.parse(await f.text());
    if (dirty && !confirm('Replace the current surface? You can undo after opening.'))
        return;
    busy = true;
    document.querySelector('main').inert = true;
    await fromProject(data);
    commit('Layered project opened.');
}
catch (err) {
    say('Could not open: ' + err.message);
}
finally {
    busy = false;
    document.querySelector('main').inert = false;
    sync();
} };
for (const [id, blank] of [['new', true], ['sample', false]])
    $(id).onclick = () => { if (dirty && !confirm('Replace this surface? You can undo after loading.'))
        return; sample(blank); commit(blank ? 'New blank study, ready to paint.' : 'Original ceramic study loaded.'); };
window.addEventListener('keydown', e => { const editing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    $('save').click();
    return;
} if (editing)
    return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    $(e.shiftKey ? 'redo' : 'undo').click();
    return;
} if (!e.ctrlKey && !e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'b')
        chooseTool('brush');
    if (k === 'e')
        chooseTool('eraser');
    if (k === 'o')
        chooseTool('orbit');
} });
sample();
try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved)
        await fromProject(JSON.parse(saved));
}
catch {
    say('Stored project could not be restored. Starting with the original study.');
}
history = new History(snapshot());
sync();
chooseTool('brush');
new ResizeObserver(renderSoon).observe(stage);
