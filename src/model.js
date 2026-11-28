export const SIZE = 512;
export const MAX_LAYERS = 6;
export const defaults = { version: 1, name: 'Tidal ceramic', roughness: .45, metallic: .15, yaw: .4, layers: [] };
export const swatches = ['#efbc71', '#2e605d', '#b7cebb', '#ecdfc2', '#294341', '#d78058', '#526e82', '#f7f0df'];
export function sphereUV(x, y, yaw = 0) { const q = x * x + y * y; if (q > 1)
    return null; const z = Math.sqrt(1 - q), c = Math.cos(yaw), s = Math.sin(yaw), nx = c * x - s * z, nz = s * x + c * z; return { u: (Math.atan2(nz, nx) / (2 * Math.PI) + .5) % 1, v: Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI, z }; }
export function wrap(v) { return ((v % 1) + 1) % 1; }
export function strokePoints(a, b, spacing) { let dx = b.u - a.u, dy = b.v - a.v; if (dx > .5)
    dx--; if (dx < -.5)
    dx++; const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) * SIZE / spacing)); return Array.from({ length: count }, (_, i) => ({ u: wrap(a.u + dx * (i + 1) / count), v: Math.max(0, Math.min(1, a.v + dy * (i + 1) / count)) })); }
export function validateProject(raw) { const x = raw; if (!x || x.version !== 1)
    throw Error('Not a Patina Lab project.'); if (typeof x.name !== 'string' || x.name.length > 60 || !x.name.trim())
    throw Error('Invalid project name.'); for (const k of ['roughness', 'metallic'])
    if (!Number.isFinite(x[k]) || x[k] < 0 || x[k] > 1)
        throw Error('Invalid material setting.'); if (!Array.isArray(x.layers) || !x.layers.length || x.layers.length > MAX_LAYERS)
    throw Error('Projects need 1–6 layers.'); for (const l of x.layers) {
    if (typeof l.name !== 'string' || l.name.length > 60 || typeof l.visible !== 'boolean' || !Number.isFinite(l.opacity) || l.opacity < 0 || l.opacity > 1)
        throw Error('Invalid layer.');
    if (typeof l.png !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(l.png) || l.png.length > 3000000)
        throw Error('Invalid embedded PNG layer.');
} return { version: 1, name: x.name.trim(), roughness: x.roughness, metallic: x.metallic, yaw: Number.isFinite(x.yaw) ? x.yaw : 0, layers: x.layers.map(l => ({ name: l.name, visible: l.visible, opacity: l.opacity, png: l.png })) }; }
export class History {
    constructor(s) { this.states = [structuredClone(s)]; this.index = 0; }
    push(s) { this.states = this.states.slice(0, this.index + 1); this.states.push(structuredClone(s)); if (this.states.length > 21)
        this.states.shift(); this.index = this.states.length - 1; }
    undo() { if (this.index > 0)
        this.index--; return structuredClone(this.states[this.index]); }
    redo() { if (this.index < this.states.length - 1)
        this.index++; return structuredClone(this.states[this.index]); }
}
