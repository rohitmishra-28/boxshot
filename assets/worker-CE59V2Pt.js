// \0rolldown/runtime.js
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod, mod.exports), cb = null), mod.exports);
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") {
		for (let key of __getOwnPropNames(from)) if (!__hasOwnProp.call(to, key) && key !== except) {
			desc = __getOwnPropDesc(from, key);
			__defProp(to, key, {
				get: desc && desc.get && !desc.configurable ? desc.get : () => from[key],
				enumerable: !desc || desc.enumerable
			});
		}
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
// src/engine/cv.js
let cv;
const setCv = (x) => {
	cv = x;
};
const getCv = () => cv;
const img = (w, h, c = 1, Type = Uint8Array) => ({
	w,
	h,
	c,
	data: new Type(w * h * c)
});
const typeOf = (p) => cv[`CV_${p.data instanceof Float32Array ? "32F" : "8U"}C${p.c}`];
const kept = /* @__PURE__ */ new WeakMap();
const release = (p) => {
	kept.get(p)?.delete();
	kept.delete(p);
};
function toMat(p) {
	if (kept.has(p)) return kept.get(p);
	const m = new cv.Mat(p.h, p.w, typeOf(p));
	(p.data instanceof Float32Array ? m.data32F : m.data).set(p.data);
	if (p.keep) kept.set(p, m);
	return m;
}
function fromMat(m) {
	const float = m.depth() === cv.CV_32F;
	return {
		w: m.cols,
		h: m.rows,
		c: m.channels(),
		data: float ? new Float32Array(m.data32F) : new Uint8Array(m.data)
	};
}
function op(p, fn) {
	const a = toMat(p), b = new cv.Mat();
	try {
		fn(a, b);
		return fromMat(b);
	} finally {
		b.delete();
		if (!p.keep) a.delete();
	}
}
const blur = (p, sx, sy = sx) => op(p, (a, b) => cv.GaussianBlur(a, b, new cv.Size(0, 0), sx, sy));
const gray = (p) => op(p, (a, b) => cv.cvtColor(a, b, cv.COLOR_RGB2GRAY));
const resize = (p, w, h, area = true) => op(p, (a, b) => cv.resize(a, b, new cv.Size(w, h), 0, 0, area ? cv.INTER_AREA : cv.INTER_CUBIC));
function dilate(p, k, round = false, times = 1) {
	const e = cv.getStructuringElement(round ? cv.MORPH_ELLIPSE : cv.MORPH_RECT, new cv.Size(k, k));
	try {
		return op(p, (a, b) => cv.dilate(a, b, e, new cv.Point(-1, -1), times));
	} finally {
		e.delete();
	}
}
function warp(p, M, w, h, { inverse = false, cubic = false, edge = false, fill = [
	0,
	0,
	0,
	0
] } = {}) {
	const m = cv.matFromArray(3, 3, cv.CV_64F, M);
	try {
		return op(p, (a, b) => cv.warpPerspective(a, b, m, new cv.Size(w, h), (cubic ? cv.INTER_CUBIC : cv.INTER_LINEAR) | (inverse ? cv.WARP_INVERSE_MAP : 0), edge ? cv.BORDER_REPLICATE : cv.BORDER_CONSTANT, new cv.Scalar(...fill)));
	} finally {
		m.delete();
	}
}
function polygon(w, h, pts, v = 255) {
	const m = cv.Mat.zeros(h, w, cv.CV_8U), p = cv.matFromArray(pts.length, 1, cv.CV_32SC2, pts.flat().map(Math.round));
	try {
		cv.fillConvexPoly(m, p, new cv.Scalar(v));
		return fromMat(m);
	} finally {
		m.delete();
		p.delete();
	}
}
function components(p) {
	const a = toMat(p), lab = new cv.Mat(), st = new cv.Mat(), ce = new cv.Mat();
	try {
		return {
			n: cv.connectedComponentsWithStats(a, lab, st, ce, 8, cv.CV_32S),
			labels: new Int32Array(lab.data32S),
			stats: new Int32Array(st.data32S)
		};
	} finally {
		for (const m of [
			a,
			lab,
			st,
			ce
		]) m.delete();
	}
}
function crop(p, x0, y0, x1, y1) {
	const o = img(x1 - x0, y1 - y0, p.c, p.data.constructor);
	for (let y = y0; y < y1; y++) o.data.set(p.data.subarray((y * p.w + x0) * p.c, (y * p.w + x1) * p.c), (y - y0) * o.w * p.c);
	return o;
}
function percentile(values, q) {
	const s = Float32Array.from(values).sort();
	if (!s.length) return 0;
	const i = (s.length - 1) * q / 100, f = Math.floor(i);
	return s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (i - f);
}
function random(seed) {
	return () => {
		seed |= 0;
		seed = seed + 0x6d2b79f5 | 0;
		let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const quadSize = (q) => [Math.max((dist(q[0], q[1]) + dist(q[3], q[2])) / 2, 1), Math.max((dist(q[0], q[3]) + dist(q[1], q[2])) / 2, 1)];
const rect = (x0, y0, x1, y1) => [
	[x0, y0],
	[x1, y0],
	[x1, y1],
	[x0, y1]
];
const bounds = (q) => {
	const x = q.map((p) => p[0]), y = q.map((p) => p[1]);
	return [
		Math.min(...x),
		Math.min(...y),
		Math.max(...x),
		Math.max(...y)
	];
};
const centre = (q) => [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length];
function solve(A, b) {
	const n = A.length, m = A.map((r, i) => [...r, ...[].concat(b[i])]);
	for (let c = 0; c < n; c++) {
		let p = c;
		for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
		[m[c], m[p]] = [m[p], m[c]];
		const d = Math.abs(m[c][c]) < 1e-12 ? 1e-12 : m[c][c];
		for (let r = 0; r < n; r++) {
			if (r === c) continue;
			const f = m[r][c] / d;
			if (f) for (let k = c; k < m[r].length; k++) m[r][k] -= f * m[c][k];
		}
	}
	return m.map((r, i) => r.slice(n).map((v) => v / (Math.abs(r[i]) < 1e-12 ? 1e-12 : r[i])));
}
function homography(src, dst) {
	const A = [], b = [];
	src.forEach(([x, y], i) => {
		const [u, v] = dst[i];
		A.push([
			x,
			y,
			1,
			0,
			0,
			0,
			-u * x,
			-u * y
		], [
			0,
			0,
			0,
			x,
			y,
			1,
			-v * x,
			-v * y
		]);
		b.push(u, v);
	});
	return [...solve(A, b).map((r) => r[0]), 1];
}
const mul = (a, b) => {
	const o = [];
	for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]);
	return o;
};
function invert(m) {
	return solve([
		m.slice(0, 3),
		m.slice(3, 6),
		m.slice(6, 9)
	], [
		[
			1,
			0,
			0
		],
		[
			0,
			1,
			0
		],
		[
			0,
			0,
			1
		]
	]).flat();
}
const apply = (H, pts) => pts.map(([x, y]) => {
	const w = H[6] * x + H[7] * y + H[8];
	return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
});
const localToImage = (q) => {
	const [w, h] = quadSize(q);
	return homography(rect(0, 0, w, h), q);
};
const shift = (q, dx, dy) => q.map(([x, y]) => [x - dx, y - dy]);
function convex(q) {
	let sign = 0;
	for (let i = 0; i < 4; i++) {
		const [a, b, c] = [
			q[i],
			q[(i + 1) % 4],
			q[(i + 2) % 4]
		], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
		if (Math.abs(z) < 1 || sign && Math.sign(z) !== sign) return false;
		sign = Math.sign(z);
	}
	return true;
}
function contains(poly, [x, y]) {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [a, b] = poly[i], [c, d] = poly[j];
		if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
	}
	return inside;
}
var UserError = class extends Error {};
// src/engine/fontlist.js
var fontlist_default = [
	["Anton Regular", "anton-latin-400-normal.woff2"],
	["Archivo Black Regular", "archivo-black-latin-400-normal.woff2"],
	["Archivo Bold", "archivo-100-700.woff2"],
	["Archivo Expanded Black", "archivo-125-900.woff2"],
	["Archivo Expanded Bold", "archivo-125-700.woff2"],
	["Archivo Expanded ExtraBold", "archivo-125-800.woff2"],
	["Archivo Expanded Medium", "archivo-125-500.woff2"],
	["Archivo Expanded Regular", "archivo-125-400.woff2"],
	["Archivo Expanded SemiBold", "archivo-125-600.woff2"],
	["Archivo Extra Condensed Black", "archivo-62-900.woff2"],
	["Archivo Extra Condensed Bold", "archivo-62-700.woff2"],
	["Archivo Extra Condensed Medium", "archivo-62-500.woff2"],
	["Archivo ExtraBold", "archivo-100-800.woff2"],
	["Archivo Medium", "archivo-100-500.woff2"],
	["Archivo Narrow Bold", "archivo-narrow-latin-700-normal.woff2"],
	["Archivo Narrow Regular", "archivo-narrow-latin-400-normal.woff2"],
	["Archivo Regular", "archivo-100-400.woff2"],
	["Archivo Semi Expanded Black", "archivo-112-900.woff2"],
	["Archivo Semi Expanded Bold", "archivo-112-700.woff2"],
	["Archivo Semi Expanded ExtraBold", "archivo-112-800.woff2"],
	["Archivo Semi Expanded Medium", "archivo-112-500.woff2"],
	["Archivo Semi Expanded Regular", "archivo-112-400.woff2"],
	["Archivo Semi Expanded SemiBold", "archivo-112-600.woff2"],
	["Archivo SemiBold", "archivo-100-600.woff2"],
	["Arimo Bold", "arimo-latin-700-normal.woff2"],
	["Arimo Medium", "arimo-latin-500-normal.woff2"],
	["Arimo Regular", "arimo-latin-400-normal.woff2"],
	["Arimo SemiBold", "arimo-latin-600-normal.woff2"],
	["Barlow Bold", "barlow-latin-700-normal.woff2"],
	["Barlow Condensed Bold", "barlow-condensed-latin-700-normal.woff2"],
	["Barlow Condensed Medium", "barlow-condensed-latin-500-normal.woff2"],
	["Barlow Medium", "barlow-latin-500-normal.woff2"],
	["Barlow Regular", "barlow-latin-400-normal.woff2"],
	["Bebas Neue Regular", "bebas-neue-latin-400-normal.woff2"],
	["Carlito Bold", "carlito-latin-700-normal.woff2"],
	["Carlito Regular", "carlito-latin-400-normal.woff2"],
	["Courier Prime Bold", "courier-prime-latin-700-normal.woff2"],
	["Courier Prime Regular", "courier-prime-latin-400-normal.woff2"],
	["Cousine Bold", "cousine-latin-700-normal.woff2"],
	["Cousine Regular", "cousine-latin-400-normal.woff2"],
	["DM Sans Bold", "dm-sans-latin-700-normal.woff2"],
	["DM Sans Regular", "dm-sans-latin-400-normal.woff2"],
	["Encode Sans Condensed Bold", "encode-sans-condensed-latin-700-normal.woff2"],
	["Encode Sans Condensed Medium", "encode-sans-condensed-latin-500-normal.woff2"],
	["Encode Sans Expanded Black", "encode-sans-expanded-latin-900-normal.woff2"],
	["Encode Sans Expanded Bold", "encode-sans-expanded-latin-700-normal.woff2"],
	["Encode Sans Expanded Regular", "encode-sans-expanded-latin-400-normal.woff2"],
	["Encode Sans Expanded SemiBold", "encode-sans-expanded-latin-600-normal.woff2"],
	["Exo 2 Bold", "exo-2-latin-700-normal.woff2"],
	["Exo 2 Medium", "exo-2-latin-500-normal.woff2"],
	["Figtree Bold", "figtree-latin-700-normal.woff2"],
	["Figtree Medium", "figtree-latin-500-normal.woff2"],
	["Fira Sans Bold", "fira-sans-latin-700-normal.woff2"],
	["Fira Sans Medium", "fira-sans-latin-500-normal.woff2"],
	["Fira Sans Regular", "fira-sans-latin-400-normal.woff2"],
	["Hanken Grotesk Bold", "hanken-grotesk-latin-700-normal.woff2"],
	["Hanken Grotesk Regular", "hanken-grotesk-latin-400-normal.woff2"],
	["IBM Plex Sans Bold", "ibm-plex-sans-latin-700-normal.woff2"],
	["IBM Plex Sans Regular", "ibm-plex-sans-latin-400-normal.woff2"],
	["Inter Bold", "inter-latin-700-normal.woff2"],
	["Inter Light", "inter-latin-300-normal.woff2"],
	["Inter Medium", "inter-latin-500-normal.woff2"],
	["Inter Regular", "inter-latin-400-normal.woff2"],
	["Inter SemiBold", "inter-latin-600-normal.woff2"],
	["Jost Bold", "jost-latin-700-normal.woff2"],
	["Jost Medium", "jost-latin-500-normal.woff2"],
	["Jost Regular", "jost-latin-400-normal.woff2"],
	["Kanit Regular", "kanit-latin-400-normal.woff2"],
	["Kanit SemiBold", "kanit-latin-600-normal.woff2"],
	["Krona One Regular", "krona-one-latin-400-normal.woff2"],
	["Lato Black", "lato-latin-900-normal.woff2"],
	["Lato Bold", "lato-latin-700-normal.woff2"],
	["Lato Regular", "lato-latin-400-normal.woff2"],
	["League Gothic Regular", "league-gothic-latin-400-normal.woff2"],
	["Libre Franklin Black", "libre-franklin-latin-900-normal.woff2"],
	["Libre Franklin Bold", "libre-franklin-latin-700-normal.woff2"],
	["Libre Franklin Medium", "libre-franklin-latin-500-normal.woff2"],
	["Libre Franklin Regular", "libre-franklin-latin-400-normal.woff2"],
	["Libre Franklin SemiBold", "libre-franklin-latin-600-normal.woff2"],
	["Michroma Regular", "michroma-latin-400-normal.woff2"],
	["Montserrat Bold", "montserrat-latin-700-normal.woff2"],
	["Montserrat Regular", "montserrat-latin-400-normal.woff2"],
	["Nunito Sans Bold", "nunito-sans-latin-700-normal.woff2"],
	["Nunito Sans Regular", "nunito-sans-latin-400-normal.woff2"],
	["Open Sans Bold", "open-sans-latin-700-normal.woff2"],
	["Open Sans Regular", "open-sans-latin-400-normal.woff2"],
	["Oswald Medium", "oswald-latin-500-normal.woff2"],
	["PT Sans Bold", "pt-sans-latin-700-normal.woff2"],
	["PT Sans Regular", "pt-sans-latin-400-normal.woff2"],
	["Poppins Bold", "poppins-latin-700-normal.woff2"],
	["Poppins Regular", "poppins-latin-400-normal.woff2"],
	["Poppins SemiBold", "poppins-latin-600-normal.woff2"],
	["Public Sans Bold", "public-sans-latin-700-normal.woff2"],
	["Public Sans Regular", "public-sans-latin-400-normal.woff2"],
	["Roboto Bold", "roboto-latin-700-normal.woff2"],
	["Roboto Condensed Bold", "roboto-condensed-latin-700-normal.woff2"],
	["Roboto Condensed Medium", "roboto-condensed-latin-500-normal.woff2"],
	["Roboto Condensed Regular", "roboto-condensed-latin-400-normal.woff2"],
	["Roboto Light", "roboto-latin-300-normal.woff2"],
	["Roboto Medium", "roboto-latin-500-normal.woff2"],
	["Roboto Mono Regular", "roboto-mono-latin-400-normal.woff2"],
	["Roboto Regular", "roboto-latin-400-normal.woff2"],
	["Roboto Slab Bold", "roboto-slab-latin-700-normal.woff2"],
	["Roboto Slab Regular", "roboto-slab-latin-400-normal.woff2"],
	["Rubik Bold", "rubik-latin-700-normal.woff2"],
	["Rubik Medium", "rubik-latin-500-normal.woff2"],
	["Rubik Regular", "rubik-latin-400-normal.woff2"],
	["Saira Condensed Bold", "saira-condensed-latin-700-normal.woff2"],
	["Saira Condensed Medium", "saira-condensed-latin-500-normal.woff2"],
	["Source Sans 3 Bold", "source-sans-3-latin-700-normal.woff2"],
	["Source Sans 3 Regular", "source-sans-3-latin-400-normal.woff2"],
	["Teko Medium", "teko-latin-500-normal.woff2"],
	["Tinos Bold", "tinos-latin-700-normal.woff2"],
	["Tinos Regular", "tinos-latin-400-normal.woff2"],
	["Titillium Web Bold", "titillium-web-latin-700-normal.woff2"],
	["Titillium Web Regular", "titillium-web-latin-400-normal.woff2"],
	["Titillium Web SemiBold", "titillium-web-latin-600-normal.woff2"],
	["Work Sans Bold", "work-sans-latin-700-normal.woff2"],
	["Work Sans Regular", "work-sans-latin-400-normal.woff2"]
];
// src/engine/fonts.js
const names = [];
const catalogue = () => names;
async function loadFonts(base) {
	const pack = await (await fetch(`${base}models/fonts.json`)).json();
	await Promise.all(fontlist_default.map(async ([name, file]) => {
		const f = new FontFace(name, Uint8Array.from(atob(pack[file]), (c) => c.charCodeAt(0)));
		await f.load();
		self.fonts.add(f);
	}));
	names.push(...fontlist_default.map((l) => l[0]));
}
async function addFont(name, buffer) {
	const f = new FontFace(name, buffer);
	await f.load();
	self.fonts.add(f);
	if (!names.includes(name)) names.push(name);
}
const base = (font) => font.split("~")[0];
const spaced = (font, track, gap) => track || gap ? `${base(font)}~${track},${gap}` : base(font);
const spacing = (font) => (font.split("~")[1] || "0,0").split(",").map(Number);
const extra = (font, text) => {
	const [track, gap] = spacing(font);
	return [...text].map((c, i, all) => i < all.length - 1 ? track + (c === " " ? gap : 0) : 0);
};
const canvas$1 = new OffscreenCanvas(16, 16);
const ctx$1 = canvas$1.getContext("2d", { willReadFrequently: true });
const cache$1 = /* @__PURE__ */ new Map();
function metrics(font, text) {
	const k = font + "\n" + text;
	let m = cache$1.get(k);
	if (!m) {
		ctx$1.font = `200px "${base(font)}"`;
		const t = ctx$1.measureText(text), more = extra(font, text).reduce((a, b) => a + b, 0) * 200;
		m = [
			-t.actualBoundingBoxLeft,
			-t.actualBoundingBoxAscent,
			t.actualBoundingBoxRight + more,
			t.actualBoundingBoxDescent,
			t.width + more
		];
		if (cache$1.size > 6e3) cache$1.clear();
		cache$1.set(k, m);
	}
	return m;
}
function draw(font, text, size, x, y, w, h) {
	canvas$1.width = w;
	canvas$1.height = h;
	ctx$1.font = `${size}px "${base(font)}"`;
	ctx$1.fillStyle = "#fff";
	ctx$1.textBaseline = "alphabetic";
	const add = extra(font, text);
	if (!add.some(Boolean)) ctx$1.fillText(text, x, y);
	else {
		const all = [...text];
		let on = 0;
		all.forEach((c, i) => {
			const upTo = all.slice(0, i + 1).join("");
			ctx$1.fillText(c, x + ctx$1.measureText(upTo).width - ctx$1.measureText(c).width + on * size, y);
			on += add[i];
		});
	}
	const d = ctx$1.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h);
	for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3];
	return {
		w,
		h,
		c: 1,
		data: o
	};
}
function textMask(font, text, w, h) {
	const [l, t, r, b] = metrics(font, text), W = Math.ceil(r - l), H = Math.ceil(b - t);
	if (W < 1 || H < 1) return null;
	const s = Math.min(1, Math.max(.1, 2.2 * h / H, w / W));
	const p = resize(draw(font, text, 200 * s, -l * s, -t * s, Math.ceil(W * s), Math.ceil(H * s)), w, h);
	return {
		w,
		h,
		c: 1,
		data: Float32Array.from(p.data, (v) => v / 255)
	};
}
function missingGlyphs(name, text) {
	const font = base(name), odd = [...new Set(text)].filter((c) => c.charCodeAt(0) > 126);
	const width = (f, c) => {
		ctx$1.font = f;
		return ctx$1.measureText(c).width;
	};
	return odd.filter((c) => width(`80px "${font}", monospace`, c) !== width(`80px "${font}", serif`, c)).join("");
}
// node_modules/jsbarcode/bin/barcodes/Barcode.js
var require_Barcode = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	exports.default = function Barcode(data, options) {
		_classCallCheck(this, Barcode);
		this.data = data;
		this.text = options.text || data;
		this.options = options;
	};
}));
// node_modules/jsbarcode/bin/barcodes/CODE39/index.js
var require_CODE39 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.CODE39 = void 0;
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var CODE39 = function(_Barcode) {
		_inherits(CODE39, _Barcode);
		function CODE39(data, options) {
			_classCallCheck(this, CODE39);
			data = data.toUpperCase();
			if (options.mod43) data += getCharacter(mod43checksum(data));
			return _possibleConstructorReturn(this, (CODE39.__proto__ || Object.getPrototypeOf(CODE39)).call(this, data, options));
		}
		_createClass(CODE39, [{
			key: "encode",
			value: function encode() {
				var result = getEncoding("*");
				for (var i = 0; i < this.data.length; i++) result += getEncoding(this.data[i]) + "0";
				result += getEncoding("*");
				return {
					data: result,
					text: this.text
				};
			}
		}, {
			key: "valid",
			value: function valid() {
				return this.data.search(/^[0-9A-Z\-\.\ \$\/\+\%]+$/) !== -1;
			}
		}]);
		return CODE39;
	}(_interopRequireDefault(require_Barcode()).default);
	var characters = [
		"0",
		"1",
		"2",
		"3",
		"4",
		"5",
		"6",
		"7",
		"8",
		"9",
		"A",
		"B",
		"C",
		"D",
		"E",
		"F",
		"G",
		"H",
		"I",
		"J",
		"K",
		"L",
		"M",
		"N",
		"O",
		"P",
		"Q",
		"R",
		"S",
		"T",
		"U",
		"V",
		"W",
		"X",
		"Y",
		"Z",
		"-",
		".",
		" ",
		"$",
		"/",
		"+",
		"%",
		"*"
	];
	var encodings = [
		20957,
		29783,
		23639,
		30485,
		20951,
		29813,
		23669,
		20855,
		29789,
		23645,
		29975,
		23831,
		30533,
		22295,
		30149,
		24005,
		21623,
		29981,
		23837,
		22301,
		30023,
		23879,
		30545,
		22343,
		30161,
		24017,
		21959,
		30065,
		23921,
		22385,
		29015,
		18263,
		29141,
		17879,
		29045,
		18293,
		17783,
		29021,
		18269,
		17477,
		17489,
		17681,
		20753,
		35770
	];
	function getEncoding(character) {
		return getBinary(characterValue(character));
	}
	function getBinary(characterValue) {
		return encodings[characterValue].toString(2);
	}
	function getCharacter(characterValue) {
		return characters[characterValue];
	}
	function characterValue(character) {
		return characters.indexOf(character);
	}
	function mod43checksum(data) {
		var checksum = 0;
		for (var i = 0; i < data.length; i++) checksum += characterValue(data[i]);
		checksum = checksum % 43;
		return checksum;
	}
	exports.CODE39 = CODE39;
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/constants.js
var require_constants$3 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _SET_BY_CODE;
	function _defineProperty(obj, key, value) {
		if (key in obj) Object.defineProperty(obj, key, {
			value,
			enumerable: true,
			configurable: true,
			writable: true
		});
		else obj[key] = value;
		return obj;
	}
	var SET_A = exports.SET_A = 0;
	var SET_B = exports.SET_B = 1;
	var SET_C = exports.SET_C = 2;
	exports.SHIFT = 98;
	var START_A = exports.START_A = 103;
	var START_B = exports.START_B = 104;
	var START_C = exports.START_C = 105;
	exports.MODULO = 103;
	exports.STOP = 106;
	exports.FNC1 = 207;
	exports.SET_BY_CODE = (_SET_BY_CODE = {}, _defineProperty(_SET_BY_CODE, START_A, SET_A), _defineProperty(_SET_BY_CODE, START_B, SET_B), _defineProperty(_SET_BY_CODE, START_C, SET_C), _SET_BY_CODE);
	exports.SWAP = {
		101: SET_A,
		100: SET_B,
		99: SET_C
	};
	exports.A_START_CHAR = String.fromCharCode(208);
	exports.B_START_CHAR = String.fromCharCode(209);
	exports.C_START_CHAR = String.fromCharCode(210);
	exports.A_CHARS = "[\0-_È-Ï]";
	exports.B_CHARS = "[ -È-Ï]";
	exports.C_CHARS = "(Ï*[0-9]{2}Ï*)";
	exports.BARS = [
		0x2904e8b0c,
		0x28fb77b2c,
		0x28fb7774e,
		10010011e3,
		0x254a47ecc,
		0x2541b2a8c,
		10011001e3,
		0x254b3bd24,
		0x2541cad44,
		11001001e3,
		0x28fb5f0a4,
		0x28fa83504,
		0x25a9a86dc,
		0x254b3e81c,
		0x254b3c116,
		0x25aa9a20c,
		0x254b547ac,
		0x254b543ce,
		0x28fb79dfa,
		0x28fb61b9c,
		0x28fb5f496,
		0x290500dc4,
		0x28fb79e54,
		0x295ad5c36,
		0x295abd58c,
		0x2959e19ec,
		0x2959e160e,
		0x295ad5844,
		0x2959e3d14,
		0x2959e3cba,
		11011011e3,
		0x2904e872e,
		0x28fa85c1e,
		10100011e3,
		10001011e3,
		0x2541b26ae,
		10110001e3,
		10001101e3,
		0x2541cacea,
		11010001e3,
		11000101e3,
		0x28fa834aa,
		10110111e3,
		0x25a9a5fd6,
		0x2541cb136,
		10111011e3,
		0x25aa99e2e,
		0x2541cd45e,
		0x295ad7f5e,
		0x2903f48d6,
		0x28fa838f6,
		11011101e3,
		0x290500d6a,
		0x2905011b6,
		11101011e3,
		0x295abd1ae,
		0x2959cb67e,
		11101101e3,
		0x295ad57ea,
		0x2959cba02,
		0x295ad82e2,
		0x28fb5f04a,
		0x296352972,
		1010011e4,
		0x25a01c94c,
		1001011e4,
		0x254a47aee,
		0x2540d6eec,
		0x2540d6b0e,
		1011001e4,
		0x25a9a5be4,
		1001101e4,
		0x254b3bcca,
		0x2540d9214,
		0x2540d91ba,
		0x28fa6d51a,
		1100101e4,
		0x29636d722,
		0x28fa6d574,
		0x2541cd7e2,
		0x25a0376fc,
		0x254a62c7c,
		0x254a4a5e6,
		0x25aab24c4,
		0x254b56ad4,
		0x254b56a7a,
		0x29636ac84,
		0x296354cf4,
		0x296354c9a,
		0x2904eb226,
		0x2905034de,
		0x29636d39e,
		10101111e3,
		0x25a01f066,
		0x2541b51a6,
		10111101e3,
		0x25aab246a,
		11110101e3,
		0x29636ac2a,
		0x25aa9c926,
		0x25aab28b6,
		0x295abfca6,
		0x29636b076,
		0x2903f44e4,
		1101001e4,
		0x2903f6fdc,
		0x1001dc55b53
	];
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/CODE128.js
var require_CODE128$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _Barcode3 = _interopRequireDefault(require_Barcode());
	var _constants = require_constants$3();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_Barcode) {
		_inherits(CODE128, _Barcode);
		function CODE128(data, options) {
			_classCallCheck(this, CODE128);
			var _this = _possibleConstructorReturn(this, (CODE128.__proto__ || Object.getPrototypeOf(CODE128)).call(this, data.substring(1), options));
			_this.bytes = data.split("").map(function(char) {
				return char.charCodeAt(0);
			});
			return _this;
		}
		_createClass(CODE128, [
			{
				key: "valid",
				value: function valid() {
					return /^[\x00-\x7F\xC8-\xD3]+$/.test(this.data);
				}
			},
			{
				key: "encode",
				value: function encode() {
					var bytes = this.bytes;
					var startIndex = bytes.shift() - 105;
					var startSet = _constants.SET_BY_CODE[startIndex];
					if (startSet === void 0) throw new RangeError("The encoding does not start with a start character.");
					if (this.shouldEncodeAsEan128() === true) bytes.unshift(_constants.FNC1);
					var encodingResult = CODE128.next(bytes, 1, startSet);
					return {
						text: this.text === this.data ? this.text.replace(/[^\x20-\x7E]/g, "") : this.text,
						data: CODE128.getBar(startIndex) + encodingResult.result + CODE128.getBar((encodingResult.checksum + startIndex) % _constants.MODULO) + CODE128.getBar(_constants.STOP)
					};
				}
			},
			{
				key: "shouldEncodeAsEan128",
				value: function shouldEncodeAsEan128() {
					var isEAN128 = this.options.ean128 || false;
					if (typeof isEAN128 === "string") isEAN128 = isEAN128.toLowerCase() === "true";
					return isEAN128;
				}
			}
		], [
			{
				key: "getBar",
				value: function getBar(index) {
					return _constants.BARS[index] ? _constants.BARS[index].toString() : "";
				}
			},
			{
				key: "correctIndex",
				value: function correctIndex(bytes, set) {
					if (set === _constants.SET_A) {
						var charCode = bytes.shift();
						return charCode < 32 ? charCode + 64 : charCode - 32;
					} else if (set === _constants.SET_B) return bytes.shift() - 32;
					else return (bytes.shift() - 48) * 10 + bytes.shift() - 48;
				}
			},
			{
				key: "next",
				value: function next(bytes, pos, set) {
					if (!bytes.length) return {
						result: "",
						checksum: 0
					};
					var nextCode = void 0, index = void 0;
					if (bytes[0] >= 200) {
						index = bytes.shift() - 105;
						var nextSet = _constants.SWAP[index];
						if (nextSet !== void 0) nextCode = CODE128.next(bytes, pos + 1, nextSet);
						else {
							if ((set === _constants.SET_A || set === _constants.SET_B) && index === _constants.SHIFT) bytes[0] = set === _constants.SET_A ? bytes[0] > 95 ? bytes[0] - 96 : bytes[0] : bytes[0] < 32 ? bytes[0] + 96 : bytes[0];
							nextCode = CODE128.next(bytes, pos + 1, set);
						}
					} else {
						index = CODE128.correctIndex(bytes, set);
						nextCode = CODE128.next(bytes, pos + 1, set);
					}
					var enc = CODE128.getBar(index);
					var weight = index * pos;
					return {
						result: enc + nextCode.result,
						checksum: weight + nextCode.checksum
					};
				}
			}
		]);
		return CODE128;
	}(_Barcode3.default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/auto.js
var require_auto = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _constants = require_constants$3();
	var matchSetALength = function matchSetALength(string) {
		return string.match(new RegExp("^" + _constants.A_CHARS + "*"))[0].length;
	};
	var matchSetBLength = function matchSetBLength(string) {
		return string.match(new RegExp("^" + _constants.B_CHARS + "*"))[0].length;
	};
	var matchSetC = function matchSetC(string) {
		return string.match(new RegExp("^" + _constants.C_CHARS + "*"))[0];
	};
	function autoSelectFromAB(string, isA) {
		var ranges = isA ? _constants.A_CHARS : _constants.B_CHARS;
		var untilC = string.match(new RegExp("^(" + ranges + "+?)(([0-9]{2}){2,})([^0-9]|$)"));
		if (untilC) return untilC[1] + String.fromCharCode(204) + autoSelectFromC(string.substring(untilC[1].length));
		var chars = string.match(new RegExp("^" + ranges + "+"))[0];
		if (chars.length === string.length) return string;
		return chars + String.fromCharCode(isA ? 205 : 206) + autoSelectFromAB(string.substring(chars.length), !isA);
	}
	function autoSelectFromC(string) {
		var cMatch = matchSetC(string);
		var length = cMatch.length;
		if (length === string.length) return string;
		string = string.substring(length);
		var isA = matchSetALength(string) >= matchSetBLength(string);
		return cMatch + String.fromCharCode(isA ? 206 : 205) + autoSelectFromAB(string, isA);
	}
	exports.default = function(string) {
		var newString = void 0;
		if (matchSetC(string).length >= 2) newString = _constants.C_START_CHAR + autoSelectFromC(string);
		else {
			var isA = matchSetALength(string) > matchSetBLength(string);
			newString = (isA ? _constants.A_START_CHAR : _constants.B_START_CHAR) + autoSelectFromAB(string, isA);
		}
		return newString.replace(/[\xCD\xCE]([^])[\xCD\xCE]/, function(match, char) {
			return String.fromCharCode(203) + char;
		});
	};
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/CODE128_AUTO.js
var require_CODE128_AUTO = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _CODE3 = _interopRequireDefault(require_CODE128$1());
	var _auto2 = _interopRequireDefault(require_auto());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_CODE) {
		_inherits(CODE128AUTO, _CODE);
		function CODE128AUTO(data, options) {
			_classCallCheck(this, CODE128AUTO);
			if (/^[\x00-\x7F\xC8-\xD3]+$/.test(data)) var _this = _possibleConstructorReturn(this, (CODE128AUTO.__proto__ || Object.getPrototypeOf(CODE128AUTO)).call(this, (0, _auto2.default)(data), options));
			else var _this = _possibleConstructorReturn(this, (CODE128AUTO.__proto__ || Object.getPrototypeOf(CODE128AUTO)).call(this, data, options));
			return _possibleConstructorReturn(_this);
		}
		return CODE128AUTO;
	}(_CODE3.default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/CODE128A.js
var require_CODE128A = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _CODE3 = _interopRequireDefault(require_CODE128$1());
	var _constants = require_constants$3();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_CODE) {
		_inherits(CODE128A, _CODE);
		function CODE128A(string, options) {
			_classCallCheck(this, CODE128A);
			return _possibleConstructorReturn(this, (CODE128A.__proto__ || Object.getPrototypeOf(CODE128A)).call(this, _constants.A_START_CHAR + string, options));
		}
		_createClass(CODE128A, [{
			key: "valid",
			value: function valid() {
				return new RegExp("^" + _constants.A_CHARS + "+$").test(this.data);
			}
		}]);
		return CODE128A;
	}(_CODE3.default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/CODE128B.js
var require_CODE128B = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _CODE3 = _interopRequireDefault(require_CODE128$1());
	var _constants = require_constants$3();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_CODE) {
		_inherits(CODE128B, _CODE);
		function CODE128B(string, options) {
			_classCallCheck(this, CODE128B);
			return _possibleConstructorReturn(this, (CODE128B.__proto__ || Object.getPrototypeOf(CODE128B)).call(this, _constants.B_START_CHAR + string, options));
		}
		_createClass(CODE128B, [{
			key: "valid",
			value: function valid() {
				return new RegExp("^" + _constants.B_CHARS + "+$").test(this.data);
			}
		}]);
		return CODE128B;
	}(_CODE3.default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/CODE128C.js
var require_CODE128C = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _CODE3 = _interopRequireDefault(require_CODE128$1());
	var _constants = require_constants$3();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_CODE) {
		_inherits(CODE128C, _CODE);
		function CODE128C(string, options) {
			_classCallCheck(this, CODE128C);
			return _possibleConstructorReturn(this, (CODE128C.__proto__ || Object.getPrototypeOf(CODE128C)).call(this, _constants.C_START_CHAR + string, options));
		}
		_createClass(CODE128C, [{
			key: "valid",
			value: function valid() {
				return new RegExp("^" + _constants.C_CHARS + "+$").test(this.data);
			}
		}]);
		return CODE128C;
	}(_CODE3.default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE128/index.js
var require_CODE128 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.CODE128C = exports.CODE128B = exports.CODE128A = exports.CODE128 = void 0;
	var _CODE128_AUTO2 = _interopRequireDefault(require_CODE128_AUTO());
	var _CODE128A2 = _interopRequireDefault(require_CODE128A());
	var _CODE128B2 = _interopRequireDefault(require_CODE128B());
	var _CODE128C2 = _interopRequireDefault(require_CODE128C());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	exports.CODE128 = _CODE128_AUTO2.default;
	exports.CODE128A = _CODE128A2.default;
	exports.CODE128B = _CODE128B2.default;
	exports.CODE128C = _CODE128C2.default;
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/constants.js
var require_constants$2 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.SIDE_BIN = "101";
	exports.MIDDLE_BIN = "01010";
	exports.BINARIES = {
		"L": [
			"0001101",
			"0011001",
			"0010011",
			"0111101",
			"0100011",
			"0110001",
			"0101111",
			"0111011",
			"0110111",
			"0001011"
		],
		"G": [
			"0100111",
			"0110011",
			"0011011",
			"0100001",
			"0011101",
			"0111001",
			"0000101",
			"0010001",
			"0001001",
			"0010111"
		],
		"R": [
			"1110010",
			"1100110",
			"1101100",
			"1000010",
			"1011100",
			"1001110",
			"1010000",
			"1000100",
			"1001000",
			"1110100"
		],
		"O": [
			"0001101",
			"0011001",
			"0010011",
			"0111101",
			"0100011",
			"0110001",
			"0101111",
			"0111011",
			"0110111",
			"0001011"
		],
		"E": [
			"0100111",
			"0110011",
			"0011011",
			"0100001",
			"0011101",
			"0111001",
			"0000101",
			"0010001",
			"0001001",
			"0010111"
		]
	};
	exports.EAN2_STRUCTURE = [
		"LL",
		"LG",
		"GL",
		"GG"
	];
	exports.EAN5_STRUCTURE = [
		"GGLLL",
		"GLGLL",
		"GLLGL",
		"GLLLG",
		"LGGLL",
		"LLGGL",
		"LLLGG",
		"LGLGL",
		"LGLLG",
		"LLGLG"
	];
	exports.EAN13_STRUCTURE = [
		"LLLLLL",
		"LLGLGG",
		"LLGGLG",
		"LLGGGL",
		"LGLLGG",
		"LGGLLG",
		"LGGGLL",
		"LGLGLG",
		"LGLGGL",
		"LGGLGL"
	];
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/encoder.js
var require_encoder = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _constants = require_constants$2();
	exports.default = function encode(data, structure, separator) {
		var encoded = data.split("").map(function(val, idx) {
			return _constants.BINARIES[structure[idx]];
		}).map(function(val, idx) {
			return val ? val[data[idx]] : "";
		});
		if (separator) {
			var last = data.length - 1;
			encoded = encoded.map(function(val, idx) {
				return idx < last ? val + separator : val;
			});
		}
		return encoded.join("");
	};
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/EAN.js
var require_EAN = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _constants = require_constants$2();
	var _encoder2 = _interopRequireDefault(require_encoder());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_Barcode) {
		_inherits(EAN, _Barcode);
		function EAN(data, options) {
			_classCallCheck(this, EAN);
			var _this = _possibleConstructorReturn(this, (EAN.__proto__ || Object.getPrototypeOf(EAN)).call(this, data, options));
			_this.fontSize = !options.flat && options.fontSize > options.width * 10 ? options.width * 10 : options.fontSize;
			_this.guardHeight = options.height + _this.fontSize / 2 + options.textMargin;
			return _this;
		}
		_createClass(EAN, [
			{
				key: "encode",
				value: function encode() {
					return this.options.flat ? this.encodeFlat() : this.encodeGuarded();
				}
			},
			{
				key: "leftText",
				value: function leftText(from, to) {
					return this.text.substr(from, to);
				}
			},
			{
				key: "leftEncode",
				value: function leftEncode(data, structure) {
					return (0, _encoder2.default)(data, structure);
				}
			},
			{
				key: "rightText",
				value: function rightText(from, to) {
					return this.text.substr(from, to);
				}
			},
			{
				key: "rightEncode",
				value: function rightEncode(data, structure) {
					return (0, _encoder2.default)(data, structure);
				}
			},
			{
				key: "encodeGuarded",
				value: function encodeGuarded() {
					var textOptions = { fontSize: this.fontSize };
					var guardOptions = { height: this.guardHeight };
					return [
						{
							data: _constants.SIDE_BIN,
							options: guardOptions
						},
						{
							data: this.leftEncode(),
							text: this.leftText(),
							options: textOptions
						},
						{
							data: _constants.MIDDLE_BIN,
							options: guardOptions
						},
						{
							data: this.rightEncode(),
							text: this.rightText(),
							options: textOptions
						},
						{
							data: _constants.SIDE_BIN,
							options: guardOptions
						}
					];
				}
			},
			{
				key: "encodeFlat",
				value: function encodeFlat() {
					return {
						data: [
							_constants.SIDE_BIN,
							this.leftEncode(),
							_constants.MIDDLE_BIN,
							this.rightEncode(),
							_constants.SIDE_BIN
						].join(""),
						text: this.text
					};
				}
			}
		]);
		return EAN;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/EAN13.js
var require_EAN13 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _get = function get(object, property, receiver) {
		if (object === null) object = Function.prototype;
		var desc = Object.getOwnPropertyDescriptor(object, property);
		if (desc === void 0) {
			var parent = Object.getPrototypeOf(object);
			if (parent === null) return;
			else return get(parent, property, receiver);
		} else if ("value" in desc) return desc.value;
		else {
			var getter = desc.get;
			if (getter === void 0) return;
			return getter.call(receiver);
		}
	};
	var _constants = require_constants$2();
	var _EAN3 = _interopRequireDefault(require_EAN());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var checksum = function checksum(number) {
		return (10 - number.substr(0, 12).split("").map(function(n) {
			return +n;
		}).reduce(function(sum, a, idx) {
			return idx % 2 ? sum + a * 3 : sum + a;
		}, 0) % 10) % 10;
	};
	exports.default = function(_EAN) {
		_inherits(EAN13, _EAN);
		function EAN13(data, options) {
			_classCallCheck(this, EAN13);
			if (data.search(/^[0-9]{12}$/) !== -1) data += checksum(data);
			var _this = _possibleConstructorReturn(this, (EAN13.__proto__ || Object.getPrototypeOf(EAN13)).call(this, data, options));
			_this.lastChar = options.lastChar;
			return _this;
		}
		_createClass(EAN13, [
			{
				key: "valid",
				value: function valid() {
					return this.data.search(/^[0-9]{13}$/) !== -1 && +this.data[12] === checksum(this.data);
				}
			},
			{
				key: "leftText",
				value: function leftText() {
					return _get(EAN13.prototype.__proto__ || Object.getPrototypeOf(EAN13.prototype), "leftText", this).call(this, 1, 6);
				}
			},
			{
				key: "leftEncode",
				value: function leftEncode() {
					var data = this.data.substr(1, 6);
					var structure = _constants.EAN13_STRUCTURE[this.data[0]];
					return _get(EAN13.prototype.__proto__ || Object.getPrototypeOf(EAN13.prototype), "leftEncode", this).call(this, data, structure);
				}
			},
			{
				key: "rightText",
				value: function rightText() {
					return _get(EAN13.prototype.__proto__ || Object.getPrototypeOf(EAN13.prototype), "rightText", this).call(this, 7, 6);
				}
			},
			{
				key: "rightEncode",
				value: function rightEncode() {
					var data = this.data.substr(7, 6);
					return _get(EAN13.prototype.__proto__ || Object.getPrototypeOf(EAN13.prototype), "rightEncode", this).call(this, data, "RRRRRR");
				}
			},
			{
				key: "encodeGuarded",
				value: function encodeGuarded() {
					var data = _get(EAN13.prototype.__proto__ || Object.getPrototypeOf(EAN13.prototype), "encodeGuarded", this).call(this);
					if (this.options.displayValue) {
						data.unshift({
							data: "000000000000",
							text: this.text.substr(0, 1),
							options: {
								textAlign: "left",
								fontSize: this.fontSize
							}
						});
						if (this.options.lastChar) {
							data.push({ data: "00" });
							data.push({
								data: "00000",
								text: this.options.lastChar,
								options: { fontSize: this.fontSize }
							});
						}
					}
					return data;
				}
			}
		]);
		return EAN13;
	}(_EAN3.default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/EAN8.js
var require_EAN8 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _get = function get(object, property, receiver) {
		if (object === null) object = Function.prototype;
		var desc = Object.getOwnPropertyDescriptor(object, property);
		if (desc === void 0) {
			var parent = Object.getPrototypeOf(object);
			if (parent === null) return;
			else return get(parent, property, receiver);
		} else if ("value" in desc) return desc.value;
		else {
			var getter = desc.get;
			if (getter === void 0) return;
			return getter.call(receiver);
		}
	};
	var _EAN3 = _interopRequireDefault(require_EAN());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var checksum = function checksum(number) {
		return (10 - number.substr(0, 7).split("").map(function(n) {
			return +n;
		}).reduce(function(sum, a, idx) {
			return idx % 2 ? sum + a : sum + a * 3;
		}, 0) % 10) % 10;
	};
	exports.default = function(_EAN) {
		_inherits(EAN8, _EAN);
		function EAN8(data, options) {
			_classCallCheck(this, EAN8);
			if (data.search(/^[0-9]{7}$/) !== -1) data += checksum(data);
			return _possibleConstructorReturn(this, (EAN8.__proto__ || Object.getPrototypeOf(EAN8)).call(this, data, options));
		}
		_createClass(EAN8, [
			{
				key: "valid",
				value: function valid() {
					return this.data.search(/^[0-9]{8}$/) !== -1 && +this.data[7] === checksum(this.data);
				}
			},
			{
				key: "leftText",
				value: function leftText() {
					return _get(EAN8.prototype.__proto__ || Object.getPrototypeOf(EAN8.prototype), "leftText", this).call(this, 0, 4);
				}
			},
			{
				key: "leftEncode",
				value: function leftEncode() {
					var data = this.data.substr(0, 4);
					return _get(EAN8.prototype.__proto__ || Object.getPrototypeOf(EAN8.prototype), "leftEncode", this).call(this, data, "LLLL");
				}
			},
			{
				key: "rightText",
				value: function rightText() {
					return _get(EAN8.prototype.__proto__ || Object.getPrototypeOf(EAN8.prototype), "rightText", this).call(this, 4, 4);
				}
			},
			{
				key: "rightEncode",
				value: function rightEncode() {
					var data = this.data.substr(4, 4);
					return _get(EAN8.prototype.__proto__ || Object.getPrototypeOf(EAN8.prototype), "rightEncode", this).call(this, data, "RRRR");
				}
			}
		]);
		return EAN8;
	}(_EAN3.default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/EAN5.js
var require_EAN5 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _constants = require_constants$2();
	var _encoder2 = _interopRequireDefault(require_encoder());
	var _Barcode3 = _interopRequireDefault(require_Barcode());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var checksum = function checksum(data) {
		return data.split("").map(function(n) {
			return +n;
		}).reduce(function(sum, a, idx) {
			return idx % 2 ? sum + a * 9 : sum + a * 3;
		}, 0) % 10;
	};
	exports.default = function(_Barcode) {
		_inherits(EAN5, _Barcode);
		function EAN5(data, options) {
			_classCallCheck(this, EAN5);
			return _possibleConstructorReturn(this, (EAN5.__proto__ || Object.getPrototypeOf(EAN5)).call(this, data, options));
		}
		_createClass(EAN5, [{
			key: "valid",
			value: function valid() {
				return this.data.search(/^[0-9]{5}$/) !== -1;
			}
		}, {
			key: "encode",
			value: function encode() {
				var structure = _constants.EAN5_STRUCTURE[checksum(this.data)];
				return {
					data: "1011" + (0, _encoder2.default)(this.data, structure, "01"),
					text: this.text
				};
			}
		}]);
		return EAN5;
	}(_Barcode3.default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/EAN2.js
var require_EAN2 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _constants = require_constants$2();
	var _encoder2 = _interopRequireDefault(require_encoder());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_Barcode) {
		_inherits(EAN2, _Barcode);
		function EAN2(data, options) {
			_classCallCheck(this, EAN2);
			return _possibleConstructorReturn(this, (EAN2.__proto__ || Object.getPrototypeOf(EAN2)).call(this, data, options));
		}
		_createClass(EAN2, [{
			key: "valid",
			value: function valid() {
				return this.data.search(/^[0-9]{2}$/) !== -1;
			}
		}, {
			key: "encode",
			value: function encode() {
				var structure = _constants.EAN2_STRUCTURE[parseInt(this.data) % 4];
				return {
					data: "1011" + (0, _encoder2.default)(this.data, structure, "01"),
					text: this.text
				};
			}
		}]);
		return EAN2;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/UPC.js
var require_UPC = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	exports.checksum = checksum;
	var _encoder2 = _interopRequireDefault(require_encoder());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	function checksum(number) {
		var result = 0;
		var i = 1;
		for (; i < 11; i += 2) result += parseInt(number[i]);
		for (i = 0; i < 11; i += 2) result += parseInt(number[i]) * 3;
		return (10 - result % 10) % 10;
	}
	exports.default = function(_Barcode) {
		_inherits(UPC, _Barcode);
		function UPC(data, options) {
			_classCallCheck(this, UPC);
			if (data.search(/^[0-9]{11}$/) !== -1) data += checksum(data);
			var _this = _possibleConstructorReturn(this, (UPC.__proto__ || Object.getPrototypeOf(UPC)).call(this, data, options));
			_this.displayValue = options.displayValue;
			if (options.fontSize > options.width * 10) _this.fontSize = options.width * 10;
			else _this.fontSize = options.fontSize;
			_this.guardHeight = options.height + _this.fontSize / 2 + options.textMargin;
			return _this;
		}
		_createClass(UPC, [
			{
				key: "valid",
				value: function valid() {
					return this.data.search(/^[0-9]{12}$/) !== -1 && this.data[11] == checksum(this.data);
				}
			},
			{
				key: "encode",
				value: function encode() {
					if (this.options.flat) return this.flatEncoding();
					else return this.guardedEncoding();
				}
			},
			{
				key: "flatEncoding",
				value: function flatEncoding() {
					var result = "";
					result += "101";
					result += (0, _encoder2.default)(this.data.substr(0, 6), "LLLLLL");
					result += "01010";
					result += (0, _encoder2.default)(this.data.substr(6, 6), "RRRRRR");
					result += "101";
					return {
						data: result,
						text: this.text
					};
				}
			},
			{
				key: "guardedEncoding",
				value: function guardedEncoding() {
					var result = [];
					if (this.displayValue) result.push({
						data: "00000000",
						text: this.text.substr(0, 1),
						options: {
							textAlign: "left",
							fontSize: this.fontSize
						}
					});
					result.push({
						data: "101" + (0, _encoder2.default)(this.data[0], "L"),
						options: { height: this.guardHeight }
					});
					result.push({
						data: (0, _encoder2.default)(this.data.substr(1, 5), "LLLLL"),
						text: this.text.substr(1, 5),
						options: { fontSize: this.fontSize }
					});
					result.push({
						data: "01010",
						options: { height: this.guardHeight }
					});
					result.push({
						data: (0, _encoder2.default)(this.data.substr(6, 5), "RRRRR"),
						text: this.text.substr(6, 5),
						options: { fontSize: this.fontSize }
					});
					result.push({
						data: (0, _encoder2.default)(this.data[11], "R") + "101",
						options: { height: this.guardHeight }
					});
					if (this.displayValue) result.push({
						data: "00000000",
						text: this.text.substr(11, 1),
						options: {
							textAlign: "right",
							fontSize: this.fontSize
						}
					});
					return result;
				}
			}
		]);
		return UPC;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/UPCE.js
var require_UPCE = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _encoder2 = _interopRequireDefault(require_encoder());
	var _Barcode3 = _interopRequireDefault(require_Barcode());
	var _UPC = require_UPC();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var EXPANSIONS = [
		"XX00000XXX",
		"XX10000XXX",
		"XX20000XXX",
		"XXX00000XX",
		"XXXX00000X",
		"XXXXX00005",
		"XXXXX00006",
		"XXXXX00007",
		"XXXXX00008",
		"XXXXX00009"
	];
	var PARITIES = [
		["EEEOOO", "OOOEEE"],
		["EEOEOO", "OOEOEE"],
		["EEOOEO", "OOEEOE"],
		["EEOOOE", "OOEEEO"],
		["EOEEOO", "OEOOEE"],
		["EOOEEO", "OEEOOE"],
		["EOOOEE", "OEEEOO"],
		["EOEOEO", "OEOEOE"],
		["EOEOOE", "OEOEEO"],
		["EOOEOE", "OEEOEO"]
	];
	function expandToUPCA(middleDigits, numberSystem) {
		var expansion = EXPANSIONS[parseInt(middleDigits[middleDigits.length - 1])];
		var result = "";
		var digitIndex = 0;
		for (var i = 0; i < expansion.length; i++) {
			var c = expansion[i];
			if (c === "X") result += middleDigits[digitIndex++];
			else result += c;
		}
		result = "" + numberSystem + result;
		return "" + result + (0, _UPC.checksum)(result);
	}
	exports.default = function(_Barcode) {
		_inherits(UPCE, _Barcode);
		function UPCE(data, options) {
			_classCallCheck(this, UPCE);
			var _this = _possibleConstructorReturn(this, (UPCE.__proto__ || Object.getPrototypeOf(UPCE)).call(this, data, options));
			_this.isValid = false;
			if (data.search(/^[0-9]{6}$/) !== -1) {
				_this.middleDigits = data;
				_this.upcA = expandToUPCA(data, "0");
				_this.text = options.text || "" + _this.upcA[0] + data + _this.upcA[_this.upcA.length - 1];
				_this.isValid = true;
			} else if (data.search(/^[01][0-9]{7}$/) !== -1) {
				_this.middleDigits = data.substring(1, data.length - 1);
				_this.upcA = expandToUPCA(_this.middleDigits, data[0]);
				if (_this.upcA[_this.upcA.length - 1] === data[data.length - 1]) _this.isValid = true;
				else return _possibleConstructorReturn(_this);
			} else return _possibleConstructorReturn(_this);
			_this.displayValue = options.displayValue;
			if (options.fontSize > options.width * 10) _this.fontSize = options.width * 10;
			else _this.fontSize = options.fontSize;
			_this.guardHeight = options.height + _this.fontSize / 2 + options.textMargin;
			return _this;
		}
		_createClass(UPCE, [
			{
				key: "valid",
				value: function valid() {
					return this.isValid;
				}
			},
			{
				key: "encode",
				value: function encode() {
					if (this.options.flat) return this.flatEncoding();
					else return this.guardedEncoding();
				}
			},
			{
				key: "flatEncoding",
				value: function flatEncoding() {
					var result = "";
					result += "101";
					result += this.encodeMiddleDigits();
					result += "010101";
					return {
						data: result,
						text: this.text
					};
				}
			},
			{
				key: "guardedEncoding",
				value: function guardedEncoding() {
					var result = [];
					if (this.displayValue) result.push({
						data: "00000000",
						text: this.text[0],
						options: {
							textAlign: "left",
							fontSize: this.fontSize
						}
					});
					result.push({
						data: "101",
						options: { height: this.guardHeight }
					});
					result.push({
						data: this.encodeMiddleDigits(),
						text: this.text.substring(1, 7),
						options: { fontSize: this.fontSize }
					});
					result.push({
						data: "010101",
						options: { height: this.guardHeight }
					});
					if (this.displayValue) result.push({
						data: "00000000",
						text: this.text[7],
						options: {
							textAlign: "right",
							fontSize: this.fontSize
						}
					});
					return result;
				}
			},
			{
				key: "encodeMiddleDigits",
				value: function encodeMiddleDigits() {
					var numberSystem = this.upcA[0];
					var checkDigit = this.upcA[this.upcA.length - 1];
					var parity = PARITIES[parseInt(checkDigit)][parseInt(numberSystem)];
					return (0, _encoder2.default)(this.middleDigits, parity);
				}
			}
		]);
		return UPCE;
	}(_Barcode3.default);
}));
// node_modules/jsbarcode/bin/barcodes/EAN_UPC/index.js
var require_EAN_UPC = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.UPCE = exports.UPC = exports.EAN2 = exports.EAN5 = exports.EAN8 = exports.EAN13 = void 0;
	var _EAN2 = _interopRequireDefault(require_EAN13());
	var _EAN4 = _interopRequireDefault(require_EAN8());
	var _EAN6 = _interopRequireDefault(require_EAN5());
	var _EAN8 = _interopRequireDefault(require_EAN2());
	var _UPC2 = _interopRequireDefault(require_UPC());
	var _UPCE2 = _interopRequireDefault(require_UPCE());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	exports.EAN13 = _EAN2.default;
	exports.EAN8 = _EAN4.default;
	exports.EAN5 = _EAN6.default;
	exports.EAN2 = _EAN8.default;
	exports.UPC = _UPC2.default;
	exports.UPCE = _UPCE2.default;
}));
// node_modules/jsbarcode/bin/barcodes/ITF/constants.js
var require_constants$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.START_BIN = "1010";
	exports.END_BIN = "11101";
	exports.BINARIES = [
		"00110",
		"10001",
		"01001",
		"11000",
		"00101",
		"10100",
		"01100",
		"00011",
		"10010",
		"01010"
	];
}));
// node_modules/jsbarcode/bin/barcodes/ITF/ITF.js
var require_ITF$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _constants = require_constants$1();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_Barcode) {
		_inherits(ITF, _Barcode);
		function ITF() {
			_classCallCheck(this, ITF);
			return _possibleConstructorReturn(this, (ITF.__proto__ || Object.getPrototypeOf(ITF)).apply(this, arguments));
		}
		_createClass(ITF, [
			{
				key: "valid",
				value: function valid() {
					return this.data.search(/^([0-9]{2})+$/) !== -1;
				}
			},
			{
				key: "encode",
				value: function encode() {
					var _this2 = this;
					var encoded = this.data.match(/.{2}/g).map(function(pair) {
						return _this2.encodePair(pair);
					}).join("");
					return {
						data: _constants.START_BIN + encoded + _constants.END_BIN,
						text: this.text
					};
				}
			},
			{
				key: "encodePair",
				value: function encodePair(pair) {
					var second = _constants.BINARIES[pair[1]];
					return _constants.BINARIES[pair[0]].split("").map(function(first, idx) {
						return (first === "1" ? "111" : "1") + (second[idx] === "1" ? "000" : "0");
					}).join("");
				}
			}
		]);
		return ITF;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/ITF/ITF14.js
var require_ITF14 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _ITF3 = _interopRequireDefault(require_ITF$1());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var checksum = function checksum(data) {
		var res = data.substr(0, 13).split("").map(function(num) {
			return parseInt(num, 10);
		}).reduce(function(sum, n, idx) {
			return sum + n * (3 - idx % 2 * 2);
		}, 0);
		return Math.ceil(res / 10) * 10 - res;
	};
	exports.default = function(_ITF) {
		_inherits(ITF14, _ITF);
		function ITF14(data, options) {
			_classCallCheck(this, ITF14);
			if (data.search(/^[0-9]{13}$/) !== -1) data += checksum(data);
			return _possibleConstructorReturn(this, (ITF14.__proto__ || Object.getPrototypeOf(ITF14)).call(this, data, options));
		}
		_createClass(ITF14, [{
			key: "valid",
			value: function valid() {
				return this.data.search(/^[0-9]{14}$/) !== -1 && +this.data[13] === checksum(this.data);
			}
		}]);
		return ITF14;
	}(_ITF3.default);
}));
// node_modules/jsbarcode/bin/barcodes/ITF/index.js
var require_ITF = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.ITF14 = exports.ITF = void 0;
	var _ITF2 = _interopRequireDefault(require_ITF$1());
	var _ITF4 = _interopRequireDefault(require_ITF14());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	exports.ITF = _ITF2.default;
	exports.ITF14 = _ITF4.default;
}));
// node_modules/jsbarcode/bin/barcodes/MSI/MSI.js
var require_MSI$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	function addZeroes(number, n) {
		for (var i = 0; i < n; i++) number = "0" + number;
		return number;
	}
	exports.default = function(_Barcode) {
		_inherits(MSI, _Barcode);
		function MSI(data, options) {
			_classCallCheck(this, MSI);
			return _possibleConstructorReturn(this, (MSI.__proto__ || Object.getPrototypeOf(MSI)).call(this, data, options));
		}
		_createClass(MSI, [{
			key: "encode",
			value: function encode() {
				var ret = "110";
				for (var i = 0; i < this.data.length; i++) {
					var bin = parseInt(this.data[i]).toString(2);
					bin = addZeroes(bin, 4 - bin.length);
					for (var b = 0; b < bin.length; b++) ret += bin[b] == "0" ? "100" : "110";
				}
				ret += "1001";
				return {
					data: ret,
					text: this.text
				};
			}
		}, {
			key: "valid",
			value: function valid() {
				return this.data.search(/^[0-9]+$/) !== -1;
			}
		}]);
		return MSI;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/MSI/checksums.js
var require_checksums = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.mod10 = mod10;
	exports.mod11 = mod11;
	function mod10(number) {
		var sum = 0;
		for (var i = 0; i < number.length; i++) {
			var n = parseInt(number[i]);
			if ((i + number.length) % 2 === 0) sum += n;
			else sum += n * 2 % 10 + Math.floor(n * 2 / 10);
		}
		return (10 - sum % 10) % 10;
	}
	function mod11(number) {
		var sum = 0;
		var weights = [
			2,
			3,
			4,
			5,
			6,
			7
		];
		for (var i = 0; i < number.length; i++) {
			var n = parseInt(number[number.length - 1 - i]);
			sum += weights[i % weights.length] * n;
		}
		return (11 - sum % 11) % 11;
	}
}));
// node_modules/jsbarcode/bin/barcodes/MSI/MSI10.js
var require_MSI10 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _MSI3 = _interopRequireDefault(require_MSI$1());
	var _checksums = require_checksums();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_MSI) {
		_inherits(MSI10, _MSI);
		function MSI10(data, options) {
			_classCallCheck(this, MSI10);
			return _possibleConstructorReturn(this, (MSI10.__proto__ || Object.getPrototypeOf(MSI10)).call(this, data + (0, _checksums.mod10)(data), options));
		}
		return MSI10;
	}(_MSI3.default);
}));
// node_modules/jsbarcode/bin/barcodes/MSI/MSI11.js
var require_MSI11 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _MSI3 = _interopRequireDefault(require_MSI$1());
	var _checksums = require_checksums();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_MSI) {
		_inherits(MSI11, _MSI);
		function MSI11(data, options) {
			_classCallCheck(this, MSI11);
			return _possibleConstructorReturn(this, (MSI11.__proto__ || Object.getPrototypeOf(MSI11)).call(this, data + (0, _checksums.mod11)(data), options));
		}
		return MSI11;
	}(_MSI3.default);
}));
// node_modules/jsbarcode/bin/barcodes/MSI/MSI1010.js
var require_MSI1010 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _MSI3 = _interopRequireDefault(require_MSI$1());
	var _checksums = require_checksums();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_MSI) {
		_inherits(MSI1010, _MSI);
		function MSI1010(data, options) {
			_classCallCheck(this, MSI1010);
			data += (0, _checksums.mod10)(data);
			data += (0, _checksums.mod10)(data);
			return _possibleConstructorReturn(this, (MSI1010.__proto__ || Object.getPrototypeOf(MSI1010)).call(this, data, options));
		}
		return MSI1010;
	}(_MSI3.default);
}));
// node_modules/jsbarcode/bin/barcodes/MSI/MSI1110.js
var require_MSI1110 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _MSI3 = _interopRequireDefault(require_MSI$1());
	var _checksums = require_checksums();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_MSI) {
		_inherits(MSI1110, _MSI);
		function MSI1110(data, options) {
			_classCallCheck(this, MSI1110);
			data += (0, _checksums.mod11)(data);
			data += (0, _checksums.mod10)(data);
			return _possibleConstructorReturn(this, (MSI1110.__proto__ || Object.getPrototypeOf(MSI1110)).call(this, data, options));
		}
		return MSI1110;
	}(_MSI3.default);
}));
// node_modules/jsbarcode/bin/barcodes/MSI/index.js
var require_MSI = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.MSI1110 = exports.MSI1010 = exports.MSI11 = exports.MSI10 = exports.MSI = void 0;
	var _MSI2 = _interopRequireDefault(require_MSI$1());
	var _MSI4 = _interopRequireDefault(require_MSI10());
	var _MSI6 = _interopRequireDefault(require_MSI11());
	var _MSI8 = _interopRequireDefault(require_MSI1010());
	var _MSI10 = _interopRequireDefault(require_MSI1110());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	exports.MSI = _MSI2.default;
	exports.MSI10 = _MSI4.default;
	exports.MSI11 = _MSI6.default;
	exports.MSI1010 = _MSI8.default;
	exports.MSI1110 = _MSI10.default;
}));
// node_modules/jsbarcode/bin/barcodes/pharmacode/index.js
var require_pharmacode = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.pharmacode = void 0;
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.pharmacode = function(_Barcode) {
		_inherits(pharmacode, _Barcode);
		function pharmacode(data, options) {
			_classCallCheck(this, pharmacode);
			var _this = _possibleConstructorReturn(this, (pharmacode.__proto__ || Object.getPrototypeOf(pharmacode)).call(this, data, options));
			_this.number = parseInt(data, 10);
			return _this;
		}
		_createClass(pharmacode, [{
			key: "encode",
			value: function encode() {
				var z = this.number;
				var result = "";
				while (!isNaN(z) && z != 0) if (z % 2 === 0) {
					result = "11100" + result;
					z = (z - 2) / 2;
				} else {
					result = "100" + result;
					z = (z - 1) / 2;
				}
				result = result.slice(0, -2);
				return {
					data: result,
					text: this.text
				};
			}
		}, {
			key: "valid",
			value: function valid() {
				return this.number >= 3 && this.number <= 131070;
			}
		}]);
		return pharmacode;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/codabar/index.js
var require_codabar = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.codabar = void 0;
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.codabar = function(_Barcode) {
		_inherits(codabar, _Barcode);
		function codabar(data, options) {
			_classCallCheck(this, codabar);
			if (data.search(/^[0-9\-\$\:\.\+\/]+$/) === 0) data = "A" + data + "A";
			var _this = _possibleConstructorReturn(this, (codabar.__proto__ || Object.getPrototypeOf(codabar)).call(this, data.toUpperCase(), options));
			_this.text = _this.options.text || _this.text.replace(/[A-D]/g, "");
			return _this;
		}
		_createClass(codabar, [
			{
				key: "valid",
				value: function valid() {
					return this.data.search(/^[A-D][0-9\-\$\:\.\+\/]+[A-D]$/) !== -1;
				}
			},
			{
				key: "encode",
				value: function encode() {
					var result = [];
					var encodings = this.getEncodings();
					for (var i = 0; i < this.data.length; i++) {
						result.push(encodings[this.data.charAt(i)]);
						if (i !== this.data.length - 1) result.push("0");
					}
					return {
						text: this.text,
						data: result.join("")
					};
				}
			},
			{
				key: "getEncodings",
				value: function getEncodings() {
					return {
						"0": "101010011",
						"1": "101011001",
						"2": "101001011",
						"3": "110010101",
						"4": "101101001",
						"5": "110101001",
						"6": "100101011",
						"7": "100101101",
						"8": "100110101",
						"9": "110100101",
						"-": "101001101",
						"$": "101100101",
						":": "1101011011",
						"/": "1101101011",
						".": "1101101101",
						"+": "1011011011",
						"A": "1011001001",
						"B": "1001001011",
						"C": "1010010011",
						"D": "1010011001"
					};
				}
			}
		]);
		return codabar;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE93/constants.js
var require_constants = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.SYMBOLS = [
		"0",
		"1",
		"2",
		"3",
		"4",
		"5",
		"6",
		"7",
		"8",
		"9",
		"A",
		"B",
		"C",
		"D",
		"E",
		"F",
		"G",
		"H",
		"I",
		"J",
		"K",
		"L",
		"M",
		"N",
		"O",
		"P",
		"Q",
		"R",
		"S",
		"T",
		"U",
		"V",
		"W",
		"X",
		"Y",
		"Z",
		"-",
		".",
		" ",
		"$",
		"/",
		"+",
		"%",
		"($)",
		"(%)",
		"(/)",
		"(+)",
		"ÿ"
	];
	exports.BINARIES = [
		"100010100",
		"101001000",
		"101000100",
		"101000010",
		"100101000",
		"100100100",
		"100100010",
		"101010000",
		"100010010",
		"100001010",
		"110101000",
		"110100100",
		"110100010",
		"110010100",
		"110010010",
		"110001010",
		"101101000",
		"101100100",
		"101100010",
		"100110100",
		"100011010",
		"101011000",
		"101001100",
		"101000110",
		"100101100",
		"100010110",
		"110110100",
		"110110010",
		"110101100",
		"110100110",
		"110010110",
		"110011010",
		"101101100",
		"101100110",
		"100110110",
		"100111010",
		"100101110",
		"111010100",
		"111010010",
		"111001010",
		"101101110",
		"101110110",
		"110101110",
		"100100110",
		"111011010",
		"111010110",
		"100110010",
		"101011110"
	];
	exports.MULTI_SYMBOLS = {
		"\0": ["(%)", "U"],
		"": ["($)", "A"],
		"": ["($)", "B"],
		"": ["($)", "C"],
		"": ["($)", "D"],
		"": ["($)", "E"],
		"": ["($)", "F"],
		"\x07": ["($)", "G"],
		"\b": ["($)", "H"],
		"	": ["($)", "I"],
		"\n": ["($)", "J"],
		"\v": ["($)", "K"],
		"\f": ["($)", "L"],
		"\r": ["($)", "M"],
		"": ["($)", "N"],
		"": ["($)", "O"],
		"": ["($)", "P"],
		"": ["($)", "Q"],
		"": ["($)", "R"],
		"": ["($)", "S"],
		"": ["($)", "T"],
		"": ["($)", "U"],
		"": ["($)", "V"],
		"": ["($)", "W"],
		"": ["($)", "X"],
		"": ["($)", "Y"],
		"": ["($)", "Z"],
		"\x1B": ["(%)", "A"],
		"": ["(%)", "B"],
		"": ["(%)", "C"],
		"": ["(%)", "D"],
		"": ["(%)", "E"],
		"!": ["(/)", "A"],
		"\"": ["(/)", "B"],
		"#": ["(/)", "C"],
		"&": ["(/)", "F"],
		"'": ["(/)", "G"],
		"(": ["(/)", "H"],
		")": ["(/)", "I"],
		"*": ["(/)", "J"],
		",": ["(/)", "L"],
		":": ["(/)", "Z"],
		";": ["(%)", "F"],
		"<": ["(%)", "G"],
		"=": ["(%)", "H"],
		">": ["(%)", "I"],
		"?": ["(%)", "J"],
		"@": ["(%)", "V"],
		"[": ["(%)", "K"],
		"\\": ["(%)", "L"],
		"]": ["(%)", "M"],
		"^": ["(%)", "N"],
		"_": ["(%)", "O"],
		"`": ["(%)", "W"],
		"a": ["(+)", "A"],
		"b": ["(+)", "B"],
		"c": ["(+)", "C"],
		"d": ["(+)", "D"],
		"e": ["(+)", "E"],
		"f": ["(+)", "F"],
		"g": ["(+)", "G"],
		"h": ["(+)", "H"],
		"i": ["(+)", "I"],
		"j": ["(+)", "J"],
		"k": ["(+)", "K"],
		"l": ["(+)", "L"],
		"m": ["(+)", "M"],
		"n": ["(+)", "N"],
		"o": ["(+)", "O"],
		"p": ["(+)", "P"],
		"q": ["(+)", "Q"],
		"r": ["(+)", "R"],
		"s": ["(+)", "S"],
		"t": ["(+)", "T"],
		"u": ["(+)", "U"],
		"v": ["(+)", "V"],
		"w": ["(+)", "W"],
		"x": ["(+)", "X"],
		"y": ["(+)", "Y"],
		"z": ["(+)", "Z"],
		"{": ["(%)", "P"],
		"|": ["(%)", "Q"],
		"}": ["(%)", "R"],
		"~": ["(%)", "S"],
		"": ["(%)", "T"]
	};
}));
// node_modules/jsbarcode/bin/barcodes/CODE93/CODE93.js
var require_CODE93$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _constants = require_constants();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_Barcode) {
		_inherits(CODE93, _Barcode);
		function CODE93(data, options) {
			_classCallCheck(this, CODE93);
			return _possibleConstructorReturn(this, (CODE93.__proto__ || Object.getPrototypeOf(CODE93)).call(this, data, options));
		}
		_createClass(CODE93, [{
			key: "valid",
			value: function valid() {
				return /^[0-9A-Z\-. $/+%]+$/.test(this.data);
			}
		}, {
			key: "encode",
			value: function encode() {
				var symbols = this.data.split("").flatMap(function(c) {
					return _constants.MULTI_SYMBOLS[c] || c;
				});
				var encoded = symbols.map(function(s) {
					return CODE93.getEncoding(s);
				}).join("");
				var csumC = CODE93.checksum(symbols, 20);
				var csumK = CODE93.checksum(symbols.concat(csumC), 15);
				return {
					text: this.text,
					data: CODE93.getEncoding("ÿ") + encoded + CODE93.getEncoding(csumC) + CODE93.getEncoding(csumK) + CODE93.getEncoding("ÿ") + "1"
				};
			}
		}], [
			{
				key: "getEncoding",
				value: function getEncoding(symbol) {
					return _constants.BINARIES[CODE93.symbolValue(symbol)];
				}
			},
			{
				key: "getSymbol",
				value: function getSymbol(symbolValue) {
					return _constants.SYMBOLS[symbolValue];
				}
			},
			{
				key: "symbolValue",
				value: function symbolValue(symbol) {
					return _constants.SYMBOLS.indexOf(symbol);
				}
			},
			{
				key: "checksum",
				value: function checksum(symbols, maxWeight) {
					var csum = symbols.slice().reverse().reduce(function(sum, symbol, idx) {
						var weight = idx % maxWeight + 1;
						return sum + CODE93.symbolValue(symbol) * weight;
					}, 0);
					return CODE93.getSymbol(csum % 47);
				}
			}
		]);
		return CODE93;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE93/CODE93FullASCII.js
var require_CODE93FullASCII = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.default = function(_CODE) {
		_inherits(CODE93FullASCII, _CODE);
		function CODE93FullASCII(data, options) {
			_classCallCheck(this, CODE93FullASCII);
			return _possibleConstructorReturn(this, (CODE93FullASCII.__proto__ || Object.getPrototypeOf(CODE93FullASCII)).call(this, data, options));
		}
		_createClass(CODE93FullASCII, [{
			key: "valid",
			value: function valid() {
				return /^[\x00-\x7f]+$/.test(this.data);
			}
		}]);
		return CODE93FullASCII;
	}(_interopRequireDefault(require_CODE93$1()).default);
}));
// node_modules/jsbarcode/bin/barcodes/CODE93/index.js
var require_CODE93 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.CODE93FullASCII = exports.CODE93 = void 0;
	var _CODE2 = _interopRequireDefault(require_CODE93$1());
	var _CODE93FullASCII2 = _interopRequireDefault(require_CODE93FullASCII());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	exports.CODE93 = _CODE2.default;
	exports.CODE93FullASCII = _CODE93FullASCII2.default;
}));
// node_modules/jsbarcode/bin/barcodes/GenericBarcode/index.js
var require_GenericBarcode = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.GenericBarcode = void 0;
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	exports.GenericBarcode = function(_Barcode) {
		_inherits(GenericBarcode, _Barcode);
		function GenericBarcode(data, options) {
			_classCallCheck(this, GenericBarcode);
			return _possibleConstructorReturn(this, (GenericBarcode.__proto__ || Object.getPrototypeOf(GenericBarcode)).call(this, data, options));
		}
		_createClass(GenericBarcode, [{
			key: "encode",
			value: function encode() {
				return {
					data: "10101010101010101010101010101010101010101",
					text: this.text
				};
			}
		}, {
			key: "valid",
			value: function valid() {
				return true;
			}
		}]);
		return GenericBarcode;
	}(_interopRequireDefault(require_Barcode()).default);
}));
// node_modules/jsbarcode/bin/barcodes/index.js
var require_barcodes = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _CODE = require_CODE39();
	var _CODE2 = require_CODE128();
	var _EAN_UPC = require_EAN_UPC();
	var _ITF = require_ITF();
	var _MSI = require_MSI();
	var _pharmacode = require_pharmacode();
	var _codabar = require_codabar();
	var _CODE3 = require_CODE93();
	var _GenericBarcode = require_GenericBarcode();
	exports.default = {
		CODE39: _CODE.CODE39,
		CODE128: _CODE2.CODE128,
		CODE128A: _CODE2.CODE128A,
		CODE128B: _CODE2.CODE128B,
		CODE128C: _CODE2.CODE128C,
		EAN13: _EAN_UPC.EAN13,
		EAN8: _EAN_UPC.EAN8,
		EAN5: _EAN_UPC.EAN5,
		EAN2: _EAN_UPC.EAN2,
		UPC: _EAN_UPC.UPC,
		UPCE: _EAN_UPC.UPCE,
		ITF14: _ITF.ITF14,
		ITF: _ITF.ITF,
		MSI: _MSI.MSI,
		MSI10: _MSI.MSI10,
		MSI11: _MSI.MSI11,
		MSI1010: _MSI.MSI1010,
		MSI1110: _MSI.MSI1110,
		pharmacode: _pharmacode.pharmacode,
		codabar: _codabar.codabar,
		CODE93: _CODE3.CODE93,
		CODE93FullASCII: _CODE3.CODE93FullASCII,
		GenericBarcode: _GenericBarcode.GenericBarcode
	};
}));
// node_modules/jsbarcode/bin/help/merge.js
var require_merge = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _extends = Object.assign || function(target) {
		for (var i = 1; i < arguments.length; i++) {
			var source = arguments[i];
			for (var key in source) if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
		}
		return target;
	};
	exports.default = function(old, replaceObj) {
		return _extends({}, old, replaceObj);
	};
}));
// node_modules/jsbarcode/bin/help/linearizeEncodings.js
var require_linearizeEncodings = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.default = linearizeEncodings;
	function linearizeEncodings(encodings) {
		var linearEncodings = [];
		function nextLevel(encoded) {
			if (Array.isArray(encoded)) for (var i = 0; i < encoded.length; i++) nextLevel(encoded[i]);
			else {
				encoded.text = encoded.text || "";
				encoded.data = encoded.data || "";
				linearEncodings.push(encoded);
			}
		}
		nextLevel(encodings);
		return linearEncodings;
	}
}));
// node_modules/jsbarcode/bin/help/fixOptions.js
var require_fixOptions = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.default = fixOptions;
	function fixOptions(options) {
		options.marginTop = options.marginTop || options.margin;
		options.marginBottom = options.marginBottom || options.margin;
		options.marginRight = options.marginRight || options.margin;
		options.marginLeft = options.marginLeft || options.margin;
		return options;
	}
}));
// node_modules/jsbarcode/bin/help/optionsFromStrings.js
var require_optionsFromStrings = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.default = optionsFromStrings;
	function optionsFromStrings(options) {
		var intOptions = [
			"width",
			"height",
			"textMargin",
			"fontSize",
			"margin",
			"marginTop",
			"marginBottom",
			"marginLeft",
			"marginRight"
		];
		for (var intOption in intOptions) if (intOptions.hasOwnProperty(intOption)) {
			intOption = intOptions[intOption];
			if (typeof options[intOption] === "string") options[intOption] = parseInt(options[intOption], 10);
		}
		if (typeof options["displayValue"] === "string") options["displayValue"] = options["displayValue"] != "false";
		return options;
	}
}));
// node_modules/jsbarcode/bin/options/defaults.js
var require_defaults = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.default = {
		width: 2,
		height: 100,
		format: "auto",
		displayValue: true,
		fontOptions: "",
		font: "monospace",
		text: void 0,
		textAlign: "center",
		textPosition: "bottom",
		textMargin: 2,
		fontSize: 20,
		background: "#ffffff",
		lineColor: "#000000",
		margin: 10,
		marginTop: void 0,
		marginBottom: void 0,
		marginLeft: void 0,
		marginRight: void 0,
		valid: function valid() {}
	};
}));
// node_modules/jsbarcode/bin/help/getOptionsFromElement.js
var require_getOptionsFromElement = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _optionsFromStrings2 = _interopRequireDefault(require_optionsFromStrings());
	var _defaults2 = _interopRequireDefault(require_defaults());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function getOptionsFromElement(element) {
		var options = {};
		for (var property in _defaults2.default) if (_defaults2.default.hasOwnProperty(property)) {
			if (element.hasAttribute("jsbarcode-" + property.toLowerCase())) options[property] = element.getAttribute("jsbarcode-" + property.toLowerCase());
			if (element.hasAttribute("data-" + property.toLowerCase())) options[property] = element.getAttribute("data-" + property.toLowerCase());
		}
		options["value"] = element.getAttribute("jsbarcode-value") || element.getAttribute("data-value");
		options = (0, _optionsFromStrings2.default)(options);
		return options;
	}
	exports.default = getOptionsFromElement;
}));
// node_modules/jsbarcode/bin/renderers/shared.js
var require_shared = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.getTotalWidthOfEncodings = exports.calculateEncodingAttributes = exports.getBarcodePadding = exports.getEncodingHeight = exports.getMaximumHeightOfEncodings = void 0;
	var _merge2 = _interopRequireDefault(require_merge());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function getEncodingHeight(encoding, options) {
		return options.height + (options.displayValue && encoding.text.length > 0 ? options.fontSize + options.textMargin : 0) + options.marginTop + options.marginBottom;
	}
	function getBarcodePadding(textWidth, barcodeWidth, options) {
		if (options.displayValue && barcodeWidth < textWidth) {
			if (options.textAlign == "center") return Math.floor((textWidth - barcodeWidth) / 2);
			else if (options.textAlign == "left") return 0;
			else if (options.textAlign == "right") return Math.floor(textWidth - barcodeWidth);
		}
		return 0;
	}
	function calculateEncodingAttributes(encodings, barcodeOptions, context) {
		for (var i = 0; i < encodings.length; i++) {
			var encoding = encodings[i];
			var options = (0, _merge2.default)(barcodeOptions, encoding.options);
			var textWidth;
			if (options.displayValue) textWidth = messureText(encoding.text, options, context);
			else textWidth = 0;
			var barcodeWidth = encoding.data.length * options.width;
			encoding.width = Math.ceil(Math.max(textWidth, barcodeWidth));
			encoding.height = getEncodingHeight(encoding, options);
			encoding.barcodePadding = getBarcodePadding(textWidth, barcodeWidth, options);
		}
	}
	function getTotalWidthOfEncodings(encodings) {
		var totalWidth = 0;
		for (var i = 0; i < encodings.length; i++) totalWidth += encodings[i].width;
		return totalWidth;
	}
	function getMaximumHeightOfEncodings(encodings) {
		var maxHeight = 0;
		for (var i = 0; i < encodings.length; i++) if (encodings[i].height > maxHeight) maxHeight = encodings[i].height;
		return maxHeight;
	}
	function messureText(string, options, context) {
		var ctx;
		if (context) ctx = context;
		else if (typeof document !== "undefined") ctx = document.createElement("canvas").getContext("2d");
		else return 0;
		ctx.font = options.fontOptions + " " + options.fontSize + "px " + options.font;
		var measureTextResult = ctx.measureText(string);
		if (!measureTextResult) return 0;
		return measureTextResult.width;
	}
	exports.getMaximumHeightOfEncodings = getMaximumHeightOfEncodings;
	exports.getEncodingHeight = getEncodingHeight;
	exports.getBarcodePadding = getBarcodePadding;
	exports.calculateEncodingAttributes = calculateEncodingAttributes;
	exports.getTotalWidthOfEncodings = getTotalWidthOfEncodings;
}));
// node_modules/jsbarcode/bin/renderers/canvas.js
var require_canvas = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _merge2 = _interopRequireDefault(require_merge());
	var _shared = require_shared();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	exports.default = function() {
		function CanvasRenderer(canvas, encodings, options) {
			_classCallCheck(this, CanvasRenderer);
			this.canvas = canvas;
			this.encodings = encodings;
			this.options = options;
		}
		_createClass(CanvasRenderer, [
			{
				key: "render",
				value: function render() {
					if (!this.canvas.getContext) throw new Error("The browser does not support canvas.");
					this.prepareCanvas();
					for (var i = 0; i < this.encodings.length; i++) {
						var encodingOptions = (0, _merge2.default)(this.options, this.encodings[i].options);
						this.drawCanvasBarcode(encodingOptions, this.encodings[i]);
						this.drawCanvasText(encodingOptions, this.encodings[i]);
						this.moveCanvasDrawing(this.encodings[i]);
					}
					this.restoreCanvas();
				}
			},
			{
				key: "prepareCanvas",
				value: function prepareCanvas() {
					var ctx = this.canvas.getContext("2d");
					ctx.save();
					(0, _shared.calculateEncodingAttributes)(this.encodings, this.options, ctx);
					var totalWidth = (0, _shared.getTotalWidthOfEncodings)(this.encodings);
					var maxHeight = (0, _shared.getMaximumHeightOfEncodings)(this.encodings);
					this.canvas.width = totalWidth + this.options.marginLeft + this.options.marginRight;
					this.canvas.height = maxHeight;
					ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
					if (this.options.background) {
						ctx.fillStyle = this.options.background;
						ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
					}
					ctx.translate(this.options.marginLeft, 0);
				}
			},
			{
				key: "drawCanvasBarcode",
				value: function drawCanvasBarcode(options, encoding) {
					var ctx = this.canvas.getContext("2d");
					var binary = encoding.data;
					var yFrom;
					if (options.textPosition == "top") yFrom = options.marginTop + options.fontSize + options.textMargin;
					else yFrom = options.marginTop;
					ctx.fillStyle = options.lineColor;
					for (var b = 0; b < binary.length; b++) {
						var x = b * options.width + encoding.barcodePadding;
						if (binary[b] === "1") ctx.fillRect(x, yFrom, options.width, options.height);
						else if (binary[b]) ctx.fillRect(x, yFrom, options.width, options.height * binary[b]);
					}
				}
			},
			{
				key: "drawCanvasText",
				value: function drawCanvasText(options, encoding) {
					var ctx = this.canvas.getContext("2d");
					var font = options.fontOptions + " " + options.fontSize + "px " + options.font;
					if (options.displayValue) {
						var x, y;
						if (options.textPosition == "top") y = options.marginTop + options.fontSize - options.textMargin;
						else y = options.height + options.textMargin + options.marginTop + options.fontSize;
						ctx.font = font;
						if (options.textAlign == "left" || encoding.barcodePadding > 0) {
							x = 0;
							ctx.textAlign = "left";
						} else if (options.textAlign == "right") {
							x = encoding.width - 1;
							ctx.textAlign = "right";
						} else {
							x = encoding.width / 2;
							ctx.textAlign = "center";
						}
						ctx.fillText(encoding.text, x, y);
					}
				}
			},
			{
				key: "moveCanvasDrawing",
				value: function moveCanvasDrawing(encoding) {
					this.canvas.getContext("2d").translate(encoding.width, 0);
				}
			},
			{
				key: "restoreCanvas",
				value: function restoreCanvas() {
					this.canvas.getContext("2d").restore();
				}
			}
		]);
		return CanvasRenderer;
	}();
}));
// node_modules/jsbarcode/bin/renderers/svg.js
var require_svg = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	var _merge2 = _interopRequireDefault(require_merge());
	var _shared = require_shared();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	var svgns = "http://www.w3.org/2000/svg";
	exports.default = function() {
		function SVGRenderer(svg, encodings, options) {
			_classCallCheck(this, SVGRenderer);
			this.svg = svg;
			this.encodings = encodings;
			this.options = options;
			this.document = options.xmlDocument || document;
		}
		_createClass(SVGRenderer, [
			{
				key: "render",
				value: function render() {
					var currentX = this.options.marginLeft;
					this.prepareSVG();
					for (var i = 0; i < this.encodings.length; i++) {
						var encoding = this.encodings[i];
						var encodingOptions = (0, _merge2.default)(this.options, encoding.options);
						var group = this.createGroup(currentX, encodingOptions.marginTop, this.svg);
						this.setGroupOptions(group, encodingOptions);
						this.drawSvgBarcode(group, encodingOptions, encoding);
						this.drawSVGText(group, encodingOptions, encoding);
						currentX += encoding.width;
					}
				}
			},
			{
				key: "prepareSVG",
				value: function prepareSVG() {
					while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);
					(0, _shared.calculateEncodingAttributes)(this.encodings, this.options);
					var totalWidth = (0, _shared.getTotalWidthOfEncodings)(this.encodings);
					var maxHeight = (0, _shared.getMaximumHeightOfEncodings)(this.encodings);
					var width = totalWidth + this.options.marginLeft + this.options.marginRight;
					this.setSvgAttributes(width, maxHeight);
					if (this.options.background) this.drawRect(0, 0, width, maxHeight, this.svg).setAttribute("fill", this.options.background);
				}
			},
			{
				key: "drawSvgBarcode",
				value: function drawSvgBarcode(parent, options, encoding) {
					var binary = encoding.data;
					var yFrom;
					if (options.textPosition == "top") yFrom = options.fontSize + options.textMargin;
					else yFrom = 0;
					var barWidth = 0;
					var x = 0;
					for (var b = 0; b < binary.length; b++) {
						x = b * options.width + encoding.barcodePadding;
						if (binary[b] === "1") barWidth++;
						else if (barWidth > 0) {
							this.drawRect(x - options.width * barWidth, yFrom, options.width * barWidth, options.height, parent);
							barWidth = 0;
						}
					}
					if (barWidth > 0) this.drawRect(x - options.width * (barWidth - 1), yFrom, options.width * barWidth, options.height, parent);
				}
			},
			{
				key: "drawSVGText",
				value: function drawSVGText(parent, options, encoding) {
					var textElem = this.document.createElementNS(svgns, "text");
					if (options.displayValue) {
						var x, y;
						textElem.setAttribute("font-family", options.font);
						textElem.setAttribute("font-size", options.fontSize);
						if (options.fontOptions.includes("bold")) textElem.setAttribute("font-weight", "bold");
						if (options.fontOptions.includes("italic")) textElem.setAttribute("font-style", "italic");
						if (options.textPosition == "top") y = options.fontSize - options.textMargin;
						else y = options.height + options.textMargin + options.fontSize;
						if (options.textAlign == "left" || encoding.barcodePadding > 0) {
							x = 0;
							textElem.setAttribute("text-anchor", "start");
						} else if (options.textAlign == "right") {
							x = encoding.width - 1;
							textElem.setAttribute("text-anchor", "end");
						} else {
							x = encoding.width / 2;
							textElem.setAttribute("text-anchor", "middle");
						}
						textElem.setAttribute("x", x);
						textElem.setAttribute("y", y);
						textElem.appendChild(this.document.createTextNode(encoding.text));
						parent.appendChild(textElem);
					}
				}
			},
			{
				key: "setSvgAttributes",
				value: function setSvgAttributes(width, height) {
					var svg = this.svg;
					svg.setAttribute("width", width + "px");
					svg.setAttribute("height", height + "px");
					svg.setAttribute("x", "0px");
					svg.setAttribute("y", "0px");
					svg.setAttribute("viewBox", "0 0 " + width + " " + height);
					svg.setAttribute("xmlns", svgns);
					svg.setAttribute("version", "1.1");
				}
			},
			{
				key: "createGroup",
				value: function createGroup(x, y, parent) {
					var group = this.document.createElementNS(svgns, "g");
					group.setAttribute("transform", "translate(" + x + ", " + y + ")");
					parent.appendChild(group);
					return group;
				}
			},
			{
				key: "setGroupOptions",
				value: function setGroupOptions(group, options) {
					group.setAttribute("fill", options.lineColor);
				}
			},
			{
				key: "drawRect",
				value: function drawRect(x, y, width, height, parent) {
					var rect = this.document.createElementNS(svgns, "rect");
					rect.setAttribute("x", x);
					rect.setAttribute("y", y);
					rect.setAttribute("width", width);
					rect.setAttribute("height", height);
					parent.appendChild(rect);
					return rect;
				}
			}
		]);
		return SVGRenderer;
	}();
}));
// node_modules/jsbarcode/bin/renderers/object.js
var require_object = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	exports.default = function() {
		function ObjectRenderer(object, encodings, options) {
			_classCallCheck(this, ObjectRenderer);
			this.object = object;
			this.encodings = encodings;
			this.options = options;
		}
		_createClass(ObjectRenderer, [{
			key: "render",
			value: function render() {
				this.object.encodings = this.encodings;
			}
		}]);
		return ObjectRenderer;
	}();
}));
// node_modules/jsbarcode/bin/renderers/index.js
var require_renderers = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _canvas2 = _interopRequireDefault(require_canvas());
	var _svg2 = _interopRequireDefault(require_svg());
	var _object2 = _interopRequireDefault(require_object());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	exports.default = {
		CanvasRenderer: _canvas2.default,
		SVGRenderer: _svg2.default,
		ObjectRenderer: _object2.default
	};
}));
// node_modules/jsbarcode/bin/exceptions/exceptions.js
var require_exceptions = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	function _possibleConstructorReturn(self, call) {
		if (!self) throw new ReferenceError("this hasn't been initialised - super() hasn't been called");
		return call && (typeof call === "object" || typeof call === "function") ? call : self;
	}
	function _inherits(subClass, superClass) {
		if (typeof superClass !== "function" && superClass !== null) throw new TypeError("Super expression must either be null or a function, not " + typeof superClass);
		subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: {
			value: subClass,
			enumerable: false,
			writable: true,
			configurable: true
		} });
		if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass;
	}
	var InvalidInputException = function(_Error) {
		_inherits(InvalidInputException, _Error);
		function InvalidInputException(symbology, input) {
			_classCallCheck(this, InvalidInputException);
			var _this = _possibleConstructorReturn(this, (InvalidInputException.__proto__ || Object.getPrototypeOf(InvalidInputException)).call(this));
			_this.name = "InvalidInputException";
			_this.symbology = symbology;
			_this.input = input;
			_this.message = "\"" + _this.input + "\" is not a valid input for " + _this.symbology;
			return _this;
		}
		return InvalidInputException;
	}(Error);
	var InvalidElementException = function(_Error2) {
		_inherits(InvalidElementException, _Error2);
		function InvalidElementException() {
			_classCallCheck(this, InvalidElementException);
			var _this2 = _possibleConstructorReturn(this, (InvalidElementException.__proto__ || Object.getPrototypeOf(InvalidElementException)).call(this));
			_this2.name = "InvalidElementException";
			_this2.message = "Not supported type to render on";
			return _this2;
		}
		return InvalidElementException;
	}(Error);
	var NoElementException = function(_Error3) {
		_inherits(NoElementException, _Error3);
		function NoElementException() {
			_classCallCheck(this, NoElementException);
			var _this3 = _possibleConstructorReturn(this, (NoElementException.__proto__ || Object.getPrototypeOf(NoElementException)).call(this));
			_this3.name = "NoElementException";
			_this3.message = "No element to render on.";
			return _this3;
		}
		return NoElementException;
	}(Error);
	exports.InvalidInputException = InvalidInputException;
	exports.InvalidElementException = InvalidElementException;
	exports.NoElementException = NoElementException;
}));
// node_modules/jsbarcode/bin/help/getRenderProperties.js
var require_getRenderProperties = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _typeof = typeof Symbol === "function" && typeof Symbol.iterator === "symbol" ? function(obj) {
		return typeof obj;
	} : function(obj) {
		return obj && typeof Symbol === "function" && obj.constructor === Symbol && obj !== Symbol.prototype ? "symbol" : typeof obj;
	};
	var _getOptionsFromElement2 = _interopRequireDefault(require_getOptionsFromElement());
	var _renderers2 = _interopRequireDefault(require_renderers());
	var _exceptions = require_exceptions();
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	function getRenderProperties(element) {
		if (typeof element === "string") return querySelectedRenderProperties(element);
		else if (Array.isArray(element)) {
			var returnArray = [];
			for (var i = 0; i < element.length; i++) returnArray.push(getRenderProperties(element[i]));
			return returnArray;
		} else if (typeof HTMLCanvasElement !== "undefined" && element instanceof HTMLImageElement) return newCanvasRenderProperties(element);
		else if (element && element.nodeName && element.nodeName.toLowerCase() === "svg" || typeof SVGElement !== "undefined" && element instanceof SVGElement) return {
			element,
			options: (0, _getOptionsFromElement2.default)(element),
			renderer: _renderers2.default.SVGRenderer
		};
		else if (typeof HTMLCanvasElement !== "undefined" && element instanceof HTMLCanvasElement) return {
			element,
			options: (0, _getOptionsFromElement2.default)(element),
			renderer: _renderers2.default.CanvasRenderer
		};
		else if (element && element.getContext) return {
			element,
			renderer: _renderers2.default.CanvasRenderer
		};
		else if (element && (typeof element === "undefined" ? "undefined" : _typeof(element)) === "object" && !element.nodeName) return {
			element,
			renderer: _renderers2.default.ObjectRenderer
		};
		else throw new _exceptions.InvalidElementException();
	}
	function querySelectedRenderProperties(string) {
		var selector = document.querySelectorAll(string);
		if (selector.length === 0) return;
		else {
			var returnArray = [];
			for (var i = 0; i < selector.length; i++) returnArray.push(getRenderProperties(selector[i]));
			return returnArray;
		}
	}
	function newCanvasRenderProperties(imgElement) {
		var canvas = document.createElement("canvas");
		return {
			element: canvas,
			options: (0, _getOptionsFromElement2.default)(imgElement),
			renderer: _renderers2.default.CanvasRenderer,
			afterRender: function afterRender() {
				imgElement.setAttribute("src", canvas.toDataURL());
			}
		};
	}
	exports.default = getRenderProperties;
}));
// node_modules/jsbarcode/bin/exceptions/ErrorHandler.js
var require_ErrorHandler = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var _createClass = function() {
		function defineProperties(target, props) {
			for (var i = 0; i < props.length; i++) {
				var descriptor = props[i];
				descriptor.enumerable = descriptor.enumerable || false;
				descriptor.configurable = true;
				if ("value" in descriptor) descriptor.writable = true;
				Object.defineProperty(target, descriptor.key, descriptor);
			}
		}
		return function(Constructor, protoProps, staticProps) {
			if (protoProps) defineProperties(Constructor.prototype, protoProps);
			if (staticProps) defineProperties(Constructor, staticProps);
			return Constructor;
		};
	}();
	function _classCallCheck(instance, Constructor) {
		if (!(instance instanceof Constructor)) throw new TypeError("Cannot call a class as a function");
	}
	exports.default = function() {
		function ErrorHandler(api) {
			_classCallCheck(this, ErrorHandler);
			this.api = api;
		}
		_createClass(ErrorHandler, [{
			key: "handleCatch",
			value: function handleCatch(e) {
				if (e.name === "InvalidInputException") {
					if (this.api._options.valid !== this.api._defaults.valid) this.api._options.valid(false);
					else throw e.message;
				} else throw e;
				this.api.render = function() {};
			}
		}, {
			key: "wrapBarcodeCall",
			value: function wrapBarcodeCall(func) {
				try {
					var result = func.apply(void 0, arguments);
					this.api._options.valid(true);
					return result;
				} catch (e) {
					this.handleCatch(e);
					return this.api;
				}
			}
		}]);
		return ErrorHandler;
	}();
}));
// node_modules/zxing-wasm/dist/es/share.js
var import_JsBarcode = /* @__PURE__ */ __toESM((/* @__PURE__ */ __commonJSMin(((exports, module) => {
	var _barcodes2 = _interopRequireDefault(require_barcodes());
	var _merge2 = _interopRequireDefault(require_merge());
	var _linearizeEncodings2 = _interopRequireDefault(require_linearizeEncodings());
	var _fixOptions2 = _interopRequireDefault(require_fixOptions());
	var _getRenderProperties2 = _interopRequireDefault(require_getRenderProperties());
	var _optionsFromStrings2 = _interopRequireDefault(require_optionsFromStrings());
	var _ErrorHandler2 = _interopRequireDefault(require_ErrorHandler());
	var _exceptions = require_exceptions();
	var _defaults2 = _interopRequireDefault(require_defaults());
	function _interopRequireDefault(obj) {
		return obj && obj.__esModule ? obj : { default: obj };
	}
	var API = function API() {};
	var JsBarcode = function JsBarcode(element, text, options) {
		var api = new API();
		if (typeof element === "undefined") throw Error("No element to render on was provided.");
		api._renderProperties = (0, _getRenderProperties2.default)(element);
		api._encodings = [];
		api._options = _defaults2.default;
		api._errorHandler = new _ErrorHandler2.default(api);
		if (typeof text !== "undefined") {
			options = options || {};
			if (!options.format) options.format = autoSelectBarcode();
			api.options(options)[options.format](text, options).render();
		}
		return api;
	};
	JsBarcode.getModule = function(name) {
		return _barcodes2.default[name];
	};
	for (var name in _barcodes2.default) if (_barcodes2.default.hasOwnProperty(name)) registerBarcode(_barcodes2.default, name);
	function registerBarcode(barcodes, name) {
		API.prototype[name] = API.prototype[name.toUpperCase()] = API.prototype[name.toLowerCase()] = function(text, options) {
			var api = this;
			return api._errorHandler.wrapBarcodeCall(function() {
				options.text = typeof options.text === "undefined" ? void 0 : "" + options.text;
				var newOptions = (0, _merge2.default)(api._options, options);
				newOptions = (0, _optionsFromStrings2.default)(newOptions);
				var encoded = encode(text, barcodes[name], newOptions);
				api._encodings.push(encoded);
				return api;
			});
		};
	}
	function encode(text, Encoder, options) {
		text = "" + text;
		var encoder = new Encoder(text, options);
		if (!encoder.valid()) throw new _exceptions.InvalidInputException(encoder.constructor.name, text);
		var encoded = encoder.encode();
		encoded = (0, _linearizeEncodings2.default)(encoded);
		for (var i = 0; i < encoded.length; i++) encoded[i].options = (0, _merge2.default)(options, encoded[i].options);
		return encoded;
	}
	function autoSelectBarcode() {
		if (_barcodes2.default["CODE128"]) return "CODE128";
		return Object.keys(_barcodes2.default)[0];
	}
	API.prototype.options = function(options) {
		this._options = (0, _merge2.default)(this._options, options);
		return this;
	};
	API.prototype.blank = function(size) {
		var zeroes = new Array(size + 1).join("0");
		this._encodings.push({ data: zeroes });
		return this;
	};
	API.prototype.init = function() {
		if (!this._renderProperties) return;
		if (!Array.isArray(this._renderProperties)) this._renderProperties = [this._renderProperties];
		var renderProperty;
		for (var i in this._renderProperties) {
			renderProperty = this._renderProperties[i];
			var options = (0, _merge2.default)(this._options, renderProperty.options);
			if (options.format == "auto") options.format = autoSelectBarcode();
			this._errorHandler.wrapBarcodeCall(function() {
				var encoded = encode(options.value, _barcodes2.default[options.format.toUpperCase()], options);
				render(renderProperty, encoded, options);
			});
		}
	};
	API.prototype.render = function() {
		if (!this._renderProperties) throw new _exceptions.NoElementException();
		if (Array.isArray(this._renderProperties)) for (var i = 0; i < this._renderProperties.length; i++) render(this._renderProperties[i], this._encodings, this._options);
		else render(this._renderProperties, this._encodings, this._options);
		return this;
	};
	API.prototype._defaults = _defaults2.default;
	function render(renderProperties, encodings, options) {
		encodings = (0, _linearizeEncodings2.default)(encodings);
		for (var i = 0; i < encodings.length; i++) {
			encodings[i].options = (0, _merge2.default)(options, encodings[i].options);
			(0, _fixOptions2.default)(encodings[i].options);
		}
		(0, _fixOptions2.default)(options);
		new renderProperties.renderer(renderProperties.element, encodings, options).render();
		if (renderProperties.afterRender) renderProperties.afterRender();
	}
	if (typeof window !== "undefined") window.JsBarcode = JsBarcode;
	if (typeof jQuery !== "undefined") jQuery.fn.JsBarcode = function(content, options) {
		var elementArray = [];
		jQuery(this).each(function() {
			elementArray.push(this);
		});
		return JsBarcode(elementArray, content, options);
	};
	module.exports = JsBarcode;
})))(), 1);
var e = [
	[
		"All",
		"*",
		"*",
		"     ",
		0,
		"All"
	],
	[
		"AllReadable",
		"*",
		"r",
		"     ",
		0,
		"All Readable"
	],
	[
		"AllCreatable",
		"*",
		"w",
		"     ",
		0,
		"All Creatable"
	],
	[
		"AllLinear",
		"*",
		"l",
		"     ",
		0,
		"All Linear"
	],
	[
		"AllMatrix",
		"*",
		"m",
		"     ",
		0,
		"All Matrix"
	],
	[
		"AllGS1",
		"*",
		"G",
		"     ",
		0,
		"All GS1"
	],
	[
		"AllRetail",
		"*",
		"R",
		"     ",
		0,
		"All Retail"
	],
	[
		"AllIndustrial",
		"*",
		"I",
		"     ",
		0,
		"All Industrial"
	],
	[
		"Codabar",
		"F",
		" ",
		"lrw  ",
		18,
		"Codabar"
	],
	[
		"Code39",
		"A",
		" ",
		"lrw I",
		8,
		"Code 39"
	],
	[
		"Code39Std",
		"A",
		"s",
		"lrw I",
		8,
		"Code 39 Standard"
	],
	[
		"Code39Ext",
		"A",
		"e",
		"lr  I",
		9,
		"Code 39 Extended"
	],
	[
		"Code32",
		"A",
		"2",
		"lr  I",
		129,
		"Code 32"
	],
	[
		"PZN",
		"A",
		"p",
		"lr  I",
		52,
		"Pharmazentralnummer"
	],
	[
		"Code93",
		"G",
		" ",
		"lrw I",
		25,
		"Code 93"
	],
	[
		"Code128",
		"C",
		" ",
		"lrwGI",
		20,
		"Code 128"
	],
	[
		"ITF",
		"I",
		" ",
		"lrw I",
		3,
		"ITF"
	],
	[
		"ITF14",
		"I",
		"4",
		"lr  I",
		89,
		"ITF-14"
	],
	[
		"DataBar",
		"e",
		" ",
		"lr GR",
		29,
		"DataBar"
	],
	[
		"DataBarOmni",
		"e",
		"o",
		"lr GR",
		29,
		"DataBar Omni"
	],
	[
		"DataBarStk",
		"e",
		"s",
		"lr GR",
		79,
		"DataBar Stacked"
	],
	[
		"DataBarStkOmni",
		"e",
		"O",
		"lr GR",
		80,
		"DataBar Stacked Omni"
	],
	[
		"DataBarLtd",
		"e",
		"l",
		"lr GR",
		30,
		"DataBar Limited"
	],
	[
		"DataBarExp",
		"e",
		"e",
		"lr GR",
		31,
		"DataBar Expanded"
	],
	[
		"DataBarExpStk",
		"e",
		"E",
		"lr GR",
		81,
		"DataBar Expanded Stacked"
	],
	[
		"EANUPC",
		"E",
		" ",
		"lr  R",
		15,
		"EAN/UPC"
	],
	[
		"EAN13",
		"E",
		"1",
		"lrw R",
		15,
		"EAN-13"
	],
	[
		"EAN8",
		"E",
		"8",
		"lrw R",
		10,
		"EAN-8"
	],
	[
		"EAN5",
		"E",
		"5",
		"l   R",
		12,
		"EAN-5"
	],
	[
		"EAN2",
		"E",
		"2",
		"l   R",
		11,
		"EAN-2"
	],
	[
		"ISBN",
		"E",
		"i",
		"lr  R",
		69,
		"ISBN"
	],
	[
		"UPCA",
		"E",
		"a",
		"lrw R",
		34,
		"UPC-A"
	],
	[
		"UPCE",
		"E",
		"e",
		"lrw R",
		37,
		"UPC-E"
	],
	[
		"Telepen",
		"B",
		" ",
		"lr  I",
		32,
		"Telepen"
	],
	[
		"TelepenAlpha",
		"B",
		"0",
		"lr  I",
		32,
		"Telepen Alpha"
	],
	[
		"TelepenNumeric",
		"B",
		"1",
		"lr  I",
		87,
		"Telepen Numeric"
	],
	[
		"OtherBarcode",
		"X",
		" ",
		" r   ",
		0,
		"Other barcode"
	],
	[
		"DXFilmEdge",
		"X",
		"x",
		"lr   ",
		147,
		"DX Film Edge"
	],
	[
		"PDF417",
		"L",
		" ",
		"mrw  ",
		55,
		"PDF417"
	],
	[
		"CompactPDF417",
		"L",
		"c",
		"mr   ",
		56,
		"Compact PDF417"
	],
	[
		"MicroPDF417",
		"L",
		"m",
		"mr   ",
		84,
		"MicroPDF417"
	],
	[
		"Aztec",
		"z",
		" ",
		"mr G ",
		92,
		"Aztec"
	],
	[
		"AztecCode",
		"z",
		"c",
		"mrwG ",
		92,
		"Aztec Code"
	],
	[
		"AztecRune",
		"z",
		"r",
		"mr   ",
		128,
		"Aztec Rune"
	],
	[
		"QRCode",
		"Q",
		" ",
		"mrwG ",
		58,
		"QR Code"
	],
	[
		"QRCodeModel1",
		"Q",
		"1",
		"mr   ",
		0,
		"QR Code Model 1"
	],
	[
		"QRCodeModel2",
		"Q",
		"2",
		"mr   ",
		58,
		"QR Code Model 2"
	],
	[
		"MicroQRCode",
		"Q",
		"m",
		"mr   ",
		97,
		"Micro QR Code"
	],
	[
		"RMQRCode",
		"Q",
		"r",
		"mr G ",
		145,
		"rMQR Code"
	],
	[
		"DataMatrix",
		"d",
		" ",
		"mrwG ",
		71,
		"Data Matrix"
	],
	[
		"MaxiCode",
		"U",
		" ",
		"mr   ",
		57,
		"MaxiCode"
	]
];
var t = {
	DataBarExpanded: "DataBarExp",
	DataBarLimited: "DataBarLtd",
	"Linear-Codes": "AllLinear",
	"Matrix-Codes": "AllMatrix",
	Any: "All",
	rMQRCode: "RMQRCode"
};
e.map((e) => e[5]);
e.filter((e) => e[1] === "*").map((e) => e[0]);
e.filter((e) => e[1] !== "*").map((e) => e[0]);
e.filter((e) => e[2] === " ").map((e) => e[0]);
e.filter((e) => e[3][0] === "l").map((e) => e[0]);
e.filter((e) => e[3][0] === "m").map((e) => e[0]);
e.filter((e) => e[3][1] === "r").map((e) => e[0]);
e.filter((e) => e[3][2] === "w" || e[4] !== 0).map((e) => e[0]);
e.filter((e) => e[3][3] === "G").map((e) => e[0]);
e.filter((e) => e[3][4] === "R").map((e) => e[0]);
e.filter((e) => e[3][4] === "I").map((e) => e[0]);
function y(e) {
	var n;
	return (n = t[e]) == null ? e : n;
}
function b(e) {
	return e.map(y).join(",");
}
var x$1 = [
	"LocalAverage",
	"GlobalHistogram",
	"FixedThreshold",
	"BoolCast"
];
function C$1(e) {
	return x$1.indexOf(e);
}
var w$1 = /* @__PURE__ */ "Unknown.ASCII.ISO8859_1.ISO8859_2.ISO8859_3.ISO8859_4.ISO8859_5.ISO8859_6.ISO8859_7.ISO8859_8.ISO8859_9.ISO8859_10.ISO8859_11.ISO8859_13.ISO8859_14.ISO8859_15.ISO8859_16.Cp437.Cp1250.Cp1251.Cp1252.Cp1256.Shift_JIS.Big5.GB2312.GB18030.EUC_JP.EUC_KR.UTF16BE.UTF8.UTF16LE.UTF32BE.UTF32LE.BINARY".split(".");
function E$1(e) {
	return e === "UnicodeBig" ? w$1.indexOf("UTF16BE") : w$1.indexOf(e);
}
var D$1 = [
	"Text",
	"Binary",
	"Mixed",
	"GS1",
	"ISO15434",
	"UnknownECI"
];
function ee(e) {
	return D$1[e];
}
var k = [
	"Ignore",
	"Read",
	"Require"
];
function j$1(e) {
	return k.indexOf(e);
}
var M = [
	"Plain",
	"ECI",
	"HRI",
	"Escaped",
	"Hex",
	"HexECI"
];
function ne(e) {
	return M.indexOf(e);
}
function re(e, t, n) {
	return t in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function ie(e) {
	for (var t = 1; t < arguments.length; t++) {
		var n = arguments[t] == null ? {} : arguments[t], r = Object.keys(n);
		typeof Object.getOwnPropertySymbols == "function" && (r = r.concat(Object.getOwnPropertySymbols(n).filter(function(e) {
			return Object.getOwnPropertyDescriptor(n, e).enumerable;
		}))), r.forEach(function(t) {
			re(e, t, n[t]);
		});
	}
	return e;
}
function ae(e, t) {
	var n = Object.keys(e);
	if (Object.getOwnPropertySymbols) {
		var r = Object.getOwnPropertySymbols(e);
		t && (r = r.filter(function(t) {
			return Object.getOwnPropertyDescriptor(e, t).enumerable;
		})), n.push.apply(n, r);
	}
	return n;
}
function N(e, t) {
	return t = t == null ? {} : t, Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ae(Object(t)).forEach(function(n) {
		Object.defineProperty(e, n, Object.getOwnPropertyDescriptor(t, n));
	}), e;
}
var P = {
	formats: [],
	tryHarder: !0,
	tryRotate: !0,
	tryInvert: !0,
	tryDownscale: !0,
	tryDenoise: !1,
	binarizer: "LocalAverage",
	isPure: !1,
	downscaleFactor: 3,
	downscaleThreshold: 500,
	minLineCount: 2,
	maxNumberOfSymbols: 255,
	validateOptionalChecksum: !1,
	returnErrors: !1,
	eanAddOnSymbol: "Ignore",
	textMode: "HRI",
	characterSet: "Unknown",
	tryCode39ExtendedMode: !0
};
function F(e) {
	var t;
	return N(ie({}, e), {
		formats: b(e.formats),
		binarizer: C$1(e.binarizer),
		eanAddOnSymbol: j$1(e.eanAddOnSymbol),
		textMode: ne(e.textMode),
		characterSet: E$1(e.characterSet),
		tryCode39ExtendedMode: (t = e.tryCode39ExtendedMode) == null || t
	});
}
function I(e, t, n) {
	return t in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function L(e) {
	for (var t = 1; t < arguments.length; t++) {
		var n = arguments[t] == null ? {} : arguments[t], r = Object.keys(n);
		typeof Object.getOwnPropertySymbols == "function" && (r = r.concat(Object.getOwnPropertySymbols(n).filter(function(e) {
			return Object.getOwnPropertyDescriptor(n, e).enumerable;
		}))), r.forEach(function(t) {
			I(e, t, n[t]);
		});
	}
	return e;
}
function R(e, t) {
	var n = Object.keys(e);
	if (Object.getOwnPropertySymbols) {
		var r = Object.getOwnPropertySymbols(e);
		t && (r = r.filter(function(t) {
			return Object.getOwnPropertyDescriptor(e, t).enumerable;
		})), n.push.apply(n, r);
	}
	return n;
}
function z(e, t) {
	return t = t == null ? {} : t, Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : R(Object(t)).forEach(function(n) {
		Object.defineProperty(e, n, Object.getOwnPropertyDescriptor(t, n));
	}), e;
}
function B(e) {
	return z(L({}, e), {
		orientation: e.rotation,
		format: e.format,
		symbology: e.symbology,
		contentType: ee(e.contentType)
	});
}
var K = {
	format: "QRCode",
	readerInit: !1,
	forceSquareDataMatrix: !1,
	ecLevel: "",
	scale: 1,
	sizeHint: 0,
	rotate: 0,
	invert: !1,
	withHRT: !1,
	withQuietZones: !0,
	addHRT: !1,
	addQuietZones: !0,
	options: ""
};
function J(e, t) {
	let n = e.byteLength >> 2;
	for (let r = 0; r < n; r += 1024) {
		let i = Math.min(r + 1024, n);
		for (let n = r; n < i; n++) {
			let r = n << 2;
			t[n] = 306 * e[r] + 601 * e[r + 1] + 117 * e[r + 2] + 512 >> 10;
		}
	}
}
function Y(e, t) {
	(t == null || t > e.length) && (t = e.length);
	for (var n = 0, r = Array(t); n < t; n++) r[n] = e[n];
	return r;
}
function oe(e) {
	if (Array.isArray(e)) return e;
}
function se(e, t, n) {
	return t in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function ce(e, t) {
	var n = e == null ? null : typeof Symbol < "u" && e[Symbol.iterator] || e["@@iterator"];
	if (n != null) {
		var r = [], i = !0, a = !1, o, s;
		try {
			for (n = n.call(e); !(i = (o = n.next()).done) && (r.push(o.value), !(t && r.length === t)); i = !0);
		} catch (e) {
			a = !0, s = e;
		} finally {
			try {
				!i && n.return != null && n.return();
			} finally {
				if (a) throw s;
			}
		}
		return r;
	}
}
function le() {
	throw TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function X(e) {
	for (var t = 1; t < arguments.length; t++) {
		var n = arguments[t] == null ? {} : arguments[t], r = Object.keys(n);
		typeof Object.getOwnPropertySymbols == "function" && (r = r.concat(Object.getOwnPropertySymbols(n).filter(function(e) {
			return Object.getOwnPropertyDescriptor(n, e).enumerable;
		}))), r.forEach(function(t) {
			se(e, t, n[t]);
		});
	}
	return e;
}
function ue(e, t) {
	return oe(e) || ce(e, t) || de(e, t) || le();
}
function de(e, t) {
	if (e) {
		if (typeof e == "string") return Y(e, t);
		var n = Object.prototype.toString.call(e).slice(8, -1);
		if (n === "Object" && e.constructor && (n = e.constructor.name), n === "Map" || n === "Set") return Array.from(e);
		if (n === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(n)) return Y(e, t);
	}
}
var me$1 = { locateFile: (e, t) => {
	let n = e.match(/_(.+?)\.wasm$/);
	return n ? `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.9/dist/${n[1]}/${e}` : t + e;
} };
var Z = /* @__PURE__ */ new WeakMap();
function he$1(e, t) {
	return Object.is(e, t) || Object.keys(e).length === Object.keys(t).length && Object.keys(e).every((n) => Object.prototype.hasOwnProperty.call(t, n) && e[n] === t[n]);
}
function Q(e) {
	let t = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {}, n = t.overrides, r = t.equalityFn, i = r === void 0 ? he$1 : r, a = t.fireImmediately, o = a !== void 0 && a;
	var s;
	let c = ue((s = Z.get(e)) == null ? [me$1] : s, 2), l = c[0], u = c[1], d = n == null ? l : n, f;
	if (o) {
		if (u && (f = i(l, d))) return u;
		let t = e(X({}, d));
		return Z.set(e, [d, t]), t;
	}
	(f == null ? i(l, d) : f) || Z.set(e, [d]);
}
async function _e$1(e, t) {
	let n = X({}, P, arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : P), r = await Q(e, { fireImmediately: !0 }), i, a = F(n);
	if ("width" in t && "height" in t && "data" in t) {
		let e = t.width, n = t.height, o = t.data.buffer === r.HEAPU8.buffer ? t.data.slice() : t.data, s = o.byteLength / 4, c = r._malloc(s);
		if (!c) throw Error(`Failed to allocate ${s} bytes in WASM memory`);
		try {
			J(o, r.HEAPU8.subarray(c, c + s)), i = r.readBarcodesFromPixmap(c, e, n, a);
		} finally {
			r._free(c);
		}
	} else {
		let e;
		if ("buffer" in t) e = t;
		else if ("byteLength" in t) e = new Uint8Array(t);
		else if ("size" in t) {
			let n = typeof t.arrayBuffer == "function" ? await t.arrayBuffer() : await new Promise((e, n) => {
				let r = new FileReader();
				r.onload = () => e(r.result), r.onerror = () => n(r.error), r.onabort = () => n(new DOMException("File reading aborted", "AbortError")), r.readAsArrayBuffer(t);
			});
			e = new Uint8Array(n);
		} else throw TypeError("Invalid input type");
		let n = r._malloc(e.byteLength);
		if (!n) throw Error(`Failed to allocate ${e.byteLength} bytes in WASM memory`);
		try {
			r.HEAPU8.set(e, n), i = r.readBarcodesFromImage(n, e.byteLength, a);
		} finally {
			r._free(n);
		}
	}
	try {
		let e = [], t = i.size();
		for (let n = 0; n < t; ++n) e.push(B(i.get(n)));
		return e;
	} finally {
		i.delete();
	}
}
function ye(e, t, n) {
	return t in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function be(e) {
	for (var t = 1; t < arguments.length; t++) {
		var n = arguments[t] == null ? {} : arguments[t], r = Object.keys(n);
		typeof Object.getOwnPropertySymbols == "function" && (r = r.concat(Object.getOwnPropertySymbols(n).filter(function(e) {
			return Object.getOwnPropertyDescriptor(n, e).enumerable;
		}))), r.forEach(function(t) {
			ye(e, t, n[t]);
		});
	}
	return e;
}
function $$1(e, t) {
	var n = Object.keys(e);
	if (Object.getOwnPropertySymbols) {
		var r = Object.getOwnPropertySymbols(e);
		t && (r = r.filter(function(t) {
			return Object.getOwnPropertyDescriptor(e, t).enumerable;
		})), n.push.apply(n, r);
	}
	return n;
}
function xe(e, t) {
	return t = t == null ? {} : t, Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : $$1(Object(t)).forEach(function(n) {
		Object.defineProperty(e, n, Object.getOwnPropertyDescriptor(t, n));
	}), e;
}
xe(be({}, P), { formats: [...P.formats] });
function Ce(e, t, n) {
	return t in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function we(e) {
	for (var t = 1; t < arguments.length; t++) {
		var n = arguments[t] == null ? {} : arguments[t], r = Object.keys(n);
		typeof Object.getOwnPropertySymbols == "function" && (r = r.concat(Object.getOwnPropertySymbols(n).filter(function(e) {
			return Object.getOwnPropertyDescriptor(n, e).enumerable;
		}))), r.forEach(function(t) {
			Ce(e, t, n[t]);
		});
	}
	return e;
}
we({}, K);
// node_modules/zxing-wasm/dist/es/reader/index.js
function me(e, t) {
	(t == null || t > e.length) && (t = e.length);
	for (var n = 0, r = Array(t); n < t; n++) r[n] = e[n];
	return r;
}
function x(e) {
	if (Array.isArray(e)) return e;
}
function he(e, t, n) {
	return t in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function S(e) {
	if (typeof Symbol < "u" && e[Symbol.iterator] != null || e["@@iterator"] != null) return Array.from(e);
}
function C(e, t) {
	var n = e == null ? null : typeof Symbol < "u" && e[Symbol.iterator] || e["@@iterator"];
	if (n != null) {
		var r = [], i = !0, a = !1, o, s;
		try {
			for (n = n.call(e); !(i = (o = n.next()).done) && (r.push(o.value), !(t && r.length === t)); i = !0);
		} catch (e) {
			a = !0, s = e;
		} finally {
			try {
				!i && n.return != null && n.return();
			} finally {
				if (a) throw s;
			}
		}
		return r;
	}
}
function w() {
	throw TypeError("Invalid attempt to destructure non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
}
function ge(e, t) {
	return x(e) || C(e, t) || T(e, t) || w();
}
function _e(e) {
	return x(e) || S(e) || T(e) || w();
}
function T(e, t) {
	if (e) {
		if (typeof e == "string") return me(e, t);
		var n = Object.prototype.toString.call(e).slice(8, -1);
		if (n === "Object" && e.constructor && (n = e.constructor.name), n === "Map" || n === "Set") return Array.from(e);
		if (n === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(n)) return me(e, t);
	}
}
async function E() {
	let e = arguments.length > 0 && arguments[0] !== void 0 ? arguments[0] : {};
	var t, n, r = e, i = !!globalThis.window, a = !!globalThis.WorkerGlobalScope;
	(n = globalThis.process) != null && (t = n.versions) != null && t.node && globalThis.process;
	var o = (e, t) => {
		throw t;
	}, s = void 0, c = "";
	function l(e) {
		return r.locateFile ? r.locateFile(e, c) : c + e;
	}
	var u, d;
	if (i || a || typeof fetch == "function") {
		try {
			c = new URL(".", s).href;
		} catch {}
		a && (d = (e) => {
			var t = new XMLHttpRequest();
			return t.open("GET", e, !1), t.responseType = "arraybuffer", t.send(null), new Uint8Array(t.response);
		}), u = async (e) => {
			var t = await fetch(e, { credentials: "same-origin" });
			if (t.ok) return t.arrayBuffer();
			throw Error(t.status + " : " + t.url);
		};
	}
	console.log.bind(console);
	var f = console.error.bind(console), p, m = !1, h;
	class g {}
	class _ extends g {
		constructor(e) {
			super(), this.excPtr = e;
		}
	}
	function ee() {
		return yn.buffer;
	}
	function te() {
		var e;
		if (!(b != null && (e = b.buffer) != null && e.resizable)) {
			var t = ee();
			b = new Int8Array(t), yt = new Int16Array(t), r.HEAPU8 = H = new Uint8Array(t), X = new Uint16Array(t), bt = new Int32Array(t), E = new Uint32Array(t), gt = new Float32Array(t), _t = new Float64Array(t);
		}
	}
	function ne() {
		var e = r.preRun;
		e && (typeof e == "function" && (e = [e]), me.push(...e)), fe(me);
	}
	function re() {
		Cn.sa();
	}
	function ie() {
		var e = r.postRun;
		e && (typeof e == "function" && (e = [e]), pe.push(...e)), fe(pe);
	}
	function v(e) {
		var t;
		throw (t = r.onAbort) == null || t.call(r, e), e = `Aborted(${e})`, f(e), m = !0, e += ". Build with -sASSERTIONS for more info.", new WebAssembly.RuntimeError(e);
	}
	var y;
	function ae() {
		return l("zxing_reader.wasm");
	}
	function oe(e) {
		if (e == y && p) return new Uint8Array(p);
		if (d) return d(e);
		throw "both async and sync fetching of the wasm failed";
	}
	async function se(e) {
		if (!p) try {
			return await u(e);
		} catch {}
		return oe(e);
	}
	async function ce(e, t) {
		try {
			var n = await se(e);
			return await WebAssembly.instantiate(n, t);
		} catch (e) {
			f(`failed to asynchronously prepare wasm: ${e}`), v(e);
		}
	}
	async function le(e, t, n) {
		if (!e) try {
			var r = fetch(t, { credentials: "same-origin" });
			return await WebAssembly.instantiateStreaming(r, n);
		} catch (e) {
			f(`wasm streaming compile failed: ${e}`), f("falling back to ArrayBuffer instantiation");
		}
		return ce(t, n);
	}
	function ue() {
		return { a: Sn };
	}
	class de {
		constructor(e) {
			he(this, "name", "ExitStatus"), this.message = `Program terminated with exit(${e})`, this.status = e;
		}
	}
	var b, fe = (e) => {
		for (; e.length > 0;) e.shift()(r);
	}, pe = [], me = [], x = !0, S = (e) => fn(e), C = () => mn(), w = [], T = (e) => {
		var t = w[e];
		return t || (w[e] = t = bn.get(e)), t;
	}, E;
	class D {
		set_type(e) {
			E[this.ptr + 4 >> 2] = e;
		}
		get_type() {
			return E[this.ptr + 4 >> 2];
		}
		set_destructor(e) {
			E[this.ptr + 8 >> 2] = e;
		}
		get_destructor() {
			return E[this.ptr + 8 >> 2];
		}
		set_caught(e) {
			e = +!!e, b[this.ptr + 12] = e;
		}
		get_caught() {
			return b[this.ptr + 12] != 0;
		}
		set_rethrown(e) {
			e = +!!e, b[this.ptr + 13] = e;
		}
		get_rethrown() {
			return b[this.ptr + 13] != 0;
		}
		init(e, t) {
			this.set_adjusted_ptr(0), this.set_type(e), this.set_destructor(t);
		}
		set_adjusted_ptr(e) {
			E[this.ptr + 16 >> 2] = e;
		}
		get_adjusted_ptr() {
			return E[this.ptr + 16 >> 2];
		}
		constructor(e) {
			this.excPtr = e, this.ptr = e - 24;
		}
	}
	var O = [], k = 0, A = null, j = (e) => dn(e), ve = (e) => {
		var t = A == null ? void 0 : A.excPtr;
		if (!t) return j(0), 0;
		var n = new D(t);
		n.set_adjusted_ptr(t);
		var r = n.get_type();
		if (!r) return j(0), t;
		for (var i of e) {
			if (!i || i === r) break;
			var a = n.ptr + 16;
			if (_n(i, r, a)) return j(i), t;
		}
		return j(r), t;
	}, ye = (e) => {
		throw e;
	}, be = (e) => {
		throw e;
	};
	function M(e) {
		return this.fromWireType(E[e >> 2]);
	}
	var xe = (e) => {
		for (; e.length;) {
			var t = e.pop();
			e.pop()(t);
		}
	}, Se = (e) => pn(e), N = {}, P = {}, F = {};
	class I extends Error {
		constructor(e) {
			super(e), this.name = "BindingError";
		}
	}
	var L = (e) => {
		throw new I(e);
	}, R = {};
	function Ce(e, t) {
		let n = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : {};
		var r = t.name;
		if (e || L(`type "${r}" must have a positive integer typeid pointer`), F[e]) {
			if (n.ignoreDuplicateRegistrations) return;
			L(`Cannot register type '${r}' twice`);
		}
		if (F[e] = t, delete R[e], P[e]) {
			var i = P[e];
			delete P[e], i.forEach((e) => e());
		}
	}
	function z(e, t) {
		return Ce(e, t, arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : {});
	}
	class we extends Error {
		constructor(e) {
			super(e), this.name = "InternalError";
		}
	}
	var B = (e) => {
		throw new we(e);
	}, V = (e, t, n) => {
		e.forEach((e) => R[e] = t);
		function r(t) {
			var r = n(t);
			r.length !== e.length && B("Mismatched type converter count");
			for (var i = 0; i < e.length; ++i) z(e[i], r[i]);
		}
		var i = Array(t.length), a = [], o = 0;
		for (let e of t.entries()) {
			let t = ge(e, 2), n = t[0], u = t[1];
			if (F[u]) i[n] = F[u];
			else {
				var s, c, l;
				a.push(u), ((l = (s = P)[c = u]) == null ? s[c] = [] : l).push(() => {
					i[n] = F[u], ++o, o === a.length && r(i);
				});
			}
		}
		a.length === 0 && r(i);
	}, H, Te = (e, t) => H.fill(0, e, e + t), Ee = {}, U = (e) => {
		var t = e, n = e >= 1024 && e < 195912;
		if (n) {
			var r = Ee[t];
			if (r != null) return r;
		}
		for (var i = "";;) {
			var a = H[e++];
			if (!a) break;
			i += String.fromCharCode(a);
		}
		return n && (Ee[t] = i), i;
	}, De = !1, Oe = () => {}, ke = (e) => {
		e.smartPtr ? e.smartPtrType.rawDestructor(e.smartPtr) : e.ptrType.registeredClass.rawDestructor(e.ptr);
	}, Ae = (e) => {
		--e.count.value, e.count.value === 0 && ke(e);
	}, W = (e) => globalThis.FinalizationRegistry ? (De = new FinalizationRegistry((e) => {
		Ae(e.$$);
	}), W = (e) => {
		var t = e.$$;
		if (t.smartPtr) {
			var n = { $$: t };
			De.register(e, n, e);
		}
		return e;
	}, Oe = (e) => De.unregister(e), W(e)) : (W = (e) => e, e), je = [], Me = (e) => ({
		count: e.count,
		deleteScheduled: e.deleteScheduled,
		preservePointerOnDelete: e.preservePointerOnDelete,
		ptr: e.ptr,
		ptrType: e.ptrType,
		smartPtr: e.smartPtr,
		smartPtrType: e.smartPtrType
	}), Ne = (e) => {
		L(function(e) {
			return e.$$.ptrType.registeredClass.name;
		}(e) + " instance already deleted");
	};
	function G() {}
	function Pe(e, t, n, r, i, a, o, s) {
		this.name = e, this.constructor = t, this.instancePrototype = n, this.rawDestructor = r, this.baseClass = i, this.getActualType = a, this.upcast = o, this.downcast = s, this.pureVirtualFunctions = [];
	}
	var Fe = (e) => {
		if (e === null) return "null";
		var t = typeof e;
		return t === "object" || t === "array" || t === "function" ? e.toString() : "" + e;
	}, Ie = (e, t, n) => {
		for (; t !== n;) t.upcast || L(`Expected null or instance of ${n.name}, got an instance of ${t.name}`), e = t.upcast(e), t = t.baseClass;
		return e;
	};
	function Le(e, t) {
		if (t === null) return this.isReference && L(`null is not a valid ${this.name}`), 0;
		t.$$ || L(`Cannot pass "${Fe(t)}" as a ${this.name}`), t.$$.ptr || L(`Cannot pass deleted object as a pointer of type ${this.name}`);
		var n = t.$$.ptrType.registeredClass;
		return Ie(t.$$.ptr, n, this.registeredClass);
	}
	var Re = [], K = [
		0,
		1,
		,
		1,
		null,
		1,
		!0,
		1,
		!1,
		1
	], q = {
		toValue: (e) => (e || L(`Cannot use deleted val. handle = ${e}`), K[e]),
		toHandle: (e) => {
			switch (e) {
				case void 0: return 2;
				case null: return 4;
				case !0: return 6;
				case !1: return 8;
				default: {
					let t = Re.pop() || K.length;
					return K[t] = e, K[t + 1] = 1, t;
				}
			}
		}
	};
	function ze(e, t) {
		var n;
		if (t === null) return this.isReference && L(`null is not a valid ${this.name}`), this.isSmartPointer ? (n = this.rawConstructor(), e !== null && e.push(this.rawDestructor, n), n) : 0;
		t && t.$$ || L(`Cannot pass "${Fe(t)}" as a ${this.name}`), t.$$.ptr || L(`Cannot pass deleted object as a pointer of type ${this.name}`), !this.isConst && t.$$.ptrType.isConst && L(`Cannot convert argument of type ${t.$$.smartPtrType ? t.$$.smartPtrType.name : t.$$.ptrType.name} to parameter type ${this.name}`);
		var r = t.$$.ptrType.registeredClass;
		if (n = Ie(t.$$.ptr, r, this.registeredClass), this.isSmartPointer) switch (t.$$.smartPtr === void 0 && L("Passing raw pointer to smart pointer is illegal"), this.sharingPolicy) {
			case 0:
				t.$$.smartPtrType === this ? n = t.$$.smartPtr : L(`Cannot convert argument of type ${t.$$.smartPtrType ? t.$$.smartPtrType.name : t.$$.ptrType.name} to parameter type ${this.name}`);
				break;
			case 1:
				n = t.$$.smartPtr;
				break;
			case 2:
				if (t.$$.smartPtrType === this) n = t.$$.smartPtr;
				else {
					var i = t.clone();
					n = this.rawShare(n, q.toHandle(() => i.delete())), e !== null && e.push(this.rawDestructor, n);
				}
				break;
			default: L("Unsupported sharing policy");
		}
		return n;
	}
	var Be = (e, t, n) => {
		if (t === n) return e;
		if (n.baseClass === void 0) return null;
		var r = Be(e, t, n.baseClass);
		return r === null ? null : n.downcast(r);
	}, Ve = (e, t) => {
		for (t === void 0 && L("ptr should not be undefined"); e.baseClass;) t = e.upcast(t), e = e.baseClass;
		return t;
	}, He = /* @__PURE__ */ new Map(), Ue = (e, t) => (t = Ve(e, t), He.get(t)), J = (e, t) => (t.ptrType && t.ptr || B("makeClassHandle requires ptr and ptrType"), !!t.smartPtrType != !!t.smartPtr && B("Both smartPtrType and smartPtr must be specified"), t.count = { value: 1 }, W(Object.create(e, { $$: {
		value: t,
		writable: !0
	} }))), We = {};
	function Ge(e) {
		var t = this.getPointee(e);
		if (!t) return this.destructor(e), null;
		var n = Ue(this.registeredClass, t);
		if (n !== void 0) {
			if (n.$$.count.value === 0) return n.$$.ptr = t, n.$$.smartPtr = e, n.clone();
			var r = n.clone();
			return this.destructor(e), r;
		}
		function i() {
			return this.isSmartPointer ? J(this.registeredClass.instancePrototype, {
				ptrType: this.pointeeType,
				ptr: t,
				smartPtrType: this,
				smartPtr: e
			}) : J(this.registeredClass.instancePrototype, {
				ptrType: this,
				ptr: e
			});
		}
		var a = We[this.registeredClass.getActualType(t)];
		if (!a) return i.call(this);
		var o = this.isConst ? a.constPointerType : a.pointerType, s = Be(t, this.registeredClass, o.registeredClass);
		return s === null ? i.call(this) : this.isSmartPointer ? J(o.registeredClass.instancePrototype, {
			ptrType: o,
			ptr: s,
			smartPtrType: this,
			smartPtr: e
		}) : J(o.registeredClass.instancePrototype, {
			ptrType: o,
			ptr: s
		});
	}
	function Ke(e, t) {
		if (t === null) return this.isReference && L(`null is not a valid ${this.name}`), 0;
		t.$$ || L(`Cannot pass "${Fe(t)}" as a ${this.name}`), t.$$.ptr || L(`Cannot pass deleted object as a pointer of type ${this.name}`), t.$$.ptrType.isConst && L(`Cannot convert argument of type ${t.$$.ptrType.name} to parameter type ${this.name}`);
		var n = t.$$.ptrType.registeredClass;
		return Ie(t.$$.ptr, n, this.registeredClass);
	}
	function qe(e, t, n, r, i, a, o, s, c, l, u) {
		this.name = e, this.registeredClass = t, this.isReference = n, this.isConst = r, this.isSmartPointer = i, this.pointeeType = a, this.sharingPolicy = o, this.rawGetPointee = s, this.rawConstructor = c, this.rawShare = l, this.rawDestructor = u, !i && t.baseClass === void 0 ? this.toWireType = r ? Le : Ke : (this.toWireType = ze, i && (this.usesDestructor = !0));
	}
	var Je = (e, t) => Object.defineProperty(t, "name", { value: e }), Ye = {}, Xe = (e, t, n) => (e = e.replace(/p/g, "i"), (0, Ye[e])(t, ...n)), Ze = function(e, t) {
		let n = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : [];
		return e.includes("j") ? Xe(e, t, n) : function(e) {
			return e;
		}(T(t)(...n));
	}, Qe = (e, t) => function() {
		return Ze(e, t, [...arguments]);
	}, Y = (e, t) => {
		e = U(e);
		var n = function() {
			return e.includes("j") ? Qe(e, t) : T(t);
		}();
		return typeof n != "function" && L(`unknown function pointer with signature ${e}: ${t}`), n;
	}, $e = (e, t, n) => {
		if (e[t].overloadTable === void 0) {
			var r = e[t];
			e[t] = function() {
				var r = [...arguments];
				return e[t].overloadTable[r.length] || L(`Function '${n}' called with an invalid number of arguments (${r.length}) - expects one of (${e[t].overloadTable})!`), e[t].overloadTable[r.length].apply(this, r);
			}, e[t].overloadTable = [], e[t].overloadTable[r.argCount] = r;
		}
	}, et = (e, t) => Object.prototype.hasOwnProperty.call(e, t), tt = (e, t, n) => {
		et(r, e) ? ((n === void 0 || r[e].overloadTable !== void 0 && r[e].overloadTable[n] !== void 0) && L(`Cannot register public name '${e}' twice`), $e(r, e, e), r[e].overloadTable[n] && L(`Cannot register multiple overloads of a function with the same number of arguments (${n})!`), r[e].overloadTable[n] = t) : (r[e] = t, r[e].argCount = n);
	}, nt = (e) => {
		e = e.replace(/[^a-zA-Z0-9_]/g, "$");
		var t = e.charCodeAt(0);
		return t >= 48 && t <= 57 ? `_${e}` : e;
	}, rt = (e, t, n) => {
		et(r, e) || B("Replacing nonexistent public symbol"), r[e].overloadTable !== void 0 && n !== void 0 ? r[e].overloadTable[n] = t : (r[e] = t, r[e].argCount = n);
	};
	class it extends Error {}
	var at = (e) => {
		var t = on(e), n = U(t);
		return cn(t), n;
	}, ot = (e, t) => {
		var n = [], r = {};
		throw t.forEach(function e(t) {
			r[t] || F[t] || (R[t] ? R[t].forEach(e) : (n.push(t), r[t] = !0));
		}), new it(`${e}: ` + n.map(at).join([", "]));
	};
	function st(e) {
		for (var t = 1; t < e.length; ++t) if (e[t] !== null && e[t].argStackAlloc) return !0;
		return !1;
	}
	var ct = {
		ftfd3: function(e, t, n, r, i, a, o, s, c, l) {
			return function(e, t, o) {
				var u = [], d = n(r, s(u, e), c(u, t), l(u, o));
				return i(u), a(d);
			};
		},
		ftfd4: function(e, t, n, r, i, a, o, s, c, l, u) {
			return function(e, t, o, d) {
				var f = [], p = n(r, s(f, e), c(f, t), l(f, o), u(f, d));
				return i(f), a(p);
			};
		},
		ftfn0: function(e, t, n, r, i, a) {
			return function() {
				return a(n(r));
			};
		},
		ftfn3: function(e, t, n, r, i, a, o, s, c, l) {
			return function(e, t, i) {
				return a(n(r, s(null, e), c(null, t), l(null, i)));
			};
		},
		ftfn4: function(e, t, n, r, i, a, o, s, c, l, u) {
			return function(e, t, i, o) {
				return a(n(r, s(null, e), c(null, t), l(null, i), u(null, o)));
			};
		},
		ftfs3: function(e, t, n, r, i, a, o, s, c, l, u, d) {
			return function(e, t, i) {
				var o = s(), f = n(r, l(null, e), u(null, t), d(null, i));
				return c(o), a(f);
			};
		},
		ftfs4: function(e, t, n, r, i, a, o, s, c, l, u, d, f) {
			return function(e, t, i, o) {
				var p = s(), m = n(r, l(null, e), u(null, t), d(null, i), f(null, o));
				return c(p), a(m);
			};
		},
		tffd1: function(e, t, n, r, i, a, o, s) {
			return function(e) {
				var t = [];
				n(r, o(t, this), s(t, e)), i(t);
			};
		},
		tffd2: function(e, t, n, r, i, a, o, s, c) {
			return function(e, t) {
				var a = [];
				n(r, o(a, this), s(a, e), c(a, t)), i(a);
			};
		},
		tffn1: function(e, t, n, r, i, a, o, s) {
			return function(e) {
				n(r, o(null, this), s(null, e));
			};
		},
		tffn2: function(e, t, n, r, i, a, o, s, c) {
			return function(e, t) {
				n(r, o(null, this), s(null, e), c(null, t));
			};
		},
		tffs1: function(e, t, n, r, i, a, o, s, c, l) {
			return function(e) {
				var t = s();
				n(r, o(null, this), l(null, e)), c(t);
			};
		},
		tffs2: function(e, t, n, r, i, a, o, s, c, l, u) {
			return function(e, t) {
				var i = s();
				n(r, o(null, this), l(null, e), u(null, t)), c(i);
			};
		},
		ttfd1: function(e, t, n, r, i, a, o, s) {
			return function(e) {
				var t = [], c = n(r, o(t, this), s(t, e));
				return i(t), a(c);
			};
		},
		ttfd2: function(e, t, n, r, i, a, o, s, c) {
			return function(e, t) {
				var l = [], u = n(r, o(l, this), s(l, e), c(l, t));
				return i(l), a(u);
			};
		},
		ttfn0: function(e, t, n, r, i, a, o) {
			return function() {
				return a(n(r, o(null, this)));
			};
		},
		ttfn1: function(e, t, n, r, i, a, o, s) {
			return function(e) {
				return a(n(r, o(null, this), s(null, e)));
			};
		},
		ttfn2: function(e, t, n, r, i, a, o, s, c) {
			return function(e, t) {
				return a(n(r, o(null, this), s(null, e), c(null, t)));
			};
		},
		ttfs1: function(e, t, n, r, i, a, o, s, c, l) {
			return function(e) {
				var t = s(), i = n(r, o(null, this), l(null, e));
				return c(t), a(i);
			};
		},
		ttfs2: function(e, t, n, r, i, a, o, s, c, l, u) {
			return function(e, t) {
				var i = s(), d = n(r, o(null, this), l(null, e), u(null, t));
				return c(i), a(d);
			};
		}
	};
	function lt(e) {
		for (var t, n = 1; n < e.length; ++n) if ((t = e[n]) != null && t.usesDestructor) return !0;
		return !1;
	}
	function ut(e, t, n, r, i, a) {
		var o = t.length;
		o < 2 && L("argTypes array size mismatch! Must at least get return value and receiver (this) types!");
		var s = t[1] !== null && n !== null, c = lt(t), l = st(t), u = l && !a && !c;
		l && !u && (c = !0);
		var d = !t[0].isVoid, f = o - 2, p = t[0], m = t[1], h = [
			e,
			L,
			r,
			i,
			xe,
			p.fromWireType.bind(p),
			m == null ? void 0 : m.toWireType.bind(m)
		];
		u && h.push(C, S);
		for (var g = 2; g < o; ++g) {
			var _ = t[g];
			h.push(_.toWireType.bind(_));
		}
		return Je(e, (0, ct[`${s ? "t" : "f"}${d ? "t" : "f"}${a ? "t" : "f"}${u ? "s" : c ? "d" : "n"}${f}`])(...h));
	}
	var dt = (e, t) => {
		for (var n = [], r = 0; r < e; r++) n.push(E[t + r * 4 >> 2]);
		return n;
	}, ft = (e) => {
		e = e.trim();
		let t = e.indexOf("(");
		return t === -1 ? e : e.slice(0, t);
	}, pt = [], mt = (e) => {
		if (e > 9 && --K[e + 1] === 0) {
			var t = K[e];
			K[e] = void 0;
			var n = pt[e];
			n && (pt[e] = void 0, n(t)), Re.push(e);
		}
	}, ht = {
		name: "emscripten::val",
		fromWireType: (e) => {
			var t = q.toValue(e);
			return mt(e), t;
		},
		toWireType: (e, t) => q.toHandle(t),
		readValueFromPointer: M
	}, gt, _t, vt = (e, t) => {
		switch (t) {
			case 4: return function(e) {
				return this.fromWireType(gt[e >> 2]);
			};
			case 8: return function(e) {
				return this.fromWireType(_t[e >> 3]);
			};
			default: throw TypeError(`invalid float width (${t}): ${e}`);
		}
	}, yt, bt, X, xt = (e, t, n) => {
		switch (t) {
			case 1: return n ? (e) => b[e] : (e) => H[e];
			case 2: return n ? (e) => yt[e >> 1] : (e) => X[e >> 1];
			case 4: return n ? (e) => bt[e >> 2] : (e) => E[e >> 2];
			default: throw TypeError(`invalid integer width (${t}): ${e}`);
		}
	}, St = (e, t, n) => {
		let r = (e, t) => {
			let n = 0;
			return {
				next() {
					if (n >= e) return { done: !0 };
					let r = n;
					return n++, {
						value: t(r),
						done: !1
					};
				},
				[Symbol.iterator]() {
					return this;
				}
			};
		};
		e[Symbol.iterator] || (e[Symbol.iterator] = function() {
			let e = this[t]();
			return r(e, (e) => this[n](e));
		});
	}, Ct = Object.assign({ optional: !0 }, ht), wt = globalThis.TextDecoder && new TextDecoder(), Tt = (e, t, n, r) => {
		var i = t + n;
		if (r) return i;
		for (; e[t] && !(t >= i);) ++t;
		return t;
	}, Et = function(e) {
		let t = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : 0, n = arguments.length > 2 ? arguments[2] : void 0, r = arguments.length > 3 ? arguments[3] : void 0;
		var i = Tt(e, t, n, r);
		if (i - t > 16 && e.buffer && wt) return wt.decode(e.subarray(t, i));
		for (var a = ""; t < i;) {
			var o = e[t++];
			if (!(o & 128)) a += String.fromCharCode(o);
			else {
				var s = e[t++] & 63;
				if ((o & 224) == 192) a += String.fromCharCode((o & 31) << 6 | s);
				else {
					var c = e[t++] & 63;
					if (o = (o & 240) == 224 ? (o & 15) << 12 | s << 6 | c : (o & 7) << 18 | s << 12 | c << 6 | e[t++] & 63, o < 65536) a += String.fromCharCode(o);
					else {
						var l = o - 65536;
						a += String.fromCharCode(55296 | l >> 10, 56320 | l & 1023);
					}
				}
			}
		}
		return a;
	}, Dt = {}, Ot = (e, t, n) => {
		var r = t == null && e >= 1024 && e < 195912;
		if (r) {
			var i = Dt[e];
			if (i != null) return i;
		}
		return i = e ? Et(H, e, t, n) : "", r && (Dt[e] = i), i;
	}, kt = (e) => {
		for (var t = 0, n = 0; n < e.length; ++n) {
			var r = e.codePointAt(n);
			r <= 127 ? t++ : r <= 2047 ? t += 2 : r <= 65535 ? t += 3 : (t += 4, n++);
		}
		return t;
	}, At = (e, t, n, r) => {
		if (!(r > 0)) return 0;
		for (var i = n, a = n + r - 1, o = 0; o < e.length; ++o) {
			var s = e.codePointAt(o);
			if (s <= 127) {
				if (n >= a) break;
				t[n++] = s;
			} else if (s <= 2047) {
				if (n + 1 >= a) break;
				t[n++] = 192 | s >> 6, t[n++] = 128 | s & 63;
			} else if (s <= 65535) {
				if (n + 2 >= a) break;
				t[n++] = 224 | s >> 12, t[n++] = 128 | s >> 6 & 63, t[n++] = 128 | s & 63;
			} else {
				if (n + 3 >= a) break;
				t[n++] = 240 | s >> 18, t[n++] = 128 | s >> 12 & 63, t[n++] = 128 | s >> 6 & 63, t[n++] = 128 | s & 63, o++;
			}
		}
		return t[n] = 0, n - i;
	}, jt = (e, t, n) => At(e, H, t, n), Mt = globalThis.TextDecoder ? new TextDecoder("utf-16le") : void 0, Nt = (e, t, n) => {
		var r = e >> 1, i = Tt(X, r, Math.floor(t / 2), n);
		if (i - r > 16 && Mt) return Mt.decode(X.subarray(r, i));
		for (var a = "", o = r; o < i; ++o) {
			var s = X[o];
			a += String.fromCharCode(s);
		}
		return a;
	}, Pt = (e, t, n) => {
		for (var r = "", i = e >> 2, a = 0; !(a * 4 + 4 > t); a++) {
			var o = E[i + a];
			if (!o && !n) break;
			r += String.fromCodePoint(o);
		}
		return r;
	}, Ft = (e) => e.length * 2, It = (e) => {
		for (var t = 0, n = 0; n < e.length; ++n) e.codePointAt(n) > 65535 && n++, t += 4;
		return t;
	}, Lt = function(e, t) {
		let n = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : 0x7fffffff;
		if (n < 2) return 0;
		n -= 2;
		for (var r = t, i = n < e.length * 2 ? Math.floor(n / 2) : e.length, a = 0; a < i; ++a) {
			var o = e.charCodeAt(a);
			yt[t >> 1] = o, t += 2;
		}
		return yt[t >> 1] = 0, t - r;
	}, Rt = function(e, t) {
		let n = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : 0x7fffffff;
		if (n < 4) return 0;
		for (var r = t, i = r + n - 4, a = 0; a < e.length; ++a) {
			var o = e.codePointAt(a);
			if (o > 65535 && a++, bt[t >> 2] = o, t += 4, t + 4 > i) break;
		}
		return bt[t >> 2] = 0, t - r;
	}, zt = 0, Bt = [], Vt = (e) => {
		var t = Bt.length;
		return Bt.push(e), t;
	}, Ht = (e, t, n) => {
		var r = [], i = e(r, n);
		return r.length && (E[t >> 2] = q.toHandle(r)), i;
	}, Ut = {
		"2t1": (e, t) => (n, r, i, a) => Ht(e, i, new (q.toValue(n))(t(a))),
		"3t1": (e, t) => (n, r, i, a) => Ht(e, i, t(a))
	}, Wt = (e, t) => {
		var n = F[e];
		return n === void 0 && L(`${t} has unknown type ${at(e)}`), n;
	}, Gt = (e, t) => {
		for (var n = Array(e), r = 0; r < e; ++r) n[r] = Wt(E[t + r * 4 >> 2], `parameter ${r}`);
		return n;
	}, Kt = (e) => q.toValue(E[e >> 2]), qt = {}, Jt = (e) => {
		var t = qt[e];
		return t === void 0 ? U(e) : t;
	}, Yt = (e) => {
		if (e instanceof de || e == "unwind") return h;
		o(0, e);
	}, Xt = () => x || zt > 0, Zt = (e) => {
		if (h = e, !Xt()) {
			var t;
			(t = r.onExit) == null || t.call(r, e), m = !0;
		}
		o(0, new de(e));
	}, Qt = () => {
		if (!Xt()) try {
			an(h);
		} catch (e) {
			Yt(e);
		}
	}, $t = function(e) {
		var t = [...arguments].slice(1);
		if (!m) try {
			return e(...t);
		} catch (e) {
			Yt(e);
		} finally {
			Qt();
		}
	}, Z = /* @__PURE__ */ new Map(), en = () => performance.now(), tn = (e, t) => Math.ceil(e / t) * t, nn = () => 0x80000000, rn = (e) => {
		var t = (e - yn.buffer.byteLength + 65535) / 65536 | 0;
		try {
			return yn.grow(t), te(), 1;
		} catch {}
	}, an = (e) => {
		h = e, Zt(e);
	};
	(() => {
		let e = G.prototype;
		Object.assign(e, {
			isAliasOf(e) {
				if (!(this instanceof G) || !(e instanceof G)) return !1;
				var t = this.$$.ptrType.registeredClass, n = this.$$.ptr;
				e.$$ = e.$$;
				for (var r = e.$$.ptrType.registeredClass, i = e.$$.ptr; t.baseClass;) n = t.upcast(n), t = t.baseClass;
				for (; r.baseClass;) i = r.upcast(i), r = r.baseClass;
				return t === r && n === i;
			},
			clone() {
				if (this.$$.ptr || Ne(this), this.$$.preservePointerOnDelete) return this.$$.count.value += 1, this;
				var e = W(Object.create(Object.getPrototypeOf(this), { $$: { value: Me(this.$$) } }));
				return e.$$.count.value += 1, e.$$.deleteScheduled = !1, e;
			},
			delete() {
				this.$$.ptr || Ne(this), this.$$.deleteScheduled && !this.$$.preservePointerOnDelete && L("Object already scheduled for deletion"), Oe(this), Ae(this.$$), this.$$.preservePointerOnDelete || (this.$$.smartPtr = void 0, this.$$.ptr = void 0);
			},
			isDeleted() {
				return !this.$$.ptr;
			},
			deleteLater() {
				return this.$$.ptr || Ne(this), this.$$.deleteScheduled && !this.$$.preservePointerOnDelete && L("Object already scheduled for deletion"), je.push(this), je.length, this.$$.deleteScheduled = !0, this;
			}
		});
		let t = Symbol.dispose;
		t && (e[t] = e.delete);
	})(), Object.assign(qe.prototype, {
		getPointee(e) {
			return this.rawGetPointee && (e = this.rawGetPointee(e)), e;
		},
		destructor(e) {
			var t, n;
			(t = (n = this).rawDestructor) == null || t.call(n, e);
		},
		readValueFromPointer: M,
		fromWireType: Ge
	}), r.noExitRuntime && (x = r.noExitRuntime), r.print && r.print, r.printErr && (f = r.printErr), r.wasmBinary && (p = r.wasmBinary), r.arguments && r.arguments, r.thisProgram && r.thisProgram;
	var Q = r.preInit;
	if (Q) for (typeof Q == "function" && (r.preInit = Q = [Q]); Q.length > 0;) Q.shift()();
	var on, sn, cn, ln, un, $, dn, fn, pn, mn, hn, gn, _n, vn, yn, bn;
	function xn(e) {
		on = e.ta, sn = r._malloc = e.ua, cn = r._free = e.va, ln = e.wa, un = e.ya, $ = e.za, dn = e.Aa, fn = e.Ba, pn = e.Ca, mn = e.Da, hn = e.Ea, gn = e.Fa, _n = e.Ga, vn = Ye.iiij = e.Ha, yn = e.ra, bn = e.xa;
	}
	var Sn = {
		ba: (e, t) => T(e)(t),
		t: (e) => {
			var t = new D(e);
			return t.get_caught() || (t.set_caught(!0), k--), t.set_rethrown(!1), O.push(t), ln(e);
		},
		K: () => {
			$(0, 0);
			var e = O.pop();
			gn(e.excPtr), A = null;
		},
		a: () => ve([]),
		i: (e) => ve([e]),
		m: (e, t) => ve([e, t]),
		ga: () => {
			O.length || v("no exception to throw");
			var e = O[O.length - 1], t = e.excPtr;
			e.set_rethrown(!0), e.set_caught(!1), k++, hn(t), t = A = new _(t), ye(t);
		},
		s: (e, t, n) => {
			new D(e).init(t, n), hn(e), e = A = new _(e), k++, ye(e);
		},
		e: (e) => {
			e = A == null ? A = new _(e) : A, be(e);
		},
		fa: () => v(""),
		U: (e) => {
			var t = N[e];
			delete N[e];
			let n = t.rawConstructor, r = t.rawDestructor, i = t.valueSize, a = t.isTrivial, o = t.fields;
			var s = o.map((e) => e.getterReturnTypeID).concat(o.map((e) => e.setterArgumentTypeID));
			V([e], s, (e) => {
				var s = {};
				for (var c of o.entries()) {
					let t = ge(c, 2), n = t[0], r = t[1], i = e[n], a = e[n + o.length], u = r.getter, d = r.getterContext, f = r.setter, p = r.setterContext;
					var l = !a.usesDestructor && !a.argStackAlloc ? (e, t) => f(p, e, a.toWireType(null, t)) : (e, t) => {
						var n = [];
						f(p, e, a.toWireType(n, t)), xe(n);
					};
					s[r.fieldName] = {
						read: (e) => i.fromWireType(u(d, e)),
						write: l,
						optional: i.optional
					};
				}
				return [{
					name: t.name,
					fromWireType: (e) => {
						var t = {};
						for (var n in s) t[n] = s[n].read(e);
						return r(e), t;
					},
					toWireType: (e, t) => {
						for (var o in s) if (!(o in t) && !s[o].optional) throw TypeError(`Missing field: "${o}"`);
						var c;
						for (o in a && !e ? (c = Se(i), Te(c, i)) : (c = n(), e && e.push(r, c)), s) s[o].write(c, t[o]);
						return c;
					},
					readValueFromPointer: M,
					usesDestructor: !a,
					argStackAlloc: a
				}];
			});
		},
		X: () => {},
		ja: (e, t, n, r) => {
			t = U(t), z(e, {
				name: t,
				fromWireType: function(e) {
					return !!e;
				},
				toWireType: function(e, t) {
					return t ? n : r;
				},
				readValueFromPointer: function(e) {
					return this.fromWireType(H[e]);
				}
			});
		},
		qa: (e, t, n, r, i, a, o, s, c, l, u, d, f) => {
			u = U(u), a = Y(i, a), s && (s = Y(o, s)), l && (l = Y(c, l)), f = Y(d, f);
			var p = nt(u);
			tt(p, function() {
				ot(`Cannot construct ${u} due to unbound types`, [r]);
			}), V([
				e,
				t,
				n
			], r ? [r] : [], (t) => {
				t = t[0];
				var n, i;
				r ? (n = t.registeredClass, i = n.instancePrototype) : i = G.prototype;
				var o = Je(u, function() {
					var e = [...arguments];
					if (Object.getPrototypeOf(this) !== c) throw new I(`Use 'new' to construct ${u}`);
					if (d.constructor_body === void 0) throw new I(`${u} has no accessible constructor`);
					var t = d.constructor_body[e.length];
					if (t === void 0) throw new I(`Tried to invoke ctor of ${u} with invalid number of parameters (${e.length}) - expected (${Object.keys(d.constructor_body).toString()}) parameters instead!`);
					return t.apply(this, e);
				}), c = Object.create(i, { constructor: { value: o } });
				o.prototype = c;
				var d = new Pe(u, o, c, f, n, a, s, l);
				if (d.baseClass) {
					var m;
					(m = d.baseClass).__derivedClasses ?? (m.__derivedClasses = []), d.baseClass.__derivedClasses.push(d);
				}
				var h = new qe(u, d, !0, !1, !1), g = new qe(u + "*", d, !1, !1, !1), _ = new qe(u + " const*", d, !1, !0, !1);
				return We[e] = {
					pointerType: g,
					constPointerType: _
				}, rt(p, o), [
					h,
					g,
					_
				];
			});
		},
		pa: (e, t, n, r, i, a) => {
			var o = dt(t, n);
			i = Y(r, i), V([], [e], (e) => {
				e = e[0];
				var n = `constructor ${e.name}`;
				if (e.registeredClass.constructor_body === void 0 && (e.registeredClass.constructor_body = []), e.registeredClass.constructor_body[t - 1] !== void 0) throw new I(`Cannot register multiple constructors with identical number of parameters (${t - 1}) for class '${e.name}'! Overload resolution is currently only performed using the parameter count, not actual type info!`);
				return e.registeredClass.constructor_body[t - 1] = () => {
					ot(`Cannot construct ${e.name} due to unbound types`, o);
				}, V([], o, (r) => (r.splice(1, 0, null), e.registeredClass.constructor_body[t - 1] = ut(n, r, null, i, a), [])), [];
			});
		},
		G: (e, t, n, r, i, a, o, s, c) => {
			var l = dt(n, r);
			t = U(t), t = ft(t), a = Y(i, a), V([], [e], (e) => {
				e = e[0];
				var r = `${e.name}.${t}`;
				t.startsWith("@@") && (t = Symbol[t.substring(2)]), s && e.registeredClass.pureVirtualFunctions.push(t);
				function i() {
					ot(`Cannot call ${r} due to unbound types`, l);
				}
				var u = e.registeredClass.instancePrototype, d = u[t];
				return d === void 0 || d.overloadTable === void 0 && d.className !== e.name && d.argCount === n - 2 ? (i.argCount = n - 2, i.className = e.name, u[t] = i) : ($e(u, t, r), u[t].overloadTable[n - 2] = i), V([], l, (i) => {
					var s = ut(r, i, e, a, o, c);
					return u[t].overloadTable === void 0 ? (s.argCount = n - 2, u[t] = s) : u[t].overloadTable[n - 2] = s, [];
				}), [];
			});
		},
		ha: (e) => z(e, ht),
		R: (e, t, n) => {
			t = U(t), z(e, {
				name: t,
				fromWireType: (e) => e,
				toWireType: (e, t) => t,
				readValueFromPointer: vt(t, n)
			});
		},
		S: (e, t, n, r, i, a, o) => {
			var s = dt(t, n);
			e = U(e), e = ft(e), i = Y(r, i), tt(e, function() {
				ot(`Cannot call ${e} due to unbound types`, s);
			}, t - 1), V([], s, (n) => {
				var r = [n[0], null].concat(n.slice(1));
				return rt(e, ut(e, r, null, i, a, o), t - 1), [];
			});
		},
		y: (e, t, n, r, i) => {
			t = U(t);
			let a = r === 0, o = (e) => e;
			if (a) {
				var s = 32 - 8 * n;
				o = (e) => e << s >>> s, i = o(i);
			}
			z(e, {
				name: t,
				fromWireType: o,
				toWireType: (e, t) => t,
				readValueFromPointer: xt(t, n, r !== 0)
			});
		},
		la: (e, t, n, r) => {
			n = U(n), r = U(r), V([], [e, t], (e) => (St(e[0].registeredClass.instancePrototype, n, r), []));
		},
		u: (e, t, n) => {
			var r = [
				Int8Array,
				Uint8Array,
				Int16Array,
				Uint16Array,
				Int32Array,
				Uint32Array,
				Float32Array,
				Float64Array,
				Uint8ClampedArray
			][t];
			function i(e) {
				var t = E[e >> 2], n = E[e + 4 >> 2];
				return new r(b.buffer, n, t);
			}
			n = U(n), z(e, {
				name: n,
				fromWireType: i,
				readValueFromPointer: i
			}, { ignoreDuplicateRegistrations: !0 });
		},
		T: (e) => {
			z(e, Ct);
		},
		ia: (e, t) => {
			t = U(t), z(e, {
				name: t,
				fromWireType(e) {
					var t = E[e >> 2], n = Ot(e + 4, t, !0);
					return cn(e), n;
				},
				toWireType(e, t) {
					t instanceof ArrayBuffer && (t = new Uint8Array(t));
					var n, r = typeof t == "string";
					r || ArrayBuffer.isView(t) && t.BYTES_PER_ELEMENT == 1 || L("Cannot pass non-string to std::string"), n = r ? kt(t) : t.length;
					var i = sn(4 + n + 1), a = i + 4;
					return E[i >> 2] = n, r ? jt(t, a, n + 1) : H.set(t, a), i;
				},
				readValueFromPointer: M
			});
		},
		M: (e, t, n) => {
			n = U(n);
			var r, i, a;
			t === 2 ? (r = Nt, i = Lt, a = Ft) : (r = Pt, i = Rt, a = It), z(e, {
				name: n,
				fromWireType: (e) => {
					var n = E[e >> 2], i = r(e + 4, n * t, !0);
					return cn(e), i;
				},
				toWireType: (e, r) => {
					typeof r != "string" && L(`Cannot pass non-string to C++ string type ${n}`);
					var o = a(r), s = sn(4 + o + t);
					return E[s >> 2] = o / t, i(r, s + 4, o + t), s;
				},
				readValueFromPointer: M
			});
		},
		D: (e, t, n, r, i, a, o, s) => {
			N[e] = {
				name: U(t),
				rawConstructor: Y(n, r),
				rawDestructor: Y(i, a),
				valueSize: o,
				isTrivial: !!s,
				fields: []
			};
		},
		W: (e, t, n, r, i, a, o, s, c, l) => {
			N[e].fields.push({
				fieldName: U(t),
				getterReturnTypeID: n,
				getter: Y(r, i),
				getterContext: a,
				setterArgumentTypeID: o,
				setter: Y(s, c),
				setterContext: l
			});
		},
		ka: (e, t) => {
			t = U(t), z(e, {
				isVoid: !0,
				name: t,
				fromWireType: () => {},
				toWireType: () => {}
			});
		},
		ea: () => {
			x = !1, zt = 0;
		},
		oa: (e, t, n) => {
			var r = _e(Gt(e, t)), i = r[0], a = r.slice(1), o = a.map((e) => e == ht ? Kt : e.readValueFromPointer.bind(e));
			e--;
			var s = (0, Ut[`${n}${i.isVoid ? "f" : "t"}${e}`])(...i.isVoid ? o : [i.toWireType.bind(i), ...o]);
			return Vt(Je(`methodCaller<(${a.map((e) => e.name)}) => ${i.name}>`, s));
		},
		ca: mt,
		C: (e) => e ? (e = Jt(e), q.toHandle(globalThis[e])) : q.toHandle(globalThis),
		Q: (e) => {
			e > 9 && (K[e + 1] += 1);
		},
		na: (e, t, n, r, i) => Bt[e](t, n, r, i),
		ma: (e) => {
			xe(q.toValue(e)), mt(e);
		},
		$: (e, t) => {
			if (Z.has(e) && (clearTimeout(Z.get(e)), Z.delete(e)), !t) return 0;
			var n = setTimeout(() => {
				Z.delete(e), $t(un, e, en());
			}, t);
			return Z.set(e, n), 0;
		},
		aa: (e) => {
			var t = H.length;
			e >>>= 0;
			var n = nn();
			if (e > n) return !1;
			for (var r = 1; r <= 4; r *= 2) {
				var i = t * (1 + .2 / r);
				if (i = Math.min(i, e + 0x6000000), rn(Math.min(n, tn(Math.max(e, i), 65536)))) return !0;
			}
			return !1;
		},
		_: function(e, t, n) {
			var r = C();
			try {
				return T(e)(t, n);
			} catch (e) {
				if (S(r), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		J: function(e, t, n, r, i) {
			var a = C();
			try {
				return T(e)(t, n, r, i);
			} catch (e) {
				if (S(a), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		O: function(e, t, n, r) {
			var i = C();
			try {
				return T(e)(t, n, r);
			} catch (e) {
				if (S(i), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		B: function(e, t, n, r, i, a) {
			var o = C();
			try {
				return T(e)(t, n, r, i, a);
			} catch (e) {
				if (S(o), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		b: function(e, t) {
			var n = C();
			try {
				return T(e)(t);
			} catch (e) {
				if (S(n), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		A: function(e, t, n, r) {
			var i = C();
			try {
				return T(e)(t, n, r);
			} catch (e) {
				if (S(i), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		h: function(e, t, n) {
			var r = C();
			try {
				return T(e)(t, n);
			} catch (e) {
				if (S(r), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		E: function(e, t, n, r, i) {
			var a = C();
			try {
				return T(e)(t, n, r, i);
			} catch (e) {
				if (S(a), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		g: function(e, t, n, r) {
			var i = C();
			try {
				return T(e)(t, n, r);
			} catch (e) {
				if (S(i), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		k: function(e, t, n, r, i) {
			var a = C();
			try {
				return T(e)(t, n, r, i);
			} catch (e) {
				if (S(a), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		n: function(e, t, n, r, i, a) {
			var o = C();
			try {
				return T(e)(t, n, r, i, a);
			} catch (e) {
				if (S(o), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		L: function(e, t, n, r, i, a, o) {
			var s = C();
			try {
				return T(e)(t, n, r, i, a, o);
			} catch (e) {
				if (S(s), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		P: function(e, t, n, r, i, a, o) {
			var s = C();
			try {
				return T(e)(t, n, r, i, a, o);
			} catch (e) {
				if (S(s), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		F: function(e, t, n, r, i, a, o, s) {
			var c = C();
			try {
				return T(e)(t, n, r, i, a, o, s);
			} catch (e) {
				if (S(c), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		z: function(e, t, n, r, i, a, o, s, c) {
			var l = C();
			try {
				return T(e)(t, n, r, i, a, o, s, c);
			} catch (e) {
				if (S(l), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		V: function(e, t, n, r, i) {
			var a = C();
			try {
				return vn(e, t, n, r, i);
			} catch (e) {
				if (S(a), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		c: function(e) {
			var t = C();
			try {
				T(e)();
			} catch (e) {
				if (S(t), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		j: function(e, t) {
			var n = C();
			try {
				T(e)(t);
			} catch (e) {
				if (S(n), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		Y: function(e, t, n) {
			var r = C();
			try {
				T(e)(t, n);
			} catch (e) {
				if (S(r), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		d: function(e, t, n) {
			var r = C();
			try {
				T(e)(t, n);
			} catch (e) {
				if (S(r), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		N: function(e, t, n, r, i, a, o, s, c) {
			var l = C();
			try {
				T(e)(t, n, r, i, a, o, s, c);
			} catch (e) {
				if (S(l), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		H: function(e, t, n, r, i) {
			var a = C();
			try {
				T(e)(t, n, r, i);
			} catch (e) {
				if (S(a), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		f: function(e, t, n, r) {
			var i = C();
			try {
				T(e)(t, n, r);
			} catch (e) {
				if (S(i), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		I: function(e, t, n, r, i, a, o) {
			var s = C();
			try {
				T(e)(t, n, r, i, a, o);
			} catch (e) {
				if (S(s), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		l: function(e, t, n, r, i) {
			var a = C();
			try {
				T(e)(t, n, r, i);
			} catch (e) {
				if (S(a), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		Z: function(e, t, n, r, i, a, o, s) {
			var c = C();
			try {
				T(e)(t, n, r, i, a, o, s);
			} catch (e) {
				if (S(c), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		o: function(e, t, n, r, i, a) {
			var o = C();
			try {
				T(e)(t, n, r, i, a);
			} catch (e) {
				if (S(o), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		r: function(e, t, n, r, i, a, o) {
			var s = C();
			try {
				T(e)(t, n, r, i, a, o);
			} catch (e) {
				if (S(s), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		x: function(e, t, n, r, i, a, o, s) {
			var c = C();
			try {
				T(e)(t, n, r, i, a, o, s);
			} catch (e) {
				if (S(c), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		q: function(e, t, n, r, i, a, o, s, c) {
			var l = C();
			try {
				T(e)(t, n, r, i, a, o, s, c);
			} catch (e) {
				if (S(l), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		v: function(e, t, n, r, i, a, o, s, c, l) {
			var u = C();
			try {
				T(e)(t, n, r, i, a, o, s, c, l);
			} catch (e) {
				if (S(u), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		p: function(e, t, n, r, i, a, o, s, c, l, u) {
			var d = C();
			try {
				T(e)(t, n, r, i, a, o, s, c, l, u);
			} catch (e) {
				if (S(d), !(e instanceof g)) throw e;
				$(1, 0);
			}
		},
		w: (e) => e,
		da: Zt
	}, Cn = await async function() {
		function e(e) {
			return Cn = e.exports, xn(Cn), te(), Cn;
		}
		var t = ue(), n = r.instantiateWasm;
		if (n) return new Promise((r) => {
			n(t, (t, n) => {
				r(e(t));
			});
		});
		y ??= ae();
		var i = await le(p, y, t);
		return i.module, e(i.instance);
	}();
	return await async function() {
		var e;
		ne();
		var t = r.setStatus;
		t && (t("Running..."), await new Promise((e) => setTimeout(e, 1)), setTimeout(t, 1, "")), m || (re(), (e = r.onRuntimeInitialized) == null || e.call(r), ie());
	}(), r;
}
function D(e) {
	return Q(E, e);
}
async function j(e, t) {
	return _e$1(E, e, t);
}
// src/engine/barcode.js
var BarcodeError = class extends Error {};
const initBarcodes = (base) => D({
	overrides: { locateFile: (f) => f.endsWith(".wasm") ? base + "vendor/zxing_reader.wasm" : f },
	fireImmediately: true
});
const GTIN = {
	ean13: 13,
	upca: 12,
	ean8: 8
};
const checkDigit = (body) => {
	let s = 0;
	[...body].reverse().forEach((c, i) => {
		s += +c * (i % 2 ? 1 : 3);
	});
	return String((10 - s % 10) % 10);
};
const gtinOk = (d) => /^\d+$/.test(d) && checkDigit(d.slice(0, -1)) === d.at(-1);
function normalise(value, symbology = "auto", original = null) {
	const v = (value || "").trim();
	if (!v) throw new BarcodeError("Barcode is missing");
	if (/^\d(\.\d+)?[eE]\+?\d+$/.test(v)) throw new BarcodeError("Barcode was shortened by Excel (scientific notation)");
	const sym = symbology && symbology !== "auto" ? symbology : original || "";
	if (sym === "code128" || sym === "code39") {
		if (!/^[\x20-\x7e]+$/.test(v)) throw new BarcodeError("Barcode has characters this barcode type cannot hold");
		if (sym === "code39" && !/^[0-9A-Z\-. $/+%]+$/.test(v)) throw new BarcodeError("Code 39 only allows capital letters, digits and - . $ / + %");
		return [
			sym,
			v,
			null
		];
	}
	let d = v.replace(/[\s-]/g, ""), note = null;
	if (!/^\d+$/.test(d)) {
		if (GTIN[sym] || sym === "itf") throw new BarcodeError(`Barcode '${v}' must contain digits only`);
		return [
			"code128",
			v,
			null
		];
	}
	if (sym === "itf") {
		if (d.length % 2) throw new BarcodeError("ITF barcodes need an even number of digits");
		if (d.length === 14 && !gtinOk(d)) throw new BarcodeError(`Barcode ${d} has a wrong check digit`);
		return [
			"itf",
			d,
			null
		];
	}
	const fixed = GTIN[symbology], allowed = fixed ? [fixed] : [
		8,
		12,
		13
	];
	if (!allowed.includes(d.length)) {
		const n = (fixed ? [fixed] : [
			12,
			13,
			8
		]).find((n) => n - 2 <= d.length && d.length < n && gtinOk(d.padStart(n, "0")));
		if (!n) throw new BarcodeError(`Barcode ${d} has ${d.length} digits. Expected ${allowed.join(" or ")}`);
		d = d.padStart(n, "0");
		note = "Leading zero restored in barcode";
	}
	if (!gtinOk(d)) throw new BarcodeError(`Barcode ${d} has a wrong check digit`);
	return [
		{
			13: "ean13",
			12: "upca",
			8: "ean8"
		}[d.length],
		d,
		note
	];
}
function modules(sym, data) {
	const o = {};
	try {
		(0, import_JsBarcode.default)(o, sym === "upca" ? "0" + data : data, {
			format: {
				ean13: "EAN13",
				upca: "EAN13",
				ean8: "EAN8",
				code128: "CODE128",
				code39: "CODE39",
				itf: "ITF"
			}[sym],
			flat: true
		});
	} catch (e) {
		throw new BarcodeError(`Barcode '${data}' could not be encoded`);
	}
	const bits = (o.encodings || []).map((e) => e.data).join("").replace(/^0+|0+$/g, "");
	if (!bits) throw new BarcodeError(`Barcode '${data}' could not be encoded`);
	return bits;
}
const KNOWN = {
	EAN13: "ean13",
	UPCA: "upca",
	EAN8: "ean8",
	CODE128: "code128",
	CODE39: "code39",
	ITF: "itf",
	ITF14: "itf"
};
async function findBarcodes(p) {
	const d = new Uint8ClampedArray(p.w * p.h * 4);
	for (let i = 0, j = 0, k = 0; i < p.w * p.h; i++, j += p.c, k += 4) {
		d[k] = p.data[j];
		d[k + 1] = p.data[j + (p.c > 1 ? 1 : 0)];
		d[k + 2] = p.data[j + (p.c > 1 ? 2 : 0)];
		d[k + 3] = 255;
	}
	const out = [];
	for (const z of await j(new ImageData(d, p.w, p.h), {
		tryHarder: true,
		tryRotate: true,
		tryInvert: true,
		tryDownscale: true,
		maxNumberOfSymbols: 20
	})) {
		const s = KNOWN[String(z.format).toUpperCase().replace(/[-_ ]/g, "")];
		if (!s || !z.text || z.isValid === false) continue;
		const q = z.position;
		out.push({
			text: z.text,
			symbology: s,
			quad: [
				q.topLeft,
				q.topRight,
				q.bottomRight,
				q.bottomLeft
			].map((c) => [c.x, c.y])
		});
	}
	return out;
}
const LAYOUT = {
	ean13: [
		[
			0,
			1,
			-13,
			-1
		],
		[
			1,
			7,
			3.4,
			44.6
		],
		[
			7,
			13,
			50.4,
			91.6
		]
	],
	upca: [
		[
			1,
			2,
			-13,
			-1
		],
		[
			2,
			7,
			10.4,
			44.6
		],
		[
			7,
			12,
			50.4,
			84.6
		],
		[
			12,
			13,
			96,
			108
		]
	],
	ean8: [[
		0,
		4,
		3.4,
		30.6
	], [
		4,
		8,
		36.4,
		63.6
	]]
};
const long = (d) => d.length === 12 ? "0" + d : d;
const sameCode = (a, b) => a === b || /^\d+$/.test(a) && /^\d+$/.test(b) && a.replace(/^0+/, "") === b.replace(/^0+/, "");
async function readsAs(p, expected) {
	for (const s of [
		1,
		2,
		3
	]) {
		const found = await findBarcodes(s === 1 ? p : resize(p, p.w * s, p.h * s, false));
		if (found.some((b) => sameCode(b.text, expected))) return found.find((b) => !sameCode(b.text, expected))?.text || true;
	}
	return false;
}
// src/engine/ocr.js
let ort;
let det;
let rec;
let chars;
const bytes = (s) => {
	const b = atob(s), o = new Uint8Array(b.length);
	for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
	return o;
};
async function initOcr(base, detJson, recJson, wasm) {
	ort = await import(
		/* @vite-ignore */
		base + "vendor/ort.wasm.min.mjs"
);
	ort.env.wasm.numThreads = 1;
	ort.env.wasm.wasmBinary = wasm;
	ort.env.wasm.wasmPaths = { mjs: base + "vendor/ort-wasm-simd-threaded.mjs" };
	det = await ort.InferenceSession.create(bytes(detJson.data), { executionProviders: ["wasm"] });
	rec = await ort.InferenceSession.create(bytes(recJson.data), { executionProviders: ["wasm"] });
	chars = ["", ...recJson.chars];
}
function tensor(p) {
	const n = p.w * p.h, o = new Float32Array(n * 3);
	for (let i = 0, j = 0; i < n; i++, j += 3) {
		o[i] = p.data[j + 2] / 127.5 - 1;
		o[n + i] = p.data[j + 1] / 127.5 - 1;
		o[2 * n + i] = p.data[j] / 127.5 - 1;
	}
	return new ort.Tensor("float32", o, [
		1,
		3,
		p.h,
		p.w
	]);
}
const LONG = 1408;
async function read(p) {
	const a = await pass(p, LONG), b = await pass(p, 544), hit = (q, [x, y]) => {
		const xs = q.map((c) => c[0]), ys = q.map((c) => c[1]);
		return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
	};
	const mid = (q) => [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
	return [...a, ...b.filter((l) => !a.some((o) => hit(o.quad, mid(l.quad)) || hit(l.quad, mid(o.quad))))];
}
async function pass(p, long) {
	const cv = getCv();
	let k = Math.min(p.w, p.h) < 736 ? 736 / Math.min(p.w, p.h) : 1;
	k = Math.min(k, long / Math.max(p.w, p.h));
	const w = Math.max(32, Math.round(p.w * k / 32) * 32), h = Math.max(32, Math.round(p.h * k / 32) * 32);
	const res = await det.run({ x: tensor(resize(p, w, h)) }), map = Object.values(res)[0].data;
	const bin = new cv.Mat(h, w, cv.CV_8U), e = cv.Mat.ones(2, 2, cv.CV_8U), cs = new cv.MatVector(), hi = new cv.Mat(), boxes = [];
	for (let i = 0; i < map.length; i++) bin.data[i] = map[i] > .3 ? 255 : 0;
	cv.dilate(bin, bin, e);
	cv.findContours(bin, cs, hi, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
	for (let i = 0; i < Math.min(cs.size(), 1e3); i++) {
		const c = cs.get(i), r = cv.minAreaRect(c);
		c.delete();
		let { width: rw, height: rh } = r.size, a = r.angle * Math.PI / 180;
		if (Math.min(rw, rh) < 3) continue;
		const at = (sw, sh) => [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		].map(([x, y]) => [r.center.x + x * sw / 2 * Math.cos(a) - y * sh / 2 * Math.sin(a), r.center.y + x * sw / 2 * Math.sin(a) + y * sh / 2 * Math.cos(a)]);
		if (score(map, w, h, at(rw, rh)) < .5) continue;
		const grow = rw * rh * 1.6 / (2 * (rw + rh)) * 2;
		const q = order(at(rw + grow, rh + grow)).map(([x, y]) => [clamp(x / w * p.w, 0, p.w), clamp(y / h * p.h, 0, p.h)]);
		const [qw, qh] = quadSize(q);
		if (qw > 3 && qh > 3) boxes.push(q);
	}
	for (const m of [
		bin,
		e,
		cs,
		hi
	]) m.delete();
	boxes.sort((a, b) => a[0][1] - b[0][1] || a[0][0] - b[0][0]);
	const out = [];
	for (const q of boxes) {
		const [qw, qh] = quadSize(q);
		const [text, confidence] = await readLine(warp(p, homography(q, rect(0, 0, Math.round(qw), Math.round(qh))), Math.round(qw), Math.round(qh), {
			cubic: true,
			edge: true
		}));
		if (text && confidence >= .5) out.push({
			text,
			confidence,
			quad: q
		});
	}
	return out;
}
function order(q) {
	const s = [...q].sort((a, b) => a[0] - b[0]), l = s.slice(0, 2).sort((a, b) => a[1] - b[1]), r = s.slice(2).sort((a, b) => a[1] - b[1]);
	return [
		l[0],
		r[0],
		r[1],
		l[1]
	];
}
function score(map, w, h, q) {
	let s = 0, n = 0;
	const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
	for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(h - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(w - 1, Math.max(...xs)); x++) {
		let ok = true;
		for (let i = 0; i < 4 && ok; i++) {
			const a = q[i], b = q[(i + 1) % 4];
			ok = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= -1;
		}
		if (ok) {
			s += map[y * w + x];
			n++;
		}
	}
	return n ? s / n : 0;
}
async function readLine(p) {
	if (p.w < 2 || p.h < 2) return ["", 0];
	const w = clamp(Math.ceil(48 * p.w / p.h), 16, 2400), W = Math.max(320, w);
	const s = resize(p, w, 48, p.h > 48), t = new Float32Array(144 * W), src = tensor(s).data;
	for (let c = 0; c < 3; c++) for (let y = 0; y < 48; y++) t.set(src.subarray((c * 48 + y) * w, (c * 48 + y + 1) * w), (c * 48 + y) * W);
	const o = Object.values(await rec.run({ x: new ort.Tensor("float32", t, [
		1,
		3,
		48,
		W
	]) }))[0], [, T, N] = o.dims;
	let text = "", last = 0, sum = 0, n = 0;
	for (let i = 0; i < T; i++) {
		let b = 0, v = -1;
		for (let j = 0; j < N; j++) {
			const x = o.data[i * N + j];
			if (x > v) {
				v = x;
				b = j;
			}
		}
		if (b && b !== last) {
			text += chars[b];
			sum += v;
			n++;
		}
		last = b;
	}
	return [text.trim(), n ? sum / n : 0];
}
const kindOf = (r) => r.field === "barcode" ? "barcode" : "text";
function fitSurface(p, use, order) {
	const { w, h } = p, N = order > 1 ? 6 : 3;
	const basis = (x, y, o) => {
		const a = x / Math.max(w, 1) * 2 - 1, b = y / Math.max(h, 1) * 2 - 1;
		o[0] = 1;
		o[1] = a;
		o[2] = b;
		if (N > 3) {
			o[3] = a * a;
			o[4] = a * b;
			o[5] = b * b;
		}
	};
	const A = Array.from({ length: N }, () => new Array(N).fill(0)), B = Array.from({ length: N }, () => [
		0,
		0,
		0
	]), v = new Array(N).fill(0);
	let count = 0;
	for (const u of use) count += u ? 1 : 0;
	const every = Math.max(1, Math.floor(count / 2e4));
	let seen = 0;
	for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
		if (!use[i] || seen++ % every) continue;
		basis(x, y, v);
		for (let r = 0; r < N; r++) {
			for (let c = 0; c < N; c++) A[r][c] += v[r] * v[c];
			for (let c = 0; c < 3; c++) B[r][c] += v[r] * p.data[i * 3 + c];
		}
	}
	for (let r = 0; r < N; r++) A[r][r] += 1e-6;
	const k = solve(A, B), o = img(w, h, 3, Float32Array);
	for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 3) {
		basis(x, y, v);
		for (let c = 0; c < 3; c++) {
			let s = 0;
			for (let r = 0; r < N; r++) s += k[r][c] * v[r];
			o.data[i + c] = s;
		}
	}
	return o;
}
const maxDiff = (a, b) => {
	const n = a.w * a.h, o = new Float32Array(n);
	for (let i = 0, j = 0; i < n; i++, j += 3) o[i] = Math.max(Math.abs(a.data[j] - b.data[j]), Math.abs(a.data[j + 1] - b.data[j + 1]), Math.abs(a.data[j + 2] - b.data[j + 2]));
	return o;
};
const pickBy = (v, use) => {
	const o = [];
	for (let i = 0; i < v.length; i++) if (use[i]) o.push(v[i]);
	return o;
};
const total = (a) => {
	let s = 0;
	for (const x of a) s += x ? 1 : 0;
	return s;
};
const mask8 = (w, h, a) => ({
	w,
	h,
	c: 1,
	data: a instanceof Uint8Array ? a : Uint8Array.from(a, (v) => v ? 1 : 0)
});
function dominant(g, inside, preferLight) {
	const hist = /* @__PURE__ */ new Float32Array(256), vals = pickBy(g, inside);
	for (const v of vals) hist[v]++;
	let best = 0, at = 0, from = 0;
	if (preferLight) from = Math.floor((percentile(vals, 3) + percentile(vals, 97)) / 2);
	for (let i = from; i < 256; i++) {
		let s = 0;
		for (let d = -8; d <= 8; d++) if (i + d >= from && i + d < 256) s += hist[i + d] * Math.exp(-d * d / 18);
		if (s > best) {
			best = s;
			at = i;
		}
	}
	return at;
}
function analyse(photo, region, blocks = null) {
	const q = region.quad, [qw, qh] = quadSize(q), barcode = kindOf(region) === "barcode";
	const pad = Math.floor(Math.max(8, Math.min(qh * .5, 80))), b = bounds(q);
	const x0 = Math.max(Math.floor(b[0]) - pad, 0), y0 = Math.max(Math.floor(b[1]) - pad, 0);
	const p = crop(photo, x0, y0, Math.min(Math.ceil(b[2]) + pad, photo.w), Math.min(Math.ceil(b[3]) + pad, photo.h)), { w, h } = p, n = w * h, lq = shift(q, x0, y0), issues = [];
	const poly = polygon(w, h, lq, 1), inside = poly.data, area = Math.max(total(inside), 1);
	const smooth = blur(p, .8), g = gray(smooth).data, rim = dilate(poly, 5).data.map((v, i) => v && !inside[i] ? 1 : 0);
	let mode = dominant(g, inside, barcode);
	if (!barcode && total(rim) > 40) {
		const m = dominant(g, rim, false);
		let c = 0;
		for (let i = 0; i < n; i++) if (inside[i] && Math.abs(g[i] - m) < 14) c++;
		if (c / area > .08) mode = m;
	}
	let near = Uint8Array.from(g, (v, i) => inside[i] && Math.abs(v - mode) < 14 ? 1 : 0);
	if (total(near) < 30) near = inside;
	let surf = fitSurface(p, near, 1);
	const wide = dilate(poly, 5).data;
	for (let step = 0; step < 3; step++) {
		const d = maxDiff(smooth, surf), s = 1.4826 * percentile(pickBy(d, near), 50) + .5, t = Math.max(6, 3.5 * s);
		near = Uint8Array.from(d, (v, i) => v < t && wide[i] ? 1 : 0);
		if (total(near) < 30) {
			near = inside;
			break;
		}
		surf = fitSurface(p, near, step ? 2 : 1);
	}
	const diff = maxDiff(smooth, surf), contrast = percentile(pickBy(diff, inside), 99.5), noise = percentile(pickBy(diff, near), 50) * 1.4826 + .3;
	const cut = Math.max(9, 4.5 * noise, contrast * .22), strong = Uint8Array.from(diff, (v) => v > cut ? 1 : 0);
	const { n: parts, labels, stats } = components(mask8(w, h, strong)), tot = new Int32Array(parts), ins = new Int32Array(parts), use = new Uint8Array(parts);
	for (let i = 0; i < n; i++) {
		tot[labels[i]]++;
		if (inside[i]) ins[labels[i]]++;
	}
	let foreign = 0;
	for (let i = 1; i < parts; i++) {
		if (tot[i] < 3 || !ins[i]) continue;
		const [bx, by, bw, bh] = stats.subarray(i * 5, i * 5 + 4), frac = ins[i] / tot[i], edge = bx === 0 || by === 0 || bx + bw >= w || by + bh >= h;
		if (frac < .45 || edge && frac < (barcode ? .8 : .985)) {
			foreign += ins[i];
			continue;
		}
		use[i] = 1;
	}
	let ink = Uint8Array.from(labels, (l) => use[l]);
	if (foreign / area > .012) issues.push("A line or another object crosses this box");
	const Hl = localToImage(lq), bg = [
		0,
		0,
		0
	];
	for (let i = 0; i < n; i++) if (inside[i]) for (let c = 0; c < 3; c++) bg[c] += surf.data[i * 3 + c] / area;
	const light = (bg[0] + bg[1] + bg[2]) / 3, inkCount = total(ink);
	const stuck = !!region.text.trim() && (inkCount / area < .01 || foreign / area > .22 || !barcode && inkCount / area > .62);
	let inkBox = null, colour = light > 110 ? [
		30,
		30,
		30
	] : [
		235,
		235,
		235
	];
	const median = (at) => [
		0,
		1,
		2
	].map((c) => percentile(at.map((i) => p.data[i * 3 + c]), 50));
	if (inkCount) {
		const idx = [];
		for (let i = 0; i < n; i++) if (ink[i]) idx.push(i);
		const loc = apply(invert(Hl), idx.map((i) => [i % w, Math.floor(i / w)])), xs = loc.map((l) => l[0]), ys = loc.map((l) => l[1]);
		inkBox = [
			percentile(xs, .15),
			percentile(ys, .15),
			percentile(xs, 99.85) + 1,
			percentile(ys, 99.85) + 1
		];
		const core = percentile(idx.map((i) => diff[i]), 82);
		colour = median(idx.filter((i) => diff[i] >= core));
	}
	const cover = (pts) => {
		const m = polygon(w, h, pts, 1).data;
		ink = Uint8Array.from(ink, (v, i) => v | m[i]);
	};
	if (blocks) {
		ink = new Uint8Array(n);
		for (const b of blocks) cover(apply(Hl, b));
	} else if (barcode && inkBox && !stuck) cover(apply(Hl, rect(inkBox[0] - 2, inkBox[1] - 2, inkBox[2] + 2, inkBox[3] + 2)));
	if (stuck && !blocks) {
		ink = inside.slice();
		inkBox = [
			qh * .12,
			qh * .14,
			qw - qh * .12,
			qh * .86
		];
		const gi = pickBy(g, inside), dark = percentile(gi, 2) < light - 40, lim = percentile(gi, dark ? 6 : 94), at = [];
		for (let i = 0; i < n; i++) if (inside[i] && (dark ? g[i] <= lim : g[i] >= lim)) at.push(i);
		if (at.length) colour = median(at);
	}
	const r = clamp(Math.round(qh * .035), 2, 6), mask = dilate(mask8(w, h, ink), 2 * r + 1, true).data, ink3 = dilate(mask8(w, h, ink), 3).data;
	for (let i = 0; i < n; i++) if (strong[i] && !ink3[i] && tot[labels[i]] > 12) mask[i] = 0;
	const zone = dilate(poly, 2 * Math.floor(Math.max(3, qh * .18)) + 1).data, busy = dilate(mask8(w, h, strong.map((v, i) => v | ink[i])), 2 * (r + 2) + 1).data;
	const clean = Uint8Array.from(zone, (v, i) => v && !busy[i] ? 1 : 0), cleanCount = total(clean), resid = Float32Array.from(p.data, (v, i) => v - surf.data[i]);
	let texture = 0, grain = noise;
	const enough = cleanCount > Math.max(60, .02 * area), slow = enough ? spread(w, h, resid, clean) : new Float32Array(n * 3);
	if (enough) {
		let s2 = 0;
		for (let i = 0; i < n * 3; i++) if (clean[i / 3 | 0]) s2 += (resid[i] - slow[i]) ** 2;
		grain = Math.sqrt(s2 / (cleanCount * 3));
		const errs = [], dx = Math.round(qw * .3), dy = Math.round(Math.min(pad, qh * .45));
		for (const [ox, oy] of [
			[0, -dy],
			[0, dy],
			[dx, 0],
			[-dx, 0]
		]) {
			const test = new Uint8Array(n), rest = clean.slice();
			let c = 0;
			for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
				const a = x - ox, b = y - oy, i = y * w + x;
				if (a >= 0 && b >= 0 && a < w && b < h && mask[b * w + a] && clean[i]) {
					test[i] = 1;
					rest[i] = 0;
					c++;
				}
			}
			if (c < 80 || cleanCount - c < 80) continue;
			const guess = spread(w, h, resid, rest);
			let e = 0;
			for (let i = 0; i < n; i++) if (test[i]) for (let k = 0; k < 3; k++) e += (guess[i * 3 + k] - slow[i * 3 + k]) ** 2;
			errs.push(Math.sqrt(e / (c * 3)));
		}
		if (errs.length) texture = errs.reduce((x, y) => x + y, 0) / errs.length;
	} else issues.push("Too little plain background around the text");
	if (texture > 11) issues.push("Background is patterned or uneven");
	if (stuck && !blocks) issues.push("Old text could not be separated, so the whole box was cleared");
	else if (!inkCount) issues.push("No text found inside this box");
	else if (contrast < 28) issues.push("Text is faint against its background");
	const around = dilate(mask8(w, h, mask), 3).data;
	return {
		x: x0,
		y: y0,
		w,
		h,
		mask,
		fill: fillIn(p, surf, resid, slow, mask, clean, enough),
		texture,
		surf,
		bg,
		ink: colour,
		grain: Math.min(grain, 6),
		inkBox,
		issues,
		stuck,
		obstacle: strong.map((v, i) => v && !around[i] ? 1 : 0)
	};
}
function spread(w, h, src, known) {
	const n = w * h, c = {
		w,
		h,
		c: 1,
		data: new Float32Array(n)
	}, v = {
		w,
		h,
		c: 3,
		data: new Float32Array(n * 3)
	};
	for (let i = 0; i < n; i++) if (known[i]) {
		c.data[i] = 1;
		for (let k = 0; k < 3; k++) v.data[i * 3 + k] = src[i * 3 + k];
	}
	const den = blur(c, 2).data, num = blur(v, 2).data;
	let level = {
		w,
		h,
		d: new Float32Array(n * 3),
		m: new Float32Array(n)
	};
	for (let i = 0; i < n; i++) if (den[i] > .25) {
		level.m[i] = 1;
		for (let k = 0; k < 3; k++) level.d[i * 3 + k] = num[i * 3 + k] / den[i];
	}
	const stack = [level];
	while (Math.max(level.w, level.h) > 2) {
		const W = Math.ceil(level.w / 2), H = Math.ceil(level.h / 2), next = {
			w: W,
			h: H,
			d: new Float32Array(W * H * 3),
			m: new Float32Array(W * H)
		};
		for (let y = 0; y < level.h; y++) for (let x = 0; x < level.w; x++) {
			const i = y * level.w + x, j = (y >> 1) * W + (x >> 1), m = level.m[i];
			if (m) {
				next.m[j] += m;
				for (let k = 0; k < 3; k++) next.d[j * 3 + k] += m * level.d[i * 3 + k];
			}
		}
		for (let j = 0; j < W * H; j++) if (next.m[j]) {
			for (let k = 0; k < 3; k++) next.d[j * 3 + k] /= next.m[j];
			next.m[j] = Math.min(1, next.m[j]);
		}
		stack.push(level = next);
	}
	for (let l = stack.length - 2; l >= 0; l--) {
		const a = stack[l], b = stack[l + 1];
		for (let y = 0; y < a.h; y++) {
			const fy = Math.max(0, Math.min(b.h - 1, (y - .5) / 2)), y0 = Math.floor(fy), y1 = Math.min(b.h - 1, y0 + 1), ty = fy - y0;
			for (let x = 0; x < a.w; x++) {
				const i = y * a.w + x, m = a.m[i];
				if (m >= 1) continue;
				const fx = Math.max(0, Math.min(b.w - 1, (x - .5) / 2)), x0 = Math.floor(fx), x1 = Math.min(b.w - 1, x0 + 1), tx = fx - x0;
				for (let k = 0; k < 3; k++) {
					const u = (b.d[(y0 * b.w + x0) * 3 + k] * (1 - tx) + b.d[(y0 * b.w + x1) * 3 + k] * tx) * (1 - ty) + (b.d[(y1 * b.w + x0) * 3 + k] * (1 - tx) + b.d[(y1 * b.w + x1) * 3 + k] * tx) * ty;
					a.d[i * 3 + k] = a.d[i * 3 + k] * m + u * (1 - m);
				}
				a.m[i] = 1;
			}
		}
	}
	return stack[0].d;
}
function fillIn(p, surf, resid, slow, hole, clean, enough) {
	const { w, h } = p, n = w * h, soft = blur({
		w,
		h,
		c: 3,
		data: slow
	}, Math.max(1, Math.min(w, h) * .015)).data;
	const o = new Uint8ClampedArray(n * 3), rnd = random(1), hops = Array.from({ length: 60 }, () => [Math.floor(rnd() * 2 * h) - h, Math.floor(rnd() * 2 * w) - w]);
	const size = [];
	for (let i = 0; i < n; i += 3) if (clean[i]) size.push(Math.abs(resid[i * 3 + 1] - slow[i * 3 + 1]));
	const lim = 2.6 * percentile(size, 68) + .5;
	for (let i = 0; i < n; i++) {
		if (!hole[i]) continue;
		const x = i % w, y = (i - x) / w;
		let from = -1;
		if (enough) for (const [dy, dx] of hops) {
			const a = x + dx, b = y + dy;
			if (a >= 0 && a < w && b >= 0 && b < h && clean[b * w + a]) {
				from = b * w + a;
				break;
			}
		}
		for (let c = 0; c < 3; c++) o[i * 3 + c] = surf.data[i * 3 + c] + soft[i * 3 + c] + (from < 0 ? 0 : clamp(resid[from * 3 + c] - slow[from * 3 + c], -lim, lim));
	}
	return o;
}
function applyErase(photo, a) {
	for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) if (a.mask[i]) {
		const j = ((y + a.y) * photo.w + x + a.x) * 3;
		for (let c = 0; c < 3; c++) photo.data[j + c] = a.fill[i * 3 + c];
	}
}
function erf(x) {
	const t = 1 / (1 + .3275911 * Math.abs(x));
	const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x);
	return x < 0 ? -y : y;
}
function edgeBlur(alpha, mask, w, h) {
	const g = [];
	for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
		const i = y * w + x;
		if (mask[i]) {
			const v = Math.hypot(alpha[i + 1] - alpha[i], alpha[i + w] - alpha[i]);
			if (v > .12) g.push(v);
		}
	}
	if (g.length < 20) return .9;
	const peak = clamp(percentile(g, 93), .1, .98);
	let best = .9, err = 9;
	for (let s = .3; s <= 4; s += .025) {
		const e = Math.abs(erf(.5 / (s * Math.SQRT2)) - peak);
		if (e < err) {
			err = e;
			best = s;
		}
	}
	return best;
}
const doubt = (name, text) => /^Arimo /.test(name) ? 0 : .09 / Math.max(1, new Set(text.replace(/\s/g, "")).size);
function calibrate(photo, region, a) {
	const [w, h] = quadSize(region.quad), text = region.text.trim(), all = catalogue().filter((f) => region.field !== "barcode_text" || f === region.font || !/Mono/.test(f));
	const only = all.includes(region.font) ? region.font : all.includes(base(region.face || "")) ? region.face : null, fallback = only || "Arimo Bold";
	const make = (font, size, stretch, x0, x1, baseline, ink, sigma, match) => ({
		font,
		size,
		stretch,
		x0,
		x1,
		baseline,
		ink,
		sigma,
		match
	});
	if (!a.inkBox) {
		const [, t, , b] = metrics(fallback, "H");
		return make(fallback, h * .7 * 200 / (b - t), 1, h * .1, w - h * .1, h * .85, a.ink, .6, 0);
	}
	const [x0, y0, x1, y1] = a.inkBox, iw = Math.max(x1 - x0, 2), ih = Math.max(y1 - y0, 2);
	const plain = () => {
		const [l, t, r, b] = metrics(fallback, text || "H"), size = ih * 200 / (b - t);
		return make(fallback, size, text ? clamp(iw / ((r - l) * size / 200), .7, 1.2) : 1, x0, x1, y1 - b * size / 200, a.ink, .6, 0);
	};
	if (!text || a.stuck) return plain();
	const m = ih * .3, Hl = localToImage(shift(region.quad, a.x, a.y)), axis = [
		0,
		1,
		2
	].map((c) => a.ink[c] - a.bg[c]), len = Math.max(axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2, 1);
	const alpha = img(a.w, a.h, 1, Float32Array);
	for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) {
		const j = ((y + a.y) * photo.w + x + a.x) * 3;
		let s = 0;
		for (let c = 0; c < 3; c++) s += (photo.data[j + c] - a.surf.data[i * 3 + c]) * axis[c];
		alpha.data[i] = clamp(s / len, -.2, 1.2);
	}
	const soft = edgeBlur(alpha.data, a.mask, a.w, a.h);
	for (let i = 0; i < alpha.data.length; i++) if (!a.mask[i]) alpha.data[i] = 0;
	const look = (tall) => {
		const ss = clamp(tall / ih, .15, 4), pw = Math.round((iw + 2 * m) * ss), ph = Math.round((ih + 2 * m) * ss);
		const haze = tall < ih ? .4 / ss : 0, seen = warp(haze ? blur(alpha, haze) : alpha, mul(Hl, [
			1 / ss,
			0,
			x0 - m,
			0,
			1 / ss,
			y0 - m,
			0,
			0,
			1
		]), pw, ph, { inverse: true }).data;
		let energy = 1e-6, heavy = 0;
		for (const v of seen) {
			energy += v * v;
			if (v > 0) heavy += v;
		}
		heavy = Math.max(heavy, .001);
		return {
			ss,
			pw,
			ph,
			seen,
			box: [
				m * ss,
				m * ss,
				(m + iw) * ss,
				(m + ih) * ss
			],
			test: (g, p, sigma) => {
				const r = blur(warp(g, [
					(p[2] - p[0]) / g.w,
					0,
					p[0],
					0,
					(p[3] - p[1]) / g.h,
					p[1],
					0,
					0,
					1
				], pw, ph), Math.hypot(sigma, haze) * ss).data;
				let rs = 0, rr = 1e-6, sum = 0;
				for (let i = 0; i < r.length; i++) {
					rs += r[i] * seen[i];
					rr += r[i] * r[i];
					sum += r[i];
				}
				const k = clamp(rs / rr, 1, 1.6);
				let e = 0;
				for (let i = 0; i < r.length; i++) {
					const d = seen[i] - k * r[i];
					e += d * d;
				}
				return [e / energy + .35 * Math.abs(Math.log(Math.max(sum, .001) / heavy)), k];
			}
		};
	};
	const words = text.split(/\s+/), breaks = words.length - 1, near = look(40);
	const share = (() => {
		if (!breaks) return null;
		const runs = [], [l, , r] = near.box, col = (x) => {
			let s = 0;
			for (let y = 0; y < near.ph; y++) s = Math.max(s, near.seen[y * near.pw + x]);
			return s > .3;
		};
		let last = null;
		for (let x = Math.floor(l) - 2; x <= Math.ceil(r) + 2; x++) if (col(x)) {
			if (last !== null && x - last > 1) runs.push(x - last - 1);
			last = x;
		}
		runs.sort((p, q) => q - p);
		return runs.length >= breaks && (runs.length === breaks || runs[breaks - 1] > 1.25 * runs[breaks]) ? runs.slice(0, breaks).reduce((p, q) => p + q, 0) / breaks / (r - l) : null;
	})();
	const own = region.face && !region.near;
	const letter = (font, track) => {
		if (own) return font;
		if (share === null) return spaced(font, track, 0);
		const plain = spaced(font, track, 0), [l, , r] = metrics(plain, text);
		let gaps = 0;
		for (let i = 1; i <= breaks; i++) {
			const before = words.slice(0, i).join(" "), upTo = before + " " + words[i], a = metrics(plain, before), b = metrics(plain, words[i]), c = metrics(plain, upTo);
			gaps += c[2] - (b[2] - b[0]) - a[2];
		}
		const gap = (share * (r - l) - gaps / breaks) / (1 - breaks * share) / 200;
		return spaced(font, track, +clamp(gap, -.3, 1).toFixed(3));
	};
	const odd = (off) => .1 * Math.max(0, off - .05) + 3 * Math.max(0, off - .62);
	const wish = (name) => doubt(name, text) + .15 * Math.abs(spacing(name)[0]);
	const attempt = (font, track, v = near) => {
		const name = letter(font, track), [l, t, r, b] = metrics(name, text), off = Math.abs(Math.log(iw / ih / ((r - l) / (b - t))));
		const g = textMask(name, text, Math.max(4, Math.round(iw * v.ss)), Math.max(4, Math.round(ih * v.ss)));
		return g ? {
			font,
			track,
			name,
			g,
			off,
			score: v.test(g, v.box, soft)[0] + odd(off) + wish(name)
		} : null;
	};
	let trial = (only ? [only] : all).map((f) => attempt(f, 0)).filter(Boolean).sort((p, q) => p.score - q.score);
	if (!trial.length) return plain();
	if ([...text].length > 1 && !own) trial = trial.slice(0, 10).map((t) => {
		for (const step of [
			.05,
			.025,
			.0125
		]) for (let go = 0; go < 5; go++) {
			const c = [t.track - step, t.track + step].filter((v) => v >= -.05 && v <= .3).map((v) => attempt(t.font, +v.toFixed(4))).filter((c) => c && c.score < t.score - .001).sort((p, q) => p.score - q.score)[0];
			if (!c) break;
			t = c;
		}
		return t;
	}).sort((p, q) => p.score - q.score);
	const settle = (v, c, step, stop) => {
		const g = textMask(c.name, text, Math.max(4, Math.round(iw * v.ss)), Math.max(4, Math.round(ih * v.ss)));
		let p = c.p ? c.p.map((x) => x * v.ss) : [...v.box], sigma = c.sigma || soft, [err, k] = v.test(g, p, sigma);
		for (step *= v.ss; step > stop;) {
			let moved = false;
			for (let i = 0; i < 4; i++) for (const d of [step, -step]) {
				const q = [...p];
				q[i] += d;
				const [e, kk] = v.test(g, q, sigma);
				if (e < err - 1e-5) {
					p = q;
					err = e;
					k = kk;
					moved = true;
					break;
				}
			}
			for (const q of [sigma * 1.18, sigma / 1.18]) if (q >= Math.max(.3, soft * .7) && q <= soft * 1.25) {
				const [e, kk] = v.test(g, p, q);
				if (e < err - 1e-5) {
					sigma = q;
					err = e;
					k = kk;
					moved = true;
					break;
				}
			}
			if (!moved) step /= 2;
		}
		return {
			...c,
			p: p.map((x) => x / v.ss),
			sigma,
			k,
			err,
			score: err + odd(c.off) + wish(c.name)
		};
	};
	const good = trial.filter((t, i) => i < (only ? 1 : 7) || i < 14 && /^Arimo /.test(t.font)).flatMap((t) => t.track ? [t, attempt(t.font, 0)] : [t]).map((c) => settle(near, c, .05 * ih, .3)).sort((p, q) => p.score - q.score);
	if (region.quick) return {
		total: good[0].score,
		font: good[0].name
	};
	const fine = look(60), ranked = good.slice(0, 8).map((c) => c.name), won = good.slice(0, 3).map((c) => settle(fine, c, .02 * ih, .2)).sort((p, q) => p.score - q.score)[0];
	const [total, name, p, sigma, k, err] = [
		won.score,
		won.name,
		won.p.map((x) => x * fine.ss),
		won.sigma,
		won.k,
		won.err
	], [bx0, by0, bx1, by1] = [
		p[0] / fine.ss - m + x0,
		p[1] / fine.ss - m + y0,
		p[2] / fine.ss - m + x0,
		p[3] / fine.ss - m + y0
	];
	const [l, t, r, b] = metrics(name, text), size = (by1 - by0) * 200 / (b - t), stretch = clamp((bx1 - bx0) / ((r - l) * size / 200), .5, 1.95);
	return {
		...make(name, size, stretch, bx0 - l * size / 200 * stretch, bx1, by0 - t * size / 200, [
			0,
			1,
			2
		].map((c) => clamp(a.bg[c] + (a.ink[c] - a.bg[c]) * k, 0, 255)), sigma, clamp(1 - err, 0, 1)),
		total,
		ranked
	};
}
const alignOf = (r) => r.align !== "auto" ? r.align : r.field === "barcode_text" ? "center" : "left";
function fitText(region, st, text) {
	const [w] = quadSize(region.quad), [l, , r] = metrics(st.font, text), pinned = st.anchor != null && !["left", "right"].includes(region.align), al = pinned ? "center" : alignOf(region);
	let size = st.size * region.scale, width = (r - l) * size / 200 * st.stretch;
	const left = st.x0 + metrics(st.font, region.text.trim() || text)[0] * st.size / 200 * st.stretch, mid = pinned ? st.anchor : region.align === "center" ? w / 2 : (left + st.x1) / 2;
	const room = al === "left" ? w - left - 1 : al === "right" ? st.x1 - 1 : 2 * Math.min(mid, w - mid) - 2;
	const fit = width <= room ? 1 : Math.max(room, 1) / width;
	size *= fit;
	width *= fit;
	const x = {
		left,
		right: st.x1 - width,
		center: mid - width / 2
	}[al];
	let baseline = st.baseline;
	if (region.scale !== 1 || fit < 1) {
		const [, t, , b] = metrics(st.font, "H");
		baseline -= (b - t) * (st.size - size) / 200 / 2;
	}
	return {
		size,
		fit,
		x: x - l * size / 200 * st.stretch,
		baseline,
		width
	};
}
function blend(photo, region, ink, sigma, a, layer, ss, tails = 0) {
	const Hl = localToImage(shift(region.quad, a.x, a.y)), [w, h] = quadSize(region.quad);
	let cov = warp(blur(layer, ss * .32), mul(mul(Hl, [
		1,
		0,
		0,
		0,
		1,
		-tails,
		0,
		0,
		1
	]), [
		1 / ss,
		0,
		0,
		0,
		1 / ss,
		0,
		0,
		0,
		1
	]), a.w, a.h);
	sigma = Math.sqrt(Math.max(sigma ** 2 - .32 ** 2, 0));
	if (sigma > .2) cov = blur(cov, sigma);
	const box = dilate(polygon(a.w, a.h, apply(Hl, rect(0, -tails, w, h + tails)), 1), 3).data, rnd = random(3);
	const lum = (c) => (c[0] + c[1] + c[2]) / 3 + 20, tone = .8 * clamp(lum(ink) / lum(a.bg), .3, 1);
	let hits = 0;
	for (let i = 0; i < cov.data.length; i++) {
		const c = box[i] ? cov.data[i] / 255 : 0;
		if (c <= .004) continue;
		if (c > .35 && a.obstacle[i]) hits++;
		const j = (Math.floor(i / a.w) + a.y) * photo.w * 3 + (i % a.w + a.x) * 3;
		const grain = a.grain > .4 ? Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd()) * a.grain * tone : 0;
		for (let k = 0; k < 3; k++) {
			const v = ink[k] * clamp(a.surf.data[i * 3 + k] / Math.max(a.bg[k], 1), .5, 1.6) + grain;
			photo.data[j + k] = clamp(photo.data[j + k] * (1 - c) + v * c + .5, 0, 255);
		}
	}
	return hits > 4;
}
function drawText(photo, region, a, st, text) {
	const issues = [], lost = missingGlyphs(st.font, text);
	if (lost) issues.push(`Font cannot print: ${lost}`);
	const f = fitText(region, st, text);
	if (f.fit < .75) issues.push(`Text shrunk to ${Math.round(f.fit * 100)}% to fit the box`);
	const [w, h] = quadSize(region.quad), ss = clamp(110 / Math.max(f.size, 1), 1.5, 5), size = f.size * ss, tail = .4 * h;
	const layer = warp(draw(st.font, text, size, 6, Math.ceil(size * 1.3), Math.ceil(metrics(st.font, text)[4] * size / 200) + 14, Math.ceil(size * 1.8)), [
		st.stretch,
		0,
		f.x * ss - 6 * st.stretch,
		0,
		1,
		(f.baseline + tail) * ss - Math.ceil(size * 1.3),
		0,
		0,
		1
	], Math.ceil(w * ss), Math.ceil((h + 2 * tail) * ss));
	if (blend(photo, region, st.ink, st.sigma, a, layer, ss, tail)) issues.push("New text touches something next to it");
	return issues;
}
function restore(photo, original, a) {
	for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i++) if (a.mask[i]) {
		const j = ((y + a.y) * photo.w + x + a.x) * 3;
		for (let c = 0; c < 3; c++) photo.data[j + c] = original.data[j + c];
	}
}
function freeSpace(photo, region, limit, a, left = false) {
	const [w, h] = quadSize(region.quad), n = Math.max(1, Math.floor(limit)), top = a.inkBox ? Math.max(0, a.inkBox[1] - 2) : 0, H = Math.max(3, Math.floor((a.inkBox ? Math.min(h, a.inkBox[3] + 2) : h) - top)), lead = clamp(Math.floor(a.inkBox ? (left ? a.inkBox[0] : w - a.inkBox[2]) - 1.5 : 4), 1, 4);
	const M = left ? [
		-1,
		0,
		lead,
		0,
		1,
		top,
		0,
		0,
		1
	] : [
		1,
		0,
		w - lead,
		0,
		1,
		top,
		0,
		0,
		1
	];
	const s = blur(warp(photo, mul(localToImage(region.quad), M), n + lead, H, {
		inverse: true,
		fill: [
			0,
			255,
			0,
			0
		]
	}), 1).data;
	const past = new Float32Array(H * 3);
	let gone = 0;
	for (let y = 0; y < H * 3; y++) past[y] = a.bg[y % 3];
	for (let x = 0; x < n + lead; x++) {
		let bad = 0;
		for (let y = 0; y < H; y++) {
			const j = (y * (n + lead) + x) * 3;
			let d = 0;
			for (let k = 0; k < 3; k++) {
				if (x === 0) {
					const v = s[j + k];
					if (Math.abs(v - past[y * 3 + k]) < 45) past[y * 3 + k] = v;
				}
				d = Math.max(d, Math.abs(s[j + k] - past[y * 3 + k]));
			}
			if (d > 20) bad++;
			else for (let k = 0; k < 3; k++) past[y * 3 + k] += (s[j + k] - past[y * 3 + k]) * .12;
		}
		if (bad / H > .06) {
			if (++gone > 1) return Math.max(0, x - lead - 1 - Math.max(3, h * .06));
		} else gone = 0;
	}
	return Math.max(0, n - Math.max(3, h * .06));
}
// src/engine/barbox.js
const symOf = (t) => ({
	13: "ean13",
	12: "upca",
	8: "ean8"
})[/^\d+$/.test(t) && gtinOk(t) ? t.length : 0];
function measure(photo, quad, text = "") {
	const [w, h] = quadSize(quad), k = clamp(500 / w, .5, 4), mx = .25 * w, W = Math.round(1.5 * w * k), H = Math.round((h + .3 * w) * k);
	const g = gray(warp(photo, mul(localToImage(quad), [
		1 / k,
		0,
		-mx,
		0,
		1 / k,
		0,
		0,
		0,
		1
	]), W, H, {
		inverse: true,
		edge: true
	})).data;
	const a = Math.round(mx * k), b = Math.min(W, Math.round((mx + w) * k)), boxH = Math.min(H, Math.round(h * k)), row = (y) => g.subarray(y * W, (y + 1) * W);
	const like = (p, q) => {
		let mp = 0, mq = 0, n = b - a;
		for (let x = a; x < b; x++) {
			mp += p[x] / n;
			mq += q[x] / n;
		}
		let s = 0, u = .001, v = .001;
		for (let x = a; x < b; x++) {
			const i = p[x] - mp, j = q[x] - mq;
			s += i * j;
			u += i * i;
			v += j * j;
		}
		return Math.max(0, s / Math.sqrt(u * v));
	};
	let best = 0, seed = -1;
	const near = Math.max(2, Math.round(boxH * .07));
	for (let y = near; y < Math.min(boxH * .8, H - near); y++) {
		const r = row(y), c = (percentile(r.subarray(a, b), 8) + percentile(r.subarray(a, b), 92)) / 2;
		let n = 0;
		for (let x = a + 1; x < b; x++) if (r[x] < c !== r[x - 1] < c) n++;
		if (n < 16) continue;
		n *= Math.min(like(r, row(y - near)), like(r, row(y + near))) ** 2;
		n -= Math.abs(y - boxH * .4) / boxH * 6;
		if (n > best) {
			best = n;
			seed = y;
		}
	}
	if (best < 10) return null;
	const ref = Float32Array.from(row(seed)), flat = Array.from(ref.subarray(a, b)), lo = percentile(flat, 8), cut = (lo + percentile(flat, 92)) / 2;
	const mid = a + b >> 1, gap = .09 * (b - a);
	const edge = (d) => {
		let x = mid, last = mid;
		while (x >= 0 && x < W && Math.abs(x - last) < gap) {
			if (ref[x] < cut) last = x;
			x += d;
		}
		return last;
	};
	const X0 = edge(-1), X1 = edge(1) + 1, span = X1 - X0;
	if (span < .3 * (b - a)) return null;
	const grow = (d) => {
		const f = Float32Array.from(ref.subarray(X0, X1));
		let y = seed;
		for (; y + d >= 0 && y + d < H; y += d) {
			const r = row(y + d).subarray(X0, X1);
			let mr = 0, mf = 0;
			for (let i = 0; i < span; i++) {
				mr += r[i] / span;
				mf += f[i] / span;
			}
			let s = 0, p = .001, q = .001;
			for (let i = 0; i < span; i++) {
				const u = r[i] - mr, v = f[i] - mf;
				s += u * v;
				p += u * u;
				q += v * v;
			}
			if (s / Math.sqrt(p * q) < .62) break;
			for (let i = 0; i < span; i++) f[i] += (r[i] - f[i]) * .08;
		}
		return y;
	};
	const top = grow(-1), bars = grow(1) + 1;
	if (bars - top < .1 * span) return null;
	const m = span / (symOf(text) === "ean8" ? 67 : 95);
	const dark = (y, from, to) => {
		const r = row(y), light = percentile(r.subarray(X0, X1), 90), c = Math.min(cut + 12, (lo + light) / 2);
		let n = 0;
		from = Math.max(0, Math.round(from));
		to = Math.min(W, Math.round(to));
		for (let x = from; x < to; x++) if (r[x] < c) n++;
		return n / Math.max(1, to - from);
	};
	let guard = bars;
	if (symOf(text)) {
		const c = symOf(text) === "ean8" ? 33.5 : 47.5, long = [
			[0, 3],
			[c - 1.5, c + 1.5],
			[span / m - 3, span / m]
		].map((p) => p.map((v) => X0 + v * m)), was = long.map(([p, q]) => (dark(seed, p, q) + dark(seed - 2, p, q)) / 2);
		while (guard < H && long.every(([p, q], i) => dark(guard, p, q) > .5 * was[i])) guard++;
		if (guard - bars < Math.max(1.5 * k, .8 * m)) guard = bars;
	}
	const parts = guard > bars ? symOf(text) === "ean8" ? [[3.8, 30.2], [36.8, 63.2]] : [[3.8, 44.2], [50.8, 91.2]] : [[-1, span / m + 1]];
	const inked = (y) => parts.reduce((s, [p, q]) => s + dark(y, X0 + p * m, X0 + q * m) / parts.length, 0);
	let from = -1, to = -1;
	for (let y = bars; y < H && y < bars + 26 * m; y++) {
		const on = inked(y) > .035;
		if (from < 0) {
			if (y > bars + 8 * m) break;
			if (on && y + 1 < H && inked(y + 1) > .035) from = to = y;
		} else if (on) to = y;
		else if (y - to > 1.2 * k) break;
	}
	let digits = null;
	const tall = (to + 1 - from) / m;
	if (from >= 0 && tall > 2.5 && tall < 16) {
		const col = (x) => {
			let n = 0;
			for (let y = from; y <= to; y++) if (g[y * W + x] < cut) n++;
			return n > .12 * (to - from);
		};
		const runs = [];
		for (let x = Math.max(0, Math.floor(X0 - 18 * m)); x < Math.min(W, X1 + 18 * m); x++) if (col(x)) {
			const l = runs.at(-1);
			l && x - l[1] < 7 * m ? l[1] = x : runs.push([x, x]);
		}
		let [l, r] = [...runs].sort((p, q) => q[1] - q[0] - p[1] + p[0])[0] || [X0, X1];
		if (guard > bars) {
			for (const [p, q] of runs) if (q - p < 9 * m && p > X0 - 17 * m && q < X1 + 17 * m) {
				l = Math.min(l, p);
				r = Math.max(r, q);
			}
		}
		const some = (y) => parts.some(([p, q]) => dark(y, Math.max(l, X0 + p * m), Math.min(r + 1, X0 + q * m)) * Math.min(r - l, (q - p) * m) >= 1.5 * k);
		const reach = .3 * (to - from);
		for (let i = 0; i < reach && to + 1 < H && some(to + 1); i++) to++;
		for (let i = 0; i < reach && from - 1 > bars && some(from - 1); i++) from--;
		digits = {
			top: from / k,
			bottom: (to + 1) / k,
			left: l / k - mx,
			right: (r + 1) / k - mx
		};
		if (guard === bars && from - bars < 1.5 * k && symOf(text)) {
			const H = digits.bottom - digits.top, full = (digits.right - digits.left) / (.78 * text.length);
			if (full > H) digits.top = digits.bottom - Math.min(full, 1.45 * H);
		}
	}
	return {
		x0: X0 / k - mx,
		x1: X1 / k - mx,
		top: top / k,
		bars: bars / k,
		guard: guard / k,
		tail: guard > bars,
		m: m / k,
		digits
	};
}
async function measured(photo, quad, text) {
	const g = measure(photo, quad, text), d = g?.digits, [, h] = quadSize(quad);
	if (!d || d.bottom < h + 2) return g;
	const H = d.bottom - d.top, pad = .2 * H, k = 48 / (H + 2 * pad), x = d.left - 3, w = d.right - d.left + 6;
	const [seen] = await readLine(warp(photo, mul(localToImage(quad), [
		1 / k,
		0,
		x,
		0,
		1 / k,
		d.top - pad,
		0,
		0,
		1
	]), Math.max(8, Math.round(w * k)), 48, {
		inverse: true,
		cubic: true,
		edge: true
	}));
	if (seen.replace(/\D/g, "").length < 4 || seen.replace(/[^A-Za-z]|[Ili]/g, "").length > 3) {
		g.digits = null;
		g.unsure = seen.replace(/[^A-Za-z0-9]|[Ili]/g, "").length > 0 || seen.length > 2;
	}
	return g;
}
function wholeQuad(quad, g) {
	const d = g.digits;
	return apply(localToImage(quad), rect(Math.min(g.x0, d ? d.left : 1e9) - 2, g.top - 2, Math.max(g.x1, d ? d.right : -1e9) + 2, Math.max(g.guard, d ? d.bottom : 0) + 2));
}
const styleOf = (r, g, sym) => {
	const s = !r.digits || r.digits === "auto" ? g.digits ? g.tail ? "groups" : "line" : "none" : r.digits;
	return s === "groups" && !LAYOUT[sym] ? "line" : s;
};
async function barPart(photo, r, original) {
	const [w, h] = quadSize(r.quad), found = await measured(photo, r.quad, r.text);
	const g = found || {
		x0: Math.min(h * .15, w * .1),
		x1: w - Math.min(h * .15, w * .1),
		top: h * .08,
		bars: h * .92,
		guard: h * .92,
		tail: false,
		m: w / 110,
		digits: null
	};
	const d = g.digits, side = styleOf(r, g, "ean13") === "groups" ? 14 * g.m : 3;
	const rim = d ? Math.max(1.5, .12 * (d.bottom - d.top)) : 0;
	const x = Math.min(g.x0 - side, d ? d.left - rim - 1.5 : 1e9), y = g.top - 3, X = Math.max(g.x1 + side, d ? d.right + rim + 1.5 : 0), Y = Math.max(g.guard, d ? d.bottom + rim : 0) + 1.5;
	const quad = apply(localToImage(r.quad), rect(x, y, X, Y)), block = (a, b, c, e) => rect(a - x, b - y, c - x, e - y);
	const barBlock = block(g.x0 - 1.5, g.top - 1.5, g.x1 + 1.5, g.guard + 1.5), whole = {
		...r,
		quad
	};
	const a = found ? analyse(photo, whole, d ? [barBlock, block(d.left - rim, Math.min(g.bars, d.top) - 1, d.right + rim, d.bottom + rim)] : [barBlock]) : analyse(photo, r);
	if (g.unsure) a.issues.push("There is something under the bars that could not be read. Check that no old number is left");
	let num = null;
	if (d) {
		const bare = {
			...photo,
			data: photo.data.slice(),
			keep: false
		}, spot = g.tail && LAYOUT[original]?.[original === "ean8" ? 0 : 1];
		const low = Math.min(g.bars, d.top - .5), last = g.x1 - g.x0, pairs = g.tail ? [
			[0, 3],
			original === "ean8" ? [32, 35] : [46, 49],
			[last / g.m - 3, last / g.m]
		] : [];
		applyErase(bare, analyse(photo, whole, [block(g.x0 - 1.5, g.top - 1.5, g.x1 + 1.5, low), ...pairs.map(([p, q]) => block(g.x0 + p * g.m - .8, g.bars - 2, g.x0 + q * g.m + .8, g.guard + 1.5))]));
		const box = spot ? [g.x0 + spot[2] * g.m, g.x0 + spot[3] * g.m] : [d.left - 1.5, d.right + 1.5], text = spot ? long(r.text).slice(spot[0], spot[1]) : r.printed || r.text;
		const t = {
			...r,
			field: "barcode_text",
			font: r.font || "auto",
			text,
			quad: apply(localToImage(r.quad), rect(box[0], d.top - 1.5, box[1], d.bottom + 1.5))
		};
		const st = calibrate(bare, t, analyse(bare, t));
		const strong = (c) => Math.hypot(...[
			0,
			1,
			2
		].map((i) => c[i] - a.bg[i]));
		if (strong(st.ink) < .55 * strong(a.ink)) st.ink = a.ink;
		num = {
			...st,
			baseline: st.baseline + d.top - 1.5,
			mid: g.tail ? null : (d.left + d.right) / 2
		};
	}
	return {
		a,
		st: null,
		num,
		geo: g,
		whole: found ? {
			...whole,
			off: [x, y]
		} : {
			...r,
			off: [0, 0]
		}
	};
}
async function numberReads(photo, whole, g, ox, oy, top, tall, data) {
	const pad = .25 * tall, k = 48 / (tall + 2 * pad), x = g.x0 - ox - 10 * g.m, w = g.x1 - g.x0 + 20 * g.m;
	const [seen] = await readLine(warp(photo, mul(localToImage(whole.quad), [
		1 / k,
		0,
		x,
		0,
		1 / k,
		top - oy - pad,
		0,
		0,
		1
	]), Math.max(8, Math.round(w * k)), 48, {
		inverse: true,
		cubic: true,
		edge: true
	}));
	let row = new Array(data.length + 1).fill(0);
	for (const c of seen) {
		const next = [...row];
		for (let i = 0; i < data.length; i++) next[i + 1] = c === data[i] ? row[i] + 1 : Math.max(row[i + 1], next[i]);
		row = next;
	}
	return row[data.length] >= .7 * data.length;
}
async function printBarcode(photo, r, part, sym, data, group = (d) => d) {
	const { a, geo: g, whole } = part, [ox, oy] = whole.off, [w, h] = quadSize(whole.quad), style = styleOf(r, g, sym), bits = modules(sym, data), issues = [], width = g.x1 - g.x0, m = width / bits.length;
	const d = g.digits, tall = d ? d.bottom - d.top : Math.min(.24 * (g.bars - g.top), 8.5 * g.m), numTop = d ? d.top : g.bars - tall, space = Math.max(1, .1 * tall);
	const foot = style === "none" ? g.bars : Math.min(g.bars, numTop - space), guard = style !== "groups" ? foot : g.tail ? g.guard : numTop + .5 * tall;
	const guards = style === "groups" ? {
		ean13: [
			[0, 3],
			[45, 50],
			[92, 95]
		],
		upca: [
			[0, 10],
			[45, 50],
			[85, 95]
		],
		ean8: [
			[0, 3],
			[31, 36],
			[64, 67]
		]
	}[sym] : [];
	const ss = clamp(Math.ceil(6 / m), 2, 8), layer = img(Math.ceil(w * ss), Math.ceil(h * ss)), at = (i) => Math.round((g.x0 - ox + m * i) * ss);
	for (let i = 0; i < bits.length; i++) if (bits[i] === "1") {
		const end = Math.min(layer.h, Math.floor(((guards.some(([p, q]) => i >= p && i < q) ? guard : foot) - oy) * ss));
		for (let y = Math.max(0, Math.floor((g.top - oy) * ss)); y < end; y++) layer.data.fill(255, y * layer.w + at(i), y * layer.w + at(i + 1));
	}
	let hit = blend(photo, whole, a.ink, .45, a, layer, ss);
	if (style !== "none") {
		const [, t, , b] = metrics("Arimo", "0"), st = part.num || {
			font: "Arimo",
			size: tall * 200 / (b - t),
			stretch: 1,
			baseline: numTop + tall,
			ink: a.ink,
			sigma: .5,
			mid: null
		};
		const put = [];
		if (style === "groups") {
			const full = long(data);
			for (const [p, q, l, e] of LAYOUT[sym]) {
				const n = q - p;
				for (let i = 0; i < n; i++) put.push([
					full[p + i],
					n === 1 ? l < 0 ? -6 : l + (e - l) / 2 : l - .4 + (e - l + .8) * (i + .5) / n,
					5.6
				]);
			}
		}
		const wide = metrics(st.font, "0"), wd = (wide[2] - wide[0]) * st.size / 200, stretch = style === "groups" ? Math.min(st.stretch, 1.25, 5.6 * m / wd) : st.stretch;
		if (style === "line") put.push([
			group(data),
			((part.num?.mid ?? (g.x0 + g.x1) / 2) - g.x0) / m,
			bits.length
		]);
		const s2 = clamp(110 / st.size, 1.5, 6), ink = img(Math.ceil(w * s2), Math.ceil(h * s2)), base = (st.baseline - oy) * s2;
		for (const [text, c, most] of put) {
			const [l, , e] = metrics(st.font, text), fit = Math.min(1, most * m / ((e - l) * st.size / 200 * stretch)), size = st.size * s2, sx = stretch * fit;
			const o = warp(draw(st.font, text, size, 6, Math.ceil(size * 1.3), Math.ceil(metrics(st.font, text)[4] * size / 200) + 14, Math.ceil(size * 1.8)), [
				sx,
				0,
				(g.x0 - ox + c * m) * s2 - (l + e) / 2 * size / 200 * sx - 6 * sx,
				0,
				1,
				base - Math.ceil(size * 1.3),
				0,
				0,
				1
			], ink.w, ink.h).data;
			for (let i = 0; i < o.length; i++) if (o[i] > ink.data[i]) ink.data[i] = o[i];
		}
		hit = blend(photo, whole, st.ink, st.sigma, a, ink, s2) || hit;
	}
	if (hit) issues.push("New barcode touches something next to it");
	if (style !== "none" && !await ((part.reads ??= {})[style + data.length] ??= numberReads(photo, whole, g, ox, oy, numTop, tall, data))) issues.push("The number under the barcode is hard to read");
	const e = 24, view = crop(photo, Math.max(0, a.x - e), Math.max(0, a.y - e), Math.min(photo.w, a.x + a.w + e), Math.min(photo.h, a.y + a.h + e));
	const other = await readsAs(view, data);
	if (other) return other === true ? issues : [...issues, `A scanner may also read this barcode as ${other}`];
	const q = 14 * m, k = Math.max(1, 3 / m), local = localToImage(shift(whole.quad, Math.max(0, a.x - e), Math.max(0, a.y - e)));
	if (await readsAs(warp(view, mul(local, [
		1 / k,
		0,
		g.x0 - ox - q,
		0,
		1 / k,
		0,
		0,
		0,
		1
	]), Math.floor((width + 2 * q) * k), Math.floor(h * k), {
		inverse: true,
		cubic: true,
		edge: true
	}), data)) return issues;
	return [...issues, "New barcode does not scan at this photo size"];
}
// src/engine/regions.js
const FIELDS = {
	sku: "SKU",
	product_name: "Product name",
	colour: "Colour",
	us_size: "USA size",
	uk_size: "UK size",
	eu_size: "EU size",
	cm_size: "CM size",
	barcode: "Barcode",
	barcode_text: "Barcode number",
	custom: "Custom",
	other: "Other text"
};
let n = 0;
const region = (r) => ({
	field: "custom",
	label: FIELDS[r.field] || "Custom",
	text: "",
	confidence: 0,
	match: "manual",
	format: "{value}",
	upper: false,
	align: "auto",
	font: "auto",
	scale: 1,
	symbology: "auto",
	digits: "auto",
	id: Date.now().toString(36) + (n++).toString(36),
	...r
});
function checked(r, w, h) {
	r = region(r);
	if (!FIELDS[r.field]) r.field = "custom";
	r.label = r.label || FIELDS[r.field];
	r.scale = Math.min(3, Math.max(.3, +r.scale || 1));
	if (!convex(r.quad)) throw new UserError(`The box '${r.label}' has crossed or collapsed corners. Please redraw it.`);
	const [a, b, c, d] = bounds(r.quad);
	if (c < 2 || d < 2 || a > w - 2 || b > h - 2) throw new UserError(`The box '${r.label}' is outside the image.`);
	return r;
}
function joinBarcodes(regions, mapping = {}) {
	const bars = regions.filter((r) => r.field === "barcode").map((r) => ({ ...r })), gone = /* @__PURE__ */ new Set();
	for (const b of bars) for (const t of regions) {
		if (t.field !== "barcode_text" || gone.has(t.id) || mapping[t.id] && mapping[b.id] && mapping[t.id] !== mapping[b.id]) continue;
		const H = localToImage(b.quad), [w, h] = quadSize(b.quad), [x0, y0, x1, y1] = bounds(apply(invert(H), t.quad)), u = (x0 + x1) / 2, v = (y0 + y1) / 2, tall = Math.max(h, .4 * w);
		if (u < -.25 * w || u > 1.25 * w || v < .5 * h || v > h + .4 * tall || x1 - x0 > 1.8 * w) continue;
		b.quad = apply(H, rect(Math.min(0, x0), 0, Math.max(w, x1), Math.max(h, y1)));
		if (/\d\s+\d/.test(t.text) && t.text.replace(/\s/g, "") === b.text) b.printed = t.text;
		gone.add(t.id);
	}
	return gone.size ? regions.filter((r) => !gone.has(r.id)).map((r) => bars.find((b) => b.id === r.id) || r) : regions;
}
// src/engine/detection.js
const COLOURS = new Set("black white grey gray silver navy blue red green yellow orange brown tan pink purple burgundy cream beige ivory khaki olive gold bronze copper teal turquoise charcoal stone sand wheat camel cognac moss forest midnight coral lilac lavender mint rust honey chocolate natural nude taupe multi maroon indigo pewter mustard".split(" "));
const CAPTIONS = {
	us: "us_size",
	usa: "us_size",
	uk: "uk_size",
	gb: "uk_size",
	eu: "eu_size",
	eur: "eu_size",
	cm: "cm_size",
	jp: "cm_size",
	mondo: "cm_size"
};
const SIZE = "\\d{1,3}(?:[.,]\\d{1,2}|\\s?½)?(?:\\s?[-/]\\s?\\d{1,2}(?:[.,]5)?)?";
const CAP_VALUE = new RegExp(`^(US|USA|UK|GB|EU|EUR|CM|JP|MONDO)(\\s*(?:SIZE)?\\s*[MW]?\\s*[:.\\-]?\\s*)(${SIZE})$`, "i");
const VALUE_CAP = new RegExp(`^(${SIZE})(\\s*)(CM|EU|EUR|UK|US)$`, "i");
const CAP_ONLY = /^(?:SIZE\s*)?(US|USA|UK|GB|EU|EUR|CM|JP|MONDO)(?:\s*SIZE)?\s*[:.]?$/i;
const SIZE_ONLY = new RegExp(`^${SIZE}$`);
const PREFIX = [
	["sku", /^((?:SKU|STYLE(?:\s*(?:NO|CODE|#))?|ART(?:ICLE)?(?:\s*NO)?|ITEM(?:\s*NO)?|REF|CODE)\s*[:.#]\s*)(.+)$/i],
	["colour", /^((?:COLOUR|COLOR|COL)\s*[:.]\s*)(.+)$/i],
	["product_name", /^((?:NAME|PRODUCT|MODEL|DESCRIPTION|DESC)\s*[:.]\s*)(.+)$/i]
];
const SKU = /^(?=.*\d)[A-Z0-9]{2,}(?:[-_/.][A-Z0-9.]+)*$/i;
const zerosOff = (s) => s.replace(/^0+/, "");
const zeros = (s) => s.replace(/^0+/, "");
function findLabel(p, lines) {
	const cv = getCv(), s = Math.min(1, 1100 / Math.max(p.w, p.h)), small = blur(resize(p, Math.round(p.w * s), Math.round(p.h * s)), 1.2), { w, h } = small;
	const walls = new Uint8Array(w * h);
	for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) {
		const g = (a, b) => small.data[((y + b) * w + x + a) * 3 + c];
		const gx = g(1, -1) + 2 * g(1, 0) + g(1, 1) - g(-1, -1) - 2 * g(-1, 0) - g(-1, 1), gy = g(-1, 1) + 2 * g(0, 1) + g(1, 1) - g(-1, -1) - 2 * g(0, -1) - g(1, -1);
		if (Math.max(Math.abs(gx), Math.abs(gy)) > 56) {
			walls[y * w + x] = 1;
			break;
		}
	}
	const boxes = lines.map((l) => l.quad.map((q) => q.map((v) => v * s))), found = [], stack = new Int32Array(w * h * 4);
	for (const q of boxes.slice(0, 40)) {
		const m = new Uint8Array(w * h), mid = (a, b, dx, dy) => [Math.floor((q[a][0] + q[b][0]) / 2 + dx), Math.floor((q[a][1] + q[b][1]) / 2 + dy)];
		for (const [sx, sy] of [
			mid(0, 3, -3, 0),
			mid(1, 2, 3, 0),
			mid(0, 1, 0, -3),
			mid(2, 3, 0, 3)
		]) {
			if (sx < 0 || sy < 0 || sx >= w || sy >= h || m[sy * w + sx] || walls[sy * w + sx]) continue;
			let top = 0;
			stack[top++] = sy * w + sx;
			m[sy * w + sx] = 1;
			while (top) {
				const i = stack[--top], x = i % w;
				for (const j of [
					x > 0 ? i - 1 : -1,
					x < w - 1 ? i + 1 : -1,
					i - w,
					i + w
				]) {
					if (j < 0 || j >= w * h || m[j] || walls[j]) continue;
					let d = 0;
					for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(small.data[i * 3 + c] - small.data[j * 3 + c]));
					if (d <= 3) {
						m[j] = 1;
						stack[top++] = j;
					}
				}
			}
		}
		const a = toMat(dilate({
			w,
			h,
			c: 1,
			data: m
		}, 3, false, 2)), cs = new cv.MatVector(), hi = new cv.Mat();
		cv.findContours(a, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
		let hull = null, area = 0, own = 0;
		for (let i = 0; i < cs.size(); i++) {
			const c = cs.get(i), v = cv.contourArea(c);
			if (v > own) {
				own = v;
				hull?.delete();
				hull = new cv.Mat();
				cv.convexHull(c, hull);
			}
			c.delete();
		}
		for (const x of [
			a,
			cs,
			hi
		]) x.delete();
		if (!hull) continue;
		area = cv.contourArea(hull);
		const pts = Array.from({ length: hull.rows }, (_, i) => [hull.data32S[i * 2], hull.data32S[i * 2 + 1]]), holds = boxes.map((b) => contains(pts, centre(b)));
		const count = holds.filter(Boolean).length;
		if (area > .004 * w * h && area < .93 * w * h && own > .55 * area && count >= 2) {
			const quad = hullQuad(cv, hull, pts);
			if (quad && area / Math.max(polyArea(quad), 1) > .93) found.push({
				area,
				count,
				quad,
				holds
			});
		}
		hull.delete();
	}
	if (!found.length) return null;
	const most = Math.max(...found.map((f) => f.count)), best = found.filter((f) => f.count >= .6 * most).sort((a, b) => a.area - b.area)[0];
	return orient(best.quad.map((q) => q.map((v) => v / s)), lines.filter((_, i) => best.holds[i]));
}
const signed = (q) => q.reduce((s, p, i) => {
	const n = q[(i + 1) % q.length];
	return s + p[0] * n[1] - n[0] * p[1];
}, 0) / 2;
const polyArea = (q) => Math.abs(signed(q));
function hullQuad(cv, hull, pts) {
	const per = cv.arcLength(hull, true), out = new cv.Mat();
	let ap = null;
	for (let e = .01; e < .092 && !ap; e += .005) {
		cv.approxPolyDP(hull, out, e * per, true);
		if (out.rows === 4) ap = Array.from({ length: 4 }, (_, i) => [out.data32S[i * 2], out.data32S[i * 2 + 1]]);
	}
	out.delete();
	if (!ap) return null;
	const dense = [];
	pts.forEach((a, i) => {
		const b = pts[(i + 1) % pts.length], n = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1])));
		for (let t = 0; t < n; t++) dense.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]);
	});
	const lines = [];
	for (let i = 0; i < 4; i++) {
		const a = ap[i], b = ap[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
		const side = dense.filter((p) => {
			const t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], d = Math.abs(-(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0]);
			return t > .1 * L && t < .9 * L && d < Math.max(4, .03 * L);
		});
		if (side.length < 5) return ap;
		const c = centre(side);
		let xx = 0, xy = 0, yy = 0;
		for (const p of side) {
			const x = p[0] - c[0], y = p[1] - c[1];
			xx += x * x;
			xy += x * y;
			yy += y * y;
		}
		const t = .5 * Math.atan2(2 * xy, xx - yy);
		lines.push([[Math.cos(t), Math.sin(t)], c]);
	}
	return [
		0,
		1,
		2,
		3
	].map((i) => {
		const [u, p] = lines[(i + 3) % 4], [v, q] = lines[i], det = -u[0] * v[1] + u[1] * v[0];
		if (Math.abs(det) < .001) return ap[i];
		const k = (-(q[0] - p[0]) * v[1] + (q[1] - p[1]) * v[0]) / det;
		return [p[0] + u[0] * k, p[1] + u[1] * k];
	});
}
function orient(q, lines) {
	let ux = 0, uy = 0;
	for (const l of lines) {
		ux += l.quad[1][0] - l.quad[0][0];
		uy += l.quad[1][1] - l.quad[0][1];
	}
	if (signed(q) < 0) q = [...q].reverse();
	const score = (k) => {
		const a = q[k], b = q[(k + 1) % 4];
		return ((b[0] - a[0]) * ux + (b[1] - a[1]) * uy) / Math.hypot(b[0] - a[0], b[1] - a[1]);
	};
	const k = [
		0,
		1,
		2,
		3
	].sort((a, b) => score(b) - score(a))[0];
	return [
		0,
		1,
		2,
		3
	].map((i) => q[(i + k) % 4]);
}
function restoreSpaces(p, quad, text) {
	const o = /* @__PURE__ */ new Set([text]), m = /^(US|USA|UK|GB|EU|EUR|CM|JP) ?(\d.*)$/i.exec(text);
	if (m) {
		o.add(m[1] + m[2]);
		o.add(`${m[1]} ${m[2]}`);
	}
	if (text.includes("/") && !/\d/.test(text)) {
		const i = text.indexOf("/"), a = text.slice(0, i).trim(), b = text.slice(i + 1).trim();
		o.add(`${a}/${b}`);
		o.add(`${a} / ${b}`);
	}
	if (o.size === 1) return text;
	const a = analyse(p, region({
		quad,
		text
	}));
	if (!a.inkBox || a.stuck) return text;
	const fit = [...o].map((t) => [calibrate(p, region({
		quad,
		text: t
	}), a).match, t]).sort((x, y) => y[0] - x[0]);
	return fit[0][0] > fit.find((f) => f[1] === text)[0] + .01 ? fit[0][1] : text;
}
function deskew(p, q) {
	const [w, h] = quadSize(q);
	if (w < 2.5 * h) return q;
	const a = analyse(p, region({ quad: q })), c = centre(q), pts = [];
	for (let i = 0; i < a.mask.length; i++) if (a.mask[i]) pts.push([i % a.w + a.x - c[0], Math.floor(i / a.w) + a.y - c[1]]);
	if (pts.length < 80) return q;
	const base = Math.atan2(q[1][1] - q[0][1] + q[2][1] - q[3][1], q[1][0] - q[0][0] + q[2][0] - q[3][0]), n = Math.max(Math.floor(h * 1.6), 10);
	let best = 0, top = -1;
	for (let d = -5; d <= 5; d += .25) {
		const t = base + d * Math.PI / 180, s = Math.sin(t), k = Math.cos(t), b = new Float32Array(n);
		let sum = 0;
		for (const [x, y] of pts) {
			const v = Math.floor((-x * s + y * k + h * .8) / (1.6 * h) * n);
			if (v >= 0 && v < n) {
				b[v]++;
				sum++;
			}
		}
		let e = 0;
		for (let i = 1; i < n; i++) e += ((b[i] - b[i - 1]) / Math.max(sum, 1)) ** 2;
		e = Math.sqrt(e) - .002 * Math.abs(d);
		if (e > top) {
			top = e;
			best = d;
		}
	}
	const t = best * Math.PI / 180, s = Math.sin(t), k = Math.cos(t);
	return q.map(([x, y]) => [(x - c[0]) * k - (y - c[1]) * s + c[0], (x - c[0]) * s + (y - c[1]) * k + c[1]]);
}
function tighten(p, q) {
	const a = analyse(p, region({ quad: q })), [w, h] = quadSize(q);
	if (!a.inkBox) return q;
	const [x0, y0, x1, y1] = a.inkBox;
	if (y1 - y0 < .3 * h || x1 - x0 < .2 * w) return q;
	const m = Math.max(2, .14 * (y1 - y0));
	return apply(localToImage(q), rect(x0 - m, y0 - m, x1 + m, y1 + m));
}
const axis = (q) => rect(...bounds(q));
function barcodeQuad(p, q) {
	const [w, h] = quadSize(q), m = w * .06, up = w * .8, S = mul(localToImage(q), [
		1,
		0,
		-m,
		0,
		1,
		-up,
		0,
		0,
		1
	]), W = Math.floor(w + 2 * m), H = Math.floor(h + 2 * up);
	const g = blur(gray(warp(p, S, W, H, {
		inverse: true,
		edge: true
	})), .6).data, a = Math.floor(m), b = Math.min(W, Math.floor(m + w)), n = b - a;
	const ref = new Float32Array(W), y0 = Math.floor(up + h * .3), y1 = Math.floor(up + h * .7) + 1;
	for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) ref[x] += g[y * W + x] / (y1 - y0);
	const core = Array.from(ref.subarray(a, b)), avg = core.reduce((s, v) => s + v, 0) / n, rn = Math.sqrt(core.reduce((s, v) => s + (v - avg) ** 2, 0));
	const alike = (y) => {
		let s = 0;
		for (let x = a; x < b; x++) s += g[y * W + x];
		s /= n;
		let d = 0, e = 0;
		for (let x = a; x < b; x++) {
			const v = g[y * W + x] - s;
			d += v * (ref[x] - avg);
			e += v * v;
		}
		return d / (Math.sqrt(e) * rn + .001) > .6;
	};
	let top = Math.floor(up + h / 2), bot = top;
	while (top > 0 && alike(top - 1)) top--;
	while (bot < H - 1 && alike(bot + 1)) bot++;
	const cut = (percentile(core, 5) + percentile(core, 95)) / 2;
	let x0 = ref.findIndex((v) => v < cut), x1 = W - 1;
	while (x1 > 0 && ref[x1] >= cut) x1--;
	if (x0 < 0) {
		x0 = m;
		x1 = m + w;
	}
	const e = Math.max(3, w * .012);
	return apply(S, rect(x0 - e, top - 3, x1 + e + 1, bot + 4));
}
/* A caption printed in another size or height than its value ("UK" small, "4" big) gets a box of its own, so the value alone is matched and redrawn. */
function uncaption(p, it) {
	const text = it.text.trim(), m = CAP_VALUE.exec(text);
	let field, cap, value;
	if (m) [field, cap, value] = [CAPTIONS[m[1].toLowerCase()], m[1] + m[2], m[3]];
	else for (const [f, rx] of PREFIX) {
		const x = rx.exec(text);
		if (x) {
			[field, cap, value] = [f, x[1], x[2]];
			break;
		}
	}
	if (!field) return [it];
	cap = cap.trim();
	value = value.trim();
	const [w, h] = quadSize(it.quad), k = clamp(80 / h, 1, 4), H = localToImage(it.quad), W = Math.round(w * k), T = Math.round(h * k);
	const g = gray(warp(p, mul(H, [1 / k, 0, 0, 0, 1 / k, 0, 0, 0, 1]), W, T, { inverse: true, cubic: true, edge: true })).data;
	const bg = percentile(g, 50), far = Float32Array.from(g, (v) => Math.abs(v - bg)), cut = percentile(far, 98) * .5;
	if (cut < 12) return [it];
	const { n, stats } = components(mask8(W, T, Uint8Array.from(far, (v) => v > cut ? 1 : 0))), all = [];
	for (let i = 1; i < n; i++) {
		const [x, y, bw, bh, size] = stats.subarray(i * 5, i * 5 + 5);
		if (size > 5) all.push([x, y, x + bw, y + bh]);
	}
	const tall = all.filter((b) => b[3] - b[1] > .3 * T && b[2] - b[0] < .5 * W).sort((a, b) => a[0] - b[0]);
	const gaps = [];
	let end = null;
	for (const b of tall) {
		if (end !== null && b[0] > end) gaps.push([end, b[0]]);
		end = Math.max(end ?? 0, b[2]);
	}
	const before = cap.split(/\s+/).length, breaks = before + value.split(/\s+/).length - 1;
	const wide = gaps.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, breaks).sort((a, b) => a[0] - b[0]);
	if (wide.length < breaks) return [it];
	const [l, r] = wide[before - 1], box = (bs) => [Math.min(...bs.map((b) => b[0])), percentile(bs.map((b) => b[1]), 50), Math.max(...bs.map((b) => b[2])), percentile(bs.map((b) => b[3]), 50)];
	const a = box(tall.filter((b) => b[2] <= l + 1)), b = box(tall.filter((b) => b[0] >= r - 1)), ha = a[3] - a[1], hb = b[3] - b[1];
	if (Math.abs(Math.log(ha / hb)) < .12 && Math.abs(a[3] - b[3]) < .15 * hb) return [it];
	const part = (bs, words, kind, left, right) => {
		const own = tall.filter((c) => c[0] >= bs[0] - 1 && c[2] <= bs[2] + 1), top = Math.min(...own.map((c) => c[1])), low = Math.max(...own.map((c) => c[3])), e = Math.max(2 * k, .14 * (low - top));
		const under = Math.min(...all.filter((c) => c[1] >= low && c[2] > bs[0] && c[0] < bs[2]).map((c) => c[1]), Infinity);
		const quad = apply(H, rect(Math.max(bs[0] - e, left) / k, (top - e) / k, Math.min(bs[2] + e, right) / k, Math.min(low + e, (low + under) / 2) / k));
		return { ...it, text: words, quad, kind };
	};
	const mid = (l + r) / 2;
	return [part(a, cap, ["other", "{value}", "none"], -Infinity, mid), { ...part(b, value, [field, "{value}", "sure"], mid, Infinity), line: it.box }];
}
function classify(items, codes, back = (q) => q) {
	const kind = items.map(() => null), known = new Set(codes.filter((c) => c.onLabel).map((c) => zeros(c.text)));
	items.forEach((it, i) => {
		const t = it.text.trim(), d = t.replace(/[\s-]/g, "");
		let m;
		if (it.kind) kind[i] = it.kind;
		else if (it.slice) kind[i] = [
			"barcode_text",
			"{value}",
			"sure"
		];
		else if (/^\d{7,}$/.test(d) && (known.has(zeros(d)) || [
			8,
			12,
			13
		].includes(d.length) && gtinOk(d))) kind[i] = [
			"barcode_text",
			"{value}",
			known.has(zeros(d)) ? "sure" : "guess"
		];
		else if (m = CAP_VALUE.exec(t)) kind[i] = [
			CAPTIONS[m[1].toLowerCase()],
			m[1] + m[2] + "{value}",
			"sure"
		];
		else if (m = VALUE_CAP.exec(t)) kind[i] = [
			CAPTIONS[m[3].toLowerCase()],
			"{value}" + m[2] + m[3],
			"sure"
		];
		else for (const [f, rx] of PREFIX) if (m = rx.exec(t)) {
			kind[i] = [
				f,
				m[1] + "{value}",
				"sure"
			];
			break;
		}
	});
	const taken = new Set(kind.filter(Boolean).map((k) => k[0]));
	items.forEach((it, i) => {
		const m = CAP_ONLY.exec(it.text.trim()), f = m && CAPTIONS[m[1].toLowerCase()];
		if (!f || taken.has(f)) return;
		const [x0, y0, x1, y1] = it.box, ch = y1 - y0;
		let best = null;
		items.forEach((o, j) => {
			if (j === i || kind[j] || !SIZE_ONLY.test(o.text.trim())) return;
			const [a0, b0, a1, b1] = o.box;
			let d;
			if (Math.min(x1, a1) > Math.max(x0, a0) && b0 >= y0 + .3 * ch) d = Math.max(0, b0 - y1);
			else if (Math.min(y1, b1) - Math.max(y0, b0) > .4 * Math.min(ch, b1 - b0) && a0 >= x0) d = Math.max(0, a0 - x1) * 1.1;
			else return;
			if (d < 5 * ch && (!best || d < best[0])) best = [d, j];
		});
		if (best) {
			kind[best[1]] = [
				f,
				"{value}",
				"sure"
			];
			taken.add(f);
			const v = items[best[1]], b = v.box, cx = (x0 + x1) / 2, mid = Math.abs((b[0] + b[2]) / 2 - cx), edge = Math.abs(b[0] - x0);
			if (b[1] > y0 + .3 * ch && b[3] - b[1] > 1.5 * ch && mid < .6 * (x1 - x0) && edge > .25 * ch) {
				const half = Math.max(cx - b[0], b[2] - cx);
				v.align = "center";
				v.box = [
					cx - half,
					b[1],
					cx + half,
					b[3]
				];
				v.quad = back(rect(...v.box));
			}
		}
	});
	let open = items.map((_, i) => i).filter((i) => !kind[i] && !CAP_ONLY.test(items[i].text.trim()));
	if (open.some((i) => items[i].onLabel)) open = open.filter((i) => items[i].onLabel);
	const T = (i) => items[i].text.trim(), use = (i, ...k) => {
		kind[i] = k;
		open = open.filter((x) => x !== i);
	};
	if (!taken.has("sku")) {
		const c = open.filter((i) => SKU.test(T(i)) && T(i).length >= 5 && /\d.*\d/.test(T(i))).sort((a, b) => T(b).includes("-") - T(a).includes("-") || /[a-z]/i.test(T(b)) - /[a-z]/i.test(T(a)) || T(b).length - T(a).length);
		if (c.length) use(c[0], "sku", "{value}", c.length === 1 || T(c[0]).includes("-") ? "sure" : "guess");
	}
	if (!taken.has("colour")) {
		const hits = (i) => {
			const w = T(i).toLowerCase().match(/[a-z]+/g) || [];
			return w.filter((x) => COLOURS.has(x)).length / Math.max(w.length, 1);
		};
		const c = open.filter((i) => hits(i) >= .34).sort((a, b) => hits(b) - hits(a));
		if (c.length) use(c[0], "colour", "{value}", hits(c[0]) >= .6 ? "sure" : "guess");
	}
	if (!taken.has("product_name")) {
		const near = items.filter((_, i) => ["sku", "colour"].includes(kind[i]?.[0])).map((o) => o.line || o.box);
		const gap = (b) => near.length ? Math.min(...near.map((n) => Math.hypot(b[0] - n[0], Math.max(0, n[1] - b[3], b[1] - n[3])) / Math.max(n[3] - n[1], 1))) : 0;
		const v = (i) => quadSize(items[i].quad)[1] * T(i).length ** .3 / (1 + gap(items[i].box)), c = open.filter((i) => (T(i).match(/[a-z]/gi) || []).length >= 4 && !T(i).includes(".")).sort((a, b) => v(b) - v(a));
		if (c.length) use(c[0], "product_name", "{value}", "guess");
	}
	const out = items.map((it, i) => {
		if (it.slice) return region({
			quad: it.quad,
			field: "barcode_text",
			label: it.label,
			text: it.text,
			confidence: +it.confidence.toFixed(3),
			match: it.match,
			slice: it.slice
		});
		const [field, format, match] = kind[i] || [
			"other",
			"{value}",
			"none"
		], text = it.text.trim(), letters = text.replace(/[^A-Za-z]/g, "");
		return region({
			quad: it.quad,
			field,
			label: FIELDS[field],
			text,
			confidence: +it.confidence.toFixed(3),
			match,
			format,
			align: it.align || "auto",
			upper: ["product_name", "colour"].includes(field) && letters.length > 3 && letters === letters.toUpperCase()
		});
	});
	const main = codes.find((c) => c.onLabel && c.gtin) || codes.find((c) => c.onLabel) || codes.find((c) => c.gtin) || codes[0];
	for (const c of codes) {
		const own = c === main || c.text === main.text;
		out.push(region({
			quad: c.quad,
			field: own ? "barcode" : "other",
			label: own ? "Barcode" : "Other barcode",
			text: c.text,
			confidence: 1,
			match: own ? "sure" : "none"
		}));
	}
	const order = Object.keys(FIELDS);
	return out.sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field));
}
const PAIRS = new RegExp(`(?:US|USA|UK|GB|EU|EUR|CM|JP|MONDO)\\s*[:.]?\\s*${SIZE}`, "gi");
async function split(p, l) {
	const parts = l.text.match(PAIRS) || [];
	if (parts.length < 2 || l.text.replace(PAIRS, "").replace(/[\s/|,;-]/g, "")) return [l];
	const a = analyse(p, region({ quad: l.quad })), [w, h] = quadSize(l.quad), H = localToImage(l.quad), I = invert(H), n = Math.ceil(w), col = new Uint8Array(n);
	for (let i = 0; i < a.mask.length; i++) if (a.mask[i]) {
		const [[x, y]] = apply(I, [[i % a.w + a.x, Math.floor(i / a.w) + a.y]]);
		if (x >= 0 && x < n && y > 0 && y < h) col[Math.floor(x)] = 1;
	}
	const gaps = [];
	let from = -1;
	for (let x = 0; x < n; x++) if (col[x]) {
		if (from >= 0 && x - from > 2) gaps.push([from, x]);
		from = x;
	}
	const cuts = gaps.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, parts.length - 1).map((g) => (g[0] + g[1]) / 2).sort((a, b) => a - b);
	if (cuts.length < parts.length - 1) return [l];
	const xs = [
		0,
		...cuts,
		w
	];
	return parts.map((text, i) => ({
		...l,
		text: text.trim(),
		quad: apply(H, rect(xs[i], 0, xs[i + 1], h))
	}));
}
async function detect(p, plane = null, findPlane = true, say = () => {}) {
	say("Reading text");
	const lines = await read(p);
	if (!plane && findPlane && lines.length > 1) {
		say("Finding the label");
		plane = findLabel(p, lines);
		const keys = lines.filter((l) => CAP_VALUE.test(l.text.trim()) || PREFIX.some(([, rx]) => rx.test(l.text.trim())));
		if (plane && keys.length > 1 && !keys.some((l) => contains(plane, centre(l.quad)))) plane = null;
	}
	let inside = [], outside = lines, P = null, Pi = null, flat = null;
	if (plane) {
		const [w, h] = quadSize(plane), k = clamp(1400 / Math.max(w, h), .5, 3), fw = Math.floor(w * k), fh = Math.floor(h * k);
		P = homography(plane, rect(0, 0, fw, fh));
		Pi = invert(P);
		say("Reading the straightened label");
		flat = warp(p, P, fw, fh, {
			cubic: true,
			edge: true
		});
		inside = (await read(flat)).map((l) => ({
			...l,
			quad: apply(Pi, axis(l.quad))
		}));
		outside = lines.filter((l) => !contains(plane, centre(l.quad)));
		if (inside.length < .6 * (lines.length - outside.length)) inside = lines.filter((l) => !outside.includes(l));
	}
	say("Looking for barcodes");
	let codes = await findBarcodes(p);
	if (!codes.length && flat) codes = (await findBarcodes(flat)).map((c) => ({
		...c,
		quad: apply(Pi, c.quad)
	}));
	codes = codes.map((c) => ({
		...c,
		gtin: [
			"ean13",
			"upca",
			"ean8"
		].includes(c.symbology),
		onLabel: !plane || contains(plane, centre(c.quad)),
		quad: barcodeQuad(p, P ? apply(Pi, axis(apply(P, c.quad))) : c.quad)
	}));
	say("Fitting boxes");
	const items = [], home = codes.filter((c) => c.onLabel);
	for (const c of home) {
		const g = await measured(p, c.quad, c.text);
		if (g) c.quad = wholeQuad(c.quad, g);
	}
	for (const [group, on] of [[inside, true], [outside, !plane]]) for (const l of (await Promise.all(group.map((l) => split(p, l)))).flat()) {
		const digits = l.text.replace(/\D/g, ""), at = centre(l.quad);
		if (codes.some((c) => contains(c.quad, at))) continue;
		const quad = tighten(p, on && P ? l.quad : deskew(p, l.quad)), full = on && /^[\d\s]+$/.test(l.text) && digits.length >= 4 && home.map((c) => long(c.text)).find((t) => t.includes(digits) && t.length > digits.length && zerosOff(t) !== zerosOff(digits));
		if (full) {
			const i = full.indexOf(digits), n = items.filter((x) => x.slice).length;
			items.push({
				text: digits,
				confidence: l.confidence,
				quad,
				onLabel: true,
				slice: [
					i,
					i + digits.length,
					full.length
				],
				match: "sure",
				label: n ? `Barcode number ${n + 1}` : "Barcode number",
				box: bounds(P ? apply(P, quad) : quad)
			});
			continue;
		}
		const flatBox = (q) => bounds(P ? apply(P, q) : q);
		for (const x of uncaption(p, {
			text: restoreSpaces(p, quad, l.text),
			confidence: l.confidence,
			quad,
			onLabel: on,
			box: flatBox(quad)
		})) items.push({
			...x,
			box: flatBox(x.quad)
		});
	}
	return {
		regions: joinBarcodes(classify(items, codes, Pi ? (q) => apply(Pi, q) : void 0)),
		plane
	};
}
// src/engine/mapping.js
const SYN = {
	sku: [
		"sku",
		"sku code",
		"article no",
		"article number",
		"article",
		"style code",
		"style number",
		"item code",
		"product code",
		"item number",
		"variant sku",
		"part number",
		"code"
	],
	product_name: [
		"product name",
		"name",
		"product long name",
		"productlongname",
		"title",
		"style description",
		"description",
		"product",
		"style name",
		"model"
	],
	colour: [
		"colour",
		"color",
		"colourway",
		"colorway",
		"colour name",
		"color name",
		"col"
	],
	us_size: [
		"us",
		"us size",
		"usa",
		"usa size",
		"size us"
	],
	uk_size: [
		"uk",
		"uk size",
		"size uk",
		"gb size"
	],
	eu_size: [
		"eu",
		"eu size",
		"eur",
		"euro size",
		"size eu"
	],
	cm_size: [
		"cm",
		"cm size",
		"size cm",
		"jp",
		"foot length",
		"mondo"
	],
	barcode: [
		"barcode",
		"ean",
		"ean13",
		"ean 13",
		"upc",
		"gtin",
		"bar code",
		"ean code"
	]
};
SYN.barcode_text = SYN.barcode;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function alike(a, b) {
	if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
	const g = (s) => Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2)), A = g(a), B = g(b);
	let n = 0;
	for (const x of A) {
		const i = B.indexOf(x);
		if (i >= 0) {
			n++;
			B.splice(i, 1);
		}
	}
	return 2 * n / (a.length + b.length - 2);
}
function suggest(regions, columns, rows = []) {
	const flat = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase(), held = columns.map((_, i) => new Set(rows.map((r) => flat(r[i]))));
	const out = {};
	for (const r of regions) {
		if (r.field === "other") continue;
		let best = 0, col;
		for (const c of columns) (SYN[r.field] || [norm(r.label)]).forEach((w, k) => {
			const s = norm(c) === w ? 1 - k * .01 : .9 * alike(norm(c), w);
			if (s > best) {
				best = s;
				col = c;
			}
		});
		if ([
			"sku",
			"product_name",
			"colour"
		].includes(r.field) && r.text) {
			const has = columns.filter((_, i) => held[i].has(flat(r.text)));
			if (has.length && !has.includes(col)) {
				best = 1;
				col = has[0];
			}
		}
		if (best >= .72) out[r.id] = col;
	}
	return out;
}
function pattern(original, digits) {
	const g = original.split(/\s+/);
	if (g.length < 2 || g.join("").length !== digits.length || !/^\d+$/.test(g.join(""))) return digits;
	let i = 0;
	return g.map((x) => digits.slice(i, i += x.length)).join(" ");
}
const SIZE_BOX = [
	"us_size",
	"uk_size",
	"eu_size"
];
function bareSize(field, value) {
	if (!SIZE_BOX.includes(field)) return value;
	const t = String(value).replace(/^\s*(?:SIZE\s*)?(?:USA?|UK|GB|EUR?)\s*(?:SIZE)?\s*[:.\-]?\s*(?=[MW]?\s*\d)/i, "").replace(/(\d|½)\s*(?:USA?|UK|GB|EUR?)(?:\s*SIZE)?\s*$/i, "$1");
	return /USA?|UK|GB|EUR?/i.test(t) ? value : t;
}
function sizeFormat({ field, text, format, ownFormat }) {
	if (!SIZE_BOX.includes(field) || ownFormat || !text) return format;
	const v = bareSize(field, text).trim(), i = text.indexOf(v);
	return v && i >= 0 && /\d/.test(v) ? text.slice(0, i) + "{value}" + text.slice(i + v.length) : format;
}
function resolve(r, column, row, original, override, barcodeRegion) {
	const value = (override ?? row[column] ?? "").trim();
	if (r.field === "barcode" || r.field === "barcode_text") try {
		const [sym, data, note] = normalise(value, (barcodeRegion || r).symbology, original);
		if (r.field === "barcode") modules(sym, data);
		if (r.field === "barcode_text" && r.slice) {
			const d = long(data), [a, b, n] = r.slice;
			if (d.length !== n) return {
				text: "",
				issues: ["This barcode has a different length from the one in the photo, so its digits could not be placed"],
				missing: false
			};
			return {
				text: d.slice(a, b),
				symbology: sym,
				issues: note ? [note] : [],
				missing: false
			};
		}
		return {
			text: r.field === "barcode" ? data : pattern(r.text, data),
			symbology: sym,
			issues: note ? [note] : [],
			missing: false
		};
	} catch (e) {
		if (!(e instanceof BarcodeError)) throw e;
		return {
			text: "",
			issues: [e.message],
			missing: !value
		};
	}
	if (!value) return {
		text: "",
		issues: [`${r.label} is missing`],
		missing: true
	};
	const text = (r.format.includes("{value}") ? r.format : "{value}").replace(/\{([^{}]+)\}/g, (m, k) => k === "value" ? bareSize(r.field, value) : row[k] ?? m);
	return {
		text: r.upper ? text.toUpperCase() : text,
		issues: [],
		missing: false
	};
}
// src/engine/inbox.js
const GOOD = .86;
async function settle(photo, r) {
	const a = analyse(photo, r);
	let best = {
		r,
		a,
		st: calibrate(photo, r, a)
	};
	const sure = (b) => {
		const text = b.r.text, format = sizeFormat(b.r);
		return {
			...b,
			r: format === b.r.format ? b.r : {
				...b.r,
				text,
				format
			}
		};
	};
	if (!a.inkBox || a.stuck || ["barcode", "barcode_text"].includes(r.field)) return sure(best);
	const attempt = (text) => {
		text = text.replace(/\s+/g, " ").trim();
		if (!text || text === best.r.text.trim()) return;
		const x = {
			...r,
			text
		}, st = calibrate(photo, x, a);
		if (st.match > best.st.match + .04) best = {
			r: x,
			a,
			st
		};
	};
	if (r.text.trim()) attempt(bareSize(r.field, r.text));
	if (best.st.match < GOOD || !r.text.trim()) {
		const [w, h] = quadSize(r.quad), k = clamp(48 / h, .3, 4);
		const [seen, sureness] = await readLine(warp(photo, mul(localToImage(r.quad), [
			1 / k,
			0,
			0,
			0,
			1 / k,
			0,
			0,
			0,
			1
		]), Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k)), {
			inverse: true,
			cubic: true,
			edge: true
		}));
		if (sureness > .6) attempt(seen);
	}
	return sure(best);
}
function agree(photo, items, strict = false) {
	const out = {}, left = items.filter((i) => i.st.ranked && i.r.font === "auto"), tall = (i) => i.a.inkBox[3] - i.a.inkBox[1];
	const heavy = (i) => i.a.mask.reduce((s, v) => s + (v > 0), 0) / (tall(i) * (i.a.inkBox[2] - i.a.inkBox[0]));
	const kin = (p, q) => Math.abs(Math.log(tall(p) / tall(q))) < .22 && (!strict || Math.abs(Math.log(heavy(p) / heavy(q))) < .3);
	while (left.length) {
		const first = left.shift(), group = [first, ...left.filter((i) => kin(i, first))];
		for (const i of group.slice(1)) left.splice(left.indexOf(i), 1);
		if (group.length < 2) continue;
		const letters = (i) => new Set(i.r.text.replace(/\s/g, "")).size, long = group.reduce((p, q) => letters(q) > letters(p) ? q : p);
		const each = (name) => {
			const face = strict || letters(long) < 2 ? name : calibrate(photo, {
				...long.r,
				font: name,
				quick: true
			}, long.a).font;
			return {
				face,
				costs: group.map((i) => calibrate(photo, {
					...i.r,
					face,
					near: strict,
					quick: true
				}, i.a).total ?? 1)
			};
		};
		const tried = [...new Set(group.flatMap((i) => i.st.ranked.slice(0, 6).map(base)))].map(each), own = group.map((_, n) => Math.min(...tried.map((t) => t.costs[n])));
		const fair = strict ? tried.filter((t) => t.costs.every((c, n) => c < own[n] + .03)) : tried;
		if (!fair.length) continue;
		const sum = (t) => t.costs.reduce((s, c, n) => s + c * letters(group[n]), 0), best = fair.reduce((p, q) => sum(q) < sum(p) ? q : p);
		for (const i of group) out[i.r.id] = best.face;
	}
	return out;
}
// src/engine/batch.js
const DIGITS = "The old digits under the barcode would stay on the images. In Detect, make the Barcode box bigger so it covers the bars and the number.";
const OK = "Generated";
const REVIEW = "Needs review";
const FAILED = "Failed";
const CANCELLED = "Cancelled";
const RESERVED = /^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|$)/i;
const SIZES = [
	"us_size",
	"uk_size",
	"eu_size",
	"cm_size"
];
const loose = (s) => s.toLowerCase().replace(/[\s_-]+/g, "");
function filename(pattern, values) {
	const look = Object.fromEntries(Object.entries(values).map(([k, v]) => [k.toLowerCase(), v]));
	const near = {};
	for (const [k, v] of Object.entries(values)) near[loose(k)] ??= v;
	let stem = (pattern.trim() || "{SKU}.jpg").replace(/\{([^{}]+)\}/g, (_, k) => {
		const v = look[k.trim().toLowerCase()] ?? near[loose(k)];
		if (v === void 0) throw new UserError(`File name uses {${k}}, which is not a field or column`);
		if (!v.trim()) throw new UserError(`${k} is missing, so the file cannot be named`);
		return v;
	}), ext = ".jpg";
	const m = /\.(jpe?g|png)$/i.exec(stem);
	if (m) {
		ext = m[0].toLowerCase();
		stem = stem.slice(0, m.index);
	}
	stem = stem.replace(/\s+/g, " ").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/^[ .]+|[ .]+$/g, "");
	if (stem.length > 150) {
		const gap = stem.lastIndexOf(" ", 150);
		stem = stem.slice(0, gap > 0 ? gap : 150).replace(/[ .]+$/, "");
	}
	if (!stem) throw new UserError("The file name is empty");
	return (RESERVED.test(stem) ? "_" : "") + stem + ext;
}
const cache = /* @__PURE__ */ new Map();
const forget = () => cache.clear();
var Job = class Job {
	static async create(photo, sheet, regions, mapping, pattern, onMissing, encode, plane) {
		regions = joinBarcodes(regions, mapping).map((r) => {
			const q = r.quad;
			return r.field === "barcode" && plane && q[0][1] === q[1][1] && q[0][0] === q[3][0] && q[1][0] === q[2][0] && q[2][1] === q[3][1] && contains(plane, centre(q)) ? {
				...r,
				quad: apply(localToImage(plane), rect(...bounds(apply(invert(localToImage(plane)), q))))
			} : r;
		});
		const j = new Job(), cols = new Set(sheet.columns);
		Object.assign(j, {
			photo,
			sheet,
			regions,
			pattern,
			onMissing,
			encode,
			plane,
			results: [],
			stop: false,
			texts: []
		});
		j.mapping = Object.fromEntries(Object.entries(mapping).filter(([, c]) => cols.has(c)));
		j.active = regions.filter((r) => j.mapping[r.id] && r.field !== "other");
		j.wipe = regions.filter((r) => ["barcode", "barcode_text"].includes(r.field) && !j.mapping[r.id]);
		if (!j.active.length) throw new UserError("Match at least one box to a spreadsheet column first.");
		j.rows = sheet.rows.map((r) => Object.fromEntries(sheet.columns.map((c, i) => [c, r[i]])));
		j.bars = regions.find((r) => r.field === "barcode");
		photo.codes ??= await findBarcodes(photo);
		j.symbology = photo.codes.find((c) => j.bars && c.text === j.bars.text)?.symbology;
		j.parts = /* @__PURE__ */ new Map();
		const clean = {
			...photo,
			data: photo.data.slice(),
			keep: false
		};
		const all = [...j.active, ...j.wipe], bars = all.filter((r) => r.field === "barcode"), barKey = bars.map((r) => r.quad);
		const part = async (r) => {
			const key = JSON.stringify([
				photo.id,
				r.quad,
				r.field,
				r.text,
				r.format,
				r.ownFormat,
				r.font,
				r.face,
				barKey
			]);
			let hit = cache.get(key);
			if (!hit) {
				const from = !bars.length ? photo : j.noBars ??= bars.reduce((p, b) => (applyErase(p, j.parts.get(b.id).a), p), {
					...photo,
					data: photo.data.slice(),
					keep: false
				});
				const s = await settle(from, r);
				hit = {
					a: s.a,
					st: s.st,
					text: s.r.text,
					format: s.r.format,
					from
				};
				if (cache.size > 300) cache.clear();
				cache.set(key, hit);
			}
			return hit;
		};
		for (const r of bars) {
			const key = JSON.stringify([
				photo.id,
				"bars",
				r.quad,
				r.text,
				r.font,
				r.digits,
				r.printed
			]);
			let hit = cache.get(key);
			if (!hit) {
				hit = await barPart(photo, r, photo.codes.find((c) => c.text === r.text)?.symbology);
				cache.set(key, hit);
			}
			j.parts.set(r.id, hit);
			applyErase(clean, hit.a);
		}
		const sizes = [], lines = [];
		for (const r of j.active.filter((r) => !["barcode", "barcode_text"].includes(r.field))) {
			const h = await part(r);
			(SIZES.includes(r.field) ? sizes : lines).push({
				r: {
					...r,
					text: h.text,
					format: h.format
				},
				a: h.a,
				st: h.st,
				from: h.from
			});
		}
		const faceKey = JSON.stringify([
			photo.id,
			"faces",
			barKey,
			[...sizes, ...lines].map((s) => [
				s.r.id,
				s.r.quad,
				s.r.text,
				s.r.font
			])
		]);
		if (!cache.has(faceKey)) cache.set(faceKey, {
			...sizes.length > 1 && agree(sizes[0].from, sizes),
			...lines.length > 1 && agree(lines[0].from, lines, true)
		});
		const faces = cache.get(faceKey);
		for (let r of all.filter((r) => r.field !== "barcode")) {
			if (faces[r.id]) {
				r = {
					...r,
					face: faces[r.id],
					near: !SIZES.includes(r.field)
				};
				j.swap(r);
			}
			let hit = await part(r);
			if (hit.text !== r.text || hit.format !== r.format) {
				r = {
					...r,
					text: hit.text,
					format: hit.format
				};
				j.swap(r);
				j.texts.push({
					id: r.id,
					text: r.text,
					format: r.format
				});
			}
			if (SIZES.includes(r.field) && j.active.includes(r)) [r, hit] = await j.centreOnCaption(r, hit, part);
			j.parts.set(r.id, hit);
			applyErase(clean, hit.a);
		}
		j.clean = clean;
		j.names = j.makeNames();
		return j;
	}
	captionFor(r, a) {
		if (!a.inkBox || a.stuck) return null;
		const flat = invert(localToImage(this.plane || r.quad));
		const seen = (q, b) => bounds(apply(flat, apply(localToImage(q), rect(...b))));
		const [left, top, right, bottom] = seen(r.quad, a.inkBox);
		let best = null;
		for (const c of this.regions) {
			const m = c.id !== r.id && CAP_ONLY.exec(c.text.trim());
			if (!m || CAPTIONS[m[1].toLowerCase()] !== r.field) continue;
			const key = JSON.stringify([
				this.photo.id,
				"caption",
				c.quad
			]);
			let ca = cache.get(key);
			if (!ca) {
				ca = analyse(this.photo, c);
				cache.set(key, ca);
			}
			const [w, h] = quadSize(c.quad), [x0, y0, x1, y1] = seen(c.quad, ca.inkBox && !ca.stuck ? ca.inkBox : [
				0,
				0,
				w,
				h
			]), ch = y1 - y0, gap = top - y1;
			if (bottom - top <= 1.5 * ch || gap < -.3 * ch || gap > 5 * ch || Math.min(right, x1) <= Math.max(left, x0)) continue;
			if (!best || gap < best.gap) best = {
				gap,
				ch,
				x: (x0 + x1) / 2,
				width: x1 - x0,
				edge: Math.abs(left - x0),
				off: Math.abs((left + right) / 2 - (x0 + x1) / 2),
				tall: (bottom - top) / ch,
				y: (top + bottom) / 2
			};
		}
		if (!best) return null;
		if (r.align === "auto" && best.edge <= .25 * best.ch && (best.off > .25 * best.ch || best.tall < 3)) return null;
		const [[x]] = apply(invert(localToImage(r.quad)), apply(localToImage(this.plane || r.quad), [[best.x, best.y]]));
		return {
			anchor: x,
			moved: best.off > .04 * best.width
		};
	}
	swap(box) {
		for (const list of ["active", "regions"]) this[list] = this[list].map((x) => x.id === box.id ? box : x);
	}
	async centreOnCaption(r, hit, part) {
		if (!["auto", "center"].includes(r.align)) return [r, hit];
		let pin = this.captionFor(r, hit.a);
		if (!pin) return [r, hit];
		const swap = (box) => this.swap(box);
		const q = r.quad;
		if (q[0][1] === q[1][1] && q[0][0] === q[3][0] && q[1][0] === q[2][0] && q[2][1] === q[3][1] && this.plane && contains(this.plane, centre(q))) {
			const H = localToImage(this.plane), lean = {
				...r,
				quad: apply(H, rect(...bounds(apply(invert(H), q))))
			}, out = await part(lean), again = this.captionFor(lean, out.a);
			if (again) {
				[r, hit, pin] = [
					lean,
					out,
					again
				];
				swap(lean);
			}
		}
		const [w, h] = quadSize(r.quad), big = {
			...r,
			quad: rect(0, 0, 1e5, h),
			align: "left"
		};
		let need = 0;
		this.rows.forEach((_, i) => {
			const t = resolve(r, this.mapping[r.id], this.rows[i], this.symbology, void 0, this.bars).text;
			if (t) need = Math.max(need, fitText(big, hit.st, t).width);
		});
		const grow = (short, left) => short < 1 ? 0 : Math.min(short, freeSpace(this.photo, r, Math.min(short + h, this.photo.w), hit.a, left));
		const l = grow(need / 2 + 3 - pin.anchor, true), rt = grow(need / 2 + 3 - (w - pin.anchor), false);
		let box = r, out = hit;
		if (l >= 1 || rt >= 1) {
			box = {
				...r,
				quad: apply(localToImage(r.quad), rect(-l, 0, w + rt, h))
			};
			out = await part(box);
			pin = this.captionFor(box, out.a);
			if (!pin) return [r, hit];
		}
		const [bw] = quadSize(box.quad);
		if (2 * Math.min(pin.anchor, bw - pin.anchor) < need / 2) return [r, hit];
		swap(box);
		return [box, {
			a: out.a,
			st: {
				...out.st,
				...pin
			}
		}];
	}
	cells(i, ov = {}) {
		return Object.fromEntries(this.active.map((r) => [r.id, resolve(r, this.mapping[r.id], this.rows[i], this.symbology, ov?.[r.id], this.bars)]));
	}
	raw(i) {
		return Object.fromEntries(this.active.map((r) => [r.id, this.rows[i][this.mapping[r.id]] || ""]));
	}
	get skuColumn() {
		return this.sheet.columns.find((c) => c.trim().toLowerCase() === "sku") || this.skuBox && this.mapping[this.skuBox.id];
	}
	get skuBox() {
		return this.active.find((r) => r.field === "sku");
	}
	sku(i) {
		return this.rows[i][this.skuColumn] || "";
	}
	values(i, cells) {
		const v = { ...this.rows[i] };
		for (const r of this.active) v[r.label] = r.field === "barcode" ? cells[r.id].text : this.rows[i][this.mapping[r.id]] || "";
		if (this.skuColumn) {
			for (const k of Object.keys(v)) if (k.toLowerCase() === "sku") delete v[k];
			v.SKU = this.sku(i);
		}
		return v;
	}
	makeNames(pattern = this.pattern) {
		const used = /* @__PURE__ */ new Map();
		return this.rows.map((_, i) => {
			let n;
			try {
				n = filename(pattern, this.values(i, this.cells(i)));
			} catch (e) {
				return [null, e.message];
			}
			const base = n, dot = base.lastIndexOf(".");
			let note = null;
			for (let c = 2; used.has(n.toLowerCase()); c++) {
				n = `${base.slice(0, dot)}_${c}${base.slice(dot)}`;
				note = `Same file name as Excel row ${used.get(base.toLowerCase())}, so a number was added`;
			}
			used.set(n.toLowerCase(), this.sheet.numbers[i]);
			return [n, note];
		});
	}
	betterName() {
		const pattern = this.pattern.trim() || "{SKU}.jpg", ext = /\.(jpe?g|png)$/i.exec(pattern)?.[0] || "", stem = pattern.slice(0, pattern.length - ext.length);
		const used = [...pattern.matchAll(/\{([^{}]+)\}/g)].map((m) => loose(m[1])), nameless = (names) => names.filter((n) => !n[0]).length;
		const uk = this.active.find((r) => r.field === "uk_size"), col = uk && this.mapping[uk.id], tries = [];
		if (col && !/[{}]/.test(col) && !used.includes(loose(col)) && !used.includes(loose(uk.label))) tries.push(`${stem} UK {${col}}${ext || ".jpg"}`);
		if (!used.includes("sku")) tries.push(`${stem} {SKU}${ext || ".jpg"}`);
		return tries.find((p) => {
			const names = this.makeNames(p);
			return nameless(names) <= nameless(this.names) && !names.some((n) => n[0] && n[1]);
		}) || null;
	}
	boxIssues(r) {
		const { a, st } = this.parts.get(r.id), o = [...a.issues];
		if (st && r.field !== "barcode_text" && r.text.trim() && st.match < .8 && a.inkBox && !a.stuck) o.push("Lettering is not a close match to the original font");
		return o;
	}
	async oldCodeLeft() {
		const own = this.photo.codes.filter((c) => this.regions.some((r) => r.field === "barcode" && sameCode(r.text, c.text)) || (this.plane ? contains(this.plane, centre(c.quad)) : [
			"ean13",
			"upca",
			"ean8"
		].includes(c.symbology)));
		this.left ??= own.length ? (await findBarcodes(this.clean)).some((c) => own.some((o) => sameCode(c.text, o.text))) : false;
		return this.left;
	}
	async oldDigitsLeft() {
		if (this.digits !== void 0) return this.digits;
		this.digits = false;
		for (const b of this.regions.filter((r) => r.field === "barcode" && this.parts.has(r.id))) {
			const { geo: g } = this.parts.get(b.id), w = g.x1 - g.x0, y = g.digits ? Math.min(g.bars, g.digits.top) - 1 : g.guard, k = 60 / (g.digits ? g.digits.bottom - y + 3 : .16 * w);
			const [seen] = await readLine(warp(this.clean, mul(localToImage(b.quad), [
				1 / k,
				0,
				g.x0 - w * .15,
				0,
				1 / k,
				y,
				0,
				0,
				1
			]), Math.round(w * 1.3 * k), 60, {
				inverse: true,
				cubic: true,
				edge: true
			}));
			const d = seen.replace(/\D/g, ""), old = long(b.text);
			for (let i = 0; i + 4 <= d.length; i++) if (old.includes(d.slice(i, i + 4))) this.digits = true;
		}
		return this.digits;
	}
	same(r, c, t) {
		if (this.parts.get(r.id)?.st?.moved) return false;
		if (!c.text || r.scale !== 1 || r.font !== "auto" || t && (t.dx || t.dy || t.scale && t.scale !== 1)) return false;
		const flat = (s) => s.replace(/\s+/g, " ").trim();
		if (r.field === "barcode" && r.digits && r.digits !== "auto") return false;
		return r.field === "barcode" ? sameCode(c.text, r.text) && (!this.symbology || c.symbology === this.symbology || r.symbology === "auto") : flat(c.text) === flat(r.text);
	}
	async check() {
		const warnings = [], rows = [], tight = {}, count = {
			ready: 0,
			review: 0,
			failed: 0
		}, box = Object.fromEntries(this.active.map((r) => [r.id, this.boxIssues(r)])), changed = /* @__PURE__ */ new Set();
		for (const r of this.wipe) warnings.push(`${r.label} is not matched to a column. It will be removed from every image, because the old barcode must not be reused.`);
		for (const r of this.regions) if (![
			"other",
			"barcode",
			"barcode_text"
		].includes(r.field) && !this.mapping[r.id]) warnings.push(`${r.label} is not matched to a column. It will stay as '${r.text}' on every image.`);
		const found = new Set(this.regions.map((r) => r.field)), lost = [
			"sku",
			"product_name",
			"colour",
			"us_size",
			"uk_size",
			"eu_size",
			"cm_size",
			"barcode"
		].filter((f) => !found.has(f));
		const twins = this.names.filter((n) => n[0] && n[1]).length;
		if (twins) warnings.push(`${twins} ${twins === 1 ? "row shares" : "rows share"} a file name with another row, so a number was added.`);
		const spare = suggest(lost.map((f) => ({
			id: f,
			field: f,
			label: FIELDS[f]
		})), this.sheet.columns.filter((c) => !Object.values(this.mapping).includes(c)));
		for (const [f, c] of Object.entries(spare)) warnings.push(`Your spreadsheet has a '${c}' column, but no ${FIELDS[f]} box was found. If the label shows it, draw a box in Detect, or the old value will stay on every image.`);
		if (await this.oldCodeLeft()) warnings.push("The original barcode can still be scanned. Add a Barcode box around it.");
		if (await this.oldDigitsLeft()) warnings.push(DIGITS);
		this.rows.forEach((_, i) => {
			const cells = this.cells(i), [name, note] = this.names[i], issues = /* @__PURE__ */ new Set(), missing = [];
			let doubt = false;
			for (const r of this.active) {
				const c = cells[r.id];
				if (c.missing) missing.push(r.label);
				c.issues.forEach((m) => issues.add(m));
				if (this.same(r, c)) continue;
				changed.add(r.id);
				doubt ||= box[r.id].length > 0;
				if (c.text && r.field !== "barcode") {
					const f = fitText(r, this.parts.get(r.id).st, c.text).fit;
					if (f < .75) issues.add(`${r.label}: text shrinks to ${Math.round(f * 100)}%`);
					if (f < .995) {
						const t = tight[r.id] ??= {
							id: r.id,
							label: r.label,
							rows: 0,
							worst: 1,
							text: c.text
						};
						t.rows++;
						if (f < t.worst) {
							t.worst = f;
							t.text = c.text;
						}
					}
				}
			}
			if (note && name) issues.add(note);
			const bad = !name || missing.length && this.onMissing === "skip", state = bad ? "failed" : issues.size || doubt ? "review" : "ready";
			count[state]++;
			if (issues.size || bad) rows.push({
				index: i,
				excel_row: this.sheet.numbers[i],
				sku: this.sku(i),
				state,
				issues: name ? [...issues] : [note, ...issues],
				missing
			});
		});
		return {
			texts: this.texts,
			total: this.rows.length,
			...count,
			twins,
			betterName: twins ? this.betterName() : null,
			warnings: [...warnings, ...this.sheet.warnings],
			rows: rows.slice(0, 500),
			boxes: this.active.filter((r) => changed.has(r.id)).map((r) => ({
				id: r.id,
				label: r.label,
				issues: box[r.id]
			})),
			tight: Object.values(tight),
			example: this.names.find((n) => n[0])?.[0]
		};
	}
	makeRoom() {
		return this.regions.map((r) => {
			const p = this.parts.get(r.id);
			if (!p?.st || !this.active.includes(r) || p.st.anchor != null) return r;
			const [w, h] = quadSize(r.quad), al = alignOf(r), big = {
				...r,
				quad: rect(0, 0, 1e5, h),
				align: "left"
			};
			let need = 0;
			this.rows.forEach((_, i) => {
				const t = resolve(r, this.mapping[r.id], this.rows[i], this.symbology, void 0, this.bars).text;
				if (t) need = Math.max(need, fitText(big, p.st, t).width);
			});
			let extra = al === "left" ? p.st.x0 + need + 3 - w : need + 6 - w;
			if (al === "right" || extra <= 0) return r;
			if (al === "center") extra /= 2;
			const reach = Math.min(extra + h, this.photo.w), room = Math.min(extra, freeSpace(this.photo, r, reach, p.a), al === "center" ? freeSpace(this.photo, r, reach, p.a, true) : 1e400);
			return room < 1 ? r : {
				...r,
				quad: apply(localToImage(r.quad), rect(al === "center" ? -room : 0, 0, w + room, h))
			};
		});
	}
	async render(cells, tweaks = {}) {
		const p = {
			...this.clean,
			data: this.clean.data.slice()
		}, issues = [], keep = this.active.filter((r) => this.same(r, cells[r.id], tweaks?.[r.id]));
		for (const r of keep) restore(p, this.photo, this.parts.get(r.id).a);
		for (const r of this.active) {
			if (keep.includes(r)) continue;
			const c = cells[r.id], { a, st } = this.parts.get(r.id), t = tweaks?.[r.id] || {};
			if (!c.text) continue;
			const rr = t.scale ? {
				...r,
				scale: Math.min(3, Math.max(.3, r.scale * t.scale))
			} : r;
			const found = r.field === "barcode" ? await printBarcode(p, r, this.parts.get(r.id), c.symbology, c.text, (d) => pattern(r.printed || "", d)) : drawText(p, rr, a, {
				...st,
				x0: st.x0 + (t.dx || 0),
				x1: st.x1 + (t.dx || 0),
				anchor: st.anchor != null ? st.anchor + (t.dx || 0) : null,
				baseline: st.baseline + (t.dy || 0)
			}, c.text);
			issues.push(...found.map((m) => `${r.label}: ${m}`));
		}
		for (const c of Object.values(cells)) for (const m of c.issues) if (!issues.includes(m)) issues.push(m);
		return [p, issues];
	}
	async make(i, ov = {}, tw = {}, keepName) {
		const res = {
			index: i,
			excel_row: this.sheet.numbers[i],
			sku: this.sku(i),
			file: "",
			status: FAILED,
			missing: [],
			issues: [],
			overrides: ov,
			tweaks: tw,
			values: this.raw(i)
		};
		try {
			let [name, note] = keepName ? [keepName, null] : this.names[i];
			const cells = this.cells(i, ov), box = this.skuBox, own = box && ov[box.id];
			res.missing = this.active.filter((r) => cells[r.id].missing).map((r) => r.label);
			if (!name) {
				if (!own) {
					res.issues.push(note);
					return res;
				}
				name = filename(this.pattern, {
					...this.values(i, cells),
					SKU: own,
					[box.label]: own,
					[this.mapping[box.id]]: own
				});
				note = null;
				const base = name, dot = base.lastIndexOf(".");
				for (let c = 2; this.results.some((r) => r?.file.toLowerCase() === name.toLowerCase()); c++) name = `${base.slice(0, dot)}_${c}${base.slice(dot)}`;
			}
			if (res.missing.length && this.onMissing === "skip" && !Object.keys(ov).length) {
				res.issues.push("Skipped because of missing values");
				return res;
			}
			const [p, issues] = await this.render(cells, tw);
			for (const r of this.active) if (!this.same(r, cells[r.id], tw[r.id])) issues.push(...this.boxIssues(r).map((m) => `${r.label}: ${m}`));
			if (note) issues.push(note);
			if (await this.oldCodeLeft()) issues.push("The original barcode is still visible");
			if (this.bars && !this.same(this.bars, cells[this.bars.id] || {}) && await this.oldDigitsLeft()) issues.push("Old barcode digits are still visible");
			Object.assign(res, await this.encode(p, name), {
				file: name,
				status: issues.length ? REVIEW : OK,
				issues
			});
			if (own) res.sku = own;
		} catch (e) {
			console.error(e);
			res.issues.push(e instanceof UserError ? e.message : `Unexpected error: ${e.message}`);
		}
		return res;
	}
	async run(progress) {
		const t0 = performance.now(), total = this.rows.length;
		for (let i = 0; i < total; i++) {
			await new Promise((r) => setTimeout(r));
			if (this.stop) {
				this.results.push({
					index: i,
					excel_row: this.sheet.numbers[i],
					sku: this.sku(i),
					file: "",
					status: CANCELLED,
					missing: [],
					issues: ["Stopped before this row"],
					overrides: {},
					tweaks: {},
					values: this.raw(i)
				});
				continue;
			}
			const r = await this.make(i);
			this.results.push(r);
			progress({
				done: i + 1,
				total,
				seconds: (performance.now() - t0) / 1e3,
				last: { file: r.file }
			});
		}
		return this.summary();
	}
	summary() {
		const c = (s) => this.results.filter((r) => r.status === s).length;
		return {
			total: this.results.length,
			generated: c(OK) + c(REVIEW),
			ok: c(OK),
			review: c(REVIEW),
			failed: c(FAILED),
			cancelled: c(CANCELLED),
			missing: this.results.reduce((s, r) => s + r.missing.length, 0),
			results: this.results,
			report: this.report()
		};
	}
	report() {
		const safe = (v) => {
			v = String(v ?? "");
			if (/^[=+@\t\r]/.test(v) || /^-\D/.test(v)) v = "'" + v;
			return /[",\n]/.test(v) ? `"${v.replace(/"/g, "\"\"")}"` : v;
		};
		return "﻿" + [[
			"Excel row",
			"SKU",
			"Output filename",
			"Status",
			"Missing values",
			"Notes"
		], ...this.results.map((r) => [
			r.excel_row,
			r.sku,
			r.file,
			r.status,
			r.missing.join("; "),
			r.issues.join("; ")
		])].map((r) => r.map(safe).join(",")).join("\r\n");
	}
	async redo(i, ov, tw) {
		const old = this.results[i], r = await this.make(i, ov, tw, old.file || null);
		this.results[i] = r.file ? r : {
			...old,
			issues: r.issues
		};
		return this.summary();
	}
	approve(i) {
		const r = this.results[i];
		if (r.status === "Needs review") this.results[i] = {
			...r,
			status: OK,
			issues: [`Checked by user (${r.issues.join("; ")})`]
		};
		return this.summary();
	}
};
// node_modules/xlsx/xlsx.mjs
/*! xlsx.js (C) 2013-present SheetJS -- http://sheetjs.com */
var XLSX = {};
XLSX.version = "0.18.5";
var current_codepage = 1200;
var current_ansi = 1252;
var VALID_ANSI = [
	874,
	932,
	936,
	949,
	950,
	1250,
	1251,
	1252,
	1253,
	1254,
	1255,
	1256,
	1257,
	1258,
	1e4
];
var CS2CP = {
	0: 1252,
	1: 65001,
	2: 65001,
	77: 1e4,
	128: 932,
	129: 949,
	130: 1361,
	134: 936,
	136: 950,
	161: 1253,
	162: 1254,
	163: 1258,
	177: 1255,
	178: 1256,
	186: 1257,
	204: 1251,
	222: 874,
	238: 1250,
	255: 1252,
	69: 6969
};
var set_ansi = function(cp) {
	if (VALID_ANSI.indexOf(cp) == -1) return;
	current_ansi = CS2CP[0] = cp;
};
function reset_ansi() {
	set_ansi(1252);
}
var set_cp = function(cp) {
	current_codepage = cp;
	set_ansi(cp);
};
function reset_cp() {
	set_cp(1200);
	reset_ansi();
}
function char_codes(data) {
	var o = [];
	for (var i = 0, len = data.length; i < len; ++i) o[i] = data.charCodeAt(i);
	return o;
}
function utf16leread(data) {
	var o = [];
	for (var i = 0; i < data.length >> 1; ++i) o[i] = String.fromCharCode(data.charCodeAt(2 * i) + (data.charCodeAt(2 * i + 1) << 8));
	return o.join("");
}
function utf16beread(data) {
	var o = [];
	for (var i = 0; i < data.length >> 1; ++i) o[i] = String.fromCharCode(data.charCodeAt(2 * i + 1) + (data.charCodeAt(2 * i) << 8));
	return o.join("");
}
var debom = function(data) {
	var c1 = data.charCodeAt(0), c2 = data.charCodeAt(1);
	if (c1 == 255 && c2 == 254) return utf16leread(data.slice(2));
	if (c1 == 254 && c2 == 255) return utf16beread(data.slice(2));
	if (c1 == 65279) return data.slice(1);
	return data;
};
var _getchar = function _gc1(x) {
	return String.fromCharCode(x);
};
var _getansi = function _ga1(x) {
	return String.fromCharCode(x);
};
var $cptable;
var DENSE = null;
var DIF_XL = true;
var Base64_map = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
function Base64_encode(input) {
	var o = "";
	var c1 = 0, c2 = 0, c3 = 0, e1 = 0, e2 = 0, e3 = 0, e4 = 0;
	for (var i = 0; i < input.length;) {
		c1 = input.charCodeAt(i++);
		e1 = c1 >> 2;
		c2 = input.charCodeAt(i++);
		e2 = (c1 & 3) << 4 | c2 >> 4;
		c3 = input.charCodeAt(i++);
		e3 = (c2 & 15) << 2 | c3 >> 6;
		e4 = c3 & 63;
		if (isNaN(c2)) e3 = e4 = 64;
		else if (isNaN(c3)) e4 = 64;
		o += Base64_map.charAt(e1) + Base64_map.charAt(e2) + Base64_map.charAt(e3) + Base64_map.charAt(e4);
	}
	return o;
}
function Base64_decode(input) {
	var o = "";
	var c1 = 0, c2 = 0, c3 = 0, e1 = 0, e2 = 0, e3 = 0, e4 = 0;
	input = input.replace(/[^\w\+\/\=]/g, "");
	for (var i = 0; i < input.length;) {
		e1 = Base64_map.indexOf(input.charAt(i++));
		e2 = Base64_map.indexOf(input.charAt(i++));
		c1 = e1 << 2 | e2 >> 4;
		o += String.fromCharCode(c1);
		e3 = Base64_map.indexOf(input.charAt(i++));
		c2 = (e2 & 15) << 4 | e3 >> 2;
		if (e3 !== 64) o += String.fromCharCode(c2);
		e4 = Base64_map.indexOf(input.charAt(i++));
		c3 = (e3 & 3) << 6 | e4;
		if (e4 !== 64) o += String.fromCharCode(c3);
	}
	return o;
}
var has_buf = /*#__PURE__*/ (function() {
	return typeof Buffer !== "undefined" && typeof process !== "undefined" && typeof process.versions !== "undefined" && !!process.versions.node;
})();
var Buffer_from = /*#__PURE__*/ (function() {
	if (typeof Buffer !== "undefined") {
		var nbfs = !Buffer.from;
		if (!nbfs) try {
			Buffer.from("foo", "utf8");
		} catch (e) {
			nbfs = true;
		}
		return nbfs ? function(buf, enc) {
			return enc ? new Buffer(buf, enc) : new Buffer(buf);
		} : Buffer.from.bind(Buffer);
	}
	return function() {};
})();
function new_raw_buf(len) {
	if (has_buf) return Buffer.alloc ? Buffer.alloc(len) : new Buffer(len);
	return typeof Uint8Array != "undefined" ? new Uint8Array(len) : new Array(len);
}
function new_unsafe_buf(len) {
	if (has_buf) return Buffer.allocUnsafe ? Buffer.allocUnsafe(len) : new Buffer(len);
	return typeof Uint8Array != "undefined" ? new Uint8Array(len) : new Array(len);
}
var s2a = function s2a(s) {
	if (has_buf) return Buffer_from(s, "binary");
	return s.split("").map(function(x) {
		return x.charCodeAt(0) & 255;
	});
};
function a2s(data) {
	if (Array.isArray(data)) return data.map(function(c) {
		return String.fromCharCode(c);
	}).join("");
	var o = [];
	for (var i = 0; i < data.length; ++i) o[i] = String.fromCharCode(data[i]);
	return o.join("");
}
function ab2a(data) {
	if (typeof ArrayBuffer == "undefined") throw new Error("Unsupported");
	if (data instanceof ArrayBuffer) return ab2a(new Uint8Array(data));
	var o = new Array(data.length);
	for (var i = 0; i < data.length; ++i) o[i] = data[i];
	return o;
}
var bconcat = has_buf ? function(bufs) {
	return Buffer.concat(bufs.map(function(buf) {
		return Buffer.isBuffer(buf) ? buf : Buffer_from(buf);
	}));
} : function(bufs) {
	if (typeof Uint8Array !== "undefined") {
		var i = 0, maxlen = 0;
		for (i = 0; i < bufs.length; ++i) maxlen += bufs[i].length;
		var o = new Uint8Array(maxlen);
		var len = 0;
		for (i = 0, maxlen = 0; i < bufs.length; maxlen += len, ++i) {
			len = bufs[i].length;
			if (bufs[i] instanceof Uint8Array) o.set(bufs[i], maxlen);
			else if (typeof bufs[i] == "string") throw "wtf";
			else o.set(new Uint8Array(bufs[i]), maxlen);
		}
		return o;
	}
	return [].concat.apply([], bufs.map(function(buf) {
		return Array.isArray(buf) ? buf : [].slice.call(buf);
	}));
};
function utf8decode(content) {
	var out = [], widx = 0, L = content.length + 250;
	var o = new_raw_buf(content.length + 255);
	for (var ridx = 0; ridx < content.length; ++ridx) {
		var c = content.charCodeAt(ridx);
		if (c < 128) o[widx++] = c;
		else if (c < 2048) {
			o[widx++] = 192 | c >> 6 & 31;
			o[widx++] = 128 | c & 63;
		} else if (c >= 55296 && c < 57344) {
			c = (c & 1023) + 64;
			var d = content.charCodeAt(++ridx) & 1023;
			o[widx++] = 240 | c >> 8 & 7;
			o[widx++] = 128 | c >> 2 & 63;
			o[widx++] = 128 | d >> 6 & 15 | (c & 3) << 4;
			o[widx++] = 128 | d & 63;
		} else {
			o[widx++] = 224 | c >> 12 & 15;
			o[widx++] = 128 | c >> 6 & 63;
			o[widx++] = 128 | c & 63;
		}
		if (widx > L) {
			out.push(o.slice(0, widx));
			widx = 0;
			o = new_raw_buf(65535);
			L = 65530;
		}
	}
	out.push(o.slice(0, widx));
	return bconcat(out);
}
var chr0 = /\u0000/g;
var chr1 = /[\u0001-\u0006]/g;
function _strrev(x) {
	var o = "", i = x.length - 1;
	while (i >= 0) o += x.charAt(i--);
	return o;
}
function pad0(v, d) {
	var t = "" + v;
	return t.length >= d ? t : fill("0", d - t.length) + t;
}
function pad_(v, d) {
	var t = "" + v;
	return t.length >= d ? t : fill(" ", d - t.length) + t;
}
function rpad_(v, d) {
	var t = "" + v;
	return t.length >= d ? t : t + fill(" ", d - t.length);
}
function pad0r1(v, d) {
	var t = "" + Math.round(v);
	return t.length >= d ? t : fill("0", d - t.length) + t;
}
function pad0r2(v, d) {
	var t = "" + v;
	return t.length >= d ? t : fill("0", d - t.length) + t;
}
var p2_32 = /*#__PURE__*/ Math.pow(2, 32);
function pad0r(v, d) {
	if (v > p2_32 || v < -p2_32) return pad0r1(v, d);
	return pad0r2(Math.round(v), d);
}
function SSF_isgeneral(s, i) {
	i = i || 0;
	return s.length >= 7 + i && (s.charCodeAt(i) | 32) === 103 && (s.charCodeAt(i + 1) | 32) === 101 && (s.charCodeAt(i + 2) | 32) === 110 && (s.charCodeAt(i + 3) | 32) === 101 && (s.charCodeAt(i + 4) | 32) === 114 && (s.charCodeAt(i + 5) | 32) === 97 && (s.charCodeAt(i + 6) | 32) === 108;
}
var days = [
	["Sun", "Sunday"],
	["Mon", "Monday"],
	["Tue", "Tuesday"],
	["Wed", "Wednesday"],
	["Thu", "Thursday"],
	["Fri", "Friday"],
	["Sat", "Saturday"]
];
var months = [
	[
		"J",
		"Jan",
		"January"
	],
	[
		"F",
		"Feb",
		"February"
	],
	[
		"M",
		"Mar",
		"March"
	],
	[
		"A",
		"Apr",
		"April"
	],
	[
		"M",
		"May",
		"May"
	],
	[
		"J",
		"Jun",
		"June"
	],
	[
		"J",
		"Jul",
		"July"
	],
	[
		"A",
		"Aug",
		"August"
	],
	[
		"S",
		"Sep",
		"September"
	],
	[
		"O",
		"Oct",
		"October"
	],
	[
		"N",
		"Nov",
		"November"
	],
	[
		"D",
		"Dec",
		"December"
	]
];
function SSF_init_table(t) {
	if (!t) t = {};
	t[0] = "General";
	t[1] = "0";
	t[2] = "0.00";
	t[3] = "#,##0";
	t[4] = "#,##0.00";
	t[9] = "0%";
	t[10] = "0.00%";
	t[11] = "0.00E+00";
	t[12] = "# ?/?";
	t[13] = "# ??/??";
	t[14] = "m/d/yy";
	t[15] = "d-mmm-yy";
	t[16] = "d-mmm";
	t[17] = "mmm-yy";
	t[18] = "h:mm AM/PM";
	t[19] = "h:mm:ss AM/PM";
	t[20] = "h:mm";
	t[21] = "h:mm:ss";
	t[22] = "m/d/yy h:mm";
	t[37] = "#,##0 ;(#,##0)";
	t[38] = "#,##0 ;[Red](#,##0)";
	t[39] = "#,##0.00;(#,##0.00)";
	t[40] = "#,##0.00;[Red](#,##0.00)";
	t[45] = "mm:ss";
	t[46] = "[h]:mm:ss";
	t[47] = "mmss.0";
	t[48] = "##0.0E+0";
	t[49] = "@";
	t[56] = "\"上午/下午 \"hh\"時\"mm\"分\"ss\"秒 \"";
	return t;
}
var table_fmt = {
	0: "General",
	1: "0",
	2: "0.00",
	3: "#,##0",
	4: "#,##0.00",
	9: "0%",
	10: "0.00%",
	11: "0.00E+00",
	12: "# ?/?",
	13: "# ??/??",
	14: "m/d/yy",
	15: "d-mmm-yy",
	16: "d-mmm",
	17: "mmm-yy",
	18: "h:mm AM/PM",
	19: "h:mm:ss AM/PM",
	20: "h:mm",
	21: "h:mm:ss",
	22: "m/d/yy h:mm",
	37: "#,##0 ;(#,##0)",
	38: "#,##0 ;[Red](#,##0)",
	39: "#,##0.00;(#,##0.00)",
	40: "#,##0.00;[Red](#,##0.00)",
	45: "mm:ss",
	46: "[h]:mm:ss",
	47: "mmss.0",
	48: "##0.0E+0",
	49: "@",
	56: "\"上午/下午 \"hh\"時\"mm\"分\"ss\"秒 \""
};
var SSF_default_map = {
	5: 37,
	6: 38,
	7: 39,
	8: 40,
	23: 0,
	24: 0,
	25: 0,
	26: 0,
	27: 14,
	28: 14,
	29: 14,
	30: 14,
	31: 14,
	50: 14,
	51: 14,
	52: 14,
	53: 14,
	54: 14,
	55: 14,
	56: 14,
	57: 14,
	58: 14,
	59: 1,
	60: 2,
	61: 3,
	62: 4,
	67: 9,
	68: 10,
	69: 12,
	70: 13,
	71: 14,
	72: 14,
	73: 15,
	74: 16,
	75: 17,
	76: 20,
	77: 21,
	78: 22,
	79: 45,
	80: 46,
	81: 47,
	82: 0
};
var SSF_default_str = {
	5: "\"$\"#,##0_);\\(\"$\"#,##0\\)",
	63: "\"$\"#,##0_);\\(\"$\"#,##0\\)",
	6: "\"$\"#,##0_);[Red]\\(\"$\"#,##0\\)",
	64: "\"$\"#,##0_);[Red]\\(\"$\"#,##0\\)",
	7: "\"$\"#,##0.00_);\\(\"$\"#,##0.00\\)",
	65: "\"$\"#,##0.00_);\\(\"$\"#,##0.00\\)",
	8: "\"$\"#,##0.00_);[Red]\\(\"$\"#,##0.00\\)",
	66: "\"$\"#,##0.00_);[Red]\\(\"$\"#,##0.00\\)",
	41: "_(* #,##0_);_(* \\(#,##0\\);_(* \"-\"_);_(@_)",
	42: "_(\"$\"* #,##0_);_(\"$\"* \\(#,##0\\);_(\"$\"* \"-\"_);_(@_)",
	43: "_(* #,##0.00_);_(* \\(#,##0.00\\);_(* \"-\"??_);_(@_)",
	44: "_(\"$\"* #,##0.00_);_(\"$\"* \\(#,##0.00\\);_(\"$\"* \"-\"??_);_(@_)"
};
function SSF_frac(x, D, mixed) {
	var sgn = x < 0 ? -1 : 1;
	var B = x * sgn;
	var P_2 = 0, P_1 = 1, P = 0;
	var Q_2 = 1, Q_1 = 0, Q = 0;
	var A = Math.floor(B);
	while (Q_1 < D) {
		A = Math.floor(B);
		P = A * P_1 + P_2;
		Q = A * Q_1 + Q_2;
		if (B - A < 5e-8) break;
		B = 1 / (B - A);
		P_2 = P_1;
		P_1 = P;
		Q_2 = Q_1;
		Q_1 = Q;
	}
	if (Q > D) {
		if (Q_1 > D) {
			Q = Q_2;
			P = P_2;
		} else {
			Q = Q_1;
			P = P_1;
		}
	}
	if (!mixed) return [
		0,
		sgn * P,
		Q
	];
	var q = Math.floor(sgn * P / Q);
	return [
		q,
		sgn * P - q * Q,
		Q
	];
}
function SSF_parse_date_code(v, opts, b2) {
	if (v > 2958465 || v < 0) return null;
	var date = v | 0, time = Math.floor(86400 * (v - date)), dow = 0;
	var dout = [];
	var out = {
		D: date,
		T: time,
		u: 86400 * (v - date) - time,
		y: 0,
		m: 0,
		d: 0,
		H: 0,
		M: 0,
		S: 0,
		q: 0
	};
	if (Math.abs(out.u) < 1e-6) out.u = 0;
	if (opts && opts.date1904) date += 1462;
	if (out.u > .9999) {
		out.u = 0;
		if (++time == 86400) {
			out.T = time = 0;
			++date;
			++out.D;
		}
	}
	if (date === 60) {
		dout = b2 ? [
			1317,
			10,
			29
		] : [
			1900,
			2,
			29
		];
		dow = 3;
	} else if (date === 0) {
		dout = b2 ? [
			1317,
			8,
			29
		] : [
			1900,
			1,
			0
		];
		dow = 6;
	} else {
		if (date > 60) --date;
		var d = new Date(1900, 0, 1);
		d.setDate(d.getDate() + date - 1);
		dout = [
			d.getFullYear(),
			d.getMonth() + 1,
			d.getDate()
		];
		dow = d.getDay();
		if (date < 60) dow = (dow + 6) % 7;
		if (b2) dow = SSF_fix_hijri(d, dout);
	}
	out.y = dout[0];
	out.m = dout[1];
	out.d = dout[2];
	out.S = time % 60;
	time = Math.floor(time / 60);
	out.M = time % 60;
	time = Math.floor(time / 60);
	out.H = time;
	out.q = dow;
	return out;
}
var SSFbasedate = /*#__PURE__*/ new Date(1899, 11, 31, 0, 0, 0);
var SSFdnthresh = /*#__PURE__*/ SSFbasedate.getTime();
var SSFbase1904 = /*#__PURE__*/ new Date(1900, 2, 1, 0, 0, 0);
function datenum_local(v, date1904) {
	var epoch = /*#__PURE__*/ v.getTime();
	if (date1904) epoch -= 1262304e5;
	else if (v >= SSFbase1904) epoch += 864e5;
	return (epoch - (SSFdnthresh + (/*#__PURE__*/ v.getTimezoneOffset() - /*#__PURE__*/ SSFbasedate.getTimezoneOffset()) * 6e4)) / 864e5;
}
function SSF_strip_decimal(o) {
	return o.indexOf(".") == -1 ? o : o.replace(/(?:\.0*|(\.\d*[1-9])0+)$/, "$1");
}
function SSF_normalize_exp(o) {
	if (o.indexOf("E") == -1) return o;
	return o.replace(/(?:\.0*|(\.\d*[1-9])0+)[Ee]/, "$1E").replace(/(E[+-])(\d)$/, "$10$2");
}
function SSF_small_exp(v) {
	var w = v < 0 ? 12 : 11;
	var o = SSF_strip_decimal(v.toFixed(12));
	if (o.length <= w) return o;
	o = v.toPrecision(10);
	if (o.length <= w) return o;
	return v.toExponential(5);
}
function SSF_large_exp(v) {
	var o = SSF_strip_decimal(v.toFixed(11));
	return o.length > (v < 0 ? 12 : 11) || o === "0" || o === "-0" ? v.toPrecision(6) : o;
}
function SSF_general_num(v) {
	var V = Math.floor(Math.log(Math.abs(v)) * Math.LOG10E), o;
	if (V >= -4 && V <= -1) o = v.toPrecision(10 + V);
	else if (Math.abs(V) <= 9) o = SSF_small_exp(v);
	else if (V === 10) o = v.toFixed(10).substr(0, 12);
	else o = SSF_large_exp(v);
	return SSF_strip_decimal(SSF_normalize_exp(o.toUpperCase()));
}
function SSF_general(v, opts) {
	switch (typeof v) {
		case "string": return v;
		case "boolean": return v ? "TRUE" : "FALSE";
		case "number": return (v | 0) === v ? v.toString(10) : SSF_general_num(v);
		case "undefined": return "";
		case "object":
			if (v == null) return "";
			if (v instanceof Date) return SSF_format(14, datenum_local(v, opts && opts.date1904), opts);
	}
	throw new Error("unsupported value in General format: " + v);
}
function SSF_fix_hijri(date, o) {
	o[0] -= 581;
	var dow = date.getDay();
	if (date < 60) dow = (dow + 6) % 7;
	return dow;
}
function SSF_write_date(type, fmt, val, ss0) {
	var o = "", ss = 0, tt = 0, y = val.y, out, outl = 0;
	switch (type) {
		case 98: y = val.y + 543;
		case 121:
			switch (fmt.length) {
				case 1:
				case 2:
					out = y % 100;
					outl = 2;
					break;
				default:
					out = y % 1e4;
					outl = 4;
			}
			break;
		case 109:
			switch (fmt.length) {
				case 1:
				case 2:
					out = val.m;
					outl = fmt.length;
					break;
				case 3: return months[val.m - 1][1];
				case 5: return months[val.m - 1][0];
				default: return months[val.m - 1][2];
			}
			break;
		case 100:
			switch (fmt.length) {
				case 1:
				case 2:
					out = val.d;
					outl = fmt.length;
					break;
				case 3: return days[val.q][0];
				default: return days[val.q][1];
			}
			break;
		case 104:
			switch (fmt.length) {
				case 1:
				case 2:
					out = 1 + (val.H + 11) % 12;
					outl = fmt.length;
					break;
				default: throw "bad hour format: " + fmt;
			}
			break;
		case 72:
			switch (fmt.length) {
				case 1:
				case 2:
					out = val.H;
					outl = fmt.length;
					break;
				default: throw "bad hour format: " + fmt;
			}
			break;
		case 77:
			switch (fmt.length) {
				case 1:
				case 2:
					out = val.M;
					outl = fmt.length;
					break;
				default: throw "bad minute format: " + fmt;
			}
			break;
		case 115:
			if (fmt != "s" && fmt != "ss" && fmt != ".0" && fmt != ".00" && fmt != ".000") throw "bad second format: " + fmt;
			if (val.u === 0 && (fmt == "s" || fmt == "ss")) return pad0(val.S, fmt.length);
			if (ss0 >= 2) tt = ss0 === 3 ? 1e3 : 100;
			else tt = ss0 === 1 ? 10 : 1;
			ss = Math.round(tt * (val.S + val.u));
			if (ss >= 60 * tt) ss = 0;
			if (fmt === "s") return ss === 0 ? "0" : "" + ss / tt;
			o = pad0(ss, 2 + ss0);
			if (fmt === "ss") return o.substr(0, 2);
			return "." + o.substr(2, fmt.length - 1);
		case 90:
			switch (fmt) {
				case "[h]":
				case "[hh]":
					out = val.D * 24 + val.H;
					break;
				case "[m]":
				case "[mm]":
					out = (val.D * 24 + val.H) * 60 + val.M;
					break;
				case "[s]":
				case "[ss]":
					out = ((val.D * 24 + val.H) * 60 + val.M) * 60 + Math.round(val.S + val.u);
					break;
				default: throw "bad abstime format: " + fmt;
			}
			outl = fmt.length === 3 ? 1 : 2;
			break;
		case 101:
			out = y;
			outl = 1;
	}
	return outl > 0 ? pad0(out, outl) : "";
}
function commaify(s) {
	var w = 3;
	if (s.length <= w) return s;
	var j = s.length % w, o = s.substr(0, j);
	for (; j != s.length; j += w) o += (o.length > 0 ? "," : "") + s.substr(j, w);
	return o;
}
var pct1 = /%/g;
function write_num_pct(type, fmt, val) {
	var sfmt = fmt.replace(pct1, ""), mul = fmt.length - sfmt.length;
	return write_num(type, sfmt, val * Math.pow(10, 2 * mul)) + fill("%", mul);
}
function write_num_cm(type, fmt, val) {
	var idx = fmt.length - 1;
	while (fmt.charCodeAt(idx - 1) === 44) --idx;
	return write_num(type, fmt.substr(0, idx), val / Math.pow(10, 3 * (fmt.length - idx)));
}
function write_num_exp(fmt, val) {
	var o;
	var idx = fmt.indexOf("E") - fmt.indexOf(".") - 1;
	if (fmt.match(/^#+0.0E\+0$/)) {
		if (val == 0) return "0.0E+0";
		else if (val < 0) return "-" + write_num_exp(fmt, -val);
		var period = fmt.indexOf(".");
		if (period === -1) period = fmt.indexOf("E");
		var ee = Math.floor(Math.log(val) * Math.LOG10E) % period;
		if (ee < 0) ee += period;
		o = (val / Math.pow(10, ee)).toPrecision(idx + 1 + (period + ee) % period);
		if (o.indexOf("e") === -1) {
			var fakee = Math.floor(Math.log(val) * Math.LOG10E);
			if (o.indexOf(".") === -1) o = o.charAt(0) + "." + o.substr(1) + "E+" + (fakee - o.length + ee);
			else o += "E+" + (fakee - ee);
			while (o.substr(0, 2) === "0.") {
				o = o.charAt(0) + o.substr(2, period) + "." + o.substr(2 + period);
				o = o.replace(/^0+([1-9])/, "$1").replace(/^0+\./, "0.");
			}
			o = o.replace(/\+-/, "-");
		}
		o = o.replace(/^([+-]?)(\d*)\.(\d*)[Ee]/, function($$, $1, $2, $3) {
			return $1 + $2 + $3.substr(0, (period + ee) % period) + "." + $3.substr(ee) + "E";
		});
	} else o = val.toExponential(idx);
	if (fmt.match(/E\+00$/) && o.match(/e[+-]\d$/)) o = o.substr(0, o.length - 1) + "0" + o.charAt(o.length - 1);
	if (fmt.match(/E\-/) && o.match(/e\+/)) o = o.replace(/e\+/, "e");
	return o.replace("e", "E");
}
var frac1 = /# (\?+)( ?)\/( ?)(\d+)/;
function write_num_f1(r, aval, sign) {
	var den = parseInt(r[4], 10), rr = Math.round(aval * den), base = Math.floor(rr / den);
	var myn = rr - base * den, myd = den;
	return sign + (base === 0 ? "" : "" + base) + " " + (myn === 0 ? fill(" ", r[1].length + 1 + r[4].length) : pad_(myn, r[1].length) + r[2] + "/" + r[3] + pad0(myd, r[4].length));
}
function write_num_f2(r, aval, sign) {
	return sign + (aval === 0 ? "" : "" + aval) + fill(" ", r[1].length + 2 + r[4].length);
}
var dec1 = /^#*0*\.([0#]+)/;
var closeparen = /\).*[0#]/;
var phone = /\(###\) ###\\?-####/;
function hashq(str) {
	var o = "", cc;
	for (var i = 0; i != str.length; ++i) switch (cc = str.charCodeAt(i)) {
		case 35: break;
		case 63:
			o += " ";
			break;
		case 48:
			o += "0";
			break;
		default: o += String.fromCharCode(cc);
	}
	return o;
}
function rnd(val, d) {
	var dd = Math.pow(10, d);
	return "" + Math.round(val * dd) / dd;
}
function dec(val, d) {
	var _frac = val - Math.floor(val), dd = Math.pow(10, d);
	if (d < ("" + Math.round(_frac * dd)).length) return 0;
	return Math.round(_frac * dd);
}
function carry(val, d) {
	if (d < ("" + Math.round((val - Math.floor(val)) * Math.pow(10, d))).length) return 1;
	return 0;
}
function flr(val) {
	if (val < 0x7fffffff && val > -0x80000000) return "" + (val >= 0 ? val | 0 : val - 1 | 0);
	return "" + Math.floor(val);
}
function write_num_flt(type, fmt, val) {
	if (type.charCodeAt(0) === 40 && !fmt.match(closeparen)) {
		var ffmt = fmt.replace(/\( */, "").replace(/ \)/, "").replace(/\)/, "");
		if (val >= 0) return write_num_flt("n", ffmt, val);
		return "(" + write_num_flt("n", ffmt, -val) + ")";
	}
	if (fmt.charCodeAt(fmt.length - 1) === 44) return write_num_cm(type, fmt, val);
	if (fmt.indexOf("%") !== -1) return write_num_pct(type, fmt, val);
	if (fmt.indexOf("E") !== -1) return write_num_exp(fmt, val);
	if (fmt.charCodeAt(0) === 36) return "$" + write_num_flt(type, fmt.substr(fmt.charAt(1) == " " ? 2 : 1), val);
	var o;
	var r, ri, ff, aval = Math.abs(val), sign = val < 0 ? "-" : "";
	if (fmt.match(/^00+$/)) return sign + pad0r(aval, fmt.length);
	if (fmt.match(/^[#?]+$/)) {
		o = pad0r(val, 0);
		if (o === "0") o = "";
		return o.length > fmt.length ? o : hashq(fmt.substr(0, fmt.length - o.length)) + o;
	}
	if (r = fmt.match(frac1)) return write_num_f1(r, aval, sign);
	if (fmt.match(/^#+0+$/)) return sign + pad0r(aval, fmt.length - fmt.indexOf("0"));
	if (r = fmt.match(dec1)) {
		o = rnd(val, r[1].length).replace(/^([^\.]+)$/, "$1." + hashq(r[1])).replace(/\.$/, "." + hashq(r[1])).replace(/\.(\d*)$/, function($$, $1) {
			return "." + $1 + fill("0", hashq(r[1]).length - $1.length);
		});
		return fmt.indexOf("0.") !== -1 ? o : o.replace(/^0\./, ".");
	}
	fmt = fmt.replace(/^#+([0.])/, "$1");
	if (r = fmt.match(/^(0*)\.(#*)$/)) return sign + rnd(aval, r[2].length).replace(/\.(\d*[1-9])0*$/, ".$1").replace(/^(-?\d*)$/, "$1.").replace(/^0\./, r[1].length ? "0." : ".");
	if (r = fmt.match(/^#{1,3},##0(\.?)$/)) return sign + commaify(pad0r(aval, 0));
	if (r = fmt.match(/^#,##0\.([#0]*0)$/)) return val < 0 ? "-" + write_num_flt(type, fmt, -val) : commaify("" + (Math.floor(val) + carry(val, r[1].length))) + "." + pad0(dec(val, r[1].length), r[1].length);
	if (r = fmt.match(/^#,#*,#0/)) return write_num_flt(type, fmt.replace(/^#,#*,/, ""), val);
	if (r = fmt.match(/^([0#]+)(\\?-([0#]+))+$/)) {
		o = _strrev(write_num_flt(type, fmt.replace(/[\\-]/g, ""), val));
		ri = 0;
		return _strrev(_strrev(fmt.replace(/\\/g, "")).replace(/[0#]/g, function(x) {
			return ri < o.length ? o.charAt(ri++) : x === "0" ? "0" : "";
		}));
	}
	if (fmt.match(phone)) {
		o = write_num_flt(type, "##########", val);
		return "(" + o.substr(0, 3) + ") " + o.substr(3, 3) + "-" + o.substr(6);
	}
	var oa = "";
	if (r = fmt.match(/^([#0?]+)( ?)\/( ?)([#0?]+)/)) {
		ri = Math.min(r[4].length, 7);
		ff = SSF_frac(aval, Math.pow(10, ri) - 1, false);
		o = "" + sign;
		oa = write_num("n", r[1], ff[1]);
		if (oa.charAt(oa.length - 1) == " ") oa = oa.substr(0, oa.length - 1) + "0";
		o += oa + r[2] + "/" + r[3];
		oa = rpad_(ff[2], ri);
		if (oa.length < r[4].length) oa = hashq(r[4].substr(r[4].length - oa.length)) + oa;
		o += oa;
		return o;
	}
	if (r = fmt.match(/^# ([#0?]+)( ?)\/( ?)([#0?]+)/)) {
		ri = Math.min(Math.max(r[1].length, r[4].length), 7);
		ff = SSF_frac(aval, Math.pow(10, ri) - 1, true);
		return sign + (ff[0] || (ff[1] ? "" : "0")) + " " + (ff[1] ? pad_(ff[1], ri) + r[2] + "/" + r[3] + rpad_(ff[2], ri) : fill(" ", 2 * ri + 1 + r[2].length + r[3].length));
	}
	if (r = fmt.match(/^[#0?]+$/)) {
		o = pad0r(val, 0);
		if (fmt.length <= o.length) return o;
		return hashq(fmt.substr(0, fmt.length - o.length)) + o;
	}
	if (r = fmt.match(/^([#0?]+)\.([#0]+)$/)) {
		o = "" + val.toFixed(Math.min(r[2].length, 10)).replace(/([^0])0+$/, "$1");
		ri = o.indexOf(".");
		var lres = fmt.indexOf(".") - ri, rres = fmt.length - o.length - lres;
		return hashq(fmt.substr(0, lres) + o + fmt.substr(fmt.length - rres));
	}
	if (r = fmt.match(/^00,000\.([#0]*0)$/)) {
		ri = dec(val, r[1].length);
		return val < 0 ? "-" + write_num_flt(type, fmt, -val) : commaify(flr(val)).replace(/^\d,\d{3}$/, "0$&").replace(/^\d*$/, function($$) {
			return "00," + ($$.length < 3 ? pad0(0, 3 - $$.length) : "") + $$;
		}) + "." + pad0(ri, r[1].length);
	}
	switch (fmt) {
		case "###,##0.00": return write_num_flt(type, "#,##0.00", val);
		case "###,###":
		case "##,###":
		case "#,###":
			var x = commaify(pad0r(aval, 0));
			return x !== "0" ? sign + x : "";
		case "###,###.00": return write_num_flt(type, "###,##0.00", val).replace(/^0\./, ".");
		case "#,###.00": return write_num_flt(type, "#,##0.00", val).replace(/^0\./, ".");
	}
	throw new Error("unsupported format |" + fmt + "|");
}
function write_num_cm2(type, fmt, val) {
	var idx = fmt.length - 1;
	while (fmt.charCodeAt(idx - 1) === 44) --idx;
	return write_num(type, fmt.substr(0, idx), val / Math.pow(10, 3 * (fmt.length - idx)));
}
function write_num_pct2(type, fmt, val) {
	var sfmt = fmt.replace(pct1, ""), mul = fmt.length - sfmt.length;
	return write_num(type, sfmt, val * Math.pow(10, 2 * mul)) + fill("%", mul);
}
function write_num_exp2(fmt, val) {
	var o;
	var idx = fmt.indexOf("E") - fmt.indexOf(".") - 1;
	if (fmt.match(/^#+0.0E\+0$/)) {
		if (val == 0) return "0.0E+0";
		else if (val < 0) return "-" + write_num_exp2(fmt, -val);
		var period = fmt.indexOf(".");
		if (period === -1) period = fmt.indexOf("E");
		var ee = Math.floor(Math.log(val) * Math.LOG10E) % period;
		if (ee < 0) ee += period;
		o = (val / Math.pow(10, ee)).toPrecision(idx + 1 + (period + ee) % period);
		if (!o.match(/[Ee]/)) {
			var fakee = Math.floor(Math.log(val) * Math.LOG10E);
			if (o.indexOf(".") === -1) o = o.charAt(0) + "." + o.substr(1) + "E+" + (fakee - o.length + ee);
			else o += "E+" + (fakee - ee);
			o = o.replace(/\+-/, "-");
		}
		o = o.replace(/^([+-]?)(\d*)\.(\d*)[Ee]/, function($$, $1, $2, $3) {
			return $1 + $2 + $3.substr(0, (period + ee) % period) + "." + $3.substr(ee) + "E";
		});
	} else o = val.toExponential(idx);
	if (fmt.match(/E\+00$/) && o.match(/e[+-]\d$/)) o = o.substr(0, o.length - 1) + "0" + o.charAt(o.length - 1);
	if (fmt.match(/E\-/) && o.match(/e\+/)) o = o.replace(/e\+/, "e");
	return o.replace("e", "E");
}
function write_num_int(type, fmt, val) {
	if (type.charCodeAt(0) === 40 && !fmt.match(closeparen)) {
		var ffmt = fmt.replace(/\( */, "").replace(/ \)/, "").replace(/\)/, "");
		if (val >= 0) return write_num_int("n", ffmt, val);
		return "(" + write_num_int("n", ffmt, -val) + ")";
	}
	if (fmt.charCodeAt(fmt.length - 1) === 44) return write_num_cm2(type, fmt, val);
	if (fmt.indexOf("%") !== -1) return write_num_pct2(type, fmt, val);
	if (fmt.indexOf("E") !== -1) return write_num_exp2(fmt, val);
	if (fmt.charCodeAt(0) === 36) return "$" + write_num_int(type, fmt.substr(fmt.charAt(1) == " " ? 2 : 1), val);
	var o;
	var r, ri, ff, aval = Math.abs(val), sign = val < 0 ? "-" : "";
	if (fmt.match(/^00+$/)) return sign + pad0(aval, fmt.length);
	if (fmt.match(/^[#?]+$/)) {
		o = "" + val;
		if (val === 0) o = "";
		return o.length > fmt.length ? o : hashq(fmt.substr(0, fmt.length - o.length)) + o;
	}
	if (r = fmt.match(frac1)) return write_num_f2(r, aval, sign);
	if (fmt.match(/^#+0+$/)) return sign + pad0(aval, fmt.length - fmt.indexOf("0"));
	if (r = fmt.match(dec1)) {
		o = ("" + val).replace(/^([^\.]+)$/, "$1." + hashq(r[1])).replace(/\.$/, "." + hashq(r[1]));
		o = o.replace(/\.(\d*)$/, function($$, $1) {
			return "." + $1 + fill("0", hashq(r[1]).length - $1.length);
		});
		return fmt.indexOf("0.") !== -1 ? o : o.replace(/^0\./, ".");
	}
	fmt = fmt.replace(/^#+([0.])/, "$1");
	if (r = fmt.match(/^(0*)\.(#*)$/)) return sign + ("" + aval).replace(/\.(\d*[1-9])0*$/, ".$1").replace(/^(-?\d*)$/, "$1.").replace(/^0\./, r[1].length ? "0." : ".");
	if (r = fmt.match(/^#{1,3},##0(\.?)$/)) return sign + commaify("" + aval);
	if (r = fmt.match(/^#,##0\.([#0]*0)$/)) return val < 0 ? "-" + write_num_int(type, fmt, -val) : commaify("" + val) + "." + fill("0", r[1].length);
	if (r = fmt.match(/^#,#*,#0/)) return write_num_int(type, fmt.replace(/^#,#*,/, ""), val);
	if (r = fmt.match(/^([0#]+)(\\?-([0#]+))+$/)) {
		o = _strrev(write_num_int(type, fmt.replace(/[\\-]/g, ""), val));
		ri = 0;
		return _strrev(_strrev(fmt.replace(/\\/g, "")).replace(/[0#]/g, function(x) {
			return ri < o.length ? o.charAt(ri++) : x === "0" ? "0" : "";
		}));
	}
	if (fmt.match(phone)) {
		o = write_num_int(type, "##########", val);
		return "(" + o.substr(0, 3) + ") " + o.substr(3, 3) + "-" + o.substr(6);
	}
	var oa = "";
	if (r = fmt.match(/^([#0?]+)( ?)\/( ?)([#0?]+)/)) {
		ri = Math.min(r[4].length, 7);
		ff = SSF_frac(aval, Math.pow(10, ri) - 1, false);
		o = "" + sign;
		oa = write_num("n", r[1], ff[1]);
		if (oa.charAt(oa.length - 1) == " ") oa = oa.substr(0, oa.length - 1) + "0";
		o += oa + r[2] + "/" + r[3];
		oa = rpad_(ff[2], ri);
		if (oa.length < r[4].length) oa = hashq(r[4].substr(r[4].length - oa.length)) + oa;
		o += oa;
		return o;
	}
	if (r = fmt.match(/^# ([#0?]+)( ?)\/( ?)([#0?]+)/)) {
		ri = Math.min(Math.max(r[1].length, r[4].length), 7);
		ff = SSF_frac(aval, Math.pow(10, ri) - 1, true);
		return sign + (ff[0] || (ff[1] ? "" : "0")) + " " + (ff[1] ? pad_(ff[1], ri) + r[2] + "/" + r[3] + rpad_(ff[2], ri) : fill(" ", 2 * ri + 1 + r[2].length + r[3].length));
	}
	if (r = fmt.match(/^[#0?]+$/)) {
		o = "" + val;
		if (fmt.length <= o.length) return o;
		return hashq(fmt.substr(0, fmt.length - o.length)) + o;
	}
	if (r = fmt.match(/^([#0]+)\.([#0]+)$/)) {
		o = "" + val.toFixed(Math.min(r[2].length, 10)).replace(/([^0])0+$/, "$1");
		ri = o.indexOf(".");
		var lres = fmt.indexOf(".") - ri, rres = fmt.length - o.length - lres;
		return hashq(fmt.substr(0, lres) + o + fmt.substr(fmt.length - rres));
	}
	if (r = fmt.match(/^00,000\.([#0]*0)$/)) return val < 0 ? "-" + write_num_int(type, fmt, -val) : commaify("" + val).replace(/^\d,\d{3}$/, "0$&").replace(/^\d*$/, function($$) {
		return "00," + ($$.length < 3 ? pad0(0, 3 - $$.length) : "") + $$;
	}) + "." + pad0(0, r[1].length);
	switch (fmt) {
		case "###,###":
		case "##,###":
		case "#,###":
			var x = commaify("" + aval);
			return x !== "0" ? sign + x : "";
		default: if (fmt.match(/\.[0#?]*$/)) return write_num_int(type, fmt.slice(0, fmt.lastIndexOf(".")), val) + hashq(fmt.slice(fmt.lastIndexOf(".")));
	}
	throw new Error("unsupported format |" + fmt + "|");
}
function write_num(type, fmt, val) {
	return (val | 0) === val ? write_num_int(type, fmt, val) : write_num_flt(type, fmt, val);
}
function SSF_split_fmt(fmt) {
	var out = [];
	var in_str = false;
	for (var i = 0, j = 0; i < fmt.length; ++i) switch (fmt.charCodeAt(i)) {
		case 34:
			in_str = !in_str;
			break;
		case 95:
		case 42:
		case 92:
			++i;
			break;
		case 59:
			out[out.length] = fmt.substr(j, i - j);
			j = i + 1;
	}
	out[out.length] = fmt.substr(j);
	if (in_str === true) throw new Error("Format |" + fmt + "| unterminated string ");
	return out;
}
var SSF_abstime = /\[[HhMmSs\u0E0A\u0E19\u0E17]*\]/;
function fmt_is_date(fmt) {
	var i = 0, c = "", o = "";
	while (i < fmt.length) switch (c = fmt.charAt(i)) {
		case "G":
			if (SSF_isgeneral(fmt, i)) i += 6;
			i++;
			break;
		case "\"":
			for (; fmt.charCodeAt(++i) !== 34 && i < fmt.length;);
			++i;
			break;
		case "\\":
			i += 2;
			break;
		case "_":
			i += 2;
			break;
		case "@":
			++i;
			break;
		case "B":
		case "b": if (fmt.charAt(i + 1) === "1" || fmt.charAt(i + 1) === "2") return true;
		case "M":
		case "D":
		case "Y":
		case "H":
		case "S":
		case "E":
		case "m":
		case "d":
		case "y":
		case "h":
		case "s":
		case "e":
		case "g": return true;
		case "A":
		case "a":
		case "上":
			if (fmt.substr(i, 3).toUpperCase() === "A/P") return true;
			if (fmt.substr(i, 5).toUpperCase() === "AM/PM") return true;
			if (fmt.substr(i, 5).toUpperCase() === "上午/下午") return true;
			++i;
			break;
		case "[":
			o = c;
			while (fmt.charAt(i++) !== "]" && i < fmt.length) o += fmt.charAt(i);
			if (o.match(SSF_abstime)) return true;
			break;
		case ".":
		case "0":
		case "#":
			while (i < fmt.length && ("0#?.,E+-%".indexOf(c = fmt.charAt(++i)) > -1 || c == "\\" && fmt.charAt(i + 1) == "-" && "0#".indexOf(fmt.charAt(i + 2)) > -1));
			break;
		case "?":
			while (fmt.charAt(++i) === c);
			break;
		case "*":
			++i;
			if (fmt.charAt(i) == " " || fmt.charAt(i) == "*") ++i;
			break;
		case "(":
		case ")":
			++i;
			break;
		case "1":
		case "2":
		case "3":
		case "4":
		case "5":
		case "6":
		case "7":
		case "8":
		case "9":
			while (i < fmt.length && "0123456789".indexOf(fmt.charAt(++i)) > -1);
			break;
		case " ":
			++i;
			break;
		default: ++i;
	}
	return false;
}
function eval_fmt(fmt, v, opts, flen) {
	var out = [], o = "", i = 0, c = "", lst = "t", dt, j, cc;
	var hr = "H";
	while (i < fmt.length) switch (c = fmt.charAt(i)) {
		case "G":
			if (!SSF_isgeneral(fmt, i)) throw new Error("unrecognized character " + c + " in " + fmt);
			out[out.length] = {
				t: "G",
				v: "General"
			};
			i += 7;
			break;
		case "\"":
			for (o = ""; (cc = fmt.charCodeAt(++i)) !== 34 && i < fmt.length;) o += String.fromCharCode(cc);
			out[out.length] = {
				t: "t",
				v: o
			};
			++i;
			break;
		case "\\":
			var w = fmt.charAt(++i), t = w === "(" || w === ")" ? w : "t";
			out[out.length] = {
				t,
				v: w
			};
			++i;
			break;
		case "_":
			out[out.length] = {
				t: "t",
				v: " "
			};
			i += 2;
			break;
		case "@":
			out[out.length] = {
				t: "T",
				v
			};
			++i;
			break;
		case "B":
		case "b": if (fmt.charAt(i + 1) === "1" || fmt.charAt(i + 1) === "2") {
			if (dt == null) {
				dt = SSF_parse_date_code(v, opts, fmt.charAt(i + 1) === "2");
				if (dt == null) return "";
			}
			out[out.length] = {
				t: "X",
				v: fmt.substr(i, 2)
			};
			lst = c;
			i += 2;
			break;
		}
		case "M":
		case "D":
		case "Y":
		case "H":
		case "S":
		case "E": c = c.toLowerCase();
		case "m":
		case "d":
		case "y":
		case "h":
		case "s":
		case "e":
		case "g":
			if (v < 0) return "";
			if (dt == null) {
				dt = SSF_parse_date_code(v, opts);
				if (dt == null) return "";
			}
			o = c;
			while (++i < fmt.length && fmt.charAt(i).toLowerCase() === c) o += c;
			if (c === "m" && lst.toLowerCase() === "h") c = "M";
			if (c === "h") c = hr;
			out[out.length] = {
				t: c,
				v: o
			};
			lst = c;
			break;
		case "A":
		case "a":
		case "上":
			var q = {
				t: c,
				v: c
			};
			if (dt == null) dt = SSF_parse_date_code(v, opts);
			if (fmt.substr(i, 3).toUpperCase() === "A/P") {
				if (dt != null) q.v = dt.H >= 12 ? "P" : "A";
				q.t = "T";
				hr = "h";
				i += 3;
			} else if (fmt.substr(i, 5).toUpperCase() === "AM/PM") {
				if (dt != null) q.v = dt.H >= 12 ? "PM" : "AM";
				q.t = "T";
				i += 5;
				hr = "h";
			} else if (fmt.substr(i, 5).toUpperCase() === "上午/下午") {
				if (dt != null) q.v = dt.H >= 12 ? "下午" : "上午";
				q.t = "T";
				i += 5;
				hr = "h";
			} else {
				q.t = "t";
				++i;
			}
			if (dt == null && q.t === "T") return "";
			out[out.length] = q;
			lst = c;
			break;
		case "[":
			o = c;
			while (fmt.charAt(i++) !== "]" && i < fmt.length) o += fmt.charAt(i);
			if (o.slice(-1) !== "]") throw "unterminated \"[\" block: |" + o + "|";
			if (o.match(SSF_abstime)) {
				if (dt == null) {
					dt = SSF_parse_date_code(v, opts);
					if (dt == null) return "";
				}
				out[out.length] = {
					t: "Z",
					v: o.toLowerCase()
				};
				lst = o.charAt(1);
			} else if (o.indexOf("$") > -1) {
				o = (o.match(/\$([^-\[\]]*)/) || [])[1] || "$";
				if (!fmt_is_date(fmt)) out[out.length] = {
					t: "t",
					v: o
				};
			}
			break;
		case ".": if (dt != null) {
			o = c;
			while (++i < fmt.length && (c = fmt.charAt(i)) === "0") o += c;
			out[out.length] = {
				t: "s",
				v: o
			};
			break;
		}
		case "0":
		case "#":
			o = c;
			while (++i < fmt.length && "0#?.,E+-%".indexOf(c = fmt.charAt(i)) > -1) o += c;
			out[out.length] = {
				t: "n",
				v: o
			};
			break;
		case "?":
			o = c;
			while (fmt.charAt(++i) === c) o += c;
			out[out.length] = {
				t: c,
				v: o
			};
			lst = c;
			break;
		case "*":
			++i;
			if (fmt.charAt(i) == " " || fmt.charAt(i) == "*") ++i;
			break;
		case "(":
		case ")":
			out[out.length] = {
				t: flen === 1 ? "t" : c,
				v: c
			};
			++i;
			break;
		case "1":
		case "2":
		case "3":
		case "4":
		case "5":
		case "6":
		case "7":
		case "8":
		case "9":
			o = c;
			while (i < fmt.length && "0123456789".indexOf(fmt.charAt(++i)) > -1) o += fmt.charAt(i);
			out[out.length] = {
				t: "D",
				v: o
			};
			break;
		case " ":
			out[out.length] = {
				t: c,
				v: c
			};
			++i;
			break;
		case "$":
			out[out.length] = {
				t: "t",
				v: "$"
			};
			++i;
			break;
		default:
			if (",$-+/():!^&'~{}<>=€acfijklopqrtuvwxzP".indexOf(c) === -1) throw new Error("unrecognized character " + c + " in " + fmt);
			out[out.length] = {
				t: "t",
				v: c
			};
			++i;
	}
	var bt = 0, ss0 = 0, ssm;
	for (i = out.length - 1, lst = "t"; i >= 0; --i) switch (out[i].t) {
		case "h":
		case "H":
			out[i].t = hr;
			lst = "h";
			if (bt < 1) bt = 1;
			break;
		case "s":
			if (ssm = out[i].v.match(/\.0+$/)) ss0 = Math.max(ss0, ssm[0].length - 1);
			if (bt < 3) bt = 3;
		case "d":
		case "y":
		case "M":
		case "e":
			lst = out[i].t;
			break;
		case "m":
			if (lst === "s") {
				out[i].t = "M";
				if (bt < 2) bt = 2;
			}
			break;
		case "X": break;
		case "Z":
			if (bt < 1 && out[i].v.match(/[Hh]/)) bt = 1;
			if (bt < 2 && out[i].v.match(/[Mm]/)) bt = 2;
			if (bt < 3 && out[i].v.match(/[Ss]/)) bt = 3;
	}
	switch (bt) {
		case 0: break;
		case 1:
			if (dt.u >= .5) {
				dt.u = 0;
				++dt.S;
			}
			if (dt.S >= 60) {
				dt.S = 0;
				++dt.M;
			}
			if (dt.M >= 60) {
				dt.M = 0;
				++dt.H;
			}
			break;
		case 2:
			if (dt.u >= .5) {
				dt.u = 0;
				++dt.S;
			}
			if (dt.S >= 60) {
				dt.S = 0;
				++dt.M;
			}
	}
	var nstr = "", jj;
	for (i = 0; i < out.length; ++i) switch (out[i].t) {
		case "t":
		case "T":
		case " ":
		case "D": break;
		case "X":
			out[i].v = "";
			out[i].t = ";";
			break;
		case "d":
		case "m":
		case "y":
		case "h":
		case "H":
		case "M":
		case "s":
		case "e":
		case "b":
		case "Z":
			out[i].v = SSF_write_date(out[i].t.charCodeAt(0), out[i].v, dt, ss0);
			out[i].t = "t";
			break;
		case "n":
		case "?":
			jj = i + 1;
			while (out[jj] != null && ((c = out[jj].t) === "?" || c === "D" || (c === " " || c === "t") && out[jj + 1] != null && (out[jj + 1].t === "?" || out[jj + 1].t === "t" && out[jj + 1].v === "/") || out[i].t === "(" && (c === " " || c === "n" || c === ")") || c === "t" && (out[jj].v === "/" || out[jj].v === " " && out[jj + 1] != null && out[jj + 1].t == "?"))) {
				out[i].v += out[jj].v;
				out[jj] = {
					v: "",
					t: ";"
				};
				++jj;
			}
			nstr += out[i].v;
			i = jj - 1;
			break;
		case "G":
			out[i].t = "t";
			out[i].v = SSF_general(v, opts);
	}
	var vv = "", myv, ostr;
	if (nstr.length > 0) {
		if (nstr.charCodeAt(0) == 40) {
			myv = v < 0 && nstr.charCodeAt(0) === 45 ? -v : v;
			ostr = write_num("n", nstr, myv);
		} else {
			myv = v < 0 && flen > 1 ? -v : v;
			ostr = write_num("n", nstr, myv);
			if (myv < 0 && out[0] && out[0].t == "t") {
				ostr = ostr.substr(1);
				out[0].v = "-" + out[0].v;
			}
		}
		jj = ostr.length - 1;
		var decpt = out.length;
		for (i = 0; i < out.length; ++i) if (out[i] != null && out[i].t != "t" && out[i].v.indexOf(".") > -1) {
			decpt = i;
			break;
		}
		var lasti = out.length;
		if (decpt === out.length && ostr.indexOf("E") === -1) {
			for (i = out.length - 1; i >= 0; --i) {
				if (out[i] == null || "n?".indexOf(out[i].t) === -1) continue;
				if (jj >= out[i].v.length - 1) {
					jj -= out[i].v.length;
					out[i].v = ostr.substr(jj + 1, out[i].v.length);
				} else if (jj < 0) out[i].v = "";
				else {
					out[i].v = ostr.substr(0, jj + 1);
					jj = -1;
				}
				out[i].t = "t";
				lasti = i;
			}
			if (jj >= 0 && lasti < out.length) out[lasti].v = ostr.substr(0, jj + 1) + out[lasti].v;
		} else if (decpt !== out.length && ostr.indexOf("E") === -1) {
			jj = ostr.indexOf(".") - 1;
			for (i = decpt; i >= 0; --i) {
				if (out[i] == null || "n?".indexOf(out[i].t) === -1) continue;
				j = out[i].v.indexOf(".") > -1 && i === decpt ? out[i].v.indexOf(".") - 1 : out[i].v.length - 1;
				vv = out[i].v.substr(j + 1);
				for (; j >= 0; --j) if (jj >= 0 && (out[i].v.charAt(j) === "0" || out[i].v.charAt(j) === "#")) vv = ostr.charAt(jj--) + vv;
				out[i].v = vv;
				out[i].t = "t";
				lasti = i;
			}
			if (jj >= 0 && lasti < out.length) out[lasti].v = ostr.substr(0, jj + 1) + out[lasti].v;
			jj = ostr.indexOf(".") + 1;
			for (i = decpt; i < out.length; ++i) {
				if (out[i] == null || "n?(".indexOf(out[i].t) === -1 && i !== decpt) continue;
				j = out[i].v.indexOf(".") > -1 && i === decpt ? out[i].v.indexOf(".") + 1 : 0;
				vv = out[i].v.substr(0, j);
				for (; j < out[i].v.length; ++j) if (jj < ostr.length) vv += ostr.charAt(jj++);
				out[i].v = vv;
				out[i].t = "t";
				lasti = i;
			}
		}
	}
	for (i = 0; i < out.length; ++i) if (out[i] != null && "n?".indexOf(out[i].t) > -1) {
		myv = flen > 1 && v < 0 && i > 0 && out[i - 1].v === "-" ? -v : v;
		out[i].v = write_num(out[i].t, out[i].v, myv);
		out[i].t = "t";
	}
	var retval = "";
	for (i = 0; i !== out.length; ++i) if (out[i] != null) retval += out[i].v;
	return retval;
}
var cfregex2 = /\[(=|>[=]?|<[>=]?)(-?\d+(?:\.\d*)?)\]/;
function chkcond(v, rr) {
	if (rr == null) return false;
	var thresh = parseFloat(rr[2]);
	switch (rr[1]) {
		case "=":
			if (v == thresh) return true;
			break;
		case ">":
			if (v > thresh) return true;
			break;
		case "<":
			if (v < thresh) return true;
			break;
		case "<>":
			if (v != thresh) return true;
			break;
		case ">=":
			if (v >= thresh) return true;
			break;
		case "<=": if (v <= thresh) return true;
	}
	return false;
}
function choose_fmt(f, v) {
	var fmt = SSF_split_fmt(f);
	var l = fmt.length, lat = fmt[l - 1].indexOf("@");
	if (l < 4 && lat > -1) --l;
	if (fmt.length > 4) throw new Error("cannot find right format for |" + fmt.join("|") + "|");
	if (typeof v !== "number") return [4, fmt.length === 4 || lat > -1 ? fmt[fmt.length - 1] : "@"];
	switch (fmt.length) {
		case 1:
			fmt = lat > -1 ? [
				"General",
				"General",
				"General",
				fmt[0]
			] : [
				fmt[0],
				fmt[0],
				fmt[0],
				"@"
			];
			break;
		case 2:
			fmt = lat > -1 ? [
				fmt[0],
				fmt[0],
				fmt[0],
				fmt[1]
			] : [
				fmt[0],
				fmt[1],
				fmt[0],
				"@"
			];
			break;
		case 3: fmt = lat > -1 ? [
			fmt[0],
			fmt[1],
			fmt[0],
			fmt[2]
		] : [
			fmt[0],
			fmt[1],
			fmt[2],
			"@"
		];
	}
	var ff = v > 0 ? fmt[0] : v < 0 ? fmt[1] : fmt[2];
	if (fmt[0].indexOf("[") === -1 && fmt[1].indexOf("[") === -1) return [l, ff];
	if (fmt[0].match(/\[[=<>]/) != null || fmt[1].match(/\[[=<>]/) != null) {
		var m1 = fmt[0].match(cfregex2);
		var m2 = fmt[1].match(cfregex2);
		return chkcond(v, m1) ? [l, fmt[0]] : chkcond(v, m2) ? [l, fmt[1]] : [l, fmt[m1 != null && m2 != null ? 2 : 1]];
	}
	return [l, ff];
}
function SSF_format(fmt, v, o) {
	if (o == null) o = {};
	var sfmt = "";
	switch (typeof fmt) {
		case "string":
			if (fmt == "m/d/yy" && o.dateNF) sfmt = o.dateNF;
			else sfmt = fmt;
			break;
		case "number":
			if (fmt == 14 && o.dateNF) sfmt = o.dateNF;
			else sfmt = (o.table != null ? o.table : table_fmt)[fmt];
			if (sfmt == null) sfmt = o.table && o.table[SSF_default_map[fmt]] || table_fmt[SSF_default_map[fmt]];
			if (sfmt == null) sfmt = SSF_default_str[fmt] || "General";
	}
	if (SSF_isgeneral(sfmt, 0)) return SSF_general(v, o);
	if (v instanceof Date) v = datenum_local(v, o.date1904);
	var f = choose_fmt(sfmt, v);
	if (SSF_isgeneral(f[1])) return SSF_general(v, o);
	if (v === true) v = "TRUE";
	else if (v === false) v = "FALSE";
	else if (v === "" || v == null) return "";
	return eval_fmt(f[1], v, o, f[0]);
}
function SSF_load(fmt, idx) {
	if (typeof idx != "number") {
		idx = +idx || -1;
		for (var i = 0; i < 392; ++i) {
			if (table_fmt[i] == void 0) {
				if (idx < 0) idx = i;
				continue;
			}
			if (table_fmt[i] == fmt) {
				idx = i;
				break;
			}
		}
		if (idx < 0) idx = 391;
	}
	table_fmt[idx] = fmt;
	return idx;
}
function make_ssf() {
	table_fmt = SSF_init_table();
}
var SSFImplicit = {
	"5": "\"$\"#,##0_);\\(\"$\"#,##0\\)",
	"6": "\"$\"#,##0_);[Red]\\(\"$\"#,##0\\)",
	"7": "\"$\"#,##0.00_);\\(\"$\"#,##0.00\\)",
	"8": "\"$\"#,##0.00_);[Red]\\(\"$\"#,##0.00\\)",
	"23": "General",
	"24": "General",
	"25": "General",
	"26": "General",
	"27": "m/d/yy",
	"28": "m/d/yy",
	"29": "m/d/yy",
	"30": "m/d/yy",
	"31": "m/d/yy",
	"32": "h:mm:ss",
	"33": "h:mm:ss",
	"34": "h:mm:ss",
	"35": "h:mm:ss",
	"36": "m/d/yy",
	"41": "_(* #,##0_);_(* (#,##0);_(* \"-\"_);_(@_)",
	"42": "_(\"$\"* #,##0_);_(\"$\"* (#,##0);_(\"$\"* \"-\"_);_(@_)",
	"43": "_(* #,##0.00_);_(* (#,##0.00);_(* \"-\"??_);_(@_)",
	"44": "_(\"$\"* #,##0.00_);_(\"$\"* (#,##0.00);_(\"$\"* \"-\"??_);_(@_)",
	"50": "m/d/yy",
	"51": "m/d/yy",
	"52": "m/d/yy",
	"53": "m/d/yy",
	"54": "m/d/yy",
	"55": "m/d/yy",
	"56": "m/d/yy",
	"57": "m/d/yy",
	"58": "m/d/yy",
	"59": "0",
	"60": "0.00",
	"61": "#,##0",
	"62": "#,##0.00",
	"63": "\"$\"#,##0_);\\(\"$\"#,##0\\)",
	"64": "\"$\"#,##0_);[Red]\\(\"$\"#,##0\\)",
	"65": "\"$\"#,##0.00_);\\(\"$\"#,##0.00\\)",
	"66": "\"$\"#,##0.00_);[Red]\\(\"$\"#,##0.00\\)",
	"67": "0%",
	"68": "0.00%",
	"69": "# ?/?",
	"70": "# ??/??",
	"71": "m/d/yy",
	"72": "m/d/yy",
	"73": "d-mmm-yy",
	"74": "d-mmm",
	"75": "mmm-yy",
	"76": "h:mm",
	"77": "h:mm:ss",
	"78": "m/d/yy h:mm",
	"79": "mm:ss",
	"80": "[h]:mm:ss",
	"81": "mmss.0"
};
var dateNFregex = /[dD]+|[mM]+|[yYeE]+|[Hh]+|[Ss]+/g;
function dateNF_regex(dateNF) {
	var fmt = typeof dateNF == "number" ? table_fmt[dateNF] : dateNF;
	fmt = fmt.replace(dateNFregex, "(\\d+)");
	return new RegExp("^" + fmt + "$");
}
function dateNF_fix(str, dateNF, match) {
	var Y = -1, m = -1, d = -1, H = -1, M = -1, S = -1;
	(dateNF.match(dateNFregex) || []).forEach(function(n, i) {
		var v = parseInt(match[i + 1], 10);
		switch (n.toLowerCase().charAt(0)) {
			case "y":
				Y = v;
				break;
			case "d":
				d = v;
				break;
			case "h":
				H = v;
				break;
			case "s":
				S = v;
				break;
			case "m": if (H >= 0) M = v;
			else m = v;
		}
	});
	if (S >= 0 && M == -1 && m >= 0) {
		M = m;
		m = -1;
	}
	var datestr = ("" + (Y >= 0 ? Y : (/* @__PURE__ */ new Date()).getFullYear())).slice(-4) + "-" + ("00" + (m >= 1 ? m : 1)).slice(-2) + "-" + ("00" + (d >= 1 ? d : 1)).slice(-2);
	if (datestr.length == 7) datestr = "0" + datestr;
	if (datestr.length == 8) datestr = "20" + datestr;
	var timestr = ("00" + (H >= 0 ? H : 0)).slice(-2) + ":" + ("00" + (M >= 0 ? M : 0)).slice(-2) + ":" + ("00" + (S >= 0 ? S : 0)).slice(-2);
	if (H == -1 && M == -1 && S == -1) return datestr;
	if (Y == -1 && m == -1 && d == -1) return timestr;
	return datestr + "T" + timestr;
}
var CRC32 = /*#__PURE__*/ (function() {
	var CRC32 = {};
	CRC32.version = "1.2.0";
	function signed_crc_table() {
		var c = 0, table = new Array(256);
		for (var n = 0; n != 256; ++n) {
			c = n;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			c = c & 1 ? -306674912 ^ c >>> 1 : c >>> 1;
			table[n] = c;
		}
		return typeof Int32Array !== "undefined" ? new Int32Array(table) : table;
	}
	var T0 = signed_crc_table();
	function slice_by_16_tables(T) {
		var c = 0, v = 0, n = 0, table = typeof Int32Array !== "undefined" ? /* @__PURE__ */ new Int32Array(4096) : new Array(4096);
		for (n = 0; n != 256; ++n) table[n] = T[n];
		for (n = 0; n != 256; ++n) {
			v = T[n];
			for (c = 256 + n; c < 4096; c += 256) v = table[c] = v >>> 8 ^ T[v & 255];
		}
		var out = [];
		for (n = 1; n != 16; ++n) out[n - 1] = typeof Int32Array !== "undefined" ? table.subarray(n * 256, n * 256 + 256) : table.slice(n * 256, n * 256 + 256);
		return out;
	}
	var TT = slice_by_16_tables(T0);
	var T1 = TT[0], T2 = TT[1], T3 = TT[2], T4 = TT[3], T5 = TT[4];
	var T6 = TT[5], T7 = TT[6], T8 = TT[7], T9 = TT[8], Ta = TT[9];
	var Tb = TT[10], Tc = TT[11], Td = TT[12], Te = TT[13], Tf = TT[14];
	function crc32_bstr(bstr, seed) {
		var C = seed ^ -1;
		for (var i = 0, L = bstr.length; i < L;) C = C >>> 8 ^ T0[(C ^ bstr.charCodeAt(i++)) & 255];
		return ~C;
	}
	function crc32_buf(B, seed) {
		var C = seed ^ -1, L = B.length - 15, i = 0;
		for (; i < L;) C = Tf[B[i++] ^ C & 255] ^ Te[B[i++] ^ C >> 8 & 255] ^ Td[B[i++] ^ C >> 16 & 255] ^ Tc[B[i++] ^ C >>> 24] ^ Tb[B[i++]] ^ Ta[B[i++]] ^ T9[B[i++]] ^ T8[B[i++]] ^ T7[B[i++]] ^ T6[B[i++]] ^ T5[B[i++]] ^ T4[B[i++]] ^ T3[B[i++]] ^ T2[B[i++]] ^ T1[B[i++]] ^ T0[B[i++]];
		L += 15;
		while (i < L) C = C >>> 8 ^ T0[(C ^ B[i++]) & 255];
		return ~C;
	}
	function crc32_str(str, seed) {
		var C = seed ^ -1;
		for (var i = 0, L = str.length, c = 0, d = 0; i < L;) {
			c = str.charCodeAt(i++);
			if (c < 128) C = C >>> 8 ^ T0[(C ^ c) & 255];
			else if (c < 2048) {
				C = C >>> 8 ^ T0[(C ^ (192 | c >> 6 & 31)) & 255];
				C = C >>> 8 ^ T0[(C ^ (128 | c & 63)) & 255];
			} else if (c >= 55296 && c < 57344) {
				c = (c & 1023) + 64;
				d = str.charCodeAt(i++) & 1023;
				C = C >>> 8 ^ T0[(C ^ (240 | c >> 8 & 7)) & 255];
				C = C >>> 8 ^ T0[(C ^ (128 | c >> 2 & 63)) & 255];
				C = C >>> 8 ^ T0[(C ^ (128 | d >> 6 & 15 | (c & 3) << 4)) & 255];
				C = C >>> 8 ^ T0[(C ^ (128 | d & 63)) & 255];
			} else {
				C = C >>> 8 ^ T0[(C ^ (224 | c >> 12 & 15)) & 255];
				C = C >>> 8 ^ T0[(C ^ (128 | c >> 6 & 63)) & 255];
				C = C >>> 8 ^ T0[(C ^ (128 | c & 63)) & 255];
			}
		}
		return ~C;
	}
	CRC32.table = T0;
	CRC32.bstr = crc32_bstr;
	CRC32.buf = crc32_buf;
	CRC32.str = crc32_str;
	return CRC32;
})();
var CFB = /*#__PURE__*/ (function _CFB() {
	var exports = {};
	exports.version = "1.2.1";
	function namecmp(l, r) {
		var L = l.split("/"), R = r.split("/");
		for (var i = 0, c = 0, Z = Math.min(L.length, R.length); i < Z; ++i) {
			if (c = L[i].length - R[i].length) return c;
			if (L[i] != R[i]) return L[i] < R[i] ? -1 : 1;
		}
		return L.length - R.length;
	}
	function dirname(p) {
		if (p.charAt(p.length - 1) == "/") return p.slice(0, -1).indexOf("/") === -1 ? p : dirname(p.slice(0, -1));
		var c = p.lastIndexOf("/");
		return c === -1 ? p : p.slice(0, c + 1);
	}
	function filename(p) {
		if (p.charAt(p.length - 1) == "/") return filename(p.slice(0, -1));
		var c = p.lastIndexOf("/");
		return c === -1 ? p : p.slice(c + 1);
	}
	function write_dos_date(buf, date) {
		if (typeof date === "string") date = new Date(date);
		var hms = date.getHours();
		hms = hms << 6 | date.getMinutes();
		hms = hms << 5 | date.getSeconds() >>> 1;
		buf.write_shift(2, hms);
		var ymd = date.getFullYear() - 1980;
		ymd = ymd << 4 | date.getMonth() + 1;
		ymd = ymd << 5 | date.getDate();
		buf.write_shift(2, ymd);
	}
	function parse_dos_date(buf) {
		var hms = buf.read_shift(2) & 65535;
		var ymd = buf.read_shift(2) & 65535;
		var val = /* @__PURE__ */ new Date();
		var d = ymd & 31;
		ymd >>>= 5;
		var m = ymd & 15;
		ymd >>>= 4;
		val.setMilliseconds(0);
		val.setFullYear(ymd + 1980);
		val.setMonth(m - 1);
		val.setDate(d);
		var S = hms & 31;
		hms >>>= 5;
		var M = hms & 63;
		hms >>>= 6;
		val.setHours(hms);
		val.setMinutes(M);
		val.setSeconds(S << 1);
		return val;
	}
	function parse_extra_field(blob) {
		prep_blob(blob, 0);
		var o = {};
		var flags = 0;
		while (blob.l <= blob.length - 4) {
			var type = blob.read_shift(2);
			var sz = blob.read_shift(2), tgt = blob.l + sz;
			var p = {};
			switch (type) {
				case 21589:
					flags = blob.read_shift(1);
					if (flags & 1) p.mtime = blob.read_shift(4);
					if (sz > 5) {
						if (flags & 2) p.atime = blob.read_shift(4);
						if (flags & 4) p.ctime = blob.read_shift(4);
					}
					if (p.mtime) p.mt = /* @__PURE__ */ new Date(p.mtime * 1e3);
			}
			blob.l = tgt;
			o[type] = p;
		}
		return o;
	}
	var fs;
	function get_fs() {
		return fs || (fs = {});
	}
	function parse(file, options) {
		if (file[0] == 80 && file[1] == 75) return parse_zip(file, options);
		if ((file[0] | 32) == 109 && (file[1] | 32) == 105) return parse_mad(file, options);
		if (file.length < 512) throw new Error("CFB file size " + file.length + " < 512");
		var mver = 3;
		var ssz = 512;
		var nmfs = 0;
		var difat_sec_cnt = 0;
		var dir_start = 0;
		var minifat_start = 0;
		var difat_start = 0;
		var fat_addrs = [];
		var blob = file.slice(0, 512);
		prep_blob(blob, 0);
		var mv = check_get_mver(blob);
		mver = mv[0];
		switch (mver) {
			case 3:
				ssz = 512;
				break;
			case 4:
				ssz = 4096;
				break;
			case 0: if (mv[1] == 0) return parse_zip(file, options);
			default: throw new Error("Major Version: Expected 3 or 4 saw " + mver);
		}
		if (ssz !== 512) {
			blob = file.slice(0, ssz);
			prep_blob(blob, 28);
		}
		var header = file.slice(0, ssz);
		check_shifts(blob, mver);
		var dir_cnt = blob.read_shift(4, "i");
		if (mver === 3 && dir_cnt !== 0) throw new Error("# Directory Sectors: Expected 0 saw " + dir_cnt);
		blob.l += 4;
		dir_start = blob.read_shift(4, "i");
		blob.l += 4;
		blob.chk("00100000", "Mini Stream Cutoff Size: ");
		minifat_start = blob.read_shift(4, "i");
		nmfs = blob.read_shift(4, "i");
		difat_start = blob.read_shift(4, "i");
		difat_sec_cnt = blob.read_shift(4, "i");
		for (var q = -1, j = 0; j < 109; ++j) {
			q = blob.read_shift(4, "i");
			if (q < 0) break;
			fat_addrs[j] = q;
		}
		/** Break the file up into sectors */
		var sectors = sectorify(file, ssz);
		sleuth_fat(difat_start, difat_sec_cnt, sectors, ssz, fat_addrs);
		/** Chains */
		var sector_list = make_sector_list(sectors, dir_start, fat_addrs, ssz);
		sector_list[dir_start].name = "!Directory";
		if (nmfs > 0 && minifat_start !== ENDOFCHAIN) sector_list[minifat_start].name = "!MiniFAT";
		sector_list[fat_addrs[0]].name = "!FAT";
		sector_list.fat_addrs = fat_addrs;
		sector_list.ssz = ssz;
		var files = {}, Paths = [], FileIndex = [], FullPaths = [];
		read_directory(dir_start, sector_list, sectors, Paths, nmfs, files, FileIndex, minifat_start);
		build_full_paths(FileIndex, FullPaths, Paths);
		Paths.shift();
		var o = {
			FileIndex,
			FullPaths
		};
		if (options && options.raw) o.raw = {
			header,
			sectors
		};
		return o;
	}
	function check_get_mver(blob) {
		if (blob[blob.l] == 80 && blob[blob.l + 1] == 75) return [0, 0];
		blob.chk(HEADER_SIGNATURE, "Header Signature: ");
		blob.l += 16;
		var mver = blob.read_shift(2, "u");
		return [blob.read_shift(2, "u"), mver];
	}
	function check_shifts(blob, mver) {
		var shift = 9;
		blob.l += 2;
		switch (shift = blob.read_shift(2)) {
			case 9:
				if (mver != 3) throw new Error("Sector Shift: Expected 9 saw " + shift);
				break;
			case 12:
				if (mver != 4) throw new Error("Sector Shift: Expected 12 saw " + shift);
				break;
			default: throw new Error("Sector Shift: Expected 9 or 12 saw " + shift);
		}
		blob.chk("0600", "Mini Sector Shift: ");
		blob.chk("000000000000", "Reserved: ");
	}
	/** Break the file up into sectors */
	function sectorify(file, ssz) {
		var nsectors = Math.ceil(file.length / ssz) - 1;
		var sectors = [];
		for (var i = 1; i < nsectors; ++i) sectors[i - 1] = file.slice(i * ssz, (i + 1) * ssz);
		sectors[nsectors - 1] = file.slice(nsectors * ssz);
		return sectors;
	}
	function build_full_paths(FI, FP, Paths) {
		var i = 0, L = 0, R = 0, C = 0, j = 0, pl = Paths.length;
		var dad = [], q = [];
		for (; i < pl; ++i) {
			dad[i] = q[i] = i;
			FP[i] = Paths[i];
		}
		for (; j < q.length; ++j) {
			i = q[j];
			L = FI[i].L;
			R = FI[i].R;
			C = FI[i].C;
			if (dad[i] === i) {
				if (L !== -1 && dad[L] !== L) dad[i] = dad[L];
				if (R !== -1 && dad[R] !== R) dad[i] = dad[R];
			}
			if (C !== -1) dad[C] = i;
			if (L !== -1 && i != dad[i]) {
				dad[L] = dad[i];
				if (q.lastIndexOf(L) < j) q.push(L);
			}
			if (R !== -1 && i != dad[i]) {
				dad[R] = dad[i];
				if (q.lastIndexOf(R) < j) q.push(R);
			}
		}
		for (i = 1; i < pl; ++i) if (dad[i] === i) {
			if (R !== -1 && dad[R] !== R) dad[i] = dad[R];
			else if (L !== -1 && dad[L] !== L) dad[i] = dad[L];
		}
		for (i = 1; i < pl; ++i) {
			if (FI[i].type === 0) continue;
			j = i;
			if (j != dad[j]) do {
				j = dad[j];
				FP[i] = FP[j] + "/" + FP[i];
			} while (j !== 0 && -1 !== dad[j] && j != dad[j]);
			dad[i] = -1;
		}
		FP[0] += "/";
		for (i = 1; i < pl; ++i) if (FI[i].type !== 2) FP[i] += "/";
	}
	function get_mfat_entry(entry, payload, mini) {
		var start = entry.start, size = entry.size;
		var o = [];
		var idx = start;
		while (mini && size > 0 && idx >= 0) {
			o.push(payload.slice(idx * MSSZ, idx * MSSZ + MSSZ));
			size -= MSSZ;
			idx = __readInt32LE(mini, idx * 4);
		}
		if (o.length === 0) return new_buf(0);
		return bconcat(o).slice(0, entry.size);
	}
	/** Chase down the rest of the DIFAT chain to build a comprehensive list
	DIFAT chains by storing the next sector number as the last 32 bits */
	function sleuth_fat(idx, cnt, sectors, ssz, fat_addrs) {
		var q = ENDOFCHAIN;
		if (idx === ENDOFCHAIN) {
			if (cnt !== 0) throw new Error("DIFAT chain shorter than expected");
		} else if (idx !== -1) {
			var sector = sectors[idx], m = (ssz >>> 2) - 1;
			if (!sector) return;
			for (var i = 0; i < m; ++i) {
				if ((q = __readInt32LE(sector, i * 4)) === ENDOFCHAIN) break;
				fat_addrs.push(q);
			}
			sleuth_fat(__readInt32LE(sector, ssz - 4), cnt - 1, sectors, ssz, fat_addrs);
		}
	}
	/** Follow the linked list of sectors for a given starting point */
	function get_sector_list(sectors, start, fat_addrs, ssz, chkd) {
		var buf = [], buf_chain = [];
		if (!chkd) chkd = [];
		var modulus = ssz - 1, j = 0, jj = 0;
		for (j = start; j >= 0;) {
			chkd[j] = true;
			buf[buf.length] = j;
			buf_chain.push(sectors[j]);
			var addr = fat_addrs[Math.floor(j * 4 / ssz)];
			jj = j * 4 & modulus;
			if (ssz < 4 + jj) throw new Error("FAT boundary crossed: " + j + " 4 " + ssz);
			if (!sectors[addr]) break;
			j = __readInt32LE(sectors[addr], jj);
		}
		return {
			nodes: buf,
			data: __toBuffer([buf_chain])
		};
	}
	/** Chase down the sector linked lists */
	function make_sector_list(sectors, dir_start, fat_addrs, ssz) {
		var sl = sectors.length, sector_list = [];
		var chkd = [], buf = [], buf_chain = [];
		var modulus = ssz - 1, i = 0, j = 0, k = 0, jj = 0;
		for (i = 0; i < sl; ++i) {
			buf = [];
			k = i + dir_start;
			if (k >= sl) k -= sl;
			if (chkd[k]) continue;
			buf_chain = [];
			var seen = [];
			for (j = k; j >= 0;) {
				seen[j] = true;
				chkd[j] = true;
				buf[buf.length] = j;
				buf_chain.push(sectors[j]);
				var addr = fat_addrs[Math.floor(j * 4 / ssz)];
				jj = j * 4 & modulus;
				if (ssz < 4 + jj) throw new Error("FAT boundary crossed: " + j + " 4 " + ssz);
				if (!sectors[addr]) break;
				j = __readInt32LE(sectors[addr], jj);
				if (seen[j]) break;
			}
			sector_list[k] = {
				nodes: buf,
				data: __toBuffer([buf_chain])
			};
		}
		return sector_list;
	}
	function read_directory(dir_start, sector_list, sectors, Paths, nmfs, files, FileIndex, mini) {
		var minifat_store = 0, pl = Paths.length ? 2 : 0;
		var sector = sector_list[dir_start].data;
		var i = 0, namelen = 0, name;
		for (; i < sector.length; i += 128) {
			var blob = sector.slice(i, i + 128);
			prep_blob(blob, 64);
			namelen = blob.read_shift(2);
			name = __utf16le(blob, 0, namelen - pl);
			Paths.push(name);
			var o = {
				name,
				type: blob.read_shift(1),
				color: blob.read_shift(1),
				L: blob.read_shift(4, "i"),
				R: blob.read_shift(4, "i"),
				C: blob.read_shift(4, "i"),
				clsid: blob.read_shift(16),
				state: blob.read_shift(4, "i"),
				start: 0,
				size: 0
			};
			if (blob.read_shift(2) + blob.read_shift(2) + blob.read_shift(2) + blob.read_shift(2) !== 0) o.ct = read_date(blob, blob.l - 8);
			if (blob.read_shift(2) + blob.read_shift(2) + blob.read_shift(2) + blob.read_shift(2) !== 0) o.mt = read_date(blob, blob.l - 8);
			o.start = blob.read_shift(4, "i");
			o.size = blob.read_shift(4, "i");
			if (o.size < 0 && o.start < 0) {
				o.size = o.type = 0;
				o.start = ENDOFCHAIN;
				o.name = "";
			}
			if (o.type === 5) {
				minifat_store = o.start;
				if (nmfs > 0 && minifat_store !== ENDOFCHAIN) sector_list[minifat_store].name = "!StreamData";
			} else if (o.size >= 4096) {
				o.storage = "fat";
				if (sector_list[o.start] === void 0) sector_list[o.start] = get_sector_list(sectors, o.start, sector_list.fat_addrs, sector_list.ssz);
				sector_list[o.start].name = o.name;
				o.content = sector_list[o.start].data.slice(0, o.size);
			} else {
				o.storage = "minifat";
				if (o.size < 0) o.size = 0;
				else if (minifat_store !== ENDOFCHAIN && o.start !== ENDOFCHAIN && sector_list[minifat_store]) o.content = get_mfat_entry(o, sector_list[minifat_store].data, (sector_list[mini] || {}).data);
			}
			if (o.content) prep_blob(o.content, 0);
			files[name] = o;
			FileIndex.push(o);
		}
	}
	function read_date(blob, offset) {
		return /* @__PURE__ */ new Date((__readUInt32LE(blob, offset + 4) / 1e7 * Math.pow(2, 32) + __readUInt32LE(blob, offset) / 1e7 - 0x2b6109100) * 1e3);
	}
	function read_file(filename, options) {
		get_fs();
		return parse(fs.readFileSync(filename), options);
	}
	function read(blob, options) {
		var type = options && options.type;
		if (!type) {
			if (has_buf && Buffer.isBuffer(blob)) type = "buffer";
		}
		switch (type || "base64") {
			case "file": return read_file(blob, options);
			case "base64": return parse(s2a(Base64_decode(blob)), options);
			case "binary": return parse(s2a(blob), options);
		}
		return parse(blob, options);
	}
	function init_cfb(cfb, opts) {
		var o = opts || {}, root = o.root || "Root Entry";
		if (!cfb.FullPaths) cfb.FullPaths = [];
		if (!cfb.FileIndex) cfb.FileIndex = [];
		if (cfb.FullPaths.length !== cfb.FileIndex.length) throw new Error("inconsistent CFB structure");
		if (cfb.FullPaths.length === 0) {
			cfb.FullPaths[0] = root + "/";
			cfb.FileIndex[0] = {
				name: root,
				type: 5
			};
		}
		if (o.CLSID) cfb.FileIndex[0].clsid = o.CLSID;
		seed_cfb(cfb);
	}
	function seed_cfb(cfb) {
		var nm = "Sh33tJ5";
		if (CFB.find(cfb, "/" + nm)) return;
		var p = new_buf(4);
		p[0] = 55;
		p[1] = p[3] = 50;
		p[2] = 54;
		cfb.FileIndex.push({
			name: nm,
			type: 2,
			content: p,
			size: 4,
			L: 69,
			R: 69,
			C: 69
		});
		cfb.FullPaths.push(cfb.FullPaths[0] + nm);
		rebuild_cfb(cfb);
	}
	function rebuild_cfb(cfb, f) {
		init_cfb(cfb);
		var gc = false, s = false;
		for (var i = cfb.FullPaths.length - 1; i >= 0; --i) {
			var _file = cfb.FileIndex[i];
			switch (_file.type) {
				case 0:
					if (s) gc = true;
					else {
						cfb.FileIndex.pop();
						cfb.FullPaths.pop();
					}
					break;
				case 1:
				case 2:
				case 5:
					s = true;
					if (isNaN(_file.R * _file.L * _file.C)) gc = true;
					if (_file.R > -1 && _file.L > -1 && _file.R == _file.L) gc = true;
					break;
				default: gc = true;
			}
		}
		if (!gc && !f) return;
		var now = new Date(1987, 1, 19), j = 0;
		var fullPaths = Object.create ? Object.create(null) : {};
		var data = [];
		for (i = 0; i < cfb.FullPaths.length; ++i) {
			fullPaths[cfb.FullPaths[i]] = true;
			if (cfb.FileIndex[i].type === 0) continue;
			data.push([cfb.FullPaths[i], cfb.FileIndex[i]]);
		}
		for (i = 0; i < data.length; ++i) {
			var dad = dirname(data[i][0]);
			s = fullPaths[dad];
			if (!s) {
				data.push([dad, {
					name: filename(dad).replace("/", ""),
					type: 1,
					clsid: HEADER_CLSID,
					ct: now,
					mt: now,
					content: null
				}]);
				fullPaths[dad] = true;
			}
		}
		data.sort(function(x, y) {
			return namecmp(x[0], y[0]);
		});
		cfb.FullPaths = [];
		cfb.FileIndex = [];
		for (i = 0; i < data.length; ++i) {
			cfb.FullPaths[i] = data[i][0];
			cfb.FileIndex[i] = data[i][1];
		}
		for (i = 0; i < data.length; ++i) {
			var elt = cfb.FileIndex[i];
			var nm = cfb.FullPaths[i];
			elt.name = filename(nm).replace("/", "");
			elt.L = elt.R = elt.C = -(elt.color = 1);
			elt.size = elt.content ? elt.content.length : 0;
			elt.start = 0;
			elt.clsid = elt.clsid || HEADER_CLSID;
			if (i === 0) {
				elt.C = data.length > 1 ? 1 : -1;
				elt.size = 0;
				elt.type = 5;
			} else if (nm.slice(-1) == "/") {
				for (j = i + 1; j < data.length; ++j) if (dirname(cfb.FullPaths[j]) == nm) break;
				elt.C = j >= data.length ? -1 : j;
				for (j = i + 1; j < data.length; ++j) if (dirname(cfb.FullPaths[j]) == dirname(nm)) break;
				elt.R = j >= data.length ? -1 : j;
				elt.type = 1;
			} else {
				if (dirname(cfb.FullPaths[i + 1] || "") == dirname(nm)) elt.R = i + 1;
				elt.type = 2;
			}
		}
	}
	function _write(cfb, options) {
		var _opts = options || {};
		if (_opts.fileType == "mad") return write_mad(cfb, _opts);
		rebuild_cfb(cfb);
		switch (_opts.fileType) {
			case "zip": return write_zip(cfb, _opts);
		}
		var L = (function(cfb) {
			var mini_size = 0, fat_size = 0;
			for (var i = 0; i < cfb.FileIndex.length; ++i) {
				var file = cfb.FileIndex[i];
				if (!file.content) continue;
				var flen = file.content.length;
				if (flen > 0) {
					if (flen < 4096) mini_size += flen + 63 >> 6;
					else fat_size += flen + 511 >> 9;
				}
			}
			var dir_cnt = cfb.FullPaths.length + 3 >> 2;
			var mini_cnt = mini_size + 7 >> 3;
			var mfat_cnt = mini_size + 127 >> 7;
			var fat_base = mini_cnt + fat_size + dir_cnt + mfat_cnt;
			var fat_cnt = fat_base + 127 >> 7;
			var difat_cnt = fat_cnt <= 109 ? 0 : Math.ceil((fat_cnt - 109) / 127);
			while (fat_base + fat_cnt + difat_cnt + 127 >> 7 > fat_cnt) difat_cnt = ++fat_cnt <= 109 ? 0 : Math.ceil((fat_cnt - 109) / 127);
			var L = [
				1,
				difat_cnt,
				fat_cnt,
				mfat_cnt,
				dir_cnt,
				fat_size,
				mini_size,
				0
			];
			cfb.FileIndex[0].size = mini_size << 6;
			L[7] = (cfb.FileIndex[0].start = L[0] + L[1] + L[2] + L[3] + L[4] + L[5]) + (L[6] + 7 >> 3);
			return L;
		})(cfb);
		var o = new_buf(L[7] << 9);
		var i = 0, T = 0;
		for (i = 0; i < 8; ++i) o.write_shift(1, HEADER_SIG[i]);
		for (i = 0; i < 8; ++i) o.write_shift(2, 0);
		o.write_shift(2, 62);
		o.write_shift(2, 3);
		o.write_shift(2, 65534);
		o.write_shift(2, 9);
		o.write_shift(2, 6);
		for (i = 0; i < 3; ++i) o.write_shift(2, 0);
		o.write_shift(4, 0);
		o.write_shift(4, L[2]);
		o.write_shift(4, L[0] + L[1] + L[2] + L[3] - 1);
		o.write_shift(4, 0);
		o.write_shift(4, 4096);
		o.write_shift(4, L[3] ? L[0] + L[1] + L[2] - 1 : ENDOFCHAIN);
		o.write_shift(4, L[3]);
		o.write_shift(-4, L[1] ? L[0] - 1 : ENDOFCHAIN);
		o.write_shift(4, L[1]);
		for (i = 0; i < 109; ++i) o.write_shift(-4, i < L[2] ? L[1] + i : -1);
		if (L[1]) for (T = 0; T < L[1]; ++T) {
			for (; i < 236 + T * 127; ++i) o.write_shift(-4, i < L[2] ? L[1] + i : -1);
			o.write_shift(-4, T === L[1] - 1 ? ENDOFCHAIN : T + 1);
		}
		var chainit = function(w) {
			for (T += w; i < T - 1; ++i) o.write_shift(-4, i + 1);
			if (w) {
				++i;
				o.write_shift(-4, ENDOFCHAIN);
			}
		};
		T = i = 0;
		for (T += L[1]; i < T; ++i) o.write_shift(-4, consts.DIFSECT);
		for (T += L[2]; i < T; ++i) o.write_shift(-4, consts.FATSECT);
		chainit(L[3]);
		chainit(L[4]);
		var j = 0, flen = 0;
		var file = cfb.FileIndex[0];
		for (; j < cfb.FileIndex.length; ++j) {
			file = cfb.FileIndex[j];
			if (!file.content) continue;
			flen = file.content.length;
			if (flen < 4096) continue;
			file.start = T;
			chainit(flen + 511 >> 9);
		}
		chainit(L[6] + 7 >> 3);
		while (o.l & 511) o.write_shift(-4, consts.ENDOFCHAIN);
		T = i = 0;
		for (j = 0; j < cfb.FileIndex.length; ++j) {
			file = cfb.FileIndex[j];
			if (!file.content) continue;
			flen = file.content.length;
			if (!flen || flen >= 4096) continue;
			file.start = T;
			chainit(flen + 63 >> 6);
		}
		while (o.l & 511) o.write_shift(-4, consts.ENDOFCHAIN);
		for (i = 0; i < L[4] << 2; ++i) {
			var nm = cfb.FullPaths[i];
			if (!nm || nm.length === 0) {
				for (j = 0; j < 17; ++j) o.write_shift(4, 0);
				for (j = 0; j < 3; ++j) o.write_shift(4, -1);
				for (j = 0; j < 12; ++j) o.write_shift(4, 0);
				continue;
			}
			file = cfb.FileIndex[i];
			if (i === 0) file.start = file.size ? file.start - 1 : ENDOFCHAIN;
			var _nm = i === 0 && _opts.root || file.name;
			flen = 2 * (_nm.length + 1);
			o.write_shift(64, _nm, "utf16le");
			o.write_shift(2, flen);
			o.write_shift(1, file.type);
			o.write_shift(1, file.color);
			o.write_shift(-4, file.L);
			o.write_shift(-4, file.R);
			o.write_shift(-4, file.C);
			if (!file.clsid) for (j = 0; j < 4; ++j) o.write_shift(4, 0);
			else o.write_shift(16, file.clsid, "hex");
			o.write_shift(4, file.state || 0);
			o.write_shift(4, 0);
			o.write_shift(4, 0);
			o.write_shift(4, 0);
			o.write_shift(4, 0);
			o.write_shift(4, file.start);
			o.write_shift(4, file.size);
			o.write_shift(4, 0);
		}
		for (i = 1; i < cfb.FileIndex.length; ++i) {
			file = cfb.FileIndex[i];
			if (file.size >= 4096) {
				o.l = file.start + 1 << 9;
				if (has_buf && Buffer.isBuffer(file.content)) {
					file.content.copy(o, o.l, 0, file.size);
					o.l += file.size + 511 & -512;
				} else {
					for (j = 0; j < file.size; ++j) o.write_shift(1, file.content[j]);
					for (; j & 511; ++j) o.write_shift(1, 0);
				}
			}
		}
		for (i = 1; i < cfb.FileIndex.length; ++i) {
			file = cfb.FileIndex[i];
			if (file.size > 0 && file.size < 4096) {
				if (has_buf && Buffer.isBuffer(file.content)) {
					file.content.copy(o, o.l, 0, file.size);
					o.l += file.size + 63 & -64;
				} else {
					for (j = 0; j < file.size; ++j) o.write_shift(1, file.content[j]);
					for (; j & 63; ++j) o.write_shift(1, 0);
				}
			}
		}
		if (has_buf) o.l = o.length;
		else while (o.l < o.length) o.write_shift(1, 0);
		return o;
	}
	function find(cfb, path) {
		var UCFullPaths = cfb.FullPaths.map(function(x) {
			return x.toUpperCase();
		});
		var UCPaths = UCFullPaths.map(function(x) {
			var y = x.split("/");
			return y[y.length - (x.slice(-1) == "/" ? 2 : 1)];
		});
		var k = false;
		if (path.charCodeAt(0) === 47) {
			k = true;
			path = UCFullPaths[0].slice(0, -1) + path;
		} else k = path.indexOf("/") !== -1;
		var UCPath = path.toUpperCase();
		var w = k === true ? UCFullPaths.indexOf(UCPath) : UCPaths.indexOf(UCPath);
		if (w !== -1) return cfb.FileIndex[w];
		var m = !UCPath.match(chr1);
		UCPath = UCPath.replace(chr0, "");
		if (m) UCPath = UCPath.replace(chr1, "!");
		for (w = 0; w < UCFullPaths.length; ++w) {
			if ((m ? UCFullPaths[w].replace(chr1, "!") : UCFullPaths[w]).replace(chr0, "") == UCPath) return cfb.FileIndex[w];
			if ((m ? UCPaths[w].replace(chr1, "!") : UCPaths[w]).replace(chr0, "") == UCPath) return cfb.FileIndex[w];
		}
		return null;
	}
	/** CFB Constants */
	var MSSZ = 64;
	var ENDOFCHAIN = -2;
	var HEADER_SIGNATURE = "d0cf11e0a1b11ae1";
	var HEADER_SIG = [
		208,
		207,
		17,
		224,
		161,
		177,
		26,
		225
	];
	var HEADER_CLSID = "00000000000000000000000000000000";
	var consts = {
		MAXREGSECT: -6,
		DIFSECT: -4,
		FATSECT: -3,
		ENDOFCHAIN,
		FREESECT: -1,
		HEADER_SIGNATURE,
		HEADER_MINOR_VERSION: "3e00",
		MAXREGSID: -6,
		NOSTREAM: -1,
		HEADER_CLSID,
		EntryTypes: [
			"unknown",
			"storage",
			"stream",
			"lockbytes",
			"property",
			"root"
		]
	};
	function write_file(cfb, filename, options) {
		get_fs();
		var o = _write(cfb, options);
		fs.writeFileSync(filename, o);
	}
	function a2s(o) {
		var out = new Array(o.length);
		for (var i = 0; i < o.length; ++i) out[i] = String.fromCharCode(o[i]);
		return out.join("");
	}
	function write(cfb, options) {
		var o = _write(cfb, options);
		switch (options && options.type || "buffer") {
			case "file":
				get_fs();
				fs.writeFileSync(options.filename, o);
				return o;
			case "binary": return typeof o == "string" ? o : a2s(o);
			case "base64": return Base64_encode(typeof o == "string" ? o : a2s(o));
			case "buffer": if (has_buf) return Buffer.isBuffer(o) ? o : Buffer_from(o);
			case "array": return typeof o == "string" ? s2a(o) : o;
		}
		return o;
	}
	var _zlib;
	function use_zlib(zlib) {
		try {
			var InflRaw = new zlib.InflateRaw();
			InflRaw._processChunk(new Uint8Array([3, 0]), InflRaw._finishFlushFlag);
			if (InflRaw.bytesRead) _zlib = zlib;
			else throw new Error("zlib does not expose bytesRead");
		} catch (e) {
			console.error("cannot use native zlib: " + (e.message || e));
		}
	}
	function _inflateRawSync(payload, usz) {
		if (!_zlib) return _inflate(payload, usz);
		var InflRaw = new _zlib.InflateRaw();
		var out = InflRaw._processChunk(payload.slice(payload.l), InflRaw._finishFlushFlag);
		payload.l += InflRaw.bytesRead;
		return out;
	}
	function _deflateRawSync(payload) {
		return _zlib ? _zlib.deflateRawSync(payload) : _deflate(payload);
	}
	var CLEN_ORDER = [
		16,
		17,
		18,
		0,
		8,
		7,
		9,
		6,
		10,
		5,
		11,
		4,
		12,
		3,
		13,
		2,
		14,
		1,
		15
	];
	var LEN_LN = [
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		10,
		11,
		13,
		15,
		17,
		19,
		23,
		27,
		31,
		35,
		43,
		51,
		59,
		67,
		83,
		99,
		115,
		131,
		163,
		195,
		227,
		258
	];
	var DST_LN = [
		1,
		2,
		3,
		4,
		5,
		7,
		9,
		13,
		17,
		25,
		33,
		49,
		65,
		97,
		129,
		193,
		257,
		385,
		513,
		769,
		1025,
		1537,
		2049,
		3073,
		4097,
		6145,
		8193,
		12289,
		16385,
		24577
	];
	function bit_swap_8(n) {
		var t = (n << 1 | n << 11) & 139536 | (n << 5 | n << 15) & 558144;
		return (t >> 16 | t >> 8 | t) & 255;
	}
	var use_typed_arrays = typeof Uint8Array !== "undefined";
	var bitswap8 = use_typed_arrays ? /* @__PURE__ */ new Uint8Array(256) : [];
	for (var q = 0; q < 256; ++q) bitswap8[q] = bit_swap_8(q);
	function bit_swap_n(n, b) {
		var rev = bitswap8[n & 255];
		if (b <= 8) return rev >>> 8 - b;
		rev = rev << 8 | bitswap8[n >> 8 & 255];
		if (b <= 16) return rev >>> 16 - b;
		rev = rev << 8 | bitswap8[n >> 16 & 255];
		return rev >>> 24 - b;
	}
	function read_bits_2(buf, bl) {
		var w = bl & 7, h = bl >>> 3;
		return (buf[h] | (w <= 6 ? 0 : buf[h + 1] << 8)) >>> w & 3;
	}
	function read_bits_3(buf, bl) {
		var w = bl & 7, h = bl >>> 3;
		return (buf[h] | (w <= 5 ? 0 : buf[h + 1] << 8)) >>> w & 7;
	}
	function read_bits_4(buf, bl) {
		var w = bl & 7, h = bl >>> 3;
		return (buf[h] | (w <= 4 ? 0 : buf[h + 1] << 8)) >>> w & 15;
	}
	function read_bits_5(buf, bl) {
		var w = bl & 7, h = bl >>> 3;
		return (buf[h] | (w <= 3 ? 0 : buf[h + 1] << 8)) >>> w & 31;
	}
	function read_bits_7(buf, bl) {
		var w = bl & 7, h = bl >>> 3;
		return (buf[h] | (w <= 1 ? 0 : buf[h + 1] << 8)) >>> w & 127;
	}
	function read_bits_n(buf, bl, n) {
		var w = bl & 7, h = bl >>> 3, f = (1 << n) - 1;
		var v = buf[h] >>> w;
		if (n < 8 - w) return v & f;
		v |= buf[h + 1] << 8 - w;
		if (n < 16 - w) return v & f;
		v |= buf[h + 2] << 16 - w;
		if (n < 24 - w) return v & f;
		v |= buf[h + 3] << 24 - w;
		return v & f;
	}
	function write_bits_3(buf, bl, v) {
		var w = bl & 7, h = bl >>> 3;
		if (w <= 5) buf[h] |= (v & 7) << w;
		else {
			buf[h] |= v << w & 255;
			buf[h + 1] = (v & 7) >> 8 - w;
		}
		return bl + 3;
	}
	function write_bits_1(buf, bl, v) {
		var w = bl & 7, h = bl >>> 3;
		v = (v & 1) << w;
		buf[h] |= v;
		return bl + 1;
	}
	function write_bits_8(buf, bl, v) {
		var w = bl & 7, h = bl >>> 3;
		v <<= w;
		buf[h] |= v & 255;
		v >>>= 8;
		buf[h + 1] = v;
		return bl + 8;
	}
	function write_bits_16(buf, bl, v) {
		var w = bl & 7, h = bl >>> 3;
		v <<= w;
		buf[h] |= v & 255;
		v >>>= 8;
		buf[h + 1] = v & 255;
		buf[h + 2] = v >>> 8;
		return bl + 16;
	}
	function realloc(b, sz) {
		var L = b.length, M = 2 * L > sz ? 2 * L : sz + 5, i = 0;
		if (L >= sz) return b;
		if (has_buf) {
			var o = new_unsafe_buf(M);
			if (b.copy) b.copy(o);
			else for (; i < b.length; ++i) o[i] = b[i];
			return o;
		} else if (use_typed_arrays) {
			var a = new Uint8Array(M);
			if (a.set) a.set(b);
			else for (; i < L; ++i) a[i] = b[i];
			return a;
		}
		b.length = M;
		return b;
	}
	function zero_fill_array(n) {
		var o = new Array(n);
		for (var i = 0; i < n; ++i) o[i] = 0;
		return o;
	}
	function build_tree(clens, cmap, MAX) {
		var maxlen = 1, w = 0, i = 0, j = 0, ccode = 0, L = clens.length;
		var bl_count = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(32) : zero_fill_array(32);
		for (i = 0; i < 32; ++i) bl_count[i] = 0;
		for (i = L; i < MAX; ++i) clens[i] = 0;
		L = clens.length;
		var ctree = use_typed_arrays ? new Uint16Array(L) : zero_fill_array(L);
		for (i = 0; i < L; ++i) {
			bl_count[w = clens[i]]++;
			if (maxlen < w) maxlen = w;
			ctree[i] = 0;
		}
		bl_count[0] = 0;
		for (i = 1; i <= maxlen; ++i) bl_count[i + 16] = ccode = ccode + bl_count[i - 1] << 1;
		for (i = 0; i < L; ++i) {
			ccode = clens[i];
			if (ccode != 0) ctree[i] = bl_count[ccode + 16]++;
		}
		var cleni = 0;
		for (i = 0; i < L; ++i) {
			cleni = clens[i];
			if (cleni != 0) {
				ccode = bit_swap_n(ctree[i], maxlen) >> maxlen - cleni;
				for (j = (1 << maxlen + 4 - cleni) - 1; j >= 0; --j) cmap[ccode | j << cleni] = cleni & 15 | i << 4;
			}
		}
		return maxlen;
	}
	var fix_lmap = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(512) : zero_fill_array(512);
	var fix_dmap = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(32) : zero_fill_array(32);
	if (!use_typed_arrays) {
		for (var i = 0; i < 512; ++i) fix_lmap[i] = 0;
		for (i = 0; i < 32; ++i) fix_dmap[i] = 0;
	}
	(function() {
		var dlens = [];
		var i = 0;
		for (; i < 32; i++) dlens.push(5);
		build_tree(dlens, fix_dmap, 32);
		var clens = [];
		i = 0;
		for (; i <= 143; i++) clens.push(8);
		for (; i <= 255; i++) clens.push(9);
		for (; i <= 279; i++) clens.push(7);
		for (; i <= 287; i++) clens.push(8);
		build_tree(clens, fix_lmap, 288);
	})();
	var _deflateRaw = /*#__PURE__*/ (function _deflateRawIIFE() {
		var DST_LN_RE = use_typed_arrays ? /* @__PURE__ */ new Uint8Array(32768) : [];
		var j = 0, k = 0;
		for (; j < DST_LN.length - 1; ++j) for (; k < DST_LN[j + 1]; ++k) DST_LN_RE[k] = j;
		for (; k < 32768; ++k) DST_LN_RE[k] = 29;
		var LEN_LN_RE = use_typed_arrays ? /* @__PURE__ */ new Uint8Array(259) : [];
		for (j = 0, k = 0; j < LEN_LN.length - 1; ++j) for (; k < LEN_LN[j + 1]; ++k) LEN_LN_RE[k] = j;
		function write_stored(data, out) {
			var boff = 0;
			while (boff < data.length) {
				var L = Math.min(65535, data.length - boff);
				var h = boff + L == data.length;
				out.write_shift(1, +h);
				out.write_shift(2, L);
				out.write_shift(2, ~L & 65535);
				while (L-- > 0) out[out.l++] = data[boff++];
			}
			return out.l;
		}
		function write_huff_fixed(data, out) {
			var bl = 0;
			var boff = 0;
			var addrs = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(32768) : [];
			while (boff < data.length) {
				var L = Math.min(65535, data.length - boff);
				if (L < 10) {
					bl = write_bits_3(out, bl, +!!(boff + L == data.length));
					if (bl & 7) bl += 8 - (bl & 7);
					out.l = bl / 8 | 0;
					out.write_shift(2, L);
					out.write_shift(2, ~L & 65535);
					while (L-- > 0) out[out.l++] = data[boff++];
					bl = out.l * 8;
					continue;
				}
				bl = write_bits_3(out, bl, +!!(boff + L == data.length) + 2);
				var hash = 0;
				while (L-- > 0) {
					var d = data[boff];
					hash = (hash << 5 ^ d) & 32767;
					var match = -1, mlen = 0;
					if (match = addrs[hash]) {
						match |= boff & -32768;
						if (match > boff) match -= 32768;
						if (match < boff) while (data[match + mlen] == data[boff + mlen] && mlen < 250) ++mlen;
					}
					if (mlen > 2) {
						d = LEN_LN_RE[mlen];
						if (d <= 22) bl = write_bits_8(out, bl, bitswap8[d + 1] >> 1) - 1;
						else {
							write_bits_8(out, bl, 3);
							bl += 5;
							write_bits_8(out, bl, bitswap8[d - 23] >> 5);
							bl += 3;
						}
						var len_eb = d < 8 ? 0 : d - 4 >> 2;
						if (len_eb > 0) {
							write_bits_16(out, bl, mlen - LEN_LN[d]);
							bl += len_eb;
						}
						d = DST_LN_RE[boff - match];
						bl = write_bits_8(out, bl, bitswap8[d] >> 3);
						bl -= 3;
						var dst_eb = d < 4 ? 0 : d - 2 >> 1;
						if (dst_eb > 0) {
							write_bits_16(out, bl, boff - match - DST_LN[d]);
							bl += dst_eb;
						}
						for (var q = 0; q < mlen; ++q) {
							addrs[hash] = boff & 32767;
							hash = (hash << 5 ^ data[boff]) & 32767;
							++boff;
						}
						L -= mlen - 1;
					} else {
						if (d <= 143) d = d + 48;
						else bl = write_bits_1(out, bl, 1);
						bl = write_bits_8(out, bl, bitswap8[d]);
						addrs[hash] = boff & 32767;
						++boff;
					}
				}
				bl = write_bits_8(out, bl, 0) - 1;
			}
			out.l = (bl + 7) / 8 | 0;
			return out.l;
		}
		return function _deflateRaw(data, out) {
			if (data.length < 8) return write_stored(data, out);
			return write_huff_fixed(data, out);
		};
	})();
	function _deflate(data) {
		var buf = new_buf(50 + Math.floor(data.length * 1.1));
		var off = _deflateRaw(data, buf);
		return buf.slice(0, off);
	}
	var dyn_lmap = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(32768) : zero_fill_array(32768);
	var dyn_dmap = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(32768) : zero_fill_array(32768);
	var dyn_cmap = use_typed_arrays ? /* @__PURE__ */ new Uint16Array(128) : zero_fill_array(128);
	var dyn_len_1 = 1, dyn_len_2 = 1;
	function dyn(data, boff) {
		var _HLIT = read_bits_5(data, boff) + 257;
		boff += 5;
		var _HDIST = read_bits_5(data, boff) + 1;
		boff += 5;
		var _HCLEN = read_bits_4(data, boff) + 4;
		boff += 4;
		var w = 0;
		var clens = use_typed_arrays ? /* @__PURE__ */ new Uint8Array(19) : zero_fill_array(19);
		var ctree = [
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0
		];
		var maxlen = 1;
		var bl_count = use_typed_arrays ? /* @__PURE__ */ new Uint8Array(8) : zero_fill_array(8);
		var next_code = use_typed_arrays ? /* @__PURE__ */ new Uint8Array(8) : zero_fill_array(8);
		var L = clens.length;
		for (var i = 0; i < _HCLEN; ++i) {
			clens[CLEN_ORDER[i]] = w = read_bits_3(data, boff);
			if (maxlen < w) maxlen = w;
			bl_count[w]++;
			boff += 3;
		}
		var ccode = 0;
		bl_count[0] = 0;
		for (i = 1; i <= maxlen; ++i) next_code[i] = ccode = ccode + bl_count[i - 1] << 1;
		for (i = 0; i < L; ++i) if ((ccode = clens[i]) != 0) ctree[i] = next_code[ccode]++;
		var cleni = 0;
		for (i = 0; i < L; ++i) {
			cleni = clens[i];
			if (cleni != 0) {
				ccode = bitswap8[ctree[i]] >> 8 - cleni;
				for (var j = (1 << 7 - cleni) - 1; j >= 0; --j) dyn_cmap[ccode | j << cleni] = cleni & 7 | i << 3;
			}
		}
		var hcodes = [];
		maxlen = 1;
		for (; hcodes.length < _HLIT + _HDIST;) {
			ccode = dyn_cmap[read_bits_7(data, boff)];
			boff += ccode & 7;
			switch (ccode >>>= 3) {
				case 16:
					w = 3 + read_bits_2(data, boff);
					boff += 2;
					ccode = hcodes[hcodes.length - 1];
					while (w-- > 0) hcodes.push(ccode);
					break;
				case 17:
					w = 3 + read_bits_3(data, boff);
					boff += 3;
					while (w-- > 0) hcodes.push(0);
					break;
				case 18:
					w = 11 + read_bits_7(data, boff);
					boff += 7;
					while (w-- > 0) hcodes.push(0);
					break;
				default:
					hcodes.push(ccode);
					if (maxlen < ccode) maxlen = ccode;
			}
		}
		var h1 = hcodes.slice(0, _HLIT), h2 = hcodes.slice(_HLIT);
		for (i = _HLIT; i < 286; ++i) h1[i] = 0;
		for (i = _HDIST; i < 30; ++i) h2[i] = 0;
		dyn_len_1 = build_tree(h1, dyn_lmap, 286);
		dyn_len_2 = build_tree(h2, dyn_dmap, 30);
		return boff;
	}
	function inflate(data, usz) {
		if (data[0] == 3 && !(data[1] & 3)) return [new_raw_buf(usz), 2];
		var boff = 0;
		var header = 0;
		var outbuf = new_unsafe_buf(usz ? usz : 1 << 18);
		var woff = 0;
		var OL = outbuf.length >>> 0;
		var max_len_1 = 0, max_len_2 = 0;
		while ((header & 1) == 0) {
			header = read_bits_3(data, boff);
			boff += 3;
			if (header >>> 1 == 0) {
				if (boff & 7) boff += 8 - (boff & 7);
				var sz = data[boff >>> 3] | data[(boff >>> 3) + 1] << 8;
				boff += 32;
				if (sz > 0) {
					if (!usz && OL < woff + sz) {
						outbuf = realloc(outbuf, woff + sz);
						OL = outbuf.length;
					}
					while (sz-- > 0) {
						outbuf[woff++] = data[boff >>> 3];
						boff += 8;
					}
				}
				continue;
			} else if (header >> 1 == 1) {
				max_len_1 = 9;
				max_len_2 = 5;
			} else {
				boff = dyn(data, boff);
				max_len_1 = dyn_len_1;
				max_len_2 = dyn_len_2;
			}
			for (;;) {
				if (!usz && OL < woff + 32767) {
					outbuf = realloc(outbuf, woff + 32767);
					OL = outbuf.length;
				}
				var bits = read_bits_n(data, boff, max_len_1);
				var code = header >>> 1 == 1 ? fix_lmap[bits] : dyn_lmap[bits];
				boff += code & 15;
				code >>>= 4;
				if ((code >>> 8 & 255) === 0) outbuf[woff++] = code;
				else if (code == 256) break;
				else {
					code -= 257;
					var len_eb = code < 8 ? 0 : code - 4 >> 2;
					if (len_eb > 5) len_eb = 0;
					var tgt = woff + LEN_LN[code];
					if (len_eb > 0) {
						tgt += read_bits_n(data, boff, len_eb);
						boff += len_eb;
					}
					bits = read_bits_n(data, boff, max_len_2);
					code = header >>> 1 == 1 ? fix_dmap[bits] : dyn_dmap[bits];
					boff += code & 15;
					code >>>= 4;
					var dst_eb = code < 4 ? 0 : code - 2 >> 1;
					var dst = DST_LN[code];
					if (dst_eb > 0) {
						dst += read_bits_n(data, boff, dst_eb);
						boff += dst_eb;
					}
					if (!usz && OL < tgt) {
						outbuf = realloc(outbuf, tgt + 100);
						OL = outbuf.length;
					}
					while (woff < tgt) {
						outbuf[woff] = outbuf[woff - dst];
						++woff;
					}
				}
			}
		}
		if (usz) return [outbuf, boff + 7 >>> 3];
		return [outbuf.slice(0, woff), boff + 7 >>> 3];
	}
	function _inflate(payload, usz) {
		var out = inflate(payload.slice(payload.l || 0), usz);
		payload.l += out[1];
		return out[0];
	}
	function warn_or_throw(wrn, msg) {
		if (wrn) {
			if (typeof console !== "undefined") console.error(msg);
		} else throw new Error(msg);
	}
	function parse_zip(file, options) {
		var blob = file;
		prep_blob(blob, 0);
		var o = {
			FileIndex: [],
			FullPaths: []
		};
		init_cfb(o, { root: options.root });
		var i = blob.length - 4;
		while ((blob[i] != 80 || blob[i + 1] != 75 || blob[i + 2] != 5 || blob[i + 3] != 6) && i >= 0) --i;
		blob.l = i + 4;
		blob.l += 4;
		var fcnt = blob.read_shift(2);
		blob.l += 6;
		blob.l = blob.read_shift(4);
		for (i = 0; i < fcnt; ++i) {
			blob.l += 20;
			var csz = blob.read_shift(4);
			var usz = blob.read_shift(4);
			var namelen = blob.read_shift(2);
			var efsz = blob.read_shift(2);
			var fcsz = blob.read_shift(2);
			blob.l += 8;
			var offset = blob.read_shift(4);
			var EF = parse_extra_field(blob.slice(blob.l + namelen, blob.l + namelen + efsz));
			blob.l += namelen + efsz + fcsz;
			var L = blob.l;
			blob.l = offset + 4;
			parse_local_file(blob, csz, usz, o, EF);
			blob.l = L;
		}
		return o;
	}
	function parse_local_file(blob, csz, usz, o, EF) {
		blob.l += 2;
		var flags = blob.read_shift(2);
		var meth = blob.read_shift(2);
		var date = parse_dos_date(blob);
		if (flags & 8257) throw new Error("Unsupported ZIP encryption");
		var crc32 = blob.read_shift(4);
		var _csz = blob.read_shift(4);
		var _usz = blob.read_shift(4);
		var namelen = blob.read_shift(2);
		var efsz = blob.read_shift(2);
		var name = "";
		for (var i = 0; i < namelen; ++i) name += String.fromCharCode(blob[blob.l++]);
		if (efsz) {
			var ef = parse_extra_field(blob.slice(blob.l, blob.l + efsz));
			if ((ef[21589] || {}).mt) date = ef[21589].mt;
			if (((EF || {})[21589] || {}).mt) date = EF[21589].mt;
		}
		blob.l += efsz;
		var data = blob.slice(blob.l, blob.l + _csz);
		switch (meth) {
			case 8:
				data = _inflateRawSync(blob, _usz);
				break;
			case 0: break;
			default: throw new Error("Unsupported ZIP Compression method " + meth);
		}
		var wrn = false;
		if (flags & 8) {
			crc32 = blob.read_shift(4);
			if (crc32 == 0x8074b50) {
				crc32 = blob.read_shift(4);
				wrn = true;
			}
			_csz = blob.read_shift(4);
			_usz = blob.read_shift(4);
		}
		if (_csz != csz) warn_or_throw(wrn, "Bad compressed size: " + csz + " != " + _csz);
		if (_usz != usz) warn_or_throw(wrn, "Bad uncompressed size: " + usz + " != " + _usz);
		cfb_add(o, name, data, {
			unsafe: true,
			mt: date
		});
	}
	function write_zip(cfb, options) {
		var _opts = options || {};
		var out = [], cdirs = [];
		var o = new_buf(1);
		var method = _opts.compression ? 8 : 0, flags = 0;
		var i = 0, j = 0;
		var start_cd = 0, fcnt = 0;
		var root = cfb.FullPaths[0], fp = root, fi = cfb.FileIndex[0];
		var crcs = [];
		var sz_cd = 0;
		for (i = 1; i < cfb.FullPaths.length; ++i) {
			fp = cfb.FullPaths[i].slice(root.length);
			fi = cfb.FileIndex[i];
			if (!fi.size || !fi.content || fp == "Sh33tJ5") continue;
			var start = start_cd;
			var namebuf = new_buf(fp.length);
			for (j = 0; j < fp.length; ++j) namebuf.write_shift(1, fp.charCodeAt(j) & 127);
			namebuf = namebuf.slice(0, namebuf.l);
			crcs[fcnt] = CRC32.buf(fi.content, 0);
			var outbuf = fi.content;
			if (method == 8) outbuf = _deflateRawSync(outbuf);
			o = new_buf(30);
			o.write_shift(4, 67324752);
			o.write_shift(2, 20);
			o.write_shift(2, flags);
			o.write_shift(2, method);
			if (fi.mt) write_dos_date(o, fi.mt);
			else o.write_shift(4, 0);
			o.write_shift(-4, crcs[fcnt]);
			o.write_shift(4, outbuf.length);
			o.write_shift(4, fi.content.length);
			o.write_shift(2, namebuf.length);
			o.write_shift(2, 0);
			start_cd += o.length;
			out.push(o);
			start_cd += namebuf.length;
			out.push(namebuf);
			start_cd += outbuf.length;
			out.push(outbuf);
			o = new_buf(46);
			o.write_shift(4, 33639248);
			o.write_shift(2, 0);
			o.write_shift(2, 20);
			o.write_shift(2, flags);
			o.write_shift(2, method);
			o.write_shift(4, 0);
			o.write_shift(-4, crcs[fcnt]);
			o.write_shift(4, outbuf.length);
			o.write_shift(4, fi.content.length);
			o.write_shift(2, namebuf.length);
			o.write_shift(2, 0);
			o.write_shift(2, 0);
			o.write_shift(2, 0);
			o.write_shift(2, 0);
			o.write_shift(4, 0);
			o.write_shift(4, start);
			sz_cd += o.l;
			cdirs.push(o);
			sz_cd += namebuf.length;
			cdirs.push(namebuf);
			++fcnt;
		}
		o = new_buf(22);
		o.write_shift(4, 0x6054b50);
		o.write_shift(2, 0);
		o.write_shift(2, 0);
		o.write_shift(2, fcnt);
		o.write_shift(2, fcnt);
		o.write_shift(4, sz_cd);
		o.write_shift(4, start_cd);
		o.write_shift(2, 0);
		return bconcat([
			bconcat(out),
			bconcat(cdirs),
			o
		]);
	}
	var ContentTypeMap = {
		"htm": "text/html",
		"xml": "text/xml",
		"gif": "image/gif",
		"jpg": "image/jpeg",
		"png": "image/png",
		"mso": "application/x-mso",
		"thmx": "application/vnd.ms-officetheme",
		"sh33tj5": "application/octet-stream"
	};
	function get_content_type(fi, fp) {
		if (fi.ctype) return fi.ctype;
		var ext = fi.name || "", m = ext.match(/\.([^\.]+)$/);
		if (m && ContentTypeMap[m[1]]) return ContentTypeMap[m[1]];
		if (fp) {
			m = (ext = fp).match(/[\.\\]([^\.\\])+$/);
			if (m && ContentTypeMap[m[1]]) return ContentTypeMap[m[1]];
		}
		return "application/octet-stream";
	}
	function write_base64_76(bstr) {
		var data = Base64_encode(bstr);
		var o = [];
		for (var i = 0; i < data.length; i += 76) o.push(data.slice(i, i + 76));
		return o.join("\r\n") + "\r\n";
	}
	function write_quoted_printable(text) {
		var encoded = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7E-\xFF=]/g, function(c) {
			var w = c.charCodeAt(0).toString(16).toUpperCase();
			return "=" + (w.length == 1 ? "0" + w : w);
		});
		encoded = encoded.replace(/ $/gm, "=20").replace(/\t$/gm, "=09");
		if (encoded.charAt(0) == "\n") encoded = "=0D" + encoded.slice(1);
		encoded = encoded.replace(/\r(?!\n)/gm, "=0D").replace(/\n\n/gm, "\n=0A").replace(/([^\r\n])\n/gm, "$1=0A");
		var o = [], split = encoded.split("\r\n");
		for (var si = 0; si < split.length; ++si) {
			var str = split[si];
			if (str.length == 0) {
				o.push("");
				continue;
			}
			for (var i = 0; i < str.length;) {
				var end = 76;
				var tmp = str.slice(i, i + end);
				if (tmp.charAt(end - 1) == "=") end--;
				else if (tmp.charAt(end - 2) == "=") end -= 2;
				else if (tmp.charAt(end - 3) == "=") end -= 3;
				tmp = str.slice(i, i + end);
				i += end;
				if (i < str.length) tmp += "=";
				o.push(tmp);
			}
		}
		return o.join("\r\n");
	}
	function parse_quoted_printable(data) {
		var o = [];
		for (var di = 0; di < data.length; ++di) {
			var line = data[di];
			while (di <= data.length && line.charAt(line.length - 1) == "=") line = line.slice(0, line.length - 1) + data[++di];
			o.push(line);
		}
		for (var oi = 0; oi < o.length; ++oi) o[oi] = o[oi].replace(/[=][0-9A-Fa-f]{2}/g, function($$) {
			return String.fromCharCode(parseInt($$.slice(1), 16));
		});
		return s2a(o.join("\r\n"));
	}
	function parse_mime(cfb, data, root) {
		var fname = "", cte = "", ctype = "", fdata;
		var di = 0;
		for (; di < 10; ++di) {
			var line = data[di];
			if (!line || line.match(/^\s*$/)) break;
			var m = line.match(/^(.*?):\s*([^\s].*)$/);
			if (m) switch (m[1].toLowerCase()) {
				case "content-location":
					fname = m[2].trim();
					break;
				case "content-type":
					ctype = m[2].trim();
					break;
				case "content-transfer-encoding": cte = m[2].trim();
			}
		}
		++di;
		switch (cte.toLowerCase()) {
			case "base64":
				fdata = s2a(Base64_decode(data.slice(di).join("")));
				break;
			case "quoted-printable":
				fdata = parse_quoted_printable(data.slice(di));
				break;
			default: throw new Error("Unsupported Content-Transfer-Encoding " + cte);
		}
		var file = cfb_add(cfb, fname.slice(root.length), fdata, { unsafe: true });
		if (ctype) file.ctype = ctype;
	}
	function parse_mad(file, options) {
		if (a2s(file.slice(0, 13)).toLowerCase() != "mime-version:") throw new Error("Unsupported MAD header");
		var root = options && options.root || "";
		var data = (has_buf && Buffer.isBuffer(file) ? file.toString("binary") : a2s(file)).split("\r\n");
		var di = 0, row = "";
		for (di = 0; di < data.length; ++di) {
			row = data[di];
			if (!/^Content-Location:/i.test(row)) continue;
			row = row.slice(row.indexOf("file"));
			if (!root) root = row.slice(0, row.lastIndexOf("/") + 1);
			if (row.slice(0, root.length) == root) continue;
			while (root.length > 0) {
				root = root.slice(0, root.length - 1);
				root = root.slice(0, root.lastIndexOf("/") + 1);
				if (row.slice(0, root.length) == root) break;
			}
		}
		var mboundary = (data[1] || "").match(/boundary="(.*?)"/);
		if (!mboundary) throw new Error("MAD cannot find boundary");
		var boundary = "--" + (mboundary[1] || "");
		var o = {
			FileIndex: [],
			FullPaths: []
		};
		init_cfb(o);
		var start_di, fcnt = 0;
		for (di = 0; di < data.length; ++di) {
			var line = data[di];
			if (line !== boundary && line !== boundary + "--") continue;
			if (fcnt++) parse_mime(o, data.slice(start_di, di), root);
			start_di = di;
		}
		return o;
	}
	function write_mad(cfb, options) {
		var opts = options || {};
		var boundary = opts.boundary || "SheetJS";
		boundary = "------=" + boundary;
		var out = [
			"MIME-Version: 1.0",
			"Content-Type: multipart/related; boundary=\"" + boundary.slice(2) + "\"",
			"",
			"",
			""
		];
		var root = cfb.FullPaths[0], fp = root, fi = cfb.FileIndex[0];
		for (var i = 1; i < cfb.FullPaths.length; ++i) {
			fp = cfb.FullPaths[i].slice(root.length);
			fi = cfb.FileIndex[i];
			if (!fi.size || !fi.content || fp == "Sh33tJ5") continue;
			fp = fp.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7E-\xFF]/g, function(c) {
				return "_x" + c.charCodeAt(0).toString(16) + "_";
			}).replace(/[\u0080-\uFFFF]/g, function(u) {
				return "_u" + u.charCodeAt(0).toString(16) + "_";
			});
			var ca = fi.content;
			var cstr = has_buf && Buffer.isBuffer(ca) ? ca.toString("binary") : a2s(ca);
			var dispcnt = 0, L = Math.min(1024, cstr.length), cc = 0;
			for (var csl = 0; csl <= L; ++csl) if ((cc = cstr.charCodeAt(csl)) >= 32 && cc < 128) ++dispcnt;
			var qp = dispcnt >= L * 4 / 5;
			out.push(boundary);
			out.push("Content-Location: " + (opts.root || "file:///C:/SheetJS/") + fp);
			out.push("Content-Transfer-Encoding: " + (qp ? "quoted-printable" : "base64"));
			out.push("Content-Type: " + get_content_type(fi, fp));
			out.push("");
			out.push(qp ? write_quoted_printable(cstr) : write_base64_76(cstr));
		}
		out.push(boundary + "--\r\n");
		return out.join("\r\n");
	}
	function cfb_new(opts) {
		var o = {};
		init_cfb(o, opts);
		return o;
	}
	function cfb_add(cfb, name, content, opts) {
		var unsafe = opts && opts.unsafe;
		if (!unsafe) init_cfb(cfb);
		var file = !unsafe && CFB.find(cfb, name);
		if (!file) {
			var fpath = cfb.FullPaths[0];
			if (name.slice(0, fpath.length) == fpath) fpath = name;
			else {
				if (fpath.slice(-1) != "/") fpath += "/";
				fpath = (fpath + name).replace("//", "/");
			}
			file = {
				name: filename(name),
				type: 2
			};
			cfb.FileIndex.push(file);
			cfb.FullPaths.push(fpath);
			if (!unsafe) CFB.utils.cfb_gc(cfb);
		}
		file.content = content;
		file.size = content ? content.length : 0;
		if (opts) {
			if (opts.CLSID) file.clsid = opts.CLSID;
			if (opts.mt) file.mt = opts.mt;
			if (opts.ct) file.ct = opts.ct;
		}
		return file;
	}
	function cfb_del(cfb, name) {
		init_cfb(cfb);
		var file = CFB.find(cfb, name);
		if (file) {
			for (var j = 0; j < cfb.FileIndex.length; ++j) if (cfb.FileIndex[j] == file) {
				cfb.FileIndex.splice(j, 1);
				cfb.FullPaths.splice(j, 1);
				return true;
			}
		}
		return false;
	}
	function cfb_mov(cfb, old_name, new_name) {
		init_cfb(cfb);
		var file = CFB.find(cfb, old_name);
		if (file) {
			for (var j = 0; j < cfb.FileIndex.length; ++j) if (cfb.FileIndex[j] == file) {
				cfb.FileIndex[j].name = filename(new_name);
				cfb.FullPaths[j] = new_name;
				return true;
			}
		}
		return false;
	}
	function cfb_gc(cfb) {
		rebuild_cfb(cfb, true);
	}
	exports.find = find;
	exports.read = read;
	exports.parse = parse;
	exports.write = write;
	exports.writeFile = write_file;
	exports.utils = {
		cfb_new,
		cfb_add,
		cfb_del,
		cfb_mov,
		cfb_gc,
		ReadShift,
		CheckField,
		prep_blob,
		bconcat,
		use_zlib,
		_deflateRaw: _deflate,
		_inflateRaw: _inflate,
		consts
	};
	return exports;
})();
function read_binary(path) {
	if (typeof Deno !== "undefined") return Deno.readFileSync(path);
	if (typeof $ !== "undefined" && typeof File !== "undefined" && typeof Folder !== "undefined") try {
		var infile = File(path);
		infile.open("r");
		infile.encoding = "binary";
		var data = infile.read();
		infile.close();
		return data;
	} catch (e) {
		if (!e.message || !e.message.match(/onstruct/)) throw e;
	}
	throw new Error("Cannot access file " + path);
}
function keys(o) {
	var ks = Object.keys(o), o2 = [];
	for (var i = 0; i < ks.length; ++i) if (Object.prototype.hasOwnProperty.call(o, ks[i])) o2.push(ks[i]);
	return o2;
}
function evert(obj) {
	var o = [], K = keys(obj);
	for (var i = 0; i !== K.length; ++i) o[obj[K[i]]] = K[i];
	return o;
}
var basedate = /*#__PURE__*/ new Date(1899, 11, 30, 0, 0, 0);
function datenum(v, date1904) {
	var epoch = /*#__PURE__*/ v.getTime();
	if (date1904) epoch -= 1263168e5;
	var dnthresh = /*#__PURE__*/ basedate.getTime() + (/*#__PURE__*/ v.getTimezoneOffset() - /*#__PURE__*/ basedate.getTimezoneOffset()) * 6e4;
	return (epoch - dnthresh) / 864e5;
}
var refdate = /*#__PURE__*/ new Date();
var dnthresh = /*#__PURE__*/ basedate.getTime() + (/*#__PURE__*/ refdate.getTimezoneOffset() - /*#__PURE__*/ basedate.getTimezoneOffset()) * 6e4;
var refoffset = /*#__PURE__*/ refdate.getTimezoneOffset();
function numdate(v) {
	var out = /* @__PURE__ */ new Date();
	out.setTime(v * 24 * 60 * 60 * 1e3 + dnthresh);
	if (out.getTimezoneOffset() !== refoffset) out.setTime(out.getTime() + (out.getTimezoneOffset() - refoffset) * 6e4);
	return out;
}
function parse_isodur(s) {
	var sec = 0, mt = 0, time = false;
	var m = s.match(/P([0-9\.]+Y)?([0-9\.]+M)?([0-9\.]+D)?T([0-9\.]+H)?([0-9\.]+M)?([0-9\.]+S)?/);
	if (!m) throw new Error("|" + s + "| is not an ISO8601 Duration");
	for (var i = 1; i != m.length; ++i) {
		if (!m[i]) continue;
		mt = 1;
		if (i > 3) time = true;
		switch (m[i].slice(m[i].length - 1)) {
			case "Y": throw new Error("Unsupported ISO Duration Field: " + m[i].slice(m[i].length - 1));
			case "D": mt *= 24;
			case "H": mt *= 60;
			case "M": if (!time) throw new Error("Unsupported ISO Duration Field: M");
			else mt *= 60;
		}
		sec += mt * parseInt(m[i], 10);
	}
	return sec;
}
var good_pd_date_1 = /*#__PURE__*/ new Date("2017-02-19T19:06:09.000Z");
var good_pd_date = /*#__PURE__*/ isNaN(/*#__PURE__*/ good_pd_date_1.getFullYear()) ? /*#__PURE__*/ new Date("2/19/17") : good_pd_date_1;
var good_pd = /*#__PURE__*/ good_pd_date.getFullYear() == 2017;
function parseDate(str, fixdate) {
	var d = new Date(str);
	if (good_pd) {
		if (fixdate > 0) d.setTime(d.getTime() + d.getTimezoneOffset() * 60 * 1e3);
		else if (fixdate < 0) d.setTime(d.getTime() - d.getTimezoneOffset() * 60 * 1e3);
		return d;
	}
	if (str instanceof Date) return str;
	if (good_pd_date.getFullYear() == 1917 && !isNaN(d.getFullYear())) {
		var s = d.getFullYear();
		if (str.indexOf("" + s) > -1) return d;
		d.setFullYear(d.getFullYear() + 100);
		return d;
	}
	var n = str.match(/\d+/g) || [
		"2017",
		"2",
		"19",
		"0",
		"0",
		"0"
	];
	var out = new Date(+n[0], +n[1] - 1, +n[2], +n[3] || 0, +n[4] || 0, +n[5] || 0);
	if (str.indexOf("Z") > -1) out = /* @__PURE__ */ new Date(out.getTime() - out.getTimezoneOffset() * 60 * 1e3);
	return out;
}
function cc2str(arr, debomit) {
	if (has_buf && Buffer.isBuffer(arr)) {
		if (debomit) {
			if (arr[0] == 255 && arr[1] == 254) return utf8write(arr.slice(2).toString("utf16le"));
			if (arr[1] == 254 && arr[2] == 255) return utf8write(utf16beread(arr.slice(2).toString("binary")));
		}
		return arr.toString("binary");
	}
	if (typeof TextDecoder !== "undefined") try {
		if (debomit) {
			if (arr[0] == 255 && arr[1] == 254) return utf8write(new TextDecoder("utf-16le").decode(arr.slice(2)));
			if (arr[0] == 254 && arr[1] == 255) return utf8write(new TextDecoder("utf-16be").decode(arr.slice(2)));
		}
		var rev = {
			"€": "",
			"‚": "",
			"ƒ": "",
			"„": "",
			"…": "",
			"†": "",
			"‡": "",
			"ˆ": "",
			"‰": "",
			"Š": "",
			"‹": "",
			"Œ": "",
			"Ž": "",
			"‘": "",
			"’": "",
			"“": "",
			"”": "",
			"•": "",
			"–": "",
			"—": "",
			"˜": "",
			"™": "",
			"š": "",
			"›": "",
			"œ": "",
			"ž": "",
			"Ÿ": ""
		};
		if (Array.isArray(arr)) arr = new Uint8Array(arr);
		return new TextDecoder("latin1").decode(arr).replace(/[€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, function(c) {
			return rev[c] || c;
		});
	} catch (e) {}
	var o = [];
	for (var i = 0; i != arr.length; ++i) o.push(String.fromCharCode(arr[i]));
	return o.join("");
}
function dup(o) {
	if (typeof JSON != "undefined" && !Array.isArray(o)) return JSON.parse(JSON.stringify(o));
	if (typeof o != "object" || o == null) return o;
	if (o instanceof Date) return new Date(o.getTime());
	var out = {};
	for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = dup(o[k]);
	return out;
}
function fill(c, l) {
	var o = "";
	while (o.length < l) o += c;
	return o;
}
function fuzzynum(s) {
	var v = Number(s);
	if (!isNaN(v)) return isFinite(v) ? v : NaN;
	if (!/\d/.test(s)) return v;
	var wt = 1;
	var ss = s.replace(/([\d]),([\d])/g, "$1$2").replace(/[$]/g, "").replace(/[%]/g, function() {
		wt *= 100;
		return "";
	});
	if (!isNaN(v = Number(ss))) return v / wt;
	ss = ss.replace(/[(](.*)[)]/, function($$, $1) {
		wt = -wt;
		return $1;
	});
	if (!isNaN(v = Number(ss))) return v / wt;
	return v;
}
var lower_months = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december"
];
function fuzzydate(s) {
	var o = new Date(s), n = /* @__PURE__ */ new Date(NaN);
	var y = o.getYear(), m = o.getMonth(), d = o.getDate();
	if (isNaN(d)) return n;
	var lower = s.toLowerCase();
	if (lower.match(/jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/)) {
		lower = lower.replace(/[^a-z]/g, "").replace(/([^a-z]|^)[ap]m?([^a-z]|$)/, "");
		if (lower.length > 3 && lower_months.indexOf(lower) == -1) return n;
	} else if (lower.match(/[a-z]/)) return n;
	if (y < 0 || y > 8099) return n;
	if ((m > 0 || d > 1) && y != 101) return o;
	if (s.match(/[^-0-9:,\/\\]/)) return n;
	return o;
}
var split_regex = /*#__PURE__*/ (function() {
	var safe_split_regex = "abacaba".split(/(:?b)/i).length == 5;
	return function split_regex(str, re, def) {
		if (safe_split_regex || typeof re == "string") return str.split(re);
		var p = str.split(re), o = [p[0]];
		for (var i = 1; i < p.length; ++i) {
			o.push(def);
			o.push(p[i]);
		}
		return o;
	};
})();
function getdatastr(data) {
	if (!data) return null;
	if (data.content && data.type) return cc2str(data.content, true);
	if (data.data) return debom(data.data);
	if (data.asNodeBuffer && has_buf) return debom(data.asNodeBuffer().toString("binary"));
	if (data.asBinary) return debom(data.asBinary());
	if (data._data && data._data.getContent) return debom(cc2str(Array.prototype.slice.call(data._data.getContent(), 0)));
	return null;
}
function getdatabin(data) {
	if (!data) return null;
	if (data.data) return char_codes(data.data);
	if (data.asNodeBuffer && has_buf) return data.asNodeBuffer();
	if (data._data && data._data.getContent) {
		var o = data._data.getContent();
		if (typeof o == "string") return char_codes(o);
		return Array.prototype.slice.call(o);
	}
	if (data.content && data.type) return data.content;
	return null;
}
function getdata(data) {
	return data && data.name.slice(-4) === ".bin" ? getdatabin(data) : getdatastr(data);
}
function safegetzipfile(zip, file) {
	var k = zip.FullPaths || keys(zip.files);
	var f = file.toLowerCase().replace(/[\/]/g, "\\"), g = f.replace(/\\/g, "/");
	for (var i = 0; i < k.length; ++i) {
		var n = k[i].replace(/^Root Entry[\/]/, "").toLowerCase();
		if (f == n || g == n) return zip.files ? zip.files[k[i]] : zip.FileIndex[i];
	}
	return null;
}
function getzipfile(zip, file) {
	var o = safegetzipfile(zip, file);
	if (o == null) throw new Error("Cannot find file " + file + " in zip");
	return o;
}
function getzipdata(zip, file, safe) {
	if (!safe) return getdata(getzipfile(zip, file));
	if (!file) return null;
	try {
		return getzipdata(zip, file);
	} catch (e) {
		return null;
	}
}
function getzipstr(zip, file, safe) {
	if (!safe) return getdatastr(getzipfile(zip, file));
	if (!file) return null;
	try {
		return getzipstr(zip, file);
	} catch (e) {
		return null;
	}
}
function getzipbin(zip, file, safe) {
	if (!safe) return getdatabin(getzipfile(zip, file));
	if (!file) return null;
	try {
		return getzipbin(zip, file);
	} catch (e) {
		return null;
	}
}
function zipentries(zip) {
	var k = zip.FullPaths || keys(zip.files), o = [];
	for (var i = 0; i < k.length; ++i) if (k[i].slice(-1) != "/") o.push(k[i].replace(/^Root Entry[\/]/, ""));
	return o.sort();
}
function zip_add_file(zip, path, content) {
	if (zip.FullPaths) {
		if (typeof content == "string") {
			var res;
			if (has_buf) res = Buffer_from(content);
			else res = utf8decode(content);
			return CFB.utils.cfb_add(zip, path, res);
		}
		CFB.utils.cfb_add(zip, path, content);
	} else zip.file(path, content);
}
function zip_read(d, o) {
	switch (o.type) {
		case "base64": return CFB.read(d, { type: "base64" });
		case "binary": return CFB.read(d, { type: "binary" });
		case "buffer":
		case "array": return CFB.read(d, { type: "buffer" });
	}
	throw new Error("Unrecognized type " + o.type);
}
function resolve_path(path, base) {
	if (path.charAt(0) == "/") return path.slice(1);
	var result = base.split("/");
	if (base.slice(-1) != "/") result.pop();
	var target = path.split("/");
	while (target.length !== 0) {
		var step = target.shift();
		if (step === "..") result.pop();
		else if (step !== ".") result.push(step);
	}
	return result.join("/");
}
var XML_HEADER = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n";
var attregexg = /([^"\s?>\/]+)\s*=\s*((?:")([^"]*)(?:")|(?:')([^']*)(?:')|([^'">\s]+))/g;
var tagregex1 = /<[\/\?]?[a-zA-Z0-9:_-]+(?:\s+[^"\s?>\/]+\s*=\s*(?:"[^"]*"|'[^']*'|[^'">\s=]+))*\s*[\/\?]?>/gm;
var tagregex = /*#__PURE__*/ XML_HEADER.match(tagregex1) ? tagregex1 : /<[^>]*>/g;
var nsregex = /<\w*:/;
var nsregex2 = /<(\/?)\w+:/;
function parsexmltag(tag, skip_root, skip_LC) {
	var z = {};
	var eq = 0, c = 0;
	for (; eq !== tag.length; ++eq) if ((c = tag.charCodeAt(eq)) === 32 || c === 10 || c === 13) break;
	if (!skip_root) z[0] = tag.slice(0, eq);
	if (eq === tag.length) return z;
	var m = tag.match(attregexg), j = 0, v = "", i = 0, q = "", cc = "", quot = 1;
	if (m) for (i = 0; i != m.length; ++i) {
		cc = m[i];
		for (c = 0; c != cc.length; ++c) if (cc.charCodeAt(c) === 61) break;
		q = cc.slice(0, c).trim();
		while (cc.charCodeAt(c + 1) == 32) ++c;
		quot = (eq = cc.charCodeAt(c + 1)) == 34 || eq == 39 ? 1 : 0;
		v = cc.slice(c + 1 + quot, cc.length - quot);
		for (j = 0; j != q.length; ++j) if (q.charCodeAt(j) === 58) break;
		if (j === q.length) {
			if (q.indexOf("_") > 0) q = q.slice(0, q.indexOf("_"));
			z[q] = v;
			if (!skip_LC) z[q.toLowerCase()] = v;
		} else {
			var k = (j === 5 && q.slice(0, 5) === "xmlns" ? "xmlns" : "") + q.slice(j + 1);
			if (z[k] && q.slice(j - 3, j) == "ext") continue;
			z[k] = v;
			if (!skip_LC) z[k.toLowerCase()] = v;
		}
	}
	return z;
}
function strip_ns(x) {
	return x.replace(nsregex2, "<$1");
}
var encodings = {
	"&quot;": "\"",
	"&apos;": "'",
	"&gt;": ">",
	"&lt;": "<",
	"&amp;": "&"
};
var rencoding = /*#__PURE__*/ evert(encodings);
var unescapexml = /*#__PURE__*/ (function() {
	var encregex = /&(?:quot|apos|gt|lt|amp|#x?([\da-fA-F]+));/gi, coderegex = /_x([\da-fA-F]{4})_/gi;
	return function unescapexml(text) {
		var s = text + "", i = s.indexOf("<![CDATA[");
		if (i == -1) return s.replace(encregex, function($$, $1) {
			return encodings[$$] || String.fromCharCode(parseInt($1, $$.indexOf("x") > -1 ? 16 : 10)) || $$;
		}).replace(coderegex, function(m, c) {
			return String.fromCharCode(parseInt(c, 16));
		});
		var j = s.indexOf("]]>");
		return unescapexml(s.slice(0, i)) + s.slice(i + 9, j) + unescapexml(s.slice(j + 3));
	};
})();
var decregex = /[&<>'"]/g;
var htmlcharegex = /[\u0000-\u001f]/g;
function escapehtml(text) {
	return (text + "").replace(decregex, function(y) {
		return rencoding[y];
	}).replace(/\n/g, "<br/>").replace(htmlcharegex, function(s) {
		return "&#x" + ("000" + s.charCodeAt(0).toString(16)).slice(-4) + ";";
	});
}
var xlml_fixstr = /*#__PURE__*/ (function() {
	var entregex = /&#(\d+);/g;
	function entrepl($$, $1) {
		return String.fromCharCode(parseInt($1, 10));
	}
	return function xlml_fixstr(str) {
		return str.replace(entregex, entrepl);
	};
})();
function parsexmlbool(value) {
	switch (value) {
		case 1:
		case true:
		case "1":
		case "true":
		case "TRUE": return true;
		default: return false;
	}
}
function utf8reada(orig) {
	var out = "", i = 0, c = 0, d = 0, e = 0, f = 0, w = 0;
	while (i < orig.length) {
		c = orig.charCodeAt(i++);
		if (c < 128) {
			out += String.fromCharCode(c);
			continue;
		}
		d = orig.charCodeAt(i++);
		if (c > 191 && c < 224) {
			f = (c & 31) << 6;
			f |= d & 63;
			out += String.fromCharCode(f);
			continue;
		}
		e = orig.charCodeAt(i++);
		if (c < 240) {
			out += String.fromCharCode((c & 15) << 12 | (d & 63) << 6 | e & 63);
			continue;
		}
		f = orig.charCodeAt(i++);
		w = ((c & 7) << 18 | (d & 63) << 12 | (e & 63) << 6 | f & 63) - 65536;
		out += String.fromCharCode(55296 + (w >>> 10 & 1023));
		out += String.fromCharCode(56320 + (w & 1023));
	}
	return out;
}
function utf8readb(data) {
	var out = new_raw_buf(2 * data.length), w, i, j = 1, k = 0, ww = 0, c;
	for (i = 0; i < data.length; i += j) {
		j = 1;
		if ((c = data.charCodeAt(i)) < 128) w = c;
		else if (c < 224) {
			w = (c & 31) * 64 + (data.charCodeAt(i + 1) & 63);
			j = 2;
		} else if (c < 240) {
			w = (c & 15) * 4096 + (data.charCodeAt(i + 1) & 63) * 64 + (data.charCodeAt(i + 2) & 63);
			j = 3;
		} else {
			j = 4;
			w = (c & 7) * 262144 + (data.charCodeAt(i + 1) & 63) * 4096 + (data.charCodeAt(i + 2) & 63) * 64 + (data.charCodeAt(i + 3) & 63);
			w -= 65536;
			ww = 55296 + (w >>> 10 & 1023);
			w = 56320 + (w & 1023);
		}
		if (ww !== 0) {
			out[k++] = ww & 255;
			out[k++] = ww >>> 8;
			ww = 0;
		}
		out[k++] = w % 256;
		out[k++] = w >>> 8;
	}
	return out.slice(0, k).toString("ucs2");
}
function utf8readc(data) {
	return Buffer_from(data, "binary").toString("utf8");
}
var utf8corpus = "foo bar bazâð£";
var utf8read = has_buf && (/*#__PURE__*/ utf8readc(utf8corpus) == /*#__PURE__*/ utf8reada(utf8corpus) && utf8readc || /*#__PURE__*/ utf8readb(utf8corpus) == /*#__PURE__*/ utf8reada(utf8corpus) && utf8readb) || utf8reada;
var utf8write = has_buf ? function(data) {
	return Buffer_from(data, "utf8").toString("binary");
} : function(orig) {
	var out = [], i = 0, c = 0, d = 0;
	while (i < orig.length) {
		c = orig.charCodeAt(i++);
		switch (true) {
			case c < 128:
				out.push(String.fromCharCode(c));
				break;
			case c < 2048:
				out.push(String.fromCharCode(192 + (c >> 6)));
				out.push(String.fromCharCode(128 + (c & 63)));
				break;
			case c >= 55296 && c < 57344:
				c -= 55296;
				d = orig.charCodeAt(i++) - 56320 + (c << 10);
				out.push(String.fromCharCode(240 + (d >> 18 & 7)));
				out.push(String.fromCharCode(144 + (d >> 12 & 63)));
				out.push(String.fromCharCode(128 + (d >> 6 & 63)));
				out.push(String.fromCharCode(128 + (d & 63)));
				break;
			default:
				out.push(String.fromCharCode(224 + (c >> 12)));
				out.push(String.fromCharCode(128 + (c >> 6 & 63)));
				out.push(String.fromCharCode(128 + (c & 63)));
		}
	}
	return out.join("");
};
var matchtag = /*#__PURE__*/ (function() {
	var mtcache = {};
	return function matchtag(f, g) {
		var t = f + "|" + (g || "");
		if (mtcache[t]) return mtcache[t];
		return mtcache[t] = new RegExp("<(?:\\w+:)?" + f + "(?: xml:space=\"preserve\")?(?:[^>]*)>([\\s\\S]*?)</(?:\\w+:)?" + f + ">", g || "");
	};
})();
var htmldecode = /*#__PURE__*/ (function() {
	var entities = [
		["nbsp", " "],
		["middot", "·"],
		["quot", "\""],
		["apos", "'"],
		["gt", ">"],
		["lt", "<"],
		["amp", "&"]
	].map(function(x) {
		return [new RegExp("&" + x[0] + ";", "ig"), x[1]];
	});
	return function htmldecode(str) {
		var o = str.replace(/^[\t\n\r ]+/, "").replace(/[\t\n\r ]+$/, "").replace(/>\s+/g, ">").replace(/\s+</g, "<").replace(/[\t\n\r ]+/g, " ").replace(/<\s*[bB][rR]\s*\/?>/g, "\n").replace(/<[^>]*>/g, "");
		for (var i = 0; i < entities.length; ++i) o = o.replace(entities[i][0], entities[i][1]);
		return o;
	};
})();
var vtregex = /*#__PURE__*/ (function() {
	var vt_cache = {};
	return function vt_regex(bt) {
		if (vt_cache[bt] !== void 0) return vt_cache[bt];
		return vt_cache[bt] = new RegExp("<(?:vt:)?" + bt + ">([\\s\\S]*?)</(?:vt:)?" + bt + ">", "g");
	};
})();
var vtvregex = /<\/?(?:vt:)?variant>/g;
var vtmregex = /<(?:vt:)([^>]*)>([\s\S]*)</;
function parseVector(data, opts) {
	var h = parsexmltag(data);
	var matches = data.match(vtregex(h.baseType)) || [];
	var res = [];
	if (matches.length != h.size) {
		if (opts.WTF) throw new Error("unexpected vector length " + matches.length + " != " + h.size);
		return res;
	}
	matches.forEach(function(x) {
		var v = x.replace(vtvregex, "").match(vtmregex);
		if (v) res.push({
			v: utf8read(v[2]),
			t: v[1]
		});
	});
	return res;
}
var wtregex = /(^\s|\s$|\n)/;
function wxt_helper(h) {
	return keys(h).map(function(k) {
		return " " + k + "=\"" + h[k] + "\"";
	}).join("");
}
function writextag(f, g, h) {
	return "<" + f + (h != null ? wxt_helper(h) : "") + (g != null ? (g.match(wtregex) ? " xml:space=\"preserve\"" : "") + ">" + g + "</" + f : "/") + ">";
}
function xlml_normalize(d) {
	if (has_buf && Buffer.isBuffer(d)) return d.toString("utf8");
	if (typeof d === "string") return d;
	if (typeof Uint8Array !== "undefined" && d instanceof Uint8Array) return utf8read(a2s(ab2a(d)));
	throw new Error("Bad input format: expected Buffer or string");
}
var xlmlregex = /<(\/?)([^\s?><!\/:]*:|)([^\s?<>:\/]+)(?:[\s?:\/][^>]*)?>/gm;
var XMLNS = {
	CORE_PROPS: "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
	CUST_PROPS: "http://schemas.openxmlformats.org/officeDocument/2006/custom-properties",
	EXT_PROPS: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties",
	CT: "http://schemas.openxmlformats.org/package/2006/content-types",
	RELS: "http://schemas.openxmlformats.org/package/2006/relationships",
	TCMNT: "http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments",
	"dc": "http://purl.org/dc/elements/1.1/",
	"dcterms": "http://purl.org/dc/terms/",
	"dcmitype": "http://purl.org/dc/dcmitype/",
	"mx": "http://schemas.microsoft.com/office/mac/excel/2008/main",
	"r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
	"sjs": "http://schemas.openxmlformats.org/package/2006/sheetjs/core-properties",
	"vt": "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes",
	"xsi": "http://www.w3.org/2001/XMLSchema-instance",
	"xsd": "http://www.w3.org/2001/XMLSchema"
};
var XMLNS_main = [
	"http://schemas.openxmlformats.org/spreadsheetml/2006/main",
	"http://purl.oclc.org/ooxml/spreadsheetml/main",
	"http://schemas.microsoft.com/office/excel/2006/main",
	"http://schemas.microsoft.com/office/excel/2006/2"
];
function read_double_le(b, idx) {
	var s = 1 - 2 * (b[idx + 7] >>> 7);
	var e = ((b[idx + 7] & 127) << 4) + (b[idx + 6] >>> 4 & 15);
	var m = b[idx + 6] & 15;
	for (var i = 5; i >= 0; --i) m = m * 256 + b[idx + i];
	if (e == 2047) return m == 0 ? s * 1e400 : NaN;
	if (e == 0) e = -1022;
	else {
		e -= 1023;
		m += Math.pow(2, 52);
	}
	return s * Math.pow(2, e - 52) * m;
}
function write_double_le(b, v, idx) {
	var bs = (v < 0 || 1 / v == -1e400 ? 1 : 0) << 7, e = 0, m = 0;
	var av = bs ? -v : v;
	if (!isFinite(av)) {
		e = 2047;
		m = isNaN(v) ? 26985 : 0;
	} else if (av == 0) e = m = 0;
	else {
		e = Math.floor(Math.log(av) / Math.LN2);
		m = av * Math.pow(2, 52 - e);
		if (e <= -1023 && (!isFinite(m) || m < Math.pow(2, 52))) e = -1022;
		else {
			m -= Math.pow(2, 52);
			e += 1023;
		}
	}
	for (var i = 0; i <= 5; ++i, m /= 256) b[idx + i] = m & 255;
	b[idx + 6] = (e & 15) << 4 | m & 15;
	b[idx + 7] = e >> 4 | bs;
}
var ___toBuffer = function(bufs) {
	var x = [], w = 10240;
	for (var i = 0; i < bufs[0].length; ++i) if (bufs[0][i]) for (var j = 0, L = bufs[0][i].length; j < L; j += w) x.push.apply(x, bufs[0][i].slice(j, j + w));
	return x;
};
var __toBuffer = has_buf ? function(bufs) {
	return bufs[0].length > 0 && Buffer.isBuffer(bufs[0][0]) ? Buffer.concat(bufs[0].map(function(x) {
		return Buffer.isBuffer(x) ? x : Buffer_from(x);
	})) : ___toBuffer(bufs);
} : ___toBuffer;
var ___utf16le = function(b, s, e) {
	var ss = [];
	for (var i = s; i < e; i += 2) ss.push(String.fromCharCode(__readUInt16LE(b, i)));
	return ss.join("").replace(chr0, "");
};
var __utf16le = has_buf ? function(b, s, e) {
	if (!Buffer.isBuffer(b)) return ___utf16le(b, s, e);
	return b.toString("utf16le", s, e).replace(chr0, "");
} : ___utf16le;
var ___hexlify = function(b, s, l) {
	var ss = [];
	for (var i = s; i < s + l; ++i) ss.push(("0" + b[i].toString(16)).slice(-2));
	return ss.join("");
};
var __hexlify = has_buf ? function(b, s, l) {
	return Buffer.isBuffer(b) ? b.toString("hex", s, s + l) : ___hexlify(b, s, l);
} : ___hexlify;
var ___utf8 = function(b, s, e) {
	var ss = [];
	for (var i = s; i < e; i++) ss.push(String.fromCharCode(__readUInt8(b, i)));
	return ss.join("");
};
var __utf8 = has_buf ? function utf8_b(b, s, e) {
	return Buffer.isBuffer(b) ? b.toString("utf8", s, e) : ___utf8(b, s, e);
} : ___utf8;
var ___lpstr = function(b, i) {
	var len = __readUInt32LE(b, i);
	return len > 0 ? __utf8(b, i + 4, i + 4 + len - 1) : "";
};
var __lpstr = ___lpstr;
var ___cpstr = function(b, i) {
	var len = __readUInt32LE(b, i);
	return len > 0 ? __utf8(b, i + 4, i + 4 + len - 1) : "";
};
var __cpstr = ___cpstr;
var ___lpwstr = function(b, i) {
	var len = 2 * __readUInt32LE(b, i);
	return len > 0 ? __utf8(b, i + 4, i + 4 + len - 1) : "";
};
var __lpwstr = ___lpwstr;
var ___lpp4 = function lpp4_(b, i) {
	var len = __readUInt32LE(b, i);
	return len > 0 ? __utf16le(b, i + 4, i + 4 + len) : "";
};
var __lpp4 = ___lpp4;
var ___8lpp4 = function(b, i) {
	var len = __readUInt32LE(b, i);
	return len > 0 ? __utf8(b, i + 4, i + 4 + len) : "";
};
var __8lpp4 = ___8lpp4;
var ___double = function(b, idx) {
	return read_double_le(b, idx);
};
var __double = ___double;
var is_buf = function is_buf_a(a) {
	return Array.isArray(a) || typeof Uint8Array !== "undefined" && a instanceof Uint8Array;
};
if (has_buf) {
	__lpstr = function lpstr_b(b, i) {
		if (!Buffer.isBuffer(b)) return ___lpstr(b, i);
		var len = b.readUInt32LE(i);
		return len > 0 ? b.toString("utf8", i + 4, i + 4 + len - 1) : "";
	};
	__cpstr = function cpstr_b(b, i) {
		if (!Buffer.isBuffer(b)) return ___cpstr(b, i);
		var len = b.readUInt32LE(i);
		return len > 0 ? b.toString("utf8", i + 4, i + 4 + len - 1) : "";
	};
	__lpwstr = function lpwstr_b(b, i) {
		if (!Buffer.isBuffer(b)) return ___lpwstr(b, i);
		var len = 2 * b.readUInt32LE(i);
		return b.toString("utf16le", i + 4, i + 4 + len - 1);
	};
	__lpp4 = function lpp4_b(b, i) {
		if (!Buffer.isBuffer(b)) return ___lpp4(b, i);
		var len = b.readUInt32LE(i);
		return b.toString("utf16le", i + 4, i + 4 + len);
	};
	__8lpp4 = function lpp4_8b(b, i) {
		if (!Buffer.isBuffer(b)) return ___8lpp4(b, i);
		var len = b.readUInt32LE(i);
		return b.toString("utf8", i + 4, i + 4 + len);
	};
	__double = function double_(b, i) {
		if (Buffer.isBuffer(b)) return b.readDoubleLE(i);
		return ___double(b, i);
	};
	is_buf = function is_buf_b(a) {
		return Buffer.isBuffer(a) || Array.isArray(a) || typeof Uint8Array !== "undefined" && a instanceof Uint8Array;
	};
}
var __readUInt8 = function(b, idx) {
	return b[idx];
};
var __readUInt16LE = function(b, idx) {
	return b[idx + 1] * 256 + b[idx];
};
var __readInt16LE = function(b, idx) {
	var u = b[idx + 1] * 256 + b[idx];
	return u < 32768 ? u : (65535 - u + 1) * -1;
};
var __readUInt32LE = function(b, idx) {
	return b[idx + 3] * (1 << 24) + (b[idx + 2] << 16) + (b[idx + 1] << 8) + b[idx];
};
var __readInt32LE = function(b, idx) {
	return b[idx + 3] << 24 | b[idx + 2] << 16 | b[idx + 1] << 8 | b[idx];
};
var __readInt32BE = function(b, idx) {
	return b[idx] << 24 | b[idx + 1] << 16 | b[idx + 2] << 8 | b[idx + 3];
};
function ReadShift(size, t) {
	var o = "", oI, oR, oo = [], w, vv, i, loc;
	switch (t) {
		case "dbcs":
			loc = this.l;
			if (has_buf && Buffer.isBuffer(this)) o = this.slice(this.l, this.l + 2 * size).toString("utf16le");
			else for (i = 0; i < size; ++i) {
				o += String.fromCharCode(__readUInt16LE(this, loc));
				loc += 2;
			}
			size *= 2;
			break;
		case "utf8":
			o = __utf8(this, this.l, this.l + size);
			break;
		case "utf16le":
			size *= 2;
			o = __utf16le(this, this.l, this.l + size);
			break;
		case "wstr": return ReadShift.call(this, size, "dbcs");
		case "lpstr-ansi":
			o = __lpstr(this, this.l);
			size = 4 + __readUInt32LE(this, this.l);
			break;
		case "lpstr-cp":
			o = __cpstr(this, this.l);
			size = 4 + __readUInt32LE(this, this.l);
			break;
		case "lpwstr":
			o = __lpwstr(this, this.l);
			size = 4 + 2 * __readUInt32LE(this, this.l);
			break;
		case "lpp4":
			size = 4 + __readUInt32LE(this, this.l);
			o = __lpp4(this, this.l);
			if (size & 2) size += 2;
			break;
		case "8lpp4":
			size = 4 + __readUInt32LE(this, this.l);
			o = __8lpp4(this, this.l);
			if (size & 3) size += 4 - (size & 3);
			break;
		case "cstr":
			size = 0;
			o = "";
			while ((w = __readUInt8(this, this.l + size++)) !== 0) oo.push(_getchar(w));
			o = oo.join("");
			break;
		case "_wstr":
			size = 0;
			o = "";
			while ((w = __readUInt16LE(this, this.l + size)) !== 0) {
				oo.push(_getchar(w));
				size += 2;
			}
			size += 2;
			o = oo.join("");
			break;
		case "dbcs-cont":
			o = "";
			loc = this.l;
			for (i = 0; i < size; ++i) {
				if (this.lens && this.lens.indexOf(loc) !== -1) {
					w = __readUInt8(this, loc);
					this.l = loc + 1;
					vv = ReadShift.call(this, size - i, w ? "dbcs-cont" : "sbcs-cont");
					return oo.join("") + vv;
				}
				oo.push(_getchar(__readUInt16LE(this, loc)));
				loc += 2;
			}
			o = oo.join("");
			size *= 2;
			break;
		case "cpstr":
		case "sbcs-cont":
			o = "";
			loc = this.l;
			for (i = 0; i != size; ++i) {
				if (this.lens && this.lens.indexOf(loc) !== -1) {
					w = __readUInt8(this, loc);
					this.l = loc + 1;
					vv = ReadShift.call(this, size - i, w ? "dbcs-cont" : "sbcs-cont");
					return oo.join("") + vv;
				}
				oo.push(_getchar(__readUInt8(this, loc)));
				loc += 1;
			}
			o = oo.join("");
			break;
		default: switch (size) {
			case 1:
				oI = __readUInt8(this, this.l);
				this.l++;
				return oI;
			case 2:
				oI = (t === "i" ? __readInt16LE : __readUInt16LE)(this, this.l);
				this.l += 2;
				return oI;
			case 4:
			case -4:
				if (t === "i" || (this[this.l + 3] & 128) === 0) {
					oI = (size > 0 ? __readInt32LE : __readInt32BE)(this, this.l);
					this.l += 4;
					return oI;
				} else {
					oR = __readUInt32LE(this, this.l);
					this.l += 4;
				}
				return oR;
			case 8:
			case -8: if (t === "f") {
				if (size == 8) oR = __double(this, this.l);
				else oR = __double([
					this[this.l + 7],
					this[this.l + 6],
					this[this.l + 5],
					this[this.l + 4],
					this[this.l + 3],
					this[this.l + 2],
					this[this.l + 1],
					this[this.l + 0]
				], 0);
				this.l += 8;
				return oR;
			} else size = 8;
			case 16: o = __hexlify(this, this.l, size);
		}
	}
	this.l += size;
	return o;
}
var __writeUInt32LE = function(b, val, idx) {
	b[idx] = val & 255;
	b[idx + 1] = val >>> 8 & 255;
	b[idx + 2] = val >>> 16 & 255;
	b[idx + 3] = val >>> 24 & 255;
};
var __writeInt32LE = function(b, val, idx) {
	b[idx] = val & 255;
	b[idx + 1] = val >> 8 & 255;
	b[idx + 2] = val >> 16 & 255;
	b[idx + 3] = val >> 24 & 255;
};
var __writeUInt16LE = function(b, val, idx) {
	b[idx] = val & 255;
	b[idx + 1] = val >>> 8 & 255;
};
function WriteShift(t, val, f) {
	var size = 0, i = 0;
	if (f === "dbcs") {
		for (i = 0; i != val.length; ++i) __writeUInt16LE(this, val.charCodeAt(i), this.l + 2 * i);
		size = 2 * val.length;
	} else if (f === "sbcs") {
		val = val.replace(/[^\x00-\x7F]/g, "_");
		for (i = 0; i != val.length; ++i) this[this.l + i] = val.charCodeAt(i) & 255;
		size = val.length;
	} else if (f === "hex") {
		for (; i < t; ++i) this[this.l++] = parseInt(val.slice(2 * i, 2 * i + 2), 16) || 0;
		return this;
	} else if (f === "utf16le") {
		var end = Math.min(this.l + t, this.length);
		for (i = 0; i < Math.min(val.length, t); ++i) {
			var cc = val.charCodeAt(i);
			this[this.l++] = cc & 255;
			this[this.l++] = cc >> 8;
		}
		while (this.l < end) this[this.l++] = 0;
		return this;
	} else switch (t) {
		case 1:
			size = 1;
			this[this.l] = val & 255;
			break;
		case 2:
			size = 2;
			this[this.l] = val & 255;
			val >>>= 8;
			this[this.l + 1] = val & 255;
			break;
		case 3:
			size = 3;
			this[this.l] = val & 255;
			val >>>= 8;
			this[this.l + 1] = val & 255;
			val >>>= 8;
			this[this.l + 2] = val & 255;
			break;
		case 4:
			size = 4;
			__writeUInt32LE(this, val, this.l);
			break;
		case 8:
			size = 8;
			if (f === "f") {
				write_double_le(this, val, this.l);
				break;
			}
		case 16: break;
		case -4:
			size = 4;
			__writeInt32LE(this, val, this.l);
	}
	this.l += size;
	return this;
}
function CheckField(hexstr, fld) {
	var m = __hexlify(this, this.l, hexstr.length >> 1);
	if (m !== hexstr) throw new Error(fld + "Expected " + hexstr + " saw " + m);
	this.l += hexstr.length >> 1;
}
function prep_blob(blob, pos) {
	blob.l = pos;
	blob.read_shift = ReadShift;
	blob.chk = CheckField;
	blob.write_shift = WriteShift;
}
function parsenoop(blob, length) {
	blob.l += length;
}
function new_buf(sz) {
	var o = new_raw_buf(sz);
	prep_blob(o, 0);
	return o;
}
function recordhopper(data, cb, opts) {
	if (!data) return;
	var tmpbyte, cntbyte, length;
	prep_blob(data, data.l || 0);
	var L = data.length, RT = 0, tgt = 0;
	while (data.l < L) {
		RT = data.read_shift(1);
		if (RT & 128) RT = (RT & 127) + ((data.read_shift(1) & 127) << 7);
		var R = XLSBRecordEnum[RT] || XLSBRecordEnum[65535];
		tmpbyte = data.read_shift(1);
		length = tmpbyte & 127;
		for (cntbyte = 1; cntbyte < 4 && tmpbyte & 128; ++cntbyte) length += ((tmpbyte = data.read_shift(1)) & 127) << 7 * cntbyte;
		tgt = data.l + length;
		var d = R.f && R.f(data, length, opts);
		data.l = tgt;
		if (cb(d, R, RT)) return;
	}
}
function buf_array() {
	var bufs = [], blksz = has_buf ? 256 : 2048;
	var newblk = function ba_newblk(sz) {
		var o = new_buf(sz);
		prep_blob(o, 0);
		return o;
	};
	var curbuf = newblk(blksz);
	var endbuf = function ba_endbuf() {
		if (!curbuf) return;
		if (curbuf.length > curbuf.l) {
			curbuf = curbuf.slice(0, curbuf.l);
			curbuf.l = curbuf.length;
		}
		if (curbuf.length > 0) bufs.push(curbuf);
		curbuf = null;
	};
	var next = function ba_next(sz) {
		if (curbuf && sz < curbuf.length - curbuf.l) return curbuf;
		endbuf();
		return curbuf = newblk(Math.max(sz + 1, blksz));
	};
	return {
		next,
		push: function ba_push(buf) {
			endbuf();
			curbuf = buf;
			if (curbuf.l == null) curbuf.l = curbuf.length;
			next(blksz);
		},
		end: function ba_end() {
			endbuf();
			return bconcat(bufs);
		},
		_bufs: bufs
	};
}
function shift_cell_xls(cell, tgt, opts) {
	var out = dup(cell);
	if (tgt.s) {
		if (out.cRel) out.c += tgt.s.c;
		if (out.rRel) out.r += tgt.s.r;
	} else {
		if (out.cRel) out.c += tgt.c;
		if (out.rRel) out.r += tgt.r;
	}
	if (!opts || opts.biff < 12) {
		while (out.c >= 256) out.c -= 256;
		while (out.r >= 65536) out.r -= 65536;
	}
	return out;
}
function shift_range_xls(cell, range, opts) {
	var out = dup(cell);
	out.s = shift_cell_xls(out.s, range.s, opts);
	out.e = shift_cell_xls(out.e, range.s, opts);
	return out;
}
function encode_cell_xls(c, biff) {
	if (c.cRel && c.c < 0) {
		c = dup(c);
		while (c.c < 0) c.c += biff > 8 ? 16384 : 256;
	}
	if (c.rRel && c.r < 0) {
		c = dup(c);
		while (c.r < 0) c.r += biff > 8 ? 1048576 : biff > 5 ? 65536 : 16384;
	}
	var s = encode_cell(c);
	if (!c.cRel && c.cRel != null) s = fix_col(s);
	if (!c.rRel && c.rRel != null) s = fix_row(s);
	return s;
}
function encode_range_xls(r, opts) {
	if (r.s.r == 0 && !r.s.rRel) {
		if (r.e.r == (opts.biff >= 12 ? 0xfffff : opts.biff >= 8 ? 65536 : 16384) && !r.e.rRel) return (r.s.cRel ? "" : "$") + encode_col(r.s.c) + ":" + (r.e.cRel ? "" : "$") + encode_col(r.e.c);
	}
	if (r.s.c == 0 && !r.s.cRel) {
		if (r.e.c == (opts.biff >= 12 ? 16383 : 255) && !r.e.cRel) return (r.s.rRel ? "" : "$") + encode_row(r.s.r) + ":" + (r.e.rRel ? "" : "$") + encode_row(r.e.r);
	}
	return encode_cell_xls(r.s, opts.biff) + ":" + encode_cell_xls(r.e, opts.biff);
}
function decode_row(rowstr) {
	return parseInt(unfix_row(rowstr), 10) - 1;
}
function encode_row(row) {
	return "" + (row + 1);
}
function fix_row(cstr) {
	return cstr.replace(/([A-Z]|^)(\d+)$/, "$1$$$2");
}
function unfix_row(cstr) {
	return cstr.replace(/\$(\d+)$/, "$1");
}
function decode_col(colstr) {
	var c = unfix_col(colstr), d = 0, i = 0;
	for (; i !== c.length; ++i) d = 26 * d + c.charCodeAt(i) - 64;
	return d - 1;
}
function encode_col(col) {
	if (col < 0) throw new Error("invalid column " + col);
	var s = "";
	for (++col; col; col = Math.floor((col - 1) / 26)) s = String.fromCharCode((col - 1) % 26 + 65) + s;
	return s;
}
function fix_col(cstr) {
	return cstr.replace(/^([A-Z])/, "$$$1");
}
function unfix_col(cstr) {
	return cstr.replace(/^\$([A-Z])/, "$1");
}
function split_cell(cstr) {
	return cstr.replace(/(\$?[A-Z]*)(\$?\d*)/, "$1,$2").split(",");
}
function decode_cell(cstr) {
	var R = 0, C = 0;
	for (var i = 0; i < cstr.length; ++i) {
		var cc = cstr.charCodeAt(i);
		if (cc >= 48 && cc <= 57) R = 10 * R + (cc - 48);
		else if (cc >= 65 && cc <= 90) C = 26 * C + (cc - 64);
	}
	return {
		c: C - 1,
		r: R - 1
	};
}
function encode_cell(cell) {
	var col = cell.c + 1;
	var s = "";
	for (; col; col = (col - 1) / 26 | 0) s = String.fromCharCode((col - 1) % 26 + 65) + s;
	return s + (cell.r + 1);
}
function decode_range(range) {
	var idx = range.indexOf(":");
	if (idx == -1) return {
		s: decode_cell(range),
		e: decode_cell(range)
	};
	return {
		s: decode_cell(range.slice(0, idx)),
		e: decode_cell(range.slice(idx + 1))
	};
}
function encode_range(cs, ce) {
	if (typeof ce === "undefined" || typeof ce === "number") return encode_range(cs.s, cs.e);
	if (typeof cs !== "string") cs = encode_cell(cs);
	if (typeof ce !== "string") ce = encode_cell(ce);
	return cs == ce ? cs : cs + ":" + ce;
}
function safe_decode_range(range) {
	var o = {
		s: {
			c: 0,
			r: 0
		},
		e: {
			c: 0,
			r: 0
		}
	};
	var idx = 0, i = 0, cc = 0;
	var len = range.length;
	for (idx = 0; i < len; ++i) {
		if ((cc = range.charCodeAt(i) - 64) < 1 || cc > 26) break;
		idx = 26 * idx + cc;
	}
	o.s.c = --idx;
	for (idx = 0; i < len; ++i) {
		if ((cc = range.charCodeAt(i) - 48) < 0 || cc > 9) break;
		idx = 10 * idx + cc;
	}
	o.s.r = --idx;
	if (i === len || cc != 10) {
		o.e.c = o.s.c;
		o.e.r = o.s.r;
		return o;
	}
	++i;
	for (idx = 0; i != len; ++i) {
		if ((cc = range.charCodeAt(i) - 64) < 1 || cc > 26) break;
		idx = 26 * idx + cc;
	}
	o.e.c = --idx;
	for (idx = 0; i != len; ++i) {
		if ((cc = range.charCodeAt(i) - 48) < 0 || cc > 9) break;
		idx = 10 * idx + cc;
	}
	o.e.r = --idx;
	return o;
}
function safe_format_cell(cell, v) {
	var q = cell.t == "d" && v instanceof Date;
	if (cell.z != null) try {
		return cell.w = SSF_format(cell.z, q ? datenum(v) : v);
	} catch (e) {}
	try {
		return cell.w = SSF_format((cell.XF || {}).numFmtId || (q ? 14 : 0), q ? datenum(v) : v);
	} catch (e) {
		return "" + v;
	}
}
function format_cell(cell, v, o) {
	if (cell == null || cell.t == null || cell.t == "z") return "";
	if (cell.w !== void 0) return cell.w;
	if (cell.t == "d" && !cell.z && o && o.dateNF) cell.z = o.dateNF;
	if (cell.t == "e") return BErr[cell.v] || cell.v;
	if (v == void 0) return safe_format_cell(cell, cell.v);
	return safe_format_cell(cell, v);
}
function sheet_to_workbook(sheet, opts) {
	var n = opts && opts.sheet ? opts.sheet : "Sheet1";
	var sheets = {};
	sheets[n] = sheet;
	return {
		SheetNames: [n],
		Sheets: sheets
	};
}
function sheet_add_aoa(_ws, data, opts) {
	var o = opts || {};
	var dense = _ws ? Array.isArray(_ws) : o.dense;
	if (DENSE != null && dense == null) dense = DENSE;
	var ws = _ws || (dense ? [] : {});
	var _R = 0, _C = 0;
	if (ws && o.origin != null) {
		if (typeof o.origin == "number") _R = o.origin;
		else {
			var _origin = typeof o.origin == "string" ? decode_cell(o.origin) : o.origin;
			_R = _origin.r;
			_C = _origin.c;
		}
		if (!ws["!ref"]) ws["!ref"] = "A1:A1";
	}
	var range = {
		s: {
			c: 1e7,
			r: 1e7
		},
		e: {
			c: 0,
			r: 0
		}
	};
	if (ws["!ref"]) {
		var _range = safe_decode_range(ws["!ref"]);
		range.s.c = _range.s.c;
		range.s.r = _range.s.r;
		range.e.c = Math.max(range.e.c, _range.e.c);
		range.e.r = Math.max(range.e.r, _range.e.r);
		if (_R == -1) range.e.r = _R = _range.e.r + 1;
	}
	for (var R = 0; R != data.length; ++R) {
		if (!data[R]) continue;
		if (!Array.isArray(data[R])) throw new Error("aoa_to_sheet expects an array of arrays");
		for (var C = 0; C != data[R].length; ++C) {
			if (typeof data[R][C] === "undefined") continue;
			var cell = { v: data[R][C] };
			var __R = _R + R, __C = _C + C;
			if (range.s.r > __R) range.s.r = __R;
			if (range.s.c > __C) range.s.c = __C;
			if (range.e.r < __R) range.e.r = __R;
			if (range.e.c < __C) range.e.c = __C;
			if (data[R][C] && typeof data[R][C] === "object" && !Array.isArray(data[R][C]) && !(data[R][C] instanceof Date)) cell = data[R][C];
			else {
				if (Array.isArray(cell.v)) {
					cell.f = data[R][C][1];
					cell.v = cell.v[0];
				}
				if (cell.v === null) {
					if (cell.f) cell.t = "n";
					else if (o.nullError) {
						cell.t = "e";
						cell.v = 0;
					} else if (!o.sheetStubs) continue;
					else cell.t = "z";
				} else if (typeof cell.v === "number") cell.t = "n";
				else if (typeof cell.v === "boolean") cell.t = "b";
				else if (cell.v instanceof Date) {
					cell.z = o.dateNF || table_fmt[14];
					if (o.cellDates) {
						cell.t = "d";
						cell.w = SSF_format(cell.z, datenum(cell.v));
					} else {
						cell.t = "n";
						cell.v = datenum(cell.v);
						cell.w = SSF_format(cell.z, cell.v);
					}
				} else cell.t = "s";
			}
			if (dense) {
				if (!ws[__R]) ws[__R] = [];
				if (ws[__R][__C] && ws[__R][__C].z) cell.z = ws[__R][__C].z;
				ws[__R][__C] = cell;
			} else {
				var cell_ref = encode_cell({
					c: __C,
					r: __R
				});
				if (ws[cell_ref] && ws[cell_ref].z) cell.z = ws[cell_ref].z;
				ws[cell_ref] = cell;
			}
		}
	}
	if (range.s.c < 1e7) ws["!ref"] = encode_range(range);
	return ws;
}
function aoa_to_sheet(data, opts) {
	return sheet_add_aoa(null, data, opts);
}
function parse_Int32LE(data) {
	return data.read_shift(4, "i");
}
function parse_XLWideString(data) {
	var cchCharacters = data.read_shift(4);
	return cchCharacters === 0 ? "" : data.read_shift(cchCharacters, "dbcs");
}
function parse_StrRun(data) {
	return {
		ich: data.read_shift(2),
		ifnt: data.read_shift(2)
	};
}
function parse_RichStr(data, length) {
	var start = data.l;
	var flags = data.read_shift(1);
	var str = parse_XLWideString(data);
	var rgsStrRun = [];
	var z = {
		t: str,
		h: str
	};
	if ((flags & 1) !== 0) {
		var dwSizeStrRun = data.read_shift(4);
		for (var i = 0; i != dwSizeStrRun; ++i) rgsStrRun.push(parse_StrRun(data));
		z.r = rgsStrRun;
	} else z.r = [{
		ich: 0,
		ifnt: 0
	}];
	data.l = start + length;
	return z;
}
var parse_BrtCommentText = parse_RichStr;
function parse_XLSBCell(data) {
	var col = data.read_shift(4);
	var iStyleRef = data.read_shift(2);
	iStyleRef += data.read_shift(1) << 16;
	data.l++;
	return {
		c: col,
		iStyleRef
	};
}
function parse_XLSBShortCell(data) {
	var iStyleRef = data.read_shift(2);
	iStyleRef += data.read_shift(1) << 16;
	data.l++;
	return {
		c: -1,
		iStyleRef
	};
}
var parse_XLSBCodeName = parse_XLWideString;
function parse_XLNullableWideString(data) {
	var cchCharacters = data.read_shift(4);
	return cchCharacters === 0 || cchCharacters === 0xffffffff ? "" : data.read_shift(cchCharacters, "dbcs");
}
var parse_XLNameWideString = parse_XLWideString;
var parse_RelID = parse_XLNullableWideString;
function parse_RkNumber(data) {
	var b = data.slice(data.l, data.l + 4);
	var fX100 = b[0] & 1, fInt = b[0] & 2;
	data.l += 4;
	var RK = fInt === 0 ? __double([
		0,
		0,
		0,
		0,
		b[0] & 252,
		b[1],
		b[2],
		b[3]
	], 0) : __readInt32LE(b, 0) >> 2;
	return fX100 ? RK / 100 : RK;
}
function parse_RfX(data) {
	var cell = {
		s: {},
		e: {}
	};
	cell.s.r = data.read_shift(4);
	cell.e.r = data.read_shift(4);
	cell.s.c = data.read_shift(4);
	cell.e.c = data.read_shift(4);
	return cell;
}
var parse_UncheckedRfX = parse_RfX;
function parse_Xnum(data) {
	if (data.length - data.l < 8) throw "XLS Xnum Buffer underflow";
	return data.read_shift(8, "f");
}
function parse_BrtColor(data) {
	var out = {};
	var xColorType = data.read_shift(1) >>> 1;
	var index = data.read_shift(1);
	var nTS = data.read_shift(2, "i");
	var bR = data.read_shift(1);
	var bG = data.read_shift(1);
	var bB = data.read_shift(1);
	data.l++;
	switch (xColorType) {
		case 0:
			out.auto = 1;
			break;
		case 1:
			out.index = index;
			var icv = XLSIcv[index];
			if (icv) out.rgb = rgb2Hex(icv);
			break;
		case 2:
			out.rgb = rgb2Hex([
				bR,
				bG,
				bB
			]);
			break;
		case 3: out.theme = index;
	}
	if (nTS != 0) out.tint = nTS > 0 ? nTS / 32767 : nTS / 32768;
	return out;
}
function parse_FontFlags(data) {
	var d = data.read_shift(1);
	data.l++;
	return {
		fBold: d & 1,
		fItalic: d & 2,
		fUnderline: d & 4,
		fStrikeout: d & 8,
		fOutline: d & 16,
		fShadow: d & 32,
		fCondense: d & 64,
		fExtend: d & 128
	};
}
function parse_ClipboardFormatOrString(o, w) {
	var ClipFmt = {
		2: "BITMAP",
		3: "METAFILEPICT",
		8: "DIB",
		14: "ENHMETAFILE"
	};
	var m = o.read_shift(4);
	switch (m) {
		case 0: return "";
		case 0xffffffff:
		case 0xfffffffe: return ClipFmt[o.read_shift(4)] || "";
	}
	if (m > 400) throw new Error("Unsupported Clipboard: " + m.toString(16));
	o.l -= 4;
	return o.read_shift(0, w == 1 ? "lpstr" : "lpwstr");
}
function parse_ClipboardFormatOrAnsiString(o) {
	return parse_ClipboardFormatOrString(o, 1);
}
function parse_ClipboardFormatOrUnicodeString(o) {
	return parse_ClipboardFormatOrString(o, 2);
}
var VT_I2 = 2;
var VT_I4 = 3;
var VT_BOOL = 11;
var VT_VARIANT = 12;
var VT_UI4 = 19;
var VT_FILETIME = 64;
var VT_BLOB = 65;
var VT_CF = 71;
var VT_VECTOR_VARIANT = 4108;
var VT_VECTOR_LPSTR = 4126;
var VT_STRING = 80;
var VT_USTR = 81;
var VT_CUSTOM = [VT_STRING, VT_USTR];
var DocSummaryPIDDSI = {
	1: {
		n: "CodePage",
		t: VT_I2
	},
	2: {
		n: "Category",
		t: VT_STRING
	},
	3: {
		n: "PresentationFormat",
		t: VT_STRING
	},
	4: {
		n: "ByteCount",
		t: VT_I4
	},
	5: {
		n: "LineCount",
		t: VT_I4
	},
	6: {
		n: "ParagraphCount",
		t: VT_I4
	},
	7: {
		n: "SlideCount",
		t: VT_I4
	},
	8: {
		n: "NoteCount",
		t: VT_I4
	},
	9: {
		n: "HiddenCount",
		t: VT_I4
	},
	10: {
		n: "MultimediaClipCount",
		t: VT_I4
	},
	11: {
		n: "ScaleCrop",
		t: VT_BOOL
	},
	12: {
		n: "HeadingPairs",
		t: VT_VECTOR_VARIANT
	},
	13: {
		n: "TitlesOfParts",
		t: VT_VECTOR_LPSTR
	},
	14: {
		n: "Manager",
		t: VT_STRING
	},
	15: {
		n: "Company",
		t: VT_STRING
	},
	16: {
		n: "LinksUpToDate",
		t: VT_BOOL
	},
	17: {
		n: "CharacterCount",
		t: VT_I4
	},
	19: {
		n: "SharedDoc",
		t: VT_BOOL
	},
	22: {
		n: "HyperlinksChanged",
		t: VT_BOOL
	},
	23: {
		n: "AppVersion",
		t: VT_I4,
		p: "version"
	},
	24: {
		n: "DigSig",
		t: VT_BLOB
	},
	26: {
		n: "ContentType",
		t: VT_STRING
	},
	27: {
		n: "ContentStatus",
		t: VT_STRING
	},
	28: {
		n: "Language",
		t: VT_STRING
	},
	29: {
		n: "Version",
		t: VT_STRING
	},
	255: {},
	0x80000000: {
		n: "Locale",
		t: VT_UI4
	},
	0x80000003: {
		n: "Behavior",
		t: VT_UI4
	},
	0x72627262: {}
};
var SummaryPIDSI = {
	1: {
		n: "CodePage",
		t: VT_I2
	},
	2: {
		n: "Title",
		t: VT_STRING
	},
	3: {
		n: "Subject",
		t: VT_STRING
	},
	4: {
		n: "Author",
		t: VT_STRING
	},
	5: {
		n: "Keywords",
		t: VT_STRING
	},
	6: {
		n: "Comments",
		t: VT_STRING
	},
	7: {
		n: "Template",
		t: VT_STRING
	},
	8: {
		n: "LastAuthor",
		t: VT_STRING
	},
	9: {
		n: "RevNumber",
		t: VT_STRING
	},
	10: {
		n: "EditTime",
		t: VT_FILETIME
	},
	11: {
		n: "LastPrinted",
		t: VT_FILETIME
	},
	12: {
		n: "CreatedDate",
		t: VT_FILETIME
	},
	13: {
		n: "ModifiedDate",
		t: VT_FILETIME
	},
	14: {
		n: "PageCount",
		t: VT_I4
	},
	15: {
		n: "WordCount",
		t: VT_I4
	},
	16: {
		n: "CharCount",
		t: VT_I4
	},
	17: {
		n: "Thumbnail",
		t: VT_CF
	},
	18: {
		n: "Application",
		t: VT_STRING
	},
	19: {
		n: "DocSecurity",
		t: VT_I4
	},
	255: {},
	0x80000000: {
		n: "Locale",
		t: VT_UI4
	},
	0x80000003: {
		n: "Behavior",
		t: VT_UI4
	},
	0x72627262: {}
};
var CountryEnum = {
	1: "US",
	2: "CA",
	3: "",
	7: "RU",
	20: "EG",
	30: "GR",
	31: "NL",
	32: "BE",
	33: "FR",
	34: "ES",
	36: "HU",
	39: "IT",
	41: "CH",
	43: "AT",
	44: "GB",
	45: "DK",
	46: "SE",
	47: "NO",
	48: "PL",
	49: "DE",
	52: "MX",
	55: "BR",
	61: "AU",
	64: "NZ",
	66: "TH",
	81: "JP",
	82: "KR",
	84: "VN",
	86: "CN",
	90: "TR",
	105: "JS",
	213: "DZ",
	216: "MA",
	218: "LY",
	351: "PT",
	354: "IS",
	358: "FI",
	420: "CZ",
	886: "TW",
	961: "LB",
	962: "JO",
	963: "SY",
	964: "IQ",
	965: "KW",
	966: "SA",
	971: "AE",
	972: "IL",
	974: "QA",
	981: "IR",
	65535: "US"
};
var XLSFillPattern = [
	null,
	"solid",
	"mediumGray",
	"darkGray",
	"lightGray",
	"darkHorizontal",
	"darkVertical",
	"darkDown",
	"darkUp",
	"darkGrid",
	"darkTrellis",
	"lightHorizontal",
	"lightVertical",
	"lightDown",
	"lightUp",
	"lightGrid",
	"lightTrellis",
	"gray125",
	"gray0625"
];
function rgbify(arr) {
	return arr.map(function(x) {
		return [
			x >> 16 & 255,
			x >> 8 & 255,
			x & 255
		];
	});
}
var XLSIcv = /*#__PURE__*/ dup(/* @__PURE__ */ rgbify([
	0,
	0xffffff,
	0xff0000,
	65280,
	255,
	0xffff00,
	0xff00ff,
	65535,
	0,
	0xffffff,
	0xff0000,
	65280,
	255,
	0xffff00,
	0xff00ff,
	65535,
	8388608,
	32768,
	128,
	8421376,
	8388736,
	32896,
	0xc0c0c0,
	8421504,
	0x9999ff,
	0x993366,
	0xffffcc,
	0xccffff,
	6684774,
	0xff8080,
	26316,
	0xccccff,
	128,
	0xff00ff,
	0xffff00,
	65535,
	8388736,
	8388608,
	32896,
	255,
	52479,
	0xccffff,
	0xccffcc,
	0xffff99,
	0x99ccff,
	0xff99cc,
	0xcc99ff,
	0xffcc99,
	3368703,
	3394764,
	0x99cc00,
	0xffcc00,
	0xff9900,
	0xff6600,
	6710937,
	9868950,
	13158,
	3381606,
	13056,
	3355392,
	0x993300,
	0x993366,
	3355545,
	3355443,
	0xffffff,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0
]));
var BErr = {
	0: "#NULL!",
	7: "#DIV/0!",
	15: "#VALUE!",
	23: "#REF!",
	29: "#NAME?",
	36: "#NUM!",
	42: "#N/A",
	43: "#GETTING_DATA",
	255: "#WTF?"
};
var RBErr = {
	"#NULL!": 0,
	"#DIV/0!": 7,
	"#VALUE!": 15,
	"#REF!": 23,
	"#NAME?": 29,
	"#NUM!": 36,
	"#N/A": 42,
	"#GETTING_DATA": 43,
	"#WTF?": 255
};
var ct2type = {
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml": "workbooks",
	"application/vnd.ms-excel.sheet.macroEnabled.main+xml": "workbooks",
	"application/vnd.ms-excel.sheet.binary.macroEnabled.main": "workbooks",
	"application/vnd.ms-excel.addin.macroEnabled.main+xml": "workbooks",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml": "workbooks",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml": "sheets",
	"application/vnd.ms-excel.worksheet": "sheets",
	"application/vnd.ms-excel.binIndexWs": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.chartsheet+xml": "charts",
	"application/vnd.ms-excel.chartsheet": "charts",
	"application/vnd.ms-excel.macrosheet+xml": "macros",
	"application/vnd.ms-excel.macrosheet": "macros",
	"application/vnd.ms-excel.intlmacrosheet": "TODO",
	"application/vnd.ms-excel.binIndexMs": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.dialogsheet+xml": "dialogs",
	"application/vnd.ms-excel.dialogsheet": "dialogs",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml": "strs",
	"application/vnd.ms-excel.sharedStrings": "strs",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml": "styles",
	"application/vnd.ms-excel.styles": "styles",
	"application/vnd.openxmlformats-package.core-properties+xml": "coreprops",
	"application/vnd.openxmlformats-officedocument.custom-properties+xml": "custprops",
	"application/vnd.openxmlformats-officedocument.extended-properties+xml": "extprops",
	"application/vnd.openxmlformats-officedocument.customXmlProperties+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.customProperty": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml": "comments",
	"application/vnd.ms-excel.comments": "comments",
	"application/vnd.ms-excel.threadedcomments+xml": "threadedcomments",
	"application/vnd.ms-excel.person+xml": "people",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml": "metadata",
	"application/vnd.ms-excel.sheetMetadata": "metadata",
	"application/vnd.ms-excel.pivotTable": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.drawingml.chart+xml": "TODO",
	"application/vnd.ms-office.chartcolorstyle+xml": "TODO",
	"application/vnd.ms-office.chartstyle+xml": "TODO",
	"application/vnd.ms-office.chartex+xml": "TODO",
	"application/vnd.ms-excel.calcChain": "calcchains",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml": "calcchains",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings": "TODO",
	"application/vnd.ms-office.activeX": "TODO",
	"application/vnd.ms-office.activeX+xml": "TODO",
	"application/vnd.ms-excel.attachedToolbars": "TODO",
	"application/vnd.ms-excel.connections": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.connections+xml": "TODO",
	"application/vnd.ms-excel.externalLink": "links",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml": "links",
	"application/vnd.ms-excel.pivotCacheDefinition": "TODO",
	"application/vnd.ms-excel.pivotCacheRecords": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheRecords+xml": "TODO",
	"application/vnd.ms-excel.queryTable": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.queryTable+xml": "TODO",
	"application/vnd.ms-excel.userNames": "TODO",
	"application/vnd.ms-excel.revisionHeaders": "TODO",
	"application/vnd.ms-excel.revisionLog": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.revisionHeaders+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.revisionLog+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.userNames+xml": "TODO",
	"application/vnd.ms-excel.tableSingleCells": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.tableSingleCells+xml": "TODO",
	"application/vnd.ms-excel.slicer": "TODO",
	"application/vnd.ms-excel.slicerCache": "TODO",
	"application/vnd.ms-excel.slicer+xml": "TODO",
	"application/vnd.ms-excel.slicerCache+xml": "TODO",
	"application/vnd.ms-excel.wsSortMap": "TODO",
	"application/vnd.ms-excel.table": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.theme+xml": "themes",
	"application/vnd.openxmlformats-officedocument.themeOverride+xml": "TODO",
	"application/vnd.ms-excel.Timeline+xml": "TODO",
	"application/vnd.ms-excel.TimelineCache+xml": "TODO",
	"application/vnd.ms-office.vbaProject": "vba",
	"application/vnd.ms-office.vbaProjectSignature": "TODO",
	"application/vnd.ms-office.volatileDependencies": "TODO",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.volatileDependencies+xml": "TODO",
	"application/vnd.ms-excel.controlproperties+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.model+data": "TODO",
	"application/vnd.ms-excel.Survey+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.drawing+xml": "drawings",
	"application/vnd.openxmlformats-officedocument.drawingml.chartshapes+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.drawingml.diagramColors+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.drawingml.diagramLayout+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.drawingml.diagramStyle+xml": "TODO",
	"application/vnd.openxmlformats-officedocument.vmlDrawing": "TODO",
	"application/vnd.openxmlformats-package.relationships+xml": "rels",
	"application/vnd.openxmlformats-officedocument.oleObject": "TODO",
	"image/png": "TODO",
	"sheet": "js"
};
function new_ct() {
	return {
		workbooks: [],
		sheets: [],
		charts: [],
		dialogs: [],
		macros: [],
		rels: [],
		strs: [],
		comments: [],
		threadedcomments: [],
		links: [],
		coreprops: [],
		extprops: [],
		custprops: [],
		themes: [],
		styles: [],
		calcchains: [],
		vba: [],
		drawings: [],
		metadata: [],
		people: [],
		TODO: [],
		xmlns: ""
	};
}
function parse_ct(data) {
	var ct = new_ct();
	if (!data || !data.match) return ct;
	var ctext = {};
	(data.match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		switch (y[0].replace(nsregex, "<")) {
			case "<?xml": break;
			case "<Types":
				ct.xmlns = y["xmlns" + (y[0].match(/<(\w+):/) || ["", ""])[1]];
				break;
			case "<Default":
				ctext[y.Extension] = y.ContentType;
				break;
			case "<Override": if (ct[ct2type[y.ContentType]] !== void 0) ct[ct2type[y.ContentType]].push(y.PartName);
		}
	});
	if (ct.xmlns !== XMLNS.CT) throw new Error("Unknown Namespace: " + ct.xmlns);
	ct.calcchain = ct.calcchains.length > 0 ? ct.calcchains[0] : "";
	ct.sst = ct.strs.length > 0 ? ct.strs[0] : "";
	ct.style = ct.styles.length > 0 ? ct.styles[0] : "";
	ct.defaults = ctext;
	delete ct.calcchains;
	return ct;
}
var RELS = {
	WB: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
	SHEET: "http://sheetjs.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
	HLINK: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
	VML: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing",
	XPATH: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath",
	XMISS: "http://schemas.microsoft.com/office/2006/relationships/xlExternalLinkPath/xlPathMissing",
	XLINK: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink",
	CXML: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml",
	CXMLP: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps",
	CMNT: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments",
	CORE_PROPS: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
	EXT_PROPS: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties",
	CUST_PROPS: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties",
	SST: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings",
	STY: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles",
	THEME: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme",
	CHART: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart",
	CHARTEX: "http://schemas.microsoft.com/office/2014/relationships/chartEx",
	CS: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet",
	WS: ["http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet", "http://purl.oclc.org/ooxml/officeDocument/relationships/worksheet"],
	DS: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/dialogsheet",
	MS: "http://schemas.microsoft.com/office/2006/relationships/xlMacrosheet",
	IMG: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
	DRAW: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing",
	XLMETA: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/sheetMetadata",
	TCMNT: "http://schemas.microsoft.com/office/2017/10/relationships/threadedComment",
	PEOPLE: "http://schemas.microsoft.com/office/2017/10/relationships/person",
	VBA: "http://schemas.microsoft.com/office/2006/relationships/vbaProject"
};
function get_rels_path(file) {
	var n = file.lastIndexOf("/");
	return file.slice(0, n + 1) + "_rels/" + file.slice(n + 1) + ".rels";
}
function parse_rels(data, currentFilePath) {
	var rels = { "!id": {} };
	if (!data) return rels;
	if (currentFilePath.charAt(0) !== "/") currentFilePath = "/" + currentFilePath;
	var hash = {};
	(data.match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		if (y[0] === "<Relationship") {
			var rel = {};
			rel.Type = y.Type;
			rel.Target = y.Target;
			rel.Id = y.Id;
			if (y.TargetMode) rel.TargetMode = y.TargetMode;
			var canonictarget = y.TargetMode === "External" ? y.Target : resolve_path(y.Target, currentFilePath);
			rels[canonictarget] = rel;
			hash[y.Id] = rel;
		}
	});
	rels["!id"] = hash;
	return rels;
}
var CT_ODS = "application/vnd.oasis.opendocument.spreadsheet";
function parse_manifest(d, opts) {
	var str = xlml_normalize(d);
	var Rn;
	var FEtag;
	while (Rn = xlmlregex.exec(str)) switch (Rn[3]) {
		case "manifest": break;
		case "file-entry":
			FEtag = parsexmltag(Rn[0], false);
			if (FEtag.path == "/" && FEtag.type !== CT_ODS) throw new Error("This OpenDocument is not a spreadsheet");
			break;
		case "encryption-data":
		case "algorithm":
		case "start-key-generation":
		case "key-derivation": throw new Error("Unsupported ODS Encryption");
		default: if (opts && opts.WTF) throw Rn;
	}
}
var CORE_PROPS = [
	["cp:category", "Category"],
	["cp:contentStatus", "ContentStatus"],
	["cp:keywords", "Keywords"],
	["cp:lastModifiedBy", "LastAuthor"],
	["cp:lastPrinted", "LastPrinted"],
	["cp:revision", "RevNumber"],
	["cp:version", "Version"],
	["dc:creator", "Author"],
	["dc:description", "Comments"],
	["dc:identifier", "Identifier"],
	["dc:language", "Language"],
	["dc:subject", "Subject"],
	["dc:title", "Title"],
	[
		"dcterms:created",
		"CreatedDate",
		"date"
	],
	[
		"dcterms:modified",
		"ModifiedDate",
		"date"
	]
];
var CORE_PROPS_REGEX = /*#__PURE__*/ (function() {
	var r = new Array(CORE_PROPS.length);
	for (var i = 0; i < CORE_PROPS.length; ++i) {
		var f = CORE_PROPS[i];
		var g = "(?:" + f[0].slice(0, f[0].indexOf(":")) + ":)" + f[0].slice(f[0].indexOf(":") + 1);
		r[i] = new RegExp("<" + g + "[^>]*>([\\s\\S]*?)</" + g + ">");
	}
	return r;
})();
function parse_core_props(data) {
	var p = {};
	data = utf8read(data);
	for (var i = 0; i < CORE_PROPS.length; ++i) {
		var f = CORE_PROPS[i], cur = data.match(CORE_PROPS_REGEX[i]);
		if (cur != null && cur.length > 0) p[f[1]] = unescapexml(cur[1]);
		if (f[2] === "date" && p[f[1]]) p[f[1]] = parseDate(p[f[1]]);
	}
	return p;
}
var EXT_PROPS = [
	[
		"Application",
		"Application",
		"string"
	],
	[
		"AppVersion",
		"AppVersion",
		"string"
	],
	[
		"Company",
		"Company",
		"string"
	],
	[
		"DocSecurity",
		"DocSecurity",
		"string"
	],
	[
		"Manager",
		"Manager",
		"string"
	],
	[
		"HyperlinksChanged",
		"HyperlinksChanged",
		"bool"
	],
	[
		"SharedDoc",
		"SharedDoc",
		"bool"
	],
	[
		"LinksUpToDate",
		"LinksUpToDate",
		"bool"
	],
	[
		"ScaleCrop",
		"ScaleCrop",
		"bool"
	],
	[
		"HeadingPairs",
		"HeadingPairs",
		"raw"
	],
	[
		"TitlesOfParts",
		"TitlesOfParts",
		"raw"
	]
];
function load_props_pairs(HP, TOP, props, opts) {
	var v = [];
	if (typeof HP == "string") v = parseVector(HP, opts);
	else for (var j = 0; j < HP.length; ++j) v = v.concat(HP[j].map(function(hp) {
		return { v: hp };
	}));
	var parts = typeof TOP == "string" ? parseVector(TOP, opts).map(function(x) {
		return x.v;
	}) : TOP;
	var idx = 0, len = 0;
	if (parts.length > 0) for (var i = 0; i !== v.length; i += 2) {
		len = +v[i + 1].v;
		switch (v[i].v) {
			case "Worksheets":
			case "工作表":
			case "Листы":
			case "أوراق العمل":
			case "ワークシート":
			case "גליונות עבודה":
			case "Arbeitsblätter":
			case "Çalışma Sayfaları":
			case "Feuilles de calcul":
			case "Fogli di lavoro":
			case "Folhas de cálculo":
			case "Planilhas":
			case "Regneark":
			case "Hojas de cálculo":
			case "Werkbladen":
				props.Worksheets = len;
				props.SheetNames = parts.slice(idx, idx + len);
				break;
			case "Named Ranges":
			case "Rangos con nombre":
			case "名前付き一覧":
			case "Benannte Bereiche":
			case "Navngivne områder":
				props.NamedRanges = len;
				props.DefinedNames = parts.slice(idx, idx + len);
				break;
			case "Charts":
			case "Diagramme":
				props.Chartsheets = len;
				props.ChartNames = parts.slice(idx, idx + len);
		}
		idx += len;
	}
}
function parse_ext_props(data, p, opts) {
	var q = {};
	if (!p) p = {};
	data = utf8read(data);
	EXT_PROPS.forEach(function(f) {
		var xml = (data.match(matchtag(f[0])) || [])[1];
		switch (f[2]) {
			case "string":
				if (xml) p[f[1]] = unescapexml(xml);
				break;
			case "bool":
				p[f[1]] = xml === "true";
				break;
			case "raw":
				var cur = data.match(new RegExp("<" + f[0] + "[^>]*>([\\s\\S]*?)</" + f[0] + ">"));
				if (cur && cur.length > 0) q[f[1]] = cur[1];
		}
	});
	if (q.HeadingPairs && q.TitlesOfParts) load_props_pairs(q.HeadingPairs, q.TitlesOfParts, p, opts);
	return p;
}
var custregex = /<[^>]+>[^<]*/g;
function parse_cust_props(data, opts) {
	var p = {}, name = "";
	var m = data.match(custregex);
	if (m) for (var i = 0; i != m.length; ++i) {
		var x = m[i], y = parsexmltag(x);
		switch (y[0]) {
			case "<?xml": break;
			case "<Properties": break;
			case "<property":
				name = unescapexml(y.name);
				break;
			case "</property>":
				name = null;
				break;
			default: if (x.indexOf("<vt:") === 0) {
				var toks = x.split(">");
				var type = toks[0].slice(4), text = toks[1];
				switch (type) {
					case "lpstr":
					case "bstr":
					case "lpwstr":
						p[name] = unescapexml(text);
						break;
					case "bool":
						p[name] = parsexmlbool(text);
						break;
					case "i1":
					case "i2":
					case "i4":
					case "i8":
					case "int":
					case "uint":
						p[name] = parseInt(text, 10);
						break;
					case "r4":
					case "r8":
					case "decimal":
						p[name] = parseFloat(text);
						break;
					case "filetime":
					case "date":
						p[name] = parseDate(text);
						break;
					case "cy":
					case "error":
						p[name] = unescapexml(text);
						break;
					default:
						if (type.slice(-1) == "/") break;
						if (opts.WTF && typeof console !== "undefined") console.warn("Unexpected", x, type, toks);
				}
			} else if (x.slice(0, 2) === "</") {} else if (opts.WTF) throw new Error(x);
		}
	}
	return p;
}
var XLMLDocPropsMap = {
	Title: "Title",
	Subject: "Subject",
	Author: "Author",
	Keywords: "Keywords",
	Comments: "Description",
	LastAuthor: "LastAuthor",
	RevNumber: "Revision",
	Application: "AppName",
	LastPrinted: "LastPrinted",
	CreatedDate: "Created",
	ModifiedDate: "LastSaved",
	Category: "Category",
	Manager: "Manager",
	Company: "Company",
	AppVersion: "Version",
	ContentStatus: "ContentStatus",
	Identifier: "Identifier",
	Language: "Language"
};
var evert_XLMLDPM;
function xlml_set_prop(Props, tag, val) {
	if (!evert_XLMLDPM) evert_XLMLDPM = evert(XLMLDocPropsMap);
	tag = evert_XLMLDPM[tag] || tag;
	Props[tag] = val;
}
function parse_FILETIME(blob) {
	var dwLowDateTime = blob.read_shift(4), dwHighDateTime = blob.read_shift(4);
	return (/* @__PURE__ */ new Date((dwHighDateTime / 1e7 * Math.pow(2, 32) + dwLowDateTime / 1e7 - 0x2b6109100) * 1e3)).toISOString().replace(/\.000/, "");
}
function parse_lpstr(blob, type, pad) {
	var start = blob.l;
	var str = blob.read_shift(0, "lpstr-cp");
	if (pad) while (blob.l - start & 3) ++blob.l;
	return str;
}
function parse_lpwstr(blob, type, pad) {
	var str = blob.read_shift(0, "lpwstr");
	if (pad) blob.l += 4 - (str.length + 1 & 3) & 3;
	return str;
}
function parse_VtStringBase(blob, stringType, pad) {
	if (stringType === 31) return parse_lpwstr(blob);
	return parse_lpstr(blob, stringType, pad);
}
function parse_VtString(blob, t, pad) {
	return parse_VtStringBase(blob, t, pad === false ? 0 : 4);
}
function parse_VtUnalignedString(blob, t) {
	if (!t) throw new Error("VtUnalignedString must have positive length");
	return parse_VtStringBase(blob, t, 0);
}
function parse_VtVecLpwstrValue(blob) {
	var length = blob.read_shift(4);
	var ret = [];
	for (var i = 0; i != length; ++i) {
		var start = blob.l;
		ret[i] = blob.read_shift(0, "lpwstr").replace(chr0, "");
		if (blob.l - start & 2) blob.l += 2;
	}
	return ret;
}
function parse_VtVecUnalignedLpstrValue(blob) {
	var length = blob.read_shift(4);
	var ret = [];
	for (var i = 0; i != length; ++i) ret[i] = blob.read_shift(0, "lpstr-cp").replace(chr0, "");
	return ret;
}
function parse_VtHeadingPair(blob) {
	var start = blob.l;
	var headingString = parse_TypedPropertyValue(blob, VT_USTR);
	if (blob[blob.l] == 0 && blob[blob.l + 1] == 0 && blob.l - start & 2) blob.l += 2;
	return [headingString, parse_TypedPropertyValue(blob, VT_I4)];
}
function parse_VtVecHeadingPairValue(blob) {
	var cElements = blob.read_shift(4);
	var out = [];
	for (var i = 0; i < cElements / 2; ++i) out.push(parse_VtHeadingPair(blob));
	return out;
}
function parse_dictionary(blob, CodePage) {
	var cnt = blob.read_shift(4);
	var dict = {};
	for (var j = 0; j != cnt; ++j) {
		var pid = blob.read_shift(4);
		var len = blob.read_shift(4);
		dict[pid] = blob.read_shift(len, CodePage === 1200 ? "utf16le" : "utf8").replace(chr0, "").replace(chr1, "!");
		if (CodePage === 1200 && len % 2) blob.l += 2;
	}
	if (blob.l & 3) blob.l = blob.l >> 3 << 2;
	return dict;
}
function parse_BLOB(blob) {
	var size = blob.read_shift(4);
	var bytes = blob.slice(blob.l, blob.l + size);
	blob.l += size;
	if ((size & 3) > 0) blob.l += 4 - (size & 3) & 3;
	return bytes;
}
function parse_ClipboardData(blob) {
	var o = {};
	o.Size = blob.read_shift(4);
	blob.l += o.Size + 3 - (o.Size - 1) % 4;
	return o;
}
function parse_TypedPropertyValue(blob, type, _opts) {
	var t = blob.read_shift(2), ret, opts = _opts || {};
	blob.l += 2;
	if (type !== VT_VARIANT) {
		if (t !== type && VT_CUSTOM.indexOf(type) === -1 && !((type & 65534) == 4126 && (t & 65534) == 4126)) throw new Error("Expected type " + type + " saw " + t);
	}
	switch (type === VT_VARIANT ? t : type) {
		case 2:
			ret = blob.read_shift(2, "i");
			if (!opts.raw) blob.l += 2;
			return ret;
		case 3:
			ret = blob.read_shift(4, "i");
			return ret;
		case 11: return blob.read_shift(4) !== 0;
		case 19:
			ret = blob.read_shift(4);
			return ret;
		case 30: return parse_lpstr(blob, t, 4).replace(chr0, "");
		case 31: return parse_lpwstr(blob);
		case 64: return parse_FILETIME(blob);
		case 65: return parse_BLOB(blob);
		case 71: return parse_ClipboardData(blob);
		case 80: return parse_VtString(blob, t, !opts.raw).replace(chr0, "");
		case 81: return parse_VtUnalignedString(blob, t).replace(chr0, "");
		case 4108: return parse_VtVecHeadingPairValue(blob);
		case 4126:
		case 4127: return t == 4127 ? parse_VtVecLpwstrValue(blob) : parse_VtVecUnalignedLpstrValue(blob);
		default: throw new Error("TypedPropertyValue unrecognized type " + type + " " + t);
	}
}
function parse_PropertySet(blob, PIDSI) {
	var start_addr = blob.l;
	var size = blob.read_shift(4);
	var NumProps = blob.read_shift(4);
	var Props = [], i = 0;
	var CodePage = 0;
	var Dictionary = -1, DictObj = {};
	for (i = 0; i != NumProps; ++i) {
		var PropID = blob.read_shift(4);
		var Offset = blob.read_shift(4);
		Props[i] = [PropID, Offset + start_addr];
	}
	Props.sort(function(x, y) {
		return x[1] - y[1];
	});
	var PropH = {};
	for (i = 0; i != NumProps; ++i) {
		if (blob.l !== Props[i][1]) {
			var fail = true;
			if (i > 0 && PIDSI) switch (PIDSI[Props[i - 1][0]].t) {
				case 2:
					if (blob.l + 2 === Props[i][1]) {
						blob.l += 2;
						fail = false;
					}
					break;
				case 80:
					if (blob.l <= Props[i][1]) {
						blob.l = Props[i][1];
						fail = false;
					}
					break;
				case 4108: if (blob.l <= Props[i][1]) {
					blob.l = Props[i][1];
					fail = false;
				}
			}
			if ((!PIDSI || i == 0) && blob.l <= Props[i][1]) {
				fail = false;
				blob.l = Props[i][1];
			}
			if (fail) throw new Error("Read Error: Expected address " + Props[i][1] + " at " + blob.l + " :" + i);
		}
		if (PIDSI) {
			var piddsi = PIDSI[Props[i][0]];
			PropH[piddsi.n] = parse_TypedPropertyValue(blob, piddsi.t, { raw: true });
			if (piddsi.p === "version") PropH[piddsi.n] = String(PropH[piddsi.n] >> 16) + "." + ("0000" + String(PropH[piddsi.n] & 65535)).slice(-4);
			if (piddsi.n == "CodePage") switch (PropH[piddsi.n]) {
				case 0: PropH[piddsi.n] = 1252;
				case 874:
				case 932:
				case 936:
				case 949:
				case 950:
				case 1250:
				case 1251:
				case 1253:
				case 1254:
				case 1255:
				case 1256:
				case 1257:
				case 1258:
				case 1e4:
				case 1200:
				case 1201:
				case 1252:
				case 65e3:
				case -536:
				case 65001:
				case -535:
					set_cp(CodePage = PropH[piddsi.n] >>> 0 & 65535);
					break;
				default: throw new Error("Unsupported CodePage: " + PropH[piddsi.n]);
			}
		} else if (Props[i][0] === 1) {
			CodePage = PropH.CodePage = parse_TypedPropertyValue(blob, VT_I2);
			set_cp(CodePage);
			if (Dictionary !== -1) {
				var oldpos = blob.l;
				blob.l = Props[Dictionary][1];
				DictObj = parse_dictionary(blob, CodePage);
				blob.l = oldpos;
			}
		} else if (Props[i][0] === 0) {
			if (CodePage === 0) {
				Dictionary = i;
				blob.l = Props[i + 1][1];
				continue;
			}
			DictObj = parse_dictionary(blob, CodePage);
		} else {
			var name = DictObj[Props[i][0]];
			var val;
			switch (blob[blob.l]) {
				case 65:
					blob.l += 4;
					val = parse_BLOB(blob);
					break;
				case 30:
					blob.l += 4;
					val = parse_VtString(blob, blob[blob.l - 4]).replace(/\u0000+$/, "");
					break;
				case 31:
					blob.l += 4;
					val = parse_VtString(blob, blob[blob.l - 4]).replace(/\u0000+$/, "");
					break;
				case 3:
					blob.l += 4;
					val = blob.read_shift(4, "i");
					break;
				case 19:
					blob.l += 4;
					val = blob.read_shift(4);
					break;
				case 5:
					blob.l += 4;
					val = blob.read_shift(8, "f");
					break;
				case 11:
					blob.l += 4;
					val = parsebool(blob, 4);
					break;
				case 64:
					blob.l += 4;
					val = parseDate(parse_FILETIME(blob));
					break;
				default: throw new Error("unparsed value: " + blob[blob.l]);
			}
			PropH[name] = val;
		}
	}
	blob.l = start_addr + size;
	return PropH;
}
function parse_PropertySetStream(file, PIDSI, clsid) {
	var blob = file.content;
	if (!blob) return {};
	prep_blob(blob, 0);
	var NumSets, FMTID0, FMTID1, Offset0, Offset1 = 0;
	blob.chk("feff", "Byte Order: ");
	blob.read_shift(2);
	var SystemIdentifier = blob.read_shift(4);
	var CLSID = blob.read_shift(16);
	if (CLSID !== CFB.utils.consts.HEADER_CLSID && CLSID !== clsid) throw new Error("Bad PropertySet CLSID " + CLSID);
	NumSets = blob.read_shift(4);
	if (NumSets !== 1 && NumSets !== 2) throw new Error("Unrecognized #Sets: " + NumSets);
	FMTID0 = blob.read_shift(16);
	Offset0 = blob.read_shift(4);
	if (NumSets === 1 && Offset0 !== blob.l) throw new Error("Length mismatch: " + Offset0 + " !== " + blob.l);
	else if (NumSets === 2) {
		FMTID1 = blob.read_shift(16);
		Offset1 = blob.read_shift(4);
	}
	var PSet0 = parse_PropertySet(blob, PIDSI);
	var rval = { SystemIdentifier };
	for (var y in PSet0) rval[y] = PSet0[y];
	rval.FMTID = FMTID0;
	if (NumSets === 1) return rval;
	if (Offset1 - blob.l == 2) blob.l += 2;
	if (blob.l !== Offset1) throw new Error("Length mismatch 2: " + blob.l + " !== " + Offset1);
	var PSet1;
	try {
		PSet1 = parse_PropertySet(blob, null);
	} catch (e) {}
	for (y in PSet1) rval[y] = PSet1[y];
	rval.FMTID = [FMTID0, FMTID1];
	return rval;
}
function parsenoop2(blob, length) {
	blob.read_shift(length);
	return null;
}
function parslurp(blob, length, cb) {
	var arr = [], target = blob.l + length;
	while (blob.l < target) arr.push(cb(blob, target - blob.l));
	if (target !== blob.l) throw new Error("Slurp error");
	return arr;
}
function parsebool(blob, length) {
	return blob.read_shift(length) === 1;
}
function parseuint16(blob) {
	return blob.read_shift(2, "u");
}
function parseuint16a(blob, length) {
	return parslurp(blob, length, parseuint16);
}
function parse_Bes(blob) {
	var v = blob.read_shift(1);
	return blob.read_shift(1) === 1 ? v : v === 1;
}
function parse_ShortXLUnicodeString(blob, length, opts) {
	var cch = blob.read_shift(opts && opts.biff >= 12 ? 2 : 1);
	var encoding = "sbcs-cont";
	var cp = current_codepage;
	if (opts && opts.biff >= 8) current_codepage = 1200;
	if (!opts || opts.biff == 8) {
		if (blob.read_shift(1)) encoding = "dbcs-cont";
	} else if (opts.biff == 12) encoding = "wstr";
	if (opts.biff >= 2 && opts.biff <= 5) encoding = "cpstr";
	var o = cch ? blob.read_shift(cch, encoding) : "";
	current_codepage = cp;
	return o;
}
function parse_XLUnicodeRichExtendedString(blob) {
	var cp = current_codepage;
	current_codepage = 1200;
	var cch = blob.read_shift(2), flags = blob.read_shift(1);
	var fExtSt = flags & 4, fRichSt = flags & 8;
	var width = 1 + (flags & 1);
	var cRun = 0, cbExtRst;
	var z = {};
	if (fRichSt) cRun = blob.read_shift(2);
	if (fExtSt) cbExtRst = blob.read_shift(4);
	var encoding = width == 2 ? "dbcs-cont" : "sbcs-cont";
	var msg = cch === 0 ? "" : blob.read_shift(cch, encoding);
	if (fRichSt) blob.l += 4 * cRun;
	if (fExtSt) blob.l += cbExtRst;
	z.t = msg;
	if (!fRichSt) {
		z.raw = "<t>" + z.t + "</t>";
		z.r = z.t;
	}
	current_codepage = cp;
	return z;
}
function parse_XLUnicodeStringNoCch(blob, cch, opts) {
	var retval;
	if (opts) {
		if (opts.biff >= 2 && opts.biff <= 5) return blob.read_shift(cch, "cpstr");
		if (opts.biff >= 12) return blob.read_shift(cch, "dbcs-cont");
	}
	if (blob.read_shift(1) === 0) retval = blob.read_shift(cch, "sbcs-cont");
	else retval = blob.read_shift(cch, "dbcs-cont");
	return retval;
}
function parse_XLUnicodeString(blob, length, opts) {
	var cch = blob.read_shift(opts && opts.biff == 2 ? 1 : 2);
	if (cch === 0) {
		blob.l++;
		return "";
	}
	return parse_XLUnicodeStringNoCch(blob, cch, opts);
}
function parse_XLUnicodeString2(blob, length, opts) {
	if (opts.biff > 5) return parse_XLUnicodeString(blob, length, opts);
	var cch = blob.read_shift(1);
	if (cch === 0) {
		blob.l++;
		return "";
	}
	return blob.read_shift(cch, opts.biff <= 4 || !blob.lens ? "cpstr" : "sbcs-cont");
}
function parse_ControlInfo(blob) {
	var flags = blob.read_shift(1);
	blob.l++;
	var accel = blob.read_shift(2);
	blob.l += 2;
	return [flags, accel];
}
function parse_URLMoniker(blob) {
	var len = blob.read_shift(4), start = blob.l;
	var extra = false;
	if (len > 24) {
		blob.l += len - 24;
		if (blob.read_shift(16) === "795881f43b1d7f48af2c825dc4852763") extra = true;
		blob.l = start;
	}
	var url = blob.read_shift((extra ? len - 24 : len) >> 1, "utf16le").replace(chr0, "");
	if (extra) blob.l += 24;
	return url;
}
function parse_FileMoniker(blob) {
	var cAnti = blob.read_shift(2);
	var preamble = "";
	while (cAnti-- > 0) preamble += "../";
	var ansiPath = blob.read_shift(0, "lpstr-ansi");
	blob.l += 2;
	if (blob.read_shift(2) != 57005) throw new Error("Bad FileMoniker");
	if (blob.read_shift(4) === 0) return preamble + ansiPath.replace(/\\/g, "/");
	var bytes = blob.read_shift(4);
	if (blob.read_shift(2) != 3) throw new Error("Bad FileMoniker");
	var unicodePath = blob.read_shift(bytes >> 1, "utf16le").replace(chr0, "");
	return preamble + unicodePath;
}
function parse_HyperlinkMoniker(blob, length) {
	var clsid = blob.read_shift(16);
	length -= 16;
	switch (clsid) {
		case "e0c9ea79f9bace118c8200aa004ba90b": return parse_URLMoniker(blob, length);
		case "0303000000000000c000000000000046": return parse_FileMoniker(blob, length);
		default: throw new Error("Unsupported Moniker " + clsid);
	}
}
function parse_HyperlinkString(blob) {
	var len = blob.read_shift(4);
	return len > 0 ? blob.read_shift(len, "utf16le").replace(chr0, "") : "";
}
function parse_Hyperlink(blob, length) {
	var end = blob.l + length;
	var sVer = blob.read_shift(4);
	if (sVer !== 2) throw new Error("Unrecognized streamVersion: " + sVer);
	var flags = blob.read_shift(2);
	blob.l += 2;
	var displayName, targetFrameName, moniker, oleMoniker, Loc = "", guid, fileTime;
	if (flags & 16) displayName = parse_HyperlinkString(blob, end - blob.l);
	if (flags & 128) targetFrameName = parse_HyperlinkString(blob, end - blob.l);
	if ((flags & 257) === 257) moniker = parse_HyperlinkString(blob, end - blob.l);
	if ((flags & 257) === 1) oleMoniker = parse_HyperlinkMoniker(blob, end - blob.l);
	if (flags & 8) Loc = parse_HyperlinkString(blob, end - blob.l);
	if (flags & 32) guid = blob.read_shift(16);
	if (flags & 64) fileTime = parse_FILETIME(blob);
	blob.l = end;
	var target = targetFrameName || moniker || oleMoniker || "";
	if (target && Loc) target += "#" + Loc;
	if (!target) target = "#" + Loc;
	if (flags & 2 && target.charAt(0) == "/" && target.charAt(1) != "/") target = "file://" + target;
	var out = { Target: target };
	if (guid) out.guid = guid;
	if (fileTime) out.time = fileTime;
	if (displayName) out.Tooltip = displayName;
	return out;
}
function parse_LongRGBA(blob) {
	return [
		blob.read_shift(1),
		blob.read_shift(1),
		blob.read_shift(1),
		blob.read_shift(1)
	];
}
function parse_LongRGB(blob, length) {
	var x = parse_LongRGBA(blob, length);
	x[3] = 0;
	return x;
}
function parse_XLSCell(blob) {
	return {
		r: blob.read_shift(2),
		c: blob.read_shift(2),
		ixfe: blob.read_shift(2)
	};
}
function parse_frtHeader(blob) {
	var rt = blob.read_shift(2);
	var flags = blob.read_shift(2);
	blob.l += 8;
	return {
		type: rt,
		flags
	};
}
function parse_OptXLUnicodeString(blob, length, opts) {
	return length === 0 ? "" : parse_XLUnicodeString2(blob, length, opts);
}
function parse_XTI(blob, length, opts) {
	var w = opts.biff > 8 ? 4 : 2;
	return [
		blob.read_shift(w),
		blob.read_shift(w, "i"),
		blob.read_shift(w, "i")
	];
}
function parse_RkRec(blob) {
	return [blob.read_shift(2), parse_RkNumber(blob)];
}
function parse_AddinUdf(blob, length, opts) {
	blob.l += 4;
	length -= 4;
	var l = blob.l + length;
	var udfName = parse_ShortXLUnicodeString(blob, length, opts);
	var cb = blob.read_shift(2);
	l -= blob.l;
	if (cb !== l) throw new Error("Malformed AddinUdf: padding = " + l + " != " + cb);
	blob.l += cb;
	return udfName;
}
function parse_Ref8U(blob) {
	var rwFirst = blob.read_shift(2);
	var rwLast = blob.read_shift(2);
	var colFirst = blob.read_shift(2);
	var colLast = blob.read_shift(2);
	return {
		s: {
			c: colFirst,
			r: rwFirst
		},
		e: {
			c: colLast,
			r: rwLast
		}
	};
}
function parse_RefU(blob) {
	var rwFirst = blob.read_shift(2);
	var rwLast = blob.read_shift(2);
	var colFirst = blob.read_shift(1);
	var colLast = blob.read_shift(1);
	return {
		s: {
			c: colFirst,
			r: rwFirst
		},
		e: {
			c: colLast,
			r: rwLast
		}
	};
}
var parse_Ref = parse_RefU;
function parse_FtCmo(blob) {
	blob.l += 4;
	var ot = blob.read_shift(2);
	var id = blob.read_shift(2);
	var flags = blob.read_shift(2);
	blob.l += 12;
	return [
		id,
		ot,
		flags
	];
}
function parse_FtNts(blob) {
	var out = {};
	blob.l += 4;
	blob.l += 16;
	out.fSharedNote = blob.read_shift(2);
	blob.l += 4;
	return out;
}
function parse_FtCf(blob) {
	var out = {};
	blob.l += 4;
	blob.cf = blob.read_shift(2);
	return out;
}
function parse_FtSkip(blob) {
	blob.l += 2;
	blob.l += blob.read_shift(2);
}
var FtTab = {
	0: parse_FtSkip,
	4: parse_FtSkip,
	5: parse_FtSkip,
	6: parse_FtSkip,
	7: parse_FtCf,
	8: parse_FtSkip,
	9: parse_FtSkip,
	10: parse_FtSkip,
	11: parse_FtSkip,
	12: parse_FtSkip,
	13: parse_FtNts,
	14: parse_FtSkip,
	15: parse_FtSkip,
	16: parse_FtSkip,
	17: parse_FtSkip,
	18: parse_FtSkip,
	19: parse_FtSkip,
	20: parse_FtSkip,
	21: parse_FtCmo
};
function parse_FtArray(blob, length) {
	var tgt = blob.l + length;
	var fts = [];
	while (blob.l < tgt) {
		var ft = blob.read_shift(2);
		blob.l -= 2;
		try {
			fts.push(FtTab[ft](blob, tgt - blob.l));
		} catch (e) {
			blob.l = tgt;
			return fts;
		}
	}
	if (blob.l != tgt) blob.l = tgt;
	return fts;
}
function parse_BOF(blob, length) {
	var o = {
		BIFFVer: 0,
		dt: 0
	};
	o.BIFFVer = blob.read_shift(2);
	length -= 2;
	if (length >= 2) {
		o.dt = blob.read_shift(2);
		blob.l -= 2;
	}
	switch (o.BIFFVer) {
		case 1536:
		case 1280:
		case 1024:
		case 768:
		case 512:
		case 2:
		case 7: break;
		default: if (length > 6) throw new Error("Unexpected BIFF Ver " + o.BIFFVer);
	}
	blob.read_shift(length);
	return o;
}
function parse_InterfaceHdr(blob, length) {
	if (length === 0) return 1200;
	blob.read_shift(2);
	return 1200;
}
function parse_WriteAccess(blob, length, opts) {
	if (opts.enc) {
		blob.l += length;
		return "";
	}
	var l = blob.l;
	var UserName = parse_XLUnicodeString2(blob, 0, opts);
	blob.read_shift(length + l - blob.l);
	return UserName;
}
function parse_WsBool(blob, length, opts) {
	var flags = opts && opts.biff == 8 || length == 2 ? blob.read_shift(2) : (blob.l += length, 0);
	return {
		fDialog: flags & 16,
		fBelow: flags & 64,
		fRight: flags & 128
	};
}
function parse_BoundSheet8(blob, length, opts) {
	var pos = blob.read_shift(4);
	var hidden = blob.read_shift(1) & 3;
	var dt = blob.read_shift(1);
	switch (dt) {
		case 0:
			dt = "Worksheet";
			break;
		case 1:
			dt = "Macrosheet";
			break;
		case 2:
			dt = "Chartsheet";
			break;
		case 6: dt = "VBAModule";
	}
	var name = parse_ShortXLUnicodeString(blob, 0, opts);
	if (name.length === 0) name = "Sheet1";
	return {
		pos,
		hs: hidden,
		dt,
		name
	};
}
function parse_SST(blob, length) {
	var end = blob.l + length;
	var cnt = blob.read_shift(4);
	var ucnt = blob.read_shift(4);
	var strs = [];
	for (var i = 0; i != ucnt && blob.l < end; ++i) strs.push(parse_XLUnicodeRichExtendedString(blob));
	strs.Count = cnt;
	strs.Unique = ucnt;
	return strs;
}
function parse_ExtSST(blob, length) {
	var extsst = {};
	extsst.dsst = blob.read_shift(2);
	blob.l += length - 2;
	return extsst;
}
function parse_Row(blob) {
	var z = {};
	z.r = blob.read_shift(2);
	z.c = blob.read_shift(2);
	z.cnt = blob.read_shift(2) - z.c;
	var miyRw = blob.read_shift(2);
	blob.l += 4;
	var flags = blob.read_shift(1);
	blob.l += 3;
	if (flags & 7) z.level = flags & 7;
	if (flags & 32) z.hidden = true;
	if (flags & 64) z.hpt = miyRw / 20;
	return z;
}
function parse_ForceFullCalculation(blob) {
	var header = parse_frtHeader(blob);
	if (header.type != 2211) throw new Error("Invalid Future Record " + header.type);
	return blob.read_shift(4) !== 0;
}
function parse_RecalcId(blob) {
	blob.read_shift(2);
	return blob.read_shift(4);
}
function parse_DefaultRowHeight(blob, length, opts) {
	var f = 0;
	if (!(opts && opts.biff == 2)) f = blob.read_shift(2);
	var miyRw = blob.read_shift(2);
	if (opts && opts.biff == 2) {
		f = 1 - (miyRw >> 15);
		miyRw &= 32767;
	}
	return [{
		Unsynced: f & 1,
		DyZero: (f & 2) >> 1,
		ExAsc: (f & 4) >> 2,
		ExDsc: (f & 8) >> 3
	}, miyRw];
}
function parse_Window1(blob) {
	var xWn = blob.read_shift(2), yWn = blob.read_shift(2), dxWn = blob.read_shift(2), dyWn = blob.read_shift(2);
	var flags = blob.read_shift(2), iTabCur = blob.read_shift(2), iTabFirst = blob.read_shift(2);
	var ctabSel = blob.read_shift(2), wTabRatio = blob.read_shift(2);
	return {
		Pos: [xWn, yWn],
		Dim: [dxWn, dyWn],
		Flags: flags,
		CurTab: iTabCur,
		FirstTab: iTabFirst,
		Selected: ctabSel,
		TabRatio: wTabRatio
	};
}
function parse_Window2(blob, length, opts) {
	if (opts && opts.biff >= 2 && opts.biff < 5) return {};
	return { RTL: blob.read_shift(2) & 64 };
}
function parse_Pane() {}
function parse_Font(blob, length, opts) {
	var o = {
		dyHeight: blob.read_shift(2),
		fl: blob.read_shift(2)
	};
	switch (opts && opts.biff || 8) {
		case 2: break;
		case 3:
		case 4:
			blob.l += 2;
			break;
		default: blob.l += 10;
	}
	o.name = parse_ShortXLUnicodeString(blob, 0, opts);
	return o;
}
function parse_LabelSst(blob) {
	var cell = parse_XLSCell(blob);
	cell.isst = blob.read_shift(4);
	return cell;
}
function parse_Label(blob, length, opts) {
	if (opts.biffguess && opts.biff == 2) opts.biff = 5;
	var target = blob.l + length;
	var cell = parse_XLSCell(blob, 6);
	if (opts.biff == 2) blob.l++;
	cell.val = parse_XLUnicodeString(blob, target - blob.l, opts);
	return cell;
}
function parse_Format(blob, length, opts) {
	return [blob.read_shift(2), parse_XLUnicodeString2(blob, 0, opts)];
}
var parse_BIFF2Format = parse_XLUnicodeString2;
function parse_Dimensions(blob, length, opts) {
	var end = blob.l + length;
	var w = opts.biff == 8 || !opts.biff ? 4 : 2;
	var r = blob.read_shift(w), R = blob.read_shift(w);
	var c = blob.read_shift(2), C = blob.read_shift(2);
	blob.l = end;
	return {
		s: {
			r,
			c
		},
		e: {
			r: R,
			c: C
		}
	};
}
function parse_RK(blob) {
	var rw = blob.read_shift(2), col = blob.read_shift(2);
	var rkrec = parse_RkRec(blob);
	return {
		r: rw,
		c: col,
		ixfe: rkrec[0],
		rknum: rkrec[1]
	};
}
function parse_MulRk(blob, length) {
	var target = blob.l + length - 2;
	var rw = blob.read_shift(2), col = blob.read_shift(2);
	var rkrecs = [];
	while (blob.l < target) rkrecs.push(parse_RkRec(blob));
	if (blob.l !== target) throw new Error("MulRK read error");
	var lastcol = blob.read_shift(2);
	if (rkrecs.length != lastcol - col + 1) throw new Error("MulRK length mismatch");
	return {
		r: rw,
		c: col,
		C: lastcol,
		rkrec: rkrecs
	};
}
function parse_MulBlank(blob, length) {
	var target = blob.l + length - 2;
	var rw = blob.read_shift(2), col = blob.read_shift(2);
	var ixfes = [];
	while (blob.l < target) ixfes.push(blob.read_shift(2));
	if (blob.l !== target) throw new Error("MulBlank read error");
	var lastcol = blob.read_shift(2);
	if (ixfes.length != lastcol - col + 1) throw new Error("MulBlank length mismatch");
	return {
		r: rw,
		c: col,
		C: lastcol,
		ixfe: ixfes
	};
}
function parse_CellStyleXF(blob, length, style, opts) {
	var o = {};
	var a = blob.read_shift(4), b = blob.read_shift(4);
	var c = blob.read_shift(4), d = blob.read_shift(2);
	o.patternType = XLSFillPattern[c >> 26];
	if (!opts.cellStyles) return o;
	o.alc = a & 7;
	o.fWrap = a >> 3 & 1;
	o.alcV = a >> 4 & 7;
	o.fJustLast = a >> 7 & 1;
	o.trot = a >> 8 & 255;
	o.cIndent = a >> 16 & 15;
	o.fShrinkToFit = a >> 20 & 1;
	o.iReadOrder = a >> 22 & 2;
	o.fAtrNum = a >> 26 & 1;
	o.fAtrFnt = a >> 27 & 1;
	o.fAtrAlc = a >> 28 & 1;
	o.fAtrBdr = a >> 29 & 1;
	o.fAtrPat = a >> 30 & 1;
	o.fAtrProt = a >> 31 & 1;
	o.dgLeft = b & 15;
	o.dgRight = b >> 4 & 15;
	o.dgTop = b >> 8 & 15;
	o.dgBottom = b >> 12 & 15;
	o.icvLeft = b >> 16 & 127;
	o.icvRight = b >> 23 & 127;
	o.grbitDiag = b >> 30 & 3;
	o.icvTop = c & 127;
	o.icvBottom = c >> 7 & 127;
	o.icvDiag = c >> 14 & 127;
	o.dgDiag = c >> 21 & 15;
	o.icvFore = d & 127;
	o.icvBack = d >> 7 & 127;
	o.fsxButton = d >> 14 & 1;
	return o;
}
function parse_XF(blob, length, opts) {
	var o = {};
	o.ifnt = blob.read_shift(2);
	o.numFmtId = blob.read_shift(2);
	o.flags = blob.read_shift(2);
	o.fStyle = o.flags >> 2 & 1;
	length -= 6;
	o.data = parse_CellStyleXF(blob, length, o.fStyle, opts);
	return o;
}
function parse_Guts(blob) {
	blob.l += 4;
	var out = [blob.read_shift(2), blob.read_shift(2)];
	if (out[0] !== 0) out[0]--;
	if (out[1] !== 0) out[1]--;
	if (out[0] > 7 || out[1] > 7) throw new Error("Bad Gutters: " + out.join("|"));
	return out;
}
function parse_BoolErr(blob, length, opts) {
	var cell = parse_XLSCell(blob, 6);
	if (opts.biff == 2 || length == 9) ++blob.l;
	var val = parse_Bes(blob, 2);
	cell.val = val;
	cell.t = val === true || val === false ? "b" : "e";
	return cell;
}
function parse_Number(blob, length, opts) {
	if (opts.biffguess && opts.biff == 2) opts.biff = 5;
	var cell = parse_XLSCell(blob, 6);
	cell.val = parse_Xnum(blob, 8);
	return cell;
}
var parse_XLHeaderFooter = parse_OptXLUnicodeString;
function parse_SupBook(blob, length, opts) {
	var end = blob.l + length;
	var ctab = blob.read_shift(2);
	var cch = blob.read_shift(2);
	opts.sbcch = cch;
	if (cch == 1025 || cch == 14849) return [cch, ctab];
	if (cch < 1 || cch > 255) throw new Error("Unexpected SupBook type: " + cch);
	var virtPath = parse_XLUnicodeStringNoCch(blob, cch);
	var rgst = [];
	while (end > blob.l) rgst.push(parse_XLUnicodeString(blob));
	return [
		cch,
		ctab,
		virtPath,
		rgst
	];
}
function parse_ExternName(blob, length, opts) {
	var flags = blob.read_shift(2);
	var body;
	var o = {
		fBuiltIn: flags & 1,
		fWantAdvise: flags >>> 1 & 1,
		fWantPict: flags >>> 2 & 1,
		fOle: flags >>> 3 & 1,
		fOleLink: flags >>> 4 & 1,
		cf: flags >>> 5 & 1023,
		fIcon: flags >>> 15 & 1
	};
	if (opts.sbcch === 14849) body = parse_AddinUdf(blob, length - 2, opts);
	o.body = body || blob.read_shift(length - 2);
	if (typeof body === "string") o.Name = body;
	return o;
}
var XLSLblBuiltIn = [
	"_xlnm.Consolidate_Area",
	"_xlnm.Auto_Open",
	"_xlnm.Auto_Close",
	"_xlnm.Extract",
	"_xlnm.Database",
	"_xlnm.Criteria",
	"_xlnm.Print_Area",
	"_xlnm.Print_Titles",
	"_xlnm.Recorder",
	"_xlnm.Data_Form",
	"_xlnm.Auto_Activate",
	"_xlnm.Auto_Deactivate",
	"_xlnm.Sheet_Title",
	"_xlnm._FilterDatabase"
];
function parse_Lbl(blob, length, opts) {
	var target = blob.l + length;
	var flags = blob.read_shift(2);
	var chKey = blob.read_shift(1);
	var cch = blob.read_shift(1);
	var cce = blob.read_shift(opts && opts.biff == 2 ? 1 : 2);
	var itab = 0;
	if (!opts || opts.biff >= 5) {
		if (opts.biff != 5) blob.l += 2;
		itab = blob.read_shift(2);
		if (opts.biff == 5) blob.l += 2;
		blob.l += 4;
	}
	var name = parse_XLUnicodeStringNoCch(blob, cch, opts);
	if (flags & 32) name = XLSLblBuiltIn[name.charCodeAt(0)];
	var npflen = target - blob.l;
	if (opts && opts.biff == 2) --npflen;
	var rgce = target == blob.l || cce === 0 || !(npflen > 0) ? [] : parse_NameParsedFormula(blob, npflen, opts, cce);
	return {
		chKey,
		Name: name,
		itab,
		rgce
	};
}
function parse_ExternSheet(blob, length, opts) {
	if (opts.biff < 8) return parse_BIFF5ExternSheet(blob, length, opts);
	var o = [], target = blob.l + length, len = blob.read_shift(opts.biff > 8 ? 4 : 2);
	while (len-- !== 0) o.push(parse_XTI(blob, opts.biff > 8 ? 12 : 6, opts));
	if (blob.l != target) throw new Error("Bad ExternSheet: " + blob.l + " != " + target);
	return o;
}
function parse_BIFF5ExternSheet(blob, length, opts) {
	if (blob[blob.l + 1] == 3) blob[blob.l]++;
	var o = parse_ShortXLUnicodeString(blob, length, opts);
	return o.charCodeAt(0) == 3 ? o.slice(1) : o;
}
function parse_NameCmt(blob, length, opts) {
	if (opts.biff < 8) {
		blob.l += length;
		return;
	}
	var cchName = blob.read_shift(2);
	var cchComment = blob.read_shift(2);
	return [parse_XLUnicodeStringNoCch(blob, cchName, opts), parse_XLUnicodeStringNoCch(blob, cchComment, opts)];
}
function parse_ShrFmla(blob, length, opts) {
	var ref = parse_RefU(blob, 6);
	blob.l++;
	var cUse = blob.read_shift(1);
	length -= 8;
	return [
		parse_SharedParsedFormula(blob, length, opts),
		cUse,
		ref
	];
}
function parse_Array(blob, length, opts) {
	var ref = parse_Ref(blob, 6);
	switch (opts.biff) {
		case 2:
			blob.l++;
			length -= 7;
			break;
		case 3:
		case 4:
			blob.l += 2;
			length -= 8;
			break;
		default:
			blob.l += 6;
			length -= 12;
	}
	return [ref, parse_ArrayParsedFormula(blob, length, opts, ref)];
}
function parse_MTRSettings(blob) {
	return [
		blob.read_shift(4) !== 0,
		blob.read_shift(4) !== 0,
		blob.read_shift(4)
	];
}
function parse_NoteSh(blob, length, opts) {
	if (opts.biff < 8) return;
	var row = blob.read_shift(2), col = blob.read_shift(2);
	var flags = blob.read_shift(2), idObj = blob.read_shift(2);
	var stAuthor = parse_XLUnicodeString2(blob, 0, opts);
	if (opts.biff < 8) blob.read_shift(1);
	return [
		{
			r: row,
			c: col
		},
		stAuthor,
		idObj,
		flags
	];
}
function parse_Note(blob, length, opts) {
	return parse_NoteSh(blob, length, opts);
}
function parse_MergeCells(blob, length) {
	var merges = [];
	var cmcs = blob.read_shift(2);
	while (cmcs--) merges.push(parse_Ref8U(blob, length));
	return merges;
}
function parse_Obj(blob, length, opts) {
	if (opts && opts.biff < 8) return parse_BIFF5Obj(blob, length, opts);
	var cmo = parse_FtCmo(blob, 22);
	return {
		cmo,
		ft: parse_FtArray(blob, length - 22, cmo[1])
	};
}
var parse_BIFF5OT = { 8: function(blob, length) {
	var tgt = blob.l + length;
	blob.l += 10;
	var cf = blob.read_shift(2);
	blob.l += 4;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 4;
	var cchName = blob.read_shift(1);
	blob.l += cchName;
	blob.l = tgt;
	return { fmt: cf };
} };
function parse_BIFF5Obj(blob, length, opts) {
	blob.l += 4;
	var ot = blob.read_shift(2);
	var id = blob.read_shift(2);
	var grbit = blob.read_shift(2);
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 2;
	blob.l += 6;
	length -= 36;
	var fts = [];
	fts.push((parse_BIFF5OT[ot] || parsenoop)(blob, length, opts));
	return {
		cmo: [
			id,
			ot,
			grbit
		],
		ft: fts
	};
}
function parse_TxO(blob, length, opts) {
	var s = blob.l;
	var texts = "";
	try {
		blob.l += 4;
		var ot = (opts.lastobj || { cmo: [0, 0] }).cmo[1];
		if ([
			0,
			5,
			7,
			11,
			12,
			14
		].indexOf(ot) == -1) blob.l += 6;
		else parse_ControlInfo(blob, 6, opts);
		var cchText = blob.read_shift(2);
		blob.read_shift(2);
		parseuint16(blob, 2);
		var len = blob.read_shift(2);
		blob.l += len;
		for (var i = 1; i < blob.lens.length - 1; ++i) {
			if (blob.l - s != blob.lens[i]) throw new Error("TxO: bad continue record");
			var hdr = blob[blob.l];
			var t = parse_XLUnicodeStringNoCch(blob, blob.lens[i + 1] - blob.lens[i] - 1);
			texts += t;
			if (texts.length >= (hdr ? cchText : 2 * cchText)) break;
		}
		if (texts.length !== cchText && texts.length !== cchText * 2) throw new Error("cchText: " + cchText + " != " + texts.length);
		blob.l = s + length;
		return { t: texts };
	} catch (e) {
		blob.l = s + length;
		return { t: texts };
	}
}
function parse_HLink(blob, length) {
	var ref = parse_Ref8U(blob, 8);
	blob.l += 16;
	return [ref, parse_Hyperlink(blob, length - 24)];
}
function parse_HLinkTooltip(blob, length) {
	blob.read_shift(2);
	var ref = parse_Ref8U(blob, 8);
	var wzTooltip = blob.read_shift((length - 10) / 2, "dbcs-cont");
	wzTooltip = wzTooltip.replace(chr0, "");
	return [ref, wzTooltip];
}
function parse_Country(blob) {
	var o = [0, 0], d = blob.read_shift(2);
	o[0] = CountryEnum[d] || d;
	d = blob.read_shift(2);
	o[1] = CountryEnum[d] || d;
	return o;
}
function parse_ClrtClient(blob) {
	var ccv = blob.read_shift(2);
	var o = [];
	while (ccv-- > 0) o.push(parse_LongRGB(blob, 8));
	return o;
}
function parse_Palette(blob) {
	var ccv = blob.read_shift(2);
	var o = [];
	while (ccv-- > 0) o.push(parse_LongRGB(blob, 8));
	return o;
}
function parse_XFCRC(blob) {
	blob.l += 2;
	var o = {
		cxfs: 0,
		crc: 0
	};
	o.cxfs = blob.read_shift(2);
	o.crc = blob.read_shift(4);
	return o;
}
function parse_ColInfo(blob, length, opts) {
	if (!opts.cellStyles) return parsenoop(blob, length);
	var w = opts && opts.biff >= 12 ? 4 : 2;
	var colFirst = blob.read_shift(w);
	var colLast = blob.read_shift(w);
	var coldx = blob.read_shift(w);
	var ixfe = blob.read_shift(w);
	var flags = blob.read_shift(2);
	if (w == 2) blob.l += 2;
	var o = {
		s: colFirst,
		e: colLast,
		w: coldx,
		ixfe,
		flags
	};
	if (opts.biff >= 5 || !opts.biff) o.level = flags >> 8 & 7;
	return o;
}
function parse_Setup(blob, length) {
	var o = {};
	if (length < 32) return o;
	blob.l += 16;
	o.header = parse_Xnum(blob, 8);
	o.footer = parse_Xnum(blob, 8);
	blob.l += 2;
	return o;
}
function parse_ShtProps(blob, length, opts) {
	var def = { area: false };
	if (opts.biff != 5) {
		blob.l += length;
		return def;
	}
	var d = blob.read_shift(1);
	blob.l += 3;
	if (d & 16) def.area = true;
	return def;
}
var parse_Blank = parse_XLSCell;
var parse_Scl = parseuint16a;
var parse_String = parse_XLUnicodeString;
function parse_ImData(blob) {
	var cf = blob.read_shift(2);
	var env = blob.read_shift(2);
	var lcb = blob.read_shift(4);
	var o = {
		fmt: cf,
		env,
		len: lcb,
		data: blob.slice(blob.l, blob.l + lcb)
	};
	blob.l += lcb;
	return o;
}
function parse_BIFF2STR(blob, length, opts) {
	if (opts.biffguess && opts.biff == 5) opts.biff = 2;
	var cell = parse_XLSCell(blob, 6);
	++blob.l;
	var str = parse_XLUnicodeString2(blob, length - 7, opts);
	cell.t = "str";
	cell.val = str;
	return cell;
}
function parse_BIFF2NUM(blob) {
	var cell = parse_XLSCell(blob, 6);
	++blob.l;
	var num = parse_Xnum(blob, 8);
	cell.t = "n";
	cell.val = num;
	return cell;
}
function parse_BIFF2INT(blob) {
	var cell = parse_XLSCell(blob, 6);
	++blob.l;
	var num = blob.read_shift(2);
	cell.t = "n";
	cell.val = num;
	return cell;
}
function parse_BIFF2STRING(blob) {
	var cch = blob.read_shift(1);
	if (cch === 0) {
		blob.l++;
		return "";
	}
	return blob.read_shift(cch, "sbcs-cont");
}
function parse_BIFF2FONTXTRA(blob, length) {
	blob.l += 6;
	blob.l += 2;
	blob.l += 1;
	blob.l += 3;
	blob.l += 1;
	blob.l += length - 13;
}
function parse_RString(blob, length, opts) {
	var end = blob.l + length;
	var cell = parse_XLSCell(blob, 6);
	var str = parse_XLUnicodeStringNoCch(blob, blob.read_shift(2), opts);
	blob.l = end;
	cell.t = "str";
	cell.val = str;
	return cell;
}
var DBF_SUPPORTED_VERSIONS = [
	2,
	3,
	48,
	49,
	131,
	139,
	140,
	245
];
var DBF = /*#__PURE__*/ (function() {
	var dbf_codepage_map = {
		1: 437,
		2: 850,
		3: 1252,
		4: 1e4,
		100: 852,
		101: 866,
		102: 865,
		103: 861,
		104: 895,
		105: 620,
		106: 737,
		107: 857,
		120: 950,
		121: 949,
		122: 936,
		123: 932,
		124: 874,
		125: 1255,
		126: 1256,
		150: 10007,
		151: 10029,
		152: 10006,
		200: 1250,
		201: 1251,
		202: 1254,
		203: 1253,
		0: 20127,
		8: 865,
		9: 437,
		10: 850,
		11: 437,
		13: 437,
		14: 850,
		15: 437,
		16: 850,
		17: 437,
		18: 850,
		19: 932,
		20: 850,
		21: 437,
		22: 850,
		23: 865,
		24: 437,
		25: 437,
		26: 850,
		27: 437,
		28: 863,
		29: 850,
		31: 852,
		34: 852,
		35: 852,
		36: 860,
		37: 850,
		38: 866,
		55: 850,
		64: 852,
		77: 936,
		78: 949,
		79: 950,
		80: 874,
		87: 1252,
		88: 1252,
		89: 1252,
		108: 863,
		134: 737,
		135: 852,
		136: 857,
		204: 1257,
		255: 16969
	};
	var dbf_reverse_map = evert({
		1: 437,
		2: 850,
		3: 1252,
		4: 1e4,
		100: 852,
		101: 866,
		102: 865,
		103: 861,
		104: 895,
		105: 620,
		106: 737,
		107: 857,
		120: 950,
		121: 949,
		122: 936,
		123: 932,
		124: 874,
		125: 1255,
		126: 1256,
		150: 10007,
		151: 10029,
		152: 10006,
		200: 1250,
		201: 1251,
		202: 1254,
		203: 1253,
		0: 20127
	});
	function dbf_to_aoa(buf, opts) {
		var out = [];
		var d = new_raw_buf(1);
		switch (opts.type) {
			case "base64":
				d = s2a(Base64_decode(buf));
				break;
			case "binary":
				d = s2a(buf);
				break;
			case "buffer":
			case "array": d = buf;
		}
		prep_blob(d, 0);
		var ft = d.read_shift(1);
		var memo = !!(ft & 136);
		var vfp = false, l7 = false;
		switch (ft) {
			case 2: break;
			case 3: break;
			case 48:
				vfp = true;
				memo = true;
				break;
			case 49:
				vfp = true;
				memo = true;
				break;
			case 131: break;
			case 139: break;
			case 140:
				l7 = true;
				break;
			case 245: break;
			default: throw new Error("DBF Unsupported Version: " + ft.toString(16));
		}
		var nrow = 0, fpos = 521;
		if (ft == 2) nrow = d.read_shift(2);
		d.l += 3;
		if (ft != 2) nrow = d.read_shift(4);
		if (nrow > 1048576) nrow = 1e6;
		if (ft != 2) fpos = d.read_shift(2);
		var rlen = d.read_shift(2);
		var current_cp = opts.codepage || 1252;
		if (ft != 2) {
			d.l += 16;
			d.read_shift(1);
			if (d[d.l] !== 0) current_cp = dbf_codepage_map[d[d.l]];
			d.l += 1;
			d.l += 2;
		}
		if (l7) d.l += 36;
		var fields = [], field = {};
		var hend = Math.min(d.length, ft == 2 ? 521 : fpos - 10 - (vfp ? 264 : 0));
		var ww = l7 ? 32 : 11;
		while (d.l < hend && d[d.l] != 13) {
			field = {};
			field.name = $cptable.utils.decode(current_cp, d.slice(d.l, d.l + ww)).replace(/[\u0000\r\n].*$/g, "");
			d.l += ww;
			field.type = String.fromCharCode(d.read_shift(1));
			if (ft != 2 && !l7) field.offset = d.read_shift(4);
			field.len = d.read_shift(1);
			if (ft == 2) field.offset = d.read_shift(2);
			field.dec = d.read_shift(1);
			if (field.name.length) fields.push(field);
			if (ft != 2) d.l += l7 ? 13 : 14;
			switch (field.type) {
				case "B":
					if ((!vfp || field.len != 8) && opts.WTF) console.log("Skipping " + field.name + ":" + field.type);
					break;
				case "G":
				case "P":
					if (opts.WTF) console.log("Skipping " + field.name + ":" + field.type);
					break;
				case "+":
				case "0":
				case "@":
				case "C":
				case "D":
				case "F":
				case "I":
				case "L":
				case "M":
				case "N":
				case "O":
				case "T":
				case "Y": break;
				default: throw new Error("Unknown Field Type: " + field.type);
			}
		}
		if (d[d.l] !== 13) d.l = fpos - 1;
		if (d.read_shift(1) !== 13) throw new Error("DBF Terminator not found " + d.l + " " + d[d.l]);
		d.l = fpos;
		var R = 0, C = 0;
		out[0] = [];
		for (C = 0; C != fields.length; ++C) out[0][C] = fields[C].name;
		while (nrow-- > 0) {
			if (d[d.l] === 42) {
				d.l += rlen;
				continue;
			}
			++d.l;
			out[++R] = [];
			C = 0;
			for (C = 0; C != fields.length; ++C) {
				var dd = d.slice(d.l, d.l + fields[C].len);
				d.l += fields[C].len;
				prep_blob(dd, 0);
				var s = $cptable.utils.decode(current_cp, dd);
				switch (fields[C].type) {
					case "C":
						if (s.trim().length) out[R][C] = s.replace(/\s+$/, "");
						break;
					case "D":
						if (s.length === 8) out[R][C] = new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
						else out[R][C] = s;
						break;
					case "F":
						out[R][C] = parseFloat(s.trim());
						break;
					case "+":
					case "I":
						out[R][C] = l7 ? dd.read_shift(-4, "i") ^ 0x80000000 : dd.read_shift(4, "i");
						break;
					case "L":
						switch (s.trim().toUpperCase()) {
							case "Y":
							case "T":
								out[R][C] = true;
								break;
							case "N":
							case "F":
								out[R][C] = false;
								break;
							case "":
							case "?": break;
							default: throw new Error("DBF Unrecognized L:|" + s + "|");
						}
						break;
					case "M":
						if (!memo) throw new Error("DBF Unexpected MEMO for type " + ft.toString(16));
						out[R][C] = "##MEMO##" + (l7 ? parseInt(s.trim(), 10) : dd.read_shift(4));
						break;
					case "N":
						s = s.replace(/\u0000/g, "").trim();
						if (s && s != ".") out[R][C] = +s || 0;
						break;
					case "@":
						out[R][C] = /* @__PURE__ */ new Date(dd.read_shift(-8, "f") - 621356832e5);
						break;
					case "T":
						out[R][C] = new Date((dd.read_shift(4) - 2440588) * 864e5 + dd.read_shift(4));
						break;
					case "Y":
						out[R][C] = dd.read_shift(4, "i") / 1e4 + dd.read_shift(4, "i") / 1e4 * Math.pow(2, 32);
						break;
					case "O":
						out[R][C] = -dd.read_shift(-8, "f");
						break;
					case "B": if (vfp && fields[C].len == 8) {
						out[R][C] = dd.read_shift(8, "f");
						break;
					}
					case "G":
					case "P":
						dd.l += fields[C].len;
						break;
					case "0": if (fields[C].name === "_NullFlags") break;
					default: throw new Error("DBF Unsupported data type " + fields[C].type);
				}
			}
		}
		if (ft != 2) {
			if (d.l < d.length && d[d.l++] != 26) throw new Error("DBF EOF Marker missing " + (d.l - 1) + " of " + d.length + " " + d[d.l - 1].toString(16));
		}
		if (opts && opts.sheetRows) out = out.slice(0, opts.sheetRows);
		opts.DBF = fields;
		return out;
	}
	function dbf_to_sheet(buf, opts) {
		var o = opts || {};
		if (!o.dateNF) o.dateNF = "yyyymmdd";
		var ws = aoa_to_sheet(dbf_to_aoa(buf, o), o);
		ws["!cols"] = o.DBF.map(function(field) {
			return {
				wch: field.len,
				DBF: field
			};
		});
		delete o.DBF;
		return ws;
	}
	function dbf_to_workbook(buf, opts) {
		try {
			return sheet_to_workbook(dbf_to_sheet(buf, opts), opts);
		} catch (e) {
			if (opts && opts.WTF) throw e;
		}
		return {
			SheetNames: [],
			Sheets: {}
		};
	}
	var _RLEN = {
		"B": 8,
		"C": 250,
		"L": 1,
		"D": 8,
		"?": 0,
		"": 0
	};
	function sheet_to_dbf(ws, opts) {
		var o = opts || {};
		if (+o.codepage >= 0) set_cp(+o.codepage);
		if (o.type == "string") throw new Error("Cannot write DBF to JS string");
		var ba = buf_array();
		var aoa = sheet_to_json(ws, {
			header: 1,
			raw: true,
			cellDates: true
		});
		var headers = aoa[0], data = aoa.slice(1), cols = ws["!cols"] || [];
		var i = 0, j = 0, hcnt = 0, rlen = 1;
		for (i = 0; i < headers.length; ++i) {
			if (((cols[i] || {}).DBF || {}).name) {
				headers[i] = cols[i].DBF.name;
				++hcnt;
				continue;
			}
			if (headers[i] == null) continue;
			++hcnt;
			if (typeof headers[i] === "number") headers[i] = headers[i].toString(10);
			if (typeof headers[i] !== "string") throw new Error("DBF Invalid column name " + headers[i] + " |" + typeof headers[i] + "|");
			if (headers.indexOf(headers[i]) !== i) {
				for (j = 0; j < 1024; ++j) if (headers.indexOf(headers[i] + "_" + j) == -1) {
					headers[i] += "_" + j;
					break;
				}
			}
		}
		var range = safe_decode_range(ws["!ref"]);
		var coltypes = [];
		var colwidths = [];
		var coldecimals = [];
		for (i = 0; i <= range.e.c - range.s.c; ++i) {
			var guess = "", _guess = "", maxlen = 0;
			var col = [];
			for (j = 0; j < data.length; ++j) if (data[j][i] != null) col.push(data[j][i]);
			if (col.length == 0 || headers[i] == null) {
				coltypes[i] = "?";
				continue;
			}
			for (j = 0; j < col.length; ++j) {
				switch (typeof col[j]) {
					case "number":
						_guess = "B";
						break;
					case "string":
						_guess = "C";
						break;
					case "boolean":
						_guess = "L";
						break;
					case "object":
						_guess = col[j] instanceof Date ? "D" : "C";
						break;
					default: _guess = "C";
				}
				maxlen = Math.max(maxlen, String(col[j]).length);
				guess = guess && guess != _guess ? "C" : _guess;
			}
			if (maxlen > 250) maxlen = 250;
			_guess = ((cols[i] || {}).DBF || {}).type;
			if (_guess == "C") {
				if (cols[i].DBF.len > maxlen) maxlen = cols[i].DBF.len;
			}
			if (guess == "B" && _guess == "N") {
				guess = "N";
				coldecimals[i] = cols[i].DBF.dec;
				maxlen = cols[i].DBF.len;
			}
			colwidths[i] = guess == "C" || _guess == "N" ? maxlen : _RLEN[guess] || 0;
			rlen += colwidths[i];
			coltypes[i] = guess;
		}
		var h = ba.next(32);
		h.write_shift(4, 318902576);
		h.write_shift(4, data.length);
		h.write_shift(2, 296 + 32 * hcnt);
		h.write_shift(2, rlen);
		for (i = 0; i < 4; ++i) h.write_shift(4, 0);
		h.write_shift(4, 0 | (+dbf_reverse_map[current_ansi] || 3) << 8);
		for (i = 0, j = 0; i < headers.length; ++i) {
			if (headers[i] == null) continue;
			var hf = ba.next(32);
			var _f = (headers[i].slice(-10) + "\0\0\0\0\0\0\0\0\0\0\0").slice(0, 11);
			hf.write_shift(1, _f, "sbcs");
			hf.write_shift(1, coltypes[i] == "?" ? "C" : coltypes[i], "sbcs");
			hf.write_shift(4, j);
			hf.write_shift(1, colwidths[i] || _RLEN[coltypes[i]] || 0);
			hf.write_shift(1, coldecimals[i] || 0);
			hf.write_shift(1, 2);
			hf.write_shift(4, 0);
			hf.write_shift(1, 0);
			hf.write_shift(4, 0);
			hf.write_shift(4, 0);
			j += colwidths[i] || _RLEN[coltypes[i]] || 0;
		}
		var hb = ba.next(264);
		hb.write_shift(4, 13);
		for (i = 0; i < 65; ++i) hb.write_shift(4, 0);
		for (i = 0; i < data.length; ++i) {
			var rout = ba.next(rlen);
			rout.write_shift(1, 0);
			for (j = 0; j < headers.length; ++j) {
				if (headers[j] == null) continue;
				switch (coltypes[j]) {
					case "L":
						rout.write_shift(1, data[i][j] == null ? 63 : data[i][j] ? 84 : 70);
						break;
					case "B":
						rout.write_shift(8, data[i][j] || 0, "f");
						break;
					case "N":
						var _n = "0";
						if (typeof data[i][j] == "number") _n = data[i][j].toFixed(coldecimals[j] || 0);
						for (hcnt = 0; hcnt < colwidths[j] - _n.length; ++hcnt) rout.write_shift(1, 32);
						rout.write_shift(1, _n, "sbcs");
						break;
					case "D":
						if (!data[i][j]) rout.write_shift(8, "00000000", "sbcs");
						else {
							rout.write_shift(4, ("0000" + data[i][j].getFullYear()).slice(-4), "sbcs");
							rout.write_shift(2, ("00" + (data[i][j].getMonth() + 1)).slice(-2), "sbcs");
							rout.write_shift(2, ("00" + data[i][j].getDate()).slice(-2), "sbcs");
						}
						break;
					case "C":
						var _s = String(data[i][j] != null ? data[i][j] : "").slice(0, colwidths[j]);
						rout.write_shift(1, _s, "sbcs");
						for (hcnt = 0; hcnt < colwidths[j] - _s.length; ++hcnt) rout.write_shift(1, 32);
				}
			}
		}
		ba.next(1).write_shift(1, 26);
		return ba.end();
	}
	return {
		to_workbook: dbf_to_workbook,
		to_sheet: dbf_to_sheet,
		from_sheet: sheet_to_dbf
	};
})();
var SYLK = /*#__PURE__*/ (function() {
	var sylk_escapes = {
		AA: "À",
		BA: "Á",
		CA: "Â",
		DA: 195,
		HA: "Ä",
		JA: 197,
		AE: "È",
		BE: "É",
		CE: "Ê",
		HE: "Ë",
		AI: "Ì",
		BI: "Í",
		CI: "Î",
		HI: "Ï",
		AO: "Ò",
		BO: "Ó",
		CO: "Ô",
		DO: 213,
		HO: "Ö",
		AU: "Ù",
		BU: "Ú",
		CU: "Û",
		HU: "Ü",
		Aa: "à",
		Ba: "á",
		Ca: "â",
		Da: 227,
		Ha: "ä",
		Ja: 229,
		Ae: "è",
		Be: "é",
		Ce: "ê",
		He: "ë",
		Ai: "ì",
		Bi: "í",
		Ci: "î",
		Hi: "ï",
		Ao: "ò",
		Bo: "ó",
		Co: "ô",
		Do: 245,
		Ho: "ö",
		Au: "ù",
		Bu: "ú",
		Cu: "û",
		Hu: "ü",
		KC: "Ç",
		Kc: "ç",
		q: "æ",
		z: "œ",
		a: "Æ",
		j: "Œ",
		DN: 209,
		Dn: 241,
		Hy: 255,
		S: 169,
		c: 170,
		R: 174,
		"B ": 180,
		0: 176,
		1: 177,
		2: 178,
		3: 179,
		5: 181,
		6: 182,
		7: 183,
		Q: 185,
		k: 186,
		b: 208,
		i: 216,
		l: 222,
		s: 240,
		y: 248,
		"!": 161,
		"\"": 162,
		"#": 163,
		"(": 164,
		"%": 165,
		"'": 167,
		"H ": 168,
		"+": 171,
		";": 187,
		"<": 188,
		"=": 189,
		">": 190,
		"?": 191,
		"{": 223
	};
	var sylk_char_regex = new RegExp("\x1BN(" + keys(sylk_escapes).join("|").replace(/\|\|\|/, "|\\||").replace(/([?()+])/g, "\\$1") + "|\\|)", "gm");
	var sylk_char_fn = function(_, $1) {
		var o = sylk_escapes[$1];
		return typeof o == "number" ? _getansi(o) : o;
	};
	var decode_sylk_char = function($$, $1, $2) {
		var newcc = $1.charCodeAt(0) - 32 << 4 | $2.charCodeAt(0) - 48;
		return newcc == 59 ? $$ : _getansi(newcc);
	};
	sylk_escapes["|"] = 254;
	function sylk_to_aoa(d, opts) {
		switch (opts.type) {
			case "base64": return sylk_to_aoa_str(Base64_decode(d), opts);
			case "binary": return sylk_to_aoa_str(d, opts);
			case "buffer": return sylk_to_aoa_str(has_buf && Buffer.isBuffer(d) ? d.toString("binary") : a2s(d), opts);
			case "array": return sylk_to_aoa_str(cc2str(d), opts);
		}
		throw new Error("Unrecognized type " + opts.type);
	}
	function sylk_to_aoa_str(str, opts) {
		var records = str.split(/[\n\r]+/), R = -1, C = -1, ri = 0, rj = 0, arr = [];
		var formats = [];
		var next_cell_format = null;
		var sht = {}, rowinfo = [], colinfo = [], cw = [];
		var Mval = 0, j;
		if (+opts.codepage >= 0) set_cp(+opts.codepage);
		for (; ri !== records.length; ++ri) {
			Mval = 0;
			var rstr = records[ri].trim().replace(/\x1B([\x20-\x2F])([\x30-\x3F])/g, decode_sylk_char).replace(sylk_char_regex, sylk_char_fn);
			var record = rstr.replace(/;;/g, "\0").split(";").map(function(x) {
				return x.replace(/\u0000/g, ";");
			});
			var RT = record[0], val;
			if (rstr.length > 0) switch (RT) {
				case "ID": break;
				case "E": break;
				case "B": break;
				case "O": break;
				case "W": break;
				case "P":
					if (record[1].charAt(0) == "P") formats.push(rstr.slice(3).replace(/;;/g, ";"));
					break;
				case "C":
					var C_seen_K = false, C_seen_X = false, C_seen_S = false, C_seen_E = false, _R = -1, _C = -1;
					for (rj = 1; rj < record.length; ++rj) switch (record[rj].charAt(0)) {
						case "A": break;
						case "X":
							C = parseInt(record[rj].slice(1)) - 1;
							C_seen_X = true;
							break;
						case "Y":
							R = parseInt(record[rj].slice(1)) - 1;
							if (!C_seen_X) C = 0;
							for (j = arr.length; j <= R; ++j) arr[j] = [];
							break;
						case "K":
							val = record[rj].slice(1);
							if (val.charAt(0) === "\"") val = val.slice(1, val.length - 1);
							else if (val === "TRUE") val = true;
							else if (val === "FALSE") val = false;
							else if (!isNaN(fuzzynum(val))) {
								val = fuzzynum(val);
								if (next_cell_format !== null && fmt_is_date(next_cell_format)) val = numdate(val);
							} else if (!isNaN(fuzzydate(val).getDate())) val = parseDate(val);
							C_seen_K = true;
							break;
						case "E":
							C_seen_E = true;
							var formula = rc_to_a1(record[rj].slice(1), {
								r: R,
								c: C
							});
							arr[R][C] = [arr[R][C], formula];
							break;
						case "S":
							C_seen_S = true;
							arr[R][C] = [arr[R][C], "S5S"];
							break;
						case "G": break;
						case "R":
							_R = parseInt(record[rj].slice(1)) - 1;
							break;
						case "C":
							_C = parseInt(record[rj].slice(1)) - 1;
							break;
						default: if (opts && opts.WTF) throw new Error("SYLK bad record " + rstr);
					}
					if (C_seen_K) {
						if (arr[R][C] && arr[R][C].length == 2) arr[R][C][0] = val;
						else arr[R][C] = val;
						next_cell_format = null;
					}
					if (C_seen_S) {
						if (C_seen_E) throw new Error("SYLK shared formula cannot have own formula");
						var shrbase = _R > -1 && arr[_R][_C];
						if (!shrbase || !shrbase[1]) throw new Error("SYLK shared formula cannot find base");
						arr[R][C][1] = shift_formula_str(shrbase[1], {
							r: R - _R,
							c: C - _C
						});
					}
					break;
				case "F":
					var F_seen = 0;
					for (rj = 1; rj < record.length; ++rj) switch (record[rj].charAt(0)) {
						case "X":
							C = parseInt(record[rj].slice(1)) - 1;
							++F_seen;
							break;
						case "Y":
							R = parseInt(record[rj].slice(1)) - 1;
							for (j = arr.length; j <= R; ++j) arr[j] = [];
							break;
						case "M":
							Mval = parseInt(record[rj].slice(1)) / 20;
							break;
						case "F": break;
						case "G": break;
						case "P":
							next_cell_format = formats[parseInt(record[rj].slice(1))];
							break;
						case "S": break;
						case "D": break;
						case "N": break;
						case "W":
							cw = record[rj].slice(1).split(" ");
							for (j = parseInt(cw[0], 10); j <= parseInt(cw[1], 10); ++j) {
								Mval = parseInt(cw[2], 10);
								colinfo[j - 1] = Mval === 0 ? { hidden: true } : { wch: Mval };
								process_col(colinfo[j - 1]);
							}
							break;
						case "C":
							C = parseInt(record[rj].slice(1)) - 1;
							if (!colinfo[C]) colinfo[C] = {};
							break;
						case "R":
							R = parseInt(record[rj].slice(1)) - 1;
							if (!rowinfo[R]) rowinfo[R] = {};
							if (Mval > 0) {
								rowinfo[R].hpt = Mval;
								rowinfo[R].hpx = pt2px(Mval);
							} else if (Mval === 0) rowinfo[R].hidden = true;
							break;
						default: if (opts && opts.WTF) throw new Error("SYLK bad record " + rstr);
					}
					if (F_seen < 1) next_cell_format = null;
					break;
				default: if (opts && opts.WTF) throw new Error("SYLK bad record " + rstr);
			}
		}
		if (rowinfo.length > 0) sht["!rows"] = rowinfo;
		if (colinfo.length > 0) sht["!cols"] = colinfo;
		if (opts && opts.sheetRows) arr = arr.slice(0, opts.sheetRows);
		return [arr, sht];
	}
	function sylk_to_sheet(d, opts) {
		var aoasht = sylk_to_aoa(d, opts);
		var aoa = aoasht[0], ws = aoasht[1];
		var o = aoa_to_sheet(aoa, opts);
		keys(ws).forEach(function(k) {
			o[k] = ws[k];
		});
		return o;
	}
	function sylk_to_workbook(d, opts) {
		return sheet_to_workbook(sylk_to_sheet(d, opts), opts);
	}
	function write_ws_cell_sylk(cell, ws, R, C) {
		var o = "C;Y" + (R + 1) + ";X" + (C + 1) + ";K";
		switch (cell.t) {
			case "n":
				o += cell.v || 0;
				if (cell.f && !cell.F) o += ";E" + a1_to_rc(cell.f, {
					r: R,
					c: C
				});
				break;
			case "b":
				o += cell.v ? "TRUE" : "FALSE";
				break;
			case "e":
				o += cell.w || cell.v;
				break;
			case "d":
				o += "\"" + (cell.w || cell.v) + "\"";
				break;
			case "s": o += "\"" + cell.v.replace(/"/g, "").replace(/;/g, ";;") + "\"";
		}
		return o;
	}
	function write_ws_cols_sylk(out, cols) {
		cols.forEach(function(col, i) {
			var rec = "F;W" + (i + 1) + " " + (i + 1) + " ";
			if (col.hidden) rec += "0";
			else {
				if (typeof col.width == "number" && !col.wpx) col.wpx = width2px(col.width);
				if (typeof col.wpx == "number" && !col.wch) col.wch = px2char(col.wpx);
				if (typeof col.wch == "number") rec += Math.round(col.wch);
			}
			if (rec.charAt(rec.length - 1) != " ") out.push(rec);
		});
	}
	function write_ws_rows_sylk(out, rows) {
		rows.forEach(function(row, i) {
			var rec = "F;";
			if (row.hidden) rec += "M0;";
			else if (row.hpt) rec += "M" + 20 * row.hpt + ";";
			else if (row.hpx) rec += "M" + 20 * px2pt(row.hpx) + ";";
			if (rec.length > 2) out.push(rec + "R" + (i + 1));
		});
	}
	function sheet_to_sylk(ws, opts) {
		var preamble = ["ID;PWXL;N;E"], o = [];
		var r = safe_decode_range(ws["!ref"]), cell;
		var dense = Array.isArray(ws);
		var RS = "\r\n";
		preamble.push("P;PGeneral");
		preamble.push("F;P0;DG0G8;M255");
		if (ws["!cols"]) write_ws_cols_sylk(preamble, ws["!cols"]);
		if (ws["!rows"]) write_ws_rows_sylk(preamble, ws["!rows"]);
		preamble.push("B;Y" + (r.e.r - r.s.r + 1) + ";X" + (r.e.c - r.s.c + 1) + ";D" + [
			r.s.c,
			r.s.r,
			r.e.c,
			r.e.r
		].join(" "));
		for (var R = r.s.r; R <= r.e.r; ++R) for (var C = r.s.c; C <= r.e.c; ++C) {
			var coord = encode_cell({
				r: R,
				c: C
			});
			cell = dense ? (ws[R] || [])[C] : ws[coord];
			if (!cell || cell.v == null && (!cell.f || cell.F)) continue;
			o.push(write_ws_cell_sylk(cell, ws, R, C, opts));
		}
		return preamble.join(RS) + RS + o.join(RS) + "\r\nE\r\n";
	}
	return {
		to_workbook: sylk_to_workbook,
		to_sheet: sylk_to_sheet,
		from_sheet: sheet_to_sylk
	};
})();
var DIF = /*#__PURE__*/ (function() {
	function dif_to_aoa(d, opts) {
		switch (opts.type) {
			case "base64": return dif_to_aoa_str(Base64_decode(d), opts);
			case "binary": return dif_to_aoa_str(d, opts);
			case "buffer": return dif_to_aoa_str(has_buf && Buffer.isBuffer(d) ? d.toString("binary") : a2s(d), opts);
			case "array": return dif_to_aoa_str(cc2str(d), opts);
		}
		throw new Error("Unrecognized type " + opts.type);
	}
	function dif_to_aoa_str(str, opts) {
		var records = str.split("\n"), R = -1, C = -1, ri = 0, arr = [];
		for (; ri !== records.length; ++ri) {
			if (records[ri].trim() === "BOT") {
				arr[++R] = [];
				C = 0;
				continue;
			}
			if (R < 0) continue;
			var metadata = records[ri].trim().split(",");
			var type = metadata[0], value = metadata[1];
			++ri;
			var data = records[ri] || "";
			while ((data.match(/["]/g) || []).length & 1 && ri < records.length - 1) data += "\n" + records[++ri];
			data = data.trim();
			switch (+type) {
				case -1:
					if (data === "BOT") {
						arr[++R] = [];
						C = 0;
						continue;
					} else if (data !== "EOD") throw new Error("Unrecognized DIF special command " + data);
					break;
				case 0:
					if (data === "TRUE") arr[R][C] = true;
					else if (data === "FALSE") arr[R][C] = false;
					else if (!isNaN(fuzzynum(value))) arr[R][C] = fuzzynum(value);
					else if (!isNaN(fuzzydate(value).getDate())) arr[R][C] = parseDate(value);
					else arr[R][C] = value;
					++C;
					break;
				case 1:
					data = data.slice(1, data.length - 1);
					data = data.replace(/""/g, "\"");
					if (DIF_XL && data && data.match(/^=".*"$/)) data = data.slice(2, -1);
					arr[R][C++] = data !== "" ? data : null;
			}
			if (data === "EOD") break;
		}
		if (opts && opts.sheetRows) arr = arr.slice(0, opts.sheetRows);
		return arr;
	}
	function dif_to_sheet(str, opts) {
		return aoa_to_sheet(dif_to_aoa(str, opts), opts);
	}
	function dif_to_workbook(str, opts) {
		return sheet_to_workbook(dif_to_sheet(str, opts), opts);
	}
	return {
		to_workbook: dif_to_workbook,
		to_sheet: dif_to_sheet,
		from_sheet: /* @__PURE__ */ (function() {
			var push_field = function pf(o, topic, v, n, s) {
				o.push(topic);
				o.push(v + "," + n);
				o.push("\"" + s.replace(/"/g, "\"\"") + "\"");
			};
			var push_value = function po(o, type, v, s) {
				o.push(type + "," + v);
				o.push(type == 1 ? "\"" + s.replace(/"/g, "\"\"") + "\"" : s);
			};
			return function sheet_to_dif(ws) {
				var o = [];
				var r = safe_decode_range(ws["!ref"]), cell;
				var dense = Array.isArray(ws);
				push_field(o, "TABLE", 0, 1, "sheetjs");
				push_field(o, "VECTORS", 0, r.e.r - r.s.r + 1, "");
				push_field(o, "TUPLES", 0, r.e.c - r.s.c + 1, "");
				push_field(o, "DATA", 0, 0, "");
				for (var R = r.s.r; R <= r.e.r; ++R) {
					push_value(o, -1, 0, "BOT");
					for (var C = r.s.c; C <= r.e.c; ++C) {
						var coord = encode_cell({
							r: R,
							c: C
						});
						cell = dense ? (ws[R] || [])[C] : ws[coord];
						if (!cell) {
							push_value(o, 1, 0, "");
							continue;
						}
						switch (cell.t) {
							case "n":
								var val = DIF_XL ? cell.w : cell.v;
								if (!val && cell.v != null) val = cell.v;
								if (val == null) {
									if (DIF_XL && cell.f && !cell.F) push_value(o, 1, 0, "=" + cell.f);
									else push_value(o, 1, 0, "");
								} else push_value(o, 0, val, "V");
								break;
							case "b":
								push_value(o, 0, cell.v ? 1 : 0, cell.v ? "TRUE" : "FALSE");
								break;
							case "s":
								push_value(o, 1, 0, !DIF_XL || isNaN(cell.v) ? cell.v : "=\"" + cell.v + "\"");
								break;
							case "d":
								if (!cell.w) cell.w = SSF_format(cell.z || table_fmt[14], datenum(parseDate(cell.v)));
								if (DIF_XL) push_value(o, 0, cell.w, "V");
								else push_value(o, 1, 0, cell.w);
								break;
							default: push_value(o, 1, 0, "");
						}
					}
				}
				push_value(o, -1, 0, "EOD");
				return o.join("\r\n");
			};
		})()
	};
})();
var ETH = /*#__PURE__*/ (function() {
	function decode(s) {
		return s.replace(/\\b/g, "\\").replace(/\\c/g, ":").replace(/\\n/g, "\n");
	}
	function encode(s) {
		return s.replace(/\\/g, "\\b").replace(/:/g, "\\c").replace(/\n/g, "\\n");
	}
	function eth_to_aoa(str, opts) {
		var records = str.split("\n"), R = -1, C = -1, ri = 0, arr = [];
		for (; ri !== records.length; ++ri) {
			var record = records[ri].trim().split(":");
			if (record[0] !== "cell") continue;
			var addr = decode_cell(record[1]);
			if (arr.length <= addr.r) {
				for (R = arr.length; R <= addr.r; ++R) if (!arr[R]) arr[R] = [];
			}
			R = addr.r;
			C = addr.c;
			switch (record[2]) {
				case "t":
					arr[R][C] = decode(record[3]);
					break;
				case "v":
					arr[R][C] = +record[3];
					break;
				case "vtf": var _f = record[record.length - 1];
				case "vtc":
					switch (record[3]) {
						case "nl":
							arr[R][C] = +record[4] ? true : false;
							break;
						default: arr[R][C] = +record[4];
					}
					if (record[2] == "vtf") arr[R][C] = [arr[R][C], _f];
			}
		}
		if (opts && opts.sheetRows) arr = arr.slice(0, opts.sheetRows);
		return arr;
	}
	function eth_to_sheet(d, opts) {
		return aoa_to_sheet(eth_to_aoa(d, opts), opts);
	}
	function eth_to_workbook(d, opts) {
		return sheet_to_workbook(eth_to_sheet(d, opts), opts);
	}
	var header = [
		"socialcalc:version:1.5",
		"MIME-Version: 1.0",
		"Content-Type: multipart/mixed; boundary=SocialCalcSpreadsheetControlSave"
	].join("\n");
	var sep = ["--SocialCalcSpreadsheetControlSave", "Content-type: text/plain; charset=UTF-8"].join("\n") + "\n";
	var meta = ["# SocialCalc Spreadsheet Control Save", "part:sheet"].join("\n");
	var end = "--SocialCalcSpreadsheetControlSave--";
	function sheet_to_eth_data(ws) {
		if (!ws || !ws["!ref"]) return "";
		var o = [], oo = [], cell, coord = "";
		var r = decode_range(ws["!ref"]);
		var dense = Array.isArray(ws);
		for (var R = r.s.r; R <= r.e.r; ++R) for (var C = r.s.c; C <= r.e.c; ++C) {
			coord = encode_cell({
				r: R,
				c: C
			});
			cell = dense ? (ws[R] || [])[C] : ws[coord];
			if (!cell || cell.v == null || cell.t === "z") continue;
			oo = [
				"cell",
				coord,
				"t"
			];
			switch (cell.t) {
				case "s":
				case "str":
					oo.push(encode(cell.v));
					break;
				case "n":
					if (!cell.f) {
						oo[2] = "v";
						oo[3] = cell.v;
					} else {
						oo[2] = "vtf";
						oo[3] = "n";
						oo[4] = cell.v;
						oo[5] = encode(cell.f);
					}
					break;
				case "b":
					oo[2] = "vt" + (cell.f ? "f" : "c");
					oo[3] = "nl";
					oo[4] = cell.v ? "1" : "0";
					oo[5] = encode(cell.f || (cell.v ? "TRUE" : "FALSE"));
					break;
				case "d":
					var t = datenum(parseDate(cell.v));
					oo[2] = "vtc";
					oo[3] = "nd";
					oo[4] = "" + t;
					oo[5] = cell.w || SSF_format(cell.z || table_fmt[14], t);
					break;
				case "e": continue;
			}
			o.push(oo.join(":"));
		}
		o.push("sheet:c:" + (r.e.c - r.s.c + 1) + ":r:" + (r.e.r - r.s.r + 1) + ":tvf:1");
		o.push("valueformat:1:text-wiki");
		return o.join("\n");
	}
	function sheet_to_eth(ws) {
		return [
			header,
			sep,
			meta,
			sep,
			sheet_to_eth_data(ws),
			end
		].join("\n");
	}
	return {
		to_workbook: eth_to_workbook,
		to_sheet: eth_to_sheet,
		from_sheet: sheet_to_eth
	};
})();
var PRN = /*#__PURE__*/ (function() {
	function set_text_arr(data, arr, R, C, o) {
		if (o.raw) arr[R][C] = data;
		else if (data === "") {} else if (data === "TRUE") arr[R][C] = true;
		else if (data === "FALSE") arr[R][C] = false;
		else if (!isNaN(fuzzynum(data))) arr[R][C] = fuzzynum(data);
		else if (!isNaN(fuzzydate(data).getDate())) arr[R][C] = parseDate(data);
		else arr[R][C] = data;
	}
	function prn_to_aoa_str(f, opts) {
		var o = opts || {};
		var arr = [];
		if (!f || f.length === 0) return arr;
		var lines = f.split(/[\r\n]/);
		var L = lines.length - 1;
		while (L >= 0 && lines[L].length === 0) --L;
		var start = 10, idx = 0;
		var R = 0;
		for (; R <= L; ++R) {
			idx = lines[R].indexOf(" ");
			if (idx == -1) idx = lines[R].length;
			else idx++;
			start = Math.max(start, idx);
		}
		for (R = 0; R <= L; ++R) {
			arr[R] = [];
			var C = 0;
			set_text_arr(lines[R].slice(0, start).trim(), arr, R, C, o);
			for (C = 1; C <= (lines[R].length - start) / 10 + 1; ++C) set_text_arr(lines[R].slice(start + (C - 1) * 10, start + C * 10).trim(), arr, R, C, o);
		}
		if (o.sheetRows) arr = arr.slice(0, o.sheetRows);
		return arr;
	}
	var guess_seps = {
		44: ",",
		9: "	",
		59: ";",
		124: "|"
	};
	var guess_sep_weights = {
		44: 3,
		9: 2,
		59: 1,
		124: 0
	};
	function guess_sep(str) {
		var cnt = {}, instr = false, end = 0, cc = 0;
		for (; end < str.length; ++end) if ((cc = str.charCodeAt(end)) == 34) instr = !instr;
		else if (!instr && cc in guess_seps) cnt[cc] = (cnt[cc] || 0) + 1;
		cc = [];
		for (end in cnt) if (Object.prototype.hasOwnProperty.call(cnt, end)) cc.push([cnt[end], end]);
		if (!cc.length) {
			cnt = guess_sep_weights;
			for (end in cnt) if (Object.prototype.hasOwnProperty.call(cnt, end)) cc.push([cnt[end], end]);
		}
		cc.sort(function(a, b) {
			return a[0] - b[0] || guess_sep_weights[a[1]] - guess_sep_weights[b[1]];
		});
		return guess_seps[cc.pop()[1]] || 44;
	}
	function dsv_to_sheet_str(str, opts) {
		var o = opts || {};
		var sep = "";
		if (DENSE != null && o.dense == null) o.dense = DENSE;
		var ws = o.dense ? [] : {};
		var range = {
			s: {
				c: 0,
				r: 0
			},
			e: {
				c: 0,
				r: 0
			}
		};
		if (str.slice(0, 4) == "sep=") {
			if (str.charCodeAt(5) == 13 && str.charCodeAt(6) == 10) {
				sep = str.charAt(4);
				str = str.slice(7);
			} else if (str.charCodeAt(5) == 13 || str.charCodeAt(5) == 10) {
				sep = str.charAt(4);
				str = str.slice(6);
			} else sep = guess_sep(str.slice(0, 1024));
		} else if (o && o.FS) sep = o.FS;
		else sep = guess_sep(str.slice(0, 1024));
		var R = 0, C = 0, v = 0;
		var start = 0, end = 0, sepcc = sep.charCodeAt(0), instr = false, cc = 0, startcc = str.charCodeAt(0);
		str = str.replace(/\r\n/gm, "\n");
		var _re = o.dateNF != null ? dateNF_regex(o.dateNF) : null;
		function finish_cell() {
			var s = str.slice(start, end);
			var cell = {};
			if (s.charAt(0) == "\"" && s.charAt(s.length - 1) == "\"") s = s.slice(1, -1).replace(/""/g, "\"");
			if (s.length === 0) cell.t = "z";
			else if (o.raw) {
				cell.t = "s";
				cell.v = s;
			} else if (s.trim().length === 0) {
				cell.t = "s";
				cell.v = s;
			} else if (s.charCodeAt(0) == 61) {
				if (s.charCodeAt(1) == 34 && s.charCodeAt(s.length - 1) == 34) {
					cell.t = "s";
					cell.v = s.slice(2, -1).replace(/""/g, "\"");
				} else if (fuzzyfmla(s)) {
					cell.t = "n";
					cell.f = s.slice(1);
				} else {
					cell.t = "s";
					cell.v = s;
				}
			} else if (s == "TRUE") {
				cell.t = "b";
				cell.v = true;
			} else if (s == "FALSE") {
				cell.t = "b";
				cell.v = false;
			} else if (!isNaN(v = fuzzynum(s))) {
				cell.t = "n";
				if (o.cellText !== false) cell.w = s;
				cell.v = v;
			} else if (!isNaN(fuzzydate(s).getDate()) || _re && s.match(_re)) {
				cell.z = o.dateNF || table_fmt[14];
				var k = 0;
				if (_re && s.match(_re)) {
					s = dateNF_fix(s, o.dateNF, s.match(_re) || []);
					k = 1;
				}
				if (o.cellDates) {
					cell.t = "d";
					cell.v = parseDate(s, k);
				} else {
					cell.t = "n";
					cell.v = datenum(parseDate(s, k));
				}
				if (o.cellText !== false) cell.w = SSF_format(cell.z, cell.v instanceof Date ? datenum(cell.v) : cell.v);
				if (!o.cellNF) delete cell.z;
			} else {
				cell.t = "s";
				cell.v = s;
			}
			if (cell.t == "z") {} else if (o.dense) {
				if (!ws[R]) ws[R] = [];
				ws[R][C] = cell;
			} else ws[encode_cell({
				c: C,
				r: R
			})] = cell;
			start = end + 1;
			startcc = str.charCodeAt(start);
			if (range.e.c < C) range.e.c = C;
			if (range.e.r < R) range.e.r = R;
			if (cc == sepcc) ++C;
			else {
				C = 0;
				++R;
				if (o.sheetRows && o.sheetRows <= R) return true;
			}
		}
		outer: for (; end < str.length; ++end) switch (cc = str.charCodeAt(end)) {
			case 34:
				if (startcc === 34) instr = !instr;
				break;
			case sepcc:
			case 10:
			case 13: if (!instr && finish_cell()) break outer;
		}
		if (end - start > 0) finish_cell();
		ws["!ref"] = encode_range(range);
		return ws;
	}
	function prn_to_sheet_str(str, opts) {
		if (!(opts && opts.PRN)) return dsv_to_sheet_str(str, opts);
		if (opts.FS) return dsv_to_sheet_str(str, opts);
		if (str.slice(0, 4) == "sep=") return dsv_to_sheet_str(str, opts);
		if (str.indexOf("	") >= 0 || str.indexOf(",") >= 0 || str.indexOf(";") >= 0) return dsv_to_sheet_str(str, opts);
		return aoa_to_sheet(prn_to_aoa_str(str, opts), opts);
	}
	function prn_to_sheet(d, opts) {
		var str = "", bytes = opts.type == "string" ? [
			0,
			0,
			0,
			0
		] : firstbyte(d, opts);
		switch (opts.type) {
			case "base64":
				str = Base64_decode(d);
				break;
			case "binary":
				str = d;
				break;
			case "buffer":
				if (opts.codepage == 65001) str = d.toString("utf8");
				else {
					opts.codepage;
					str = has_buf && Buffer.isBuffer(d) ? d.toString("binary") : a2s(d);
				}
				break;
			case "array":
				str = cc2str(d);
				break;
			case "string":
				str = d;
				break;
			default: throw new Error("Unrecognized type " + opts.type);
		}
		if (bytes[0] == 239 && bytes[1] == 187 && bytes[2] == 191) str = utf8read(str.slice(3));
		else if (opts.type != "string" && opts.type != "buffer" && opts.codepage == 65001) str = utf8read(str);
		else opts.type;
		if (str.slice(0, 19) == "socialcalc:version:") return ETH.to_sheet(opts.type == "string" ? str : utf8read(str), opts);
		return prn_to_sheet_str(str, opts);
	}
	function prn_to_workbook(d, opts) {
		return sheet_to_workbook(prn_to_sheet(d, opts), opts);
	}
	function sheet_to_prn(ws) {
		var o = [];
		var r = safe_decode_range(ws["!ref"]), cell;
		var dense = Array.isArray(ws);
		for (var R = r.s.r; R <= r.e.r; ++R) {
			var oo = [];
			for (var C = r.s.c; C <= r.e.c; ++C) {
				var coord = encode_cell({
					r: R,
					c: C
				});
				cell = dense ? (ws[R] || [])[C] : ws[coord];
				if (!cell || cell.v == null) {
					oo.push("          ");
					continue;
				}
				var w = (cell.w || (format_cell(cell), cell.w) || "").slice(0, 10);
				while (w.length < 10) w += " ";
				oo.push(w + (C === 0 ? " " : ""));
			}
			o.push(oo.join(""));
		}
		return o.join("\n");
	}
	return {
		to_workbook: prn_to_workbook,
		to_sheet: prn_to_sheet,
		from_sheet: sheet_to_prn
	};
})();
function read_wb_ID(d, opts) {
	var o = opts || {}, OLD_WTF = !!o.WTF;
	o.WTF = true;
	try {
		var out = SYLK.to_workbook(d, o);
		o.WTF = OLD_WTF;
		return out;
	} catch (e) {
		o.WTF = OLD_WTF;
		if (!e.message.match(/SYLK bad record ID/) && OLD_WTF) throw e;
		return PRN.to_workbook(d, opts);
	}
}
var WK_ = /*#__PURE__*/ (function() {
	function lotushopper(data, cb, opts) {
		if (!data) return;
		prep_blob(data, data.l || 0);
		var Enum = opts.Enum || WK1Enum;
		while (data.l < data.length) {
			var RT = data.read_shift(2);
			var R = Enum[RT] || Enum[65535];
			var length = data.read_shift(2);
			var tgt = data.l + length;
			var d = R.f && R.f(data, length, opts);
			data.l = tgt;
			if (cb(d, R, RT)) return;
		}
	}
	function lotus_to_workbook(d, opts) {
		switch (opts.type) {
			case "base64": return lotus_to_workbook_buf(s2a(Base64_decode(d)), opts);
			case "binary": return lotus_to_workbook_buf(s2a(d), opts);
			case "buffer":
			case "array": return lotus_to_workbook_buf(d, opts);
		}
		throw "Unsupported type " + opts.type;
	}
	function lotus_to_workbook_buf(d, opts) {
		if (!d) return d;
		var o = opts || {};
		if (DENSE != null && o.dense == null) o.dense = DENSE;
		var s = o.dense ? [] : {}, n = "Sheet1", next_n = "", sidx = 0;
		var sheets = {}, snames = [], realnames = [];
		var refguess = {
			s: {
				r: 0,
				c: 0
			},
			e: {
				r: 0,
				c: 0
			}
		};
		var sheetRows = o.sheetRows || 0;
		if (d[2] == 0) {
			if (d[3] == 8 || d[3] == 9) {
				if (d.length >= 16 && d[14] == 5 && d[15] === 108) throw new Error("Unsupported Works 3 for Mac file");
			}
		}
		if (d[2] == 2) {
			o.Enum = WK1Enum;
			lotushopper(d, function(val, R, RT) {
				switch (RT) {
					case 0:
						o.vers = val;
						if (val >= 4096) o.qpro = true;
						break;
					case 6:
						refguess = val;
						break;
					case 204:
						if (val) next_n = val;
						break;
					case 222:
						next_n = val;
						break;
					case 15:
					case 51: if (!o.qpro) val[1].v = val[1].v.slice(1);
					case 13:
					case 14:
					case 16:
						if (RT == 14 && (val[2] & 112) == 112 && (val[2] & 15) > 1 && (val[2] & 15) < 15) {
							val[1].z = o.dateNF || table_fmt[14];
							if (o.cellDates) {
								val[1].t = "d";
								val[1].v = numdate(val[1].v);
							}
						}
						if (o.qpro) {
							if (val[3] > sidx) {
								s["!ref"] = encode_range(refguess);
								sheets[n] = s;
								snames.push(n);
								s = o.dense ? [] : {};
								refguess = {
									s: {
										r: 0,
										c: 0
									},
									e: {
										r: 0,
										c: 0
									}
								};
								sidx = val[3];
								n = next_n || "Sheet" + (sidx + 1);
								next_n = "";
							}
						}
						var tmpcell = o.dense ? (s[val[0].r] || [])[val[0].c] : s[encode_cell(val[0])];
						if (tmpcell) {
							tmpcell.t = val[1].t;
							tmpcell.v = val[1].v;
							if (val[1].z != null) tmpcell.z = val[1].z;
							if (val[1].f != null) tmpcell.f = val[1].f;
							break;
						}
						if (o.dense) {
							if (!s[val[0].r]) s[val[0].r] = [];
							s[val[0].r][val[0].c] = val[1];
						} else s[encode_cell(val[0])] = val[1];
				}
			}, o);
		} else if (d[2] == 26 || d[2] == 14) {
			o.Enum = WK3Enum;
			if (d[2] == 14) {
				o.qpro = true;
				d.l = 0;
			}
			lotushopper(d, function(val, R, RT) {
				switch (RT) {
					case 204:
						n = val;
						break;
					case 22: val[1].v = val[1].v.slice(1);
					case 23:
					case 24:
					case 25:
					case 37:
					case 39:
					case 40:
						if (val[3] > sidx) {
							s["!ref"] = encode_range(refguess);
							sheets[n] = s;
							snames.push(n);
							s = o.dense ? [] : {};
							refguess = {
								s: {
									r: 0,
									c: 0
								},
								e: {
									r: 0,
									c: 0
								}
							};
							sidx = val[3];
							n = "Sheet" + (sidx + 1);
						}
						if (sheetRows > 0 && val[0].r >= sheetRows) break;
						if (o.dense) {
							if (!s[val[0].r]) s[val[0].r] = [];
							s[val[0].r][val[0].c] = val[1];
						} else s[encode_cell(val[0])] = val[1];
						if (refguess.e.c < val[0].c) refguess.e.c = val[0].c;
						if (refguess.e.r < val[0].r) refguess.e.r = val[0].r;
						break;
					case 27:
						if (val[14e3]) realnames[val[14e3][0]] = val[14e3][1];
						break;
					case 1537:
						realnames[val[0]] = val[1];
						if (val[0] == sidx) n = val[1];
				}
			}, o);
		} else throw new Error("Unrecognized LOTUS BOF " + d[2]);
		s["!ref"] = encode_range(refguess);
		sheets[next_n || n] = s;
		snames.push(next_n || n);
		if (!realnames.length) return {
			SheetNames: snames,
			Sheets: sheets
		};
		var osheets = {}, rnames = [];
		for (var i = 0; i < realnames.length; ++i) if (sheets[snames[i]]) {
			rnames.push(realnames[i] || snames[i]);
			osheets[realnames[i]] = sheets[realnames[i]] || sheets[snames[i]];
		} else {
			rnames.push(realnames[i]);
			osheets[realnames[i]] = { "!ref": "A1" };
		}
		return {
			SheetNames: rnames,
			Sheets: osheets
		};
	}
	function sheet_to_wk1(ws, opts) {
		var o = opts || {};
		if (+o.codepage >= 0) set_cp(+o.codepage);
		if (o.type == "string") throw new Error("Cannot write WK1 to JS string");
		var ba = buf_array();
		var range = safe_decode_range(ws["!ref"]);
		var dense = Array.isArray(ws);
		var cols = [];
		write_biff_rec(ba, 0, write_BOF_WK1(1030));
		write_biff_rec(ba, 6, write_RANGE(range));
		var max_R = Math.min(range.e.r, 8191);
		for (var R = range.s.r; R <= max_R; ++R) {
			var rr = encode_row(R);
			for (var C = range.s.c; C <= range.e.c; ++C) {
				if (R === range.s.r) cols[C] = encode_col(C);
				var ref = cols[C] + rr;
				var cell = dense ? (ws[R] || [])[C] : ws[ref];
				if (!cell || cell.t == "z") continue;
				if (cell.t == "n") {
					if ((cell.v | 0) == cell.v && cell.v >= -32768 && cell.v <= 32767) write_biff_rec(ba, 13, write_INTEGER(R, C, cell.v));
					else write_biff_rec(ba, 14, write_NUMBER(R, C, cell.v));
				} else {
					var str = format_cell(cell);
					write_biff_rec(ba, 15, write_LABEL(R, C, str.slice(0, 239)));
				}
			}
		}
		write_biff_rec(ba, 1);
		return ba.end();
	}
	function book_to_wk3(wb, opts) {
		var o = opts || {};
		if (+o.codepage >= 0) set_cp(+o.codepage);
		if (o.type == "string") throw new Error("Cannot write WK3 to JS string");
		var ba = buf_array();
		write_biff_rec(ba, 0, write_BOF_WK3(wb));
		for (var i = 0, cnt = 0; i < wb.SheetNames.length; ++i) if ((wb.Sheets[wb.SheetNames[i]] || {})["!ref"]) write_biff_rec(ba, 27, write_XFORMAT_SHEETNAME(wb.SheetNames[i], cnt++));
		var wsidx = 0;
		for (i = 0; i < wb.SheetNames.length; ++i) {
			var ws = wb.Sheets[wb.SheetNames[i]];
			if (!ws || !ws["!ref"]) continue;
			var range = safe_decode_range(ws["!ref"]);
			var dense = Array.isArray(ws);
			var cols = [];
			var max_R = Math.min(range.e.r, 8191);
			for (var R = range.s.r; R <= max_R; ++R) {
				var rr = encode_row(R);
				for (var C = range.s.c; C <= range.e.c; ++C) {
					if (R === range.s.r) cols[C] = encode_col(C);
					var ref = cols[C] + rr;
					var cell = dense ? (ws[R] || [])[C] : ws[ref];
					if (!cell || cell.t == "z") continue;
					if (cell.t == "n") write_biff_rec(ba, 23, write_NUMBER_17(R, C, wsidx, cell.v));
					else {
						var str = format_cell(cell);
						write_biff_rec(ba, 22, write_LABEL_16(R, C, wsidx, str.slice(0, 239)));
					}
				}
			}
			++wsidx;
		}
		write_biff_rec(ba, 1);
		return ba.end();
	}
	function write_BOF_WK1(v) {
		var out = new_buf(2);
		out.write_shift(2, v);
		return out;
	}
	function write_BOF_WK3(wb) {
		var out = new_buf(26);
		out.write_shift(2, 4096);
		out.write_shift(2, 4);
		out.write_shift(4, 0);
		var rows = 0, cols = 0, wscnt = 0;
		for (var i = 0; i < wb.SheetNames.length; ++i) {
			var name = wb.SheetNames[i];
			var ws = wb.Sheets[name];
			if (!ws || !ws["!ref"]) continue;
			++wscnt;
			var range = decode_range(ws["!ref"]);
			if (rows < range.e.r) rows = range.e.r;
			if (cols < range.e.c) cols = range.e.c;
		}
		if (rows > 8191) rows = 8191;
		out.write_shift(2, rows);
		out.write_shift(1, wscnt);
		out.write_shift(1, cols);
		out.write_shift(2, 0);
		out.write_shift(2, 0);
		out.write_shift(1, 1);
		out.write_shift(1, 2);
		out.write_shift(4, 0);
		out.write_shift(4, 0);
		return out;
	}
	function parse_RANGE(blob, length, opts) {
		var o = {
			s: {
				c: 0,
				r: 0
			},
			e: {
				c: 0,
				r: 0
			}
		};
		if (length == 8 && opts.qpro) {
			o.s.c = blob.read_shift(1);
			blob.l++;
			o.s.r = blob.read_shift(2);
			o.e.c = blob.read_shift(1);
			blob.l++;
			o.e.r = blob.read_shift(2);
			return o;
		}
		o.s.c = blob.read_shift(2);
		o.s.r = blob.read_shift(2);
		if (length == 12 && opts.qpro) blob.l += 2;
		o.e.c = blob.read_shift(2);
		o.e.r = blob.read_shift(2);
		if (length == 12 && opts.qpro) blob.l += 2;
		if (o.s.c == 65535) o.s.c = o.e.c = o.s.r = o.e.r = 0;
		return o;
	}
	function write_RANGE(range) {
		var out = new_buf(8);
		out.write_shift(2, range.s.c);
		out.write_shift(2, range.s.r);
		out.write_shift(2, range.e.c);
		out.write_shift(2, range.e.r);
		return out;
	}
	function parse_cell(blob, length, opts) {
		var o = [
			{
				c: 0,
				r: 0
			},
			{
				t: "n",
				v: 0
			},
			0,
			0
		];
		if (opts.qpro && opts.vers != 20768) {
			o[0].c = blob.read_shift(1);
			o[3] = blob.read_shift(1);
			o[0].r = blob.read_shift(2);
			blob.l += 2;
		} else {
			o[2] = blob.read_shift(1);
			o[0].c = blob.read_shift(2);
			o[0].r = blob.read_shift(2);
		}
		return o;
	}
	function parse_LABEL(blob, length, opts) {
		var tgt = blob.l + length;
		var o = parse_cell(blob, length, opts);
		o[1].t = "s";
		if (opts.vers == 20768) {
			blob.l++;
			var len = blob.read_shift(1);
			o[1].v = blob.read_shift(len, "utf8");
			return o;
		}
		if (opts.qpro) blob.l++;
		o[1].v = blob.read_shift(tgt - blob.l, "cstr");
		return o;
	}
	function write_LABEL(R, C, s) {
		var o = new_buf(7 + s.length);
		o.write_shift(1, 255);
		o.write_shift(2, C);
		o.write_shift(2, R);
		o.write_shift(1, 39);
		for (var i = 0; i < o.length; ++i) {
			var cc = s.charCodeAt(i);
			o.write_shift(1, cc >= 128 ? 95 : cc);
		}
		o.write_shift(1, 0);
		return o;
	}
	function parse_INTEGER(blob, length, opts) {
		var o = parse_cell(blob, length, opts);
		o[1].v = blob.read_shift(2, "i");
		return o;
	}
	function write_INTEGER(R, C, v) {
		var o = new_buf(7);
		o.write_shift(1, 255);
		o.write_shift(2, C);
		o.write_shift(2, R);
		o.write_shift(2, v, "i");
		return o;
	}
	function parse_NUMBER(blob, length, opts) {
		var o = parse_cell(blob, length, opts);
		o[1].v = blob.read_shift(8, "f");
		return o;
	}
	function write_NUMBER(R, C, v) {
		var o = new_buf(13);
		o.write_shift(1, 255);
		o.write_shift(2, C);
		o.write_shift(2, R);
		o.write_shift(8, v, "f");
		return o;
	}
	function parse_FORMULA(blob, length, opts) {
		var tgt = blob.l + length;
		var o = parse_cell(blob, length, opts);
		o[1].v = blob.read_shift(8, "f");
		if (opts.qpro) blob.l = tgt;
		else {
			var flen = blob.read_shift(2);
			wk1_fmla_to_csf(blob.slice(blob.l, blob.l + flen), o);
			blob.l += flen;
		}
		return o;
	}
	function wk1_parse_rc(B, V, col) {
		var rel = V & 32768;
		V &= -32769;
		V = (rel ? B : 0) + (V >= 8192 ? V - 16384 : V);
		return (rel ? "" : "$") + (col ? encode_col(V) : encode_row(V));
	}
	var FuncTab = {
		51: ["FALSE", 0],
		52: ["TRUE", 0],
		70: ["LEN", 1],
		80: ["SUM", 69],
		81: ["AVERAGEA", 69],
		82: ["COUNTA", 69],
		83: ["MINA", 69],
		84: ["MAXA", 69],
		111: ["T", 1]
	};
	var BinOpTab = [
		"",
		"",
		"",
		"",
		"",
		"",
		"",
		"",
		"",
		"+",
		"-",
		"*",
		"/",
		"^",
		"=",
		"<>",
		"<=",
		">=",
		"<",
		">",
		"",
		"",
		"",
		"",
		"&",
		"",
		"",
		"",
		"",
		"",
		"",
		""
	];
	function wk1_fmla_to_csf(blob, o) {
		prep_blob(blob, 0);
		var out = [], argc = 0, R = "", C = "", argL = "", argR = "";
		while (blob.l < blob.length) {
			var cc = blob[blob.l++];
			switch (cc) {
				case 0:
					out.push(blob.read_shift(8, "f"));
					break;
				case 1:
					C = wk1_parse_rc(o[0].c, blob.read_shift(2), true);
					R = wk1_parse_rc(o[0].r, blob.read_shift(2), false);
					out.push(C + R);
					break;
				case 2:
					var c = wk1_parse_rc(o[0].c, blob.read_shift(2), true);
					var r = wk1_parse_rc(o[0].r, blob.read_shift(2), false);
					C = wk1_parse_rc(o[0].c, blob.read_shift(2), true);
					R = wk1_parse_rc(o[0].r, blob.read_shift(2), false);
					out.push(c + r + ":" + C + R);
					break;
				case 3:
					if (blob.l < blob.length) {
						console.error("WK1 premature formula end");
						return;
					}
					break;
				case 4:
					out.push("(" + out.pop() + ")");
					break;
				case 5:
					out.push(blob.read_shift(2));
					break;
				case 6:
					var Z = "";
					while (cc = blob[blob.l++]) Z += String.fromCharCode(cc);
					out.push("\"" + Z.replace(/"/g, "\"\"") + "\"");
					break;
				case 8:
					out.push("-" + out.pop());
					break;
				case 23:
					out.push("+" + out.pop());
					break;
				case 22:
					out.push("NOT(" + out.pop() + ")");
					break;
				case 20:
				case 21:
					argR = out.pop();
					argL = out.pop();
					out.push(["AND", "OR"][cc - 20] + "(" + argL + "," + argR + ")");
					break;
				default: if (cc < 32 && BinOpTab[cc]) {
					argR = out.pop();
					argL = out.pop();
					out.push(argL + BinOpTab[cc] + argR);
				} else if (FuncTab[cc]) {
					argc = FuncTab[cc][1];
					if (argc == 69) argc = blob[blob.l++];
					if (argc > out.length) {
						console.error("WK1 bad formula parse 0x" + cc.toString(16) + ":|" + out.join("|") + "|");
						return;
					}
					var args = out.slice(-argc);
					out.length -= argc;
					out.push(FuncTab[cc][0] + "(" + args.join(",") + ")");
				} else if (cc <= 7) return console.error("WK1 invalid opcode " + cc.toString(16));
				else if (cc <= 24) return console.error("WK1 unsupported op " + cc.toString(16));
				else if (cc <= 30) return console.error("WK1 invalid opcode " + cc.toString(16));
				else if (cc <= 115) return console.error("WK1 unsupported function opcode " + cc.toString(16));
				else return console.error("WK1 unrecognized opcode " + cc.toString(16));
			}
		}
		if (out.length == 1) o[1].f = "" + out[0];
		else console.error("WK1 bad formula parse |" + out.join("|") + "|");
	}
	function parse_cell_3(blob) {
		var o = [
			{
				c: 0,
				r: 0
			},
			{
				t: "n",
				v: 0
			},
			0
		];
		o[0].r = blob.read_shift(2);
		o[3] = blob[blob.l++];
		o[0].c = blob[blob.l++];
		return o;
	}
	function parse_LABEL_16(blob, length) {
		var o = parse_cell_3(blob, length);
		o[1].t = "s";
		o[1].v = blob.read_shift(length - 4, "cstr");
		return o;
	}
	function write_LABEL_16(R, C, wsidx, s) {
		var o = new_buf(6 + s.length);
		o.write_shift(2, R);
		o.write_shift(1, wsidx);
		o.write_shift(1, C);
		o.write_shift(1, 39);
		for (var i = 0; i < s.length; ++i) {
			var cc = s.charCodeAt(i);
			o.write_shift(1, cc >= 128 ? 95 : cc);
		}
		o.write_shift(1, 0);
		return o;
	}
	function parse_NUMBER_18(blob, length) {
		var o = parse_cell_3(blob, length);
		o[1].v = blob.read_shift(2);
		var v = o[1].v >> 1;
		if (o[1].v & 1) switch (v & 7) {
			case 0:
				v = (v >> 3) * 5e3;
				break;
			case 1:
				v = (v >> 3) * 500;
				break;
			case 2:
				v = (v >> 3) / 20;
				break;
			case 3:
				v = (v >> 3) / 200;
				break;
			case 4:
				v = (v >> 3) / 2e3;
				break;
			case 5:
				v = (v >> 3) / 2e4;
				break;
			case 6:
				v = (v >> 3) / 16;
				break;
			case 7: v = (v >> 3) / 64;
		}
		o[1].v = v;
		return o;
	}
	function parse_NUMBER_17(blob, length) {
		var o = parse_cell_3(blob, length);
		var v1 = blob.read_shift(4);
		var v2 = blob.read_shift(4);
		var e = blob.read_shift(2);
		if (e == 65535) {
			if (v1 === 0 && v2 === 0xc0000000) {
				o[1].t = "e";
				o[1].v = 15;
			} else if (v1 === 0 && v2 === 0xd0000000) {
				o[1].t = "e";
				o[1].v = 42;
			} else o[1].v = 0;
			return o;
		}
		var s = e & 32768;
		e = (e & 32767) - 16446;
		o[1].v = (1 - s * 2) * (v2 * Math.pow(2, e + 32) + v1 * Math.pow(2, e));
		return o;
	}
	function write_NUMBER_17(R, C, wsidx, v) {
		var o = new_buf(14);
		o.write_shift(2, R);
		o.write_shift(1, wsidx);
		o.write_shift(1, C);
		if (v == 0) {
			o.write_shift(4, 0);
			o.write_shift(4, 0);
			o.write_shift(2, 65535);
			return o;
		}
		var s = 0, e = 0, v1 = 0, v2 = 0;
		if (v < 0) {
			s = 1;
			v = -v;
		}
		e = Math.log2(v) | 0;
		v /= Math.pow(2, e - 31);
		v2 = v >>> 0;
		if ((v2 & 0x80000000) == 0) {
			v /= 2;
			++e;
			v2 = v >>> 0;
		}
		v -= v2;
		v2 |= 0x80000000;
		v2 >>>= 0;
		v *= Math.pow(2, 32);
		v1 = v >>> 0;
		o.write_shift(4, v1);
		o.write_shift(4, v2);
		e += 16383 + (s ? 32768 : 0);
		o.write_shift(2, e);
		return o;
	}
	function parse_FORMULA_19(blob, length) {
		var o = parse_NUMBER_17(blob, 14);
		blob.l += length - 14;
		return o;
	}
	function parse_NUMBER_25(blob, length) {
		var o = parse_cell_3(blob, length);
		var v1 = blob.read_shift(4);
		o[1].v = v1 >> 6;
		return o;
	}
	function parse_NUMBER_27(blob, length) {
		var o = parse_cell_3(blob, length);
		var v1 = blob.read_shift(8, "f");
		o[1].v = v1;
		return o;
	}
	function parse_FORMULA_28(blob, length) {
		var o = parse_NUMBER_27(blob, 14);
		blob.l += length - 10;
		return o;
	}
	function parse_SHEETNAMECS(blob, length) {
		return blob[blob.l + length - 1] == 0 ? blob.read_shift(length, "cstr") : "";
	}
	function parse_SHEETNAMELP(blob, length) {
		var len = blob[blob.l++];
		if (len > length - 1) len = length - 1;
		var o = "";
		while (o.length < len) o += String.fromCharCode(blob[blob.l++]);
		return o;
	}
	function parse_SHEETINFOQP(blob, length, opts) {
		if (!opts.qpro || length < 21) return;
		var id = blob.read_shift(1);
		blob.l += 17;
		blob.l += 1;
		blob.l += 2;
		return [id, blob.read_shift(length - 21, "cstr")];
	}
	function parse_XFORMAT(blob, length) {
		var o = {}, tgt = blob.l + length;
		while (blob.l < tgt) {
			var dt = blob.read_shift(2);
			if (dt == 14e3) {
				o[dt] = [0, ""];
				o[dt][0] = blob.read_shift(2);
				while (blob[blob.l]) {
					o[dt][1] += String.fromCharCode(blob[blob.l]);
					blob.l++;
				}
				blob.l++;
			}
		}
		return o;
	}
	function write_XFORMAT_SHEETNAME(name, wsidx) {
		var out = new_buf(5 + name.length);
		out.write_shift(2, 14e3);
		out.write_shift(2, wsidx);
		for (var i = 0; i < name.length; ++i) {
			var cc = name.charCodeAt(i);
			out[out.l++] = cc > 127 ? 95 : cc;
		}
		out[out.l++] = 0;
		return out;
	}
	var WK1Enum = {
		0: {
			n: "BOF",
			f: parseuint16
		},
		1: { n: "EOF" },
		2: { n: "CALCMODE" },
		3: { n: "CALCORDER" },
		4: { n: "SPLIT" },
		5: { n: "SYNC" },
		6: {
			n: "RANGE",
			f: parse_RANGE
		},
		7: { n: "WINDOW1" },
		8: { n: "COLW1" },
		9: { n: "WINTWO" },
		10: { n: "COLW2" },
		11: { n: "NAME" },
		12: { n: "BLANK" },
		13: {
			n: "INTEGER",
			f: parse_INTEGER
		},
		14: {
			n: "NUMBER",
			f: parse_NUMBER
		},
		15: {
			n: "LABEL",
			f: parse_LABEL
		},
		16: {
			n: "FORMULA",
			f: parse_FORMULA
		},
		24: { n: "TABLE" },
		25: { n: "ORANGE" },
		26: { n: "PRANGE" },
		27: { n: "SRANGE" },
		28: { n: "FRANGE" },
		29: { n: "KRANGE1" },
		32: { n: "HRANGE" },
		35: { n: "KRANGE2" },
		36: { n: "PROTEC" },
		37: { n: "FOOTER" },
		38: { n: "HEADER" },
		39: { n: "SETUP" },
		40: { n: "MARGINS" },
		41: { n: "LABELFMT" },
		42: { n: "TITLES" },
		43: { n: "SHEETJS" },
		45: { n: "GRAPH" },
		46: { n: "NGRAPH" },
		47: { n: "CALCCOUNT" },
		48: { n: "UNFORMATTED" },
		49: { n: "CURSORW12" },
		50: { n: "WINDOW" },
		51: {
			n: "STRING",
			f: parse_LABEL
		},
		55: { n: "PASSWORD" },
		56: { n: "LOCKED" },
		60: { n: "QUERY" },
		61: { n: "QUERYNAME" },
		62: { n: "PRINT" },
		63: { n: "PRINTNAME" },
		64: { n: "GRAPH2" },
		65: { n: "GRAPHNAME" },
		66: { n: "ZOOM" },
		67: { n: "SYMSPLIT" },
		68: { n: "NSROWS" },
		69: { n: "NSCOLS" },
		70: { n: "RULER" },
		71: { n: "NNAME" },
		72: { n: "ACOMM" },
		73: { n: "AMACRO" },
		74: { n: "PARSE" },
		102: { n: "PRANGES??" },
		103: { n: "RRANGES??" },
		104: { n: "FNAME??" },
		105: { n: "MRANGES??" },
		204: {
			n: "SHEETNAMECS",
			f: parse_SHEETNAMECS
		},
		222: {
			n: "SHEETNAMELP",
			f: parse_SHEETNAMELP
		},
		65535: { n: "" }
	};
	var WK3Enum = {
		0: { n: "BOF" },
		1: { n: "EOF" },
		2: { n: "PASSWORD" },
		3: { n: "CALCSET" },
		4: { n: "WINDOWSET" },
		5: { n: "SHEETCELLPTR" },
		6: { n: "SHEETLAYOUT" },
		7: { n: "COLUMNWIDTH" },
		8: { n: "HIDDENCOLUMN" },
		9: { n: "USERRANGE" },
		10: { n: "SYSTEMRANGE" },
		11: { n: "ZEROFORCE" },
		12: { n: "SORTKEYDIR" },
		13: { n: "FILESEAL" },
		14: { n: "DATAFILLNUMS" },
		15: { n: "PRINTMAIN" },
		16: { n: "PRINTSTRING" },
		17: { n: "GRAPHMAIN" },
		18: { n: "GRAPHSTRING" },
		19: { n: "??" },
		20: { n: "ERRCELL" },
		21: { n: "NACELL" },
		22: {
			n: "LABEL16",
			f: parse_LABEL_16
		},
		23: {
			n: "NUMBER17",
			f: parse_NUMBER_17
		},
		24: {
			n: "NUMBER18",
			f: parse_NUMBER_18
		},
		25: {
			n: "FORMULA19",
			f: parse_FORMULA_19
		},
		26: { n: "FORMULA1A" },
		27: {
			n: "XFORMAT",
			f: parse_XFORMAT
		},
		28: { n: "DTLABELMISC" },
		29: { n: "DTLABELCELL" },
		30: { n: "GRAPHWINDOW" },
		31: { n: "CPA" },
		32: { n: "LPLAUTO" },
		33: { n: "QUERY" },
		34: { n: "HIDDENSHEET" },
		35: { n: "??" },
		37: {
			n: "NUMBER25",
			f: parse_NUMBER_25
		},
		38: { n: "??" },
		39: {
			n: "NUMBER27",
			f: parse_NUMBER_27
		},
		40: {
			n: "FORMULA28",
			f: parse_FORMULA_28
		},
		142: { n: "??" },
		147: { n: "??" },
		150: { n: "??" },
		151: { n: "??" },
		152: { n: "??" },
		153: { n: "??" },
		154: { n: "??" },
		155: { n: "??" },
		156: { n: "??" },
		163: { n: "??" },
		174: { n: "??" },
		175: { n: "??" },
		176: { n: "??" },
		177: { n: "??" },
		184: { n: "??" },
		185: { n: "??" },
		186: { n: "??" },
		187: { n: "??" },
		188: { n: "??" },
		195: { n: "??" },
		201: { n: "??" },
		204: {
			n: "SHEETNAMECS",
			f: parse_SHEETNAMECS
		},
		205: { n: "??" },
		206: { n: "??" },
		207: { n: "??" },
		208: { n: "??" },
		256: { n: "??" },
		259: { n: "??" },
		260: { n: "??" },
		261: { n: "??" },
		262: { n: "??" },
		263: { n: "??" },
		265: { n: "??" },
		266: { n: "??" },
		267: { n: "??" },
		268: { n: "??" },
		270: { n: "??" },
		271: { n: "??" },
		384: { n: "??" },
		389: { n: "??" },
		390: { n: "??" },
		393: { n: "??" },
		396: { n: "??" },
		512: { n: "??" },
		514: { n: "??" },
		513: { n: "??" },
		516: { n: "??" },
		517: { n: "??" },
		640: { n: "??" },
		641: { n: "??" },
		642: { n: "??" },
		643: { n: "??" },
		644: { n: "??" },
		645: { n: "??" },
		646: { n: "??" },
		647: { n: "??" },
		648: { n: "??" },
		658: { n: "??" },
		659: { n: "??" },
		660: { n: "??" },
		661: { n: "??" },
		662: { n: "??" },
		665: { n: "??" },
		666: { n: "??" },
		768: { n: "??" },
		772: { n: "??" },
		1537: {
			n: "SHEETINFOQP",
			f: parse_SHEETINFOQP
		},
		1600: { n: "??" },
		1602: { n: "??" },
		1793: { n: "??" },
		1794: { n: "??" },
		1795: { n: "??" },
		1796: { n: "??" },
		1920: { n: "??" },
		2048: { n: "??" },
		2049: { n: "??" },
		2052: { n: "??" },
		2688: { n: "??" },
		10998: { n: "??" },
		12849: { n: "??" },
		28233: { n: "??" },
		28484: { n: "??" },
		65535: { n: "" }
	};
	return {
		sheet_to_wk1,
		book_to_wk3,
		to_workbook: lotus_to_workbook
	};
})();
function parse_rpr(rpr) {
	var font = {}, m = rpr.match(tagregex), i = 0;
	var pass = false;
	if (m) for (; i != m.length; ++i) {
		var y = parsexmltag(m[i]);
		switch (y[0].replace(/\w*:/g, "")) {
			case "<condense": break;
			case "<extend": break;
			case "<shadow": if (!y.val) break;
			case "<shadow>":
			case "<shadow/>":
				font.shadow = 1;
				break;
			case "</shadow>": break;
			case "<charset":
				if (y.val == "1") break;
				font.cp = CS2CP[parseInt(y.val, 10)];
				break;
			case "<outline": if (!y.val) break;
			case "<outline>":
			case "<outline/>":
				font.outline = 1;
				break;
			case "</outline>": break;
			case "<rFont":
				font.name = y.val;
				break;
			case "<sz":
				font.sz = y.val;
				break;
			case "<strike": if (!y.val) break;
			case "<strike>":
			case "<strike/>":
				font.strike = 1;
				break;
			case "</strike>": break;
			case "<u":
				if (!y.val) break;
				switch (y.val) {
					case "double":
						font.uval = "double";
						break;
					case "singleAccounting":
						font.uval = "single-accounting";
						break;
					case "doubleAccounting": font.uval = "double-accounting";
				}
			case "<u>":
			case "<u/>":
				font.u = 1;
				break;
			case "</u>": break;
			case "<b": if (y.val == "0") break;
			case "<b>":
			case "<b/>":
				font.b = 1;
				break;
			case "</b>": break;
			case "<i": if (y.val == "0") break;
			case "<i>":
			case "<i/>":
				font.i = 1;
				break;
			case "</i>": break;
			case "<color":
				if (y.rgb) font.color = y.rgb.slice(2, 8);
				break;
			case "<color>":
			case "<color/>":
			case "</color>": break;
			case "<family":
				font.family = y.val;
				break;
			case "<family>":
			case "<family/>":
			case "</family>": break;
			case "<vertAlign":
				font.valign = y.val;
				break;
			case "<vertAlign>":
			case "<vertAlign/>":
			case "</vertAlign>": break;
			case "<scheme": break;
			case "<scheme>":
			case "<scheme/>":
			case "</scheme>": break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (y[0].charCodeAt(1) !== 47 && !pass) throw new Error("Unrecognized rich format " + y[0]);
		}
	}
	return font;
}
var parse_rs = /*#__PURE__*/ (function() {
	var tregex = matchtag("t"), rpregex = matchtag("rPr");
	function parse_r(r) {
		var t = r.match(tregex);
		if (!t) return {
			t: "s",
			v: ""
		};
		var o = {
			t: "s",
			v: unescapexml(t[1])
		};
		var rpr = r.match(rpregex);
		if (rpr) o.s = parse_rpr(rpr[1]);
		return o;
	}
	var rregex = /<(?:\w+:)?r>/g, rend = /<\/(?:\w+:)?r>/;
	return function parse_rs(rs) {
		return rs.replace(rregex, "").split(rend).map(parse_r).filter(function(r) {
			return r.v;
		});
	};
})();
var rs_to_html = /*#__PURE__*/ (function parse_rs_factory() {
	var nlregex = /(\r\n|\n)/g;
	function parse_rpr2(font, intro, outro) {
		var style = [];
		if (font.u) style.push("text-decoration: underline;");
		if (font.uval) style.push("text-underline-style:" + font.uval + ";");
		if (font.sz) style.push("font-size:" + font.sz + "pt;");
		if (font.outline) style.push("text-effect: outline;");
		if (font.shadow) style.push("text-shadow: auto;");
		intro.push("<span style=\"" + style.join("") + "\">");
		if (font.b) {
			intro.push("<b>");
			outro.push("</b>");
		}
		if (font.i) {
			intro.push("<i>");
			outro.push("</i>");
		}
		if (font.strike) {
			intro.push("<s>");
			outro.push("</s>");
		}
		var align = font.valign || "";
		if (align == "superscript" || align == "super") align = "sup";
		else if (align == "subscript") align = "sub";
		if (align != "") {
			intro.push("<" + align + ">");
			outro.push("</" + align + ">");
		}
		outro.push("</span>");
		return font;
	}
	function r_to_html(r) {
		var terms = [
			[],
			r.v,
			[]
		];
		if (!r.v) return "";
		if (r.s) parse_rpr2(r.s, terms[0], terms[2]);
		return terms[0].join("") + terms[1].replace(nlregex, "<br/>") + terms[2].join("");
	}
	return function parse_rs(rs) {
		return rs.map(r_to_html).join("");
	};
})();
var sitregex = /<(?:\w+:)?t[^>]*>([^<]*)<\/(?:\w+:)?t>/g;
var sirregex = /<(?:\w+:)?r>/;
var sirphregex = /<(?:\w+:)?rPh.*?>([\s\S]*?)<\/(?:\w+:)?rPh>/g;
function parse_si(x, opts) {
	var html = opts ? opts.cellHTML : true;
	var z = {};
	if (!x) return { t: "" };
	if (x.match(/^\s*<(?:\w+:)?t[^>]*>/)) {
		z.t = unescapexml(utf8read(x.slice(x.indexOf(">") + 1).split(/<\/(?:\w+:)?t>/)[0] || ""));
		z.r = utf8read(x);
		if (html) z.h = escapehtml(z.t);
	} else if (x.match(sirregex)) {
		z.r = utf8read(x);
		z.t = unescapexml(utf8read((x.replace(sirphregex, "").match(sitregex) || []).join("").replace(tagregex, "")));
		if (html) z.h = rs_to_html(parse_rs(z.r));
	}
	return z;
}
var sstr0 = /<(?:\w+:)?sst([^>]*)>([\s\S]*)<\/(?:\w+:)?sst>/;
var sstr1 = /<(?:\w+:)?(?:si|sstItem)>/g;
var sstr2 = /<\/(?:\w+:)?(?:si|sstItem)>/;
function parse_sst_xml(data, opts) {
	var s = [], ss = "";
	if (!data) return s;
	var sst = data.match(sstr0);
	if (sst) {
		ss = sst[2].replace(sstr1, "").split(sstr2);
		for (var i = 0; i != ss.length; ++i) {
			var o = parse_si(ss[i].trim(), opts);
			if (o != null) s[s.length] = o;
		}
		sst = parsexmltag(sst[1]);
		s.Count = sst.count;
		s.Unique = sst.uniqueCount;
	}
	return s;
}
function parse_BrtBeginSst(data) {
	return [data.read_shift(4), data.read_shift(4)];
}
function parse_sst_bin(data, opts) {
	var s = [];
	var pass = false;
	recordhopper(data, function hopper_sst(val, R, RT) {
		switch (RT) {
			case 159:
				s.Count = val[0];
				s.Unique = val[1];
				break;
			case 19:
				s.push(val);
				break;
			case 160: return true;
			case 35:
				pass = true;
				break;
			case 36:
				pass = false;
				break;
			default:
				R.T;
				if (!pass || opts.WTF) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	});
	return s;
}
function _JS2ANSI(str) {
	var o = [], oo = str.split("");
	for (var i = 0; i < oo.length; ++i) o[i] = oo[i].charCodeAt(0);
	return o;
}
function parse_CRYPTOVersion(blob, length) {
	var o = {};
	o.Major = blob.read_shift(2);
	o.Minor = blob.read_shift(2);
	if (length >= 4) blob.l += length - 4;
	return o;
}
function parse_DataSpaceVersionInfo(blob) {
	var o = {};
	o.id = blob.read_shift(0, "lpp4");
	o.R = parse_CRYPTOVersion(blob, 4);
	o.U = parse_CRYPTOVersion(blob, 4);
	o.W = parse_CRYPTOVersion(blob, 4);
	return o;
}
function parse_DataSpaceMapEntry(blob) {
	var len = blob.read_shift(4);
	var end = blob.l + len - 4;
	var o = {};
	var cnt = blob.read_shift(4);
	var comps = [];
	while (cnt-- > 0) comps.push({
		t: blob.read_shift(4),
		v: blob.read_shift(0, "lpp4")
	});
	o.name = blob.read_shift(0, "lpp4");
	o.comps = comps;
	if (blob.l != end) throw new Error("Bad DataSpaceMapEntry: " + blob.l + " != " + end);
	return o;
}
function parse_DataSpaceMap(blob) {
	var o = [];
	blob.l += 4;
	var cnt = blob.read_shift(4);
	while (cnt-- > 0) o.push(parse_DataSpaceMapEntry(blob));
	return o;
}
function parse_DataSpaceDefinition(blob) {
	var o = [];
	blob.l += 4;
	var cnt = blob.read_shift(4);
	while (cnt-- > 0) o.push(blob.read_shift(0, "lpp4"));
	return o;
}
function parse_TransformInfoHeader(blob) {
	var o = {};
	blob.read_shift(4);
	blob.l += 4;
	o.id = blob.read_shift(0, "lpp4");
	o.name = blob.read_shift(0, "lpp4");
	o.R = parse_CRYPTOVersion(blob, 4);
	o.U = parse_CRYPTOVersion(blob, 4);
	o.W = parse_CRYPTOVersion(blob, 4);
	return o;
}
function parse_Primary(blob) {
	var hdr = parse_TransformInfoHeader(blob);
	hdr.ename = blob.read_shift(0, "8lpp4");
	hdr.blksz = blob.read_shift(4);
	hdr.cmode = blob.read_shift(4);
	if (blob.read_shift(4) != 4) throw new Error("Bad !Primary record");
	return hdr;
}
function parse_EncryptionHeader(blob, length) {
	var tgt = blob.l + length;
	var o = {};
	o.Flags = blob.read_shift(4) & 63;
	blob.l += 4;
	o.AlgID = blob.read_shift(4);
	var valid = false;
	switch (o.AlgID) {
		case 26126:
		case 26127:
		case 26128:
			valid = o.Flags == 36;
			break;
		case 26625:
			valid = o.Flags == 4;
			break;
		case 0:
			valid = o.Flags == 16 || o.Flags == 4 || o.Flags == 36;
			break;
		default: throw "Unrecognized encryption algorithm: " + o.AlgID;
	}
	if (!valid) throw new Error("Encryption Flags/AlgID mismatch");
	o.AlgIDHash = blob.read_shift(4);
	o.KeySize = blob.read_shift(4);
	o.ProviderType = blob.read_shift(4);
	blob.l += 8;
	o.CSPName = blob.read_shift(tgt - blob.l >> 1, "utf16le");
	blob.l = tgt;
	return o;
}
function parse_EncryptionVerifier(blob, length) {
	var o = {}, tgt = blob.l + length;
	blob.l += 4;
	o.Salt = blob.slice(blob.l, blob.l + 16);
	blob.l += 16;
	o.Verifier = blob.slice(blob.l, blob.l + 16);
	blob.l += 16;
	blob.read_shift(4);
	o.VerifierHash = blob.slice(blob.l, tgt);
	blob.l = tgt;
	return o;
}
function parse_EncryptionInfo(blob) {
	var vers = parse_CRYPTOVersion(blob);
	switch (vers.Minor) {
		case 2: return [vers.Minor, parse_EncInfoStd(blob, vers)];
		case 3: return [vers.Minor, parse_EncInfoExt(blob, vers)];
		case 4: return [vers.Minor, parse_EncInfoAgl(blob, vers)];
	}
	throw new Error("ECMA-376 Encrypted file unrecognized Version: " + vers.Minor);
}
function parse_EncInfoStd(blob) {
	if ((blob.read_shift(4) & 63) != 36) throw new Error("EncryptionInfo mismatch");
	return {
		t: "Std",
		h: parse_EncryptionHeader(blob, blob.read_shift(4)),
		v: parse_EncryptionVerifier(blob, blob.length - blob.l)
	};
}
function parse_EncInfoExt() {
	throw new Error("File is password-protected: ECMA-376 Extensible");
}
function parse_EncInfoAgl(blob) {
	var KeyData = [
		"saltSize",
		"blockSize",
		"keyBits",
		"hashSize",
		"cipherAlgorithm",
		"cipherChaining",
		"hashAlgorithm",
		"saltValue"
	];
	blob.l += 4;
	var xml = blob.read_shift(blob.length - blob.l, "utf8");
	var o = {};
	xml.replace(tagregex, function xml_agile(x) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<?xml": break;
			case "<encryption":
			case "</encryption>": break;
			case "<keyData":
				KeyData.forEach(function(k) {
					o[k] = y[k];
				});
				break;
			case "<dataIntegrity":
				o.encryptedHmacKey = y.encryptedHmacKey;
				o.encryptedHmacValue = y.encryptedHmacValue;
				break;
			case "<keyEncryptors>":
			case "<keyEncryptors":
				o.encs = [];
				break;
			case "</keyEncryptors>": break;
			case "<keyEncryptor":
				o.uri = y.uri;
				break;
			case "</keyEncryptor>": break;
			case "<encryptedKey":
				o.encs.push(y);
				break;
			default: throw y[0];
		}
	});
	return o;
}
function parse_RC4CryptoHeader(blob, length) {
	var o = {};
	var vers = o.EncryptionVersionInfo = parse_CRYPTOVersion(blob, 4);
	length -= 4;
	if (vers.Minor != 2) throw new Error("unrecognized minor version code: " + vers.Minor);
	if (vers.Major > 4 || vers.Major < 2) throw new Error("unrecognized major version code: " + vers.Major);
	o.Flags = blob.read_shift(4);
	length -= 4;
	var sz = blob.read_shift(4);
	length -= 4;
	o.EncryptionHeader = parse_EncryptionHeader(blob, sz);
	length -= sz;
	o.EncryptionVerifier = parse_EncryptionVerifier(blob, length);
	return o;
}
function parse_RC4Header(blob) {
	var o = {};
	var vers = o.EncryptionVersionInfo = parse_CRYPTOVersion(blob, 4);
	if (vers.Major != 1 || vers.Minor != 1) throw "unrecognized version code " + vers.Major + " : " + vers.Minor;
	o.Salt = blob.read_shift(16);
	o.EncryptedVerifier = blob.read_shift(16);
	o.EncryptedVerifierHash = blob.read_shift(16);
	return o;
}
function crypto_CreatePasswordVerifier_Method1(Password) {
	var Verifier = 0, PasswordArray;
	var PasswordDecoded = _JS2ANSI(Password);
	var len = PasswordDecoded.length + 1, i, PasswordByte;
	var Intermediate1, Intermediate2, Intermediate3;
	PasswordArray = new_raw_buf(len);
	PasswordArray[0] = PasswordDecoded.length;
	for (i = 1; i != len; ++i) PasswordArray[i] = PasswordDecoded[i - 1];
	for (i = len - 1; i >= 0; --i) {
		PasswordByte = PasswordArray[i];
		Intermediate1 = (Verifier & 16384) === 0 ? 0 : 1;
		Intermediate2 = Verifier << 1 & 32767;
		Intermediate3 = Intermediate1 | Intermediate2;
		Verifier = Intermediate3 ^ PasswordByte;
	}
	return Verifier ^ 52811;
}
var crypto_CreateXorArray_Method1 = /*#__PURE__*/ (function() {
	var PadArray = [
		187,
		255,
		255,
		186,
		255,
		255,
		185,
		128,
		0,
		190,
		15,
		0,
		191,
		15,
		0
	];
	var InitialCode = [
		57840,
		7439,
		52380,
		33984,
		4364,
		3600,
		61902,
		12606,
		6258,
		57657,
		54287,
		34041,
		10252,
		43370,
		20163
	];
	var XorMatrix = [
		44796,
		19929,
		39858,
		10053,
		20106,
		40212,
		10761,
		31585,
		63170,
		64933,
		60267,
		50935,
		40399,
		11199,
		17763,
		35526,
		1453,
		2906,
		5812,
		11624,
		23248,
		885,
		1770,
		3540,
		7080,
		14160,
		28320,
		56640,
		55369,
		41139,
		20807,
		41614,
		21821,
		43642,
		17621,
		28485,
		56970,
		44341,
		19019,
		38038,
		14605,
		29210,
		60195,
		50791,
		40175,
		10751,
		21502,
		43004,
		24537,
		18387,
		36774,
		3949,
		7898,
		15796,
		31592,
		63184,
		47201,
		24803,
		49606,
		37805,
		14203,
		28406,
		56812,
		17824,
		35648,
		1697,
		3394,
		6788,
		13576,
		27152,
		43601,
		17539,
		35078,
		557,
		1114,
		2228,
		4456,
		30388,
		60776,
		51953,
		34243,
		7079,
		14158,
		28316,
		14128,
		28256,
		56512,
		43425,
		17251,
		34502,
		7597,
		13105,
		26210,
		52420,
		35241,
		883,
		1766,
		3532,
		4129,
		8258,
		16516,
		33032,
		4657,
		9314,
		18628
	];
	var Ror = function(Byte) {
		return (Byte / 2 | Byte * 128) & 255;
	};
	var XorRor = function(byte1, byte2) {
		return Ror(byte1 ^ byte2);
	};
	var CreateXorKey_Method1 = function(Password) {
		var XorKey = InitialCode[Password.length - 1];
		var CurrentElement = 104;
		for (var i = Password.length - 1; i >= 0; --i) {
			var Char = Password[i];
			for (var j = 0; j != 7; ++j) {
				if (Char & 64) XorKey ^= XorMatrix[CurrentElement];
				Char *= 2;
				--CurrentElement;
			}
		}
		return XorKey;
	};
	return function(password) {
		var Password = _JS2ANSI(password);
		var XorKey = CreateXorKey_Method1(Password);
		var Index = Password.length;
		var ObfuscationArray = new_raw_buf(16);
		for (var i = 0; i != 16; ++i) ObfuscationArray[i] = 0;
		var Temp, PasswordLastChar, PadIndex;
		if ((Index & 1) === 1) {
			Temp = XorKey >> 8;
			ObfuscationArray[Index] = XorRor(PadArray[0], Temp);
			--Index;
			Temp = XorKey & 255;
			PasswordLastChar = Password[Password.length - 1];
			ObfuscationArray[Index] = XorRor(PasswordLastChar, Temp);
		}
		while (Index > 0) {
			--Index;
			Temp = XorKey >> 8;
			ObfuscationArray[Index] = XorRor(Password[Index], Temp);
			--Index;
			Temp = XorKey & 255;
			ObfuscationArray[Index] = XorRor(Password[Index], Temp);
		}
		Index = 15;
		PadIndex = 15 - Password.length;
		while (PadIndex > 0) {
			Temp = XorKey >> 8;
			ObfuscationArray[Index] = XorRor(PadArray[PadIndex], Temp);
			--Index;
			--PadIndex;
			Temp = XorKey & 255;
			ObfuscationArray[Index] = XorRor(Password[Index], Temp);
			--Index;
			--PadIndex;
		}
		return ObfuscationArray;
	};
})();
var crypto_DecryptData_Method1 = function(password, Data, XorArrayIndex, XorArray, O) {
	if (!O) O = Data;
	if (!XorArray) XorArray = crypto_CreateXorArray_Method1(password);
	var Index = 0, Value;
	for (; Index != Data.length; ++Index) {
		Value = Data[Index];
		Value ^= XorArray[XorArrayIndex];
		Value = (Value >> 5 | Value << 3) & 255;
		O[Index] = Value;
		++XorArrayIndex;
	}
	return [
		O,
		XorArrayIndex,
		XorArray
	];
};
var crypto_MakeXorDecryptor = function(password) {
	var XorArrayIndex = 0, XorArray = crypto_CreateXorArray_Method1(password);
	return function(Data) {
		var O = crypto_DecryptData_Method1("", Data, XorArrayIndex, XorArray);
		XorArrayIndex = O[1];
		return O[0];
	};
};
function parse_XORObfuscation(blob, length, opts, out) {
	var o = {
		key: parseuint16(blob),
		verificationBytes: parseuint16(blob)
	};
	if (opts.password) o.verifier = crypto_CreatePasswordVerifier_Method1(opts.password);
	out.valid = o.verificationBytes === o.verifier;
	if (out.valid) out.insitu = crypto_MakeXorDecryptor(opts.password);
	return o;
}
function parse_FilePassHeader(blob, length, oo) {
	var o = oo || {};
	o.Info = blob.read_shift(2);
	blob.l -= 2;
	if (o.Info === 1) o.Data = parse_RC4Header(blob, length);
	else o.Data = parse_RC4CryptoHeader(blob, length);
	return o;
}
function parse_FilePass(blob, length, opts) {
	var o = { Type: opts.biff >= 8 ? blob.read_shift(2) : 0 };
	if (o.Type) parse_FilePassHeader(blob, length - 2, o);
	else parse_XORObfuscation(blob, opts.biff >= 8 ? length : length - 2, opts, o);
	return o;
}
var RTF = /*#__PURE__*/ (function() {
	function rtf_to_sheet(d, opts) {
		switch (opts.type) {
			case "base64": return rtf_to_sheet_str(Base64_decode(d), opts);
			case "binary": return rtf_to_sheet_str(d, opts);
			case "buffer": return rtf_to_sheet_str(has_buf && Buffer.isBuffer(d) ? d.toString("binary") : a2s(d), opts);
			case "array": return rtf_to_sheet_str(cc2str(d), opts);
		}
		throw new Error("Unrecognized type " + opts.type);
	}
	function rtf_to_sheet_str(str, opts) {
		var ws = (opts || {}).dense ? [] : {};
		var rows = str.match(/\\trowd.*?\\row\b/g);
		if (!rows.length) throw new Error("RTF missing table");
		var range = {
			s: {
				c: 0,
				r: 0
			},
			e: {
				c: 0,
				r: rows.length - 1
			}
		};
		rows.forEach(function(rowtf, R) {
			if (Array.isArray(ws)) ws[R] = [];
			var rtfre = /\\\w+\b/g;
			var last_index = 0;
			var res;
			var C = -1;
			while (res = rtfre.exec(rowtf)) {
				switch (res[0]) {
					case "\\cell":
						var data = rowtf.slice(last_index, rtfre.lastIndex - res[0].length);
						if (data[0] == " ") data = data.slice(1);
						++C;
						if (data.length) {
							var cell = {
								v: data,
								t: "s"
							};
							if (Array.isArray(ws)) ws[R][C] = cell;
							else ws[encode_cell({
								r: R,
								c: C
							})] = cell;
						}
				}
				last_index = rtfre.lastIndex;
			}
			if (C > range.e.c) range.e.c = C;
		});
		ws["!ref"] = encode_range(range);
		return ws;
	}
	function rtf_to_workbook(d, opts) {
		return sheet_to_workbook(rtf_to_sheet(d, opts), opts);
	}
	function sheet_to_rtf(ws) {
		var o = ["{\\rtf1\\ansi"];
		var r = safe_decode_range(ws["!ref"]), cell;
		var dense = Array.isArray(ws);
		for (var R = r.s.r; R <= r.e.r; ++R) {
			o.push("\\trowd\\trautofit1");
			for (var C = r.s.c; C <= r.e.c; ++C) o.push("\\cellx" + (C + 1));
			o.push("\\pard\\intbl");
			for (C = r.s.c; C <= r.e.c; ++C) {
				var coord = encode_cell({
					r: R,
					c: C
				});
				cell = dense ? (ws[R] || [])[C] : ws[coord];
				if (!cell || cell.v == null && (!cell.f || cell.F)) continue;
				o.push(" " + (cell.w || (format_cell(cell), cell.w)));
				o.push("\\cell");
			}
			o.push("\\pard\\intbl\\row");
		}
		return o.join("") + "}";
	}
	return {
		to_workbook: rtf_to_workbook,
		to_sheet: rtf_to_sheet,
		from_sheet: sheet_to_rtf
	};
})();
function hex2RGB(h) {
	var o = h.slice(h[0] === "#" ? 1 : 0).slice(0, 6);
	return [
		parseInt(o.slice(0, 2), 16),
		parseInt(o.slice(2, 4), 16),
		parseInt(o.slice(4, 6), 16)
	];
}
function rgb2Hex(rgb) {
	for (var i = 0, o = 1; i != 3; ++i) o = o * 256 + (rgb[i] > 255 ? 255 : rgb[i] < 0 ? 0 : rgb[i]);
	return o.toString(16).toUpperCase().slice(1);
}
function rgb2HSL(rgb) {
	var R = rgb[0] / 255, G = rgb[1] / 255, B = rgb[2] / 255;
	var M = Math.max(R, G, B), m = Math.min(R, G, B), C = M - m;
	if (C === 0) return [
		0,
		0,
		R
	];
	var H6 = 0, S = 0, L2 = M + m;
	S = C / (L2 > 1 ? 2 - L2 : L2);
	switch (M) {
		case R:
			H6 = ((G - B) / C + 6) % 6;
			break;
		case G:
			H6 = (B - R) / C + 2;
			break;
		case B: H6 = (R - G) / C + 4;
	}
	return [
		H6 / 6,
		S,
		L2 / 2
	];
}
function hsl2RGB(hsl) {
	var H = hsl[0], S = hsl[1], L = hsl[2];
	var C = S * 2 * (L < .5 ? L : 1 - L), m = L - C / 2;
	var rgb = [
		m,
		m,
		m
	], h6 = 6 * H;
	var X;
	if (S !== 0) switch (h6 | 0) {
		case 0:
		case 6:
			X = C * h6;
			rgb[0] += C;
			rgb[1] += X;
			break;
		case 1:
			X = C * (2 - h6);
			rgb[0] += X;
			rgb[1] += C;
			break;
		case 2:
			X = C * (h6 - 2);
			rgb[1] += C;
			rgb[2] += X;
			break;
		case 3:
			X = C * (4 - h6);
			rgb[1] += X;
			rgb[2] += C;
			break;
		case 4:
			X = C * (h6 - 4);
			rgb[2] += C;
			rgb[0] += X;
			break;
		case 5:
			X = C * (6 - h6);
			rgb[2] += X;
			rgb[0] += C;
	}
	for (var i = 0; i != 3; ++i) rgb[i] = Math.round(rgb[i] * 255);
	return rgb;
}
function rgb_tint(hex, tint) {
	if (tint === 0) return hex;
	var hsl = rgb2HSL(hex2RGB(hex));
	if (tint < 0) hsl[2] = hsl[2] * (1 + tint);
	else hsl[2] = 1 - (1 - hsl[2]) * (1 - tint);
	return rgb2Hex(hsl2RGB(hsl));
}
var DEF_MDW = 6;
var MAX_MDW = 15;
var MIN_MDW = 1;
var MDW = DEF_MDW;
function width2px(width) {
	return Math.floor((width + Math.round(128 / MDW) / 256) * MDW);
}
function px2char(px) {
	return Math.floor((px - 5) / MDW * 100 + .5) / 100;
}
function char2width(chr) {
	return Math.round((chr * MDW + 5) / MDW * 256) / 256;
}
function cycle_width(collw) {
	return char2width(px2char(width2px(collw)));
}
function find_mdw_colw(collw) {
	var delta = Math.abs(collw - cycle_width(collw)), _MDW = MDW;
	if (delta > .005) {
		for (MDW = MIN_MDW; MDW < MAX_MDW; ++MDW) if (Math.abs(collw - cycle_width(collw)) <= delta) {
			delta = Math.abs(collw - cycle_width(collw));
			_MDW = MDW;
		}
	}
	MDW = _MDW;
}
function process_col(coll) {
	if (coll.width) {
		coll.wpx = width2px(coll.width);
		coll.wch = px2char(coll.wpx);
		coll.MDW = MDW;
	} else if (coll.wpx) {
		coll.wch = px2char(coll.wpx);
		coll.width = char2width(coll.wch);
		coll.MDW = MDW;
	} else if (typeof coll.wch == "number") {
		coll.width = char2width(coll.wch);
		coll.wpx = width2px(coll.width);
		coll.MDW = MDW;
	}
	if (coll.customWidth) delete coll.customWidth;
}
var PPI = 96;
function px2pt(px) {
	return px * 96 / PPI;
}
function pt2px(pt) {
	return pt * PPI / 96;
}
var XLMLPatternTypeMap = {
	"None": "none",
	"Solid": "solid",
	"Gray50": "mediumGray",
	"Gray75": "darkGray",
	"Gray25": "lightGray",
	"HorzStripe": "darkHorizontal",
	"VertStripe": "darkVertical",
	"ReverseDiagStripe": "darkDown",
	"DiagStripe": "darkUp",
	"DiagCross": "darkGrid",
	"ThickDiagCross": "darkTrellis",
	"ThinHorzStripe": "lightHorizontal",
	"ThinVertStripe": "lightVertical",
	"ThinReverseDiagStripe": "lightDown",
	"ThinHorzCross": "lightGrid"
};
function parse_borders(t, styles, themes, opts) {
	styles.Borders = [];
	var border = {};
	var pass = false;
	(t[0].match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<borders":
			case "<borders>":
			case "</borders>": break;
			case "<border":
			case "<border>":
			case "<border/>":
				border = {};
				if (y.diagonalUp) border.diagonalUp = parsexmlbool(y.diagonalUp);
				if (y.diagonalDown) border.diagonalDown = parsexmlbool(y.diagonalDown);
				styles.Borders.push(border);
				break;
			case "</border>": break;
			case "<left/>": break;
			case "<left":
			case "<left>": break;
			case "</left>": break;
			case "<right/>": break;
			case "<right":
			case "<right>": break;
			case "</right>": break;
			case "<top/>": break;
			case "<top":
			case "<top>": break;
			case "</top>": break;
			case "<bottom/>": break;
			case "<bottom":
			case "<bottom>": break;
			case "</bottom>": break;
			case "<diagonal":
			case "<diagonal>":
			case "<diagonal/>": break;
			case "</diagonal>": break;
			case "<horizontal":
			case "<horizontal>":
			case "<horizontal/>": break;
			case "</horizontal>": break;
			case "<vertical":
			case "<vertical>":
			case "<vertical/>": break;
			case "</vertical>": break;
			case "<start":
			case "<start>":
			case "<start/>": break;
			case "</start>": break;
			case "<end":
			case "<end>":
			case "<end/>": break;
			case "</end>": break;
			case "<color":
			case "<color>": break;
			case "<color/>":
			case "</color>": break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (opts && opts.WTF) {
				if (!pass) throw new Error("unrecognized " + y[0] + " in borders");
			}
		}
	});
}
function parse_fills(t, styles, themes, opts) {
	styles.Fills = [];
	var fill = {};
	var pass = false;
	(t[0].match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<fills":
			case "<fills>":
			case "</fills>": break;
			case "<fill>":
			case "<fill":
			case "<fill/>":
				fill = {};
				styles.Fills.push(fill);
				break;
			case "</fill>": break;
			case "<gradientFill>": break;
			case "<gradientFill":
			case "</gradientFill>":
				styles.Fills.push(fill);
				fill = {};
				break;
			case "<patternFill":
			case "<patternFill>":
				if (y.patternType) fill.patternType = y.patternType;
				break;
			case "<patternFill/>":
			case "</patternFill>": break;
			case "<bgColor":
				if (!fill.bgColor) fill.bgColor = {};
				if (y.indexed) fill.bgColor.indexed = parseInt(y.indexed, 10);
				if (y.theme) fill.bgColor.theme = parseInt(y.theme, 10);
				if (y.tint) fill.bgColor.tint = parseFloat(y.tint);
				if (y.rgb) fill.bgColor.rgb = y.rgb.slice(-6);
				break;
			case "<bgColor/>":
			case "</bgColor>": break;
			case "<fgColor":
				if (!fill.fgColor) fill.fgColor = {};
				if (y.theme) fill.fgColor.theme = parseInt(y.theme, 10);
				if (y.tint) fill.fgColor.tint = parseFloat(y.tint);
				if (y.rgb != null) fill.fgColor.rgb = y.rgb.slice(-6);
				break;
			case "<fgColor/>":
			case "</fgColor>": break;
			case "<stop":
			case "<stop/>": break;
			case "</stop>": break;
			case "<color":
			case "<color/>": break;
			case "</color>": break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (opts && opts.WTF) {
				if (!pass) throw new Error("unrecognized " + y[0] + " in fills");
			}
		}
	});
}
function parse_fonts(t, styles, themes, opts) {
	styles.Fonts = [];
	var font = {};
	var pass = false;
	(t[0].match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<fonts":
			case "<fonts>":
			case "</fonts>": break;
			case "<font":
			case "<font>": break;
			case "</font>":
			case "<font/>":
				styles.Fonts.push(font);
				font = {};
				break;
			case "<name":
				if (y.val) font.name = utf8read(y.val);
				break;
			case "<name/>":
			case "</name>": break;
			case "<b":
				font.bold = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<b/>":
				font.bold = 1;
				break;
			case "<i":
				font.italic = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<i/>":
				font.italic = 1;
				break;
			case "<u":
				switch (y.val) {
					case "none":
						font.underline = 0;
						break;
					case "single":
						font.underline = 1;
						break;
					case "double":
						font.underline = 2;
						break;
					case "singleAccounting":
						font.underline = 33;
						break;
					case "doubleAccounting": font.underline = 34;
				}
				break;
			case "<u/>":
				font.underline = 1;
				break;
			case "<strike":
				font.strike = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<strike/>":
				font.strike = 1;
				break;
			case "<outline":
				font.outline = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<outline/>":
				font.outline = 1;
				break;
			case "<shadow":
				font.shadow = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<shadow/>":
				font.shadow = 1;
				break;
			case "<condense":
				font.condense = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<condense/>":
				font.condense = 1;
				break;
			case "<extend":
				font.extend = y.val ? parsexmlbool(y.val) : 1;
				break;
			case "<extend/>":
				font.extend = 1;
				break;
			case "<sz":
				if (y.val) font.sz = +y.val;
				break;
			case "<sz/>":
			case "</sz>": break;
			case "<vertAlign":
				if (y.val) font.vertAlign = y.val;
				break;
			case "<vertAlign/>":
			case "</vertAlign>": break;
			case "<family":
				if (y.val) font.family = parseInt(y.val, 10);
				break;
			case "<family/>":
			case "</family>": break;
			case "<scheme":
				if (y.val) font.scheme = y.val;
				break;
			case "<scheme/>":
			case "</scheme>": break;
			case "<charset":
				if (y.val == "1") break;
				y.codepage = CS2CP[parseInt(y.val, 10)];
				break;
			case "<color":
				if (!font.color) font.color = {};
				if (y.auto) font.color.auto = parsexmlbool(y.auto);
				if (y.rgb) font.color.rgb = y.rgb.slice(-6);
				else if (y.indexed) {
					font.color.index = parseInt(y.indexed, 10);
					var icv = XLSIcv[font.color.index];
					if (font.color.index == 81) icv = XLSIcv[1];
					if (!icv) icv = XLSIcv[1];
					font.color.rgb = icv[0].toString(16) + icv[1].toString(16) + icv[2].toString(16);
				} else if (y.theme) {
					font.color.theme = parseInt(y.theme, 10);
					if (y.tint) font.color.tint = parseFloat(y.tint);
					if (y.theme && themes.themeElements && themes.themeElements.clrScheme) font.color.rgb = rgb_tint(themes.themeElements.clrScheme[font.color.theme].rgb, font.color.tint || 0);
				}
				break;
			case "<color/>":
			case "</color>": break;
			case "<AlternateContent":
				pass = true;
				break;
			case "</AlternateContent>":
				pass = false;
				break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (opts && opts.WTF) {
				if (!pass) throw new Error("unrecognized " + y[0] + " in fonts");
			}
		}
	});
}
function parse_numFmts(t, styles, opts) {
	styles.NumberFmt = [];
	var k = keys(table_fmt);
	for (var i = 0; i < k.length; ++i) styles.NumberFmt[k[i]] = table_fmt[k[i]];
	var m = t[0].match(tagregex);
	if (!m) return;
	for (i = 0; i < m.length; ++i) {
		var y = parsexmltag(m[i]);
		switch (strip_ns(y[0])) {
			case "<numFmts":
			case "</numFmts>":
			case "<numFmts/>":
			case "<numFmts>": break;
			case "<numFmt":
				var f = unescapexml(utf8read(y.formatCode)), j = parseInt(y.numFmtId, 10);
				styles.NumberFmt[j] = f;
				if (j > 0) {
					if (j > 392) {
						for (j = 392; j > 60; --j) if (styles.NumberFmt[j] == null) break;
						styles.NumberFmt[j] = f;
					}
					SSF_load(f, j);
				}
				break;
			case "</numFmt>": break;
			default: if (opts.WTF) throw new Error("unrecognized " + y[0] + " in numFmts");
		}
	}
}
var cellXF_uint = [
	"numFmtId",
	"fillId",
	"fontId",
	"borderId",
	"xfId"
];
var cellXF_bool = [
	"applyAlignment",
	"applyBorder",
	"applyFill",
	"applyFont",
	"applyNumberFormat",
	"applyProtection",
	"pivotButton",
	"quotePrefix"
];
function parse_cellXfs(t, styles, opts) {
	styles.CellXf = [];
	var xf;
	var pass = false;
	(t[0].match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x), i = 0;
		switch (strip_ns(y[0])) {
			case "<cellXfs":
			case "<cellXfs>":
			case "<cellXfs/>":
			case "</cellXfs>": break;
			case "<xf":
			case "<xf/>":
				xf = y;
				delete xf[0];
				for (i = 0; i < cellXF_uint.length; ++i) if (xf[cellXF_uint[i]]) xf[cellXF_uint[i]] = parseInt(xf[cellXF_uint[i]], 10);
				for (i = 0; i < cellXF_bool.length; ++i) if (xf[cellXF_bool[i]]) xf[cellXF_bool[i]] = parsexmlbool(xf[cellXF_bool[i]]);
				if (styles.NumberFmt && xf.numFmtId > 392) {
					for (i = 392; i > 60; --i) if (styles.NumberFmt[xf.numFmtId] == styles.NumberFmt[i]) {
						xf.numFmtId = i;
						break;
					}
				}
				styles.CellXf.push(xf);
				break;
			case "</xf>": break;
			case "<alignment":
			case "<alignment/>":
				var alignment = {};
				if (y.vertical) alignment.vertical = y.vertical;
				if (y.horizontal) alignment.horizontal = y.horizontal;
				if (y.textRotation != null) alignment.textRotation = y.textRotation;
				if (y.indent) alignment.indent = y.indent;
				if (y.wrapText) alignment.wrapText = parsexmlbool(y.wrapText);
				xf.alignment = alignment;
				break;
			case "</alignment>": break;
			case "<protection": break;
			case "</protection>":
			case "<protection/>": break;
			case "<AlternateContent":
				pass = true;
				break;
			case "</AlternateContent>":
				pass = false;
				break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (opts && opts.WTF) {
				if (!pass) throw new Error("unrecognized " + y[0] + " in cellXfs");
			}
		}
	});
}
var parse_sty_xml = /*#__PURE__*/ (function make_pstyx() {
	var numFmtRegex = /<(?:\w+:)?numFmts([^>]*)>[\S\s]*?<\/(?:\w+:)?numFmts>/;
	var cellXfRegex = /<(?:\w+:)?cellXfs([^>]*)>[\S\s]*?<\/(?:\w+:)?cellXfs>/;
	var fillsRegex = /<(?:\w+:)?fills([^>]*)>[\S\s]*?<\/(?:\w+:)?fills>/;
	var fontsRegex = /<(?:\w+:)?fonts([^>]*)>[\S\s]*?<\/(?:\w+:)?fonts>/;
	var bordersRegex = /<(?:\w+:)?borders([^>]*)>[\S\s]*?<\/(?:\w+:)?borders>/;
	return function parse_sty_xml(data, themes, opts) {
		var styles = {};
		if (!data) return styles;
		data = data.replace(/<!--([\s\S]*?)-->/gm, "").replace(/<!DOCTYPE[^\[]*\[[^\]]*\]>/gm, "");
		var t;
		if (t = data.match(numFmtRegex)) parse_numFmts(t, styles, opts);
		if (t = data.match(fontsRegex)) parse_fonts(t, styles, themes, opts);
		if (t = data.match(fillsRegex)) parse_fills(t, styles, themes, opts);
		if (t = data.match(bordersRegex)) parse_borders(t, styles, themes, opts);
		if (t = data.match(cellXfRegex)) parse_cellXfs(t, styles, opts);
		return styles;
	};
})();
function parse_BrtFmt(data, length) {
	return [data.read_shift(2), parse_XLWideString(data, length - 2)];
}
function parse_BrtFont(data, length, opts) {
	var out = {};
	out.sz = data.read_shift(2) / 20;
	var grbit = parse_FontFlags(data, 2, opts);
	if (grbit.fItalic) out.italic = 1;
	if (grbit.fCondense) out.condense = 1;
	if (grbit.fExtend) out.extend = 1;
	if (grbit.fShadow) out.shadow = 1;
	if (grbit.fOutline) out.outline = 1;
	if (grbit.fStrikeout) out.strike = 1;
	if (data.read_shift(2) === 700) out.bold = 1;
	switch (data.read_shift(2)) {
		case 1:
			out.vertAlign = "superscript";
			break;
		case 2: out.vertAlign = "subscript";
	}
	var underline = data.read_shift(1);
	if (underline != 0) out.underline = underline;
	var family = data.read_shift(1);
	if (family > 0) out.family = family;
	var bCharSet = data.read_shift(1);
	if (bCharSet > 0) out.charset = bCharSet;
	data.l++;
	out.color = parse_BrtColor(data, 8);
	switch (data.read_shift(1)) {
		case 1:
			out.scheme = "major";
			break;
		case 2: out.scheme = "minor";
	}
	out.name = parse_XLWideString(data, length - 21);
	return out;
}
var parse_BrtFill = parsenoop;
function parse_BrtXF(data, length) {
	var tgt = data.l + length;
	var ixfeParent = data.read_shift(2);
	var ifmt = data.read_shift(2);
	data.l = tgt;
	return {
		ixfe: ixfeParent,
		numFmtId: ifmt
	};
}
var parse_BrtBorder = parsenoop;
function parse_sty_bin(data, themes, opts) {
	var styles = {};
	styles.NumberFmt = [];
	for (var y in table_fmt) styles.NumberFmt[y] = table_fmt[y];
	styles.CellXf = [];
	styles.Fonts = [];
	var state = [];
	var pass = false;
	recordhopper(data, function hopper_sty(val, R, RT) {
		switch (RT) {
			case 44:
				styles.NumberFmt[val[0]] = val[1];
				SSF_load(val[1], val[0]);
				break;
			case 43:
				styles.Fonts.push(val);
				if (val.color.theme != null && themes && themes.themeElements && themes.themeElements.clrScheme) val.color.rgb = rgb_tint(themes.themeElements.clrScheme[val.color.theme].rgb, val.color.tint || 0);
				break;
			case 1025: break;
			case 45: break;
			case 46: break;
			case 47:
				if (state[state.length - 1] == 617) styles.CellXf.push(val);
				break;
			case 48:
			case 507:
			case 572:
			case 475: break;
			case 1171:
			case 2102:
			case 1130:
			case 512:
			case 2095:
			case 3072: break;
			case 35:
				pass = true;
				break;
			case 36:
				pass = false;
				break;
			case 37:
				state.push(RT);
				pass = true;
				break;
			case 38:
				state.pop();
				pass = false;
				break;
			default: if (R.T > 0) state.push(RT);
			else if (R.T < 0) state.pop();
			else if (!pass || opts.WTF && state[state.length - 1] != 37) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	});
	return styles;
}
var XLSXThemeClrScheme = [
	"</a:lt1>",
	"</a:dk1>",
	"</a:lt2>",
	"</a:dk2>",
	"</a:accent1>",
	"</a:accent2>",
	"</a:accent3>",
	"</a:accent4>",
	"</a:accent5>",
	"</a:accent6>",
	"</a:hlink>",
	"</a:folHlink>"
];
function parse_clrScheme(t, themes, opts) {
	themes.themeElements.clrScheme = [];
	var color = {};
	(t[0].match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		switch (y[0]) {
			case "<a:clrScheme":
			case "</a:clrScheme>": break;
			case "<a:srgbClr":
				color.rgb = y.val;
				break;
			case "<a:sysClr":
				color.rgb = y.lastClr;
				break;
			case "<a:dk1>":
			case "</a:dk1>":
			case "<a:lt1>":
			case "</a:lt1>":
			case "<a:dk2>":
			case "</a:dk2>":
			case "<a:lt2>":
			case "</a:lt2>":
			case "<a:accent1>":
			case "</a:accent1>":
			case "<a:accent2>":
			case "</a:accent2>":
			case "<a:accent3>":
			case "</a:accent3>":
			case "<a:accent4>":
			case "</a:accent4>":
			case "<a:accent5>":
			case "</a:accent5>":
			case "<a:accent6>":
			case "</a:accent6>":
			case "<a:hlink>":
			case "</a:hlink>":
			case "<a:folHlink>":
			case "</a:folHlink>":
				if (y[0].charAt(1) === "/") {
					themes.themeElements.clrScheme[XLSXThemeClrScheme.indexOf(y[0])] = color;
					color = {};
				} else color.name = y[0].slice(3, y[0].length - 1);
				break;
			default: if (opts && opts.WTF) throw new Error("Unrecognized " + y[0] + " in clrScheme");
		}
	});
}
function parse_fontScheme() {}
function parse_fmtScheme() {}
var clrsregex = /<a:clrScheme([^>]*)>[\s\S]*<\/a:clrScheme>/;
var fntsregex = /<a:fontScheme([^>]*)>[\s\S]*<\/a:fontScheme>/;
var fmtsregex = /<a:fmtScheme([^>]*)>[\s\S]*<\/a:fmtScheme>/;
function parse_themeElements(data, themes, opts) {
	themes.themeElements = {};
	var t;
	[
		[
			"clrScheme",
			clrsregex,
			parse_clrScheme
		],
		[
			"fontScheme",
			fntsregex,
			parse_fontScheme
		],
		[
			"fmtScheme",
			fmtsregex,
			parse_fmtScheme
		]
	].forEach(function(m) {
		if (!(t = data.match(m[1]))) throw new Error(m[0] + " not found in themeElements");
		m[2](t, themes, opts);
	});
}
var themeltregex = /<a:themeElements([^>]*)>[\s\S]*<\/a:themeElements>/;
function parse_theme_xml(data, opts) {
	if (!data || data.length === 0) data = write_theme();
	var t;
	var themes = {};
	if (!(t = data.match(themeltregex))) throw new Error("themeElements not found in theme");
	parse_themeElements(t[0], themes, opts);
	themes.raw = data;
	return themes;
}
function write_theme(Themes, opts) {
	if (opts && opts.themeXLSX) return opts.themeXLSX;
	if (Themes && typeof Themes.raw == "string") return Themes.raw;
	var o = [XML_HEADER];
	o[o.length] = "<a:theme xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" name=\"Office Theme\">";
	o[o.length] = "<a:themeElements>";
	o[o.length] = "<a:clrScheme name=\"Office\">";
	o[o.length] = "<a:dk1><a:sysClr val=\"windowText\" lastClr=\"000000\"/></a:dk1>";
	o[o.length] = "<a:lt1><a:sysClr val=\"window\" lastClr=\"FFFFFF\"/></a:lt1>";
	o[o.length] = "<a:dk2><a:srgbClr val=\"1F497D\"/></a:dk2>";
	o[o.length] = "<a:lt2><a:srgbClr val=\"EEECE1\"/></a:lt2>";
	o[o.length] = "<a:accent1><a:srgbClr val=\"4F81BD\"/></a:accent1>";
	o[o.length] = "<a:accent2><a:srgbClr val=\"C0504D\"/></a:accent2>";
	o[o.length] = "<a:accent3><a:srgbClr val=\"9BBB59\"/></a:accent3>";
	o[o.length] = "<a:accent4><a:srgbClr val=\"8064A2\"/></a:accent4>";
	o[o.length] = "<a:accent5><a:srgbClr val=\"4BACC6\"/></a:accent5>";
	o[o.length] = "<a:accent6><a:srgbClr val=\"F79646\"/></a:accent6>";
	o[o.length] = "<a:hlink><a:srgbClr val=\"0000FF\"/></a:hlink>";
	o[o.length] = "<a:folHlink><a:srgbClr val=\"800080\"/></a:folHlink>";
	o[o.length] = "</a:clrScheme>";
	o[o.length] = "<a:fontScheme name=\"Office\">";
	o[o.length] = "<a:majorFont>";
	o[o.length] = "<a:latin typeface=\"Cambria\"/>";
	o[o.length] = "<a:ea typeface=\"\"/>";
	o[o.length] = "<a:cs typeface=\"\"/>";
	o[o.length] = "<a:font script=\"Jpan\" typeface=\"ＭＳ Ｐゴシック\"/>";
	o[o.length] = "<a:font script=\"Hang\" typeface=\"맑은 고딕\"/>";
	o[o.length] = "<a:font script=\"Hans\" typeface=\"宋体\"/>";
	o[o.length] = "<a:font script=\"Hant\" typeface=\"新細明體\"/>";
	o[o.length] = "<a:font script=\"Arab\" typeface=\"Times New Roman\"/>";
	o[o.length] = "<a:font script=\"Hebr\" typeface=\"Times New Roman\"/>";
	o[o.length] = "<a:font script=\"Thai\" typeface=\"Tahoma\"/>";
	o[o.length] = "<a:font script=\"Ethi\" typeface=\"Nyala\"/>";
	o[o.length] = "<a:font script=\"Beng\" typeface=\"Vrinda\"/>";
	o[o.length] = "<a:font script=\"Gujr\" typeface=\"Shruti\"/>";
	o[o.length] = "<a:font script=\"Khmr\" typeface=\"MoolBoran\"/>";
	o[o.length] = "<a:font script=\"Knda\" typeface=\"Tunga\"/>";
	o[o.length] = "<a:font script=\"Guru\" typeface=\"Raavi\"/>";
	o[o.length] = "<a:font script=\"Cans\" typeface=\"Euphemia\"/>";
	o[o.length] = "<a:font script=\"Cher\" typeface=\"Plantagenet Cherokee\"/>";
	o[o.length] = "<a:font script=\"Yiii\" typeface=\"Microsoft Yi Baiti\"/>";
	o[o.length] = "<a:font script=\"Tibt\" typeface=\"Microsoft Himalaya\"/>";
	o[o.length] = "<a:font script=\"Thaa\" typeface=\"MV Boli\"/>";
	o[o.length] = "<a:font script=\"Deva\" typeface=\"Mangal\"/>";
	o[o.length] = "<a:font script=\"Telu\" typeface=\"Gautami\"/>";
	o[o.length] = "<a:font script=\"Taml\" typeface=\"Latha\"/>";
	o[o.length] = "<a:font script=\"Syrc\" typeface=\"Estrangelo Edessa\"/>";
	o[o.length] = "<a:font script=\"Orya\" typeface=\"Kalinga\"/>";
	o[o.length] = "<a:font script=\"Mlym\" typeface=\"Kartika\"/>";
	o[o.length] = "<a:font script=\"Laoo\" typeface=\"DokChampa\"/>";
	o[o.length] = "<a:font script=\"Sinh\" typeface=\"Iskoola Pota\"/>";
	o[o.length] = "<a:font script=\"Mong\" typeface=\"Mongolian Baiti\"/>";
	o[o.length] = "<a:font script=\"Viet\" typeface=\"Times New Roman\"/>";
	o[o.length] = "<a:font script=\"Uigh\" typeface=\"Microsoft Uighur\"/>";
	o[o.length] = "<a:font script=\"Geor\" typeface=\"Sylfaen\"/>";
	o[o.length] = "</a:majorFont>";
	o[o.length] = "<a:minorFont>";
	o[o.length] = "<a:latin typeface=\"Calibri\"/>";
	o[o.length] = "<a:ea typeface=\"\"/>";
	o[o.length] = "<a:cs typeface=\"\"/>";
	o[o.length] = "<a:font script=\"Jpan\" typeface=\"ＭＳ Ｐゴシック\"/>";
	o[o.length] = "<a:font script=\"Hang\" typeface=\"맑은 고딕\"/>";
	o[o.length] = "<a:font script=\"Hans\" typeface=\"宋体\"/>";
	o[o.length] = "<a:font script=\"Hant\" typeface=\"新細明體\"/>";
	o[o.length] = "<a:font script=\"Arab\" typeface=\"Arial\"/>";
	o[o.length] = "<a:font script=\"Hebr\" typeface=\"Arial\"/>";
	o[o.length] = "<a:font script=\"Thai\" typeface=\"Tahoma\"/>";
	o[o.length] = "<a:font script=\"Ethi\" typeface=\"Nyala\"/>";
	o[o.length] = "<a:font script=\"Beng\" typeface=\"Vrinda\"/>";
	o[o.length] = "<a:font script=\"Gujr\" typeface=\"Shruti\"/>";
	o[o.length] = "<a:font script=\"Khmr\" typeface=\"DaunPenh\"/>";
	o[o.length] = "<a:font script=\"Knda\" typeface=\"Tunga\"/>";
	o[o.length] = "<a:font script=\"Guru\" typeface=\"Raavi\"/>";
	o[o.length] = "<a:font script=\"Cans\" typeface=\"Euphemia\"/>";
	o[o.length] = "<a:font script=\"Cher\" typeface=\"Plantagenet Cherokee\"/>";
	o[o.length] = "<a:font script=\"Yiii\" typeface=\"Microsoft Yi Baiti\"/>";
	o[o.length] = "<a:font script=\"Tibt\" typeface=\"Microsoft Himalaya\"/>";
	o[o.length] = "<a:font script=\"Thaa\" typeface=\"MV Boli\"/>";
	o[o.length] = "<a:font script=\"Deva\" typeface=\"Mangal\"/>";
	o[o.length] = "<a:font script=\"Telu\" typeface=\"Gautami\"/>";
	o[o.length] = "<a:font script=\"Taml\" typeface=\"Latha\"/>";
	o[o.length] = "<a:font script=\"Syrc\" typeface=\"Estrangelo Edessa\"/>";
	o[o.length] = "<a:font script=\"Orya\" typeface=\"Kalinga\"/>";
	o[o.length] = "<a:font script=\"Mlym\" typeface=\"Kartika\"/>";
	o[o.length] = "<a:font script=\"Laoo\" typeface=\"DokChampa\"/>";
	o[o.length] = "<a:font script=\"Sinh\" typeface=\"Iskoola Pota\"/>";
	o[o.length] = "<a:font script=\"Mong\" typeface=\"Mongolian Baiti\"/>";
	o[o.length] = "<a:font script=\"Viet\" typeface=\"Arial\"/>";
	o[o.length] = "<a:font script=\"Uigh\" typeface=\"Microsoft Uighur\"/>";
	o[o.length] = "<a:font script=\"Geor\" typeface=\"Sylfaen\"/>";
	o[o.length] = "</a:minorFont>";
	o[o.length] = "</a:fontScheme>";
	o[o.length] = "<a:fmtScheme name=\"Office\">";
	o[o.length] = "<a:fillStyleLst>";
	o[o.length] = "<a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill>";
	o[o.length] = "<a:gradFill rotWithShape=\"1\">";
	o[o.length] = "<a:gsLst>";
	o[o.length] = "<a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"50000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs>";
	o[o.length] = "<a:gs pos=\"35000\"><a:schemeClr val=\"phClr\"><a:tint val=\"37000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs>";
	o[o.length] = "<a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:tint val=\"15000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs>";
	o[o.length] = "</a:gsLst>";
	o[o.length] = "<a:lin ang=\"16200000\" scaled=\"1\"/>";
	o[o.length] = "</a:gradFill>";
	o[o.length] = "<a:gradFill rotWithShape=\"1\">";
	o[o.length] = "<a:gsLst>";
	o[o.length] = "<a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"100000\"/><a:shade val=\"100000\"/><a:satMod val=\"130000\"/></a:schemeClr></a:gs>";
	o[o.length] = "<a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:tint val=\"50000\"/><a:shade val=\"100000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs>";
	o[o.length] = "</a:gsLst>";
	o[o.length] = "<a:lin ang=\"16200000\" scaled=\"0\"/>";
	o[o.length] = "</a:gradFill>";
	o[o.length] = "</a:fillStyleLst>";
	o[o.length] = "<a:lnStyleLst>";
	o[o.length] = "<a:ln w=\"9525\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"><a:shade val=\"95000\"/><a:satMod val=\"105000\"/></a:schemeClr></a:solidFill><a:prstDash val=\"solid\"/></a:ln>";
	o[o.length] = "<a:ln w=\"25400\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln>";
	o[o.length] = "<a:ln w=\"38100\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln>";
	o[o.length] = "</a:lnStyleLst>";
	o[o.length] = "<a:effectStyleLst>";
	o[o.length] = "<a:effectStyle>";
	o[o.length] = "<a:effectLst>";
	o[o.length] = "<a:outerShdw blurRad=\"40000\" dist=\"20000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"38000\"/></a:srgbClr></a:outerShdw>";
	o[o.length] = "</a:effectLst>";
	o[o.length] = "</a:effectStyle>";
	o[o.length] = "<a:effectStyle>";
	o[o.length] = "<a:effectLst>";
	o[o.length] = "<a:outerShdw blurRad=\"40000\" dist=\"23000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"35000\"/></a:srgbClr></a:outerShdw>";
	o[o.length] = "</a:effectLst>";
	o[o.length] = "</a:effectStyle>";
	o[o.length] = "<a:effectStyle>";
	o[o.length] = "<a:effectLst>";
	o[o.length] = "<a:outerShdw blurRad=\"40000\" dist=\"23000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"35000\"/></a:srgbClr></a:outerShdw>";
	o[o.length] = "</a:effectLst>";
	o[o.length] = "<a:scene3d><a:camera prst=\"orthographicFront\"><a:rot lat=\"0\" lon=\"0\" rev=\"0\"/></a:camera><a:lightRig rig=\"threePt\" dir=\"t\"><a:rot lat=\"0\" lon=\"0\" rev=\"1200000\"/></a:lightRig></a:scene3d>";
	o[o.length] = "<a:sp3d><a:bevelT w=\"63500\" h=\"25400\"/></a:sp3d>";
	o[o.length] = "</a:effectStyle>";
	o[o.length] = "</a:effectStyleLst>";
	o[o.length] = "<a:bgFillStyleLst>";
	o[o.length] = "<a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill>";
	o[o.length] = "<a:gradFill rotWithShape=\"1\">";
	o[o.length] = "<a:gsLst>";
	o[o.length] = "<a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"40000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs>";
	o[o.length] = "<a:gs pos=\"40000\"><a:schemeClr val=\"phClr\"><a:tint val=\"45000\"/><a:shade val=\"99000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs>";
	o[o.length] = "<a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"20000\"/><a:satMod val=\"255000\"/></a:schemeClr></a:gs>";
	o[o.length] = "</a:gsLst>";
	o[o.length] = "<a:path path=\"circle\"><a:fillToRect l=\"50000\" t=\"-80000\" r=\"50000\" b=\"180000\"/></a:path>";
	o[o.length] = "</a:gradFill>";
	o[o.length] = "<a:gradFill rotWithShape=\"1\">";
	o[o.length] = "<a:gsLst>";
	o[o.length] = "<a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"80000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs>";
	o[o.length] = "<a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"30000\"/><a:satMod val=\"200000\"/></a:schemeClr></a:gs>";
	o[o.length] = "</a:gsLst>";
	o[o.length] = "<a:path path=\"circle\"><a:fillToRect l=\"50000\" t=\"50000\" r=\"50000\" b=\"50000\"/></a:path>";
	o[o.length] = "</a:gradFill>";
	o[o.length] = "</a:bgFillStyleLst>";
	o[o.length] = "</a:fmtScheme>";
	o[o.length] = "</a:themeElements>";
	o[o.length] = "<a:objectDefaults>";
	o[o.length] = "<a:spDef>";
	o[o.length] = "<a:spPr/><a:bodyPr/><a:lstStyle/><a:style><a:lnRef idx=\"1\"><a:schemeClr val=\"accent1\"/></a:lnRef><a:fillRef idx=\"3\"><a:schemeClr val=\"accent1\"/></a:fillRef><a:effectRef idx=\"2\"><a:schemeClr val=\"accent1\"/></a:effectRef><a:fontRef idx=\"minor\"><a:schemeClr val=\"lt1\"/></a:fontRef></a:style>";
	o[o.length] = "</a:spDef>";
	o[o.length] = "<a:lnDef>";
	o[o.length] = "<a:spPr/><a:bodyPr/><a:lstStyle/><a:style><a:lnRef idx=\"2\"><a:schemeClr val=\"accent1\"/></a:lnRef><a:fillRef idx=\"0\"><a:schemeClr val=\"accent1\"/></a:fillRef><a:effectRef idx=\"1\"><a:schemeClr val=\"accent1\"/></a:effectRef><a:fontRef idx=\"minor\"><a:schemeClr val=\"tx1\"/></a:fontRef></a:style>";
	o[o.length] = "</a:lnDef>";
	o[o.length] = "</a:objectDefaults>";
	o[o.length] = "<a:extraClrSchemeLst/>";
	o[o.length] = "</a:theme>";
	return o.join("");
}
function parse_Theme(blob, length, opts) {
	var end = blob.l + length;
	if (blob.read_shift(4) === 124226) return;
	if (!opts.cellStyles) {
		blob.l = end;
		return;
	}
	var data = blob.slice(blob.l);
	blob.l = end;
	var zip;
	try {
		zip = zip_read(data, { type: "array" });
	} catch (e) {
		return;
	}
	var themeXML = getzipstr(zip, "theme/theme/theme1.xml", true);
	if (!themeXML) return;
	return parse_theme_xml(themeXML, opts);
}
function parse_ColorTheme(blob) {
	return blob.read_shift(4);
}
function parse_FullColorExt(blob) {
	var o = {};
	o.xclrType = blob.read_shift(2);
	o.nTintShade = blob.read_shift(2);
	switch (o.xclrType) {
		case 0:
			blob.l += 4;
			break;
		case 1:
			o.xclrValue = parse_IcvXF(blob, 4);
			break;
		case 2:
			o.xclrValue = parse_LongRGBA(blob, 4);
			break;
		case 3:
			o.xclrValue = parse_ColorTheme(blob, 4);
			break;
		case 4: blob.l += 4;
	}
	blob.l += 8;
	return o;
}
function parse_IcvXF(blob, length) {
	return parsenoop(blob, length);
}
function parse_XFExtGradient(blob, length) {
	return parsenoop(blob, length);
}
function parse_ExtProp(blob) {
	var extType = blob.read_shift(2);
	var cb = blob.read_shift(2) - 4;
	var o = [extType];
	switch (extType) {
		case 4:
		case 5:
		case 7:
		case 8:
		case 9:
		case 10:
		case 11:
		case 13:
			o[1] = parse_FullColorExt(blob, cb);
			break;
		case 6:
			o[1] = parse_XFExtGradient(blob, cb);
			break;
		case 14:
		case 15:
			o[1] = blob.read_shift(cb === 1 ? 1 : 2);
			break;
		default: throw new Error("Unrecognized ExtProp type: " + extType + " " + cb);
	}
	return o;
}
function parse_XFExt(blob, length) {
	var end = blob.l + length;
	blob.l += 2;
	var ixfe = blob.read_shift(2);
	blob.l += 2;
	var cexts = blob.read_shift(2);
	var ext = [];
	while (cexts-- > 0) ext.push(parse_ExtProp(blob, end - blob.l));
	return {
		ixfe,
		ext
	};
}
function update_xfext(xf, xfext) {
	xfext.forEach(function(xfe) {
		xfe[0];
	});
}
function parse_BrtMdtinfo(data, length) {
	return {
		flags: data.read_shift(4),
		version: data.read_shift(4),
		name: parse_XLWideString(data, length - 8)
	};
}
function parse_BrtMdb(data) {
	var out = [];
	var cnt = data.read_shift(4);
	while (cnt-- > 0) out.push([data.read_shift(4), data.read_shift(4)]);
	return out;
}
function parse_BrtBeginEsmdb(data) {
	data.l += 4;
	return data.read_shift(4) != 0;
}
function parse_xlmeta_bin(data, name, _opts) {
	var out = {
		Types: [],
		Cell: [],
		Value: []
	};
	var opts = _opts || {};
	var state = [];
	var pass = false;
	var metatype = 2;
	recordhopper(data, function(val, R, RT) {
		switch (RT) {
			case 335:
				out.Types.push({ name: val.name });
				break;
			case 51:
				val.forEach(function(r) {
					if (metatype == 1) out.Cell.push({
						type: out.Types[r[0] - 1].name,
						index: r[1]
					});
					else if (metatype == 0) out.Value.push({
						type: out.Types[r[0] - 1].name,
						index: r[1]
					});
				});
				break;
			case 337:
				metatype = val ? 1 : 0;
				break;
			case 338:
				metatype = 2;
				break;
			case 35:
				state.push(RT);
				pass = true;
				break;
			case 36:
				state.pop();
				pass = false;
				break;
			default: if (R.T) {} else if (!pass || opts.WTF && state[state.length - 1] != 35) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	});
	return out;
}
function parse_xlmeta_xml(data, name, opts) {
	var out = {
		Types: [],
		Cell: [],
		Value: []
	};
	if (!data) return out;
	var pass = false;
	var metatype = 2;
	var lastmeta;
	data.replace(tagregex, function(x) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<?xml": break;
			case "<metadata":
			case "</metadata>": break;
			case "<metadataTypes":
			case "</metadataTypes>": break;
			case "<metadataType":
				out.Types.push({ name: y.name });
				break;
			case "</metadataType>": break;
			case "<futureMetadata":
				for (var j = 0; j < out.Types.length; ++j) if (out.Types[j].name == y.name) lastmeta = out.Types[j];
				break;
			case "</futureMetadata>": break;
			case "<bk>": break;
			case "</bk>": break;
			case "<rc":
				if (metatype == 1) out.Cell.push({
					type: out.Types[y.t - 1].name,
					index: +y.v
				});
				else if (metatype == 0) out.Value.push({
					type: out.Types[y.t - 1].name,
					index: +y.v
				});
				break;
			case "</rc>": break;
			case "<cellMetadata":
				metatype = 1;
				break;
			case "</cellMetadata>":
				metatype = 2;
				break;
			case "<valueMetadata":
				metatype = 0;
				break;
			case "</valueMetadata>":
				metatype = 2;
				break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>":
			case "<extLst/>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			case "<rvb":
				if (!lastmeta) break;
				if (!lastmeta.offsets) lastmeta.offsets = [];
				lastmeta.offsets.push(+y.i);
				break;
			default: if (!pass && opts.WTF) throw new Error("unrecognized " + y[0] + " in metadata");
		}
		return x;
	});
	return out;
}
function parse_cc_xml(data) {
	var d = [];
	if (!data) return d;
	var i = 1;
	(data.match(tagregex) || []).forEach(function(x) {
		var y = parsexmltag(x);
		switch (y[0]) {
			case "<?xml": break;
			case "<calcChain":
			case "<calcChain>":
			case "</calcChain>": break;
			case "<c":
				delete y[0];
				if (y.i) i = y.i;
				else y.i = i;
				d.push(y);
		}
	});
	return d;
}
function parse_BrtCalcChainItem$(data) {
	var out = {};
	out.i = data.read_shift(4);
	var cell = {};
	cell.r = data.read_shift(4);
	cell.c = data.read_shift(4);
	out.r = encode_cell(cell);
	var flags = data.read_shift(1);
	if (flags & 2) out.l = "1";
	if (flags & 8) out.a = "1";
	return out;
}
function parse_cc_bin(data, name, opts) {
	var out = [];
	var pass = false;
	recordhopper(data, function hopper_cc(val, R, RT) {
		switch (RT) {
			case 63:
				out.push(val);
				break;
			default: if (R.T) {} else if (!pass || opts.WTF) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	});
	return out;
}
function parse_xlink_bin(data, rel, name, _opts) {
	if (!data) return data;
	var opts = _opts || {};
	var pass = false, end = false;
	recordhopper(data, function xlink_parse(val, R, RT) {
		if (end) return;
		switch (RT) {
			case 359:
			case 363:
			case 364:
			case 366:
			case 367:
			case 368:
			case 369:
			case 370:
			case 371:
			case 472:
			case 577:
			case 578:
			case 579:
			case 580:
			case 581:
			case 582:
			case 583:
			case 584:
			case 585:
			case 586:
			case 587: break;
			case 35:
				pass = true;
				break;
			case 36:
				pass = false;
				break;
			default: if (R.T) {} else if (!pass || opts.WTF) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	}, opts);
}
function parse_drawing(data, rels) {
	if (!data) return "??";
	var id = (data.match(/<c:chart [^>]*r:id="([^"]*)"/) || ["", ""])[1];
	return rels["!id"][id].Target;
}
function sheet_insert_comments(sheet, comments, threaded, people) {
	var dense = Array.isArray(sheet);
	var cell;
	comments.forEach(function(comment) {
		var r = decode_cell(comment.ref);
		if (dense) {
			if (!sheet[r.r]) sheet[r.r] = [];
			cell = sheet[r.r][r.c];
		} else cell = sheet[comment.ref];
		if (!cell) {
			cell = { t: "z" };
			if (dense) sheet[r.r][r.c] = cell;
			else sheet[comment.ref] = cell;
			var range = safe_decode_range(sheet["!ref"] || "BDWGO1000001:A1");
			if (range.s.r > r.r) range.s.r = r.r;
			if (range.e.r < r.r) range.e.r = r.r;
			if (range.s.c > r.c) range.s.c = r.c;
			if (range.e.c < r.c) range.e.c = r.c;
			var encoded = encode_range(range);
			if (encoded !== sheet["!ref"]) sheet["!ref"] = encoded;
		}
		if (!cell.c) cell.c = [];
		var o = {
			a: comment.author,
			t: comment.t,
			r: comment.r,
			T: threaded
		};
		if (comment.h) o.h = comment.h;
		for (var i = cell.c.length - 1; i >= 0; --i) {
			if (!threaded && cell.c[i].T) return;
			if (threaded && !cell.c[i].T) cell.c.splice(i, 1);
		}
		if (threaded && people) {
			for (i = 0; i < people.length; ++i) if (o.a == people[i].id) {
				o.a = people[i].name || o.a;
				break;
			}
		}
		cell.c.push(o);
	});
}
function parse_comments_xml(data, opts) {
	if (data.match(/<(?:\w+:)?comments *\/>/)) return [];
	var authors = [];
	var commentList = [];
	var authtag = data.match(/<(?:\w+:)?authors>([\s\S]*)<\/(?:\w+:)?authors>/);
	if (authtag && authtag[1]) authtag[1].split(/<\/\w*:?author>/).forEach(function(x) {
		if (x === "" || x.trim() === "") return;
		var a = x.match(/<(?:\w+:)?author[^>]*>(.*)/);
		if (a) authors.push(a[1]);
	});
	var cmnttag = data.match(/<(?:\w+:)?commentList>([\s\S]*)<\/(?:\w+:)?commentList>/);
	if (cmnttag && cmnttag[1]) cmnttag[1].split(/<\/\w*:?comment>/).forEach(function(x) {
		if (x === "" || x.trim() === "") return;
		var cm = x.match(/<(?:\w+:)?comment[^>]*>/);
		if (!cm) return;
		var y = parsexmltag(cm[0]);
		var comment = {
			author: y.authorId && authors[y.authorId] || "sheetjsghost",
			ref: y.ref,
			guid: y.guid
		};
		var cell = decode_cell(y.ref);
		if (opts.sheetRows && opts.sheetRows <= cell.r) return;
		var textMatch = x.match(/<(?:\w+:)?text>([\s\S]*)<\/(?:\w+:)?text>/);
		var rt = !!textMatch && !!textMatch[1] && parse_si(textMatch[1]) || {
			r: "",
			t: "",
			h: ""
		};
		comment.r = rt.r;
		if (rt.r == "<t></t>") rt.t = rt.h = "";
		comment.t = (rt.t || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
		if (opts.cellHTML) comment.h = rt.h;
		commentList.push(comment);
	});
	return commentList;
}
function parse_tcmnt_xml(data, opts) {
	var out = [];
	var pass = false, comment = {}, tidx = 0;
	data.replace(tagregex, function xml_tcmnt(x, idx) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<?xml": break;
			case "<ThreadedComments": break;
			case "</ThreadedComments>": break;
			case "<threadedComment":
				comment = {
					author: y.personId,
					guid: y.id,
					ref: y.ref,
					T: 1
				};
				break;
			case "</threadedComment>":
				if (comment.t != null) out.push(comment);
				break;
			case "<text>":
			case "<text":
				tidx = idx + x.length;
				break;
			case "</text>":
				comment.t = data.slice(tidx, idx).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
				break;
			case "<mentions":
			case "<mentions>":
				pass = true;
				break;
			case "</mentions>":
				pass = false;
				break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>":
			case "<extLst/>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (!pass && opts.WTF) throw new Error("unrecognized " + y[0] + " in threaded comments");
		}
		return x;
	});
	return out;
}
function parse_people_xml(data, opts) {
	var out = [];
	var pass = false;
	data.replace(tagregex, function xml_tcmnt(x) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<?xml": break;
			case "<personList": break;
			case "</personList>": break;
			case "<person":
				out.push({
					name: y.displayname,
					id: y.id
				});
				break;
			case "</person>": break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>":
			case "<extLst/>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			default: if (!pass && opts.WTF) throw new Error("unrecognized " + y[0] + " in threaded comments");
		}
		return x;
	});
	return out;
}
function parse_BrtBeginComment(data) {
	var out = {};
	out.iauthor = data.read_shift(4);
	var rfx = parse_UncheckedRfX(data, 16);
	out.rfx = rfx.s;
	out.ref = encode_cell(rfx.s);
	data.l += 16;
	return out;
}
var parse_BrtCommentAuthor = parse_XLWideString;
function parse_comments_bin(data, opts) {
	var out = [];
	var authors = [];
	var c = {};
	var pass = false;
	recordhopper(data, function hopper_cmnt(val, R, RT) {
		switch (RT) {
			case 632:
				authors.push(val);
				break;
			case 635:
				c = val;
				break;
			case 637:
				c.t = val.t;
				c.h = val.h;
				c.r = val.r;
				break;
			case 636:
				c.author = authors[c.iauthor];
				delete c.iauthor;
				if (opts.sheetRows && c.rfx && opts.sheetRows <= c.rfx.r) break;
				if (!c.t) c.t = "";
				delete c.rfx;
				out.push(c);
				break;
			case 3072: break;
			case 35:
				pass = true;
				break;
			case 36:
				pass = false;
				break;
			case 37: break;
			case 38: break;
			default: if (R.T) {} else if (!pass || opts.WTF) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	});
	return out;
}
var CT_VBA = "application/vnd.ms-office.vbaProject";
function make_vba_xls(cfb) {
	var newcfb = CFB.utils.cfb_new({ root: "R" });
	cfb.FullPaths.forEach(function(p, i) {
		if (p.slice(-1) === "/" || !p.match(/_VBA_PROJECT_CUR/)) return;
		var newpath = p.replace(/^[^\/]*/, "R").replace(/\/_VBA_PROJECT_CUR\u0000*/, "");
		CFB.utils.cfb_add(newcfb, newpath, cfb.FileIndex[i].content);
	});
	return CFB.write(newcfb);
}
function parse_ds_bin() {
	return { "!type": "dialog" };
}
function parse_ds_xml() {
	return { "!type": "dialog" };
}
function parse_ms_bin() {
	return { "!type": "macro" };
}
function parse_ms_xml() {
	return { "!type": "macro" };
}
var rc_to_a1 = /*#__PURE__*/ (function() {
	var rcregex = /(^|[^A-Za-z_])R(\[?-?\d+\]|[1-9]\d*|)C(\[?-?\d+\]|[1-9]\d*|)(?![A-Za-z0-9_])/g;
	var rcbase = {
		r: 0,
		c: 0
	};
	function rcfunc($$, $1, $2, $3) {
		var cRel = false, rRel = false;
		if ($2.length == 0) rRel = true;
		else if ($2.charAt(0) == "[") {
			rRel = true;
			$2 = $2.slice(1, -1);
		}
		if ($3.length == 0) cRel = true;
		else if ($3.charAt(0) == "[") {
			cRel = true;
			$3 = $3.slice(1, -1);
		}
		var R = $2.length > 0 ? parseInt($2, 10) | 0 : 0, C = $3.length > 0 ? parseInt($3, 10) | 0 : 0;
		if (cRel) C += rcbase.c;
		else --C;
		if (rRel) R += rcbase.r;
		else --R;
		return $1 + (cRel ? "" : "$") + encode_col(C) + (rRel ? "" : "$") + encode_row(R);
	}
	return function rc_to_a1(fstr, base) {
		rcbase = base;
		return fstr.replace(rcregex, rcfunc);
	};
})();
var crefregex = /(^|[^._A-Z0-9])([$]?)([A-Z]{1,2}|[A-W][A-Z]{2}|X[A-E][A-Z]|XF[A-D])([$]?)(10[0-3]\d{4}|104[0-7]\d{3}|1048[0-4]\d{2}|10485[0-6]\d|104857[0-6]|[1-9]\d{0,5})(?![_.\(A-Za-z0-9])/g;
var a1_to_rc = /*#__PURE__*/ (function() {
	return function a1_to_rc(fstr, base) {
		return fstr.replace(crefregex, function($0, $1, $2, $3, $4, $5) {
			var c = decode_col($3) - ($2 ? 0 : base.c);
			var r = decode_row($5) - ($4 ? 0 : base.r);
			var R = r == 0 ? "" : !$4 ? "[" + r + "]" : r + 1;
			var C = c == 0 ? "" : !$2 ? "[" + c + "]" : c + 1;
			return $1 + "R" + R + "C" + C;
		});
	};
})();
function shift_formula_str(f, delta) {
	return f.replace(crefregex, function($0, $1, $2, $3, $4, $5) {
		return $1 + ($2 == "$" ? $2 + $3 : encode_col(decode_col($3) + delta.c)) + ($4 == "$" ? $4 + $5 : encode_row(decode_row($5) + delta.r));
	});
}
function shift_formula_xlsx(f, range, cell) {
	var s = decode_range(range).s, c = decode_cell(cell);
	return shift_formula_str(f, {
		r: c.r - s.r,
		c: c.c - s.c
	});
}
function fuzzyfmla(f) {
	if (f.length == 1) return false;
	return true;
}
function _xlfn(f) {
	return f.replace(/_xlfn\./g, "");
}
function parseread1(blob) {
	blob.l += 1;
}
function parse_ColRelU(blob, length) {
	var c = blob.read_shift(length == 1 ? 1 : 2);
	return [
		c & 16383,
		c >> 14 & 1,
		c >> 15 & 1
	];
}
function parse_RgceArea(blob, length, opts) {
	var w = 2;
	if (opts) {
		if (opts.biff >= 2 && opts.biff <= 5) return parse_RgceArea_BIFF2(blob, length, opts);
		else if (opts.biff == 12) w = 4;
	}
	var r = blob.read_shift(w), R = blob.read_shift(w);
	var c = parse_ColRelU(blob, 2);
	var C = parse_ColRelU(blob, 2);
	return {
		s: {
			r,
			c: c[0],
			cRel: c[1],
			rRel: c[2]
		},
		e: {
			r: R,
			c: C[0],
			cRel: C[1],
			rRel: C[2]
		}
	};
}
function parse_RgceArea_BIFF2(blob) {
	var r = parse_ColRelU(blob, 2), R = parse_ColRelU(blob, 2);
	var c = blob.read_shift(1);
	var C = blob.read_shift(1);
	return {
		s: {
			r: r[0],
			c,
			cRel: r[1],
			rRel: r[2]
		},
		e: {
			r: R[0],
			c: C,
			cRel: R[1],
			rRel: R[2]
		}
	};
}
function parse_RgceAreaRel(blob, length, opts) {
	if (opts.biff < 8) return parse_RgceArea_BIFF2(blob, length, opts);
	var r = blob.read_shift(opts.biff == 12 ? 4 : 2), R = blob.read_shift(opts.biff == 12 ? 4 : 2);
	var c = parse_ColRelU(blob, 2);
	var C = parse_ColRelU(blob, 2);
	return {
		s: {
			r,
			c: c[0],
			cRel: c[1],
			rRel: c[2]
		},
		e: {
			r: R,
			c: C[0],
			cRel: C[1],
			rRel: C[2]
		}
	};
}
function parse_RgceLoc(blob, length, opts) {
	if (opts && opts.biff >= 2 && opts.biff <= 5) return parse_RgceLoc_BIFF2(blob, length, opts);
	var r = blob.read_shift(opts && opts.biff == 12 ? 4 : 2);
	var c = parse_ColRelU(blob, 2);
	return {
		r,
		c: c[0],
		cRel: c[1],
		rRel: c[2]
	};
}
function parse_RgceLoc_BIFF2(blob) {
	var r = parse_ColRelU(blob, 2);
	var c = blob.read_shift(1);
	return {
		r: r[0],
		c,
		cRel: r[1],
		rRel: r[2]
	};
}
function parse_RgceElfLoc(blob) {
	var r = blob.read_shift(2);
	var c = blob.read_shift(2);
	return {
		r,
		c: c & 255,
		fQuoted: !!(c & 16384),
		cRel: c >> 15,
		rRel: c >> 15
	};
}
function parse_RgceLocRel(blob, length, opts) {
	var biff = opts && opts.biff ? opts.biff : 8;
	if (biff >= 2 && biff <= 5) return parse_RgceLocRel_BIFF2(blob, length, opts);
	var r = blob.read_shift(biff >= 12 ? 4 : 2);
	var cl = blob.read_shift(2);
	var cRel = (cl & 16384) >> 14, rRel = (cl & 32768) >> 15;
	cl &= 16383;
	if (rRel == 1) while (r > 524287) r -= 1048576;
	if (cRel == 1) while (cl > 8191) cl = cl - 16384;
	return {
		r,
		c: cl,
		cRel,
		rRel
	};
}
function parse_RgceLocRel_BIFF2(blob) {
	var rl = blob.read_shift(2);
	var c = blob.read_shift(1);
	var rRel = (rl & 32768) >> 15, cRel = (rl & 16384) >> 14;
	rl &= 16383;
	if (rRel == 1 && rl >= 8192) rl = rl - 16384;
	if (cRel == 1 && c >= 128) c = c - 256;
	return {
		r: rl,
		c,
		cRel,
		rRel
	};
}
function parse_PtgArea(blob, length, opts) {
	return [(blob[blob.l++] & 96) >> 5, parse_RgceArea(blob, opts.biff >= 2 && opts.biff <= 5 ? 6 : 8, opts)];
}
function parse_PtgArea3d(blob, length, opts) {
	var type = (blob[blob.l++] & 96) >> 5;
	var ixti = blob.read_shift(2, "i");
	var w = 8;
	if (opts) switch (opts.biff) {
		case 5:
			blob.l += 12;
			w = 6;
			break;
		case 12: w = 12;
	}
	return [
		type,
		ixti,
		parse_RgceArea(blob, w, opts)
	];
}
function parse_PtgAreaErr(blob, length, opts) {
	var type = (blob[blob.l++] & 96) >> 5;
	blob.l += opts && opts.biff > 8 ? 12 : opts.biff < 8 ? 6 : 8;
	return [type];
}
function parse_PtgAreaErr3d(blob, length, opts) {
	var type = (blob[blob.l++] & 96) >> 5;
	var ixti = blob.read_shift(2);
	var w = 8;
	if (opts) switch (opts.biff) {
		case 5:
			blob.l += 12;
			w = 6;
			break;
		case 12: w = 12;
	}
	blob.l += w;
	return [type, ixti];
}
function parse_PtgAreaN(blob, length, opts) {
	return [(blob[blob.l++] & 96) >> 5, parse_RgceAreaRel(blob, length - 1, opts)];
}
function parse_PtgArray(blob, length, opts) {
	var type = (blob[blob.l++] & 96) >> 5;
	blob.l += opts.biff == 2 ? 6 : opts.biff == 12 ? 14 : 7;
	return [type];
}
function parse_PtgAttrBaxcel(blob) {
	var bitSemi = blob[blob.l + 1] & 1;
	var bitBaxcel = 1;
	blob.l += 4;
	return [bitSemi, bitBaxcel];
}
function parse_PtgAttrChoose(blob, length, opts) {
	blob.l += 2;
	var offset = blob.read_shift(opts && opts.biff == 2 ? 1 : 2);
	var o = [];
	for (var i = 0; i <= offset; ++i) o.push(blob.read_shift(opts && opts.biff == 2 ? 1 : 2));
	return o;
}
function parse_PtgAttrGoto(blob, length, opts) {
	var bitGoto = blob[blob.l + 1] & 255 ? 1 : 0;
	blob.l += 2;
	return [bitGoto, blob.read_shift(opts && opts.biff == 2 ? 1 : 2)];
}
function parse_PtgAttrIf(blob, length, opts) {
	var bitIf = blob[blob.l + 1] & 255 ? 1 : 0;
	blob.l += 2;
	return [bitIf, blob.read_shift(opts && opts.biff == 2 ? 1 : 2)];
}
function parse_PtgAttrIfError(blob) {
	var bitIf = blob[blob.l + 1] & 255 ? 1 : 0;
	blob.l += 2;
	return [bitIf, blob.read_shift(2)];
}
function parse_PtgAttrSemi(blob, length, opts) {
	var bitSemi = blob[blob.l + 1] & 255 ? 1 : 0;
	blob.l += opts && opts.biff == 2 ? 3 : 4;
	return [bitSemi];
}
function parse_PtgAttrSpaceType(blob) {
	return [blob.read_shift(1), blob.read_shift(1)];
}
function parse_PtgAttrSpace(blob) {
	blob.read_shift(2);
	return parse_PtgAttrSpaceType(blob, 2);
}
function parse_PtgAttrSpaceSemi(blob) {
	blob.read_shift(2);
	return parse_PtgAttrSpaceType(blob, 2);
}
function parse_PtgRef(blob, length, opts) {
	var type = (blob[blob.l] & 96) >> 5;
	blob.l += 1;
	return [type, parse_RgceLoc(blob, 0, opts)];
}
function parse_PtgRefN(blob, length, opts) {
	var type = (blob[blob.l] & 96) >> 5;
	blob.l += 1;
	return [type, parse_RgceLocRel(blob, 0, opts)];
}
function parse_PtgRef3d(blob, length, opts) {
	var type = (blob[blob.l] & 96) >> 5;
	blob.l += 1;
	var ixti = blob.read_shift(2);
	if (opts && opts.biff == 5) blob.l += 12;
	return [
		type,
		ixti,
		parse_RgceLoc(blob, 0, opts)
	];
}
function parse_PtgFunc(blob, length, opts) {
	var type = (blob[blob.l] & 96) >> 5;
	blob.l += 1;
	var iftab = blob.read_shift(opts && opts.biff <= 3 ? 1 : 2);
	return [
		FtabArgc[iftab],
		Ftab[iftab],
		type
	];
}
function parse_PtgFuncVar(blob, length, opts) {
	var type = blob[blob.l++];
	var cparams = blob.read_shift(1), tab = opts && opts.biff <= 3 ? [type == 88 ? -1 : 0, blob.read_shift(1)] : parsetab(blob);
	return [cparams, (tab[0] === 0 ? Ftab : Cetab)[tab[1]]];
}
function parsetab(blob) {
	return [blob[blob.l + 1] >> 7, blob.read_shift(2) & 32767];
}
function parse_PtgAttrSum(blob, length, opts) {
	blob.l += opts && opts.biff == 2 ? 3 : 4;
}
function parse_PtgExp(blob, length, opts) {
	blob.l++;
	if (opts && opts.biff == 12) return [blob.read_shift(4, "i"), 0];
	return [blob.read_shift(2), blob.read_shift(opts && opts.biff == 2 ? 1 : 2)];
}
function parse_PtgErr(blob) {
	blob.l++;
	return BErr[blob.read_shift(1)];
}
function parse_PtgInt(blob) {
	blob.l++;
	return blob.read_shift(2);
}
function parse_PtgBool(blob) {
	blob.l++;
	return blob.read_shift(1) !== 0;
}
function parse_PtgNum(blob) {
	blob.l++;
	return parse_Xnum(blob, 8);
}
function parse_PtgStr(blob, length, opts) {
	blob.l++;
	return parse_ShortXLUnicodeString(blob, length - 1, opts);
}
function parse_SerAr(blob, biff) {
	var val = [blob.read_shift(1)];
	if (biff == 12) switch (val[0]) {
		case 2:
			val[0] = 4;
			break;
		case 4:
			val[0] = 16;
			break;
		case 0:
			val[0] = 1;
			break;
		case 1: val[0] = 2;
	}
	switch (val[0]) {
		case 4:
			val[1] = parsebool(blob, 1) ? "TRUE" : "FALSE";
			if (biff != 12) blob.l += 7;
			break;
		case 37:
		case 16:
			val[1] = BErr[blob[blob.l]];
			blob.l += biff == 12 ? 4 : 8;
			break;
		case 0:
			blob.l += 8;
			break;
		case 1:
			val[1] = parse_Xnum(blob, 8);
			break;
		case 2:
			val[1] = parse_XLUnicodeString2(blob, 0, { biff: biff > 0 && biff < 8 ? 2 : biff });
			break;
		default: throw new Error("Bad SerAr: " + val[0]);
	}
	return val;
}
function parse_PtgExtraMem(blob, cce, opts) {
	var count = blob.read_shift(opts.biff == 12 ? 4 : 2);
	var out = [];
	for (var i = 0; i != count; ++i) out.push((opts.biff == 12 ? parse_UncheckedRfX : parse_Ref8U)(blob, 8));
	return out;
}
function parse_PtgExtraArray(blob, length, opts) {
	var rows = 0, cols = 0;
	if (opts.biff == 12) {
		rows = blob.read_shift(4);
		cols = blob.read_shift(4);
	} else {
		cols = 1 + blob.read_shift(1);
		rows = 1 + blob.read_shift(2);
	}
	if (opts.biff >= 2 && opts.biff < 8) {
		--rows;
		if (--cols == 0) cols = 256;
	}
	for (var i = 0, o = []; i != rows && (o[i] = []); ++i) for (var j = 0; j != cols; ++j) o[i][j] = parse_SerAr(blob, opts.biff);
	return o;
}
function parse_PtgName(blob, length, opts) {
	var type = blob.read_shift(1) >>> 5 & 3;
	var w = !opts || opts.biff >= 8 ? 4 : 2;
	var nameindex = blob.read_shift(w);
	switch (opts.biff) {
		case 2:
			blob.l += 5;
			break;
		case 3:
		case 4:
			blob.l += 8;
			break;
		case 5: blob.l += 12;
	}
	return [
		type,
		0,
		nameindex
	];
}
function parse_PtgNameX(blob, length, opts) {
	if (opts.biff == 5) return parse_PtgNameX_BIFF5(blob, length, opts);
	return [
		blob.read_shift(1) >>> 5 & 3,
		blob.read_shift(2),
		blob.read_shift(4)
	];
}
function parse_PtgNameX_BIFF5(blob) {
	var type = blob.read_shift(1) >>> 5 & 3;
	var ixti = blob.read_shift(2, "i");
	blob.l += 8;
	var nameindex = blob.read_shift(2);
	blob.l += 12;
	return [
		type,
		ixti,
		nameindex
	];
}
function parse_PtgMemArea(blob, length, opts) {
	var type = blob.read_shift(1) >>> 5 & 3;
	blob.l += opts && opts.biff == 2 ? 3 : 4;
	return [type, blob.read_shift(opts && opts.biff == 2 ? 1 : 2)];
}
function parse_PtgMemFunc(blob, length, opts) {
	return [blob.read_shift(1) >>> 5 & 3, blob.read_shift(opts && opts.biff == 2 ? 1 : 2)];
}
function parse_PtgRefErr(blob, length, opts) {
	var type = blob.read_shift(1) >>> 5 & 3;
	blob.l += 4;
	if (opts.biff < 8) blob.l--;
	if (opts.biff == 12) blob.l += 2;
	return [type];
}
function parse_PtgRefErr3d(blob, length, opts) {
	var type = (blob[blob.l++] & 96) >> 5;
	var ixti = blob.read_shift(2);
	var w = 4;
	if (opts) switch (opts.biff) {
		case 5:
			w = 15;
			break;
		case 12: w = 6;
	}
	blob.l += w;
	return [type, ixti];
}
var parse_PtgMemErr = parsenoop;
var parse_PtgMemNoMem = parsenoop;
var parse_PtgTbl = parsenoop;
function parse_PtgElfLoc(blob, length, opts) {
	blob.l += 2;
	return [parse_RgceElfLoc(blob, 4, opts)];
}
function parse_PtgElfNoop(blob) {
	blob.l += 6;
	return [];
}
var parse_PtgElfCol = parse_PtgElfLoc;
var parse_PtgElfColS = parse_PtgElfNoop;
var parse_PtgElfColSV = parse_PtgElfNoop;
var parse_PtgElfColV = parse_PtgElfLoc;
function parse_PtgElfLel(blob) {
	blob.l += 2;
	return [parseuint16(blob), blob.read_shift(2) & 1];
}
var parse_PtgElfRadical = parse_PtgElfLoc;
var parse_PtgElfRadicalLel = parse_PtgElfLel;
var parse_PtgElfRadicalS = parse_PtgElfNoop;
var parse_PtgElfRw = parse_PtgElfLoc;
var parse_PtgElfRwV = parse_PtgElfLoc;
var PtgListRT = [
	"Data",
	"All",
	"Headers",
	"??",
	"?Data2",
	"??",
	"?DataHeaders",
	"??",
	"Totals",
	"??",
	"??",
	"??",
	"?DataTotals",
	"??",
	"??",
	"??",
	"?Current"
];
function parse_PtgList(blob) {
	blob.l += 2;
	var ixti = blob.read_shift(2);
	var flags = blob.read_shift(2);
	var idx = blob.read_shift(4);
	var c = blob.read_shift(2);
	var C = blob.read_shift(2);
	var rt = PtgListRT[flags >> 2 & 31];
	return {
		ixti,
		coltype: flags & 3,
		rt,
		idx,
		c,
		C
	};
}
function parse_PtgSxName(blob) {
	blob.l += 2;
	return [blob.read_shift(4)];
}
function parse_PtgSheet(blob, length, opts) {
	blob.l += 5;
	blob.l += 2;
	blob.l += opts.biff == 2 ? 1 : 4;
	return ["PTGSHEET"];
}
function parse_PtgEndSheet(blob, length, opts) {
	blob.l += opts.biff == 2 ? 4 : 5;
	return ["PTGENDSHEET"];
}
function parse_PtgMemAreaN(blob) {
	return [blob.read_shift(1) >>> 5 & 3, blob.read_shift(2)];
}
function parse_PtgMemNoMemN(blob) {
	return [blob.read_shift(1) >>> 5 & 3, blob.read_shift(2)];
}
function parse_PtgAttrNoop(blob) {
	blob.l += 4;
	return [0, 0];
}
var PtgTypes = {
	1: {
		n: "PtgExp",
		f: parse_PtgExp
	},
	2: {
		n: "PtgTbl",
		f: parse_PtgTbl
	},
	3: {
		n: "PtgAdd",
		f: parseread1
	},
	4: {
		n: "PtgSub",
		f: parseread1
	},
	5: {
		n: "PtgMul",
		f: parseread1
	},
	6: {
		n: "PtgDiv",
		f: parseread1
	},
	7: {
		n: "PtgPower",
		f: parseread1
	},
	8: {
		n: "PtgConcat",
		f: parseread1
	},
	9: {
		n: "PtgLt",
		f: parseread1
	},
	10: {
		n: "PtgLe",
		f: parseread1
	},
	11: {
		n: "PtgEq",
		f: parseread1
	},
	12: {
		n: "PtgGe",
		f: parseread1
	},
	13: {
		n: "PtgGt",
		f: parseread1
	},
	14: {
		n: "PtgNe",
		f: parseread1
	},
	15: {
		n: "PtgIsect",
		f: parseread1
	},
	16: {
		n: "PtgUnion",
		f: parseread1
	},
	17: {
		n: "PtgRange",
		f: parseread1
	},
	18: {
		n: "PtgUplus",
		f: parseread1
	},
	19: {
		n: "PtgUminus",
		f: parseread1
	},
	20: {
		n: "PtgPercent",
		f: parseread1
	},
	21: {
		n: "PtgParen",
		f: parseread1
	},
	22: {
		n: "PtgMissArg",
		f: parseread1
	},
	23: {
		n: "PtgStr",
		f: parse_PtgStr
	},
	26: {
		n: "PtgSheet",
		f: parse_PtgSheet
	},
	27: {
		n: "PtgEndSheet",
		f: parse_PtgEndSheet
	},
	28: {
		n: "PtgErr",
		f: parse_PtgErr
	},
	29: {
		n: "PtgBool",
		f: parse_PtgBool
	},
	30: {
		n: "PtgInt",
		f: parse_PtgInt
	},
	31: {
		n: "PtgNum",
		f: parse_PtgNum
	},
	32: {
		n: "PtgArray",
		f: parse_PtgArray
	},
	33: {
		n: "PtgFunc",
		f: parse_PtgFunc
	},
	34: {
		n: "PtgFuncVar",
		f: parse_PtgFuncVar
	},
	35: {
		n: "PtgName",
		f: parse_PtgName
	},
	36: {
		n: "PtgRef",
		f: parse_PtgRef
	},
	37: {
		n: "PtgArea",
		f: parse_PtgArea
	},
	38: {
		n: "PtgMemArea",
		f: parse_PtgMemArea
	},
	39: {
		n: "PtgMemErr",
		f: parse_PtgMemErr
	},
	40: {
		n: "PtgMemNoMem",
		f: parse_PtgMemNoMem
	},
	41: {
		n: "PtgMemFunc",
		f: parse_PtgMemFunc
	},
	42: {
		n: "PtgRefErr",
		f: parse_PtgRefErr
	},
	43: {
		n: "PtgAreaErr",
		f: parse_PtgAreaErr
	},
	44: {
		n: "PtgRefN",
		f: parse_PtgRefN
	},
	45: {
		n: "PtgAreaN",
		f: parse_PtgAreaN
	},
	46: {
		n: "PtgMemAreaN",
		f: parse_PtgMemAreaN
	},
	47: {
		n: "PtgMemNoMemN",
		f: parse_PtgMemNoMemN
	},
	57: {
		n: "PtgNameX",
		f: parse_PtgNameX
	},
	58: {
		n: "PtgRef3d",
		f: parse_PtgRef3d
	},
	59: {
		n: "PtgArea3d",
		f: parse_PtgArea3d
	},
	60: {
		n: "PtgRefErr3d",
		f: parse_PtgRefErr3d
	},
	61: {
		n: "PtgAreaErr3d",
		f: parse_PtgAreaErr3d
	},
	255: {}
};
var PtgDupes = {
	64: 32,
	96: 32,
	65: 33,
	97: 33,
	66: 34,
	98: 34,
	67: 35,
	99: 35,
	68: 36,
	100: 36,
	69: 37,
	101: 37,
	70: 38,
	102: 38,
	71: 39,
	103: 39,
	72: 40,
	104: 40,
	73: 41,
	105: 41,
	74: 42,
	106: 42,
	75: 43,
	107: 43,
	76: 44,
	108: 44,
	77: 45,
	109: 45,
	78: 46,
	110: 46,
	79: 47,
	111: 47,
	88: 34,
	120: 34,
	89: 57,
	121: 57,
	90: 58,
	122: 58,
	91: 59,
	123: 59,
	92: 60,
	124: 60,
	93: 61,
	125: 61
};
var Ptg18 = {
	1: {
		n: "PtgElfLel",
		f: parse_PtgElfLel
	},
	2: {
		n: "PtgElfRw",
		f: parse_PtgElfRw
	},
	3: {
		n: "PtgElfCol",
		f: parse_PtgElfCol
	},
	6: {
		n: "PtgElfRwV",
		f: parse_PtgElfRwV
	},
	7: {
		n: "PtgElfColV",
		f: parse_PtgElfColV
	},
	10: {
		n: "PtgElfRadical",
		f: parse_PtgElfRadical
	},
	11: {
		n: "PtgElfRadicalS",
		f: parse_PtgElfRadicalS
	},
	13: {
		n: "PtgElfColS",
		f: parse_PtgElfColS
	},
	15: {
		n: "PtgElfColSV",
		f: parse_PtgElfColSV
	},
	16: {
		n: "PtgElfRadicalLel",
		f: parse_PtgElfRadicalLel
	},
	25: {
		n: "PtgList",
		f: parse_PtgList
	},
	29: {
		n: "PtgSxName",
		f: parse_PtgSxName
	},
	255: {}
};
var Ptg19 = {
	0: {
		n: "PtgAttrNoop",
		f: parse_PtgAttrNoop
	},
	1: {
		n: "PtgAttrSemi",
		f: parse_PtgAttrSemi
	},
	2: {
		n: "PtgAttrIf",
		f: parse_PtgAttrIf
	},
	4: {
		n: "PtgAttrChoose",
		f: parse_PtgAttrChoose
	},
	8: {
		n: "PtgAttrGoto",
		f: parse_PtgAttrGoto
	},
	16: {
		n: "PtgAttrSum",
		f: parse_PtgAttrSum
	},
	32: {
		n: "PtgAttrBaxcel",
		f: parse_PtgAttrBaxcel
	},
	33: {
		n: "PtgAttrBaxcel",
		f: parse_PtgAttrBaxcel
	},
	64: {
		n: "PtgAttrSpace",
		f: parse_PtgAttrSpace
	},
	65: {
		n: "PtgAttrSpaceSemi",
		f: parse_PtgAttrSpaceSemi
	},
	128: {
		n: "PtgAttrIfError",
		f: parse_PtgAttrIfError
	},
	255: {}
};
function parse_RgbExtra(blob, length, rgce, opts) {
	if (opts.biff < 8) return parsenoop(blob, length);
	var target = blob.l + length;
	var o = [];
	for (var i = 0; i !== rgce.length; ++i) switch (rgce[i][0]) {
		case "PtgArray":
			rgce[i][1] = parse_PtgExtraArray(blob, 0, opts);
			o.push(rgce[i][1]);
			break;
		case "PtgMemArea":
			rgce[i][2] = parse_PtgExtraMem(blob, rgce[i][1], opts);
			o.push(rgce[i][2]);
			break;
		case "PtgExp":
			if (opts && opts.biff == 12) {
				rgce[i][1][1] = blob.read_shift(4);
				o.push(rgce[i][1]);
			}
			break;
		case "PtgList":
		case "PtgElfRadicalS":
		case "PtgElfColS":
		case "PtgElfColSV": throw "Unsupported " + rgce[i][0];
	}
	length = target - blob.l;
	if (length !== 0) o.push(parsenoop(blob, length));
	return o;
}
function parse_Rgce(blob, length, opts) {
	var target = blob.l + length;
	var R, id, ptgs = [];
	while (target != blob.l) {
		length = target - blob.l;
		id = blob[blob.l];
		R = PtgTypes[id] || PtgTypes[PtgDupes[id]];
		if (id === 24 || id === 25) R = (id === 24 ? Ptg18 : Ptg19)[blob[blob.l + 1]];
		if (!R || !R.f) parsenoop(blob, length);
		else ptgs.push([R.n, R.f(blob, length, opts)]);
	}
	return ptgs;
}
function stringify_array(f) {
	var o = [];
	for (var i = 0; i < f.length; ++i) {
		var x = f[i], r = [];
		for (var j = 0; j < x.length; ++j) {
			var y = x[j];
			if (y) switch (y[0]) {
				case 2:
					r.push("\"" + y[1].replace(/"/g, "\"\"") + "\"");
					break;
				default: r.push(y[1]);
			}
			else r.push("");
		}
		o.push(r.join(","));
	}
	return o.join(";");
}
var PtgBinOp = {
	PtgAdd: "+",
	PtgConcat: "&",
	PtgDiv: "/",
	PtgEq: "=",
	PtgGe: ">=",
	PtgGt: ">",
	PtgLe: "<=",
	PtgLt: "<",
	PtgMul: "*",
	PtgNe: "<>",
	PtgPower: "^",
	PtgSub: "-"
};
function formula_quote_sheet_name(sname, opts) {
	if (!sname && !(opts && opts.biff <= 5 && opts.biff >= 2)) throw new Error("empty sheet name");
	if (/[^\w\u4E00-\u9FFF\u3040-\u30FF]/.test(sname)) return "'" + sname + "'";
	return sname;
}
function get_ixti_raw(supbooks, ixti, opts) {
	if (!supbooks) return "SH33TJSERR0";
	if (opts.biff > 8 && (!supbooks.XTI || !supbooks.XTI[ixti])) return supbooks.SheetNames[ixti];
	if (!supbooks.XTI) return "SH33TJSERR6";
	var XTI = supbooks.XTI[ixti];
	if (opts.biff < 8) {
		if (ixti > 1e4) ixti -= 65536;
		if (ixti < 0) ixti = -ixti;
		return ixti == 0 ? "" : supbooks.XTI[ixti - 1];
	}
	if (!XTI) return "SH33TJSERR1";
	var o = "";
	if (opts.biff > 8) switch (supbooks[XTI[0]][0]) {
		case 357:
			o = XTI[1] == -1 ? "#REF" : supbooks.SheetNames[XTI[1]];
			return XTI[1] == XTI[2] ? o : o + ":" + supbooks.SheetNames[XTI[2]];
		case 358:
			if (opts.SID != null) return supbooks.SheetNames[opts.SID];
			return "SH33TJSSAME" + supbooks[XTI[0]][0];
		default: return "SH33TJSSRC" + supbooks[XTI[0]][0];
	}
	switch (supbooks[XTI[0]][0][0]) {
		case 1025:
			o = XTI[1] == -1 ? "#REF" : supbooks.SheetNames[XTI[1]] || "SH33TJSERR3";
			return XTI[1] == XTI[2] ? o : o + ":" + supbooks.SheetNames[XTI[2]];
		case 14849: return supbooks[XTI[0]].slice(1).map(function(name) {
			return name.Name;
		}).join(";;");
		default:
			if (!supbooks[XTI[0]][0][3]) return "SH33TJSERR2";
			o = XTI[1] == -1 ? "#REF" : supbooks[XTI[0]][0][3][XTI[1]] || "SH33TJSERR4";
			return XTI[1] == XTI[2] ? o : o + ":" + supbooks[XTI[0]][0][3][XTI[2]];
	}
}
function get_ixti(supbooks, ixti, opts) {
	var ixtiraw = get_ixti_raw(supbooks, ixti, opts);
	return ixtiraw == "#REF" ? ixtiraw : formula_quote_sheet_name(ixtiraw, opts);
}
function stringify_formula(formula, range, cell, supbooks, opts) {
	var biff = opts && opts.biff || 8;
	var _range = {
		s: {
			c: 0,
			r: 0
		},
		e: {
			c: 0,
			r: 0
		}
	};
	var stack = [], e1, e2, c, ixti = 0, nameidx = 0, r, sname = "";
	if (!formula[0] || !formula[0][0]) return "";
	var last_sp = -1, sp = "";
	for (var ff = 0, fflen = formula[0].length; ff < fflen; ++ff) {
		var f = formula[0][ff];
		switch (f[0]) {
			case "PtgUminus":
				stack.push("-" + stack.pop());
				break;
			case "PtgUplus":
				stack.push("+" + stack.pop());
				break;
			case "PtgPercent":
				stack.push(stack.pop() + "%");
				break;
			case "PtgAdd":
			case "PtgConcat":
			case "PtgDiv":
			case "PtgEq":
			case "PtgGe":
			case "PtgGt":
			case "PtgLe":
			case "PtgLt":
			case "PtgMul":
			case "PtgNe":
			case "PtgPower":
			case "PtgSub":
				e1 = stack.pop();
				e2 = stack.pop();
				if (last_sp >= 0) {
					switch (formula[0][last_sp][1][0]) {
						case 0:
							sp = fill(" ", formula[0][last_sp][1][1]);
							break;
						case 1:
							sp = fill("\r", formula[0][last_sp][1][1]);
							break;
						default:
							sp = "";
							if (opts.WTF) throw new Error("Unexpected PtgAttrSpaceType " + formula[0][last_sp][1][0]);
					}
					e2 = e2 + sp;
					last_sp = -1;
				}
				stack.push(e2 + PtgBinOp[f[0]] + e1);
				break;
			case "PtgIsect":
				e1 = stack.pop();
				e2 = stack.pop();
				stack.push(e2 + " " + e1);
				break;
			case "PtgUnion":
				e1 = stack.pop();
				e2 = stack.pop();
				stack.push(e2 + "," + e1);
				break;
			case "PtgRange":
				e1 = stack.pop();
				e2 = stack.pop();
				stack.push(e2 + ":" + e1);
				break;
			case "PtgAttrChoose": break;
			case "PtgAttrGoto": break;
			case "PtgAttrIf": break;
			case "PtgAttrIfError": break;
			case "PtgRef":
				c = shift_cell_xls(f[1][1], _range, opts);
				stack.push(encode_cell_xls(c, biff));
				break;
			case "PtgRefN":
				c = cell ? shift_cell_xls(f[1][1], cell, opts) : f[1][1];
				stack.push(encode_cell_xls(c, biff));
				break;
			case "PtgRef3d":
				ixti = f[1][1];
				c = shift_cell_xls(f[1][2], _range, opts);
				sname = get_ixti(supbooks, ixti, opts);
				stack.push(sname + "!" + encode_cell_xls(c, biff));
				break;
			case "PtgFunc":
			case "PtgFuncVar":
				var argc = f[1][0], func = f[1][1];
				if (!argc) argc = 0;
				argc &= 127;
				var args = argc == 0 ? [] : stack.slice(-argc);
				stack.length -= argc;
				if (func === "User") func = args.shift();
				stack.push(func + "(" + args.join(",") + ")");
				break;
			case "PtgBool":
				stack.push(f[1] ? "TRUE" : "FALSE");
				break;
			case "PtgInt":
				stack.push(f[1]);
				break;
			case "PtgNum":
				stack.push(String(f[1]));
				break;
			case "PtgStr":
				stack.push("\"" + f[1].replace(/"/g, "\"\"") + "\"");
				break;
			case "PtgErr":
				stack.push(f[1]);
				break;
			case "PtgAreaN":
				r = shift_range_xls(f[1][1], cell ? { s: cell } : _range, opts);
				stack.push(encode_range_xls(r, opts));
				break;
			case "PtgArea":
				r = shift_range_xls(f[1][1], _range, opts);
				stack.push(encode_range_xls(r, opts));
				break;
			case "PtgArea3d":
				ixti = f[1][1];
				r = f[1][2];
				sname = get_ixti(supbooks, ixti, opts);
				stack.push(sname + "!" + encode_range_xls(r, opts));
				break;
			case "PtgAttrSum":
				stack.push("SUM(" + stack.pop() + ")");
				break;
			case "PtgAttrBaxcel":
			case "PtgAttrSemi": break;
			case "PtgName":
				nameidx = f[1][2];
				var lbl = (supbooks.names || [])[nameidx - 1] || (supbooks[0] || [])[nameidx];
				var name = lbl ? lbl.Name : "SH33TJSNAME" + String(nameidx);
				if (name && name.slice(0, 6) == "_xlfn." && !opts.xlfn) name = name.slice(6);
				stack.push(name);
				break;
			case "PtgNameX":
				var bookidx = f[1][1];
				nameidx = f[1][2];
				var externbook;
				if (opts.biff <= 5) {
					if (bookidx < 0) bookidx = -bookidx;
					if (supbooks[bookidx]) externbook = supbooks[bookidx][nameidx];
				} else {
					var o = "";
					if (((supbooks[bookidx] || [])[0] || [])[0] == 14849) {} else if (((supbooks[bookidx] || [])[0] || [])[0] == 1025) {
						if (supbooks[bookidx][nameidx] && supbooks[bookidx][nameidx].itab > 0) o = supbooks.SheetNames[supbooks[bookidx][nameidx].itab - 1] + "!";
					} else o = supbooks.SheetNames[nameidx - 1] + "!";
					if (supbooks[bookidx] && supbooks[bookidx][nameidx]) o += supbooks[bookidx][nameidx].Name;
					else if (supbooks[0] && supbooks[0][nameidx]) o += supbooks[0][nameidx].Name;
					else {
						var ixtidata = (get_ixti_raw(supbooks, bookidx, opts) || "").split(";;");
						if (ixtidata[nameidx - 1]) o = ixtidata[nameidx - 1];
						else o += "SH33TJSERRX";
					}
					stack.push(o);
					break;
				}
				if (!externbook) externbook = { Name: "SH33TJSERRY" };
				stack.push(externbook.Name);
				break;
			case "PtgParen":
				var lp = "(", rp = ")";
				if (last_sp >= 0) {
					sp = "";
					switch (formula[0][last_sp][1][0]) {
						case 2:
							lp = fill(" ", formula[0][last_sp][1][1]) + lp;
							break;
						case 3:
							lp = fill("\r", formula[0][last_sp][1][1]) + lp;
							break;
						case 4:
							rp = fill(" ", formula[0][last_sp][1][1]) + rp;
							break;
						case 5:
							rp = fill("\r", formula[0][last_sp][1][1]) + rp;
							break;
						default: if (opts.WTF) throw new Error("Unexpected PtgAttrSpaceType " + formula[0][last_sp][1][0]);
					}
					last_sp = -1;
				}
				stack.push(lp + stack.pop() + rp);
				break;
			case "PtgRefErr":
				stack.push("#REF!");
				break;
			case "PtgRefErr3d":
				stack.push("#REF!");
				break;
			case "PtgExp":
				c = {
					c: f[1][1],
					r: f[1][0]
				};
				var q = {
					c: cell.c,
					r: cell.r
				};
				if (supbooks.sharedf[encode_cell(c)]) {
					var parsedf = supbooks.sharedf[encode_cell(c)];
					stack.push(stringify_formula(parsedf, _range, q, supbooks, opts));
				} else {
					var fnd = false;
					for (e1 = 0; e1 != supbooks.arrayf.length; ++e1) {
						e2 = supbooks.arrayf[e1];
						if (c.c < e2[0].s.c || c.c > e2[0].e.c) continue;
						if (c.r < e2[0].s.r || c.r > e2[0].e.r) continue;
						stack.push(stringify_formula(e2[1], _range, q, supbooks, opts));
						fnd = true;
						break;
					}
					if (!fnd) stack.push(f[1]);
				}
				break;
			case "PtgArray":
				stack.push("{" + stringify_array(f[1]) + "}");
				break;
			case "PtgMemArea": break;
			case "PtgAttrSpace":
			case "PtgAttrSpaceSemi":
				last_sp = ff;
				break;
			case "PtgTbl": break;
			case "PtgMemErr": break;
			case "PtgMissArg":
				stack.push("");
				break;
			case "PtgAreaErr":
				stack.push("#REF!");
				break;
			case "PtgAreaErr3d":
				stack.push("#REF!");
				break;
			case "PtgList":
				stack.push("Table" + f[1].idx + "[#" + f[1].rt + "]");
				break;
			case "PtgMemAreaN":
			case "PtgMemNoMemN":
			case "PtgAttrNoop":
			case "PtgSheet":
			case "PtgEndSheet": break;
			case "PtgMemFunc": break;
			case "PtgMemNoMem": break;
			case "PtgElfCol":
			case "PtgElfColS":
			case "PtgElfColSV":
			case "PtgElfColV":
			case "PtgElfLel":
			case "PtgElfRadical":
			case "PtgElfRadicalLel":
			case "PtgElfRadicalS":
			case "PtgElfRw":
			case "PtgElfRwV": throw new Error("Unsupported ELFs");
			case "PtgSxName": throw new Error("Unrecognized Formula Token: " + String(f));
			default: throw new Error("Unrecognized Formula Token: " + String(f));
		}
		var PtgNonDisp = [
			"PtgAttrSpace",
			"PtgAttrSpaceSemi",
			"PtgAttrGoto"
		];
		if (opts.biff != 3) {
			if (last_sp >= 0 && PtgNonDisp.indexOf(formula[0][ff][0]) == -1) {
				f = formula[0][last_sp];
				var _left = true;
				switch (f[1][0]) {
					case 4: _left = false;
					case 0:
						sp = fill(" ", f[1][1]);
						break;
					case 5: _left = false;
					case 1:
						sp = fill("\r", f[1][1]);
						break;
					default:
						sp = "";
						if (opts.WTF) throw new Error("Unexpected PtgAttrSpaceType " + f[1][0]);
				}
				stack.push((_left ? sp : "") + stack.pop() + (_left ? "" : sp));
				last_sp = -1;
			}
		}
	}
	if (stack.length > 1 && opts.WTF) throw new Error("bad formula stack");
	return stack[0];
}
function parse_ArrayParsedFormula(blob, length, opts) {
	var target = blob.l + length, len = opts.biff == 2 ? 1 : 2;
	var rgcb, cce = blob.read_shift(len);
	if (cce == 65535) return [[], parsenoop(blob, length - 2)];
	var rgce = parse_Rgce(blob, cce, opts);
	if (length !== cce + len) rgcb = parse_RgbExtra(blob, length - cce - len, rgce, opts);
	blob.l = target;
	return [rgce, rgcb];
}
function parse_XLSCellParsedFormula(blob, length, opts) {
	var target = blob.l + length, len = opts.biff == 2 ? 1 : 2;
	var rgcb, cce = blob.read_shift(len);
	if (cce == 65535) return [[], parsenoop(blob, length - 2)];
	var rgce = parse_Rgce(blob, cce, opts);
	if (length !== cce + len) rgcb = parse_RgbExtra(blob, length - cce - len, rgce, opts);
	blob.l = target;
	return [rgce, rgcb];
}
function parse_NameParsedFormula(blob, length, opts, cce) {
	var target = blob.l + length;
	var rgce = parse_Rgce(blob, cce, opts);
	var rgcb;
	if (target !== blob.l) rgcb = parse_RgbExtra(blob, target - blob.l, rgce, opts);
	return [rgce, rgcb];
}
function parse_SharedParsedFormula(blob, length, opts) {
	var target = blob.l + length;
	var rgcb, cce = blob.read_shift(2);
	var rgce = parse_Rgce(blob, cce, opts);
	if (cce == 65535) return [[], parsenoop(blob, length - 2)];
	if (length !== cce + 2) rgcb = parse_RgbExtra(blob, target - cce - 2, rgce, opts);
	return [rgce, rgcb];
}
function parse_FormulaValue(blob) {
	var b;
	if (__readUInt16LE(blob, blob.l + 6) !== 65535) return [parse_Xnum(blob), "n"];
	switch (blob[blob.l]) {
		case 0:
			blob.l += 8;
			return ["String", "s"];
		case 1:
			b = blob[blob.l + 2] === 1;
			blob.l += 8;
			return [b, "b"];
		case 2:
			b = blob[blob.l + 2];
			blob.l += 8;
			return [b, "e"];
		case 3:
			blob.l += 8;
			return ["", "s"];
	}
	return [];
}
function parse_Formula(blob, length, opts) {
	var end = blob.l + length;
	var cell = parse_XLSCell(blob, 6);
	if (opts.biff == 2) ++blob.l;
	var val = parse_FormulaValue(blob, 8);
	var flags = blob.read_shift(1);
	if (opts.biff != 2) {
		blob.read_shift(1);
		if (opts.biff >= 5) blob.read_shift(4);
	}
	var cbf = parse_XLSCellParsedFormula(blob, end - blob.l, opts);
	return {
		cell,
		val: val[0],
		formula: cbf,
		shared: flags >> 3 & 1,
		tt: val[1]
	};
}
function parse_XLSBParsedFormula(data, length, opts) {
	var rgce = parse_Rgce(data, data.read_shift(4), opts);
	var cb = data.read_shift(4);
	return [rgce, cb > 0 ? parse_RgbExtra(data, cb, rgce, opts) : null];
}
var parse_XLSBArrayParsedFormula = parse_XLSBParsedFormula;
var parse_XLSBCellParsedFormula = parse_XLSBParsedFormula;
var parse_XLSBNameParsedFormula = parse_XLSBParsedFormula;
var parse_XLSBSharedParsedFormula = parse_XLSBParsedFormula;
var Cetab = {
	0: "BEEP",
	1: "OPEN",
	2: "OPEN.LINKS",
	3: "CLOSE.ALL",
	4: "SAVE",
	5: "SAVE.AS",
	6: "FILE.DELETE",
	7: "PAGE.SETUP",
	8: "PRINT",
	9: "PRINTER.SETUP",
	10: "QUIT",
	11: "NEW.WINDOW",
	12: "ARRANGE.ALL",
	13: "WINDOW.SIZE",
	14: "WINDOW.MOVE",
	15: "FULL",
	16: "CLOSE",
	17: "RUN",
	22: "SET.PRINT.AREA",
	23: "SET.PRINT.TITLES",
	24: "SET.PAGE.BREAK",
	25: "REMOVE.PAGE.BREAK",
	26: "FONT",
	27: "DISPLAY",
	28: "PROTECT.DOCUMENT",
	29: "PRECISION",
	30: "A1.R1C1",
	31: "CALCULATE.NOW",
	32: "CALCULATION",
	34: "DATA.FIND",
	35: "EXTRACT",
	36: "DATA.DELETE",
	37: "SET.DATABASE",
	38: "SET.CRITERIA",
	39: "SORT",
	40: "DATA.SERIES",
	41: "TABLE",
	42: "FORMAT.NUMBER",
	43: "ALIGNMENT",
	44: "STYLE",
	45: "BORDER",
	46: "CELL.PROTECTION",
	47: "COLUMN.WIDTH",
	48: "UNDO",
	49: "CUT",
	50: "COPY",
	51: "PASTE",
	52: "CLEAR",
	53: "PASTE.SPECIAL",
	54: "EDIT.DELETE",
	55: "INSERT",
	56: "FILL.RIGHT",
	57: "FILL.DOWN",
	61: "DEFINE.NAME",
	62: "CREATE.NAMES",
	63: "FORMULA.GOTO",
	64: "FORMULA.FIND",
	65: "SELECT.LAST.CELL",
	66: "SHOW.ACTIVE.CELL",
	67: "GALLERY.AREA",
	68: "GALLERY.BAR",
	69: "GALLERY.COLUMN",
	70: "GALLERY.LINE",
	71: "GALLERY.PIE",
	72: "GALLERY.SCATTER",
	73: "COMBINATION",
	74: "PREFERRED",
	75: "ADD.OVERLAY",
	76: "GRIDLINES",
	77: "SET.PREFERRED",
	78: "AXES",
	79: "LEGEND",
	80: "ATTACH.TEXT",
	81: "ADD.ARROW",
	82: "SELECT.CHART",
	83: "SELECT.PLOT.AREA",
	84: "PATTERNS",
	85: "MAIN.CHART",
	86: "OVERLAY",
	87: "SCALE",
	88: "FORMAT.LEGEND",
	89: "FORMAT.TEXT",
	90: "EDIT.REPEAT",
	91: "PARSE",
	92: "JUSTIFY",
	93: "HIDE",
	94: "UNHIDE",
	95: "WORKSPACE",
	96: "FORMULA",
	97: "FORMULA.FILL",
	98: "FORMULA.ARRAY",
	99: "DATA.FIND.NEXT",
	100: "DATA.FIND.PREV",
	101: "FORMULA.FIND.NEXT",
	102: "FORMULA.FIND.PREV",
	103: "ACTIVATE",
	104: "ACTIVATE.NEXT",
	105: "ACTIVATE.PREV",
	106: "UNLOCKED.NEXT",
	107: "UNLOCKED.PREV",
	108: "COPY.PICTURE",
	109: "SELECT",
	110: "DELETE.NAME",
	111: "DELETE.FORMAT",
	112: "VLINE",
	113: "HLINE",
	114: "VPAGE",
	115: "HPAGE",
	116: "VSCROLL",
	117: "HSCROLL",
	118: "ALERT",
	119: "NEW",
	120: "CANCEL.COPY",
	121: "SHOW.CLIPBOARD",
	122: "MESSAGE",
	124: "PASTE.LINK",
	125: "APP.ACTIVATE",
	126: "DELETE.ARROW",
	127: "ROW.HEIGHT",
	128: "FORMAT.MOVE",
	129: "FORMAT.SIZE",
	130: "FORMULA.REPLACE",
	131: "SEND.KEYS",
	132: "SELECT.SPECIAL",
	133: "APPLY.NAMES",
	134: "REPLACE.FONT",
	135: "FREEZE.PANES",
	136: "SHOW.INFO",
	137: "SPLIT",
	138: "ON.WINDOW",
	139: "ON.DATA",
	140: "DISABLE.INPUT",
	142: "OUTLINE",
	143: "LIST.NAMES",
	144: "FILE.CLOSE",
	145: "SAVE.WORKBOOK",
	146: "DATA.FORM",
	147: "COPY.CHART",
	148: "ON.TIME",
	149: "WAIT",
	150: "FORMAT.FONT",
	151: "FILL.UP",
	152: "FILL.LEFT",
	153: "DELETE.OVERLAY",
	155: "SHORT.MENUS",
	159: "SET.UPDATE.STATUS",
	161: "COLOR.PALETTE",
	162: "DELETE.STYLE",
	163: "WINDOW.RESTORE",
	164: "WINDOW.MAXIMIZE",
	166: "CHANGE.LINK",
	167: "CALCULATE.DOCUMENT",
	168: "ON.KEY",
	169: "APP.RESTORE",
	170: "APP.MOVE",
	171: "APP.SIZE",
	172: "APP.MINIMIZE",
	173: "APP.MAXIMIZE",
	174: "BRING.TO.FRONT",
	175: "SEND.TO.BACK",
	185: "MAIN.CHART.TYPE",
	186: "OVERLAY.CHART.TYPE",
	187: "SELECT.END",
	188: "OPEN.MAIL",
	189: "SEND.MAIL",
	190: "STANDARD.FONT",
	191: "CONSOLIDATE",
	192: "SORT.SPECIAL",
	193: "GALLERY.3D.AREA",
	194: "GALLERY.3D.COLUMN",
	195: "GALLERY.3D.LINE",
	196: "GALLERY.3D.PIE",
	197: "VIEW.3D",
	198: "GOAL.SEEK",
	199: "WORKGROUP",
	200: "FILL.GROUP",
	201: "UPDATE.LINK",
	202: "PROMOTE",
	203: "DEMOTE",
	204: "SHOW.DETAIL",
	206: "UNGROUP",
	207: "OBJECT.PROPERTIES",
	208: "SAVE.NEW.OBJECT",
	209: "SHARE",
	210: "SHARE.NAME",
	211: "DUPLICATE",
	212: "APPLY.STYLE",
	213: "ASSIGN.TO.OBJECT",
	214: "OBJECT.PROTECTION",
	215: "HIDE.OBJECT",
	216: "SET.EXTRACT",
	217: "CREATE.PUBLISHER",
	218: "SUBSCRIBE.TO",
	219: "ATTRIBUTES",
	220: "SHOW.TOOLBAR",
	222: "PRINT.PREVIEW",
	223: "EDIT.COLOR",
	224: "SHOW.LEVELS",
	225: "FORMAT.MAIN",
	226: "FORMAT.OVERLAY",
	227: "ON.RECALC",
	228: "EDIT.SERIES",
	229: "DEFINE.STYLE",
	240: "LINE.PRINT",
	243: "ENTER.DATA",
	249: "GALLERY.RADAR",
	250: "MERGE.STYLES",
	251: "EDITION.OPTIONS",
	252: "PASTE.PICTURE",
	253: "PASTE.PICTURE.LINK",
	254: "SPELLING",
	256: "ZOOM",
	259: "INSERT.OBJECT",
	260: "WINDOW.MINIMIZE",
	265: "SOUND.NOTE",
	266: "SOUND.PLAY",
	267: "FORMAT.SHAPE",
	268: "EXTEND.POLYGON",
	269: "FORMAT.AUTO",
	272: "GALLERY.3D.BAR",
	273: "GALLERY.3D.SURFACE",
	274: "FILL.AUTO",
	276: "CUSTOMIZE.TOOLBAR",
	277: "ADD.TOOL",
	278: "EDIT.OBJECT",
	279: "ON.DOUBLECLICK",
	280: "ON.ENTRY",
	281: "WORKBOOK.ADD",
	282: "WORKBOOK.MOVE",
	283: "WORKBOOK.COPY",
	284: "WORKBOOK.OPTIONS",
	285: "SAVE.WORKSPACE",
	288: "CHART.WIZARD",
	289: "DELETE.TOOL",
	290: "MOVE.TOOL",
	291: "WORKBOOK.SELECT",
	292: "WORKBOOK.ACTIVATE",
	293: "ASSIGN.TO.TOOL",
	295: "COPY.TOOL",
	296: "RESET.TOOL",
	297: "CONSTRAIN.NUMERIC",
	298: "PASTE.TOOL",
	302: "WORKBOOK.NEW",
	305: "SCENARIO.CELLS",
	306: "SCENARIO.DELETE",
	307: "SCENARIO.ADD",
	308: "SCENARIO.EDIT",
	309: "SCENARIO.SHOW",
	310: "SCENARIO.SHOW.NEXT",
	311: "SCENARIO.SUMMARY",
	312: "PIVOT.TABLE.WIZARD",
	313: "PIVOT.FIELD.PROPERTIES",
	314: "PIVOT.FIELD",
	315: "PIVOT.ITEM",
	316: "PIVOT.ADD.FIELDS",
	318: "OPTIONS.CALCULATION",
	319: "OPTIONS.EDIT",
	320: "OPTIONS.VIEW",
	321: "ADDIN.MANAGER",
	322: "MENU.EDITOR",
	323: "ATTACH.TOOLBARS",
	324: "VBAActivate",
	325: "OPTIONS.CHART",
	328: "VBA.INSERT.FILE",
	330: "VBA.PROCEDURE.DEFINITION",
	336: "ROUTING.SLIP",
	338: "ROUTE.DOCUMENT",
	339: "MAIL.LOGON",
	342: "INSERT.PICTURE",
	343: "EDIT.TOOL",
	344: "GALLERY.DOUGHNUT",
	350: "CHART.TREND",
	352: "PIVOT.ITEM.PROPERTIES",
	354: "WORKBOOK.INSERT",
	355: "OPTIONS.TRANSITION",
	356: "OPTIONS.GENERAL",
	370: "FILTER.ADVANCED",
	373: "MAIL.ADD.MAILER",
	374: "MAIL.DELETE.MAILER",
	375: "MAIL.REPLY",
	376: "MAIL.REPLY.ALL",
	377: "MAIL.FORWARD",
	378: "MAIL.NEXT.LETTER",
	379: "DATA.LABEL",
	380: "INSERT.TITLE",
	381: "FONT.PROPERTIES",
	382: "MACRO.OPTIONS",
	383: "WORKBOOK.HIDE",
	384: "WORKBOOK.UNHIDE",
	385: "WORKBOOK.DELETE",
	386: "WORKBOOK.NAME",
	388: "GALLERY.CUSTOM",
	390: "ADD.CHART.AUTOFORMAT",
	391: "DELETE.CHART.AUTOFORMAT",
	392: "CHART.ADD.DATA",
	393: "AUTO.OUTLINE",
	394: "TAB.ORDER",
	395: "SHOW.DIALOG",
	396: "SELECT.ALL",
	397: "UNGROUP.SHEETS",
	398: "SUBTOTAL.CREATE",
	399: "SUBTOTAL.REMOVE",
	400: "RENAME.OBJECT",
	412: "WORKBOOK.SCROLL",
	413: "WORKBOOK.NEXT",
	414: "WORKBOOK.PREV",
	415: "WORKBOOK.TAB.SPLIT",
	416: "FULL.SCREEN",
	417: "WORKBOOK.PROTECT",
	420: "SCROLLBAR.PROPERTIES",
	421: "PIVOT.SHOW.PAGES",
	422: "TEXT.TO.COLUMNS",
	423: "FORMAT.CHARTTYPE",
	424: "LINK.FORMAT",
	425: "TRACER.DISPLAY",
	430: "TRACER.NAVIGATE",
	431: "TRACER.CLEAR",
	432: "TRACER.ERROR",
	433: "PIVOT.FIELD.GROUP",
	434: "PIVOT.FIELD.UNGROUP",
	435: "CHECKBOX.PROPERTIES",
	436: "LABEL.PROPERTIES",
	437: "LISTBOX.PROPERTIES",
	438: "EDITBOX.PROPERTIES",
	439: "PIVOT.REFRESH",
	440: "LINK.COMBO",
	441: "OPEN.TEXT",
	442: "HIDE.DIALOG",
	443: "SET.DIALOG.FOCUS",
	444: "ENABLE.OBJECT",
	445: "PUSHBUTTON.PROPERTIES",
	446: "SET.DIALOG.DEFAULT",
	447: "FILTER",
	448: "FILTER.SHOW.ALL",
	449: "CLEAR.OUTLINE",
	450: "FUNCTION.WIZARD",
	451: "ADD.LIST.ITEM",
	452: "SET.LIST.ITEM",
	453: "REMOVE.LIST.ITEM",
	454: "SELECT.LIST.ITEM",
	455: "SET.CONTROL.VALUE",
	456: "SAVE.COPY.AS",
	458: "OPTIONS.LISTS.ADD",
	459: "OPTIONS.LISTS.DELETE",
	460: "SERIES.AXES",
	461: "SERIES.X",
	462: "SERIES.Y",
	463: "ERRORBAR.X",
	464: "ERRORBAR.Y",
	465: "FORMAT.CHART",
	466: "SERIES.ORDER",
	467: "MAIL.LOGOFF",
	468: "CLEAR.ROUTING.SLIP",
	469: "APP.ACTIVATE.MICROSOFT",
	470: "MAIL.EDIT.MAILER",
	471: "ON.SHEET",
	472: "STANDARD.WIDTH",
	473: "SCENARIO.MERGE",
	474: "SUMMARY.INFO",
	475: "FIND.FILE",
	476: "ACTIVE.CELL.FONT",
	477: "ENABLE.TIPWIZARD",
	478: "VBA.MAKE.ADDIN",
	480: "INSERTDATATABLE",
	481: "WORKGROUP.OPTIONS",
	482: "MAIL.SEND.MAILER",
	485: "AUTOCORRECT",
	489: "POST.DOCUMENT",
	491: "PICKLIST",
	493: "VIEW.SHOW",
	494: "VIEW.DEFINE",
	495: "VIEW.DELETE",
	509: "SHEET.BACKGROUND",
	510: "INSERT.MAP.OBJECT",
	511: "OPTIONS.MENONO",
	517: "MSOCHECKS",
	518: "NORMAL",
	519: "LAYOUT",
	520: "RM.PRINT.AREA",
	521: "CLEAR.PRINT.AREA",
	522: "ADD.PRINT.AREA",
	523: "MOVE.BRK",
	545: "HIDECURR.NOTE",
	546: "HIDEALL.NOTES",
	547: "DELETE.NOTE",
	548: "TRAVERSE.NOTES",
	549: "ACTIVATE.NOTES",
	620: "PROTECT.REVISIONS",
	621: "UNPROTECT.REVISIONS",
	647: "OPTIONS.ME",
	653: "WEB.PUBLISH",
	667: "NEWWEBQUERY",
	673: "PIVOT.TABLE.CHART",
	753: "OPTIONS.SAVE",
	755: "OPTIONS.SPELL",
	808: "HIDEALL.INKANNOTS"
};
var Ftab = {
	0: "COUNT",
	1: "IF",
	2: "ISNA",
	3: "ISERROR",
	4: "SUM",
	5: "AVERAGE",
	6: "MIN",
	7: "MAX",
	8: "ROW",
	9: "COLUMN",
	10: "NA",
	11: "NPV",
	12: "STDEV",
	13: "DOLLAR",
	14: "FIXED",
	15: "SIN",
	16: "COS",
	17: "TAN",
	18: "ATAN",
	19: "PI",
	20: "SQRT",
	21: "EXP",
	22: "LN",
	23: "LOG10",
	24: "ABS",
	25: "INT",
	26: "SIGN",
	27: "ROUND",
	28: "LOOKUP",
	29: "INDEX",
	30: "REPT",
	31: "MID",
	32: "LEN",
	33: "VALUE",
	34: "TRUE",
	35: "FALSE",
	36: "AND",
	37: "OR",
	38: "NOT",
	39: "MOD",
	40: "DCOUNT",
	41: "DSUM",
	42: "DAVERAGE",
	43: "DMIN",
	44: "DMAX",
	45: "DSTDEV",
	46: "VAR",
	47: "DVAR",
	48: "TEXT",
	49: "LINEST",
	50: "TREND",
	51: "LOGEST",
	52: "GROWTH",
	53: "GOTO",
	54: "HALT",
	55: "RETURN",
	56: "PV",
	57: "FV",
	58: "NPER",
	59: "PMT",
	60: "RATE",
	61: "MIRR",
	62: "IRR",
	63: "RAND",
	64: "MATCH",
	65: "DATE",
	66: "TIME",
	67: "DAY",
	68: "MONTH",
	69: "YEAR",
	70: "WEEKDAY",
	71: "HOUR",
	72: "MINUTE",
	73: "SECOND",
	74: "NOW",
	75: "AREAS",
	76: "ROWS",
	77: "COLUMNS",
	78: "OFFSET",
	79: "ABSREF",
	80: "RELREF",
	81: "ARGUMENT",
	82: "SEARCH",
	83: "TRANSPOSE",
	84: "ERROR",
	85: "STEP",
	86: "TYPE",
	87: "ECHO",
	88: "SET.NAME",
	89: "CALLER",
	90: "DEREF",
	91: "WINDOWS",
	92: "SERIES",
	93: "DOCUMENTS",
	94: "ACTIVE.CELL",
	95: "SELECTION",
	96: "RESULT",
	97: "ATAN2",
	98: "ASIN",
	99: "ACOS",
	100: "CHOOSE",
	101: "HLOOKUP",
	102: "VLOOKUP",
	103: "LINKS",
	104: "INPUT",
	105: "ISREF",
	106: "GET.FORMULA",
	107: "GET.NAME",
	108: "SET.VALUE",
	109: "LOG",
	110: "EXEC",
	111: "CHAR",
	112: "LOWER",
	113: "UPPER",
	114: "PROPER",
	115: "LEFT",
	116: "RIGHT",
	117: "EXACT",
	118: "TRIM",
	119: "REPLACE",
	120: "SUBSTITUTE",
	121: "CODE",
	122: "NAMES",
	123: "DIRECTORY",
	124: "FIND",
	125: "CELL",
	126: "ISERR",
	127: "ISTEXT",
	128: "ISNUMBER",
	129: "ISBLANK",
	130: "T",
	131: "N",
	132: "FOPEN",
	133: "FCLOSE",
	134: "FSIZE",
	135: "FREADLN",
	136: "FREAD",
	137: "FWRITELN",
	138: "FWRITE",
	139: "FPOS",
	140: "DATEVALUE",
	141: "TIMEVALUE",
	142: "SLN",
	143: "SYD",
	144: "DDB",
	145: "GET.DEF",
	146: "REFTEXT",
	147: "TEXTREF",
	148: "INDIRECT",
	149: "REGISTER",
	150: "CALL",
	151: "ADD.BAR",
	152: "ADD.MENU",
	153: "ADD.COMMAND",
	154: "ENABLE.COMMAND",
	155: "CHECK.COMMAND",
	156: "RENAME.COMMAND",
	157: "SHOW.BAR",
	158: "DELETE.MENU",
	159: "DELETE.COMMAND",
	160: "GET.CHART.ITEM",
	161: "DIALOG.BOX",
	162: "CLEAN",
	163: "MDETERM",
	164: "MINVERSE",
	165: "MMULT",
	166: "FILES",
	167: "IPMT",
	168: "PPMT",
	169: "COUNTA",
	170: "CANCEL.KEY",
	171: "FOR",
	172: "WHILE",
	173: "BREAK",
	174: "NEXT",
	175: "INITIATE",
	176: "REQUEST",
	177: "POKE",
	178: "EXECUTE",
	179: "TERMINATE",
	180: "RESTART",
	181: "HELP",
	182: "GET.BAR",
	183: "PRODUCT",
	184: "FACT",
	185: "GET.CELL",
	186: "GET.WORKSPACE",
	187: "GET.WINDOW",
	188: "GET.DOCUMENT",
	189: "DPRODUCT",
	190: "ISNONTEXT",
	191: "GET.NOTE",
	192: "NOTE",
	193: "STDEVP",
	194: "VARP",
	195: "DSTDEVP",
	196: "DVARP",
	197: "TRUNC",
	198: "ISLOGICAL",
	199: "DCOUNTA",
	200: "DELETE.BAR",
	201: "UNREGISTER",
	204: "USDOLLAR",
	205: "FINDB",
	206: "SEARCHB",
	207: "REPLACEB",
	208: "LEFTB",
	209: "RIGHTB",
	210: "MIDB",
	211: "LENB",
	212: "ROUNDUP",
	213: "ROUNDDOWN",
	214: "ASC",
	215: "DBCS",
	216: "RANK",
	219: "ADDRESS",
	220: "DAYS360",
	221: "TODAY",
	222: "VDB",
	223: "ELSE",
	224: "ELSE.IF",
	225: "END.IF",
	226: "FOR.CELL",
	227: "MEDIAN",
	228: "SUMPRODUCT",
	229: "SINH",
	230: "COSH",
	231: "TANH",
	232: "ASINH",
	233: "ACOSH",
	234: "ATANH",
	235: "DGET",
	236: "CREATE.OBJECT",
	237: "VOLATILE",
	238: "LAST.ERROR",
	239: "CUSTOM.UNDO",
	240: "CUSTOM.REPEAT",
	241: "FORMULA.CONVERT",
	242: "GET.LINK.INFO",
	243: "TEXT.BOX",
	244: "INFO",
	245: "GROUP",
	246: "GET.OBJECT",
	247: "DB",
	248: "PAUSE",
	251: "RESUME",
	252: "FREQUENCY",
	253: "ADD.TOOLBAR",
	254: "DELETE.TOOLBAR",
	255: "User",
	256: "RESET.TOOLBAR",
	257: "EVALUATE",
	258: "GET.TOOLBAR",
	259: "GET.TOOL",
	260: "SPELLING.CHECK",
	261: "ERROR.TYPE",
	262: "APP.TITLE",
	263: "WINDOW.TITLE",
	264: "SAVE.TOOLBAR",
	265: "ENABLE.TOOL",
	266: "PRESS.TOOL",
	267: "REGISTER.ID",
	268: "GET.WORKBOOK",
	269: "AVEDEV",
	270: "BETADIST",
	271: "GAMMALN",
	272: "BETAINV",
	273: "BINOMDIST",
	274: "CHIDIST",
	275: "CHIINV",
	276: "COMBIN",
	277: "CONFIDENCE",
	278: "CRITBINOM",
	279: "EVEN",
	280: "EXPONDIST",
	281: "FDIST",
	282: "FINV",
	283: "FISHER",
	284: "FISHERINV",
	285: "FLOOR",
	286: "GAMMADIST",
	287: "GAMMAINV",
	288: "CEILING",
	289: "HYPGEOMDIST",
	290: "LOGNORMDIST",
	291: "LOGINV",
	292: "NEGBINOMDIST",
	293: "NORMDIST",
	294: "NORMSDIST",
	295: "NORMINV",
	296: "NORMSINV",
	297: "STANDARDIZE",
	298: "ODD",
	299: "PERMUT",
	300: "POISSON",
	301: "TDIST",
	302: "WEIBULL",
	303: "SUMXMY2",
	304: "SUMX2MY2",
	305: "SUMX2PY2",
	306: "CHITEST",
	307: "CORREL",
	308: "COVAR",
	309: "FORECAST",
	310: "FTEST",
	311: "INTERCEPT",
	312: "PEARSON",
	313: "RSQ",
	314: "STEYX",
	315: "SLOPE",
	316: "TTEST",
	317: "PROB",
	318: "DEVSQ",
	319: "GEOMEAN",
	320: "HARMEAN",
	321: "SUMSQ",
	322: "KURT",
	323: "SKEW",
	324: "ZTEST",
	325: "LARGE",
	326: "SMALL",
	327: "QUARTILE",
	328: "PERCENTILE",
	329: "PERCENTRANK",
	330: "MODE",
	331: "TRIMMEAN",
	332: "TINV",
	334: "MOVIE.COMMAND",
	335: "GET.MOVIE",
	336: "CONCATENATE",
	337: "POWER",
	338: "PIVOT.ADD.DATA",
	339: "GET.PIVOT.TABLE",
	340: "GET.PIVOT.FIELD",
	341: "GET.PIVOT.ITEM",
	342: "RADIANS",
	343: "DEGREES",
	344: "SUBTOTAL",
	345: "SUMIF",
	346: "COUNTIF",
	347: "COUNTBLANK",
	348: "SCENARIO.GET",
	349: "OPTIONS.LISTS.GET",
	350: "ISPMT",
	351: "DATEDIF",
	352: "DATESTRING",
	353: "NUMBERSTRING",
	354: "ROMAN",
	355: "OPEN.DIALOG",
	356: "SAVE.DIALOG",
	357: "VIEW.GET",
	358: "GETPIVOTDATA",
	359: "HYPERLINK",
	360: "PHONETIC",
	361: "AVERAGEA",
	362: "MAXA",
	363: "MINA",
	364: "STDEVPA",
	365: "VARPA",
	366: "STDEVA",
	367: "VARA",
	368: "BAHTTEXT",
	369: "THAIDAYOFWEEK",
	370: "THAIDIGIT",
	371: "THAIMONTHOFYEAR",
	372: "THAINUMSOUND",
	373: "THAINUMSTRING",
	374: "THAISTRINGLENGTH",
	375: "ISTHAIDIGIT",
	376: "ROUNDBAHTDOWN",
	377: "ROUNDBAHTUP",
	378: "THAIYEAR",
	379: "RTD",
	380: "CUBEVALUE",
	381: "CUBEMEMBER",
	382: "CUBEMEMBERPROPERTY",
	383: "CUBERANKEDMEMBER",
	384: "HEX2BIN",
	385: "HEX2DEC",
	386: "HEX2OCT",
	387: "DEC2BIN",
	388: "DEC2HEX",
	389: "DEC2OCT",
	390: "OCT2BIN",
	391: "OCT2HEX",
	392: "OCT2DEC",
	393: "BIN2DEC",
	394: "BIN2OCT",
	395: "BIN2HEX",
	396: "IMSUB",
	397: "IMDIV",
	398: "IMPOWER",
	399: "IMABS",
	400: "IMSQRT",
	401: "IMLN",
	402: "IMLOG2",
	403: "IMLOG10",
	404: "IMSIN",
	405: "IMCOS",
	406: "IMEXP",
	407: "IMARGUMENT",
	408: "IMCONJUGATE",
	409: "IMAGINARY",
	410: "IMREAL",
	411: "COMPLEX",
	412: "IMSUM",
	413: "IMPRODUCT",
	414: "SERIESSUM",
	415: "FACTDOUBLE",
	416: "SQRTPI",
	417: "QUOTIENT",
	418: "DELTA",
	419: "GESTEP",
	420: "ISEVEN",
	421: "ISODD",
	422: "MROUND",
	423: "ERF",
	424: "ERFC",
	425: "BESSELJ",
	426: "BESSELK",
	427: "BESSELY",
	428: "BESSELI",
	429: "XIRR",
	430: "XNPV",
	431: "PRICEMAT",
	432: "YIELDMAT",
	433: "INTRATE",
	434: "RECEIVED",
	435: "DISC",
	436: "PRICEDISC",
	437: "YIELDDISC",
	438: "TBILLEQ",
	439: "TBILLPRICE",
	440: "TBILLYIELD",
	441: "PRICE",
	442: "YIELD",
	443: "DOLLARDE",
	444: "DOLLARFR",
	445: "NOMINAL",
	446: "EFFECT",
	447: "CUMPRINC",
	448: "CUMIPMT",
	449: "EDATE",
	450: "EOMONTH",
	451: "YEARFRAC",
	452: "COUPDAYBS",
	453: "COUPDAYS",
	454: "COUPDAYSNC",
	455: "COUPNCD",
	456: "COUPNUM",
	457: "COUPPCD",
	458: "DURATION",
	459: "MDURATION",
	460: "ODDLPRICE",
	461: "ODDLYIELD",
	462: "ODDFPRICE",
	463: "ODDFYIELD",
	464: "RANDBETWEEN",
	465: "WEEKNUM",
	466: "AMORDEGRC",
	467: "AMORLINC",
	468: "CONVERT",
	724: "SHEETJS",
	469: "ACCRINT",
	470: "ACCRINTM",
	471: "WORKDAY",
	472: "NETWORKDAYS",
	473: "GCD",
	474: "MULTINOMIAL",
	475: "LCM",
	476: "FVSCHEDULE",
	477: "CUBEKPIMEMBER",
	478: "CUBESET",
	479: "CUBESETCOUNT",
	480: "IFERROR",
	481: "COUNTIFS",
	482: "SUMIFS",
	483: "AVERAGEIF",
	484: "AVERAGEIFS"
};
var FtabArgc = {
	2: 1,
	3: 1,
	10: 0,
	15: 1,
	16: 1,
	17: 1,
	18: 1,
	19: 0,
	20: 1,
	21: 1,
	22: 1,
	23: 1,
	24: 1,
	25: 1,
	26: 1,
	27: 2,
	30: 2,
	31: 3,
	32: 1,
	33: 1,
	34: 0,
	35: 0,
	38: 1,
	39: 2,
	40: 3,
	41: 3,
	42: 3,
	43: 3,
	44: 3,
	45: 3,
	47: 3,
	48: 2,
	53: 1,
	61: 3,
	63: 0,
	65: 3,
	66: 3,
	67: 1,
	68: 1,
	69: 1,
	70: 1,
	71: 1,
	72: 1,
	73: 1,
	74: 0,
	75: 1,
	76: 1,
	77: 1,
	79: 2,
	80: 2,
	83: 1,
	85: 0,
	86: 1,
	89: 0,
	90: 1,
	94: 0,
	95: 0,
	97: 2,
	98: 1,
	99: 1,
	101: 3,
	102: 3,
	105: 1,
	106: 1,
	108: 2,
	111: 1,
	112: 1,
	113: 1,
	114: 1,
	117: 2,
	118: 1,
	119: 4,
	121: 1,
	126: 1,
	127: 1,
	128: 1,
	129: 1,
	130: 1,
	131: 1,
	133: 1,
	134: 1,
	135: 1,
	136: 2,
	137: 2,
	138: 2,
	140: 1,
	141: 1,
	142: 3,
	143: 4,
	144: 4,
	161: 1,
	162: 1,
	163: 1,
	164: 1,
	165: 2,
	172: 1,
	175: 2,
	176: 2,
	177: 3,
	178: 2,
	179: 1,
	184: 1,
	186: 1,
	189: 3,
	190: 1,
	195: 3,
	196: 3,
	197: 1,
	198: 1,
	199: 3,
	201: 1,
	207: 4,
	210: 3,
	211: 1,
	212: 2,
	213: 2,
	214: 1,
	215: 1,
	225: 0,
	229: 1,
	230: 1,
	231: 1,
	232: 1,
	233: 1,
	234: 1,
	235: 3,
	244: 1,
	247: 4,
	252: 2,
	257: 1,
	261: 1,
	271: 1,
	273: 4,
	274: 2,
	275: 2,
	276: 2,
	277: 3,
	278: 3,
	279: 1,
	280: 3,
	281: 3,
	282: 3,
	283: 1,
	284: 1,
	285: 2,
	286: 4,
	287: 3,
	288: 2,
	289: 4,
	290: 3,
	291: 3,
	292: 3,
	293: 4,
	294: 1,
	295: 3,
	296: 1,
	297: 3,
	298: 1,
	299: 2,
	300: 3,
	301: 3,
	302: 4,
	303: 2,
	304: 2,
	305: 2,
	306: 2,
	307: 2,
	308: 2,
	309: 3,
	310: 2,
	311: 2,
	312: 2,
	313: 2,
	314: 2,
	315: 2,
	316: 4,
	325: 2,
	326: 2,
	327: 2,
	328: 2,
	331: 2,
	332: 2,
	337: 2,
	342: 1,
	343: 1,
	346: 2,
	347: 1,
	350: 4,
	351: 3,
	352: 1,
	353: 2,
	360: 1,
	368: 1,
	369: 1,
	370: 1,
	371: 1,
	372: 1,
	373: 1,
	374: 1,
	375: 1,
	376: 1,
	377: 1,
	378: 1,
	382: 3,
	385: 1,
	392: 1,
	393: 1,
	396: 2,
	397: 2,
	398: 2,
	399: 1,
	400: 1,
	401: 1,
	402: 1,
	403: 1,
	404: 1,
	405: 1,
	406: 1,
	407: 1,
	408: 1,
	409: 1,
	410: 1,
	414: 4,
	415: 1,
	416: 1,
	417: 2,
	420: 1,
	421: 1,
	422: 2,
	424: 1,
	425: 2,
	426: 2,
	427: 2,
	428: 2,
	430: 3,
	438: 3,
	439: 3,
	440: 3,
	443: 2,
	444: 2,
	445: 2,
	446: 2,
	447: 6,
	448: 6,
	449: 2,
	450: 2,
	464: 2,
	468: 3,
	476: 2,
	479: 1,
	480: 2,
	65535: 0
};
function ods_to_csf_formula(f) {
	if (f.slice(0, 3) == "of:") f = f.slice(3);
	if (f.charCodeAt(0) == 61) {
		f = f.slice(1);
		if (f.charCodeAt(0) == 61) f = f.slice(1);
	}
	f = f.replace(/COM\.MICROSOFT\./g, "");
	f = f.replace(/\[((?:\.[A-Z]+[0-9]+)(?::\.[A-Z]+[0-9]+)?)\]/g, function($$, $1) {
		return $1.replace(/\./g, "");
	});
	f = f.replace(/\[.(#[A-Z]*[?!])\]/g, "$1");
	return f.replace(/[;~]/g, ",").replace(/\|/g, ";");
}
function ods_to_csf_3D(r) {
	var a = r.split(":");
	return [a[0].split(".")[0], a[0].split(".")[1] + (a.length > 1 ? ":" + (a[1].split(".")[1] || a[1].split(".")[0]) : "")];
}
var strs = {};
var _ssfopts = {};
function default_margins(margins, mode) {
	if (!margins) return;
	var defs = [
		.7,
		.7,
		.75,
		.75,
		.3,
		.3
	];
	if (mode == "xlml") defs = [
		1,
		1,
		1,
		1,
		.5,
		.5
	];
	if (margins.left == null) margins.left = defs[0];
	if (margins.right == null) margins.right = defs[1];
	if (margins.top == null) margins.top = defs[2];
	if (margins.bottom == null) margins.bottom = defs[3];
	if (margins.header == null) margins.header = defs[4];
	if (margins.footer == null) margins.footer = defs[5];
}
function safe_format(p, fmtid, fillid, opts, themes, styles) {
	try {
		if (opts.cellNF) p.z = table_fmt[fmtid];
	} catch (e) {
		if (opts.WTF) throw e;
	}
	if (p.t === "z" && !opts.cellStyles) return;
	if (p.t === "d" && typeof p.v === "string") p.v = parseDate(p.v);
	if ((!opts || opts.cellText !== false) && p.t !== "z") try {
		if (table_fmt[fmtid] == null) SSF_load(SSFImplicit[fmtid] || "General", fmtid);
		if (p.t === "e") p.w = p.w || BErr[p.v];
		else if (fmtid === 0) {
			if (p.t === "n") {
				if ((p.v | 0) === p.v) p.w = p.v.toString(10);
				else p.w = SSF_general_num(p.v);
			} else if (p.t === "d") {
				var dd = datenum(p.v);
				if ((dd | 0) === dd) p.w = dd.toString(10);
				else p.w = SSF_general_num(dd);
			} else if (p.v === void 0) return "";
			else p.w = SSF_general(p.v, _ssfopts);
		} else if (p.t === "d") p.w = SSF_format(fmtid, datenum(p.v), _ssfopts);
		else p.w = SSF_format(fmtid, p.v, _ssfopts);
	} catch (e) {
		if (opts.WTF) throw e;
	}
	if (!opts.cellStyles) return;
	if (fillid != null) try {
		p.s = styles.Fills[fillid];
		if (p.s.fgColor && p.s.fgColor.theme && !p.s.fgColor.rgb) {
			p.s.fgColor.rgb = rgb_tint(themes.themeElements.clrScheme[p.s.fgColor.theme].rgb, p.s.fgColor.tint || 0);
			if (opts.WTF) p.s.fgColor.raw_rgb = themes.themeElements.clrScheme[p.s.fgColor.theme].rgb;
		}
		if (p.s.bgColor && p.s.bgColor.theme) {
			p.s.bgColor.rgb = rgb_tint(themes.themeElements.clrScheme[p.s.bgColor.theme].rgb, p.s.bgColor.tint || 0);
			if (opts.WTF) p.s.bgColor.raw_rgb = themes.themeElements.clrScheme[p.s.bgColor.theme].rgb;
		}
	} catch (e) {
		if (opts.WTF && styles.Fills) throw e;
	}
}
function parse_ws_xml_dim(ws, s) {
	var d = safe_decode_range(s);
	if (d.s.r <= d.e.r && d.s.c <= d.e.c && d.s.r >= 0 && d.s.c >= 0) ws["!ref"] = encode_range(d);
}
var mergecregex = /<(?:\w:)?mergeCell ref="[A-Z0-9:]+"\s*[\/]?>/g;
var sheetdataregex = /<(?:\w+:)?sheetData[^>]*>([\s\S]*)<\/(?:\w+:)?sheetData>/;
var hlinkregex = /<(?:\w:)?hyperlink [^>]*>/gm;
var dimregex = /"(\w*:\w*)"/;
var colregex = /<(?:\w:)?col\b[^>]*[\/]?>/g;
var afregex = /<(?:\w:)?autoFilter[^>]*([\/]|>([\s\S]*)<\/(?:\w:)?autoFilter)>/g;
var marginregex = /<(?:\w:)?pageMargins[^>]*\/>/g;
var sheetprregex = /<(?:\w:)?sheetPr\b(?:[^>a-z][^>]*)?\/>/;
var sheetprregex2 = /<(?:\w:)?sheetPr[^>]*(?:[\/]|>([\s\S]*)<\/(?:\w:)?sheetPr)>/;
var svsregex = /<(?:\w:)?sheetViews[^>]*(?:[\/]|>([\s\S]*)<\/(?:\w:)?sheetViews)>/;
function parse_ws_xml(data, opts, idx, rels, wb, themes, styles) {
	if (!data) return data;
	if (!rels) rels = { "!id": {} };
	if (DENSE != null && opts.dense == null) opts.dense = DENSE;
	var s = opts.dense ? [] : {};
	var refguess = {
		s: {
			r: 2e6,
			c: 2e6
		},
		e: {
			r: 0,
			c: 0
		}
	};
	var data1 = "", data2 = "";
	var mtch = data.match(sheetdataregex);
	if (mtch) {
		data1 = data.slice(0, mtch.index);
		data2 = data.slice(mtch.index + mtch[0].length);
	} else data1 = data2 = data;
	var sheetPr = data1.match(sheetprregex);
	if (sheetPr) parse_ws_xml_sheetpr(sheetPr[0], s, wb, idx);
	else if (sheetPr = data1.match(sheetprregex2)) parse_ws_xml_sheetpr2(sheetPr[0], sheetPr[1] || "", s, wb, idx, styles, themes);
	var ridx = (data1.match(/<(?:\w*:)?dimension/) || { index: -1 }).index;
	if (ridx > 0) {
		var ref = data1.slice(ridx, ridx + 50).match(dimregex);
		if (ref) parse_ws_xml_dim(s, ref[1]);
	}
	var svs = data1.match(svsregex);
	if (svs && svs[1]) parse_ws_xml_sheetviews(svs[1], wb);
	var columns = [];
	if (opts.cellStyles) {
		var cols = data1.match(colregex);
		if (cols) parse_ws_xml_cols(columns, cols);
	}
	if (mtch) parse_ws_xml_data(mtch[1], s, opts, refguess, themes, styles);
	var afilter = data2.match(afregex);
	if (afilter) s["!autofilter"] = parse_ws_xml_autofilter(afilter[0]);
	var merges = [];
	var _merge = data2.match(mergecregex);
	if (_merge) for (ridx = 0; ridx != _merge.length; ++ridx) merges[ridx] = safe_decode_range(_merge[ridx].slice(_merge[ridx].indexOf("\"") + 1));
	var hlink = data2.match(hlinkregex);
	if (hlink) parse_ws_xml_hlinks(s, hlink, rels);
	var margins = data2.match(marginregex);
	if (margins) s["!margins"] = parse_ws_xml_margins(parsexmltag(margins[0]));
	if (!s["!ref"] && refguess.e.c >= refguess.s.c && refguess.e.r >= refguess.s.r) s["!ref"] = encode_range(refguess);
	if (opts.sheetRows > 0 && s["!ref"]) {
		var tmpref = safe_decode_range(s["!ref"]);
		if (opts.sheetRows <= +tmpref.e.r) {
			tmpref.e.r = opts.sheetRows - 1;
			if (tmpref.e.r > refguess.e.r) tmpref.e.r = refguess.e.r;
			if (tmpref.e.r < tmpref.s.r) tmpref.s.r = tmpref.e.r;
			if (tmpref.e.c > refguess.e.c) tmpref.e.c = refguess.e.c;
			if (tmpref.e.c < tmpref.s.c) tmpref.s.c = tmpref.e.c;
			s["!fullref"] = s["!ref"];
			s["!ref"] = encode_range(tmpref);
		}
	}
	if (columns.length > 0) s["!cols"] = columns;
	if (merges.length > 0) s["!merges"] = merges;
	return s;
}
function parse_ws_xml_sheetpr(sheetPr, s, wb, idx) {
	var data = parsexmltag(sheetPr);
	if (!wb.Sheets[idx]) wb.Sheets[idx] = {};
	if (data.codeName) wb.Sheets[idx].CodeName = unescapexml(utf8read(data.codeName));
}
function parse_ws_xml_sheetpr2(sheetPr, body, s, wb, idx) {
	parse_ws_xml_sheetpr(sheetPr.slice(0, sheetPr.indexOf(">")), s, wb, idx);
}
function parse_ws_xml_hlinks(s, data, rels) {
	var dense = Array.isArray(s);
	for (var i = 0; i != data.length; ++i) {
		var val = parsexmltag(utf8read(data[i]), true);
		if (!val.ref) return;
		var rel = ((rels || {})["!id"] || [])[val.id];
		if (rel) {
			val.Target = rel.Target;
			if (val.location) val.Target += "#" + unescapexml(val.location);
		} else {
			val.Target = "#" + unescapexml(val.location);
			rel = {
				Target: val.Target,
				TargetMode: "Internal"
			};
		}
		val.Rel = rel;
		if (val.tooltip) {
			val.Tooltip = val.tooltip;
			delete val.tooltip;
		}
		var rng = safe_decode_range(val.ref);
		for (var R = rng.s.r; R <= rng.e.r; ++R) for (var C = rng.s.c; C <= rng.e.c; ++C) {
			var addr = encode_cell({
				c: C,
				r: R
			});
			if (dense) {
				if (!s[R]) s[R] = [];
				if (!s[R][C]) s[R][C] = {
					t: "z",
					v: void 0
				};
				s[R][C].l = val;
			} else {
				if (!s[addr]) s[addr] = {
					t: "z",
					v: void 0
				};
				s[addr].l = val;
			}
		}
	}
}
function parse_ws_xml_margins(margin) {
	var o = {};
	[
		"left",
		"right",
		"top",
		"bottom",
		"header",
		"footer"
	].forEach(function(k) {
		if (margin[k]) o[k] = parseFloat(margin[k]);
	});
	return o;
}
function parse_ws_xml_cols(columns, cols) {
	var seencol = false;
	for (var coli = 0; coli != cols.length; ++coli) {
		var coll = parsexmltag(cols[coli], true);
		if (coll.hidden) coll.hidden = parsexmlbool(coll.hidden);
		var colm = parseInt(coll.min, 10) - 1, colM = parseInt(coll.max, 10) - 1;
		if (coll.outlineLevel) coll.level = +coll.outlineLevel || 0;
		delete coll.min;
		delete coll.max;
		coll.width = +coll.width;
		if (!seencol && coll.width) {
			seencol = true;
			find_mdw_colw(coll.width);
		}
		process_col(coll);
		while (colm <= colM) columns[colm++] = dup(coll);
	}
}
function parse_ws_xml_autofilter(data) {
	return { ref: (data.match(/ref="([^"]*)"/) || [])[1] };
}
var sviewregex = /<(?:\w:)?sheetView(?:[^>a-z][^>]*)?\/?>/;
function parse_ws_xml_sheetviews(data, wb) {
	if (!wb.Views) wb.Views = [{}];
	(data.match(sviewregex) || []).forEach(function(r, i) {
		var tag = parsexmltag(r);
		if (!wb.Views[i]) wb.Views[i] = {};
		if (+tag.zoomScale) wb.Views[i].zoom = +tag.zoomScale;
		if (parsexmlbool(tag.rightToLeft)) wb.Views[i].RTL = true;
	});
}
var parse_ws_xml_data = /*#__PURE__*/ (function() {
	var cellregex = /<(?:\w+:)?c[ \/>]/, rowregex = /<\/(?:\w+:)?row>/;
	var rregex = /r=["']([^"']*)["']/, isregex = /<(?:\w+:)?is>([\S\s]*?)<\/(?:\w+:)?is>/;
	var refregex = /ref=["']([^"']*)["']/;
	var match_v = matchtag("v"), match_f = matchtag("f");
	return function parse_ws_xml_data(sdata, s, opts, guess, themes, styles) {
		var ri = 0, x = "", cells = [], cref = [], idx = 0, i = 0, cc = 0, d = "", p;
		var tag, tagr = 0, tagc = 0;
		var sstr, ftag;
		var fmtid = 0, fillid = 0;
		var do_format = Array.isArray(styles.CellXf), cf;
		var arrayf = [];
		var sharedf = [];
		var dense = Array.isArray(s);
		var rows = [], rowobj = {}, rowrite = false;
		var sheetStubs = !!opts.sheetStubs;
		for (var marr = sdata.split(rowregex), mt = 0, marrlen = marr.length; mt != marrlen; ++mt) {
			x = marr[mt].trim();
			var xlen = x.length;
			if (xlen === 0) continue;
			var rstarti = 0;
			outa: for (ri = 0; ri < xlen; ++ri) switch (x[ri]) {
				case ">":
					if (x[ri - 1] != "/") {
						++ri;
						break outa;
					}
					if (opts && opts.cellStyles) {
						tag = parsexmltag(x.slice(rstarti, ri), true);
						tagr = tag.r != null ? parseInt(tag.r, 10) : tagr + 1;
						tagc = -1;
						if (opts.sheetRows && opts.sheetRows < tagr) continue;
						rowobj = {};
						rowrite = false;
						if (tag.ht) {
							rowrite = true;
							rowobj.hpt = parseFloat(tag.ht);
							rowobj.hpx = pt2px(rowobj.hpt);
						}
						if (tag.hidden == "1") {
							rowrite = true;
							rowobj.hidden = true;
						}
						if (tag.outlineLevel != null) {
							rowrite = true;
							rowobj.level = +tag.outlineLevel;
						}
						if (rowrite) rows[tagr - 1] = rowobj;
					}
					break;
				case "<": rstarti = ri;
			}
			if (rstarti >= ri) break;
			tag = parsexmltag(x.slice(rstarti, ri), true);
			tagr = tag.r != null ? parseInt(tag.r, 10) : tagr + 1;
			tagc = -1;
			if (opts.sheetRows && opts.sheetRows < tagr) continue;
			if (guess.s.r > tagr - 1) guess.s.r = tagr - 1;
			if (guess.e.r < tagr - 1) guess.e.r = tagr - 1;
			if (opts && opts.cellStyles) {
				rowobj = {};
				rowrite = false;
				if (tag.ht) {
					rowrite = true;
					rowobj.hpt = parseFloat(tag.ht);
					rowobj.hpx = pt2px(rowobj.hpt);
				}
				if (tag.hidden == "1") {
					rowrite = true;
					rowobj.hidden = true;
				}
				if (tag.outlineLevel != null) {
					rowrite = true;
					rowobj.level = +tag.outlineLevel;
				}
				if (rowrite) rows[tagr - 1] = rowobj;
			}
			cells = x.slice(ri).split(cellregex);
			for (var rslice = 0; rslice != cells.length; ++rslice) if (cells[rslice].trim().charAt(0) != "<") break;
			cells = cells.slice(rslice);
			for (ri = 0; ri != cells.length; ++ri) {
				x = cells[ri].trim();
				if (x.length === 0) continue;
				cref = x.match(rregex);
				idx = ri;
				i = 0;
				cc = 0;
				x = "<c " + (x.slice(0, 1) == "<" ? ">" : "") + x;
				if (cref != null && cref.length === 2) {
					idx = 0;
					d = cref[1];
					for (i = 0; i != d.length; ++i) {
						if ((cc = d.charCodeAt(i) - 64) < 1 || cc > 26) break;
						idx = 26 * idx + cc;
					}
					--idx;
					tagc = idx;
				} else ++tagc;
				for (i = 0; i != x.length; ++i) if (x.charCodeAt(i) === 62) break;
				++i;
				tag = parsexmltag(x.slice(0, i), true);
				if (!tag.r) tag.r = encode_cell({
					r: tagr - 1,
					c: tagc
				});
				d = x.slice(i);
				p = { t: "" };
				if ((cref = d.match(match_v)) != null && cref[1] !== "") p.v = unescapexml(cref[1]);
				if (opts.cellFormula) {
					if ((cref = d.match(match_f)) != null && cref[1] !== "") {
						p.f = unescapexml(utf8read(cref[1])).replace(/\r\n/g, "\n");
						if (!opts.xlfn) p.f = _xlfn(p.f);
						if (cref[0].indexOf("t=\"array\"") > -1) {
							p.F = (d.match(refregex) || [])[1];
							if (p.F.indexOf(":") > -1) arrayf.push([safe_decode_range(p.F), p.F]);
						} else if (cref[0].indexOf("t=\"shared\"") > -1) {
							ftag = parsexmltag(cref[0]);
							var ___f = unescapexml(utf8read(cref[1]));
							if (!opts.xlfn) ___f = _xlfn(___f);
							sharedf[parseInt(ftag.si, 10)] = [
								ftag,
								___f,
								tag.r
							];
						}
					} else if (cref = d.match(/<f[^>]*\/>/)) {
						ftag = parsexmltag(cref[0]);
						if (sharedf[ftag.si]) p.f = shift_formula_xlsx(sharedf[ftag.si][1], sharedf[ftag.si][2], tag.r);
					}
					var _tag = decode_cell(tag.r);
					for (i = 0; i < arrayf.length; ++i) if (_tag.r >= arrayf[i][0].s.r && _tag.r <= arrayf[i][0].e.r) {
						if (_tag.c >= arrayf[i][0].s.c && _tag.c <= arrayf[i][0].e.c) p.F = arrayf[i][1];
					}
				}
				if (tag.t == null && p.v === void 0) {
					if (p.f || p.F) {
						p.v = 0;
						p.t = "n";
					} else if (!sheetStubs) continue;
					else p.t = "z";
				} else p.t = tag.t || "n";
				if (guess.s.c > tagc) guess.s.c = tagc;
				if (guess.e.c < tagc) guess.e.c = tagc;
				switch (p.t) {
					case "n":
						if (p.v == "" || p.v == null) {
							if (!sheetStubs) continue;
							p.t = "z";
						} else p.v = parseFloat(p.v);
						break;
					case "s":
						if (typeof p.v == "undefined") {
							if (!sheetStubs) continue;
							p.t = "z";
						} else {
							sstr = strs[parseInt(p.v, 10)];
							p.v = sstr.t;
							p.r = sstr.r;
							if (opts.cellHTML) p.h = sstr.h;
						}
						break;
					case "str":
						p.t = "s";
						p.v = p.v != null ? utf8read(p.v) : "";
						if (opts.cellHTML) p.h = escapehtml(p.v);
						break;
					case "inlineStr":
						cref = d.match(isregex);
						p.t = "s";
						if (cref != null && (sstr = parse_si(cref[1]))) {
							p.v = sstr.t;
							if (opts.cellHTML) p.h = sstr.h;
						} else p.v = "";
						break;
					case "b":
						p.v = parsexmlbool(p.v);
						break;
					case "d":
						if (opts.cellDates) p.v = parseDate(p.v, 1);
						else {
							p.v = datenum(parseDate(p.v, 1));
							p.t = "n";
						}
						break;
					case "e":
						if (!opts || opts.cellText !== false) p.w = p.v;
						p.v = RBErr[p.v];
				}
				fmtid = fillid = 0;
				cf = null;
				if (do_format && tag.s !== void 0) {
					cf = styles.CellXf[tag.s];
					if (cf != null) {
						if (cf.numFmtId != null) fmtid = cf.numFmtId;
						if (opts.cellStyles) {
							if (cf.fillId != null) fillid = cf.fillId;
						}
					}
				}
				safe_format(p, fmtid, fillid, opts, themes, styles);
				if (opts.cellDates && do_format && p.t == "n" && fmt_is_date(table_fmt[fmtid])) {
					p.t = "d";
					p.v = numdate(p.v);
				}
				if (tag.cm && opts.xlmeta) {
					var cm = (opts.xlmeta.Cell || [])[+tag.cm - 1];
					if (cm && cm.type == "XLDAPR") p.D = true;
				}
				if (dense) {
					var _r = decode_cell(tag.r);
					if (!s[_r.r]) s[_r.r] = [];
					s[_r.r][_r.c] = p;
				} else s[tag.r] = p;
			}
		}
		if (rows.length > 0) s["!rows"] = rows;
	};
})();
function parse_BrtRowHdr(data, length) {
	var z = {};
	var tgt = data.l + length;
	z.r = data.read_shift(4);
	data.l += 4;
	var miyRw = data.read_shift(2);
	data.l += 1;
	var flags = data.read_shift(1);
	data.l = tgt;
	if (flags & 7) z.level = flags & 7;
	if (flags & 16) z.hidden = true;
	if (flags & 32) z.hpt = miyRw / 20;
	return z;
}
var parse_BrtWsDim = parse_UncheckedRfX;
function parse_BrtWsFmtInfo() {}
function parse_BrtWsProp(data, length) {
	var z = {};
	var f = data[data.l];
	++data.l;
	z.above = !(f & 64);
	z.left = !(f & 128);
	data.l += 18;
	z.name = parse_XLSBCodeName(data, length - 19);
	return z;
}
function parse_BrtCellBlank(data) {
	return [parse_XLSBCell(data)];
}
function parse_BrtShortBlank(data) {
	return [parse_XLSBShortCell(data)];
}
function parse_BrtCellBool(data) {
	return [
		parse_XLSBCell(data),
		data.read_shift(1),
		"b"
	];
}
function parse_BrtShortBool(data) {
	return [
		parse_XLSBShortCell(data),
		data.read_shift(1),
		"b"
	];
}
function parse_BrtCellError(data) {
	return [
		parse_XLSBCell(data),
		data.read_shift(1),
		"e"
	];
}
function parse_BrtShortError(data) {
	return [
		parse_XLSBShortCell(data),
		data.read_shift(1),
		"e"
	];
}
function parse_BrtCellIsst(data) {
	return [
		parse_XLSBCell(data),
		data.read_shift(4),
		"s"
	];
}
function parse_BrtShortIsst(data) {
	return [
		parse_XLSBShortCell(data),
		data.read_shift(4),
		"s"
	];
}
function parse_BrtCellReal(data) {
	return [
		parse_XLSBCell(data),
		parse_Xnum(data),
		"n"
	];
}
function parse_BrtShortReal(data) {
	return [
		parse_XLSBShortCell(data),
		parse_Xnum(data),
		"n"
	];
}
function parse_BrtCellRk(data) {
	return [
		parse_XLSBCell(data),
		parse_RkNumber(data),
		"n"
	];
}
function parse_BrtShortRk(data) {
	return [
		parse_XLSBShortCell(data),
		parse_RkNumber(data),
		"n"
	];
}
function parse_BrtCellRString(data) {
	return [
		parse_XLSBCell(data),
		parse_RichStr(data),
		"is"
	];
}
function parse_BrtCellSt(data) {
	return [
		parse_XLSBCell(data),
		parse_XLWideString(data),
		"str"
	];
}
function parse_BrtShortSt(data) {
	return [
		parse_XLSBShortCell(data),
		parse_XLWideString(data),
		"str"
	];
}
function parse_BrtFmlaBool(data, length, opts) {
	var end = data.l + length;
	var cell = parse_XLSBCell(data);
	cell.r = opts["!row"];
	var o = [
		cell,
		data.read_shift(1),
		"b"
	];
	if (opts.cellFormula) {
		data.l += 2;
		o[3] = stringify_formula(parse_XLSBCellParsedFormula(data, end - data.l, opts), null, cell, opts.supbooks, opts);
	} else data.l = end;
	return o;
}
function parse_BrtFmlaError(data, length, opts) {
	var end = data.l + length;
	var cell = parse_XLSBCell(data);
	cell.r = opts["!row"];
	var o = [
		cell,
		data.read_shift(1),
		"e"
	];
	if (opts.cellFormula) {
		data.l += 2;
		o[3] = stringify_formula(parse_XLSBCellParsedFormula(data, end - data.l, opts), null, cell, opts.supbooks, opts);
	} else data.l = end;
	return o;
}
function parse_BrtFmlaNum(data, length, opts) {
	var end = data.l + length;
	var cell = parse_XLSBCell(data);
	cell.r = opts["!row"];
	var o = [
		cell,
		parse_Xnum(data),
		"n"
	];
	if (opts.cellFormula) {
		data.l += 2;
		o[3] = stringify_formula(parse_XLSBCellParsedFormula(data, end - data.l, opts), null, cell, opts.supbooks, opts);
	} else data.l = end;
	return o;
}
function parse_BrtFmlaString(data, length, opts) {
	var end = data.l + length;
	var cell = parse_XLSBCell(data);
	cell.r = opts["!row"];
	var o = [
		cell,
		parse_XLWideString(data),
		"str"
	];
	if (opts.cellFormula) {
		data.l += 2;
		o[3] = stringify_formula(parse_XLSBCellParsedFormula(data, end - data.l, opts), null, cell, opts.supbooks, opts);
	} else data.l = end;
	return o;
}
var parse_BrtMergeCell = parse_UncheckedRfX;
function parse_BrtHLink(data, length) {
	var end = data.l + length;
	var rfx = parse_UncheckedRfX(data, 16);
	var relId = parse_XLNullableWideString(data);
	var loc = parse_XLWideString(data);
	var tooltip = parse_XLWideString(data);
	var display = parse_XLWideString(data);
	data.l = end;
	var o = {
		rfx,
		relId,
		loc,
		display
	};
	if (tooltip) o.Tooltip = tooltip;
	return o;
}
function parse_BrtPane() {}
function parse_BrtArrFmla(data, length, opts) {
	var end = data.l + length;
	var rfx = parse_RfX(data, 16);
	var fAlwaysCalc = data.read_shift(1);
	var o = [rfx];
	o[2] = fAlwaysCalc;
	if (opts.cellFormula) o[1] = parse_XLSBArrayParsedFormula(data, end - data.l, opts);
	else data.l = end;
	return o;
}
function parse_BrtShrFmla(data, length, opts) {
	var end = data.l + length;
	var o = [parse_UncheckedRfX(data, 16)];
	if (opts.cellFormula) {
		o[1] = parse_XLSBSharedParsedFormula(data, end - data.l, opts);
		data.l = end;
	} else data.l = end;
	return o;
}
var BrtMarginKeys = [
	"left",
	"right",
	"top",
	"bottom",
	"header",
	"footer"
];
function parse_BrtMargins(data) {
	var margins = {};
	BrtMarginKeys.forEach(function(k) {
		margins[k] = parse_Xnum(data, 8);
	});
	return margins;
}
function parse_BrtBeginWsView(data) {
	var f = data.read_shift(2);
	data.l += 28;
	return { RTL: f & 32 };
}
function parse_BrtDVal() {}
function parse_BrtDVal14() {}
function parse_ws_bin(data, _opts, idx, rels, wb, themes, styles) {
	if (!data) return data;
	var opts = _opts || {};
	if (!rels) rels = { "!id": {} };
	if (DENSE != null && opts.dense == null) opts.dense = DENSE;
	var s = opts.dense ? [] : {};
	var ref;
	var refguess = {
		s: {
			r: 2e6,
			c: 2e6
		},
		e: {
			r: 0,
			c: 0
		}
	};
	var state = [];
	var pass = false, end = false;
	var row, p, cf, R, C, addr, sstr, rr, cell;
	var merges = [];
	opts.biff = 12;
	opts["!row"] = 0;
	var ai = 0, af = false;
	var arrayf = [];
	var sharedf = {};
	var supbooks = opts.supbooks || wb.supbooks || [[]];
	supbooks.sharedf = sharedf;
	supbooks.arrayf = arrayf;
	supbooks.SheetNames = wb.SheetNames || wb.Sheets.map(function(x) {
		return x.name;
	});
	if (!opts.supbooks) {
		opts.supbooks = supbooks;
		if (wb.Names) for (var i = 0; i < wb.Names.length; ++i) supbooks[0][i + 1] = wb.Names[i];
	}
	var colinfo = [], rowinfo = [];
	var seencol = false;
	XLSBRecordEnum[16] = {
		n: "BrtShortReal",
		f: parse_BrtShortReal
	};
	var cm, vm;
	recordhopper(data, function ws_parse(val, RR, RT) {
		if (end) return;
		switch (RT) {
			case 148:
				ref = val;
				break;
			case 0:
				row = val;
				if (opts.sheetRows && opts.sheetRows <= row.r) end = true;
				rr = encode_row(R = row.r);
				opts["!row"] = row.r;
				if (val.hidden || val.hpt || val.level != null) {
					if (val.hpt) val.hpx = pt2px(val.hpt);
					rowinfo[val.r] = val;
				}
				break;
			case 2:
			case 3:
			case 4:
			case 5:
			case 6:
			case 7:
			case 8:
			case 9:
			case 10:
			case 11:
			case 13:
			case 14:
			case 15:
			case 16:
			case 17:
			case 18:
			case 62:
				p = { t: val[2] };
				switch (val[2]) {
					case "n":
						p.v = val[1];
						break;
					case "s":
						sstr = strs[val[1]];
						p.v = sstr.t;
						p.r = sstr.r;
						break;
					case "b":
						p.v = val[1] ? true : false;
						break;
					case "e":
						p.v = val[1];
						if (opts.cellText !== false) p.w = BErr[p.v];
						break;
					case "str":
						p.t = "s";
						p.v = val[1];
						break;
					case "is":
						p.t = "s";
						p.v = val[1].t;
				}
				if (cf = styles.CellXf[val[0].iStyleRef]) safe_format(p, cf.numFmtId, null, opts, themes, styles);
				C = val[0].c == -1 ? C + 1 : val[0].c;
				if (opts.dense) {
					if (!s[R]) s[R] = [];
					s[R][C] = p;
				} else s[encode_col(C) + rr] = p;
				if (opts.cellFormula) {
					af = false;
					for (ai = 0; ai < arrayf.length; ++ai) {
						var aii = arrayf[ai];
						if (row.r >= aii[0].s.r && row.r <= aii[0].e.r) {
							if (C >= aii[0].s.c && C <= aii[0].e.c) {
								p.F = encode_range(aii[0]);
								af = true;
							}
						}
					}
					if (!af && val.length > 3) p.f = val[3];
				}
				if (refguess.s.r > row.r) refguess.s.r = row.r;
				if (refguess.s.c > C) refguess.s.c = C;
				if (refguess.e.r < row.r) refguess.e.r = row.r;
				if (refguess.e.c < C) refguess.e.c = C;
				if (opts.cellDates && cf && p.t == "n" && fmt_is_date(table_fmt[cf.numFmtId])) {
					var _d = SSF_parse_date_code(p.v);
					if (_d) {
						p.t = "d";
						p.v = new Date(_d.y, _d.m - 1, _d.d, _d.H, _d.M, _d.S, _d.u);
					}
				}
				if (cm) {
					if (cm.type == "XLDAPR") p.D = true;
					cm = void 0;
				}
				if (vm) vm = void 0;
				break;
			case 1:
			case 12:
				if (!opts.sheetStubs || pass) break;
				p = {
					t: "z",
					v: void 0
				};
				C = val[0].c == -1 ? C + 1 : val[0].c;
				if (opts.dense) {
					if (!s[R]) s[R] = [];
					s[R][C] = p;
				} else s[encode_col(C) + rr] = p;
				if (refguess.s.r > row.r) refguess.s.r = row.r;
				if (refguess.s.c > C) refguess.s.c = C;
				if (refguess.e.r < row.r) refguess.e.r = row.r;
				if (refguess.e.c < C) refguess.e.c = C;
				if (cm) {
					if (cm.type == "XLDAPR") p.D = true;
					cm = void 0;
				}
				if (vm) vm = void 0;
				break;
			case 176:
				merges.push(val);
				break;
			case 49:
				cm = ((opts.xlmeta || {}).Cell || [])[val - 1];
				break;
			case 494:
				var rel = rels["!id"][val.relId];
				if (rel) {
					val.Target = rel.Target;
					if (val.loc) val.Target += "#" + val.loc;
					val.Rel = rel;
				} else if (val.relId == "") val.Target = "#" + val.loc;
				for (R = val.rfx.s.r; R <= val.rfx.e.r; ++R) for (C = val.rfx.s.c; C <= val.rfx.e.c; ++C) if (opts.dense) {
					if (!s[R]) s[R] = [];
					if (!s[R][C]) s[R][C] = {
						t: "z",
						v: void 0
					};
					s[R][C].l = val;
				} else {
					addr = encode_cell({
						c: C,
						r: R
					});
					if (!s[addr]) s[addr] = {
						t: "z",
						v: void 0
					};
					s[addr].l = val;
				}
				break;
			case 426:
				if (!opts.cellFormula) break;
				arrayf.push(val);
				cell = opts.dense ? s[R][C] : s[encode_col(C) + rr];
				cell.f = stringify_formula(val[1], refguess, {
					r: row.r,
					c: C
				}, supbooks, opts);
				cell.F = encode_range(val[0]);
				break;
			case 427:
				if (!opts.cellFormula) break;
				sharedf[encode_cell(val[0].s)] = val[1];
				cell = opts.dense ? s[R][C] : s[encode_col(C) + rr];
				cell.f = stringify_formula(val[1], refguess, {
					r: row.r,
					c: C
				}, supbooks, opts);
				break;
			case 60:
				if (!opts.cellStyles) break;
				while (val.e >= val.s) {
					colinfo[val.e--] = {
						width: val.w / 256,
						hidden: !!(val.flags & 1),
						level: val.level
					};
					if (!seencol) {
						seencol = true;
						find_mdw_colw(val.w / 256);
					}
					process_col(colinfo[val.e + 1]);
				}
				break;
			case 161:
				s["!autofilter"] = { ref: encode_range(val) };
				break;
			case 476:
				s["!margins"] = val;
				break;
			case 147:
				if (!wb.Sheets[idx]) wb.Sheets[idx] = {};
				if (val.name) wb.Sheets[idx].CodeName = val.name;
				if (val.above || val.left) s["!outline"] = {
					above: val.above,
					left: val.left
				};
				break;
			case 137:
				if (!wb.Views) wb.Views = [{}];
				if (!wb.Views[0]) wb.Views[0] = {};
				if (val.RTL) wb.Views[0].RTL = true;
				break;
			case 485: break;
			case 64:
			case 1053: break;
			case 151: break;
			case 152:
			case 175:
			case 644:
			case 625:
			case 562:
			case 396:
			case 1112:
			case 1146:
			case 471:
			case 1050:
			case 649:
			case 1105:
			case 589:
			case 607:
			case 564:
			case 1055:
			case 168:
			case 174:
			case 1180:
			case 499:
			case 507:
			case 550:
			case 171:
			case 167:
			case 1177:
			case 169:
			case 1181:
			case 551:
			case 552:
			case 661:
			case 639:
			case 478:
			case 537:
			case 477:
			case 536:
			case 1103:
			case 680:
			case 1104:
			case 1024:
			case 663:
			case 535:
			case 678:
			case 504:
			case 1043:
			case 428:
			case 170:
			case 3072:
			case 50:
			case 2070:
			case 1045: break;
			case 35:
				pass = true;
				break;
			case 36:
				pass = false;
				break;
			case 37:
				state.push(RT);
				pass = true;
				break;
			case 38:
				state.pop();
				pass = false;
				break;
			default: if (RR.T) {} else if (!pass || opts.WTF) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	}, opts);
	delete opts.supbooks;
	delete opts["!row"];
	if (!s["!ref"] && (refguess.s.r < 2e6 || ref && (ref.e.r > 0 || ref.e.c > 0 || ref.s.r > 0 || ref.s.c > 0))) s["!ref"] = encode_range(ref || refguess);
	if (opts.sheetRows && s["!ref"]) {
		var tmpref = safe_decode_range(s["!ref"]);
		if (opts.sheetRows <= +tmpref.e.r) {
			tmpref.e.r = opts.sheetRows - 1;
			if (tmpref.e.r > refguess.e.r) tmpref.e.r = refguess.e.r;
			if (tmpref.e.r < tmpref.s.r) tmpref.s.r = tmpref.e.r;
			if (tmpref.e.c > refguess.e.c) tmpref.e.c = refguess.e.c;
			if (tmpref.e.c < tmpref.s.c) tmpref.s.c = tmpref.e.c;
			s["!fullref"] = s["!ref"];
			s["!ref"] = encode_range(tmpref);
		}
	}
	if (merges.length > 0) s["!merges"] = merges;
	if (colinfo.length > 0) s["!cols"] = colinfo;
	if (rowinfo.length > 0) s["!rows"] = rowinfo;
	return s;
}
function parse_Cache(data) {
	var col = [];
	var num = data.match(/^<c:numCache>/);
	var f;
	(data.match(/<c:pt idx="(\d*)">(.*?)<\/c:pt>/gm) || []).forEach(function(pt) {
		var q = pt.match(/<c:pt idx="(\d*?)"><c:v>(.*)<\/c:v><\/c:pt>/);
		if (!q) return;
		col[+q[1]] = num ? +q[2] : q[2];
	});
	var nf = unescapexml((data.match(/<c:formatCode>([\s\S]*?)<\/c:formatCode>/) || ["", "General"])[1]);
	(data.match(/<c:f>(.*?)<\/c:f>/gm) || []).forEach(function(F) {
		f = F.replace(/<.*?>/g, "");
	});
	return [
		col,
		nf,
		f
	];
}
function parse_chart(data, name, opts, rels, wb, csheet) {
	var cs = csheet || { "!type": "chart" };
	if (!data) return csheet;
	var C = 0, R = 0, col = "A";
	var refguess = {
		s: {
			r: 2e6,
			c: 2e6
		},
		e: {
			r: 0,
			c: 0
		}
	};
	(data.match(/<c:numCache>[\s\S]*?<\/c:numCache>/gm) || []).forEach(function(nc) {
		var cache = parse_Cache(nc);
		refguess.s.r = refguess.s.c = 0;
		refguess.e.c = C;
		col = encode_col(C);
		cache[0].forEach(function(n, i) {
			cs[col + encode_row(i)] = {
				t: "n",
				v: n,
				z: cache[1]
			};
			R = i;
		});
		if (refguess.e.r < R) refguess.e.r = R;
		++C;
	});
	if (C > 0) cs["!ref"] = encode_range(refguess);
	return cs;
}
function parse_cs_xml(data, opts, idx, rels, wb) {
	if (!data) return data;
	if (!rels) rels = { "!id": {} };
	var s = {
		"!type": "chart",
		"!drawel": null,
		"!rel": ""
	};
	var m;
	var sheetPr = data.match(sheetprregex);
	if (sheetPr) parse_ws_xml_sheetpr(sheetPr[0], s, wb, idx);
	if (m = data.match(/drawing r:id="(.*?)"/)) s["!rel"] = m[1];
	if (rels["!id"][s["!rel"]]) s["!drawel"] = rels["!id"][s["!rel"]];
	return s;
}
function parse_BrtCsProp(data, length) {
	data.l += 10;
	return { name: parse_XLWideString(data, length - 10) };
}
function parse_cs_bin(data, opts, idx, rels, wb) {
	if (!data) return data;
	if (!rels) rels = { "!id": {} };
	var s = {
		"!type": "chart",
		"!drawel": null,
		"!rel": ""
	};
	var state = [];
	var pass = false;
	recordhopper(data, function cs_parse(val, R, RT) {
		switch (RT) {
			case 550:
				s["!rel"] = val;
				break;
			case 651:
				if (!wb.Sheets[idx]) wb.Sheets[idx] = {};
				if (val.name) wb.Sheets[idx].CodeName = val.name;
				break;
			case 562:
			case 652:
			case 669:
			case 679:
			case 551:
			case 552:
			case 476:
			case 3072: break;
			case 35:
				pass = true;
				break;
			case 36:
				pass = false;
				break;
			case 37:
				state.push(RT);
				break;
			case 38:
				state.pop();
				break;
			default: if (R.T > 0) state.push(RT);
			else if (R.T < 0) state.pop();
			else if (!pass || opts.WTF) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	}, opts);
	if (rels["!id"][s["!rel"]]) s["!drawel"] = rels["!id"][s["!rel"]];
	return s;
}
var WBPropsDef = [
	[
		"allowRefreshQuery",
		false,
		"bool"
	],
	[
		"autoCompressPictures",
		true,
		"bool"
	],
	[
		"backupFile",
		false,
		"bool"
	],
	[
		"checkCompatibility",
		false,
		"bool"
	],
	["CodeName", ""],
	[
		"date1904",
		false,
		"bool"
	],
	[
		"defaultThemeVersion",
		0,
		"int"
	],
	[
		"filterPrivacy",
		false,
		"bool"
	],
	[
		"hidePivotFieldList",
		false,
		"bool"
	],
	[
		"promptedSolutions",
		false,
		"bool"
	],
	[
		"publishItems",
		false,
		"bool"
	],
	[
		"refreshAllConnections",
		false,
		"bool"
	],
	[
		"saveExternalLinkValues",
		true,
		"bool"
	],
	[
		"showBorderUnselectedTables",
		true,
		"bool"
	],
	[
		"showInkAnnotation",
		true,
		"bool"
	],
	["showObjects", "all"],
	[
		"showPivotChartFilter",
		false,
		"bool"
	],
	["updateLinks", "userSet"]
];
var WBViewDef = [
	[
		"activeTab",
		0,
		"int"
	],
	[
		"autoFilterDateGrouping",
		true,
		"bool"
	],
	[
		"firstSheet",
		0,
		"int"
	],
	[
		"minimized",
		false,
		"bool"
	],
	[
		"showHorizontalScroll",
		true,
		"bool"
	],
	[
		"showSheetTabs",
		true,
		"bool"
	],
	[
		"showVerticalScroll",
		true,
		"bool"
	],
	[
		"tabRatio",
		600,
		"int"
	],
	["visibility", "visible"]
];
var SheetDef = [];
var CalcPrDef = [
	["calcCompleted", "true"],
	["calcMode", "auto"],
	["calcOnSave", "true"],
	["concurrentCalc", "true"],
	["fullCalcOnLoad", "false"],
	["fullPrecision", "true"],
	["iterate", "false"],
	["iterateCount", "100"],
	["iterateDelta", "0.001"],
	["refMode", "A1"]
];
function push_defaults_array(target, defaults) {
	for (var j = 0; j != target.length; ++j) {
		var w = target[j];
		for (var i = 0; i != defaults.length; ++i) {
			var z = defaults[i];
			if (w[z[0]] == null) w[z[0]] = z[1];
			else switch (z[2]) {
				case "bool":
					if (typeof w[z[0]] == "string") w[z[0]] = parsexmlbool(w[z[0]]);
					break;
				case "int": if (typeof w[z[0]] == "string") w[z[0]] = parseInt(w[z[0]], 10);
			}
		}
	}
}
function push_defaults(target, defaults) {
	for (var i = 0; i != defaults.length; ++i) {
		var z = defaults[i];
		if (target[z[0]] == null) target[z[0]] = z[1];
		else switch (z[2]) {
			case "bool":
				if (typeof target[z[0]] == "string") target[z[0]] = parsexmlbool(target[z[0]]);
				break;
			case "int": if (typeof target[z[0]] == "string") target[z[0]] = parseInt(target[z[0]], 10);
		}
	}
}
function parse_wb_defaults(wb) {
	push_defaults(wb.WBProps, WBPropsDef);
	push_defaults(wb.CalcPr, CalcPrDef);
	push_defaults_array(wb.WBView, WBViewDef);
	push_defaults_array(wb.Sheets, SheetDef);
	_ssfopts.date1904 = parsexmlbool(wb.WBProps.date1904);
}
var badchars = /*#__PURE__*/ "][*?/\\".split("");
function check_ws_name(n, safe) {
	if (n.length > 31) {
		if (safe) return false;
		throw new Error("Sheet names cannot exceed 31 chars");
	}
	var _good = true;
	badchars.forEach(function(c) {
		if (n.indexOf(c) == -1) return;
		if (!safe) throw new Error("Sheet name cannot contain : \\ / ? * [ ]");
		_good = false;
	});
	return _good;
}
var wbnsregex = /<\w+:workbook/;
function parse_wb_xml(data, opts) {
	if (!data) throw new Error("Could not find file");
	var wb = {
		AppVersion: {},
		WBProps: {},
		WBView: [],
		Sheets: [],
		CalcPr: {},
		Names: [],
		xmlns: ""
	};
	var pass = false, xmlns = "xmlns";
	var dname = {}, dnstart = 0;
	data.replace(tagregex, function xml_wb(x, idx) {
		var y = parsexmltag(x);
		switch (strip_ns(y[0])) {
			case "<?xml": break;
			case "<workbook":
				if (x.match(wbnsregex)) xmlns = "xmlns" + x.match(/<(\w+):/)[1];
				wb.xmlns = y[xmlns];
				break;
			case "</workbook>": break;
			case "<fileVersion":
				delete y[0];
				wb.AppVersion = y;
				break;
			case "<fileVersion/>":
			case "</fileVersion>": break;
			case "<fileSharing": break;
			case "<fileSharing/>": break;
			case "<workbookPr":
			case "<workbookPr/>":
				WBPropsDef.forEach(function(w) {
					if (y[w[0]] == null) return;
					switch (w[2]) {
						case "bool":
							wb.WBProps[w[0]] = parsexmlbool(y[w[0]]);
							break;
						case "int":
							wb.WBProps[w[0]] = parseInt(y[w[0]], 10);
							break;
						default: wb.WBProps[w[0]] = y[w[0]];
					}
				});
				if (y.codeName) wb.WBProps.CodeName = utf8read(y.codeName);
				break;
			case "</workbookPr>": break;
			case "<workbookProtection": break;
			case "<workbookProtection/>": break;
			case "<bookViews":
			case "<bookViews>":
			case "</bookViews>": break;
			case "<workbookView":
			case "<workbookView/>":
				delete y[0];
				wb.WBView.push(y);
				break;
			case "</workbookView>": break;
			case "<sheets":
			case "<sheets>":
			case "</sheets>": break;
			case "<sheet":
				switch (y.state) {
					case "hidden":
						y.Hidden = 1;
						break;
					case "veryHidden":
						y.Hidden = 2;
						break;
					default: y.Hidden = 0;
				}
				delete y.state;
				y.name = unescapexml(utf8read(y.name));
				delete y[0];
				wb.Sheets.push(y);
				break;
			case "</sheet>": break;
			case "<functionGroups":
			case "<functionGroups/>": break;
			case "<functionGroup": break;
			case "<externalReferences":
			case "</externalReferences>":
			case "<externalReferences>": break;
			case "<externalReference": break;
			case "<definedNames/>": break;
			case "<definedNames>":
			case "<definedNames":
				pass = true;
				break;
			case "</definedNames>":
				pass = false;
				break;
			case "<definedName":
				dname = {};
				dname.Name = utf8read(y.name);
				if (y.comment) dname.Comment = y.comment;
				if (y.localSheetId) dname.Sheet = +y.localSheetId;
				if (parsexmlbool(y.hidden || "0")) dname.Hidden = true;
				dnstart = idx + x.length;
				break;
			case "</definedName>":
				dname.Ref = unescapexml(utf8read(data.slice(dnstart, idx)));
				wb.Names.push(dname);
				break;
			case "<definedName/>": break;
			case "<calcPr":
				delete y[0];
				wb.CalcPr = y;
				break;
			case "<calcPr/>":
				delete y[0];
				wb.CalcPr = y;
				break;
			case "</calcPr>": break;
			case "<oleSize": break;
			case "<customWorkbookViews>":
			case "</customWorkbookViews>":
			case "<customWorkbookViews": break;
			case "<customWorkbookView":
			case "</customWorkbookView>": break;
			case "<pivotCaches>":
			case "</pivotCaches>":
			case "<pivotCaches": break;
			case "<pivotCache": break;
			case "<smartTagPr":
			case "<smartTagPr/>": break;
			case "<smartTagTypes":
			case "<smartTagTypes>":
			case "</smartTagTypes>": break;
			case "<smartTagType": break;
			case "<webPublishing":
			case "<webPublishing/>": break;
			case "<fileRecoveryPr":
			case "<fileRecoveryPr/>": break;
			case "<webPublishObjects>":
			case "<webPublishObjects":
			case "</webPublishObjects>": break;
			case "<webPublishObject": break;
			case "<extLst":
			case "<extLst>":
			case "</extLst>":
			case "<extLst/>": break;
			case "<ext":
				pass = true;
				break;
			case "</ext>":
				pass = false;
				break;
			case "<ArchID": break;
			case "<AlternateContent":
			case "<AlternateContent>":
				pass = true;
				break;
			case "</AlternateContent>":
				pass = false;
				break;
			case "<revisionPtr": break;
			default: if (!pass && opts.WTF) throw new Error("unrecognized " + y[0] + " in workbook");
		}
		return x;
	});
	if (XMLNS_main.indexOf(wb.xmlns) === -1) throw new Error("Unknown Namespace: " + wb.xmlns);
	parse_wb_defaults(wb);
	return wb;
}
function parse_BrtBundleSh(data, length) {
	var z = {};
	z.Hidden = data.read_shift(4);
	z.iTabID = data.read_shift(4);
	z.strRelID = parse_RelID(data, length - 8);
	z.name = parse_XLWideString(data);
	return z;
}
function parse_BrtWbProp(data, length) {
	var o = {};
	var flags = data.read_shift(4);
	o.defaultThemeVersion = data.read_shift(4);
	var strName = length > 8 ? parse_XLWideString(data) : "";
	if (strName.length > 0) o.CodeName = strName;
	o.autoCompressPictures = !!(flags & 65536);
	o.backupFile = !!(flags & 64);
	o.checkCompatibility = !!(flags & 4096);
	o.date1904 = !!(flags & 1);
	o.filterPrivacy = !!(flags & 8);
	o.hidePivotFieldList = !!(flags & 1024);
	o.promptedSolutions = !!(flags & 16);
	o.publishItems = !!(flags & 2048);
	o.refreshAllConnections = !!(flags & 262144);
	o.saveExternalLinkValues = !!(flags & 128);
	o.showBorderUnselectedTables = !!(flags & 4);
	o.showInkAnnotation = !!(flags & 32);
	o.showObjects = [
		"all",
		"placeholders",
		"none"
	][flags >> 13 & 3];
	o.showPivotChartFilter = !!(flags & 32768);
	o.updateLinks = [
		"userSet",
		"never",
		"always"
	][flags >> 8 & 3];
	return o;
}
function parse_BrtFRTArchID$(data, length) {
	var o = {};
	data.read_shift(4);
	o.ArchID = data.read_shift(4);
	data.l += length - 8;
	return o;
}
function parse_BrtName(data, length, opts) {
	var end = data.l + length;
	data.l += 4;
	data.l += 1;
	var itab = data.read_shift(4);
	var name = parse_XLNameWideString(data);
	var formula = parse_XLSBNameParsedFormula(data, 0, opts);
	var comment = parse_XLNullableWideString(data);
	data.l = end;
	var out = {
		Name: name,
		Ptg: formula
	};
	if (itab < 0xfffffff) out.Sheet = itab;
	if (comment) out.Comment = comment;
	return out;
}
function parse_wb_bin(data, opts) {
	var wb = {
		AppVersion: {},
		WBProps: {},
		WBView: [],
		Sheets: [],
		CalcPr: {},
		xmlns: ""
	};
	var state = [];
	var pass = false;
	if (!opts) opts = {};
	opts.biff = 12;
	var Names = [];
	var supbooks = [[]];
	supbooks.SheetNames = [];
	supbooks.XTI = [];
	XLSBRecordEnum[16] = {
		n: "BrtFRTArchID$",
		f: parse_BrtFRTArchID$
	};
	recordhopper(data, function hopper_wb(val, R, RT) {
		switch (RT) {
			case 156:
				supbooks.SheetNames.push(val.name);
				wb.Sheets.push(val);
				break;
			case 153:
				wb.WBProps = val;
				break;
			case 39:
				if (val.Sheet != null) opts.SID = val.Sheet;
				val.Ref = stringify_formula(val.Ptg, null, null, supbooks, opts);
				delete opts.SID;
				delete val.Ptg;
				Names.push(val);
				break;
			case 1036: break;
			case 357:
			case 358:
			case 355:
			case 667:
				if (!supbooks[0].length) supbooks[0] = [RT, val];
				else supbooks.push([RT, val]);
				supbooks[supbooks.length - 1].XTI = [];
				break;
			case 362:
				if (supbooks.length === 0) {
					supbooks[0] = [];
					supbooks[0].XTI = [];
				}
				supbooks[supbooks.length - 1].XTI = supbooks[supbooks.length - 1].XTI.concat(val);
				supbooks.XTI = supbooks.XTI.concat(val);
				break;
			case 361: break;
			case 2071:
			case 158:
			case 143:
			case 664:
			case 353: break;
			case 3072:
			case 3073:
			case 534:
			case 677:
			case 157:
			case 610:
			case 2050:
			case 155:
			case 548:
			case 676:
			case 128:
			case 665:
			case 2128:
			case 2125:
			case 549:
			case 2053:
			case 596:
			case 2076:
			case 2075:
			case 2082:
			case 397:
			case 154:
			case 1117:
			case 553:
			case 2091: break;
			case 35:
				state.push(RT);
				pass = true;
				break;
			case 36:
				state.pop();
				pass = false;
				break;
			case 37:
				state.push(RT);
				pass = true;
				break;
			case 38:
				state.pop();
				pass = false;
				break;
			case 16: break;
			default: if (R.T) {} else if (!pass || opts.WTF && state[state.length - 1] != 37 && state[state.length - 1] != 35) throw new Error("Unexpected record 0x" + RT.toString(16));
		}
	}, opts);
	parse_wb_defaults(wb);
	wb.Names = Names;
	wb.supbooks = supbooks;
	return wb;
}
function parse_wb(data, name, opts) {
	if (name.slice(-4) === ".bin") return parse_wb_bin(data, opts);
	return parse_wb_xml(data, opts);
}
function parse_ws(data, name, idx, opts, rels, wb, themes, styles) {
	if (name.slice(-4) === ".bin") return parse_ws_bin(data, opts, idx, rels, wb, themes, styles);
	return parse_ws_xml(data, opts, idx, rels, wb, themes, styles);
}
function parse_cs(data, name, idx, opts, rels, wb, themes, styles) {
	if (name.slice(-4) === ".bin") return parse_cs_bin(data, opts, idx, rels, wb, themes, styles);
	return parse_cs_xml(data, opts, idx, rels, wb, themes, styles);
}
function parse_ms(data, name, idx, opts, rels, wb, themes, styles) {
	if (name.slice(-4) === ".bin") return parse_ms_bin(data, opts, idx, rels, wb, themes, styles);
	return parse_ms_xml(data, opts, idx, rels, wb, themes, styles);
}
function parse_ds(data, name, idx, opts, rels, wb, themes, styles) {
	if (name.slice(-4) === ".bin") return parse_ds_bin(data, opts, idx, rels, wb, themes, styles);
	return parse_ds_xml(data, opts, idx, rels, wb, themes, styles);
}
function parse_sty(data, name, themes, opts) {
	if (name.slice(-4) === ".bin") return parse_sty_bin(data, themes, opts);
	return parse_sty_xml(data, themes, opts);
}
function parse_theme(data, name, opts) {
	return parse_theme_xml(data, opts);
}
function parse_sst(data, name, opts) {
	if (name.slice(-4) === ".bin") return parse_sst_bin(data, opts);
	return parse_sst_xml(data, opts);
}
function parse_cmnt(data, name, opts) {
	if (name.slice(-4) === ".bin") return parse_comments_bin(data, opts);
	return parse_comments_xml(data, opts);
}
function parse_cc(data, name, opts) {
	if (name.slice(-4) === ".bin") return parse_cc_bin(data, name, opts);
	return parse_cc_xml(data, name, opts);
}
function parse_xlink(data, rel, name, opts) {
	if (name.slice(-4) === ".bin") return parse_xlink_bin(data, rel, name, opts);
}
function parse_xlmeta(data, name, opts) {
	if (name.slice(-4) === ".bin") return parse_xlmeta_bin(data, name, opts);
	return parse_xlmeta_xml(data, name, opts);
}
var attregexg2 = /([\w:]+)=((?:")([^"]*)(?:")|(?:')([^']*)(?:'))/g;
var attregex2 = /([\w:]+)=((?:")(?:[^"]*)(?:")|(?:')(?:[^']*)(?:'))/;
function xlml_parsexmltag(tag, skip_root) {
	var words = tag.split(/\s+/);
	var z = [];
	if (!skip_root) z[0] = words[0];
	if (words.length === 1) return z;
	var m = tag.match(attregexg2), y, j, w, i;
	if (m) for (i = 0; i != m.length; ++i) {
		y = m[i].match(attregex2);
		if ((j = y[1].indexOf(":")) === -1) z[y[1]] = y[2].slice(1, y[2].length - 1);
		else {
			if (y[1].slice(0, 6) === "xmlns:") w = "xmlns" + y[1].slice(6);
			else w = y[1].slice(j + 1);
			z[w] = y[2].slice(1, y[2].length - 1);
		}
	}
	return z;
}
function xlml_parsexmltagobj(tag) {
	var words = tag.split(/\s+/);
	var z = {};
	if (words.length === 1) return z;
	var m = tag.match(attregexg2), y, j, w, i;
	if (m) for (i = 0; i != m.length; ++i) {
		y = m[i].match(attregex2);
		if ((j = y[1].indexOf(":")) === -1) z[y[1]] = y[2].slice(1, y[2].length - 1);
		else {
			if (y[1].slice(0, 6) === "xmlns:") w = "xmlns" + y[1].slice(6);
			else w = y[1].slice(j + 1);
			z[w] = y[2].slice(1, y[2].length - 1);
		}
	}
	return z;
}
var XLMLFormatMap;
function xlml_format(format, value) {
	var fmt = XLMLFormatMap[format] || unescapexml(format);
	if (fmt === "General") return SSF_general(value);
	return SSF_format(fmt, value);
}
function xlml_set_custprop(Custprops, key, cp, val) {
	var oval = val;
	switch ((cp[0].match(/dt:dt="([\w.]+)"/) || ["", ""])[1]) {
		case "boolean":
			oval = parsexmlbool(val);
			break;
		case "i2":
		case "int":
			oval = parseInt(val, 10);
			break;
		case "r4":
		case "float":
			oval = parseFloat(val);
			break;
		case "date":
		case "dateTime.tz":
			oval = parseDate(val);
			break;
		case "i8":
		case "string":
		case "fixed":
		case "uuid":
		case "bin.base64": break;
		default: throw new Error("bad custprop:" + cp[0]);
	}
	Custprops[unescapexml(key)] = oval;
}
function safe_format_xlml(cell, nf, o) {
	if (cell.t === "z") return;
	if (!o || o.cellText !== false) try {
		if (cell.t === "e") cell.w = cell.w || BErr[cell.v];
		else if (nf === "General") {
			if (cell.t === "n") {
				if ((cell.v | 0) === cell.v) cell.w = cell.v.toString(10);
				else cell.w = SSF_general_num(cell.v);
			} else cell.w = SSF_general(cell.v);
		} else cell.w = xlml_format(nf || "General", cell.v);
	} catch (e) {
		if (o.WTF) throw e;
	}
	try {
		var z = XLMLFormatMap[nf] || nf || "General";
		if (o.cellNF) cell.z = z;
		if (o.cellDates && cell.t == "n" && fmt_is_date(z)) {
			var _d = SSF_parse_date_code(cell.v);
			if (_d) {
				cell.t = "d";
				cell.v = new Date(_d.y, _d.m - 1, _d.d, _d.H, _d.M, _d.S, _d.u);
			}
		}
	} catch (e) {
		if (o.WTF) throw e;
	}
}
function process_style_xlml(styles, stag, opts) {
	if (opts.cellStyles) {
		if (stag.Interior) {
			var I = stag.Interior;
			if (I.Pattern) I.patternType = XLMLPatternTypeMap[I.Pattern] || I.Pattern;
		}
	}
	styles[stag.ID] = stag;
}
function parse_xlml_data(xml, ss, data, cell, base, styles, csty, row, arrayf, o) {
	var nf = "General", sid = cell.StyleID, S = {};
	o = o || {};
	var interiors = [];
	var i = 0;
	if (sid === void 0 && row) sid = row.StyleID;
	if (sid === void 0 && csty) sid = csty.StyleID;
	while (styles[sid] !== void 0) {
		if (styles[sid].nf) nf = styles[sid].nf;
		if (styles[sid].Interior) interiors.push(styles[sid].Interior);
		if (!styles[sid].Parent) break;
		sid = styles[sid].Parent;
	}
	switch (data.Type) {
		case "Boolean":
			cell.t = "b";
			cell.v = parsexmlbool(xml);
			break;
		case "String":
			cell.t = "s";
			cell.r = xlml_fixstr(unescapexml(xml));
			cell.v = xml.indexOf("<") > -1 ? unescapexml(ss || xml).replace(/<.*?>/g, "") : cell.r;
			break;
		case "DateTime":
			if (xml.slice(-1) != "Z") xml += "Z";
			cell.v = (parseDate(xml) - new Date(Date.UTC(1899, 11, 30))) / 864e5;
			if (cell.v !== cell.v) cell.v = unescapexml(xml);
			else if (cell.v < 60) cell.v = cell.v - 1;
			if (!nf || nf == "General") nf = "yyyy-mm-dd";
		case "Number":
			if (cell.v === void 0) cell.v = +xml;
			if (!cell.t) cell.t = "n";
			break;
		case "Error":
			cell.t = "e";
			cell.v = RBErr[xml];
			if (o.cellText !== false) cell.w = xml;
			break;
		default: if (xml == "" && ss == "") cell.t = "z";
		else {
			cell.t = "s";
			cell.v = xlml_fixstr(ss || xml);
		}
	}
	safe_format_xlml(cell, nf, o);
	if (o.cellFormula !== false) {
		if (cell.Formula) {
			var fstr = unescapexml(cell.Formula);
			if (fstr.charCodeAt(0) == 61) fstr = fstr.slice(1);
			cell.f = rc_to_a1(fstr, base);
			delete cell.Formula;
			if (cell.ArrayRange == "RC") cell.F = rc_to_a1("RC:RC", base);
			else if (cell.ArrayRange) {
				cell.F = rc_to_a1(cell.ArrayRange, base);
				arrayf.push([safe_decode_range(cell.F), cell.F]);
			}
		} else for (i = 0; i < arrayf.length; ++i) if (base.r >= arrayf[i][0].s.r && base.r <= arrayf[i][0].e.r) {
			if (base.c >= arrayf[i][0].s.c && base.c <= arrayf[i][0].e.c) cell.F = arrayf[i][1];
		}
	}
	if (o.cellStyles) {
		interiors.forEach(function(x) {
			if (!S.patternType && x.patternType) S.patternType = x.patternType;
		});
		cell.s = S;
	}
	if (cell.StyleID !== void 0) cell.ixfe = cell.StyleID;
}
function xlml_clean_comment(comment) {
	comment.t = comment.v || "";
	comment.t = comment.t.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
	comment.v = comment.w = comment.ixfe = void 0;
}
function parse_xlml_xml(d, _opts) {
	var opts = _opts || {};
	make_ssf();
	var str = debom(xlml_normalize(d));
	if (opts.type == "binary" || opts.type == "array" || opts.type == "base64") str = utf8read(str);
	var opening = str.slice(0, 1024).toLowerCase(), ishtml = false;
	opening = opening.replace(/".*?"/g, "");
	if ((opening.indexOf(">") & 1023) > Math.min(opening.indexOf(",") & 1023, opening.indexOf(";") & 1023)) {
		var _o = dup(opts);
		_o.type = "string";
		return PRN.to_workbook(str, _o);
	}
	if (opening.indexOf("<?xml") == -1) [
		"html",
		"table",
		"head",
		"meta",
		"script",
		"style",
		"div"
	].forEach(function(tag) {
		if (opening.indexOf("<" + tag) >= 0) ishtml = true;
	});
	if (ishtml) return html_to_workbook(str, opts);
	XLMLFormatMap = {
		"General Number": "General",
		"General Date": table_fmt[22],
		"Long Date": "dddd, mmmm dd, yyyy",
		"Medium Date": table_fmt[15],
		"Short Date": table_fmt[14],
		"Long Time": table_fmt[19],
		"Medium Time": table_fmt[18],
		"Short Time": table_fmt[20],
		"Currency": "\"$\"#,##0.00_);[Red]\\(\"$\"#,##0.00\\)",
		"Fixed": table_fmt[2],
		"Standard": table_fmt[4],
		"Percent": table_fmt[10],
		"Scientific": table_fmt[11],
		"Yes/No": "\"Yes\";\"Yes\";\"No\";@",
		"True/False": "\"True\";\"True\";\"False\";@",
		"On/Off": "\"Yes\";\"Yes\";\"No\";@"
	};
	var Rn;
	var state = [], tmp;
	if (DENSE != null && opts.dense == null) opts.dense = DENSE;
	var sheets = {}, sheetnames = [], cursheet = opts.dense ? [] : {}, sheetname = "";
	var cell = {}, row = {};
	var dtag = xlml_parsexmltag("<Data ss:Type=\"String\">"), didx = 0;
	var c = 0, r = 0;
	var refguess = {
		s: {
			r: 2e6,
			c: 2e6
		},
		e: {
			r: 0,
			c: 0
		}
	};
	var styles = {}, stag = {};
	var ss = "", fidx = 0;
	var merges = [];
	var Props = {}, Custprops = {}, pidx = 0, cp = [];
	var comments = [], comment = {};
	var cstys = [], csty, seencol = false;
	var arrayf = [];
	var rowinfo = [], rowobj = {}, cc = 0, rr = 0;
	var Workbook = {
		Sheets: [],
		WBProps: { date1904: false }
	}, wsprops = {};
	xlmlregex.lastIndex = 0;
	str = str.replace(/<!--([\s\S]*?)-->/gm, "");
	var raw_Rn3 = "";
	while (Rn = xlmlregex.exec(str)) switch (Rn[3] = (raw_Rn3 = Rn[3]).toLowerCase()) {
		case "data":
			if (raw_Rn3 == "data") {
				if (Rn[1] === "/") {
					if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
				} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") state.push([Rn[3], true]);
				break;
			}
			if (state[state.length - 1][1]) break;
			if (Rn[1] === "/") parse_xlml_data(str.slice(didx, Rn.index), ss, dtag, state[state.length - 1][0] == "comment" ? comment : cell, {
				c,
				r
			}, styles, cstys[c], row, arrayf, opts);
			else {
				ss = "";
				dtag = xlml_parsexmltag(Rn[0]);
				didx = Rn.index + Rn[0].length;
			}
			break;
		case "cell":
			if (Rn[1] === "/") {
				if (comments.length > 0) cell.c = comments;
				if ((!opts.sheetRows || opts.sheetRows > r) && cell.v !== void 0) {
					if (opts.dense) {
						if (!cursheet[r]) cursheet[r] = [];
						cursheet[r][c] = cell;
					} else cursheet[encode_col(c) + encode_row(r)] = cell;
				}
				if (cell.HRef) {
					cell.l = { Target: unescapexml(cell.HRef) };
					if (cell.HRefScreenTip) cell.l.Tooltip = cell.HRefScreenTip;
					delete cell.HRef;
					delete cell.HRefScreenTip;
				}
				if (cell.MergeAcross || cell.MergeDown) {
					cc = c + (parseInt(cell.MergeAcross, 10) | 0);
					rr = r + (parseInt(cell.MergeDown, 10) | 0);
					merges.push({
						s: {
							c,
							r
						},
						e: {
							c: cc,
							r: rr
						}
					});
				}
				if (!opts.sheetStubs) {
					if (cell.MergeAcross) c = cc + 1;
					else ++c;
				} else if (cell.MergeAcross || cell.MergeDown) {
					for (var cma = c; cma <= cc; ++cma) for (var cmd = r; cmd <= rr; ++cmd) if (cma > c || cmd > r) {
						if (opts.dense) {
							if (!cursheet[cmd]) cursheet[cmd] = [];
							cursheet[cmd][cma] = { t: "z" };
						} else cursheet[encode_col(cma) + encode_row(cmd)] = { t: "z" };
					}
					c = cc + 1;
				} else ++c;
			} else {
				cell = xlml_parsexmltagobj(Rn[0]);
				if (cell.Index) c = +cell.Index - 1;
				if (c < refguess.s.c) refguess.s.c = c;
				if (c > refguess.e.c) refguess.e.c = c;
				if (Rn[0].slice(-2) === "/>") ++c;
				comments = [];
			}
			break;
		case "row":
			if (Rn[1] === "/" || Rn[0].slice(-2) === "/>") {
				if (r < refguess.s.r) refguess.s.r = r;
				if (r > refguess.e.r) refguess.e.r = r;
				if (Rn[0].slice(-2) === "/>") {
					row = xlml_parsexmltag(Rn[0]);
					if (row.Index) r = +row.Index - 1;
				}
				c = 0;
				++r;
			} else {
				row = xlml_parsexmltag(Rn[0]);
				if (row.Index) r = +row.Index - 1;
				rowobj = {};
				if (row.AutoFitHeight == "0" || row.Height) {
					rowobj.hpx = parseInt(row.Height, 10);
					rowobj.hpt = px2pt(rowobj.hpx);
					rowinfo[r] = rowobj;
				}
				if (row.Hidden == "1") {
					rowobj.hidden = true;
					rowinfo[r] = rowobj;
				}
			}
			break;
		case "worksheet":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
				sheetnames.push(sheetname);
				if (refguess.s.r <= refguess.e.r && refguess.s.c <= refguess.e.c) {
					cursheet["!ref"] = encode_range(refguess);
					if (opts.sheetRows && opts.sheetRows <= refguess.e.r) {
						cursheet["!fullref"] = cursheet["!ref"];
						refguess.e.r = opts.sheetRows - 1;
						cursheet["!ref"] = encode_range(refguess);
					}
				}
				if (merges.length) cursheet["!merges"] = merges;
				if (cstys.length > 0) cursheet["!cols"] = cstys;
				if (rowinfo.length > 0) cursheet["!rows"] = rowinfo;
				sheets[sheetname] = cursheet;
			} else {
				refguess = {
					s: {
						r: 2e6,
						c: 2e6
					},
					e: {
						r: 0,
						c: 0
					}
				};
				r = c = 0;
				state.push([Rn[3], false]);
				tmp = xlml_parsexmltag(Rn[0]);
				sheetname = unescapexml(tmp.Name);
				cursheet = opts.dense ? [] : {};
				merges = [];
				arrayf = [];
				rowinfo = [];
				wsprops = {
					name: sheetname,
					Hidden: 0
				};
				Workbook.Sheets.push(wsprops);
			}
			break;
		case "table":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
			} else if (Rn[0].slice(-2) == "/>") break;
			else {
				state.push([Rn[3], false]);
				cstys = [];
				seencol = false;
			}
			break;
		case "style":
			if (Rn[1] === "/") process_style_xlml(styles, stag, opts);
			else stag = xlml_parsexmltag(Rn[0]);
			break;
		case "numberformat":
			stag.nf = unescapexml(xlml_parsexmltag(Rn[0]).Format || "General");
			if (XLMLFormatMap[stag.nf]) stag.nf = XLMLFormatMap[stag.nf];
			for (var ssfidx = 0; ssfidx != 392; ++ssfidx) if (table_fmt[ssfidx] == stag.nf) break;
			if (ssfidx == 392) {
				for (ssfidx = 57; ssfidx != 392; ++ssfidx) if (table_fmt[ssfidx] == null) {
					SSF_load(stag.nf, ssfidx);
					break;
				}
			}
			break;
		case "column":
			if (state[state.length - 1][0] !== "table") break;
			csty = xlml_parsexmltag(Rn[0]);
			if (csty.Hidden) {
				csty.hidden = true;
				delete csty.Hidden;
			}
			if (csty.Width) csty.wpx = parseInt(csty.Width, 10);
			if (!seencol && csty.wpx > 10) {
				seencol = true;
				MDW = DEF_MDW;
				for (var _col = 0; _col < cstys.length; ++_col) if (cstys[_col]) process_col(cstys[_col]);
			}
			if (seencol) process_col(csty);
			cstys[csty.Index - 1 || cstys.length] = csty;
			for (var i = 0; i < +csty.Span; ++i) cstys[cstys.length] = dup(csty);
			break;
		case "namedrange":
			if (Rn[1] === "/") break;
			if (!Workbook.Names) Workbook.Names = [];
			var _NamedRange = parsexmltag(Rn[0]);
			var _DefinedName = {
				Name: _NamedRange.Name,
				Ref: rc_to_a1(_NamedRange.RefersTo.slice(1), {
					r: 0,
					c: 0
				})
			};
			if (Workbook.Sheets.length > 0) _DefinedName.Sheet = Workbook.Sheets.length - 1;
			Workbook.Names.push(_DefinedName);
			break;
		case "namedcell": break;
		case "b": break;
		case "i": break;
		case "u": break;
		case "s": break;
		case "em": break;
		case "h2": break;
		case "h3": break;
		case "sub": break;
		case "sup": break;
		case "span": break;
		case "alignment": break;
		case "borders": break;
		case "border": break;
		case "font":
			if (Rn[0].slice(-2) === "/>") break;
			else if (Rn[1] === "/") ss += str.slice(fidx, Rn.index);
			else fidx = Rn.index + Rn[0].length;
			break;
		case "interior":
			if (!opts.cellStyles) break;
			stag.Interior = xlml_parsexmltag(Rn[0]);
			break;
		case "protection": break;
		case "author":
		case "title":
		case "description":
		case "created":
		case "keywords":
		case "subject":
		case "category":
		case "company":
		case "lastauthor":
		case "lastsaved":
		case "lastprinted":
		case "version":
		case "revision":
		case "totaltime":
		case "hyperlinkbase":
		case "manager":
		case "contentstatus":
		case "identifier":
		case "language":
		case "appname":
			if (Rn[0].slice(-2) === "/>") break;
			else if (Rn[1] === "/") xlml_set_prop(Props, raw_Rn3, str.slice(pidx, Rn.index));
			else pidx = Rn.index + Rn[0].length;
			break;
		case "paragraphs": break;
		case "styles":
		case "workbook":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
			} else state.push([Rn[3], false]);
			break;
		case "comment":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
				xlml_clean_comment(comment);
				comments.push(comment);
			} else {
				state.push([Rn[3], false]);
				tmp = xlml_parsexmltag(Rn[0]);
				comment = { a: tmp.Author };
			}
			break;
		case "autofilter":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") {
				var AutoFilter = xlml_parsexmltag(Rn[0]);
				cursheet["!autofilter"] = { ref: rc_to_a1(AutoFilter.Range).replace(/\$/g, "") };
				state.push([Rn[3], true]);
			}
			break;
		case "name": break;
		case "datavalidation":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") state.push([Rn[3], true]);
			break;
		case "pixelsperinch": break;
		case "componentoptions":
		case "documentproperties":
		case "customdocumentproperties":
		case "officedocumentsettings":
		case "pivottable":
		case "pivotcache":
		case "names":
		case "mapinfo":
		case "pagebreaks":
		case "querytable":
		case "sorting":
		case "schema":
		case "conditionalformatting":
		case "smarttagtype":
		case "smarttags":
		case "excelworkbook":
		case "workbookoptions":
		case "worksheetoptions":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw new Error("Bad state: " + tmp.join("|"));
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") state.push([Rn[3], true]);
			break;
		case "null": break;
		default:
			if (state.length == 0 && Rn[3] == "document") return parse_fods(str, opts);
			if (state.length == 0 && Rn[3] == "uof") return parse_fods(str, opts);
			var seen = true;
			switch (state[state.length - 1][0]) {
				case "officedocumentsettings":
					switch (Rn[3]) {
						case "allowpng": break;
						case "removepersonalinformation": break;
						case "downloadcomponents": break;
						case "locationofcomponents": break;
						case "colors": break;
						case "color": break;
						case "index": break;
						case "rgb": break;
						case "targetscreensize": break;
						case "readonlyrecommended": break;
						default: seen = false;
					}
					break;
				case "componentoptions":
					switch (Rn[3]) {
						case "toolbar": break;
						case "hideofficelogo": break;
						case "spreadsheetautofit": break;
						case "label": break;
						case "caption": break;
						case "maxheight": break;
						case "maxwidth": break;
						case "nextsheetnumber": break;
						default: seen = false;
					}
					break;
				case "excelworkbook":
					switch (Rn[3]) {
						case "date1904":
							Workbook.WBProps.date1904 = true;
							break;
						case "windowheight": break;
						case "windowwidth": break;
						case "windowtopx": break;
						case "windowtopy": break;
						case "tabratio": break;
						case "protectstructure": break;
						case "protectwindow": break;
						case "protectwindows": break;
						case "activesheet": break;
						case "displayinknotes": break;
						case "firstvisiblesheet": break;
						case "supbook": break;
						case "sheetname": break;
						case "sheetindex": break;
						case "sheetindexfirst": break;
						case "sheetindexlast": break;
						case "dll": break;
						case "acceptlabelsinformulas": break;
						case "donotsavelinkvalues": break;
						case "iteration": break;
						case "maxiterations": break;
						case "maxchange": break;
						case "path": break;
						case "xct": break;
						case "count": break;
						case "selectedsheets": break;
						case "calculation": break;
						case "uncalced": break;
						case "startupprompt": break;
						case "crn": break;
						case "externname": break;
						case "formula": break;
						case "colfirst": break;
						case "collast": break;
						case "wantadvise": break;
						case "boolean": break;
						case "error": break;
						case "text": break;
						case "ole": break;
						case "noautorecover": break;
						case "publishobjects": break;
						case "donotcalculatebeforesave": break;
						case "number": break;
						case "refmoder1c1": break;
						case "embedsavesmarttags": break;
						default: seen = false;
					}
					break;
				case "workbookoptions":
					switch (Rn[3]) {
						case "owcversion": break;
						case "height": break;
						case "width": break;
						default: seen = false;
					}
					break;
				case "worksheetoptions":
					switch (Rn[3]) {
						case "visible":
							if (Rn[0].slice(-2) === "/>") {} else if (Rn[1] === "/") switch (str.slice(pidx, Rn.index)) {
								case "SheetHidden":
									wsprops.Hidden = 1;
									break;
								case "SheetVeryHidden": wsprops.Hidden = 2;
							}
							else pidx = Rn.index + Rn[0].length;
							break;
						case "header":
							if (!cursheet["!margins"]) default_margins(cursheet["!margins"] = {}, "xlml");
							if (!isNaN(+parsexmltag(Rn[0]).Margin)) cursheet["!margins"].header = +parsexmltag(Rn[0]).Margin;
							break;
						case "footer":
							if (!cursheet["!margins"]) default_margins(cursheet["!margins"] = {}, "xlml");
							if (!isNaN(+parsexmltag(Rn[0]).Margin)) cursheet["!margins"].footer = +parsexmltag(Rn[0]).Margin;
							break;
						case "pagemargins":
							var pagemargins = parsexmltag(Rn[0]);
							if (!cursheet["!margins"]) default_margins(cursheet["!margins"] = {}, "xlml");
							if (!isNaN(+pagemargins.Top)) cursheet["!margins"].top = +pagemargins.Top;
							if (!isNaN(+pagemargins.Left)) cursheet["!margins"].left = +pagemargins.Left;
							if (!isNaN(+pagemargins.Right)) cursheet["!margins"].right = +pagemargins.Right;
							if (!isNaN(+pagemargins.Bottom)) cursheet["!margins"].bottom = +pagemargins.Bottom;
							break;
						case "displayrighttoleft":
							if (!Workbook.Views) Workbook.Views = [];
							if (!Workbook.Views[0]) Workbook.Views[0] = {};
							Workbook.Views[0].RTL = true;
							break;
						case "freezepanes": break;
						case "frozennosplit": break;
						case "splithorizontal":
						case "splitvertical": break;
						case "donotdisplaygridlines": break;
						case "activerow": break;
						case "activecol": break;
						case "toprowbottompane": break;
						case "leftcolumnrightpane": break;
						case "unsynced": break;
						case "print": break;
						case "printerrors": break;
						case "panes": break;
						case "scale": break;
						case "pane": break;
						case "number": break;
						case "layout": break;
						case "pagesetup": break;
						case "selected": break;
						case "protectobjects": break;
						case "enableselection": break;
						case "protectscenarios": break;
						case "validprinterinfo": break;
						case "horizontalresolution": break;
						case "verticalresolution": break;
						case "numberofcopies": break;
						case "activepane": break;
						case "toprowvisible": break;
						case "leftcolumnvisible": break;
						case "fittopage": break;
						case "rangeselection": break;
						case "papersizeindex": break;
						case "pagelayoutzoom": break;
						case "pagebreakzoom": break;
						case "filteron": break;
						case "fitwidth": break;
						case "fitheight": break;
						case "commentslayout": break;
						case "zoom": break;
						case "lefttoright": break;
						case "gridlines": break;
						case "allowsort": break;
						case "allowfilter": break;
						case "allowinsertrows": break;
						case "allowdeleterows": break;
						case "allowinsertcols": break;
						case "allowdeletecols": break;
						case "allowinserthyperlinks": break;
						case "allowformatcells": break;
						case "allowsizecols": break;
						case "allowsizerows": break;
						case "nosummaryrowsbelowdetail":
							if (!cursheet["!outline"]) cursheet["!outline"] = {};
							cursheet["!outline"].above = true;
							break;
						case "tabcolorindex": break;
						case "donotdisplayheadings": break;
						case "showpagelayoutzoom": break;
						case "nosummarycolumnsrightdetail":
							if (!cursheet["!outline"]) cursheet["!outline"] = {};
							cursheet["!outline"].left = true;
							break;
						case "blackandwhite": break;
						case "donotdisplayzeros": break;
						case "displaypagebreak": break;
						case "rowcolheadings": break;
						case "donotdisplayoutline": break;
						case "noorientation": break;
						case "allowusepivottables": break;
						case "zeroheight": break;
						case "viewablerange": break;
						case "selection": break;
						case "protectcontents": break;
						default: seen = false;
					}
					break;
				case "pivottable":
				case "pivotcache":
					switch (Rn[3]) {
						case "immediateitemsondrop": break;
						case "showpagemultipleitemlabel": break;
						case "compactrowindent": break;
						case "location": break;
						case "pivotfield": break;
						case "orientation": break;
						case "layoutform": break;
						case "layoutsubtotallocation": break;
						case "layoutcompactrow": break;
						case "position": break;
						case "pivotitem": break;
						case "datatype": break;
						case "datafield": break;
						case "sourcename": break;
						case "parentfield": break;
						case "ptlineitems": break;
						case "ptlineitem": break;
						case "countofsameitems": break;
						case "item": break;
						case "itemtype": break;
						case "ptsource": break;
						case "cacheindex": break;
						case "consolidationreference": break;
						case "filename": break;
						case "reference": break;
						case "nocolumngrand": break;
						case "norowgrand": break;
						case "blanklineafteritems": break;
						case "hidden": break;
						case "subtotal": break;
						case "basefield": break;
						case "mapchilditems": break;
						case "function": break;
						case "refreshonfileopen": break;
						case "printsettitles": break;
						case "mergelabels": break;
						case "defaultversion": break;
						case "refreshname": break;
						case "refreshdate": break;
						case "refreshdatecopy": break;
						case "versionlastrefresh": break;
						case "versionlastupdate": break;
						case "versionupdateablemin": break;
						case "versionrefreshablemin": break;
						case "calculation": break;
						default: seen = false;
					}
					break;
				case "pagebreaks":
					switch (Rn[3]) {
						case "colbreaks": break;
						case "colbreak": break;
						case "rowbreaks": break;
						case "rowbreak": break;
						case "colstart": break;
						case "colend": break;
						case "rowend": break;
						default: seen = false;
					}
					break;
				case "autofilter":
					switch (Rn[3]) {
						case "autofiltercolumn": break;
						case "autofiltercondition": break;
						case "autofilterand": break;
						case "autofilteror": break;
						default: seen = false;
					}
					break;
				case "querytable":
					switch (Rn[3]) {
						case "id": break;
						case "autoformatfont": break;
						case "autoformatpattern": break;
						case "querysource": break;
						case "querytype": break;
						case "enableredirections": break;
						case "refreshedinxl9": break;
						case "urlstring": break;
						case "htmltables": break;
						case "connection": break;
						case "commandtext": break;
						case "refreshinfo": break;
						case "notitles": break;
						case "nextid": break;
						case "columninfo": break;
						case "overwritecells": break;
						case "donotpromptforfile": break;
						case "textwizardsettings": break;
						case "source": break;
						case "number": break;
						case "decimal": break;
						case "thousandseparator": break;
						case "trailingminusnumbers": break;
						case "formatsettings": break;
						case "fieldtype": break;
						case "delimiters": break;
						case "tab": break;
						case "comma": break;
						case "autoformatname": break;
						case "versionlastedit": break;
						case "versionlastrefresh": break;
						default: seen = false;
					}
					break;
				case "datavalidation":
					switch (Rn[3]) {
						case "range": break;
						case "type": break;
						case "min": break;
						case "max": break;
						case "sort": break;
						case "descending": break;
						case "order": break;
						case "casesensitive": break;
						case "value": break;
						case "errorstyle": break;
						case "errormessage": break;
						case "errortitle": break;
						case "inputmessage": break;
						case "inputtitle": break;
						case "combohide": break;
						case "inputhide": break;
						case "condition": break;
						case "qualifier": break;
						case "useblank": break;
						case "value1": break;
						case "value2": break;
						case "format": break;
						case "cellrangelist": break;
						default: seen = false;
					}
					break;
				case "sorting":
				case "conditionalformatting":
					switch (Rn[3]) {
						case "range": break;
						case "type": break;
						case "min": break;
						case "max": break;
						case "sort": break;
						case "descending": break;
						case "order": break;
						case "casesensitive": break;
						case "value": break;
						case "errorstyle": break;
						case "errormessage": break;
						case "errortitle": break;
						case "cellrangelist": break;
						case "inputmessage": break;
						case "inputtitle": break;
						case "combohide": break;
						case "inputhide": break;
						case "condition": break;
						case "qualifier": break;
						case "useblank": break;
						case "value1": break;
						case "value2": break;
						case "format": break;
						default: seen = false;
					}
					break;
				case "mapinfo":
				case "schema":
				case "data":
					switch (Rn[3]) {
						case "map": break;
						case "entry": break;
						case "range": break;
						case "xpath": break;
						case "field": break;
						case "xsdtype": break;
						case "filteron": break;
						case "aggregate": break;
						case "elementtype": break;
						case "attributetype": break;
						case "schema":
						case "element":
						case "complextype":
						case "datatype":
						case "all":
						case "attribute":
						case "extends": break;
						case "row": break;
						default: seen = false;
					}
					break;
				case "smarttags": break;
				default: seen = false;
			}
			if (seen) break;
			if (Rn[3].match(/!\[CDATA/)) break;
			if (!state[state.length - 1][1]) throw "Unrecognized tag: " + Rn[3] + "|" + state.join("|");
			if (state[state.length - 1][0] === "customdocumentproperties") {
				if (Rn[0].slice(-2) === "/>") break;
				else if (Rn[1] === "/") xlml_set_custprop(Custprops, raw_Rn3, cp, str.slice(pidx, Rn.index));
				else {
					cp = Rn;
					pidx = Rn.index + Rn[0].length;
				}
				break;
			}
			if (opts.WTF) throw "Unrecognized tag: " + Rn[3] + "|" + state.join("|");
	}
	var out = {};
	if (!opts.bookSheets && !opts.bookProps) out.Sheets = sheets;
	out.SheetNames = sheetnames;
	out.Workbook = Workbook;
	out.SSF = dup(table_fmt);
	out.Props = Props;
	out.Custprops = Custprops;
	return out;
}
function parse_xlml(data, opts) {
	fix_read_opts(opts = opts || {});
	switch (opts.type || "base64") {
		case "base64": return parse_xlml_xml(Base64_decode(data), opts);
		case "binary":
		case "buffer":
		case "file": return parse_xlml_xml(data, opts);
		case "array": return parse_xlml_xml(a2s(data), opts);
	}
}
function parse_compobj(obj) {
	var v = {};
	var o = obj.content;
	o.l = 28;
	v.AnsiUserType = o.read_shift(0, "lpstr-ansi");
	v.AnsiClipboardFormat = parse_ClipboardFormatOrAnsiString(o);
	if (o.length - o.l <= 4) return v;
	var m = o.read_shift(4);
	if (m == 0 || m > 40) return v;
	o.l -= 4;
	v.Reserved1 = o.read_shift(0, "lpstr-ansi");
	if (o.length - o.l <= 4) return v;
	m = o.read_shift(4);
	if (m !== 0x71b239f4) return v;
	v.UnicodeClipboardFormat = parse_ClipboardFormatOrUnicodeString(o);
	m = o.read_shift(4);
	if (m == 0 || m > 40) return v;
	o.l -= 4;
	v.Reserved2 = o.read_shift(0, "lpwstr");
}
var CONTINUE_RT = [
	60,
	1084,
	2066,
	2165,
	2175
];
function slurp(RecordType, R, blob, length, opts) {
	var l = length;
	var bufs = [];
	var d = blob.slice(blob.l, blob.l + l);
	if (opts && opts.enc && opts.enc.insitu && d.length > 0) switch (RecordType) {
		case 9:
		case 521:
		case 1033:
		case 2057:
		case 47:
		case 405:
		case 225:
		case 406:
		case 312:
		case 404:
		case 10: break;
		case 133: break;
		default: opts.enc.insitu(d);
	}
	bufs.push(d);
	blob.l += l;
	var nextrt = __readUInt16LE(blob, blob.l), next = XLSRecordEnum[nextrt];
	var start = 0;
	while (next != null && CONTINUE_RT.indexOf(nextrt) > -1) {
		l = __readUInt16LE(blob, blob.l + 2);
		start = blob.l + 4;
		if (nextrt == 2066) start += 4;
		else if (nextrt == 2165 || nextrt == 2175) start += 12;
		d = blob.slice(start, blob.l + 4 + l);
		bufs.push(d);
		blob.l += 4 + l;
		next = XLSRecordEnum[nextrt = __readUInt16LE(blob, blob.l)];
	}
	var b = bconcat(bufs);
	prep_blob(b, 0);
	var ll = 0;
	b.lens = [];
	for (var j = 0; j < bufs.length; ++j) {
		b.lens.push(ll);
		ll += bufs[j].length;
	}
	if (b.length < length) throw "XLS Record 0x" + RecordType.toString(16) + " Truncated: " + b.length + " < " + length;
	return R.f(b, b.length, opts);
}
function safe_format_xf(p, opts, date1904) {
	if (p.t === "z") return;
	if (!p.XF) return;
	var fmtid = 0;
	try {
		fmtid = p.z || p.XF.numFmtId || 0;
		if (opts.cellNF) p.z = table_fmt[fmtid];
	} catch (e) {
		if (opts.WTF) throw e;
	}
	if (!opts || opts.cellText !== false) try {
		if (p.t === "e") p.w = p.w || BErr[p.v];
		else if (fmtid === 0 || fmtid == "General") {
			if (p.t === "n") {
				if ((p.v | 0) === p.v) p.w = p.v.toString(10);
				else p.w = SSF_general_num(p.v);
			} else p.w = SSF_general(p.v);
		} else p.w = SSF_format(fmtid, p.v, {
			date1904: !!date1904,
			dateNF: opts && opts.dateNF
		});
	} catch (e) {
		if (opts.WTF) throw e;
	}
	if (opts.cellDates && fmtid && p.t == "n" && fmt_is_date(table_fmt[fmtid] || String(fmtid))) {
		var _d = SSF_parse_date_code(p.v);
		if (_d) {
			p.t = "d";
			p.v = new Date(_d.y, _d.m - 1, _d.d, _d.H, _d.M, _d.S, _d.u);
		}
	}
}
function make_cell(val, ixfe, t) {
	return {
		v: val,
		ixfe,
		t
	};
}
function parse_workbook(blob, options) {
	var wb = { opts: {} };
	var Sheets = {};
	if (DENSE != null && options.dense == null) options.dense = DENSE;
	var out = options.dense ? [] : {};
	var Directory = {};
	var range = {};
	var last_formula = null;
	var sst = [];
	var cur_sheet = "";
	var Preamble = {};
	var lastcell, last_cell = "", cc, cmnt, rngC, rngR;
	var sharedf = {};
	var arrayf = [];
	var temp_val;
	var country;
	var XFs = [];
	var palette = [];
	var Workbook = {
		Sheets: [],
		WBProps: { date1904: false },
		Views: [{}]
	}, wsprops = {};
	var get_rgb = function getrgb(icv) {
		if (icv < 8) return XLSIcv[icv];
		if (icv < 64) return palette[icv - 8] || XLSIcv[icv];
		return XLSIcv[icv];
	};
	var process_cell_style = function pcs(cell, line, options) {
		var xfd = line.XF.data;
		if (!xfd || !xfd.patternType || !options || !options.cellStyles) return;
		line.s = {};
		line.s.patternType = xfd.patternType;
		var t;
		if (t = rgb2Hex(get_rgb(xfd.icvFore))) line.s.fgColor = { rgb: t };
		if (t = rgb2Hex(get_rgb(xfd.icvBack))) line.s.bgColor = { rgb: t };
	};
	var addcell = function addcell(cell, line, options) {
		if (file_depth > 1) return;
		if (options.sheetRows && cell.r >= options.sheetRows) return;
		if (options.cellStyles && line.XF && line.XF.data) process_cell_style(cell, line, options);
		delete line.ixfe;
		delete line.XF;
		lastcell = cell;
		last_cell = encode_cell(cell);
		if (!range || !range.s || !range.e) range = {
			s: {
				r: 0,
				c: 0
			},
			e: {
				r: 0,
				c: 0
			}
		};
		if (cell.r < range.s.r) range.s.r = cell.r;
		if (cell.c < range.s.c) range.s.c = cell.c;
		if (cell.r + 1 > range.e.r) range.e.r = cell.r + 1;
		if (cell.c + 1 > range.e.c) range.e.c = cell.c + 1;
		if (options.cellFormula && line.f) for (var afi = 0; afi < arrayf.length; ++afi) {
			if (arrayf[afi][0].s.c > cell.c || arrayf[afi][0].s.r > cell.r) continue;
			if (arrayf[afi][0].e.c < cell.c || arrayf[afi][0].e.r < cell.r) continue;
			line.F = encode_range(arrayf[afi][0]);
			if (arrayf[afi][0].s.c != cell.c || arrayf[afi][0].s.r != cell.r) delete line.f;
			if (line.f) line.f = "" + stringify_formula(arrayf[afi][1], range, cell, supbooks, opts);
			break;
		}
		if (options.dense) {
			if (!out[cell.r]) out[cell.r] = [];
			out[cell.r][cell.c] = line;
		} else out[last_cell] = line;
	};
	var opts = {
		enc: false,
		sbcch: 0,
		snames: [],
		sharedf,
		arrayf,
		rrtabid: [],
		lastuser: "",
		biff: 8,
		codepage: 0,
		winlocked: 0,
		cellStyles: !!options && !!options.cellStyles,
		WTF: !!options && !!options.wtf
	};
	if (options.password) opts.password = options.password;
	var themes;
	var merges = [];
	var objects = [];
	var colinfo = [], rowinfo = [];
	var seencol = false;
	var supbooks = [];
	supbooks.SheetNames = opts.snames;
	supbooks.sharedf = opts.sharedf;
	supbooks.arrayf = opts.arrayf;
	supbooks.names = [];
	supbooks.XTI = [];
	var last_RT = 0;
	var file_depth = 0;
	var BIFF2Fmt = 0, BIFF2FmtTable = [];
	var FilterDatabases = [];
	var last_lbl;
	opts.codepage = 1200;
	set_cp(1200);
	var seen_codepage = false;
	while (blob.l < blob.length - 1) {
		var s = blob.l;
		var RecordType = blob.read_shift(2);
		if (RecordType === 0 && last_RT === 10) break;
		var length = blob.l === blob.length ? 0 : blob.read_shift(2);
		var R = XLSRecordEnum[RecordType];
		if (R && R.f) {
			if (options.bookSheets) {
				if (last_RT === 133 && RecordType !== 133) break;
			}
			last_RT = RecordType;
			if (R.r === 2 || R.r == 12) {
				var rt = blob.read_shift(2);
				length -= 2;
				if (!opts.enc && rt !== RecordType && ((rt & 255) << 8 | rt >> 8) !== RecordType) throw new Error("rt mismatch: " + rt + "!=" + RecordType);
				if (R.r == 12) {
					blob.l += 10;
					length -= 10;
				}
			}
			var val = {};
			if (RecordType === 10) val = R.f(blob, length, opts);
			else val = slurp(RecordType, R, blob, length, opts);
			if (file_depth == 0 && [
				9,
				521,
				1033,
				2057
			].indexOf(last_RT) === -1) continue;
			switch (RecordType) {
				case 34:
					wb.opts.Date1904 = Workbook.WBProps.date1904 = val;
					break;
				case 134:
					wb.opts.WriteProtect = true;
					break;
				case 47:
					if (!opts.enc) blob.l = 0;
					opts.enc = val;
					if (!options.password) throw new Error("File is password-protected");
					if (val.valid == null) throw new Error("Encryption scheme unsupported");
					if (!val.valid) throw new Error("Password is incorrect");
					break;
				case 92:
					opts.lastuser = val;
					break;
				case 66:
					var cpval = Number(val);
					switch (cpval) {
						case 21010:
							cpval = 1200;
							break;
						case 32768:
							cpval = 1e4;
							break;
						case 32769: cpval = 1252;
					}
					set_cp(opts.codepage = cpval);
					seen_codepage = true;
					break;
				case 317:
					opts.rrtabid = val;
					break;
				case 25:
					opts.winlocked = val;
					break;
				case 439:
					wb.opts["RefreshAll"] = val;
					break;
				case 12:
					wb.opts["CalcCount"] = val;
					break;
				case 16:
					wb.opts["CalcDelta"] = val;
					break;
				case 17:
					wb.opts["CalcIter"] = val;
					break;
				case 13:
					wb.opts["CalcMode"] = val;
					break;
				case 14:
					wb.opts["CalcPrecision"] = val;
					break;
				case 95:
					wb.opts["CalcSaveRecalc"] = val;
					break;
				case 15:
					opts.CalcRefMode = val;
					break;
				case 2211:
					wb.opts.FullCalc = val;
					break;
				case 129:
					if (val.fDialog) out["!type"] = "dialog";
					if (!val.fBelow) (out["!outline"] || (out["!outline"] = {})).above = true;
					if (!val.fRight) (out["!outline"] || (out["!outline"] = {})).left = true;
					break;
				case 224:
					XFs.push(val);
					break;
				case 430:
					supbooks.push([val]);
					supbooks[supbooks.length - 1].XTI = [];
					break;
				case 35:
				case 547:
					supbooks[supbooks.length - 1].push(val);
					break;
				case 24:
				case 536:
					last_lbl = {
						Name: val.Name,
						Ref: stringify_formula(val.rgce, range, null, supbooks, opts)
					};
					if (val.itab > 0) last_lbl.Sheet = val.itab - 1;
					supbooks.names.push(last_lbl);
					if (!supbooks[0]) {
						supbooks[0] = [];
						supbooks[0].XTI = [];
					}
					supbooks[supbooks.length - 1].push(val);
					if (val.Name == "_xlnm._FilterDatabase" && val.itab > 0) {
						if (val.rgce && val.rgce[0] && val.rgce[0][0] && val.rgce[0][0][0] == "PtgArea3d") FilterDatabases[val.itab - 1] = { ref: encode_range(val.rgce[0][0][1][2]) };
					}
					break;
				case 22:
					opts.ExternCount = val;
					break;
				case 23:
					if (supbooks.length == 0) {
						supbooks[0] = [];
						supbooks[0].XTI = [];
					}
					supbooks[supbooks.length - 1].XTI = supbooks[supbooks.length - 1].XTI.concat(val);
					supbooks.XTI = supbooks.XTI.concat(val);
					break;
				case 2196:
					if (opts.biff < 8) break;
					if (last_lbl != null) last_lbl.Comment = val[1];
					break;
				case 18:
					out["!protect"] = val;
					break;
				case 19:
					if (val !== 0 && opts.WTF) console.error("Password verifier: " + val);
					break;
				case 133:
					Directory[val.pos] = val;
					opts.snames.push(val.name);
					break;
				case 10:
					if (--file_depth) break;
					if (range.e) {
						if (range.e.r > 0 && range.e.c > 0) {
							range.e.r--;
							range.e.c--;
							out["!ref"] = encode_range(range);
							if (options.sheetRows && options.sheetRows <= range.e.r) {
								var tmpri = range.e.r;
								range.e.r = options.sheetRows - 1;
								out["!fullref"] = out["!ref"];
								out["!ref"] = encode_range(range);
								range.e.r = tmpri;
							}
							range.e.r++;
							range.e.c++;
						}
						if (merges.length > 0) out["!merges"] = merges;
						if (objects.length > 0) out["!objects"] = objects;
						if (colinfo.length > 0) out["!cols"] = colinfo;
						if (rowinfo.length > 0) out["!rows"] = rowinfo;
						Workbook.Sheets.push(wsprops);
					}
					if (cur_sheet === "") Preamble = out;
					else Sheets[cur_sheet] = out;
					out = options.dense ? [] : {};
					break;
				case 9:
				case 521:
				case 1033:
				case 2057:
					if (opts.biff === 8) opts.biff = {
						9: 2,
						521: 3,
						1033: 4
					}[RecordType] || {
						512: 2,
						768: 3,
						1024: 4,
						1280: 5,
						1536: 8,
						2: 2,
						7: 2
					}[val.BIFFVer] || 8;
					opts.biffguess = val.BIFFVer == 0;
					if (val.BIFFVer == 0 && val.dt == 4096) {
						opts.biff = 5;
						seen_codepage = true;
						set_cp(opts.codepage = 28591);
					}
					if (opts.biff == 8 && val.BIFFVer == 0 && val.dt == 16) opts.biff = 2;
					if (file_depth++) break;
					out = options.dense ? [] : {};
					if (opts.biff < 8 && !seen_codepage) {
						seen_codepage = true;
						set_cp(opts.codepage = options.codepage || 1252);
					}
					if (opts.biff < 5 || val.BIFFVer == 0 && val.dt == 4096) {
						if (cur_sheet === "") cur_sheet = "Sheet1";
						range = {
							s: {
								r: 0,
								c: 0
							},
							e: {
								r: 0,
								c: 0
							}
						};
						var fakebs8 = {
							pos: blob.l - length,
							name: cur_sheet
						};
						Directory[fakebs8.pos] = fakebs8;
						opts.snames.push(cur_sheet);
					} else cur_sheet = (Directory[s] || { name: "" }).name;
					if (val.dt == 32) out["!type"] = "chart";
					if (val.dt == 64) out["!type"] = "macro";
					merges = [];
					objects = [];
					opts.arrayf = arrayf = [];
					colinfo = [];
					rowinfo = [];
					seencol = false;
					wsprops = {
						Hidden: (Directory[s] || { hs: 0 }).hs,
						name: cur_sheet
					};
					break;
				case 515:
				case 3:
				case 2:
					if (out["!type"] == "chart") {
						if (options.dense ? (out[val.r] || [])[val.c] : out[encode_cell({
							c: val.c,
							r: val.r
						})]) ++val.c;
					}
					temp_val = {
						ixfe: val.ixfe,
						XF: XFs[val.ixfe] || {},
						v: val.val,
						t: "n"
					};
					if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
					safe_format_xf(temp_val, options, wb.opts.Date1904);
					addcell({
						c: val.c,
						r: val.r
					}, temp_val, options);
					break;
				case 5:
				case 517:
					temp_val = {
						ixfe: val.ixfe,
						XF: XFs[val.ixfe],
						v: val.val,
						t: val.t
					};
					if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
					safe_format_xf(temp_val, options, wb.opts.Date1904);
					addcell({
						c: val.c,
						r: val.r
					}, temp_val, options);
					break;
				case 638:
					temp_val = {
						ixfe: val.ixfe,
						XF: XFs[val.ixfe],
						v: val.rknum,
						t: "n"
					};
					if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
					safe_format_xf(temp_val, options, wb.opts.Date1904);
					addcell({
						c: val.c,
						r: val.r
					}, temp_val, options);
					break;
				case 189:
					for (var j = val.c; j <= val.C; ++j) {
						var ixfe = val.rkrec[j - val.c][0];
						temp_val = {
							ixfe,
							XF: XFs[ixfe],
							v: val.rkrec[j - val.c][1],
							t: "n"
						};
						if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
						safe_format_xf(temp_val, options, wb.opts.Date1904);
						addcell({
							c: j,
							r: val.r
						}, temp_val, options);
					}
					break;
				case 6:
				case 518:
				case 1030:
					if (val.val == "String") {
						last_formula = val;
						break;
					}
					temp_val = make_cell(val.val, val.cell.ixfe, val.tt);
					temp_val.XF = XFs[temp_val.ixfe];
					if (options.cellFormula) {
						var _f = val.formula;
						if (_f && _f[0] && _f[0][0] && _f[0][0][0] == "PtgExp") {
							var _fr = _f[0][0][1][0], _fc = _f[0][0][1][1];
							var _fe = encode_cell({
								r: _fr,
								c: _fc
							});
							if (sharedf[_fe]) temp_val.f = "" + stringify_formula(val.formula, range, val.cell, supbooks, opts);
							else temp_val.F = ((options.dense ? (out[_fr] || [])[_fc] : out[_fe]) || {}).F;
						} else temp_val.f = "" + stringify_formula(val.formula, range, val.cell, supbooks, opts);
					}
					if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
					safe_format_xf(temp_val, options, wb.opts.Date1904);
					addcell(val.cell, temp_val, options);
					last_formula = val;
					break;
				case 7:
				case 519:
					if (last_formula) {
						last_formula.val = val;
						temp_val = make_cell(val, last_formula.cell.ixfe, "s");
						temp_val.XF = XFs[temp_val.ixfe];
						if (options.cellFormula) temp_val.f = "" + stringify_formula(last_formula.formula, range, last_formula.cell, supbooks, opts);
						if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
						safe_format_xf(temp_val, options, wb.opts.Date1904);
						addcell(last_formula.cell, temp_val, options);
						last_formula = null;
					} else throw new Error("String record expects Formula");
					break;
				case 33:
				case 545:
					arrayf.push(val);
					var _arraystart = encode_cell(val[0].s);
					cc = options.dense ? (out[val[0].s.r] || [])[val[0].s.c] : out[_arraystart];
					if (options.cellFormula && cc) {
						if (!last_formula) break;
						if (!_arraystart || !cc) break;
						cc.f = "" + stringify_formula(val[1], range, val[0], supbooks, opts);
						cc.F = encode_range(val[0]);
					}
					break;
				case 1212:
					if (!options.cellFormula) break;
					if (last_cell) {
						if (!last_formula) break;
						sharedf[encode_cell(last_formula.cell)] = val[0];
						cc = options.dense ? (out[last_formula.cell.r] || [])[last_formula.cell.c] : out[encode_cell(last_formula.cell)];
						(cc || {}).f = "" + stringify_formula(val[0], range, lastcell, supbooks, opts);
					}
					break;
				case 253:
					temp_val = make_cell(sst[val.isst].t, val.ixfe, "s");
					if (sst[val.isst].h) temp_val.h = sst[val.isst].h;
					temp_val.XF = XFs[temp_val.ixfe];
					if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
					safe_format_xf(temp_val, options, wb.opts.Date1904);
					addcell({
						c: val.c,
						r: val.r
					}, temp_val, options);
					break;
				case 513:
					if (options.sheetStubs) {
						temp_val = {
							ixfe: val.ixfe,
							XF: XFs[val.ixfe],
							t: "z"
						};
						if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
						safe_format_xf(temp_val, options, wb.opts.Date1904);
						addcell({
							c: val.c,
							r: val.r
						}, temp_val, options);
					}
					break;
				case 190:
					if (options.sheetStubs) for (var _j = val.c; _j <= val.C; ++_j) {
						var _ixfe = val.ixfe[_j - val.c];
						temp_val = {
							ixfe: _ixfe,
							XF: XFs[_ixfe],
							t: "z"
						};
						if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
						safe_format_xf(temp_val, options, wb.opts.Date1904);
						addcell({
							c: _j,
							r: val.r
						}, temp_val, options);
					}
					break;
				case 214:
				case 516:
				case 4:
					temp_val = make_cell(val.val, val.ixfe, "s");
					temp_val.XF = XFs[temp_val.ixfe];
					if (BIFF2Fmt > 0) temp_val.z = BIFF2FmtTable[temp_val.ixfe >> 8 & 63];
					safe_format_xf(temp_val, options, wb.opts.Date1904);
					addcell({
						c: val.c,
						r: val.r
					}, temp_val, options);
					break;
				case 0:
				case 512:
					if (file_depth === 1) range = val;
					break;
				case 252:
					sst = val;
					break;
				case 1054:
					if (opts.biff == 4) {
						BIFF2FmtTable[BIFF2Fmt++] = val[1];
						for (var b4idx = 0; b4idx < BIFF2Fmt + 163; ++b4idx) if (table_fmt[b4idx] == val[1]) break;
						if (b4idx >= 163) SSF_load(val[1], BIFF2Fmt + 163);
					} else SSF_load(val[1], val[0]);
					break;
				case 30:
					BIFF2FmtTable[BIFF2Fmt++] = val;
					for (var b2idx = 0; b2idx < BIFF2Fmt + 163; ++b2idx) if (table_fmt[b2idx] == val) break;
					if (b2idx >= 163) SSF_load(val, BIFF2Fmt + 163);
					break;
				case 229:
					merges = merges.concat(val);
					break;
				case 93:
					objects[val.cmo[0]] = opts.lastobj = val;
					break;
				case 438:
					opts.lastobj.TxO = val;
					break;
				case 127:
					opts.lastobj.ImData = val;
					break;
				case 440:
					for (rngR = val[0].s.r; rngR <= val[0].e.r; ++rngR) for (rngC = val[0].s.c; rngC <= val[0].e.c; ++rngC) {
						cc = options.dense ? (out[rngR] || [])[rngC] : out[encode_cell({
							c: rngC,
							r: rngR
						})];
						if (cc) cc.l = val[1];
					}
					break;
				case 2048:
					for (rngR = val[0].s.r; rngR <= val[0].e.r; ++rngR) for (rngC = val[0].s.c; rngC <= val[0].e.c; ++rngC) {
						cc = options.dense ? (out[rngR] || [])[rngC] : out[encode_cell({
							c: rngC,
							r: rngR
						})];
						if (cc && cc.l) cc.l.Tooltip = val[1];
					}
					break;
				case 28:
					if (opts.biff <= 5 && opts.biff >= 2) break;
					cc = options.dense ? (out[val[0].r] || [])[val[0].c] : out[encode_cell(val[0])];
					var noteobj = objects[val[2]];
					if (!cc) {
						if (options.dense) {
							if (!out[val[0].r]) out[val[0].r] = [];
							cc = out[val[0].r][val[0].c] = { t: "z" };
						} else cc = out[encode_cell(val[0])] = { t: "z" };
						range.e.r = Math.max(range.e.r, val[0].r);
						range.s.r = Math.min(range.s.r, val[0].r);
						range.e.c = Math.max(range.e.c, val[0].c);
						range.s.c = Math.min(range.s.c, val[0].c);
					}
					if (!cc.c) cc.c = [];
					cmnt = {
						a: val[1],
						t: noteobj.TxO.t
					};
					cc.c.push(cmnt);
					break;
				case 2173:
					update_xfext(XFs[val.ixfe], val.ext);
					break;
				case 125:
					if (!opts.cellStyles) break;
					while (val.e >= val.s) {
						colinfo[val.e--] = {
							width: val.w / 256,
							level: val.level || 0,
							hidden: !!(val.flags & 1)
						};
						if (!seencol) {
							seencol = true;
							find_mdw_colw(val.w / 256);
						}
						process_col(colinfo[val.e + 1]);
					}
					break;
				case 520:
					var rowobj = {};
					if (val.level != null) {
						rowinfo[val.r] = rowobj;
						rowobj.level = val.level;
					}
					if (val.hidden) {
						rowinfo[val.r] = rowobj;
						rowobj.hidden = true;
					}
					if (val.hpt) {
						rowinfo[val.r] = rowobj;
						rowobj.hpt = val.hpt;
						rowobj.hpx = pt2px(val.hpt);
					}
					break;
				case 38:
				case 39:
				case 40:
				case 41:
					if (!out["!margins"]) default_margins(out["!margins"] = {});
					out["!margins"][{
						38: "left",
						39: "right",
						40: "top",
						41: "bottom"
					}[RecordType]] = val;
					break;
				case 161:
					if (!out["!margins"]) default_margins(out["!margins"] = {});
					out["!margins"].header = val.header;
					out["!margins"].footer = val.footer;
					break;
				case 574:
					if (val.RTL) Workbook.Views[0].RTL = true;
					break;
				case 146:
					palette = val;
					break;
				case 2198:
					themes = val;
					break;
				case 140:
					country = val;
					break;
				case 442: if (!cur_sheet) Workbook.WBProps.CodeName = val || "ThisWorkbook";
				else wsprops.CodeName = val || wsprops.name;
			}
		} else {
			if (!R) console.error("Missing Info for XLS Record 0x" + RecordType.toString(16));
			blob.l += length;
		}
	}
	wb.SheetNames = keys(Directory).sort(function(a, b) {
		return Number(a) - Number(b);
	}).map(function(x) {
		return Directory[x].name;
	});
	if (!options.bookSheets) wb.Sheets = Sheets;
	if (!wb.SheetNames.length && Preamble["!ref"]) {
		wb.SheetNames.push("Sheet1");
		if (wb.Sheets) wb.Sheets["Sheet1"] = Preamble;
	} else wb.Preamble = Preamble;
	if (wb.Sheets) FilterDatabases.forEach(function(r, i) {
		wb.Sheets[wb.SheetNames[i]]["!autofilter"] = r;
	});
	wb.Strings = sst;
	wb.SSF = dup(table_fmt);
	if (opts.enc) wb.Encryption = opts.enc;
	if (themes) wb.Themes = themes;
	wb.Metadata = {};
	if (country !== void 0) wb.Metadata.Country = country;
	if (supbooks.names.length > 0) Workbook.Names = supbooks.names;
	wb.Workbook = Workbook;
	return wb;
}
var PSCLSID = {
	SI: "e0859ff2f94f6810ab9108002b27b3d9",
	DSI: "02d5cdd59c2e1b10939708002b2cf9ae",
	UDI: "05d5cdd59c2e1b10939708002b2cf9ae"
};
function parse_xls_props(cfb, props, o) {
	var DSI = CFB.find(cfb, "/!DocumentSummaryInformation");
	if (DSI && DSI.size > 0) try {
		var DocSummary = parse_PropertySetStream(DSI, DocSummaryPIDDSI, PSCLSID.DSI);
		for (var d in DocSummary) props[d] = DocSummary[d];
	} catch (e) {
		if (o.WTF) throw e;
	}
	var SI = CFB.find(cfb, "/!SummaryInformation");
	if (SI && SI.size > 0) try {
		var Summary = parse_PropertySetStream(SI, SummaryPIDSI, PSCLSID.SI);
		for (var s in Summary) if (props[s] == null) props[s] = Summary[s];
	} catch (e) {
		if (o.WTF) throw e;
	}
	if (props.HeadingPairs && props.TitlesOfParts) {
		load_props_pairs(props.HeadingPairs, props.TitlesOfParts, props, o);
		delete props.HeadingPairs;
		delete props.TitlesOfParts;
	}
}
function parse_xlscfb(cfb, options) {
	if (!options) options = {};
	fix_read_opts(options);
	reset_cp();
	if (options.codepage) set_ansi(options.codepage);
	var CompObj, WB;
	if (cfb.FullPaths) {
		if (CFB.find(cfb, "/encryption")) throw new Error("File is password-protected");
		CompObj = CFB.find(cfb, "!CompObj");
		WB = CFB.find(cfb, "/Workbook") || CFB.find(cfb, "/Book");
	} else {
		switch (options.type) {
			case "base64":
				cfb = s2a(Base64_decode(cfb));
				break;
			case "binary":
				cfb = s2a(cfb);
				break;
			case "buffer": break;
			case "array": if (!Array.isArray(cfb)) cfb = Array.prototype.slice.call(cfb);
		}
		prep_blob(cfb, 0);
		WB = { content: cfb };
	}
	var WorkbookP;
	var _data;
	if (CompObj) parse_compobj(CompObj);
	if (options.bookProps && !options.bookSheets) WorkbookP = {};
	else {
		var T = has_buf ? "buffer" : "array";
		if (WB && WB.content) WorkbookP = parse_workbook(WB.content, options);
		else if ((_data = CFB.find(cfb, "PerfectOffice_MAIN")) && _data.content) WorkbookP = WK_.to_workbook(_data.content, (options.type = T, options));
		else if ((_data = CFB.find(cfb, "NativeContent_MAIN")) && _data.content) WorkbookP = WK_.to_workbook(_data.content, (options.type = T, options));
		else if ((_data = CFB.find(cfb, "MN0")) && _data.content) throw new Error("Unsupported Works 4 for Mac file");
		else throw new Error("Cannot find Workbook stream");
		if (options.bookVBA && cfb.FullPaths && CFB.find(cfb, "/_VBA_PROJECT_CUR/VBA/dir")) WorkbookP.vbaraw = make_vba_xls(cfb);
	}
	var props = {};
	if (cfb.FullPaths) parse_xls_props(cfb, props, options);
	WorkbookP.Props = WorkbookP.Custprops = props;
	if (options.bookFiles) WorkbookP.cfb = cfb;
	return WorkbookP;
}
var XLSBRecordEnum = {
	0: { f: parse_BrtRowHdr },
	1: { f: parse_BrtCellBlank },
	2: { f: parse_BrtCellRk },
	3: { f: parse_BrtCellError },
	4: { f: parse_BrtCellBool },
	5: { f: parse_BrtCellReal },
	6: { f: parse_BrtCellSt },
	7: { f: parse_BrtCellIsst },
	8: { f: parse_BrtFmlaString },
	9: { f: parse_BrtFmlaNum },
	10: { f: parse_BrtFmlaBool },
	11: { f: parse_BrtFmlaError },
	12: { f: parse_BrtShortBlank },
	13: { f: parse_BrtShortRk },
	14: { f: parse_BrtShortError },
	15: { f: parse_BrtShortBool },
	16: { f: parse_BrtShortReal },
	17: { f: parse_BrtShortSt },
	18: { f: parse_BrtShortIsst },
	19: { f: parse_RichStr },
	20: {},
	21: {},
	22: {},
	23: {},
	24: {},
	25: {},
	26: {},
	27: {},
	28: {},
	29: {},
	30: {},
	31: {},
	32: {},
	33: {},
	34: {},
	35: { T: 1 },
	36: { T: -1 },
	37: { T: 1 },
	38: { T: -1 },
	39: { f: parse_BrtName },
	40: {},
	42: {},
	43: { f: parse_BrtFont },
	44: { f: parse_BrtFmt },
	45: { f: parse_BrtFill },
	46: { f: parse_BrtBorder },
	47: { f: parse_BrtXF },
	48: {},
	49: { f: parse_Int32LE },
	50: {},
	51: { f: parse_BrtMdb },
	52: { T: 1 },
	53: { T: -1 },
	54: { T: 1 },
	55: { T: -1 },
	56: { T: 1 },
	57: { T: -1 },
	58: {},
	59: {},
	60: { f: parse_ColInfo },
	62: { f: parse_BrtCellRString },
	63: { f: parse_BrtCalcChainItem$ },
	64: { f: parse_BrtDVal },
	65: {},
	66: {},
	67: {},
	68: {},
	69: {},
	70: {},
	128: {},
	129: { T: 1 },
	130: { T: -1 },
	131: {
		T: 1,
		f: parsenoop,
		p: 0
	},
	132: { T: -1 },
	133: { T: 1 },
	134: { T: -1 },
	135: { T: 1 },
	136: { T: -1 },
	137: {
		T: 1,
		f: parse_BrtBeginWsView
	},
	138: { T: -1 },
	139: { T: 1 },
	140: { T: -1 },
	141: { T: 1 },
	142: { T: -1 },
	143: { T: 1 },
	144: { T: -1 },
	145: { T: 1 },
	146: { T: -1 },
	147: { f: parse_BrtWsProp },
	148: {
		f: parse_BrtWsDim,
		p: 16
	},
	151: { f: parse_BrtPane },
	152: {},
	153: { f: parse_BrtWbProp },
	154: {},
	155: {},
	156: { f: parse_BrtBundleSh },
	157: {},
	158: {},
	159: {
		T: 1,
		f: parse_BrtBeginSst
	},
	160: { T: -1 },
	161: {
		T: 1,
		f: parse_UncheckedRfX
	},
	162: { T: -1 },
	163: { T: 1 },
	164: { T: -1 },
	165: { T: 1 },
	166: { T: -1 },
	167: {},
	168: {},
	169: {},
	170: {},
	171: {},
	172: { T: 1 },
	173: { T: -1 },
	174: {},
	175: {},
	176: { f: parse_BrtMergeCell },
	177: { T: 1 },
	178: { T: -1 },
	179: { T: 1 },
	180: { T: -1 },
	181: { T: 1 },
	182: { T: -1 },
	183: { T: 1 },
	184: { T: -1 },
	185: { T: 1 },
	186: { T: -1 },
	187: { T: 1 },
	188: { T: -1 },
	189: { T: 1 },
	190: { T: -1 },
	191: { T: 1 },
	192: { T: -1 },
	193: { T: 1 },
	194: { T: -1 },
	195: { T: 1 },
	196: { T: -1 },
	197: { T: 1 },
	198: { T: -1 },
	199: { T: 1 },
	200: { T: -1 },
	201: { T: 1 },
	202: { T: -1 },
	203: { T: 1 },
	204: { T: -1 },
	205: { T: 1 },
	206: { T: -1 },
	207: { T: 1 },
	208: { T: -1 },
	209: { T: 1 },
	210: { T: -1 },
	211: { T: 1 },
	212: { T: -1 },
	213: { T: 1 },
	214: { T: -1 },
	215: { T: 1 },
	216: { T: -1 },
	217: { T: 1 },
	218: { T: -1 },
	219: { T: 1 },
	220: { T: -1 },
	221: { T: 1 },
	222: { T: -1 },
	223: { T: 1 },
	224: { T: -1 },
	225: { T: 1 },
	226: { T: -1 },
	227: { T: 1 },
	228: { T: -1 },
	229: { T: 1 },
	230: { T: -1 },
	231: { T: 1 },
	232: { T: -1 },
	233: { T: 1 },
	234: { T: -1 },
	235: { T: 1 },
	236: { T: -1 },
	237: { T: 1 },
	238: { T: -1 },
	239: { T: 1 },
	240: { T: -1 },
	241: { T: 1 },
	242: { T: -1 },
	243: { T: 1 },
	244: { T: -1 },
	245: { T: 1 },
	246: { T: -1 },
	247: { T: 1 },
	248: { T: -1 },
	249: { T: 1 },
	250: { T: -1 },
	251: { T: 1 },
	252: { T: -1 },
	253: { T: 1 },
	254: { T: -1 },
	255: { T: 1 },
	256: { T: -1 },
	257: { T: 1 },
	258: { T: -1 },
	259: { T: 1 },
	260: { T: -1 },
	261: { T: 1 },
	262: { T: -1 },
	263: { T: 1 },
	264: { T: -1 },
	265: { T: 1 },
	266: { T: -1 },
	267: { T: 1 },
	268: { T: -1 },
	269: { T: 1 },
	270: { T: -1 },
	271: { T: 1 },
	272: { T: -1 },
	273: { T: 1 },
	274: { T: -1 },
	275: { T: 1 },
	276: { T: -1 },
	277: {},
	278: { T: 1 },
	279: { T: -1 },
	280: { T: 1 },
	281: { T: -1 },
	282: { T: 1 },
	283: { T: 1 },
	284: { T: -1 },
	285: { T: 1 },
	286: { T: -1 },
	287: { T: 1 },
	288: { T: -1 },
	289: { T: 1 },
	290: { T: -1 },
	291: { T: 1 },
	292: { T: -1 },
	293: { T: 1 },
	294: { T: -1 },
	295: { T: 1 },
	296: { T: -1 },
	297: { T: 1 },
	298: { T: -1 },
	299: { T: 1 },
	300: { T: -1 },
	301: { T: 1 },
	302: { T: -1 },
	303: { T: 1 },
	304: { T: -1 },
	305: { T: 1 },
	306: { T: -1 },
	307: { T: 1 },
	308: { T: -1 },
	309: { T: 1 },
	310: { T: -1 },
	311: { T: 1 },
	312: { T: -1 },
	313: { T: -1 },
	314: { T: 1 },
	315: { T: -1 },
	316: { T: 1 },
	317: { T: -1 },
	318: { T: 1 },
	319: { T: -1 },
	320: { T: 1 },
	321: { T: -1 },
	322: { T: 1 },
	323: { T: -1 },
	324: { T: 1 },
	325: { T: -1 },
	326: { T: 1 },
	327: { T: -1 },
	328: { T: 1 },
	329: { T: -1 },
	330: { T: 1 },
	331: { T: -1 },
	332: { T: 1 },
	333: { T: -1 },
	334: { T: 1 },
	335: { f: parse_BrtMdtinfo },
	336: { T: -1 },
	337: {
		f: parse_BrtBeginEsmdb,
		T: 1
	},
	338: { T: -1 },
	339: { T: 1 },
	340: { T: -1 },
	341: { T: 1 },
	342: { T: -1 },
	343: { T: 1 },
	344: { T: -1 },
	345: { T: 1 },
	346: { T: -1 },
	347: { T: 1 },
	348: { T: -1 },
	349: { T: 1 },
	350: { T: -1 },
	351: {},
	352: {},
	353: { T: 1 },
	354: { T: -1 },
	355: { f: parse_RelID },
	357: {},
	358: {},
	359: {},
	360: { T: 1 },
	361: {},
	362: { f: parse_ExternSheet },
	363: {},
	364: {},
	366: {},
	367: {},
	368: {},
	369: {},
	370: {},
	371: {},
	372: { T: 1 },
	373: { T: -1 },
	374: { T: 1 },
	375: { T: -1 },
	376: { T: 1 },
	377: { T: -1 },
	378: { T: 1 },
	379: { T: -1 },
	380: { T: 1 },
	381: { T: -1 },
	382: { T: 1 },
	383: { T: -1 },
	384: { T: 1 },
	385: { T: -1 },
	386: { T: 1 },
	387: { T: -1 },
	388: { T: 1 },
	389: { T: -1 },
	390: { T: 1 },
	391: { T: -1 },
	392: { T: 1 },
	393: { T: -1 },
	394: { T: 1 },
	395: { T: -1 },
	396: {},
	397: {},
	398: {},
	399: {},
	400: {},
	401: { T: 1 },
	403: {},
	404: {},
	405: {},
	406: {},
	407: {},
	408: {},
	409: {},
	410: {},
	411: {},
	412: {},
	413: {},
	414: {},
	415: {},
	416: {},
	417: {},
	418: {},
	419: {},
	420: {},
	421: {},
	422: { T: 1 },
	423: { T: 1 },
	424: { T: -1 },
	425: { T: -1 },
	426: { f: parse_BrtArrFmla },
	427: { f: parse_BrtShrFmla },
	428: {},
	429: { T: 1 },
	430: { T: -1 },
	431: { T: 1 },
	432: { T: -1 },
	433: { T: 1 },
	434: { T: -1 },
	435: { T: 1 },
	436: { T: -1 },
	437: { T: 1 },
	438: { T: -1 },
	439: { T: 1 },
	440: { T: -1 },
	441: { T: 1 },
	442: { T: -1 },
	443: { T: 1 },
	444: { T: -1 },
	445: { T: 1 },
	446: { T: -1 },
	447: { T: 1 },
	448: { T: -1 },
	449: { T: 1 },
	450: { T: -1 },
	451: { T: 1 },
	452: { T: -1 },
	453: { T: 1 },
	454: { T: -1 },
	455: { T: 1 },
	456: { T: -1 },
	457: { T: 1 },
	458: { T: -1 },
	459: { T: 1 },
	460: { T: -1 },
	461: { T: 1 },
	462: { T: -1 },
	463: { T: 1 },
	464: { T: -1 },
	465: { T: 1 },
	466: { T: -1 },
	467: { T: 1 },
	468: { T: -1 },
	469: { T: 1 },
	470: { T: -1 },
	471: {},
	472: {},
	473: { T: 1 },
	474: { T: -1 },
	475: {},
	476: { f: parse_BrtMargins },
	477: {},
	478: {},
	479: { T: 1 },
	480: { T: -1 },
	481: { T: 1 },
	482: { T: -1 },
	483: { T: 1 },
	484: { T: -1 },
	485: { f: parse_BrtWsFmtInfo },
	486: { T: 1 },
	487: { T: -1 },
	488: { T: 1 },
	489: { T: -1 },
	490: { T: 1 },
	491: { T: -1 },
	492: { T: 1 },
	493: { T: -1 },
	494: { f: parse_BrtHLink },
	495: { T: 1 },
	496: { T: -1 },
	497: { T: 1 },
	498: { T: -1 },
	499: {},
	500: { T: 1 },
	501: { T: -1 },
	502: { T: 1 },
	503: { T: -1 },
	504: {},
	505: { T: 1 },
	506: { T: -1 },
	507: {},
	508: { T: 1 },
	509: { T: -1 },
	510: { T: 1 },
	511: { T: -1 },
	512: {},
	513: {},
	514: { T: 1 },
	515: { T: -1 },
	516: { T: 1 },
	517: { T: -1 },
	518: { T: 1 },
	519: { T: -1 },
	520: { T: 1 },
	521: { T: -1 },
	522: {},
	523: {},
	524: {},
	525: {},
	526: {},
	527: {},
	528: { T: 1 },
	529: { T: -1 },
	530: { T: 1 },
	531: { T: -1 },
	532: { T: 1 },
	533: { T: -1 },
	534: {},
	535: {},
	536: {},
	537: {},
	538: { T: 1 },
	539: { T: -1 },
	540: { T: 1 },
	541: { T: -1 },
	542: { T: 1 },
	548: {},
	549: {},
	550: { f: parse_RelID },
	551: {},
	552: {},
	553: {},
	554: { T: 1 },
	555: { T: -1 },
	556: { T: 1 },
	557: { T: -1 },
	558: { T: 1 },
	559: { T: -1 },
	560: { T: 1 },
	561: { T: -1 },
	562: {},
	564: {},
	565: { T: 1 },
	566: { T: -1 },
	569: { T: 1 },
	570: { T: -1 },
	572: {},
	573: { T: 1 },
	574: { T: -1 },
	577: {},
	578: {},
	579: {},
	580: {},
	581: {},
	582: {},
	583: {},
	584: {},
	585: {},
	586: {},
	587: {},
	588: { T: -1 },
	589: {},
	590: { T: 1 },
	591: { T: -1 },
	592: { T: 1 },
	593: { T: -1 },
	594: { T: 1 },
	595: { T: -1 },
	596: {},
	597: { T: 1 },
	598: { T: -1 },
	599: { T: 1 },
	600: { T: -1 },
	601: { T: 1 },
	602: { T: -1 },
	603: { T: 1 },
	604: { T: -1 },
	605: { T: 1 },
	606: { T: -1 },
	607: {},
	608: { T: 1 },
	609: { T: -1 },
	610: {},
	611: { T: 1 },
	612: { T: -1 },
	613: { T: 1 },
	614: { T: -1 },
	615: { T: 1 },
	616: { T: -1 },
	617: { T: 1 },
	618: { T: -1 },
	619: { T: 1 },
	620: { T: -1 },
	625: {},
	626: { T: 1 },
	627: { T: -1 },
	628: { T: 1 },
	629: { T: -1 },
	630: { T: 1 },
	631: { T: -1 },
	632: { f: parse_BrtCommentAuthor },
	633: { T: 1 },
	634: { T: -1 },
	635: {
		T: 1,
		f: parse_BrtBeginComment
	},
	636: { T: -1 },
	637: { f: parse_BrtCommentText },
	638: { T: 1 },
	639: {},
	640: { T: -1 },
	641: { T: 1 },
	642: { T: -1 },
	643: { T: 1 },
	644: {},
	645: { T: -1 },
	646: { T: 1 },
	648: { T: 1 },
	649: {},
	650: { T: -1 },
	651: { f: parse_BrtCsProp },
	652: {},
	653: { T: 1 },
	654: { T: -1 },
	655: { T: 1 },
	656: { T: -1 },
	657: { T: 1 },
	658: { T: -1 },
	659: {},
	660: { T: 1 },
	661: {},
	662: { T: -1 },
	663: {},
	664: { T: 1 },
	665: {},
	666: { T: -1 },
	667: {},
	668: {},
	669: {},
	671: { T: 1 },
	672: { T: -1 },
	673: { T: 1 },
	674: { T: -1 },
	675: {},
	676: {},
	677: {},
	678: {},
	679: {},
	680: {},
	681: {},
	1024: {},
	1025: {},
	1026: { T: 1 },
	1027: { T: -1 },
	1028: { T: 1 },
	1029: { T: -1 },
	1030: {},
	1031: { T: 1 },
	1032: { T: -1 },
	1033: { T: 1 },
	1034: { T: -1 },
	1035: {},
	1036: {},
	1037: {},
	1038: { T: 1 },
	1039: { T: -1 },
	1040: {},
	1041: { T: 1 },
	1042: { T: -1 },
	1043: {},
	1044: {},
	1045: {},
	1046: { T: 1 },
	1047: { T: -1 },
	1048: { T: 1 },
	1049: { T: -1 },
	1050: {},
	1051: { T: 1 },
	1052: { T: 1 },
	1053: { f: parse_BrtDVal14 },
	1054: { T: 1 },
	1055: {},
	1056: { T: 1 },
	1057: { T: -1 },
	1058: { T: 1 },
	1059: { T: -1 },
	1061: {},
	1062: { T: 1 },
	1063: { T: -1 },
	1064: { T: 1 },
	1065: { T: -1 },
	1066: { T: 1 },
	1067: { T: -1 },
	1068: { T: 1 },
	1069: { T: -1 },
	1070: { T: 1 },
	1071: { T: -1 },
	1072: { T: 1 },
	1073: { T: -1 },
	1075: { T: 1 },
	1076: { T: -1 },
	1077: { T: 1 },
	1078: { T: -1 },
	1079: { T: 1 },
	1080: { T: -1 },
	1081: { T: 1 },
	1082: { T: -1 },
	1083: { T: 1 },
	1084: { T: -1 },
	1085: {},
	1086: { T: 1 },
	1087: { T: -1 },
	1088: { T: 1 },
	1089: { T: -1 },
	1090: { T: 1 },
	1091: { T: -1 },
	1092: { T: 1 },
	1093: { T: -1 },
	1094: { T: 1 },
	1095: { T: -1 },
	1096: {},
	1097: { T: 1 },
	1098: {},
	1099: { T: -1 },
	1100: { T: 1 },
	1101: { T: -1 },
	1102: {},
	1103: {},
	1104: {},
	1105: {},
	1111: {},
	1112: {},
	1113: { T: 1 },
	1114: { T: -1 },
	1115: { T: 1 },
	1116: { T: -1 },
	1117: {},
	1118: { T: 1 },
	1119: { T: -1 },
	1120: { T: 1 },
	1121: { T: -1 },
	1122: { T: 1 },
	1123: { T: -1 },
	1124: { T: 1 },
	1125: { T: -1 },
	1126: {},
	1128: { T: 1 },
	1129: { T: -1 },
	1130: {},
	1131: { T: 1 },
	1132: { T: -1 },
	1133: { T: 1 },
	1134: { T: -1 },
	1135: { T: 1 },
	1136: { T: -1 },
	1137: { T: 1 },
	1138: { T: -1 },
	1139: { T: 1 },
	1140: { T: -1 },
	1141: {},
	1142: { T: 1 },
	1143: { T: -1 },
	1144: { T: 1 },
	1145: { T: -1 },
	1146: {},
	1147: { T: 1 },
	1148: { T: -1 },
	1149: { T: 1 },
	1150: { T: -1 },
	1152: { T: 1 },
	1153: { T: -1 },
	1154: { T: -1 },
	1155: { T: -1 },
	1156: { T: -1 },
	1157: { T: 1 },
	1158: { T: -1 },
	1159: { T: 1 },
	1160: { T: -1 },
	1161: { T: 1 },
	1162: { T: -1 },
	1163: { T: 1 },
	1164: { T: -1 },
	1165: { T: 1 },
	1166: { T: -1 },
	1167: { T: 1 },
	1168: { T: -1 },
	1169: { T: 1 },
	1170: { T: -1 },
	1171: {},
	1172: { T: 1 },
	1173: { T: -1 },
	1177: {},
	1178: { T: 1 },
	1180: {},
	1181: {},
	1182: {},
	2048: { T: 1 },
	2049: { T: -1 },
	2050: {},
	2051: { T: 1 },
	2052: { T: -1 },
	2053: {},
	2054: {},
	2055: { T: 1 },
	2056: { T: -1 },
	2057: { T: 1 },
	2058: { T: -1 },
	2060: {},
	2067: {},
	2068: { T: 1 },
	2069: { T: -1 },
	2070: {},
	2071: {},
	2072: { T: 1 },
	2073: { T: -1 },
	2075: {},
	2076: {},
	2077: { T: 1 },
	2078: { T: -1 },
	2079: {},
	2080: { T: 1 },
	2081: { T: -1 },
	2082: {},
	2083: { T: 1 },
	2084: { T: -1 },
	2085: { T: 1 },
	2086: { T: -1 },
	2087: { T: 1 },
	2088: { T: -1 },
	2089: { T: 1 },
	2090: { T: -1 },
	2091: {},
	2092: {},
	2093: { T: 1 },
	2094: { T: -1 },
	2095: {},
	2096: { T: 1 },
	2097: { T: -1 },
	2098: { T: 1 },
	2099: { T: -1 },
	2100: { T: 1 },
	2101: { T: -1 },
	2102: {},
	2103: { T: 1 },
	2104: { T: -1 },
	2105: {},
	2106: { T: 1 },
	2107: { T: -1 },
	2108: {},
	2109: { T: 1 },
	2110: { T: -1 },
	2111: { T: 1 },
	2112: { T: -1 },
	2113: { T: 1 },
	2114: { T: -1 },
	2115: {},
	2116: {},
	2117: {},
	2118: { T: 1 },
	2119: { T: -1 },
	2120: {},
	2121: { T: 1 },
	2122: { T: -1 },
	2123: { T: 1 },
	2124: { T: -1 },
	2125: {},
	2126: { T: 1 },
	2127: { T: -1 },
	2128: {},
	2129: { T: 1 },
	2130: { T: -1 },
	2131: { T: 1 },
	2132: { T: -1 },
	2133: { T: 1 },
	2134: {},
	2135: {},
	2136: {},
	2137: { T: 1 },
	2138: { T: -1 },
	2139: { T: 1 },
	2140: { T: -1 },
	2141: {},
	3072: {},
	3073: {},
	4096: { T: 1 },
	4097: { T: -1 },
	5002: { T: 1 },
	5003: { T: -1 },
	5081: { T: 1 },
	5082: { T: -1 },
	5083: {},
	5084: { T: 1 },
	5085: { T: -1 },
	5086: { T: 1 },
	5087: { T: -1 },
	5088: {},
	5089: {},
	5090: {},
	5092: { T: 1 },
	5093: { T: -1 },
	5094: {},
	5095: { T: 1 },
	5096: { T: -1 },
	5097: {},
	5099: {},
	65535: { n: "" }
};
var XLSRecordEnum = {
	6: { f: parse_Formula },
	10: { f: parsenoop2 },
	12: { f: parseuint16 },
	13: { f: parseuint16 },
	14: { f: parsebool },
	15: { f: parsebool },
	16: { f: parse_Xnum },
	17: { f: parsebool },
	18: { f: parsebool },
	19: { f: parseuint16 },
	20: { f: parse_XLHeaderFooter },
	21: { f: parse_XLHeaderFooter },
	23: { f: parse_ExternSheet },
	24: { f: parse_Lbl },
	25: { f: parsebool },
	26: {},
	27: {},
	28: { f: parse_Note },
	29: {},
	34: { f: parsebool },
	35: { f: parse_ExternName },
	38: { f: parse_Xnum },
	39: { f: parse_Xnum },
	40: { f: parse_Xnum },
	41: { f: parse_Xnum },
	42: { f: parsebool },
	43: { f: parsebool },
	47: { f: parse_FilePass },
	49: { f: parse_Font },
	51: { f: parseuint16 },
	60: {},
	61: { f: parse_Window1 },
	64: { f: parsebool },
	65: { f: parse_Pane },
	66: { f: parseuint16 },
	77: {},
	80: {},
	81: {},
	82: {},
	85: { f: parseuint16 },
	89: {},
	90: {},
	91: {},
	92: { f: parse_WriteAccess },
	93: { f: parse_Obj },
	94: {},
	95: { f: parsebool },
	96: {},
	97: {},
	99: { f: parsebool },
	125: { f: parse_ColInfo },
	128: { f: parse_Guts },
	129: { f: parse_WsBool },
	130: { f: parseuint16 },
	131: { f: parsebool },
	132: { f: parsebool },
	133: { f: parse_BoundSheet8 },
	134: {},
	140: { f: parse_Country },
	141: { f: parseuint16 },
	144: {},
	146: { f: parse_Palette },
	151: {},
	152: {},
	153: {},
	154: {},
	155: {},
	156: { f: parseuint16 },
	157: {},
	158: {},
	160: { f: parse_Scl },
	161: { f: parse_Setup },
	174: {},
	175: {},
	176: {},
	177: {},
	178: {},
	180: {},
	181: {},
	182: {},
	184: {},
	185: {},
	189: { f: parse_MulRk },
	190: { f: parse_MulBlank },
	193: { f: parsenoop2 },
	197: {},
	198: {},
	199: {},
	200: {},
	201: {},
	202: { f: parsebool },
	203: {},
	204: {},
	205: {},
	206: {},
	207: {},
	208: {},
	209: {},
	210: {},
	211: {},
	213: {},
	215: {},
	216: {},
	217: {},
	218: { f: parseuint16 },
	220: {},
	221: { f: parsebool },
	222: {},
	224: { f: parse_XF },
	225: { f: parse_InterfaceHdr },
	226: { f: parsenoop2 },
	227: {},
	229: { f: parse_MergeCells },
	233: {},
	235: {},
	236: {},
	237: {},
	239: {},
	240: {},
	241: {},
	242: {},
	244: {},
	245: {},
	246: {},
	247: {},
	248: {},
	249: {},
	251: {},
	252: { f: parse_SST },
	253: { f: parse_LabelSst },
	255: { f: parse_ExtSST },
	256: {},
	259: {},
	290: {},
	311: {},
	312: {},
	315: {},
	317: { f: parseuint16a },
	318: {},
	319: {},
	320: {},
	330: {},
	331: {},
	333: {},
	334: {},
	335: {},
	336: {},
	337: {},
	338: {},
	339: {},
	340: {},
	351: {},
	352: { f: parsebool },
	353: { f: parsenoop2 },
	401: {},
	402: {},
	403: {},
	404: {},
	405: {},
	406: {},
	407: {},
	408: {},
	425: {},
	426: {},
	427: {},
	428: {},
	429: {},
	430: { f: parse_SupBook },
	431: { f: parsebool },
	432: {},
	433: {},
	434: {},
	437: {},
	438: { f: parse_TxO },
	439: { f: parsebool },
	440: { f: parse_HLink },
	441: {},
	442: { f: parse_XLUnicodeString },
	443: {},
	444: { f: parseuint16 },
	445: {},
	446: {},
	448: { f: parsenoop2 },
	449: {
		f: parse_RecalcId,
		r: 2
	},
	450: { f: parsenoop2 },
	512: { f: parse_Dimensions },
	513: { f: parse_Blank },
	515: { f: parse_Number },
	516: { f: parse_Label },
	517: { f: parse_BoolErr },
	519: { f: parse_String },
	520: { f: parse_Row },
	523: {},
	545: { f: parse_Array },
	549: { f: parse_DefaultRowHeight },
	566: {},
	574: { f: parse_Window2 },
	638: { f: parse_RK },
	659: {},
	1048: {},
	1054: { f: parse_Format },
	1084: {},
	1212: { f: parse_ShrFmla },
	2048: { f: parse_HLinkTooltip },
	2049: {},
	2050: {},
	2051: {},
	2052: {},
	2053: {},
	2054: {},
	2055: {},
	2056: {},
	2057: { f: parse_BOF },
	2058: {},
	2059: {},
	2060: {},
	2061: {},
	2062: {},
	2063: {},
	2064: {},
	2066: {},
	2067: {},
	2128: {},
	2129: {},
	2130: {},
	2131: {},
	2132: {},
	2133: {},
	2134: {},
	2135: {},
	2136: {},
	2137: {},
	2138: {},
	2146: {},
	2147: { r: 12 },
	2148: {},
	2149: {},
	2150: {},
	2151: { f: parsenoop2 },
	2152: {},
	2154: {},
	2155: {},
	2156: {},
	2161: {},
	2162: {},
	2164: {},
	2165: {},
	2166: {},
	2167: {},
	2168: {},
	2169: {},
	2170: {},
	2171: {},
	2172: {
		f: parse_XFCRC,
		r: 12
	},
	2173: {
		f: parse_XFExt,
		r: 12
	},
	2174: {},
	2175: {},
	2180: {},
	2181: {},
	2182: {},
	2183: {},
	2184: {},
	2185: {},
	2186: {},
	2187: {},
	2188: {
		f: parsebool,
		r: 12
	},
	2189: {},
	2190: { r: 12 },
	2191: {},
	2192: {},
	2194: {},
	2195: {},
	2196: {
		f: parse_NameCmt,
		r: 12
	},
	2197: {},
	2198: {
		f: parse_Theme,
		r: 12
	},
	2199: {},
	2200: {},
	2201: {},
	2202: {
		f: parse_MTRSettings,
		r: 12
	},
	2203: { f: parsenoop2 },
	2204: {},
	2205: {},
	2206: {},
	2207: {},
	2211: { f: parse_ForceFullCalculation },
	2212: {},
	2213: {},
	2214: {},
	2215: {},
	4097: {},
	4098: {},
	4099: {},
	4102: {},
	4103: {},
	4105: {},
	4106: {},
	4107: {},
	4108: {},
	4109: {},
	4116: {},
	4117: {},
	4118: {},
	4119: {},
	4120: {},
	4121: {},
	4122: {},
	4123: {},
	4124: {},
	4125: {},
	4126: {},
	4127: {},
	4128: {},
	4129: {},
	4130: {},
	4132: {},
	4133: {},
	4134: { f: parseuint16 },
	4135: {},
	4146: {},
	4147: {},
	4148: {},
	4149: {},
	4154: {},
	4156: {},
	4157: {},
	4158: {},
	4159: {},
	4160: {},
	4161: {},
	4163: {},
	4164: { f: parse_ShtProps },
	4165: {},
	4166: {},
	4168: {},
	4170: {},
	4171: {},
	4174: {},
	4175: {},
	4176: {},
	4177: {},
	4187: {},
	4188: { f: parse_ClrtClient },
	4189: {},
	4191: {},
	4192: {},
	4193: {},
	4194: {},
	4195: {},
	4196: {},
	4197: {},
	4198: {},
	4199: {},
	4200: {},
	0: { f: parse_Dimensions },
	1: {},
	2: { f: parse_BIFF2INT },
	3: { f: parse_BIFF2NUM },
	4: { f: parse_BIFF2STR },
	5: { f: parse_BoolErr },
	7: { f: parse_BIFF2STRING },
	8: {},
	9: { f: parse_BOF },
	11: {},
	22: { f: parseuint16 },
	30: { f: parse_BIFF2Format },
	31: {},
	32: {},
	33: { f: parse_Array },
	36: {},
	37: { f: parse_DefaultRowHeight },
	50: { f: parse_BIFF2FONTXTRA },
	62: {},
	52: {},
	67: {},
	68: { f: parseuint16 },
	69: {},
	86: {},
	126: {},
	127: { f: parse_ImData },
	135: {},
	136: {},
	137: {},
	145: {},
	148: {},
	149: {},
	150: {},
	169: {},
	171: {},
	188: {},
	191: {},
	192: {},
	194: {},
	195: {},
	214: { f: parse_RString },
	223: {},
	234: {},
	354: {},
	421: {},
	518: { f: parse_Formula },
	521: { f: parse_BOF },
	536: { f: parse_Lbl },
	547: { f: parse_ExternName },
	561: {},
	579: {},
	1030: { f: parse_Formula },
	1033: { f: parse_BOF },
	1091: {},
	2157: {},
	2163: {},
	2177: {},
	2240: {},
	2241: {},
	2242: {},
	2243: {},
	2244: {},
	2245: {},
	2246: {},
	2247: {},
	2248: {},
	2249: {},
	2250: {},
	2251: {},
	2262: { r: 12 },
	29282: {}
};
function write_biff_rec(ba, type, payload, length) {
	var t = type;
	if (isNaN(t)) return;
	var len = length || (payload || []).length || 0;
	var o = ba.next(4);
	o.write_shift(2, t);
	o.write_shift(2, len);
	if (len > 0 && is_buf(payload)) ba.push(payload);
}
function html_to_sheet(str, _opts) {
	var opts = _opts || {};
	if (DENSE != null && opts.dense == null) opts.dense = DENSE;
	var ws = opts.dense ? [] : {};
	str = str.replace(/<!--.*?-->/g, "");
	var mtch = str.match(/<table/i);
	if (!mtch) throw new Error("Invalid HTML: could not find <table>");
	var mtch2 = str.match(/<\/table/i);
	var i = mtch.index, j = mtch2 && mtch2.index || str.length;
	var rows = split_regex(str.slice(i, j), /(:?<tr[^>]*>)/i, "<tr>");
	var R = -1, C = 0, RS = 0, CS = 0;
	var range = {
		s: {
			r: 1e7,
			c: 1e7
		},
		e: {
			r: 0,
			c: 0
		}
	};
	var merges = [];
	for (i = 0; i < rows.length; ++i) {
		var row = rows[i].trim();
		var hd = row.slice(0, 3).toLowerCase();
		if (hd == "<tr") {
			++R;
			if (opts.sheetRows && opts.sheetRows <= R) {
				--R;
				break;
			}
			C = 0;
			continue;
		}
		if (hd != "<td" && hd != "<th") continue;
		var cells = row.split(/<\/t[dh]>/i);
		for (j = 0; j < cells.length; ++j) {
			var cell = cells[j].trim();
			if (!cell.match(/<t[dh]/i)) continue;
			var m = cell, cc = 0;
			while (m.charAt(0) == "<" && (cc = m.indexOf(">")) > -1) m = m.slice(cc + 1);
			for (var midx = 0; midx < merges.length; ++midx) {
				var _merge = merges[midx];
				if (_merge.s.c == C && _merge.s.r < R && R <= _merge.e.r) {
					C = _merge.e.c + 1;
					midx = -1;
				}
			}
			var tag = parsexmltag(cell.slice(0, cell.indexOf(">")));
			CS = tag.colspan ? +tag.colspan : 1;
			if ((RS = +tag.rowspan) > 1 || CS > 1) merges.push({
				s: {
					r: R,
					c: C
				},
				e: {
					r: R + (RS || 1) - 1,
					c: C + CS - 1
				}
			});
			var _t = tag.t || tag["data-t"] || "";
			if (!m.length) {
				C += CS;
				continue;
			}
			m = htmldecode(m);
			if (range.s.r > R) range.s.r = R;
			if (range.e.r < R) range.e.r = R;
			if (range.s.c > C) range.s.c = C;
			if (range.e.c < C) range.e.c = C;
			if (!m.length) {
				C += CS;
				continue;
			}
			var o = {
				t: "s",
				v: m
			};
			if (opts.raw || !m.trim().length || _t == "s") {} else if (m === "TRUE") o = {
				t: "b",
				v: true
			};
			else if (m === "FALSE") o = {
				t: "b",
				v: false
			};
			else if (!isNaN(fuzzynum(m))) o = {
				t: "n",
				v: fuzzynum(m)
			};
			else if (!isNaN(fuzzydate(m).getDate())) {
				o = {
					t: "d",
					v: parseDate(m)
				};
				if (!opts.cellDates) o = {
					t: "n",
					v: datenum(o.v)
				};
				o.z = opts.dateNF || table_fmt[14];
			}
			if (opts.dense) {
				if (!ws[R]) ws[R] = [];
				ws[R][C] = o;
			} else ws[encode_cell({
				r: R,
				c: C
			})] = o;
			C += CS;
		}
	}
	ws["!ref"] = encode_range(range);
	if (merges.length) ws["!merges"] = merges;
	return ws;
}
function make_html_row(ws, r, R, o) {
	var M = ws["!merges"] || [];
	var oo = [];
	for (var C = r.s.c; C <= r.e.c; ++C) {
		var RS = 0, CS = 0;
		for (var j = 0; j < M.length; ++j) {
			if (M[j].s.r > R || M[j].s.c > C) continue;
			if (M[j].e.r < R || M[j].e.c < C) continue;
			if (M[j].s.r < R || M[j].s.c < C) {
				RS = -1;
				break;
			}
			RS = M[j].e.r - M[j].s.r + 1;
			CS = M[j].e.c - M[j].s.c + 1;
			break;
		}
		if (RS < 0) continue;
		var coord = encode_cell({
			r: R,
			c: C
		});
		var cell = o.dense ? (ws[R] || [])[C] : ws[coord];
		var w = cell && cell.v != null && (cell.h || escapehtml(cell.w || (format_cell(cell), cell.w) || "")) || "";
		var sp = {};
		if (RS > 1) sp.rowspan = RS;
		if (CS > 1) sp.colspan = CS;
		if (o.editable) w = "<span contenteditable=\"true\">" + w + "</span>";
		else if (cell) {
			sp["data-t"] = cell && cell.t || "z";
			if (cell.v != null) sp["data-v"] = cell.v;
			if (cell.z != null) sp["data-z"] = cell.z;
			if (cell.l && (cell.l.Target || "#").charAt(0) != "#") w = "<a href=\"" + cell.l.Target + "\">" + w + "</a>";
		}
		sp.id = (o.id || "sjs") + "-" + coord;
		oo.push(writextag("td", w, sp));
	}
	return "<tr>" + oo.join("") + "</tr>";
}
var HTML_BEGIN = "<html><head><meta charset=\"utf-8\"/><title>SheetJS Table Export</title></head><body>";
var HTML_END = "</body></html>";
function html_to_workbook(str, opts) {
	var mtch = str.match(/<table[\s\S]*?>[\s\S]*?<\/table>/gi);
	if (!mtch || mtch.length == 0) throw new Error("Invalid HTML: could not find <table>");
	if (mtch.length == 1) return sheet_to_workbook(html_to_sheet(mtch[0], opts), opts);
	var wb = book_new();
	mtch.forEach(function(s, idx) {
		book_append_sheet(wb, html_to_sheet(s, opts), "Sheet" + (idx + 1));
	});
	return wb;
}
function make_html_preamble(ws, R, o) {
	return [].join("") + "<table" + (o && o.id ? " id=\"" + o.id + "\"" : "") + ">";
}
function sheet_to_html(ws, opts) {
	var o = opts || {};
	var header = o.header != null ? o.header : HTML_BEGIN;
	var footer = o.footer != null ? o.footer : HTML_END;
	var out = [header];
	var r = decode_range(ws["!ref"]);
	o.dense = Array.isArray(ws);
	out.push(make_html_preamble(ws, r, o));
	for (var R = r.s.r; R <= r.e.r; ++R) out.push(make_html_row(ws, r, R, o));
	out.push("</table>" + footer);
	return out.join("");
}
function sheet_add_dom(ws, table, _opts) {
	var opts = _opts || {};
	if (DENSE != null) opts.dense = DENSE;
	var or_R = 0, or_C = 0;
	if (opts.origin != null) {
		if (typeof opts.origin == "number") or_R = opts.origin;
		else {
			var _origin = typeof opts.origin == "string" ? decode_cell(opts.origin) : opts.origin;
			or_R = _origin.r;
			or_C = _origin.c;
		}
	}
	var rows = table.getElementsByTagName("tr");
	var sheetRows = Math.min(opts.sheetRows || 1e7, rows.length);
	var range = {
		s: {
			r: 0,
			c: 0
		},
		e: {
			r: or_R,
			c: or_C
		}
	};
	if (ws["!ref"]) {
		var _range = decode_range(ws["!ref"]);
		range.s.r = Math.min(range.s.r, _range.s.r);
		range.s.c = Math.min(range.s.c, _range.s.c);
		range.e.r = Math.max(range.e.r, _range.e.r);
		range.e.c = Math.max(range.e.c, _range.e.c);
		if (or_R == -1) range.e.r = or_R = _range.e.r + 1;
	}
	var merges = [], midx = 0;
	var rowinfo = ws["!rows"] || (ws["!rows"] = []);
	var _R = 0, R = 0, _C = 0, C = 0, RS = 0, CS = 0;
	if (!ws["!cols"]) ws["!cols"] = [];
	for (; _R < rows.length && R < sheetRows; ++_R) {
		var row = rows[_R];
		if (is_dom_element_hidden(row)) {
			if (opts.display) continue;
			rowinfo[R] = { hidden: true };
		}
		var elts = row.children;
		for (_C = C = 0; _C < elts.length; ++_C) {
			var elt = elts[_C];
			if (opts.display && is_dom_element_hidden(elt)) continue;
			var v = elt.hasAttribute("data-v") ? elt.getAttribute("data-v") : elt.hasAttribute("v") ? elt.getAttribute("v") : htmldecode(elt.innerHTML);
			var z = elt.getAttribute("data-z") || elt.getAttribute("z");
			for (midx = 0; midx < merges.length; ++midx) {
				var m = merges[midx];
				if (m.s.c == C + or_C && m.s.r < R + or_R && R + or_R <= m.e.r) {
					C = m.e.c + 1 - or_C;
					midx = -1;
				}
			}
			CS = +elt.getAttribute("colspan") || 1;
			if ((RS = +elt.getAttribute("rowspan") || 1) > 1 || CS > 1) merges.push({
				s: {
					r: R + or_R,
					c: C + or_C
				},
				e: {
					r: R + or_R + (RS || 1) - 1,
					c: C + or_C + (CS || 1) - 1
				}
			});
			var o = {
				t: "s",
				v
			};
			var _t = elt.getAttribute("data-t") || elt.getAttribute("t") || "";
			if (v != null) {
				if (v.length == 0) o.t = _t || "z";
				else if (opts.raw || v.trim().length == 0 || _t == "s") {} else if (v === "TRUE") o = {
					t: "b",
					v: true
				};
				else if (v === "FALSE") o = {
					t: "b",
					v: false
				};
				else if (!isNaN(fuzzynum(v))) o = {
					t: "n",
					v: fuzzynum(v)
				};
				else if (!isNaN(fuzzydate(v).getDate())) {
					o = {
						t: "d",
						v: parseDate(v)
					};
					if (!opts.cellDates) o = {
						t: "n",
						v: datenum(o.v)
					};
					o.z = opts.dateNF || table_fmt[14];
				}
			}
			if (o.z === void 0 && z != null) o.z = z;
			var l = "", Aelts = elt.getElementsByTagName("A");
			if (Aelts && Aelts.length) {
				for (var Aelti = 0; Aelti < Aelts.length; ++Aelti) if (Aelts[Aelti].hasAttribute("href")) {
					l = Aelts[Aelti].getAttribute("href");
					if (l.charAt(0) != "#") break;
				}
			}
			if (l && l.charAt(0) != "#") o.l = { Target: l };
			if (opts.dense) {
				if (!ws[R + or_R]) ws[R + or_R] = [];
				ws[R + or_R][C + or_C] = o;
			} else ws[encode_cell({
				c: C + or_C,
				r: R + or_R
			})] = o;
			if (range.e.c < C + or_C) range.e.c = C + or_C;
			C += CS;
		}
		++R;
	}
	if (merges.length) ws["!merges"] = (ws["!merges"] || []).concat(merges);
	range.e.r = Math.max(range.e.r, R - 1 + or_R);
	ws["!ref"] = encode_range(range);
	if (R >= sheetRows) ws["!fullref"] = encode_range((range.e.r = rows.length - _R + R - 1 + or_R, range));
	return ws;
}
function parse_dom_table(table, _opts) {
	return sheet_add_dom((_opts || {}).dense ? [] : {}, table, _opts);
}
function table_to_book(table, opts) {
	return sheet_to_workbook(parse_dom_table(table, opts), opts);
}
function is_dom_element_hidden(element) {
	var display = "";
	var get_computed_style = get_get_computed_style_function(element);
	if (get_computed_style) display = get_computed_style(element).getPropertyValue("display");
	if (!display) display = element.style && element.style.display;
	return display === "none";
}
function get_get_computed_style_function(element) {
	if (element.ownerDocument.defaultView && typeof element.ownerDocument.defaultView.getComputedStyle === "function") return element.ownerDocument.defaultView.getComputedStyle;
	if (typeof getComputedStyle === "function") return getComputedStyle;
	return null;
}
function parse_text_p(text) {
	return [unescapexml(text.replace(/[\t\r\n]/g, " ").trim().replace(/ +/g, " ").replace(/<text:s\/>/g, " ").replace(/<text:s text:c="(\d+)"\/>/g, function($$, $1) {
		return Array(parseInt($1, 10) + 1).join(" ");
	}).replace(/<text:tab[^>]*\/>/g, "	").replace(/<text:line-break\/>/g, "\n").replace(/<[^>]*>/g, ""))];
}
var number_formats_ods = {
	day: ["d", "dd"],
	month: ["m", "mm"],
	year: ["y", "yy"],
	hours: ["h", "hh"],
	minutes: ["m", "mm"],
	seconds: ["s", "ss"],
	"am-pm": ["A/P", "AM/PM"],
	"day-of-week": ["ddd", "dddd"],
	era: ["e", "ee"],
	quarter: ["\\Qm", "m\\\"th quarter\""]
};
function parse_content_xml(d, _opts) {
	var opts = _opts || {};
	if (DENSE != null && opts.dense == null) opts.dense = DENSE;
	var str = xlml_normalize(d);
	var state = [], tmp;
	var tag;
	var NFtag = { name: "" }, NF = "", pidx = 0;
	var sheetag;
	var rowtag;
	var Sheets = {}, SheetNames = [];
	var ws = opts.dense ? [] : {};
	var Rn, q;
	var ctag = { value: "" };
	var textp = "", textpidx = 0, textptag;
	var textR = [];
	var R = -1, C = -1, range = {
		s: {
			r: 1e6,
			c: 1e7
		},
		e: {
			r: 0,
			c: 0
		}
	};
	var row_ol = 0;
	var number_format_map = {};
	var merges = [], mrange = {}, mR = 0, mC = 0;
	var rowinfo = [], rowpeat = 1, colpeat = 1;
	var arrayf = [];
	var WB = { Names: [] };
	var atag = {};
	var _Ref = ["", ""];
	var comments = [], comment = {};
	var creator = "", creatoridx = 0;
	var isstub = false, intable = false;
	var i = 0;
	xlmlregex.lastIndex = 0;
	str = str.replace(/<!--([\s\S]*?)-->/gm, "").replace(/<!DOCTYPE[^\[]*\[[^\]]*\]>/gm, "");
	while (Rn = xlmlregex.exec(str)) switch (Rn[3] = Rn[3].replace(/_.*$/, "")) {
		case "table":
		case "工作表":
			if (Rn[1] === "/") {
				if (range.e.c >= range.s.c && range.e.r >= range.s.r) ws["!ref"] = encode_range(range);
				else ws["!ref"] = "A1:A1";
				if (opts.sheetRows > 0 && opts.sheetRows <= range.e.r) {
					ws["!fullref"] = ws["!ref"];
					range.e.r = opts.sheetRows - 1;
					ws["!ref"] = encode_range(range);
				}
				if (merges.length) ws["!merges"] = merges;
				if (rowinfo.length) ws["!rows"] = rowinfo;
				sheetag.name = sheetag["名称"] || sheetag.name;
				if (typeof JSON !== "undefined") JSON.stringify(sheetag);
				SheetNames.push(sheetag.name);
				Sheets[sheetag.name] = ws;
				intable = false;
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") {
				sheetag = parsexmltag(Rn[0], false);
				R = C = -1;
				range.s.r = range.s.c = 1e7;
				range.e.r = range.e.c = 0;
				ws = opts.dense ? [] : {};
				merges = [];
				rowinfo = [];
				intable = true;
			}
			break;
		case "table-row-group":
			if (Rn[1] === "/") --row_ol;
			else ++row_ol;
			break;
		case "table-row":
		case "行":
			if (Rn[1] === "/") {
				R += rowpeat;
				rowpeat = 1;
				break;
			}
			rowtag = parsexmltag(Rn[0], false);
			if (rowtag["行号"]) R = rowtag["行号"] - 1;
			else if (R == -1) R = 0;
			rowpeat = +rowtag["number-rows-repeated"] || 1;
			if (rowpeat < 10) {
				for (i = 0; i < rowpeat; ++i) if (row_ol > 0) rowinfo[R + i] = { level: row_ol };
			}
			C = -1;
			break;
		case "covered-table-cell":
			if (Rn[1] !== "/") ++C;
			if (opts.sheetStubs) {
				if (opts.dense) {
					if (!ws[R]) ws[R] = [];
					ws[R][C] = { t: "z" };
				} else ws[encode_cell({
					r: R,
					c: C
				})] = { t: "z" };
			}
			textp = "";
			textR = [];
			break;
		case "table-cell":
		case "数据":
			if (Rn[0].charAt(Rn[0].length - 2) === "/") {
				++C;
				ctag = parsexmltag(Rn[0], false);
				colpeat = parseInt(ctag["number-columns-repeated"] || "1", 10);
				q = {
					t: "z",
					v: null
				};
				if (ctag.formula && opts.cellFormula != false) q.f = ods_to_csf_formula(unescapexml(ctag.formula));
				if ((ctag["数据类型"] || ctag["value-type"]) == "string") {
					q.t = "s";
					q.v = unescapexml(ctag["string-value"] || "");
					if (opts.dense) {
						if (!ws[R]) ws[R] = [];
						ws[R][C] = q;
					} else ws[encode_cell({
						r: R,
						c: C
					})] = q;
				}
				C += colpeat - 1;
			} else if (Rn[1] !== "/") {
				++C;
				textp = "";
				textpidx = 0;
				textR = [];
				colpeat = 1;
				var rptR = rowpeat ? R + rowpeat - 1 : R;
				if (C > range.e.c) range.e.c = C;
				if (C < range.s.c) range.s.c = C;
				if (R < range.s.r) range.s.r = R;
				if (rptR > range.e.r) range.e.r = rptR;
				ctag = parsexmltag(Rn[0], false);
				comments = [];
				comment = {};
				q = {
					t: ctag["数据类型"] || ctag["value-type"],
					v: null
				};
				if (opts.cellFormula) {
					if (ctag.formula) ctag.formula = unescapexml(ctag.formula);
					if (ctag["number-matrix-columns-spanned"] && ctag["number-matrix-rows-spanned"]) {
						mR = parseInt(ctag["number-matrix-rows-spanned"], 10) || 0;
						mC = parseInt(ctag["number-matrix-columns-spanned"], 10) || 0;
						mrange = {
							s: {
								r: R,
								c: C
							},
							e: {
								r: R + mR - 1,
								c: C + mC - 1
							}
						};
						q.F = encode_range(mrange);
						arrayf.push([mrange, q.F]);
					}
					if (ctag.formula) q.f = ods_to_csf_formula(ctag.formula);
					else for (i = 0; i < arrayf.length; ++i) if (R >= arrayf[i][0].s.r && R <= arrayf[i][0].e.r) {
						if (C >= arrayf[i][0].s.c && C <= arrayf[i][0].e.c) q.F = arrayf[i][1];
					}
				}
				if (ctag["number-columns-spanned"] || ctag["number-rows-spanned"]) {
					mR = parseInt(ctag["number-rows-spanned"], 10) || 0;
					mC = parseInt(ctag["number-columns-spanned"], 10) || 0;
					mrange = {
						s: {
							r: R,
							c: C
						},
						e: {
							r: R + mR - 1,
							c: C + mC - 1
						}
					};
					merges.push(mrange);
				}
				if (ctag["number-columns-repeated"]) colpeat = parseInt(ctag["number-columns-repeated"], 10);
				switch (q.t) {
					case "boolean":
						q.t = "b";
						q.v = parsexmlbool(ctag["boolean-value"]);
						break;
					case "float":
						q.t = "n";
						q.v = parseFloat(ctag.value);
						break;
					case "percentage":
						q.t = "n";
						q.v = parseFloat(ctag.value);
						break;
					case "currency":
						q.t = "n";
						q.v = parseFloat(ctag.value);
						break;
					case "date":
						q.t = "d";
						q.v = parseDate(ctag["date-value"]);
						if (!opts.cellDates) {
							q.t = "n";
							q.v = datenum(q.v);
						}
						q.z = "m/d/yy";
						break;
					case "time":
						q.t = "n";
						q.v = parse_isodur(ctag["time-value"]) / 86400;
						if (opts.cellDates) {
							q.t = "d";
							q.v = numdate(q.v);
						}
						q.z = "HH:MM:SS";
						break;
					case "number":
						q.t = "n";
						q.v = parseFloat(ctag["数据数值"]);
						break;
					default: if (q.t === "string" || q.t === "text" || !q.t) {
						q.t = "s";
						if (ctag["string-value"] != null) {
							textp = unescapexml(ctag["string-value"]);
							textR = [];
						}
					} else throw new Error("Unsupported value type " + q.t);
				}
			} else {
				isstub = false;
				if (q.t === "s") {
					q.v = textp || "";
					if (textR.length) q.R = textR;
					isstub = textpidx == 0;
				}
				if (atag.Target) q.l = atag;
				if (comments.length > 0) {
					q.c = comments;
					comments = [];
				}
				if (textp && opts.cellText !== false) q.w = textp;
				if (isstub) {
					q.t = "z";
					delete q.v;
				}
				if (!isstub || opts.sheetStubs) {
					if (!(opts.sheetRows && opts.sheetRows <= R)) for (var rpt = 0; rpt < rowpeat; ++rpt) {
						colpeat = parseInt(ctag["number-columns-repeated"] || "1", 10);
						if (opts.dense) {
							if (!ws[R + rpt]) ws[R + rpt] = [];
							ws[R + rpt][C] = rpt == 0 ? q : dup(q);
							while (--colpeat > 0) ws[R + rpt][C + colpeat] = dup(q);
						} else {
							ws[encode_cell({
								r: R + rpt,
								c: C
							})] = q;
							while (--colpeat > 0) ws[encode_cell({
								r: R + rpt,
								c: C + colpeat
							})] = dup(q);
						}
						if (range.e.c <= C) range.e.c = C;
					}
				}
				colpeat = parseInt(ctag["number-columns-repeated"] || "1", 10);
				C += colpeat - 1;
				colpeat = 0;
				q = {};
				textp = "";
				textR = [];
			}
			atag = {};
			break;
		case "document":
		case "document-content":
		case "电子表格文档":
		case "spreadsheet":
		case "主体":
		case "scripts":
		case "styles":
		case "font-face-decls":
		case "master-styles":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw "Bad state: " + tmp;
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") state.push([Rn[3], true]);
			break;
		case "annotation":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw "Bad state: " + tmp;
				comment.t = textp;
				if (textR.length) comment.R = textR;
				comment.a = creator;
				comments.push(comment);
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") state.push([Rn[3], false]);
			creator = "";
			creatoridx = 0;
			textp = "";
			textpidx = 0;
			textR = [];
			break;
		case "creator":
			if (Rn[1] === "/") creator = str.slice(creatoridx, Rn.index);
			else creatoridx = Rn.index + Rn[0].length;
			break;
		case "meta":
		case "元数据":
		case "settings":
		case "config-item-set":
		case "config-item-map-indexed":
		case "config-item-map-entry":
		case "config-item-map-named":
		case "shapes":
		case "frame":
		case "text-box":
		case "image":
		case "data-pilot-tables":
		case "list-style":
		case "form":
		case "dde-links":
		case "event-listeners":
		case "chart":
			if (Rn[1] === "/") {
				if ((tmp = state.pop())[0] !== Rn[3]) throw "Bad state: " + tmp;
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") state.push([Rn[3], false]);
			textp = "";
			textpidx = 0;
			textR = [];
			break;
		case "scientific-number": break;
		case "currency-symbol": break;
		case "currency-style": break;
		case "number-style":
		case "percentage-style":
		case "date-style":
		case "time-style":
			if (Rn[1] === "/") {
				number_format_map[NFtag.name] = NF;
				if ((tmp = state.pop())[0] !== Rn[3]) throw "Bad state: " + tmp;
			} else if (Rn[0].charAt(Rn[0].length - 2) !== "/") {
				NF = "";
				NFtag = parsexmltag(Rn[0], false);
				state.push([Rn[3], true]);
			}
			break;
		case "script": break;
		case "libraries": break;
		case "automatic-styles": break;
		case "default-style":
		case "page-layout": break;
		case "style": break;
		case "map": break;
		case "font-face": break;
		case "paragraph-properties": break;
		case "table-properties": break;
		case "table-column-properties": break;
		case "table-row-properties": break;
		case "table-cell-properties": break;
		case "number":
			switch (state[state.length - 1][0]) {
				case "time-style":
				case "date-style":
					tag = parsexmltag(Rn[0], false);
					NF += number_formats_ods[Rn[3]][tag.style === "long" ? 1 : 0];
			}
			break;
		case "fraction": break;
		case "day":
		case "month":
		case "year":
		case "era":
		case "day-of-week":
		case "week-of-year":
		case "quarter":
		case "hours":
		case "minutes":
		case "seconds":
		case "am-pm":
			switch (state[state.length - 1][0]) {
				case "time-style":
				case "date-style":
					tag = parsexmltag(Rn[0], false);
					NF += number_formats_ods[Rn[3]][tag.style === "long" ? 1 : 0];
			}
			break;
		case "boolean-style": break;
		case "boolean": break;
		case "text-style": break;
		case "text":
			if (Rn[0].slice(-2) === "/>") break;
			else if (Rn[1] === "/") switch (state[state.length - 1][0]) {
				case "number-style":
				case "date-style":
				case "time-style": NF += str.slice(pidx, Rn.index);
			}
			else pidx = Rn.index + Rn[0].length;
			break;
		case "named-range":
			tag = parsexmltag(Rn[0], false);
			_Ref = ods_to_csf_3D(tag["cell-range-address"]);
			var nrange = {
				Name: tag.name,
				Ref: _Ref[0] + "!" + _Ref[1]
			};
			if (intable) nrange.Sheet = SheetNames.length;
			WB.Names.push(nrange);
			break;
		case "text-content": break;
		case "text-properties": break;
		case "embedded-text": break;
		case "body":
		case "电子表格": break;
		case "forms": break;
		case "table-column": break;
		case "table-header-rows": break;
		case "table-rows": break;
		case "table-column-group": break;
		case "table-header-columns": break;
		case "table-columns": break;
		case "null-date": break;
		case "graphic-properties": break;
		case "calculation-settings": break;
		case "named-expressions": break;
		case "label-range": break;
		case "label-ranges": break;
		case "named-expression": break;
		case "sort": break;
		case "sort-by": break;
		case "sort-groups": break;
		case "tab": break;
		case "line-break": break;
		case "span": break;
		case "p":
		case "文本串":
			if (["master-styles"].indexOf(state[state.length - 1][0]) > -1) break;
			if (Rn[1] === "/" && (!ctag || !ctag["string-value"])) {
				var ptp = parse_text_p(str.slice(textpidx, Rn.index), textptag);
				textp = (textp.length > 0 ? textp + "\n" : "") + ptp[0];
			} else {
				textptag = parsexmltag(Rn[0], false);
				textpidx = Rn.index + Rn[0].length;
			}
			break;
		case "s": break;
		case "database-range":
			if (Rn[1] === "/") break;
			try {
				_Ref = ods_to_csf_3D(parsexmltag(Rn[0])["target-range-address"]);
				Sheets[_Ref[0]]["!autofilter"] = { ref: _Ref[1] };
			} catch (e) {}
			break;
		case "date": break;
		case "object": break;
		case "title":
		case "标题": break;
		case "desc": break;
		case "binary-data": break;
		case "table-source": break;
		case "scenario": break;
		case "iteration": break;
		case "content-validations": break;
		case "content-validation": break;
		case "help-message": break;
		case "error-message": break;
		case "database-ranges": break;
		case "filter": break;
		case "filter-and": break;
		case "filter-or": break;
		case "filter-condition": break;
		case "list-level-style-bullet": break;
		case "list-level-style-number": break;
		case "list-level-properties": break;
		case "sender-firstname":
		case "sender-lastname":
		case "sender-initials":
		case "sender-title":
		case "sender-position":
		case "sender-email":
		case "sender-phone-private":
		case "sender-fax":
		case "sender-company":
		case "sender-phone-work":
		case "sender-street":
		case "sender-city":
		case "sender-postal-code":
		case "sender-country":
		case "sender-state-or-province":
		case "author-name":
		case "author-initials":
		case "chapter":
		case "file-name":
		case "template-name":
		case "sheet-name": break;
		case "event-listener": break;
		case "initial-creator":
		case "creation-date":
		case "print-date":
		case "generator":
		case "document-statistic":
		case "user-defined":
		case "editing-duration":
		case "editing-cycles": break;
		case "config-item": break;
		case "page-number": break;
		case "page-count": break;
		case "time": break;
		case "cell-range-source": break;
		case "detective": break;
		case "operation": break;
		case "highlighted-range": break;
		case "data-pilot-table":
		case "source-cell-range":
		case "source-service":
		case "data-pilot-field":
		case "data-pilot-level":
		case "data-pilot-subtotals":
		case "data-pilot-subtotal":
		case "data-pilot-members":
		case "data-pilot-member":
		case "data-pilot-display-info":
		case "data-pilot-sort-info":
		case "data-pilot-layout-info":
		case "data-pilot-field-reference":
		case "data-pilot-groups":
		case "data-pilot-group":
		case "data-pilot-group-member": break;
		case "rect": break;
		case "dde-connection-decls":
		case "dde-connection-decl":
		case "dde-link":
		case "dde-source": break;
		case "properties": break;
		case "property": break;
		case "a":
			if (Rn[1] !== "/") {
				atag = parsexmltag(Rn[0], false);
				if (!atag.href) break;
				atag.Target = unescapexml(atag.href);
				delete atag.href;
				if (atag.Target.charAt(0) == "#" && atag.Target.indexOf(".") > -1) {
					_Ref = ods_to_csf_3D(atag.Target.slice(1));
					atag.Target = "#" + _Ref[0] + "!" + _Ref[1];
				} else if (atag.Target.match(/^\.\.[\\\/]/)) atag.Target = atag.Target.slice(3);
			}
			break;
		case "table-protection": break;
		case "data-pilot-grand-total": break;
		case "office-document-common-attrs": break;
		default: switch (Rn[2]) {
			case "dc:":
			case "calcext:":
			case "loext:":
			case "ooo:":
			case "chartooo:":
			case "draw:":
			case "style:":
			case "chart:":
			case "form:":
			case "uof:":
			case "表:":
			case "字:": break;
			default: if (opts.WTF) throw new Error(Rn);
		}
	}
	var out = {
		Sheets,
		SheetNames,
		Workbook: WB
	};
	if (opts.bookSheets) delete out.Sheets;
	return out;
}
function parse_ods(zip, opts) {
	opts = opts || {};
	if (safegetzipfile(zip, "META-INF/manifest.xml")) parse_manifest(getzipdata(zip, "META-INF/manifest.xml"), opts);
	var content = getzipstr(zip, "content.xml");
	if (!content) throw new Error("Missing content.xml in ODS / UOF file");
	var wb = parse_content_xml(utf8read(content), opts);
	if (safegetzipfile(zip, "meta.xml")) wb.Props = parse_core_props(getzipdata(zip, "meta.xml"));
	return wb;
}
function parse_fods(data, opts) {
	return parse_content_xml(data, opts);
}
/*! sheetjs (C) 2013-present SheetJS -- http://sheetjs.com */
function u8_to_dataview(array) {
	return new DataView(array.buffer, array.byteOffset, array.byteLength);
}
function u8str(u8) {
	return typeof TextDecoder != "undefined" ? new TextDecoder().decode(u8) : utf8read(a2s(u8));
}
function u8concat(u8a) {
	var len = u8a.reduce(function(acc, x) {
		return acc + x.length;
	}, 0);
	var out = new Uint8Array(len);
	var off = 0;
	u8a.forEach(function(u8) {
		out.set(u8, off);
		off += u8.length;
	});
	return out;
}
function popcnt(x) {
	x -= x >> 1 & 0x55555555;
	x = (x & 858993459) + (x >> 2 & 858993459);
	return (x + (x >> 4) & 0xf0f0f0f) * 16843009 >>> 24;
}
function readDecimal128LE(buf, offset) {
	var exp = (buf[offset + 15] & 127) << 7 | buf[offset + 14] >> 1;
	var mantissa = buf[offset + 14] & 1;
	for (var j = offset + 13; j >= offset; --j) mantissa = mantissa * 256 + buf[j];
	return (buf[offset + 15] & 128 ? -mantissa : mantissa) * Math.pow(10, exp - 6176);
}
function parse_varint49(buf, ptr) {
	var l = ptr ? ptr[0] : 0;
	var usz = buf[l] & 127;
	varint: if (buf[l++] >= 128) {
		usz |= (buf[l] & 127) << 7;
		if (buf[l++] < 128) break varint;
		usz |= (buf[l] & 127) << 14;
		if (buf[l++] < 128) break varint;
		usz |= (buf[l] & 127) << 21;
		if (buf[l++] < 128) break varint;
		usz += (buf[l] & 127) * Math.pow(2, 28);
		++l;
		if (buf[l++] < 128) break varint;
		usz += (buf[l] & 127) * Math.pow(2, 35);
		++l;
		if (buf[l++] < 128) break varint;
		usz += (buf[l] & 127) * Math.pow(2, 42);
		++l;
		if (buf[l++] < 128) break varint;
	}
	if (ptr) ptr[0] = l;
	return usz;
}
function varint_to_i32(buf) {
	var l = 0, i32 = buf[l] & 127;
	varint: if (buf[l++] >= 128) {
		i32 |= (buf[l] & 127) << 7;
		if (buf[l++] < 128) break varint;
		i32 |= (buf[l] & 127) << 14;
		if (buf[l++] < 128) break varint;
		i32 |= (buf[l] & 127) << 21;
		if (buf[l++] < 128) break varint;
		i32 |= (buf[l] & 127) << 28;
	}
	return i32;
}
function parse_shallow(buf) {
	var out = [], ptr = [0];
	while (ptr[0] < buf.length) {
		var off = ptr[0];
		var num = parse_varint49(buf, ptr);
		var type = num & 7;
		num = Math.floor(num / 8);
		var len = 0;
		var res;
		if (num == 0) break;
		switch (type) {
			case 0:
				var l = ptr[0];
				while (buf[ptr[0]++] >= 128);
				res = buf.slice(l, ptr[0]);
				break;
			case 5:
				len = 4;
				res = buf.slice(ptr[0], ptr[0] + len);
				ptr[0] += len;
				break;
			case 1:
				len = 8;
				res = buf.slice(ptr[0], ptr[0] + len);
				ptr[0] += len;
				break;
			case 2:
				len = parse_varint49(buf, ptr);
				res = buf.slice(ptr[0], ptr[0] + len);
				ptr[0] += len;
				break;
			default: throw new Error("PB Type ".concat(type, " for Field ").concat(num, " at offset ").concat(off));
		}
		var v = {
			data: res,
			type
		};
		if (out[num] == null) out[num] = [v];
		else out[num].push(v);
	}
	return out;
}
function mappa(data, cb) {
	return (data == null ? void 0 : data.map(function(d) {
		return cb(d.data);
	})) || [];
}
function parse_iwa_file(buf) {
	var _a;
	var out = [], ptr = [0];
	while (ptr[0] < buf.length) {
		var len = parse_varint49(buf, ptr);
		var ai = parse_shallow(buf.slice(ptr[0], ptr[0] + len));
		ptr[0] += len;
		var res = {
			id: varint_to_i32(ai[1][0].data),
			messages: []
		};
		ai[2].forEach(function(b) {
			var mi = parse_shallow(b.data);
			var fl = varint_to_i32(mi[3][0].data);
			res.messages.push({
				meta: mi,
				data: buf.slice(ptr[0], ptr[0] + fl)
			});
			ptr[0] += fl;
		});
		if ((_a = ai[3]) == null ? void 0 : _a[0]) res.merge = varint_to_i32(ai[3][0].data) >>> 0 > 0;
		out.push(res);
	}
	return out;
}
function parse_snappy_chunk(type, buf) {
	if (type != 0) throw new Error("Unexpected Snappy chunk type ".concat(type));
	var ptr = [0];
	var usz = parse_varint49(buf, ptr);
	var chunks = [];
	while (ptr[0] < buf.length) {
		var tag = buf[ptr[0]] & 3;
		if (tag == 0) {
			var len = buf[ptr[0]++] >> 2;
			if (len < 60) ++len;
			else {
				var c = len - 59;
				len = buf[ptr[0]];
				if (c > 1) len |= buf[ptr[0] + 1] << 8;
				if (c > 2) len |= buf[ptr[0] + 2] << 16;
				if (c > 3) len |= buf[ptr[0] + 3] << 24;
				len >>>= 0;
				len++;
				ptr[0] += c;
			}
			chunks.push(buf.slice(ptr[0], ptr[0] + len));
			ptr[0] += len;
			continue;
		} else {
			var offset = 0, length = 0;
			if (tag == 1) {
				length = (buf[ptr[0]] >> 2 & 7) + 4;
				offset = (buf[ptr[0]++] & 224) << 3;
				offset |= buf[ptr[0]++];
			} else {
				length = (buf[ptr[0]++] >> 2) + 1;
				if (tag == 2) {
					offset = buf[ptr[0]] | buf[ptr[0] + 1] << 8;
					ptr[0] += 2;
				} else {
					offset = (buf[ptr[0]] | buf[ptr[0] + 1] << 8 | buf[ptr[0] + 2] << 16 | buf[ptr[0] + 3] << 24) >>> 0;
					ptr[0] += 4;
				}
			}
			chunks = [u8concat(chunks)];
			if (offset == 0) throw new Error("Invalid offset 0");
			if (offset > chunks[0].length) throw new Error("Invalid offset beyond length");
			if (length >= offset) {
				chunks.push(chunks[0].slice(-offset));
				length -= offset;
				while (length >= chunks[chunks.length - 1].length) {
					chunks.push(chunks[chunks.length - 1]);
					length -= chunks[chunks.length - 1].length;
				}
			}
			chunks.push(chunks[0].slice(-offset, -offset + length));
		}
	}
	var o = u8concat(chunks);
	if (o.length != usz) throw new Error("Unexpected length: ".concat(o.length, " != ").concat(usz));
	return o;
}
function decompress_iwa_file(buf) {
	var out = [];
	var l = 0;
	while (l < buf.length) {
		var t = buf[l++];
		var len = buf[l] | buf[l + 1] << 8 | buf[l + 2] << 16;
		l += 3;
		out.push(parse_snappy_chunk(t, buf.slice(l, l + len)));
		l += len;
	}
	if (l !== buf.length) throw new Error("data is not a valid framed stream!");
	return u8concat(out);
}
function parse_old_storage(buf, sst, rsst, v) {
	var dv = u8_to_dataview(buf);
	var flags = dv.getUint32(4, true);
	var data_offset = (v > 1 ? 12 : 8) + popcnt(flags & (v > 1 ? 3470 : 398)) * 4;
	var ridx = -1, sidx = -1, ieee = NaN, dt = new Date(2001, 0, 1);
	if (flags & 512) {
		ridx = dv.getUint32(data_offset, true);
		data_offset += 4;
	}
	data_offset += popcnt(flags & (v > 1 ? 12288 : 4096)) * 4;
	if (flags & 16) {
		sidx = dv.getUint32(data_offset, true);
		data_offset += 4;
	}
	if (flags & 32) {
		ieee = dv.getFloat64(data_offset, true);
		data_offset += 8;
	}
	if (flags & 64) {
		dt.setTime(dt.getTime() + dv.getFloat64(data_offset, true) * 1e3);
		data_offset += 8;
	}
	var ret;
	switch (buf[2]) {
		case 0: break;
		case 2:
			ret = {
				t: "n",
				v: ieee
			};
			break;
		case 3:
			ret = {
				t: "s",
				v: sst[sidx]
			};
			break;
		case 5:
			ret = {
				t: "d",
				v: dt
			};
			break;
		case 6:
			ret = {
				t: "b",
				v: ieee > 0
			};
			break;
		case 7:
			ret = {
				t: "n",
				v: ieee / 86400
			};
			break;
		case 8:
			ret = {
				t: "e",
				v: 0
			};
			break;
		case 9:
			if (ridx > -1) ret = {
				t: "s",
				v: rsst[ridx]
			};
			else if (sidx > -1) ret = {
				t: "s",
				v: sst[sidx]
			};
			else if (!isNaN(ieee)) ret = {
				t: "n",
				v: ieee
			};
			else throw new Error("Unsupported cell type ".concat(buf.slice(0, 4)));
			break;
		default: throw new Error("Unsupported cell type ".concat(buf.slice(0, 4)));
	}
	return ret;
}
function parse_new_storage(buf, sst, rsst) {
	var dv = u8_to_dataview(buf);
	var flags = dv.getUint32(8, true);
	var data_offset = 12;
	var ridx = -1, sidx = -1, d128 = NaN, ieee = NaN, dt = new Date(2001, 0, 1);
	if (flags & 1) {
		d128 = readDecimal128LE(buf, data_offset);
		data_offset += 16;
	}
	if (flags & 2) {
		ieee = dv.getFloat64(data_offset, true);
		data_offset += 8;
	}
	if (flags & 4) {
		dt.setTime(dt.getTime() + dv.getFloat64(data_offset, true) * 1e3);
		data_offset += 8;
	}
	if (flags & 8) {
		sidx = dv.getUint32(data_offset, true);
		data_offset += 4;
	}
	if (flags & 16) {
		ridx = dv.getUint32(data_offset, true);
		data_offset += 4;
	}
	var ret;
	switch (buf[1]) {
		case 0: break;
		case 2:
			ret = {
				t: "n",
				v: d128
			};
			break;
		case 3:
			ret = {
				t: "s",
				v: sst[sidx]
			};
			break;
		case 5:
			ret = {
				t: "d",
				v: dt
			};
			break;
		case 6:
			ret = {
				t: "b",
				v: ieee > 0
			};
			break;
		case 7:
			ret = {
				t: "n",
				v: ieee / 86400
			};
			break;
		case 8:
			ret = {
				t: "e",
				v: 0
			};
			break;
		case 9:
			if (ridx > -1) ret = {
				t: "s",
				v: rsst[ridx]
			};
			else throw new Error("Unsupported cell type ".concat(buf[1], " : ").concat(flags & 31, " : ").concat(buf.slice(0, 4)));
			break;
		case 10:
			ret = {
				t: "n",
				v: d128
			};
			break;
		default: throw new Error("Unsupported cell type ".concat(buf[1], " : ").concat(flags & 31, " : ").concat(buf.slice(0, 4)));
	}
	return ret;
}
function parse_cell_storage(buf, sst, rsst) {
	switch (buf[0]) {
		case 0:
		case 1:
		case 2:
		case 3: return parse_old_storage(buf, sst, rsst, buf[0]);
		case 5: return parse_new_storage(buf, sst, rsst);
		default: throw new Error("Unsupported payload version ".concat(buf[0]));
	}
}
function parse_TSP_Reference(buf) {
	return parse_varint49(parse_shallow(buf)[1][0].data);
}
function parse_TST_TableDataList(M, root) {
	var pb = parse_shallow(root.data);
	var type = varint_to_i32(pb[1][0].data);
	var entries = pb[3];
	var data = [];
	(entries || []).forEach(function(entry) {
		var le = parse_shallow(entry.data);
		var key = varint_to_i32(le[1][0].data) >>> 0;
		switch (type) {
			case 1:
				data[key] = u8str(le[3][0].data);
				break;
			case 8:
				var rtpref = M[parse_TSP_Reference(parse_shallow(M[parse_TSP_Reference(le[9][0].data)][0].data)[1][0].data)][0];
				var mtype = varint_to_i32(rtpref.meta[1][0].data);
				if (mtype != 2001) throw new Error("2000 unexpected reference to ".concat(mtype));
				data[key] = parse_shallow(rtpref.data)[3].map(function(x) {
					return u8str(x.data);
				}).join("");
		}
	});
	return data;
}
function parse_TST_TileRowInfo(u8, type) {
	var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
	var pb = parse_shallow(u8);
	var R = varint_to_i32(pb[1][0].data) >>> 0;
	var cnt = varint_to_i32(pb[2][0].data) >>> 0;
	var wide_offsets = ((_b = (_a = pb[8]) == null ? void 0 : _a[0]) == null ? void 0 : _b.data) && varint_to_i32(pb[8][0].data) > 0 || false;
	var used_storage_u8, used_storage;
	if (((_d = (_c = pb[7]) == null ? void 0 : _c[0]) == null ? void 0 : _d.data) && type != 0) {
		used_storage_u8 = (_f = (_e = pb[7]) == null ? void 0 : _e[0]) == null ? void 0 : _f.data;
		used_storage = (_h = (_g = pb[6]) == null ? void 0 : _g[0]) == null ? void 0 : _h.data;
	} else if (((_j = (_i = pb[4]) == null ? void 0 : _i[0]) == null ? void 0 : _j.data) && type != 1) {
		used_storage_u8 = (_l = (_k = pb[4]) == null ? void 0 : _k[0]) == null ? void 0 : _l.data;
		used_storage = (_n = (_m = pb[3]) == null ? void 0 : _m[0]) == null ? void 0 : _n.data;
	} else throw "NUMBERS Tile missing ".concat(type, " cell storage");
	var width = wide_offsets ? 4 : 1;
	var used_storage_offsets = u8_to_dataview(used_storage_u8);
	var offsets = [];
	for (var C = 0; C < used_storage_u8.length / 2; ++C) {
		var off = used_storage_offsets.getUint16(C * 2, true);
		if (off < 65535) offsets.push([C, off]);
	}
	if (offsets.length != cnt) throw "Expected ".concat(cnt, " cells, found ").concat(offsets.length);
	var cells = [];
	for (C = 0; C < offsets.length - 1; ++C) cells[offsets[C][0]] = used_storage.subarray(offsets[C][1] * width, offsets[C + 1][1] * width);
	if (offsets.length >= 1) cells[offsets[offsets.length - 1][0]] = used_storage.subarray(offsets[offsets.length - 1][1] * width);
	return {
		R,
		cells
	};
}
function parse_TST_Tile(M, root) {
	var _a;
	var pb = parse_shallow(root.data);
	var storage = ((_a = pb == null ? void 0 : pb[7]) == null ? void 0 : _a[0]) ? varint_to_i32(pb[7][0].data) >>> 0 > 0 ? 1 : 0 : -1;
	var ri = mappa(pb[5], function(u8) {
		return parse_TST_TileRowInfo(u8, storage);
	});
	return {
		nrows: varint_to_i32(pb[4][0].data) >>> 0,
		data: ri.reduce(function(acc, x) {
			if (!acc[x.R]) acc[x.R] = [];
			x.cells.forEach(function(cell, C) {
				if (acc[x.R][C]) throw new Error("Duplicate cell r=".concat(x.R, " c=").concat(C));
				acc[x.R][C] = cell;
			});
			return acc;
		}, [])
	};
}
function parse_TST_TableModelArchive(M, root, ws) {
	var _a;
	var pb = parse_shallow(root.data);
	var range = {
		s: {
			r: 0,
			c: 0
		},
		e: {
			r: 0,
			c: 0
		}
	};
	range.e.r = (varint_to_i32(pb[6][0].data) >>> 0) - 1;
	if (range.e.r < 0) throw new Error("Invalid row varint ".concat(pb[6][0].data));
	range.e.c = (varint_to_i32(pb[7][0].data) >>> 0) - 1;
	if (range.e.c < 0) throw new Error("Invalid col varint ".concat(pb[7][0].data));
	ws["!ref"] = encode_range(range);
	var store = parse_shallow(pb[4][0].data);
	var sst = parse_TST_TableDataList(M, M[parse_TSP_Reference(store[4][0].data)][0]);
	var rsst = ((_a = store[17]) == null ? void 0 : _a[0]) ? parse_TST_TableDataList(M, M[parse_TSP_Reference(store[17][0].data)][0]) : [];
	var tile = parse_shallow(store[3][0].data);
	var _R = 0;
	tile[1].forEach(function(t) {
		var ref = M[parse_TSP_Reference(parse_shallow(t.data)[2][0].data)][0];
		var mtype = varint_to_i32(ref.meta[1][0].data);
		if (mtype != 6002) throw new Error("6001 unexpected reference to ".concat(mtype));
		var _tile = parse_TST_Tile(M, ref);
		_tile.data.forEach(function(row, R) {
			row.forEach(function(buf, C) {
				var addr = encode_cell({
					r: _R + R,
					c: C
				});
				var res = parse_cell_storage(buf, sst, rsst);
				if (res) ws[addr] = res;
			});
		});
		_R += _tile.nrows;
	});
}
function parse_TST_TableInfoArchive(M, root) {
	var pb = parse_shallow(root.data);
	var out = { "!ref": "A1" };
	var tableref = M[parse_TSP_Reference(pb[2][0].data)];
	var mtype = varint_to_i32(tableref[0].meta[1][0].data);
	if (mtype != 6001) throw new Error("6000 unexpected reference to ".concat(mtype));
	parse_TST_TableModelArchive(M, tableref[0], out);
	return out;
}
function parse_TN_SheetArchive(M, root) {
	var _a;
	var pb = parse_shallow(root.data);
	var out = {
		name: ((_a = pb[1]) == null ? void 0 : _a[0]) ? u8str(pb[1][0].data) : "",
		sheets: []
	};
	mappa(pb[2], parse_TSP_Reference).forEach(function(off) {
		M[off].forEach(function(m) {
			if (varint_to_i32(m.meta[1][0].data) == 6e3) out.sheets.push(parse_TST_TableInfoArchive(M, m));
		});
	});
	return out;
}
function parse_TN_DocumentArchive(M, root) {
	var out = book_new();
	mappa(parse_shallow(root.data)[1], parse_TSP_Reference).forEach(function(off) {
		M[off].forEach(function(m) {
			if (varint_to_i32(m.meta[1][0].data) == 2) {
				var root2 = parse_TN_SheetArchive(M, m);
				root2.sheets.forEach(function(sheet, idx) {
					book_append_sheet(out, sheet, idx == 0 ? root2.name : root2.name + "_" + idx, true);
				});
			}
		});
	});
	if (out.SheetNames.length == 0) throw new Error("Empty NUMBERS file");
	return out;
}
function parse_numbers_iwa(cfb) {
	var _a, _b, _c, _d;
	var M = {}, indices = [];
	cfb.FullPaths.forEach(function(p) {
		if (p.match(/\.iwpv2/)) throw new Error("Unsupported password protection");
	});
	cfb.FileIndex.forEach(function(s) {
		if (!s.name.match(/\.iwa$/)) return;
		var o;
		try {
			o = decompress_iwa_file(s.content);
		} catch (e) {
			return console.log("?? " + s.content.length + " " + (e.message || e));
		}
		var packets;
		try {
			packets = parse_iwa_file(o);
		} catch (e) {
			return console.log("## " + (e.message || e));
		}
		packets.forEach(function(packet) {
			M[packet.id] = packet.messages;
			indices.push(packet.id);
		});
	});
	if (!indices.length) throw new Error("File has no messages");
	var docroot = ((_d = (_c = (_b = (_a = M == null ? void 0 : M[1]) == null ? void 0 : _a[0]) == null ? void 0 : _b.meta) == null ? void 0 : _c[1]) == null ? void 0 : _d[0].data) && varint_to_i32(M[1][0].meta[1][0].data) == 1 && M[1][0];
	if (!docroot) indices.forEach(function(idx) {
		M[idx].forEach(function(iwam) {
			if (varint_to_i32(iwam.meta[1][0].data) >>> 0 == 1) {
				if (!docroot) docroot = iwam;
				else throw new Error("Document has multiple roots");
			}
		});
	});
	if (!docroot) throw new Error("Cannot find Document root");
	return parse_TN_DocumentArchive(M, docroot);
}
function fix_opts_func(defaults) {
	return function fix_opts(opts) {
		for (var i = 0; i != defaults.length; ++i) {
			var d = defaults[i];
			if (opts[d[0]] === void 0) opts[d[0]] = d[1];
			if (d[2] === "n") opts[d[0]] = Number(opts[d[0]]);
		}
	};
}
function fix_read_opts(opts) {
	fix_opts_func([
		["cellNF", false],
		["cellHTML", true],
		["cellFormula", true],
		["cellStyles", false],
		["cellText", true],
		["cellDates", false],
		["sheetStubs", false],
		[
			"sheetRows",
			0,
			"n"
		],
		["bookDeps", false],
		["bookSheets", false],
		["bookProps", false],
		["bookFiles", false],
		["bookVBA", false],
		["password", ""],
		["WTF", false]
	])(opts);
}
function get_sheet_type(n) {
	if (RELS.WS.indexOf(n) > -1) return "sheet";
	if (RELS.CS && n == RELS.CS) return "chart";
	if (RELS.DS && n == RELS.DS) return "dialog";
	if (RELS.MS && n == RELS.MS) return "macro";
	return n && n.length ? n : "sheet";
}
function safe_parse_wbrels(wbrels, sheets) {
	if (!wbrels) return 0;
	try {
		wbrels = sheets.map(function pwbr(w) {
			if (!w.id) w.id = w.strRelID;
			return [
				w.name,
				wbrels["!id"][w.id].Target,
				get_sheet_type(wbrels["!id"][w.id].Type)
			];
		});
	} catch (e) {
		return null;
	}
	return !wbrels || wbrels.length === 0 ? null : wbrels;
}
function safe_parse_sheet(zip, path, relsPath, sheet, idx, sheetRels, sheets, stype, opts, wb, themes, styles) {
	try {
		sheetRels[sheet] = parse_rels(getzipstr(zip, relsPath, true), path);
		var data = getzipdata(zip, path);
		var _ws;
		switch (stype) {
			case "sheet":
				_ws = parse_ws(data, path, idx, opts, sheetRels[sheet], wb, themes, styles);
				break;
			case "chart":
				_ws = parse_cs(data, path, idx, opts, sheetRels[sheet], wb, themes, styles);
				if (!_ws || !_ws["!drawel"]) break;
				var dfile = resolve_path(_ws["!drawel"].Target, path);
				var drelsp = get_rels_path(dfile);
				var chartp = resolve_path(parse_drawing(getzipstr(zip, dfile, true), parse_rels(getzipstr(zip, drelsp, true), dfile)), dfile);
				var crelsp = get_rels_path(chartp);
				_ws = parse_chart(getzipstr(zip, chartp, true), chartp, opts, parse_rels(getzipstr(zip, crelsp, true), chartp), wb, _ws);
				break;
			case "macro":
				_ws = parse_ms(data, path, idx, opts, sheetRels[sheet], wb, themes, styles);
				break;
			case "dialog":
				_ws = parse_ds(data, path, idx, opts, sheetRels[sheet], wb, themes, styles);
				break;
			default: throw new Error("Unrecognized sheet type " + stype);
		}
		sheets[sheet] = _ws;
		var tcomments = [];
		if (sheetRels && sheetRels[sheet]) keys(sheetRels[sheet]).forEach(function(n) {
			var dfile = "";
			if (sheetRels[sheet][n].Type == RELS.CMNT) {
				dfile = resolve_path(sheetRels[sheet][n].Target, path);
				var comments = parse_cmnt(getzipdata(zip, dfile, true), dfile, opts);
				if (!comments || !comments.length) return;
				sheet_insert_comments(_ws, comments, false);
			}
			if (sheetRels[sheet][n].Type == RELS.TCMNT) {
				dfile = resolve_path(sheetRels[sheet][n].Target, path);
				tcomments = tcomments.concat(parse_tcmnt_xml(getzipdata(zip, dfile, true), opts));
			}
		});
		if (tcomments && tcomments.length) sheet_insert_comments(_ws, tcomments, true, opts.people || []);
	} catch (e) {
		if (opts.WTF) throw e;
	}
}
function strip_front_slash(x) {
	return x.charAt(0) == "/" ? x.slice(1) : x;
}
function parse_zip(zip, opts) {
	make_ssf();
	opts = opts || {};
	fix_read_opts(opts);
	if (safegetzipfile(zip, "META-INF/manifest.xml")) return parse_ods(zip, opts);
	if (safegetzipfile(zip, "objectdata.xml")) return parse_ods(zip, opts);
	if (safegetzipfile(zip, "Index/Document.iwa")) {
		if (typeof Uint8Array == "undefined") throw new Error("NUMBERS file parsing requires Uint8Array support");
		if (typeof parse_numbers_iwa != "undefined") {
			if (zip.FileIndex) return parse_numbers_iwa(zip);
			var _zip = CFB.utils.cfb_new();
			zipentries(zip).forEach(function(e) {
				zip_add_file(_zip, e, getzipbin(zip, e));
			});
			return parse_numbers_iwa(_zip);
		}
		throw new Error("Unsupported NUMBERS file");
	}
	if (!safegetzipfile(zip, "[Content_Types].xml")) {
		if (safegetzipfile(zip, "index.xml.gz")) throw new Error("Unsupported NUMBERS 08 file");
		if (safegetzipfile(zip, "index.xml")) throw new Error("Unsupported NUMBERS 09 file");
		throw new Error("Unsupported ZIP file");
	}
	var entries = zipentries(zip);
	var dir = parse_ct(getzipstr(zip, "[Content_Types].xml"));
	var xlsb = false;
	var sheets, binname;
	if (dir.workbooks.length === 0) {
		binname = "xl/workbook.xml";
		if (getzipdata(zip, binname, true)) dir.workbooks.push(binname);
	}
	if (dir.workbooks.length === 0) {
		binname = "xl/workbook.bin";
		if (!getzipdata(zip, binname, true)) throw new Error("Could not find workbook");
		dir.workbooks.push(binname);
		xlsb = true;
	}
	if (dir.workbooks[0].slice(-3) == "bin") xlsb = true;
	var themes = {};
	var styles = {};
	if (!opts.bookSheets && !opts.bookProps) {
		strs = [];
		if (dir.sst) try {
			strs = parse_sst(getzipdata(zip, strip_front_slash(dir.sst)), dir.sst, opts);
		} catch (e) {
			if (opts.WTF) throw e;
		}
		if (opts.cellStyles && dir.themes.length) themes = parse_theme(getzipstr(zip, dir.themes[0].replace(/^\//, ""), true) || "", dir.themes[0], opts);
		if (dir.style) styles = parse_sty(getzipdata(zip, strip_front_slash(dir.style)), dir.style, themes, opts);
	}
	dir.links.map(function(link) {
		try {
			var rels = parse_rels(getzipstr(zip, get_rels_path(strip_front_slash(link))), link);
			return parse_xlink(getzipdata(zip, strip_front_slash(link)), rels, link, opts);
		} catch (e) {}
	});
	var wb = parse_wb(getzipdata(zip, strip_front_slash(dir.workbooks[0])), dir.workbooks[0], opts);
	var props = {}, propdata = "";
	if (dir.coreprops.length) {
		propdata = getzipdata(zip, strip_front_slash(dir.coreprops[0]), true);
		if (propdata) props = parse_core_props(propdata);
		if (dir.extprops.length !== 0) {
			propdata = getzipdata(zip, strip_front_slash(dir.extprops[0]), true);
			if (propdata) parse_ext_props(propdata, props, opts);
		}
	}
	var custprops = {};
	if (!opts.bookSheets || opts.bookProps) {
		if (dir.custprops.length !== 0) {
			propdata = getzipstr(zip, strip_front_slash(dir.custprops[0]), true);
			if (propdata) custprops = parse_cust_props(propdata, opts);
		}
	}
	var out = {};
	if (opts.bookSheets || opts.bookProps) {
		if (wb.Sheets) sheets = wb.Sheets.map(function pluck(x) {
			return x.name;
		});
		else if (props.Worksheets && props.SheetNames.length > 0) sheets = props.SheetNames;
		if (opts.bookProps) {
			out.Props = props;
			out.Custprops = custprops;
		}
		if (opts.bookSheets && typeof sheets !== "undefined") out.SheetNames = sheets;
		if (opts.bookSheets ? out.SheetNames : opts.bookProps) return out;
	}
	sheets = {};
	var deps = {};
	if (opts.bookDeps && dir.calcchain) deps = parse_cc(getzipdata(zip, strip_front_slash(dir.calcchain)), dir.calcchain, opts);
	var i = 0;
	var sheetRels = {};
	var path, relsPath;
	var wbsheets = wb.Sheets;
	props.Worksheets = wbsheets.length;
	props.SheetNames = [];
	for (var j = 0; j != wbsheets.length; ++j) props.SheetNames[j] = wbsheets[j].name;
	var wbext = xlsb ? "bin" : "xml";
	var wbrelsi = dir.workbooks[0].lastIndexOf("/");
	var wbrelsfile = (dir.workbooks[0].slice(0, wbrelsi + 1) + "_rels/" + dir.workbooks[0].slice(wbrelsi + 1) + ".rels").replace(/^\//, "");
	if (!safegetzipfile(zip, wbrelsfile)) wbrelsfile = "xl/_rels/workbook." + wbext + ".rels";
	var wbrels = parse_rels(getzipstr(zip, wbrelsfile, true), wbrelsfile.replace(/_rels.*/, "s5s"));
	if ((dir.metadata || []).length >= 1) opts.xlmeta = parse_xlmeta(getzipdata(zip, strip_front_slash(dir.metadata[0])), dir.metadata[0], opts);
	if ((dir.people || []).length >= 1) opts.people = parse_people_xml(getzipdata(zip, strip_front_slash(dir.people[0])), opts);
	if (wbrels) wbrels = safe_parse_wbrels(wbrels, wb.Sheets);
	var nmode = getzipdata(zip, "xl/worksheets/sheet.xml", true) ? 1 : 0;
	wsloop: for (i = 0; i != props.Worksheets; ++i) {
		var stype = "sheet";
		if (wbrels && wbrels[i]) {
			path = "xl/" + wbrels[i][1].replace(/[\/]?xl\//, "");
			if (!safegetzipfile(zip, path)) path = wbrels[i][1];
			if (!safegetzipfile(zip, path)) path = wbrelsfile.replace(/_rels\/.*$/, "") + wbrels[i][1];
			stype = wbrels[i][2];
		} else {
			path = "xl/worksheets/sheet" + (i + 1 - nmode) + "." + wbext;
			path = path.replace(/sheet0\./, "sheet.");
		}
		relsPath = path.replace(/^(.*)(\/)([^\/]*)$/, "$1/_rels/$3.rels");
		if (opts && opts.sheets != null) switch (typeof opts.sheets) {
			case "number":
				if (i != opts.sheets) continue wsloop;
				break;
			case "string":
				if (props.SheetNames[i].toLowerCase() != opts.sheets.toLowerCase()) continue wsloop;
				break;
			default: if (Array.isArray && Array.isArray(opts.sheets)) {
				var snjseen = false;
				for (var snj = 0; snj != opts.sheets.length; ++snj) {
					if (typeof opts.sheets[snj] == "number" && opts.sheets[snj] == i) snjseen = 1;
					if (typeof opts.sheets[snj] == "string" && opts.sheets[snj].toLowerCase() == props.SheetNames[i].toLowerCase()) snjseen = 1;
				}
				if (!snjseen) continue wsloop;
			}
		}
		safe_parse_sheet(zip, path, relsPath, props.SheetNames[i], i, sheetRels, sheets, stype, opts, wb, themes, styles);
	}
	out = {
		Directory: dir,
		Workbook: wb,
		Props: props,
		Custprops: custprops,
		Deps: deps,
		Sheets: sheets,
		SheetNames: props.SheetNames,
		Strings: strs,
		Styles: styles,
		Themes: themes,
		SSF: dup(table_fmt)
	};
	if (opts && opts.bookFiles) {
		if (zip.files) {
			out.keys = entries;
			out.files = zip.files;
		} else {
			out.keys = [];
			out.files = {};
			zip.FullPaths.forEach(function(p, idx) {
				p = p.replace(/^Root Entry[\/]/, "");
				out.keys.push(p);
				out.files[p] = zip.FileIndex[idx];
			});
		}
	}
	if (opts && opts.bookVBA) {
		if (dir.vba.length > 0) out.vbaraw = getzipdata(zip, strip_front_slash(dir.vba[0]), true);
		else if (dir.defaults && dir.defaults.bin === CT_VBA) out.vbaraw = getzipdata(zip, "xl/vbaProject.bin", true);
	}
	return out;
}
function parse_xlsxcfb(cfb, _opts) {
	var opts = _opts || {};
	var f = "Workbook", data = CFB.find(cfb, f);
	try {
		f = "/!DataSpaces/Version";
		data = CFB.find(cfb, f);
		if (!data || !data.content) throw new Error("ECMA-376 Encrypted file missing " + f);
		parse_DataSpaceVersionInfo(data.content);
		f = "/!DataSpaces/DataSpaceMap";
		data = CFB.find(cfb, f);
		if (!data || !data.content) throw new Error("ECMA-376 Encrypted file missing " + f);
		var dsm = parse_DataSpaceMap(data.content);
		if (dsm.length !== 1 || dsm[0].comps.length !== 1 || dsm[0].comps[0].t !== 0 || dsm[0].name !== "StrongEncryptionDataSpace" || dsm[0].comps[0].v !== "EncryptedPackage") throw new Error("ECMA-376 Encrypted file bad " + f);
		f = "/!DataSpaces/DataSpaceInfo/StrongEncryptionDataSpace";
		data = CFB.find(cfb, f);
		if (!data || !data.content) throw new Error("ECMA-376 Encrypted file missing " + f);
		var seds = parse_DataSpaceDefinition(data.content);
		if (seds.length != 1 || seds[0] != "StrongEncryptionTransform") throw new Error("ECMA-376 Encrypted file bad " + f);
		f = "/!DataSpaces/TransformInfo/StrongEncryptionTransform/!Primary";
		data = CFB.find(cfb, f);
		if (!data || !data.content) throw new Error("ECMA-376 Encrypted file missing " + f);
		parse_Primary(data.content);
	} catch (e) {}
	f = "/EncryptionInfo";
	data = CFB.find(cfb, f);
	if (!data || !data.content) throw new Error("ECMA-376 Encrypted file missing " + f);
	var einfo = parse_EncryptionInfo(data.content);
	f = "/EncryptedPackage";
	data = CFB.find(cfb, f);
	if (!data || !data.content) throw new Error("ECMA-376 Encrypted file missing " + f);
	if (einfo[0] == 4 && typeof decrypt_agile !== "undefined") return decrypt_agile(einfo[1], data.content, opts.password || "", opts);
	if (einfo[0] == 2 && typeof decrypt_std76 !== "undefined") return decrypt_std76(einfo[1], data.content, opts.password || "", opts);
	throw new Error("File is password-protected");
}
function firstbyte(f, o) {
	var x = "";
	switch ((o || {}).type || "base64") {
		case "buffer": return [
			f[0],
			f[1],
			f[2],
			f[3],
			f[4],
			f[5],
			f[6],
			f[7]
		];
		case "base64":
			x = Base64_decode(f.slice(0, 12));
			break;
		case "binary":
			x = f;
			break;
		case "array": return [
			f[0],
			f[1],
			f[2],
			f[3],
			f[4],
			f[5],
			f[6],
			f[7]
		];
		default: throw new Error("Unrecognized type " + (o && o.type || "undefined"));
	}
	return [
		x.charCodeAt(0),
		x.charCodeAt(1),
		x.charCodeAt(2),
		x.charCodeAt(3),
		x.charCodeAt(4),
		x.charCodeAt(5),
		x.charCodeAt(6),
		x.charCodeAt(7)
	];
}
function read_cfb(cfb, opts) {
	if (CFB.find(cfb, "EncryptedPackage")) return parse_xlsxcfb(cfb, opts);
	return parse_xlscfb(cfb, opts);
}
function read_zip(data, opts) {
	var zip, d = data;
	var o = opts || {};
	if (!o.type) o.type = has_buf && Buffer.isBuffer(data) ? "buffer" : "base64";
	zip = zip_read(d, o);
	return parse_zip(zip, o);
}
function read_plaintext(data, o) {
	var i = 0;
	main: while (i < data.length) switch (data.charCodeAt(i)) {
		case 10:
		case 13:
		case 32:
			++i;
			break;
		case 60: return parse_xlml(data.slice(i), o);
		default: break main;
	}
	return PRN.to_workbook(data, o);
}
function read_plaintext_raw(data, o) {
	var str = "", bytes = firstbyte(data, o);
	switch (o.type) {
		case "base64":
			str = Base64_decode(data);
			break;
		case "binary":
			str = data;
			break;
		case "buffer":
			str = data.toString("binary");
			break;
		case "array":
			str = cc2str(data);
			break;
		default: throw new Error("Unrecognized type " + o.type);
	}
	if (bytes[0] == 239 && bytes[1] == 187 && bytes[2] == 191) str = utf8read(str);
	o.type = "binary";
	return read_plaintext(str, o);
}
function read_utf16(data, o) {
	var d = data;
	if (o.type == "base64") d = Base64_decode(d);
	d = $cptable.utils.decode(1200, d.slice(2), "str");
	o.type = "binary";
	return read_plaintext(d, o);
}
function bstrify(data) {
	return !data.match(/[^\x00-\x7F]/) ? data : utf8write(data);
}
function read_prn(data, d, o, str) {
	if (str) {
		o.type = "string";
		return PRN.to_workbook(data, o);
	}
	return PRN.to_workbook(d, o);
}
function readSync(data, opts) {
	reset_cp();
	var o = opts || {};
	if (typeof ArrayBuffer !== "undefined" && data instanceof ArrayBuffer) return readSync(new Uint8Array(data), (o = dup(o), o.type = "array", o));
	if (typeof Uint8Array !== "undefined" && data instanceof Uint8Array && !o.type) o.type = typeof Deno !== "undefined" ? "buffer" : "array";
	var d = data, n = [
		0,
		0,
		0,
		0
	], str = false;
	if (o.cellStyles) {
		o.cellNF = true;
		o.sheetStubs = true;
	}
	_ssfopts = {};
	if (o.dateNF) _ssfopts.dateNF = o.dateNF;
	if (!o.type) o.type = has_buf && Buffer.isBuffer(data) ? "buffer" : "base64";
	if (o.type == "file") {
		o.type = has_buf ? "buffer" : "binary";
		d = read_binary(data);
		if (typeof Uint8Array !== "undefined" && !has_buf) o.type = "array";
	}
	if (o.type == "string") {
		str = true;
		o.type = "binary";
		o.codepage = 65001;
		d = bstrify(data);
	}
	if (o.type == "array" && typeof Uint8Array !== "undefined" && data instanceof Uint8Array && typeof ArrayBuffer !== "undefined") {
		var vu = new Uint8Array(/* @__PURE__ */ new ArrayBuffer(3));
		vu.foo = "bar";
		if (!vu.foo) {
			o = dup(o);
			o.type = "array";
			return readSync(ab2a(d), o);
		}
	}
	switch ((n = firstbyte(d, o))[0]) {
		case 208:
			if (n[1] === 207 && n[2] === 17 && n[3] === 224 && n[4] === 161 && n[5] === 177 && n[6] === 26 && n[7] === 225) return read_cfb(CFB.read(d, o), o);
			break;
		case 9:
			if (n[1] <= 8) return parse_xlscfb(d, o);
			break;
		case 60: return parse_xlml(d, o);
		case 73:
			if (n[1] === 73 && n[2] === 42 && n[3] === 0) throw new Error("TIFF Image File is not a spreadsheet");
			if (n[1] === 68) return read_wb_ID(d, o);
			break;
		case 84:
			if (n[1] === 65 && n[2] === 66 && n[3] === 76) return DIF.to_workbook(d, o);
			break;
		case 80: return n[1] === 75 && n[2] < 9 && n[3] < 9 ? read_zip(d, o) : read_prn(data, d, o, str);
		case 239: return n[3] === 60 ? parse_xlml(d, o) : read_prn(data, d, o, str);
		case 255:
			if (n[1] === 254) return read_utf16(d, o);
			else if (n[1] === 0 && n[2] === 2 && n[3] === 0) return WK_.to_workbook(d, o);
			break;
		case 0:
			if (n[1] === 0) {
				if (n[2] >= 2 && n[3] === 0) return WK_.to_workbook(d, o);
				if (n[2] === 0 && (n[3] === 8 || n[3] === 9)) return WK_.to_workbook(d, o);
			}
			break;
		case 3:
		case 131:
		case 139:
		case 140: return DBF.to_workbook(d, o);
		case 123:
			if (n[1] === 92 && n[2] === 114 && n[3] === 116) return RTF.to_workbook(d, o);
			break;
		case 10:
		case 13:
		case 32: return read_plaintext_raw(d, o);
		case 137: if (n[1] === 80 && n[2] === 78 && n[3] === 71) throw new Error("PNG Image File is not a spreadsheet");
	}
	if (DBF_SUPPORTED_VERSIONS.indexOf(n[0]) > -1 && n[2] <= 12 && n[3] <= 31) return DBF.to_workbook(d, o);
	return read_prn(data, d, o, str);
}
function make_json_row(sheet, r, R, cols, header, hdr, dense, o) {
	var rr = encode_row(R);
	var defval = o.defval, raw = o.raw || !Object.prototype.hasOwnProperty.call(o, "raw");
	var isempty = true;
	var row = header === 1 ? [] : {};
	if (header !== 1) {
		if (Object.defineProperty) try {
			Object.defineProperty(row, "__rowNum__", {
				value: R,
				enumerable: false
			});
		} catch (e) {
			row.__rowNum__ = R;
		}
		else row.__rowNum__ = R;
	}
	if (!dense || sheet[R]) for (var C = r.s.c; C <= r.e.c; ++C) {
		var val = dense ? sheet[R][C] : sheet[cols[C] + rr];
		if (val === void 0 || val.t === void 0) {
			if (defval === void 0) continue;
			if (hdr[C] != null) row[hdr[C]] = defval;
			continue;
		}
		var v = val.v;
		switch (val.t) {
			case "z":
				if (v == null) break;
				continue;
			case "e":
				v = v == 0 ? null : void 0;
				break;
			case "s":
			case "d":
			case "b":
			case "n": break;
			default: throw new Error("unrecognized type " + val.t);
		}
		if (hdr[C] != null) {
			if (v == null) {
				if (val.t == "e" && v === null) row[hdr[C]] = null;
				else if (defval !== void 0) row[hdr[C]] = defval;
				else if (raw && v === null) row[hdr[C]] = null;
				else continue;
			} else row[hdr[C]] = raw && (val.t !== "n" || val.t === "n" && o.rawNumbers !== false) ? v : format_cell(val, v, o);
			if (v != null) isempty = false;
		}
	}
	return {
		row,
		isempty
	};
}
function sheet_to_json(sheet, opts) {
	if (sheet == null || sheet["!ref"] == null) return [];
	var val = {
		t: "n",
		v: 0
	}, header = 0, offset = 1, hdr = [], v = 0, vv = "";
	var r = {
		s: {
			r: 0,
			c: 0
		},
		e: {
			r: 0,
			c: 0
		}
	};
	var o = opts || {};
	var range = o.range != null ? o.range : sheet["!ref"];
	if (o.header === 1) header = 1;
	else if (o.header === "A") header = 2;
	else if (Array.isArray(o.header)) header = 3;
	else if (o.header == null) header = 0;
	switch (typeof range) {
		case "string":
			r = safe_decode_range(range);
			break;
		case "number":
			r = safe_decode_range(sheet["!ref"]);
			r.s.r = range;
			break;
		default: r = range;
	}
	if (header > 0) offset = 0;
	var rr = encode_row(r.s.r);
	var cols = [];
	var out = [];
	var outi = 0, counter = 0;
	var dense = Array.isArray(sheet);
	var R = r.s.r, C = 0;
	var header_cnt = {};
	if (dense && !sheet[R]) sheet[R] = [];
	var colinfo = o.skipHidden && sheet["!cols"] || [];
	var rowinfo = o.skipHidden && sheet["!rows"] || [];
	for (C = r.s.c; C <= r.e.c; ++C) {
		if ((colinfo[C] || {}).hidden) continue;
		cols[C] = encode_col(C);
		val = dense ? sheet[R][C] : sheet[cols[C] + rr];
		switch (header) {
			case 1:
				hdr[C] = C - r.s.c;
				break;
			case 2:
				hdr[C] = cols[C];
				break;
			case 3:
				hdr[C] = o.header[C - r.s.c];
				break;
			default:
				if (val == null) val = {
					w: "__EMPTY",
					t: "s"
				};
				vv = v = format_cell(val, null, o);
				counter = header_cnt[v] || 0;
				if (!counter) header_cnt[v] = 1;
				else {
					do
						vv = v + "_" + counter++;
					while (header_cnt[vv]);
					header_cnt[v] = counter;
					header_cnt[vv] = 1;
				}
				hdr[C] = vv;
		}
	}
	for (R = r.s.r + offset; R <= r.e.r; ++R) {
		if ((rowinfo[R] || {}).hidden) continue;
		var row = make_json_row(sheet, r, R, cols, header, hdr, dense, o);
		if (row.isempty === false || (header === 1 ? o.blankrows !== false : !!o.blankrows)) out[outi++] = row.row;
	}
	out.length = outi;
	return out;
}
var qreg = /"/g;
function make_csv_row(sheet, r, R, cols, fs, rs, FS, o) {
	var isempty = true;
	var row = [], txt = "", rr = encode_row(R);
	for (var C = r.s.c; C <= r.e.c; ++C) {
		if (!cols[C]) continue;
		var val = o.dense ? (sheet[R] || [])[C] : sheet[cols[C] + rr];
		if (val == null) txt = "";
		else if (val.v != null) {
			isempty = false;
			txt = "" + (o.rawNumbers && val.t == "n" ? val.v : format_cell(val, null, o));
			for (var i = 0, cc = 0; i !== txt.length; ++i) if ((cc = txt.charCodeAt(i)) === fs || cc === rs || cc === 34 || o.forceQuotes) {
				txt = "\"" + txt.replace(qreg, "\"\"") + "\"";
				break;
			}
			if (txt == "ID") txt = "\"ID\"";
		} else if (val.f != null && !val.F) {
			isempty = false;
			txt = "=" + val.f;
			if (txt.indexOf(",") >= 0) txt = "\"" + txt.replace(qreg, "\"\"") + "\"";
		} else txt = "";
		row.push(txt);
	}
	if (o.blankrows === false && isempty) return null;
	return row.join(FS);
}
function sheet_to_csv(sheet, opts) {
	var out = [];
	var o = opts == null ? {} : opts;
	if (sheet == null || sheet["!ref"] == null) return "";
	var r = safe_decode_range(sheet["!ref"]);
	var FS = o.FS !== void 0 ? o.FS : ",", fs = FS.charCodeAt(0);
	var RS = o.RS !== void 0 ? o.RS : "\n", rs = RS.charCodeAt(0);
	var endregex = new RegExp((FS == "|" ? "\\|" : FS) + "+$");
	var row = "", cols = [];
	o.dense = Array.isArray(sheet);
	var colinfo = o.skipHidden && sheet["!cols"] || [];
	var rowinfo = o.skipHidden && sheet["!rows"] || [];
	for (var C = r.s.c; C <= r.e.c; ++C) if (!(colinfo[C] || {}).hidden) cols[C] = encode_col(C);
	var w = 0;
	for (var R = r.s.r; R <= r.e.r; ++R) {
		if ((rowinfo[R] || {}).hidden) continue;
		row = make_csv_row(sheet, r, R, cols, fs, rs, FS, o);
		if (row == null) continue;
		if (o.strip) row = row.replace(endregex, "");
		if (row || o.blankrows !== false) out.push((w++ ? RS : "") + row);
	}
	delete o.dense;
	return out.join("");
}
function sheet_to_txt(sheet, opts) {
	if (!opts) opts = {};
	opts.FS = "	";
	opts.RS = "\n";
	return sheet_to_csv(sheet, opts);
}
function sheet_to_formulae(sheet) {
	var y = "", x, val = "";
	if (sheet == null || sheet["!ref"] == null) return [];
	var r = safe_decode_range(sheet["!ref"]), rr = "", cols = [], C;
	var cmds = [];
	var dense = Array.isArray(sheet);
	for (C = r.s.c; C <= r.e.c; ++C) cols[C] = encode_col(C);
	for (var R = r.s.r; R <= r.e.r; ++R) {
		rr = encode_row(R);
		for (C = r.s.c; C <= r.e.c; ++C) {
			y = cols[C] + rr;
			x = dense ? (sheet[R] || [])[C] : sheet[y];
			val = "";
			if (x === void 0) continue;
			else if (x.F != null) {
				y = x.F;
				if (!x.f) continue;
				val = x.f;
				if (y.indexOf(":") == -1) y = y + ":" + y;
			}
			if (x.f != null) val = x.f;
			else if (x.t == "z") continue;
			else if (x.t == "n" && x.v != null) val = "" + x.v;
			else if (x.t == "b") val = x.v ? "TRUE" : "FALSE";
			else if (x.w !== void 0) val = "'" + x.w;
			else if (x.v === void 0) continue;
			else if (x.t == "s") val = "'" + x.v;
			else val = "" + x.v;
			cmds[cmds.length] = y + "=" + val;
		}
	}
	return cmds;
}
function sheet_add_json(_ws, js, opts) {
	var o = opts || {};
	var offset = +!o.skipHeader;
	var ws = _ws || {};
	var _R = 0, _C = 0;
	if (ws && o.origin != null) {
		if (typeof o.origin == "number") _R = o.origin;
		else {
			var _origin = typeof o.origin == "string" ? decode_cell(o.origin) : o.origin;
			_R = _origin.r;
			_C = _origin.c;
		}
	}
	var cell;
	var range = {
		s: {
			c: 0,
			r: 0
		},
		e: {
			c: _C,
			r: _R + js.length - 1 + offset
		}
	};
	if (ws["!ref"]) {
		var _range = safe_decode_range(ws["!ref"]);
		range.e.c = Math.max(range.e.c, _range.e.c);
		range.e.r = Math.max(range.e.r, _range.e.r);
		if (_R == -1) {
			_R = _range.e.r + 1;
			range.e.r = _R + js.length - 1 + offset;
		}
	} else if (_R == -1) {
		_R = 0;
		range.e.r = js.length - 1 + offset;
	}
	var hdr = o.header || [], C = 0;
	js.forEach(function(JS, R) {
		keys(JS).forEach(function(k) {
			if ((C = hdr.indexOf(k)) == -1) hdr[C = hdr.length] = k;
			var v = JS[k];
			var t = "z";
			var z = "";
			var ref = encode_cell({
				c: _C + C,
				r: _R + R + offset
			});
			cell = ws_get_cell_stub(ws, ref);
			if (v && typeof v === "object" && !(v instanceof Date)) ws[ref] = v;
			else {
				if (typeof v == "number") t = "n";
				else if (typeof v == "boolean") t = "b";
				else if (typeof v == "string") t = "s";
				else if (v instanceof Date) {
					t = "d";
					if (!o.cellDates) {
						t = "n";
						v = datenum(v);
					}
					z = o.dateNF || table_fmt[14];
				} else if (v === null && o.nullError) {
					t = "e";
					v = 0;
				}
				if (!cell) ws[ref] = cell = {
					t,
					v
				};
				else {
					cell.t = t;
					cell.v = v;
					delete cell.w;
					delete cell.R;
					if (z) cell.z = z;
				}
				if (z) cell.z = z;
			}
		});
	});
	range.e.c = Math.max(range.e.c, _C + hdr.length - 1);
	var __R = encode_row(_R);
	if (offset) for (C = 0; C < hdr.length; ++C) ws[encode_col(C + _C) + __R] = {
		t: "s",
		v: hdr[C]
	};
	ws["!ref"] = encode_range(range);
	return ws;
}
function json_to_sheet(js, opts) {
	return sheet_add_json(null, js, opts);
}
function ws_get_cell_stub(ws, R, C) {
	if (typeof R == "string") {
		if (Array.isArray(ws)) {
			var RC = decode_cell(R);
			if (!ws[RC.r]) ws[RC.r] = [];
			return ws[RC.r][RC.c] || (ws[RC.r][RC.c] = { t: "z" });
		}
		return ws[R] || (ws[R] = { t: "z" });
	}
	if (typeof R != "number") return ws_get_cell_stub(ws, encode_cell(R));
	return ws_get_cell_stub(ws, encode_cell({
		r: R,
		c: C || 0
	}));
}
function wb_sheet_idx(wb, sh) {
	if (typeof sh == "number") {
		if (sh >= 0 && wb.SheetNames.length > sh) return sh;
		throw new Error("Cannot find sheet # " + sh);
	} else if (typeof sh == "string") {
		var idx = wb.SheetNames.indexOf(sh);
		if (idx > -1) return idx;
		throw new Error("Cannot find sheet name |" + sh + "|");
	} else throw new Error("Cannot find sheet |" + sh + "|");
}
function book_new() {
	return {
		SheetNames: [],
		Sheets: {}
	};
}
function book_append_sheet(wb, ws, name, roll) {
	var i = 1;
	if (!name) {
		for (; i <= 65535; ++i, name = void 0) if (wb.SheetNames.indexOf(name = "Sheet" + i) == -1) break;
	}
	if (!name || wb.SheetNames.length >= 65535) throw new Error("Too many worksheets");
	if (roll && wb.SheetNames.indexOf(name) >= 0) {
		var m = name.match(/(^.*?)(\d+)$/);
		i = m && +m[2] || 0;
		var root = m && m[1] || name;
		for (++i; i <= 65535; ++i) if (wb.SheetNames.indexOf(name = root + i) == -1) break;
	}
	check_ws_name(name);
	if (wb.SheetNames.indexOf(name) >= 0) throw new Error("Worksheet with name |" + name + "| already exists!");
	wb.SheetNames.push(name);
	wb.Sheets[name] = ws;
	return name;
}
function book_set_sheet_visibility(wb, sh, vis) {
	if (!wb.Workbook) wb.Workbook = {};
	if (!wb.Workbook.Sheets) wb.Workbook.Sheets = [];
	var idx = wb_sheet_idx(wb, sh);
	if (!wb.Workbook.Sheets[idx]) wb.Workbook.Sheets[idx] = {};
	switch (vis) {
		case 0:
		case 1:
		case 2: break;
		default: throw new Error("Bad sheet visibility setting " + vis);
	}
	wb.Workbook.Sheets[idx].Hidden = vis;
}
function cell_set_number_format(cell, fmt) {
	cell.z = fmt;
	return cell;
}
function cell_set_hyperlink(cell, target, tooltip) {
	if (!target) delete cell.l;
	else {
		cell.l = { Target: target };
		if (tooltip) cell.l.Tooltip = tooltip;
	}
	return cell;
}
function cell_set_internal_link(cell, range, tooltip) {
	return cell_set_hyperlink(cell, "#" + range, tooltip);
}
function cell_add_comment(cell, text, author) {
	if (!cell.c) cell.c = [];
	cell.c.push({
		t: text,
		a: author || "SheetJS"
	});
}
function sheet_set_array_formula(ws, range, formula, dynamic) {
	var rng = typeof range != "string" ? range : safe_decode_range(range);
	var rngstr = typeof range == "string" ? range : encode_range(range);
	for (var R = rng.s.r; R <= rng.e.r; ++R) for (var C = rng.s.c; C <= rng.e.c; ++C) {
		var cell = ws_get_cell_stub(ws, R, C);
		cell.t = "n";
		cell.F = rngstr;
		delete cell.v;
		if (R == rng.s.r && C == rng.s.c) {
			cell.f = formula;
			if (dynamic) cell.D = true;
		}
	}
	return ws;
}
var utils = {
	encode_col,
	encode_row,
	encode_cell,
	encode_range,
	decode_col,
	decode_row,
	split_cell,
	decode_cell,
	decode_range,
	format_cell,
	sheet_add_aoa,
	sheet_add_json,
	sheet_add_dom,
	aoa_to_sheet,
	json_to_sheet,
	table_to_sheet: parse_dom_table,
	table_to_book,
	sheet_to_csv,
	sheet_to_txt,
	sheet_to_json,
	sheet_to_html,
	sheet_to_formulae,
	sheet_to_row_object_array: sheet_to_json,
	sheet_get_cell: ws_get_cell_stub,
	book_new,
	book_append_sheet,
	book_set_sheet_visibility,
	cell_set_number_format,
	cell_set_hyperlink,
	cell_set_internal_link,
	cell_add_comment,
	sheet_set_array_formula,
	consts: {
		SHEET_VISIBLE: 0,
		SHEET_HIDDEN: 1,
		SHEET_VERY_HIDDEN: 2
	}
};
XLSX.version;
// src/engine/excel.js
function open(buffer) {
	try {
		return readSync(buffer, {
			type: "array",
			cellDates: true,
			cellNF: true,
			cellHTML: false,
			cellFormula: false,
			cellStyles: false
		});
	} catch (e) {
		throw new UserError(/password|encrypt/i.test(e.message) ? "This spreadsheet is password protected. Save a copy without the password." : "This spreadsheet could not be opened. It may be damaged.");
	}
}
const openCsv = (text) => readSync(text.replace(/^\ufeff/, ""), {
	type: "string",
	raw: true
});
const sheetNames = (wb) => {
	const v = wb.SheetNames.filter((_, i) => !wb.Workbook?.Sheets?.[i]?.Hidden);
	return v.length ? v : wb.SheetNames;
};
function cellText(v, format) {
	if (v === null || v === void 0) return "";
	if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
	if (typeof v === "number") {
		const f = (format || "").split(";")[0].trim();
		if (Number.isInteger(v) && /^0{2,}$/.test(f)) return String(v).padStart(f.length, "0");
		if (/^0\.0+$/.test(f)) return v.toFixed(f.length - 2);
		return Number.isInteger(v) ? BigInt(v).toString() : String(+v.toPrecision(10));
	}
	if (v instanceof Date) {
		const p = (n) => String(n).padStart(2, "0");
		return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
	}
	return String(v).replace(/\s+/g, " ").trim();
}
function guessHeader(rows) {
	let best = 0, score = -1;
	rows.slice(0, 15).forEach((r, i) => {
		const f = r.filter(Boolean), s = f.length + 1.5 * f.filter((c) => /[a-z]/i.test(c)).length - .6 * i;
		if (f.length >= 2 && s > score + .5) {
			best = i;
			score = s;
		}
	});
	return best;
}
function readSheet(wb, name, headerRow) {
	const ws = wb.Sheets[name];
	if (!ws) throw new UserError(`Worksheet '${name}' was not found.`);
	if (!ws["!ref"]) throw new UserError(`Worksheet '${name}' is empty.`);
	const R = utils.decode_range(ws["!ref"]), rows = [], dates = /* @__PURE__ */ new Set();
	for (let r = 0; r <= R.e.r; r++) {
		const line = [];
		for (let c = 0; c <= R.e.c; c++) {
			const x = ws[utils.encode_cell({
				r,
				c
			})];
			if (x?.v instanceof Date) dates.add(c);
			line.push(!x || x.t === "e" ? "" : cellText(x.v, x.z));
		}
		rows.push(line);
	}
	if (!rows.some((r) => r.some(Boolean))) throw new UserError(`Worksheet '${name}' is empty.`);
	const h = headerRow ? Math.min(Math.max(headerRow - 1, 0), rows.length - 1) : guessHeader(rows), cols = [];
	for (let c = 0; c <= R.e.c; c++) if (rows.slice(h).some((r) => r[c])) cols.push(c);
	const seen = {}, columns = cols.map((c) => {
		const n = rows[h][c] || `Column ${c + 1}`;
		seen[n] = (seen[n] || 0) + 1;
		return seen[n] > 1 ? `${n} (${seen[n]})` : n;
	});
	const data = [], numbers = [];
	rows.slice(h + 1).forEach((r, k) => {
		const v = cols.map((c) => r[c]);
		if (v.some(Boolean)) {
			data.push(v);
			numbers.push(h + 2 + k);
		}
	});
	if (!data.length) throw new UserError(`Worksheet '${name}' has headings but no product rows.`);
	return {
		name,
		headerRow: h + 1,
		columns,
		rows: data,
		numbers,
		warnings: [...dates].filter((c) => cols.includes(c)).map((c) => `Column '${columns[cols.indexOf(c)]}' contains dates. Excel may have changed values such as 4-5 into a date.`)
	};
}
// src/engine/worker.js
const emit = (event, data) => postMessage({
	event,
	data
});
let photo;
let book;
let sheet;
let job;
let stopped = false;
async function fetchAll(base, names) {
	const total = 304e5, got = {};
	return Promise.all(names.map(async (n) => {
		const r = await fetch(base + n);
		if (!r.ok) throw new Error(`Could not load ${n} (${r.status})`);
		const rd = r.body.getReader(), parts = [];
		let size = 0;
		for (;;) {
			const { done, value } = await rd.read();
			if (done) break;
			parts.push(value);
			size += value.length;
			got[n] = size;
			emit("loading", { part: Math.min(.97, Object.values(got).reduce((a, b) => a + b, 0) / total) });
		}
		return new Blob(parts);
	}));
}
async function start({ base }) {
	const [[det, rec, wasm]] = await Promise.all([fetchAll(base, [
		"models/det.json",
		"models/rec.json",
		"vendor/ort-wasm-simd-threaded.wasm"
	]), import(
		/* @vite-ignore */
		base + "vendor/opencv.js"
)]);
	setCv(await globalThis.cv);
	await Promise.all([
		loadFonts(base),
		initBarcodes(base),
		initOcr(base, JSON.parse(await det.text()), JSON.parse(await rec.text()), await wasm.arrayBuffer())
	]);
	emit("loading", { part: 1 });
	return { fonts: [...catalogue()] };
}
const canvas = new OffscreenCanvas(1, 1);
const ctx = canvas.getContext("2d", { willReadFrequently: true });
function paint(p, alpha) {
	canvas.width = p.w;
	canvas.height = p.h;
	const d = ctx.createImageData(p.w, p.h), o = d.data;
	for (let i = 0, j = 0, k = 0; i < p.w * p.h; i++, j += 3, k += 4) {
		o[k] = p.data[j];
		o[k + 1] = p.data[j + 1];
		o[k + 2] = p.data[j + 2];
		o[k + 3] = alpha ? alpha[i] : 255;
	}
	ctx.putImageData(d, 0, 0);
}
const view = (p) => {
	paint(p);
	return canvas.convertToBlob({
		type: "image/jpeg",
		quality: .92
	});
};
async function encode(p, name) {
	const png = /\.png$/i.test(name);
	paint(p, png ? p.alpha : null);
	const blob = await canvas.convertToBlob(png ? { type: "image/png" } : {
		type: "image/jpeg",
		quality: .97
	});
	const s = new OffscreenCanvas(420, Math.round(420 * p.h / p.w)), c = s.getContext("2d");
	c.imageSmoothingQuality = "high";
	c.fillStyle = "#fff";
	c.fillRect(0, 0, s.width, s.height);
	c.drawImage(canvas, 0, 0, s.width, s.height);
	return {
		blob,
		thumb: await s.convertToBlob({
			type: "image/jpeg",
			quality: .85
		}),
		stamp: Date.now()
	};
}
const need = () => {
	if (!photo) throw new UserError("Please add a photo first.");
	return photo;
};
const makeJob = (p) => {
	if (!sheet) throw new UserError("Please add a spreadsheet first.");
	return Job.create(need(), sheet, p.regions.map((r) => checked(r, photo.w, photo.h)), p.mapping, p.filename || "{SKU}.jpg", p.on_missing || "blank", encode, p.plane);
};
const done = () => {
	if (!job) throw new UserError("There is no finished batch to correct.");
	return job;
};
const api = {
	start,
	async load_image({ file }) {
		if (!/\.(jpe?g|png)$/i.test(file.name)) throw new UserError("Please choose a JPG, JPEG or PNG image.");
		let b;
		try {
			b = await createImageBitmap(file);
		} catch {
			throw new UserError("This image could not be opened. It may be damaged.");
		}
		if (Math.min(b.width, b.height) < 50) throw new UserError("This image is too small to work with.");
		if (b.width * b.height > 6e7) throw new UserError("This image is over 60 megapixels. Please use a smaller copy.");
		canvas.width = b.width;
		canvas.height = b.height;
		ctx.clearRect(0, 0, b.width, b.height);
		ctx.drawImage(b, 0, 0);
		const d = ctx.getImageData(0, 0, b.width, b.height).data, n = b.width * b.height, data = new Uint8Array(n * 3), alpha = new Uint8Array(n);
		let clear = false;
		for (let i = 0, j = 0, k = 0; i < n; i++, j += 3, k += 4) {
			const a = d[k + 3];
			alpha[i] = a;
			if (a < 255) clear = true;
			for (let c = 0; c < 3; c++) data[j + c] = a === 255 ? d[k + c] : Math.round(d[k + c] * a / 255 + 255 - a);
		}
		if (photo) release(photo);
		forget();
		photo = {
			id: `${file.name}|${file.size}|${file.lastModified}|${Date.now()}`,
			w: b.width,
			h: b.height,
			c: 3,
			data,
			keep: true,
			alpha: clear ? alpha : null
		};
		b.close();
		return {
			id: photo.id,
			name: file.name,
			width: photo.w,
			height: photo.h,
			view: await view(photo)
		};
	},
	async list_sheets({ file }) {
		if (!/\.(xlsx?|csv)$/i.test(file.name)) throw new UserError("Please choose an XLSX, XLS or CSV spreadsheet.");
		book = /\.csv$/i.test(file.name) ? openCsv(await file.text()) : open(await file.arrayBuffer());
		sheet = null;
		return {
			name: file.name,
			sheets: sheetNames(book)
		};
	},
	read_sheet({ sheet: name, header_row }) {
		sheet = readSheet(book, name, header_row);
		return {
			sheet: name,
			header_row: sheet.headerRow,
			columns: sheet.columns,
			count: sheet.rows.length,
			rows: sheet.rows.slice(0, 200),
			row_numbers: sheet.numbers.slice(0, 200),
			warnings: sheet.warnings
		};
	},
	detect: ({ plane, find_plane = true }) => detect(need(), plane, find_plane, (message) => emit("detect", { message })),
	async read_box({ quad }) {
		checked({
			quad,
			label: "new box"
		}, need().w, photo.h);
		const [w, h] = quadSize(quad), k = Math.min(4, Math.max(.3, 64 / h)), b = bounds(quad);
		const codes = await findBarcodes(crop(photo, Math.max(0, Math.floor(b[0]) - 12), Math.max(0, Math.floor(b[1]) - 12), Math.min(photo.w, Math.ceil(b[2]) + 12), Math.min(photo.h, Math.ceil(b[3]) + 12)));
		if (codes.length) return {
			text: codes[0].text,
			confidence: 1,
			barcode: true
		};
		const [text, c] = await readLine(warp(photo, mul(localToImage(quad), [
			1 / k,
			0,
			0,
			0,
			1 / k,
			0,
			0,
			0,
			1
		]), Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k)), {
			inverse: true,
			cubic: true,
			edge: true
		}));
		return {
			text,
			confidence: +c.toFixed(3),
			barcode: false
		};
	},
	suggest_mapping: ({ regions, columns }) => suggest(regions, columns, sheet?.rows),
	async preview({ project, row }) {
		const j = await makeJob(project), i = Math.min(row, j.rows.length - 1), [p, issues] = await j.render(j.cells(i));
		return {
			view: await view(p),
			issues,
			texts: j.texts
		};
	},
	check: async ({ project }) => (await makeJob(project)).check(),
	make_room: async ({ project }) => (await makeJob(project)).makeRoom(),
	async generate({ project }) {
		stopped = false;
		job = await makeJob(project);
		job.stop = stopped;
		return job.run((d) => emit("progress", d));
	},
	reset() {
		if (photo) release(photo);
		forget();
		photo = book = sheet = job = void 0;
		return true;
	},
	cancel() {
		stopped = true;
		if (job) job.stop = true;
		return true;
	},
	async fix_preview({ index, overrides, tweaks }) {
		const j = done(), [p, issues] = await j.render(j.cells(index, overrides), tweaks);
		return {
			view: await view(p),
			issues
		};
	},
	fix_save: ({ index, overrides, tweaks }) => done().redo(index, overrides, tweaks),
	approve: ({ index }) => done().approve(index),
	async add_font({ file }) {
		const n = file.name.replace(/\.\w+$/, "");
		try {
			await addFont(n, await file.arrayBuffer());
		} catch {
			throw new UserError("This font file could not be read. Use TTF, OTF, WOFF or WOFF2.");
		}
		forget();
		return [...catalogue()];
	}
};
let queue = Promise.resolve();
onmessage = ({ data: { id, method, params } }) => {
	const go = async () => {
		try {
			postMessage({
				id,
				result: await api[method](params || {})
			});
		} catch (e) {
			if (!(e instanceof UserError)) console.error(method, e);
			postMessage({
				id,
				error: e instanceof UserError ? e.message : `Something went wrong: ${e?.message || e}`
			});
		}
	};
	method === "cancel" ? go() : queue = queue.then(go);
};
