'use strict';
// Ứng dụng "Chủ đầu tư báo cáo giải ngân" (public/cdt/, POST /api/cdt):
//   Chủ đầu tư nhập Biểu 01, 02, 03 (21-25), 03 (26-30): kế hoạch vốn, giải ngân lũy kế, ước giải ngân tháng sau
//   → KBNN nơi giao dịch xác nhận số giải ngân (được điền số KBNN + lý do)
//   → Sở Tài chính xác nhận số kế hoạch vốn (được điền số STC + lý do)
//   Số chốt: giải ngân = số KBNN (nếu có), KHV = số STC (nếu có), còn lại = số CĐT. In / xuất khi đủ xác nhận.
// Dùng chung CSDL với BCĐT-TQ: đọc danh sách dòng chủ đầu tư (rowdef) và số lũy kế của BCĐT-TQ (cells) để tham chiếu.
const crypto = require('crypto');
const C = require('./common'), L = require('./logic'), BT = require('./bieutong'), X = require('./xlsx');
const db = () => L._.db();
const E = (m) => { const e = new Error(m); e.user = true; return e; };
const BIEU = ['b01', 'b02', 'b03a', 'b03b'];
const TT = { CHUA: 'Chưa gửi', GUI: 'Đã gửi', TRA: 'Bị trả lại', XONG: 'Hoàn thành' };
const LOAI = { CDT: 'Chủ đầu tư', KB: 'Kho bạc', STC: 'Sở Tài chính', QT: 'Quản trị' };
const TK_STC = 'Sở Tài chính – xác nhận kế hoạch vốn', TK_QT = 'Quản trị - Phòng Nghiệp vụ 2', MA_MD = 'bc1953';
const tenKB = (p) => 'KBNN - ' + p;
// Nhóm cột để tính tỷ lệ giải ngân và nhập ước giải ngân tháng sau (cột = mã cột lũy kế trong lib/cfg.json)
const NHOM = {
  b01: [['Kế hoạch vốn kéo dài năm 2025 sang năm 2026', [5]], ['Kế hoạch vốn năm 2026', [6]]],
  b02: [['Kế hoạch vốn kéo dài năm 2025 sang năm 2026', [5]], ['Kế hoạch vốn năm 2026', [6]]],
  b03a: [['CT MTQG nông thôn mới', [5, 6]], ['CT MTQG giảm nghèo bền vững', [7, 8]], ['CT MTQG phát triển KTXH vùng đồng bào DTTS', [9, 10]]],
  b03b: [['Kế hoạch vốn giai đoạn 2021-2025 được điều chuyển sang', [6, 7]], ['Kế hoạch vốn năm 2026', [9, 10, 11, 12, 13, 14, 15, 16, 17, 18]]],
};
const TEN_BIEU = { b01: 'Biểu 01 – Vốn NSĐP', b02: 'Biểu 02 – Vốn NSTW', b03a: 'Biểu 03 – CT MTQG 2021-2025', b03b: 'Biểu 03 – CT MTQG 2026-2030' };
const TIEU_DE = {
  b01: 'BÁO CÁO KẾT QUẢ GIẢI NGÂN VỐN ĐẦU TƯ NGÂN SÁCH ĐỊA PHƯƠNG NĂM {nam}',
  b02: 'BÁO CÁO KẾT QUẢ GIẢI NGÂN VỐN ĐẦU TƯ NGÂN SÁCH TRUNG ƯƠNG NĂM {nam}',
  b03a: 'BÁO CÁO GIẢI NGÂN VỐN ĐẦU TƯ NĂM {nam} (VỐN CHUYỂN NGUỒN) – CHƯƠNG TRÌNH MTQG GIAI ĐOẠN 2021-2025',
  b03b: 'BÁO CÁO GIẢI NGÂN VỐN ĐẦU TƯ NĂM {nam} – CHƯƠNG TRÌNH MTQG GIAI ĐOẠN 2026-2030',
};
// Cấu trúc cột mỗi biểu: khu vực lũy kế của biểu gốc (cột tổng 't' + cột chi tiết 'n'), dùng lại cho KHV / lũy kế / trong tháng
const SPEC = {};
BIEU.forEach((bid) => {
  const b = C.byId[bid], area = b.cols.filter((c) => C.nhom(c) === 'lk'), set = new Set(area.map((c) => c.c));
  const tot = (C.TOT[bid] || []).filter((t) => set.has(t[0]));
  SPEC[bid] = { id: bid, title: TEN_BIEU[bid], area: area.map((c) => ({ c: c.c, t: c.t, h1: c.lv[1] || '', h2: String(c.lv[2] || '').replace(/^Kết quả thực hiện k/i, 'K') })), n: area.filter((c) => c.t === 'n').map((c) => c.c), tot, nhom: NHOM[bid].map((g, i) => ({ i, ten: g[0], cols: g[1] })) };
});
const tinhTong = (bid, o) => { SPEC[bid].tot.forEach((t) => { let s = 0; t[1].forEach((c) => { s += Number(o[c]) || 0; }); o[t[0]] = s; }); return o; };
const tong = (o, cols) => cols.reduce((s, c) => s + (Number(o[c]) || 0), 0);
const tyLe = (a, b) => (b ? Math.round((a / b) * 10000) / 100 : null);
const pad = (n) => ('0' + n).slice(-2);
const hanMacDinh = (ky) => {   // CĐT 15h ngày 30 (tháng ngắn: ngày cuối tháng), KBNN 15h ngày 01, STC 15h ngày 02 tháng sau
  const y = +ky.slice(0, 4), m = +ky.slice(5, 7), cuoi = new Date(y, m, 0).getDate(), s = C.kySau(ky);
  return { han_cdt: `${ky}-${pad(Math.min(30, cuoi))} 15:00`, han_kb: `${s}-01 15:00`, han_stc: `${s}-02 15:00` };
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS cdt_tk (ten TEXT PRIMARY KEY, ma TEXT NOT NULL, loai TEXT NOT NULL, donvi TEXT DEFAULT '', hoten TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS cdt_phien (token TEXT PRIMARY KEY, ten TEXT NOT NULL, exp BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS cdt_sai (ten TEXT PRIMARY KEY, n INTEGER NOT NULL, until BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS cdt_kv (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS cdt_ky (ky TEXT PRIMARY KEY, han_cdt TEXT DEFAULT '', han_kb TEXT DEFAULT '', han_stc TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS cdt_so (ky TEXT NOT NULL, bid TEXT NOT NULL, r INTEGER NOT NULL, k TEXT NOT NULL, nguon TEXT NOT NULL, n DOUBLE PRECISION, PRIMARY KEY (ky, bid, r, k, nguon));
CREATE TABLE IF NOT EXISTS cdt_ld (ky TEXT NOT NULL, bid TEXT NOT NULL, r INTEGER NOT NULL, nguon TEXT NOT NULL, t TEXT, PRIMARY KEY (ky, bid, r, nguon));
CREATE TABLE IF NOT EXISTS cdt_tt (ky TEXT NOT NULL, cdt TEXT NOT NULL, tt TEXT NOT NULL, gui BIGINT, so_gui INTEGER DEFAULT 0, nguoi_gui TEXT DEFAULT '', ly_do TEXT DEFAULT '', tra BIGINT, nguoi_tra TEXT DEFAULT '', de_nghi TEXT DEFAULT '', de_nghi_luc BIGINT, luu_luc BIGINT, PRIMARY KEY (ky, cdt));
CREATE TABLE IF NOT EXISTS cdt_xn (ky TEXT NOT NULL, cdt TEXT NOT NULL, ben TEXT NOT NULL, nguoi TEXT, ts BIGINT, PRIMARY KEY (ky, cdt, ben));
CREATE TABLE IF NOT EXISTS cdt_nk (ts BIGINT NOT NULL, who TEXT, act TEXT, x TEXT, y TEXT);
CREATE INDEX IF NOT EXISTS cdt_so_ky ON cdt_so (ky);
`;
const maNgau = () => { const ch = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += ch[crypto.randomInt(ch.length)]; return s; };
const nk = (who, act, x, y) => db().q('INSERT INTO cdt_nk (ts,who,act,x,y) VALUES ($1,$2,$3,$4,$5)', [Date.now(), who, act, x || '', y || '']).catch(() => {});

/* ---------- danh sách chủ đầu tư (lấy từ cấu trúc dòng của BCĐT-TQ) ---------- */
let DM = null;
async function dm() {
  if (DM) return DM;
  const st = await L._.struct(), m = {}, ds = [];
  BIEU.forEach((bid) => st.rows[bid].forEach((d) => {
    const ten = d.par ? d.par.replace(/^\d+\.\s*/, '').trim() : String(d.b || '').trim(), k = BT.chuan(ten);
    if (!ten) return;
    if (!m[k]) { m[k] = { ten, khoi: /XÃ/i.test(d.sec) ? 'Khối xã' : 'Khối tỉnh', rows: [], pgd: [] }; ds.push(m[k]); }
    m[k].rows.push({ bid, r: d.r });
    if (!m[k].pgd.includes(d.pgd)) m[k].pgd.push(d.pgd);
  }));
  const theoTen = {}, theoDong = {};
  ds.forEach((o) => { theoTen[o.ten] = o; o.rows.forEach((x) => { theoDong[x.bid + '#' + x.r] = o.ten; }); });
  return (DM = { st, ds, theoTen, theoDong });
}

/* ---------- khởi tạo ---------- */
let ready = null;
async function init() {
  if (ready) return ready;
  ready = (async () => {
    await L.init(); await db().exec(SCHEMA);
    const d = await dm(), co = new Set((await db().q('SELECT ten FROM cdt_tk')).map((x) => x.ten)), them = [];
    d.ds.forEach((o) => { if (!co.has(o.ten)) them.push([o.ten, maNgau(), 'CDT', o.ten]); });
    C.DS_PGD.forEach((p) => { if (!co.has(tenKB(p))) them.push([tenKB(p), maNgau(), 'KB', p]); });
    if (!co.has(TK_STC)) them.push([TK_STC, maNgau(), 'STC', TK_STC]);
    if (!co.has(TK_QT)) them.push([TK_QT, MA_MD, 'QT', C.PHONG_NV2]);
    for (const a of them) await db().q('INSERT INTO cdt_tk (ten,ma,loai,donvi) VALUES ($1,$2,$3,$4) ON CONFLICT (ten) DO NOTHING', a);
    if (!(await kvGet('ky'))) { const k = await L._.docKy(); await kvSet('ky', k.ky); }
  })().catch((e) => { ready = null; throw e; });
  return ready;
}
async function kvGet(k) { const r = await db().q('SELECT v FROM cdt_kv WHERE k=$1', [k]); return r.length ? r[0].v : null; }
const kvSet = (k, v) => db().q('INSERT INTO cdt_kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [k, v]);

/* ---------- tài khoản, phiên ---------- */
async function dsTaiKhoan() {
  await init();
  const r = await db().q('SELECT ten,loai,donvi FROM cdt_tk'), d = await dm(), uu = { QT: 0, STC: 1, KB: 2, CDT: 3 };
  return r.map((a) => ({ ten: a.ten, loai: a.loai, khoi: a.loai === 'CDT' && d.theoTen[a.ten] ? d.theoTen[a.ten].khoi : '' }))
    .sort((a, b) => uu[a.loai] - uu[b.loai] || (a.loai === 'KB' ? C.DS_PGD.indexOf(a.ten.slice(7)) - C.DS_PGD.indexOf(b.ten.slice(7)) : a.ten.localeCompare(b.ten, 'vi')));
}
async function dangNhap(ten, ma, nho) {
  await init(); ten = String(ten || '').trim();
  const now = Date.now(), f = await db().q('SELECT n,until FROM cdt_sai WHERE ten=$1', [ten]);
  if (f.length && f[0].n >= 5 && f[0].until > now) throw E('Nhập sai quá 5 lần. Vui lòng thử lại sau 15 phút.');
  const a = (await db().q('SELECT * FROM cdt_tk WHERE ten=$1', [ten]))[0];
  if (!a || String(ma || '').trim().toUpperCase() !== String(a.ma).toUpperCase()) {
    const n = (f.length && f[0].until > now ? f[0].n : 0) + 1;
    await db().q('INSERT INTO cdt_sai (ten,n,until) VALUES ($1,$2,$3) ON CONFLICT (ten) DO UPDATE SET n=excluded.n, until=excluded.until', [ten, n, now + 900e3]);
    throw E('Sai tài khoản hoặc mã đăng nhập.');
  }
  await db().q('DELETE FROM cdt_sai WHERE ten=$1', [ten]);
  await db().q('DELETE FROM cdt_phien WHERE exp<$1', [now]);
  const token = crypto.randomUUID();
  await db().q('INSERT INTO cdt_phien (token,ten,exp) VALUES ($1,$2,$3)', [token, ten, now + (nho ? 30 : 3) * 864e5]);
  return Object.assign({ token }, await thongTin(a));
}
async function thongTin(a) {
  return { ten: a.ten, loai: a.loai, loaiTen: LOAI[a.loai], donvi: a.donvi, hoten: a.hoten || '', ky: await kvGet('ky'), phaiDoi: String(a.ma).toLowerCase() === MA_MD };
}
async function quyen(token) {
  await init();
  const s = await db().q('SELECT ten,exp FROM cdt_phien WHERE token=$1', [String(token || '')]);
  if (!s.length || s[0].exp < Date.now()) throw E('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
  const a = (await db().q('SELECT * FROM cdt_tk WHERE ten=$1', [s[0].ten]))[0];
  if (!a) throw E('Tài khoản không còn hiệu lực.');
  return a;
}
async function phien(token) { return thongTin(await quyen(token)); }
async function dangXuat(token) { await db().q('DELETE FROM cdt_phien WHERE token=$1', [String(token || '')]); return true; }
async function doiMa(token, cu, moi) {
  const a = await quyen(token); moi = String(moi || '').trim();
  if (String(cu || '').trim().toUpperCase() !== String(a.ma).toUpperCase()) throw E('Mã hiện tại không đúng.');
  if (moi.length < 6) throw E('Mã mới phải có ít nhất 6 ký tự.');
  if (moi.toLowerCase() === MA_MD) throw E('Không dùng lại mã mặc định.');
  await db().q('UPDATE cdt_tk SET ma=$1 WHERE ten=$2', [moi, a.ten]); await nk(a.ten, 'Đổi mã đăng nhập');
  return true;
}
async function luuHoTen(token, hoten) { const a = await quyen(token); await db().q('UPDATE cdt_tk SET hoten=$1 WHERE ten=$2', [String(hoten || '').trim().slice(0, 80), a.ten]); return true; }

/* ---------- kỳ báo cáo ---------- */
async function chonKy(kyIn) {
  const cur = await kvGet('ky'); kyIn = String(kyIn || '').trim() || cur;
  if (!/^\d{4}-\d{2}$/.test(kyIn) || kyIn > cur) throw E('Kỳ báo cáo không hợp lệ.');
  const h = (await db().q('SELECT * FROM cdt_ky WHERE ky=$1', [kyIn]))[0] || {}, md = hanMacDinh(kyIn);
  const han = { cdt: h.han_cdt || md.han_cdt, kb: h.han_kb || md.han_kb, stc: h.han_stc || md.han_stc };
  return { ky: kyIn, nhan: C.kyNhan(kyIn), cur: kyIn === cur, hienTai: cur, han, hanMs: { cdt: C.parseHan(han.cdt), kb: C.parseHan(han.kb), stc: C.parseHan(han.stc) } };
}
async function dsKy(token) {
  await quyen(token); const cur = await kvGet('ky'), out = [];
  let k = cur; for (let i = 0; i < 24; i++) { out.push({ ky: k, nhan: C.kyNhan(k), hienTai: k === cur }); k = C.kyTruoc(k); }
  return out;
}

/* ---------- đọc số liệu ---------- */
async function napSo(ky) {   // cdt_so + cdt_ld của một kỳ → m[bid#r] = { cdt:{k:n}, kb:{}, stc:{}, ld:{cdt,kb,stc} }
  const m = {}, g = (bid, r) => (m[bid + '#' + r] = m[bid + '#' + r] || { cdt: {}, kb: {}, stc: {}, ld: {} });
  (await db().q('SELECT bid,r,k,nguon,n FROM cdt_so WHERE ky=$1', [ky])).forEach((x) => { g(x.bid, x.r)[x.nguon][x.k] = x.n; });
  (await db().q('SELECT bid,r,nguon,t FROM cdt_ld WHERE ky=$1', [ky])).forEach((x) => { g(x.bid, x.r).ld[x.nguon] = x.t || ''; });
  return m;
}
async function napTT(ky) {
  const tt = {}, xn = {};
  (await db().q('SELECT * FROM cdt_tt WHERE ky=$1', [ky])).forEach((x) => { tt[x.cdt] = x; });
  (await db().q('SELECT * FROM cdt_xn WHERE ky=$1', [ky])).forEach((x) => { (xn[x.cdt] = xn[x.cdt] || {})[x.ben] = x; });
  return { tt, xn };
}
async function soBcdt(ky) {   // số lũy kế trên BCĐT-TQ (do phòng giao dịch nhập) tại kỳ ky: m[bid#r] = {c:n}
  try {
    const k = await L._.docKy(); if (ky < C.kyTruoc(k.goc) || ky > C.kySau(k.ky)) return {};
    const all = await L._.nap({ ky: ky > k.ky ? k.ky : ky, goc: k.goc }), m = {};
    BIEU.forEach((bid) => (all[bid] || []).forEach((z) => { const o = {}; SPEC[bid].n.forEach((c) => { o[c] = Number(z.o[c]) || 0; }); m[bid + '#' + z.d.r] = o; }));
    return m;
  } catch (e) { return {}; }
}
const giaTri = (src, pre, c) => { const v = src[pre + c]; return v === undefined || v === null ? undefined : Number(v); };
const RONG = { cdt: {}, kb: {}, stc: {}, ld: {} };
function chot(bid, so, pv) {   // số của một dòng: KHV = STC ?? CĐT ?? kỳ trước, lũy kế = KBNN ?? CĐT ?? kỳ trước, ước = CĐT
  const sp = SPEC[bid], kh = {}, lk = {}, uoc = {}; so = so || RONG; pv = pv || { kh: {}, lk: {} };
  sp.n.forEach((c) => {
    const s = giaTri(so.stc, 'kh', c), k = giaTri(so.kb, 'lk', c), a = giaTri(so.cdt, 'kh', c), b = giaTri(so.cdt, 'lk', c);
    kh[c] = s !== undefined ? s : (a !== undefined ? a : (pv.kh[c] || 0));
    lk[c] = k !== undefined ? k : (b !== undefined ? b : (pv.lk[c] || 0));
  });
  sp.nhom.forEach((g) => { uoc[g.i] = giaTri(so.cdt, 'u', g.i) || 0; });
  return { kh: tinhTong(bid, kh), lk: tinhTong(bid, lk), uoc };
}
// Chuỗi số chốt từ kỳ đầu tiên có báo cáo đến kỳ K. Mỗi kỳ, với mỗi dòng:
//  - chủ đầu tư đã gửi báo cáo (Đã gửi / Hoàn thành): số CĐT, ghi đè số KBNN / STC; ô bỏ trống = giữ số kỳ trước
//  - chưa gửi / bị trả lại: lũy kế lấy theo BCĐT-TQ (phòng giao dịch nhập), KHV giữ số kỳ trước
// Kết quả: cur[bid#r] = { kh, lk, uoc, chinhThuc }, truoc[bid#r] = số chốt kỳ trước
async function chuoi(K) {
  const d = await dm(), mn = await db().q('SELECT MIN(ky) AS k FROM cdt_tt');
  let m = mn[0] && mn[0].k && mn[0].k < K ? mn[0].k : K, gh = K;
  for (let i = 0; i < 24; i++) gh = C.kyTruoc(gh);
  if (m < gh) m = gh;   // tối đa 24 kỳ
  const ds = []; BIEU.forEach((bid) => d.st.rows[bid].forEach((dd) => ds.push([bid, dd.r, bid + '#' + dd.r])));
  const nen = await soBcdt(C.kyTruoc(m)); let prev = {};
  ds.forEach(([bid, r, key]) => { const o = {}; SPEC[bid].n.forEach((c) => { o[c] = nen[key] ? nen[key][c] || 0 : 0; }); prev[key] = { kh: tinhTong(bid, {}), lk: tinhTong(bid, o), uoc: {} }; });
  for (let i = 0; i < 40; i++) {
    const so = await napSo(m), tt = {}, cur = {}; let ref = null;
    (await db().q('SELECT cdt,tt FROM cdt_tt WHERE ky=$1', [m])).forEach((x) => { tt[x.cdt] = x.tt; });
    for (const [bid, , key] of ds) {
      const pv = prev[key], gui = tt[d.theoDong[key]] === TT.GUI;
      if (gui) { cur[key] = Object.assign(chot(bid, so[key], pv), { chinhThuc: true }); continue; }
      if (!ref) ref = await soBcdt(m);
      const lk = {}; SPEC[bid].n.forEach((c) => { lk[c] = ref[key] ? ref[key][c] || 0 : (pv.lk[c] || 0); });
      cur[key] = { kh: Object.assign({}, pv.kh), lk: tinhTong(bid, lk), uoc: {}, chinhThuc: false };
    }
    if (m >= K) return { cur, truoc: prev };
    prev = cur; m = C.kySau(m);
  }
  throw E('Không tính được số liệu kỳ ' + K);
}
const trangThaiCdt = (d, ten, tt, xn) => {   // trạng thái tổng hợp + các bên còn thiếu xác nhận
  const t = tt[ten], x = xn[ten] || {}, o = d.theoTen[ten];
  const kbCan = o.pgd.map((p) => ({ pgd: p, xn: x['kb:' + p] || null }));
  const stc = x.stc || null, du = kbCan.every((k) => k.xn) && !!stc;
  const s = !t ? TT.CHUA : (t.tt === TT.GUI && du ? TT.XONG : t.tt);
  return { tt: s, raw: t || null, kb: kbCan, stc, du, deNghi: t && t.de_nghi ? { lyDo: t.de_nghi, luc: t.de_nghi_luc } : null };
};

/* ---------- phạm vi theo vai trò ---------- */
function xemDuoc(a, o) { return a.loai === 'QT' || a.loai === 'STC' || (a.loai === 'CDT' && a.donvi === o.ten) || (a.loai === 'KB' && o.pgd.includes(a.donvi)); }
async function cdtCua(a, ten) {
  const d = await dm(); ten = a.loai === 'CDT' ? a.donvi : String(ten || '');
  const o = d.theoTen[ten]; if (!o) throw E('Không tìm thấy chủ đầu tư "' + ten + '".');
  if (!xemDuoc(a, o)) throw E('Tài khoản không được xem báo cáo của chủ đầu tư này.');
  return o;
}

/* ---------- báo cáo của một chủ đầu tư ---------- */
async function layBaoCao(token, ten, kyIn) {
  const a = await quyen(token), o = await cdtCua(a, ten), c = await chonKy(kyIn), d = await dm();
  const so = await napSo(c.ky), { tt, xn } = await napTT(c.ky), ch = await chuoi(c.ky), now = Date.now();
  const ref = (a.loai === 'KB' || a.loai === 'QT') ? await soBcdt(c.ky) : {};
  const s = trangThaiCdt(d, o.ten, tt, xn), sheets = [];
  BIEU.forEach((bid) => {
    const sp = SPEC[bid], rows = [];
    d.st.rows[bid].forEach((dd) => {
      if (d.theoDong[bid + '#' + dd.r] !== o.ten) return;
      const key = bid + '#' + dd.r, x = so[key] || RONG, pv = ch.truoc[key], f = chot(bid, x, pv), goc = chot(bid, { cdt: x.cdt, kb: {}, stc: {}, ld: {} }, pv);
      const th = {}; sp.n.forEach((col) => { th[col] = f.lk[col] - (pv.lk[col] || 0); }); tinhTong(bid, th);
      rows.push({ r: dd.r, a: dd.a, ten: dd.bd, con: !!dd.par, pgd: dd.pgd, cdt: x.cdt, kb: x.kb, stc: x.stc, ld: x.ld, chot: f, goc, th, truoc: pv, bcdt: ref[key] || null });
    });
    if (rows.length) sheets.push({ id: bid, title: sp.title, area: sp.area, n: sp.n, tot: sp.tot, nhom: sp.nhom, rows });
  });
  const dangNhap = s.tt === TT.CHUA || s.tt === TT.TRA, xnKB = a.loai === 'KB' ? s.kb.find((k) => k.pgd === a.donvi) : null;
  const choXn = s.raw && s.raw.tt === TT.GUI;
  return {
    cdt: o.ten, khoi: o.khoi, pgd: o.pgd, ky: c.ky, nhan: c.nhan, kyCu: !c.cur, han: c.han, tre: { cdt: c.hanMs.cdt && now > c.hanMs.cdt, kb: c.hanMs.kb && now > c.hanMs.kb, stc: c.hanMs.stc && now > c.hanMs.stc },
    tt: s.tt, ttRaw: s.raw, xnKB: s.kb, xnSTC: s.stc, deNghi: s.deNghi, sheets,
    quyen: {
      nhap: a.loai === 'CDT' && dangNhap,
      gui: a.loai === 'CDT' && dangNhap,
      thuHoi: a.loai === 'CDT' && choXn && !s.kb.some((k) => k.xn) && !s.stc,
      deNghi: a.loai === 'CDT' && choXn && (s.kb.some((k) => k.xn) || !!s.stc) && !s.deNghi,
      kb: a.loai === 'KB' && choXn && !!xnKB && !xnKB.xn, kbHuy: a.loai === 'KB' && !!xnKB && !!xnKB.xn && choXn,
      stc: a.loai === 'STC' && choXn && !s.stc, stcHuy: a.loai === 'STC' && !!s.stc && choXn,
      traLai: choXn && (a.loai === 'QT' || a.loai === 'STC' || (a.loai === 'KB' && !!xnKB)),
      inBc: s.tt === TT.XONG || a.loai === 'QT',
    },
    toi: { loai: a.loai, donvi: a.donvi },
  };
}

/* ---------- nhập / sửa số ---------- */
function chuanSo(v) {
  v = String(v == null ? '' : v).trim(); if (v === '') return '';
  v = v.replace(/\s/g, ''); if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g, ''); v = v.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(v)) return null; return Number(v);
}
async function luu(token, ten, kyIn, edits) {
  const a = await quyen(token), o = await cdtCua(a, ten), c = await chonKy(kyIn), d = await dm();
  const { tt, xn } = await napTT(c.ky), s = trangThaiCdt(d, o.ten, tt, xn);
  let nguon;
  if (a.loai === 'CDT') { if (!(s.tt === TT.CHUA || s.tt === TT.TRA)) throw E('Báo cáo đã gửi (' + s.tt + '), không sửa được. Nếu cần sửa: "Thu hồi" (khi chưa có bên nào xác nhận) hoặc "Đề nghị sửa".'); nguon = 'cdt'; }
  else if (a.loai === 'KB') { const k = s.kb.find((z) => z.pgd === a.donvi); if (!k || !s.raw || s.raw.tt !== TT.GUI || k.xn) throw E('Chỉ điền số KBNN khi báo cáo đã gửi và phòng chưa xác nhận.'); nguon = 'kb'; }
  else if (a.loai === 'STC') { if (!s.raw || s.raw.tt !== TT.GUI || s.stc) throw E('Chỉ điền số Sở Tài chính khi báo cáo đã gửi và chưa xác nhận.'); nguon = 'stc'; }
  else throw E('Tài khoản quản trị chỉ xem, không sửa số liệu.');
  const mine = new Set(o.rows.map((x) => x.bid + '#' + x.r)), pgdDong = {}, loi = [], ok = [];
  d.st.rows && BIEU.forEach((bid) => d.st.rows[bid].forEach((dd) => { pgdDong[bid + '#' + dd.r] = dd.pgd; }));
  (edits || []).forEach((e) => {
    const sp = SPEC[e.id], key = e.id + '#' + e.r;
    if (!sp || !mine.has(key)) { loi.push('Dòng không thuộc chủ đầu tư này.'); return; }
    if (nguon === 'kb' && pgdDong[key] !== a.donvi) { loi.push('Dòng ' + e.r + ' giao dịch tại ' + pgdDong[key] + ', không thuộc phòng của bạn.'); return; }
    const k = String(e.k || '');
    if (k === 'ld') { ok.push({ bid: e.id, r: e.r, ld: String(e.v == null ? '' : e.v).slice(0, 500) }); return; }
    const m = /^(kh|lk|u)(\d+)$/.exec(k);
    const hop = m && ((m[1] === 'u' && sp.nhom[+m[2]]) || (m[1] !== 'u' && sp.n.includes(+m[2])));
    if (!hop) { loi.push('Cột không hợp lệ: ' + k); return; }
    if (nguon === 'kb' && m[1] !== 'lk') { loi.push('Kho bạc chỉ điền số giải ngân.'); return; }
    if (nguon === 'stc' && m[1] !== 'kh') { loi.push('Sở Tài chính chỉ điền số kế hoạch vốn.'); return; }
    const v = chuanSo(e.v); if (v === null) { loi.push('"' + e.v + '" không phải số.'); return; }
    if (v !== '' && v < 0) { loi.push('Số liệu không được âm.'); return; }
    ok.push({ bid: e.id, r: e.r, k, v });
  });
  await db().tx(async (t) => {
    for (const x of ok) {
      if (x.ld !== undefined) {
        if (x.ld.trim() === '') await t.q('DELETE FROM cdt_ld WHERE ky=$1 AND bid=$2 AND r=$3 AND nguon=$4', [c.ky, x.bid, x.r, nguon]);
        else await t.q('INSERT INTO cdt_ld (ky,bid,r,nguon,t) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (ky,bid,r,nguon) DO UPDATE SET t=excluded.t', [c.ky, x.bid, x.r, nguon, x.ld]);
      } else if (x.v === '') await t.q('DELETE FROM cdt_so WHERE ky=$1 AND bid=$2 AND r=$3 AND k=$4 AND nguon=$5', [c.ky, x.bid, x.r, x.k, nguon]);
      else await t.q('INSERT INTO cdt_so (ky,bid,r,k,nguon,n) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (ky,bid,r,k,nguon) DO UPDATE SET n=excluded.n', [c.ky, x.bid, x.r, x.k, nguon, x.v]);
    }
    if (ok.length && nguon === 'cdt') await t.q("INSERT INTO cdt_tt (ky,cdt,tt,luu_luc) VALUES ($1,$2,$3,$4) ON CONFLICT (ky,cdt) DO UPDATE SET luu_luc=excluded.luu_luc", [c.ky, o.ten, TT.CHUA, Date.now()]);
  });
  if (ok.length) await nk(a.ten, 'Lưu số liệu (' + nguon + ')', o.ten, ok.length + ' ô');
  return { ok: ok.length, loi, data: await layBaoCao(token, o.ten, c.ky) };
}
async function laySoBcdt(token, ten, kyIn) {   // KBNN: điền số giải ngân của BCĐT-TQ vào các dòng của phòng mình (chỉ dòng chưa điền)
  const a = await quyen(token); if (a.loai !== 'KB') throw E('Chỉ tài khoản Kho bạc dùng chức năng này.');
  const bc = await layBaoCao(token, ten, kyIn); if (!bc.quyen.kb) throw E('Báo cáo chưa ở bước Kho bạc xác nhận.');
  const ed = [];
  bc.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r.pgd !== a.donvi || !r.bcdt) return; sh.n.forEach((c) => { if (r.kb['lk' + c] === undefined && Math.abs((r.bcdt[c] || 0) - r.goc.lk[c]) > 0.0001) ed.push({ id: sh.id, r: r.r, k: 'lk' + c, v: r.bcdt[c] }); }); }));
  if (!ed.length) return { ok: 0, loi: [], data: bc };
  return luu(token, ten, kyIn, ed);
}

/* ---------- quy trình ---------- */
async function datTT(ky, ten, tt, f) {
  const cols = Object.keys(f || {}), par = [ky, ten, tt].concat(cols.map((k) => f[k]));
  await db().q(`INSERT INTO cdt_tt (ky,cdt,tt${cols.map((k) => ',' + k).join('')}) VALUES ($1,$2,$3${cols.map((k, i) => ',$' + (i + 4)).join('')}) ON CONFLICT (ky,cdt) DO UPDATE SET tt=excluded.tt${cols.map((k) => ',' + k + '=excluded.' + k).join('')}`, par);
}
async function guiBaoCao(token, kyIn) {
  const a = await quyen(token); if (a.loai !== 'CDT') throw E('Chỉ chủ đầu tư gửi báo cáo.');
  const bc = await layBaoCao(token, a.donvi, kyIn); if (!bc.quyen.gui) throw E('Báo cáo đã gửi (' + bc.tt + ').');
  const canhBao = [];
  bc.sheets.forEach((sh) => sh.rows.forEach((r) => {
    if (r.chot.lk[4] > r.chot.kh[4] + 0.001 && r.chot.kh[4] > 0) canhBao.push(sh.title + ' – ' + r.ten + ': giải ngân lũy kế lớn hơn kế hoạch vốn');
    if (r.th[4] < -0.001) canhBao.push(sh.title + ' – ' + r.ten + ': lũy kế thấp hơn tháng trước (giải ngân trong tháng âm)');
  }));
  const so = (bc.ttRaw && bc.ttRaw.so_gui) || 0;
  await datTT(bc.ky, a.donvi, TT.GUI, { gui: Date.now(), so_gui: so + 1, nguoi_gui: a.hoten || a.ten, de_nghi: '' });
  await db().q('DELETE FROM cdt_xn WHERE ky=$1 AND cdt=$2', [bc.ky, a.donvi]);
  await nk(a.ten, 'Gửi báo cáo', a.donvi, 'lần ' + (so + 1));
  return { canhBao, data: await layBaoCao(token, a.donvi, kyIn) };
}
async function thuHoi(token, kyIn) {
  const a = await quyen(token), bc = await layBaoCao(token, a.donvi, kyIn);
  if (!bc.quyen.thuHoi) throw E('Không thu hồi được: báo cáo chưa gửi hoặc đã có bên xác nhận (dùng "Đề nghị sửa").');
  await datTT(bc.ky, a.donvi, TT.CHUA, {}); await nk(a.ten, 'Thu hồi báo cáo', a.donvi);
  return layBaoCao(token, a.donvi, kyIn);
}
async function deNghiSua(token, kyIn, lyDo) {
  const a = await quyen(token), bc = await layBaoCao(token, a.donvi, kyIn); lyDo = String(lyDo || '').trim();
  if (!bc.quyen.deNghi) throw E('Chỉ đề nghị sửa khi báo cáo đã gửi và đã có bên xác nhận.');
  if (!lyDo) throw E('Vui lòng ghi lý do đề nghị sửa.');
  await db().q('UPDATE cdt_tt SET de_nghi=$1, de_nghi_luc=$2 WHERE ky=$3 AND cdt=$4', [lyDo.slice(0, 500), Date.now(), bc.ky, a.donvi]);
  await nk(a.ten, 'Đề nghị sửa', a.donvi, lyDo);
  return layBaoCao(token, a.donvi, kyIn);
}
async function xacNhan(token, ten, kyIn) {
  const a = await quyen(token), bc = await layBaoCao(token, ten, kyIn);
  const nguon = a.loai === 'KB' ? 'kb' : (a.loai === 'STC' ? 'stc' : ''), pre = nguon === 'kb' ? 'lk' : 'kh';
  if (!nguon || !bc.quyen[nguon]) throw E('Báo cáo không ở bước chờ bạn xác nhận.');
  const thieu = [];
  bc.sheets.forEach((sh) => sh.rows.forEach((r) => {
    if (nguon === 'kb' && r.pgd !== a.donvi) return;
    const lech = sh.n.some((c) => r[nguon][pre + c] !== undefined && Math.abs(Number(r[nguon][pre + c]) - r.goc[pre][c]) > 0.0001);
    if (lech && !String(r.ld[nguon] || '').trim()) thieu.push(sh.title + ' – ' + r.ten);
  }));
  if (thieu.length) throw E('Các dòng sau có số khác chủ đầu tư nhưng chưa ghi lý do: ' + thieu.slice(0, 8).join('; ') + (thieu.length > 8 ? '…' : ''));
  const ben = nguon === 'kb' ? 'kb:' + a.donvi : 'stc';
  await db().q('INSERT INTO cdt_xn (ky,cdt,ben,nguoi,ts) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (ky,cdt,ben) DO UPDATE SET nguoi=excluded.nguoi, ts=excluded.ts', [bc.ky, bc.cdt, ben, a.hoten || a.ten, Date.now()]);
  await nk(a.ten, 'Xác nhận', bc.cdt, ben);
  return layBaoCao(token, ten, kyIn);
}
async function huyXacNhan(token, ten, kyIn) {
  const a = await quyen(token), bc = await layBaoCao(token, ten, kyIn);
  const ben = a.loai === 'KB' ? 'kb:' + a.donvi : 'stc';
  if (!((a.loai === 'KB' && bc.quyen.kbHuy) || (a.loai === 'STC' && bc.quyen.stcHuy))) throw E('Không có xác nhận để hủy.');
  await db().q('DELETE FROM cdt_xn WHERE ky=$1 AND cdt=$2 AND ben=$3', [bc.ky, bc.cdt, ben]); await nk(a.ten, 'Hủy xác nhận', bc.cdt, ben);
  return layBaoCao(token, ten, kyIn);
}
async function traLai(token, ten, kyIn, lyDo) {
  const a = await quyen(token), bc = await layBaoCao(token, ten, kyIn); lyDo = String(lyDo || '').trim();
  if (!bc.quyen.traLai) throw E('Không trả lại được báo cáo này.');
  if (!lyDo) throw E('Vui lòng ghi lý do trả lại.');
  await datTT(bc.ky, bc.cdt, TT.TRA, { ly_do: (LOAI[a.loai] + (a.loai === 'KB' ? ' (' + a.donvi + ')' : '') + ': ' + lyDo).slice(0, 600), tra: Date.now(), nguoi_tra: a.hoten || a.ten, de_nghi: '' });
  await db().q('DELETE FROM cdt_xn WHERE ky=$1 AND cdt=$2', [bc.ky, bc.cdt]);
  await nk(a.ten, 'Trả lại', bc.cdt, lyDo);
  return layBaoCao(token, ten, kyIn);
}

/* ---------- danh sách / tổng quan ---------- */
async function tongQuan(token, kyIn) {
  const a = await quyen(token), c = await chonKy(kyIn), d = await dm(), { tt, xn } = await napTT(c.ky), ch = await chuoi(c.ky);
  const ds = [], dem = {};
  d.ds.forEach((o) => {
    if (!xemDuoc(a, o)) return;
    const s = trangThaiCdt(d, o.ten, tt, xn); let kh = 0, lk = 0;
    o.rows.forEach((x) => { const f = ch.cur[x.bid + '#' + x.r]; kh += f.kh[4] || 0; lk += f.lk[4] || 0; });
    const choToi = a.loai === 'KB' ? (s.raw && s.raw.tt === TT.GUI && s.kb.some((k) => k.pgd === a.donvi && !k.xn)) : (a.loai === 'STC' ? (s.raw && s.raw.tt === TT.GUI && !s.stc) : false);
    dem[s.tt] = (dem[s.tt] || 0) + 1;
    ds.push({ ten: o.ten, khoi: o.khoi, pgd: o.pgd, tt: s.tt, gui: s.raw && s.raw.gui, soGui: s.raw ? s.raw.so_gui : 0, guiTre: !!(s.raw && s.raw.gui && c.hanMs.cdt && s.raw.gui > c.hanMs.cdt),
      kb: s.kb.map((k) => ({ pgd: k.pgd, ts: k.xn ? k.xn.ts : null })), stc: s.stc ? s.stc.ts : null, deNghi: !!s.deNghi, lyDoTra: s.tt === TT.TRA && s.raw ? s.raw.ly_do : '', choToi: !!choToi,
      kh, lk, tyLe: tyLe(lk, kh) });
  });
  return { ky: c.ky, nhan: c.nhan, han: c.han, kyCu: !c.cur, ds, dem, toi: { loai: a.loai, donvi: a.donvi, ten: a.ten } };
}

/* ---------- biểu tổng hợp (in, Excel) ---------- */
async function bangTong(a, kyIn, ten) {   // ten = '' → toàn bộ phạm vi tài khoản
  const c = await chonKy(kyIn), d = await dm(), so = await napSo(c.ky), { tt, xn } = await napTT(c.ky), ch = await chuoi(c.ky);
  let chon;
  if (ten) { const o = await cdtCua(a, ten); chon = new Set([o.ten]); }
  else { if (a.loai === 'CDT') throw E('Không có quyền.'); chon = new Set(d.ds.filter((o) => xemDuoc(a, o)).map((o) => o.ten)); }
  const out = [];
  BIEU.forEach((bid) => {
    const sp = SPEC[bid], dongs = [], cong = (dst, f) => { ['kh', 'lk', 'th'].forEach((p) => sp.area.forEach((x) => { dst[p][x.c] = (dst[p][x.c] || 0) + (f[p][x.c] || 0); })); sp.nhom.forEach((g) => { dst.uoc[g.i] = (dst.uoc[g.i] || 0) + (f.uoc[g.i] || 0); }); };
    const moi = (loai, stt, tenDong, kb) => ({ loai, stt, ten: tenDong, kb: kb || '', kh: {}, lk: {}, th: {}, uoc: {}, ghi: '' });
    const T0 = moi('tong', '', 'TỔNG CỘNG'); let sec = null, par = null, ns = 0, so1 = 0;
    d.st.rows[bid].forEach((dd) => {
      const tcdt = d.theoDong[bid + '#' + dd.r]; if (!chon.has(tcdt)) return;
      if (dd.sec !== (sec && sec.key)) { ns++; const m = /^(\S+)\s*-\s*(.*)$/.exec(dd.sec || '') || [0, '', dd.sec]; sec = moi('khoi', m[1], m[2]); sec.key = dd.sec; dongs.push(sec); par = null; so1 = 0; }
      if (dd.par) { if (!par || par.key !== dd.par) { so1++; par = moi('cha', String(so1), dd.par.replace(/^\d+\.\s*/, '')); par.key = dd.par; par.i = 0; dongs.push(par); } }
      else { par = null; so1++; }
      const key = bid + '#' + dd.r, x = so[key] || RONG, f = ch.cur[key], pv = ch.truoc[key];
      const th = {}; sp.n.forEach((col) => { th[col] = f.lk[col] - (pv.lk[col] || 0); }); tinhTong(bid, th);
      const r = moi('dong', dd.par ? par.stt + '.' + (++par.i) : String(so1), dd.par ? dd.bd : dd.bd, dd.pgd); r.kh = f.kh; r.lk = f.lk; r.th = th; r.uoc = f.uoc;
      const s = trangThaiCdt(d, tcdt, tt, xn);
      r.ghi = [x.ld.cdt, x.ld.kb ? 'KBNN: ' + x.ld.kb : '', x.ld.stc ? 'STC: ' + x.ld.stc : ''].filter(Boolean).join('; ');
      r.tt = s.tt; if (!f.chinhThuc) r.ghi = (r.ghi ? r.ghi + '; ' : '') + 'Chưa có báo cáo CĐT – lũy kế theo số KBNN'; dongs.push(r); cong(T0, r); if (sec) cong(sec, r); if (dd.par) cong(par, r);
    });
    if (dongs.some((z) => z.loai === 'dong')) out.push({ id: bid, title: sp.title, tieuDe: TIEU_DE[bid].replace('{nam}', c.ky.slice(0, 4)), area: sp.area, nhom: sp.nhom, rows: [T0].concat(dongs) });
  });
  const tts = [...chon].map((t) => trangThaiCdt(d, t, tt, xn).tt);
  return { ky: c.ky, nhan: c.nhan, ten: ten || '', sheets: out, du: tts.every((x) => x === TT.XONG), soXong: tts.filter((x) => x === TT.XONG).length, soCdt: tts.length };
}
async function tongHop(token, kyIn, ten) {
  const a = await quyen(token), b = await bangTong(a, kyIn, a.loai === 'CDT' ? a.donvi : ten);
  if (a.loai === 'CDT' && !b.du) throw E('Báo cáo chỉ in được khi Kho bạc và Sở Tài chính đã xác nhận.');
  return b;
}
async function xuatExcel(token, kyIn, ten) {
  const a = await quyen(token), b = await tongHop(token, kyIn, a.loai === 'CDT' ? a.donvi : ten), sheets = [];
  b.sheets.forEach((sh) => {
    const ar = sh.area, ng = sh.nhom, nc = 3 + ar.length * 3 + (ng.length + 1) * 2 + 1, rows = [], merges = [], L0 = X.colName;
    const put = (r, ci, v, s) => { (rows[r] = rows[r] || [])[ci] = { v, s }; };
    const mg = (r1, c1, r2, c2) => { if (r1 !== r2 || c1 !== c2) merges.push(L0(c1) + (r1 + 1) + ':' + L0(c2) + (r2 + 1)); };
    put(0, 0, 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 1); mg(0, 0, 0, 5);
    put(1, 0, sh.tieuDe, 6); mg(1, 0, 1, nc - 1);
    put(2, 0, 'KỲ BÁO CÁO: THÁNG ' + b.nhan + (b.ten ? ' – ' + b.ten.toUpperCase() : ''), 11); mg(2, 0, 2, nc - 1);
    put(3, nc - 1, 'Đơn vị: triệu đồng', 12);
    const H = 4; ['STT', 'Chủ đầu tư', 'KBNN nơi giao dịch'].forEach((t, i) => { put(H, i, t, 2); mg(H, i, H + 2, i); });
    let ci = 3;
    [['KẾ HOẠCH VỐN', 'kh'], ['GIẢI NGÂN LŨY KẾ', 'lk'], ['GIẢI NGÂN TRONG THÁNG', 'th']].forEach(([t]) => {
      put(H, ci, t, 2); mg(H, ci, H, ci + ar.length - 1);
      ar.forEach((x, j) => { put(H + 1, ci + j, x.h1, 2); put(H + 2, ci + j, x.h2 || '', 2); if (!x.h2) mg(H + 1, ci + j, H + 2, ci + j); });
      for (let j = 0; j < ar.length; j++) { let k = j; while (k + 1 < ar.length && ar[k + 1].h1 === ar[j].h1 && ar[j].h2) k++; if (k > j) { mg(H + 1, ci + j, H + 1, ci + k); for (let z = j + 1; z <= k; z++) put(H + 1, ci + z, '', 2); j = k; } }
      ci += ar.length;
    });
    [['TỶ LỆ GIẢI NGÂN (%)'], ['ƯỚC GIẢI NGÂN THÁNG SAU']].forEach(([t]) => {
      put(H, ci, t, 2); mg(H, ci, H, ci + ng.length);
      put(H + 1, ci, 'Tổng số', 2); mg(H + 1, ci, H + 2, ci);
      ng.forEach((g, j) => { put(H + 1, ci + 1 + j, g.ten, 2); mg(H + 1, ci + 1 + j, H + 2, ci + 1 + j); });
      ci += ng.length + 1;
    });
    put(H, ci, 'Ghi chú / lý do chênh lệch', 2); mg(H, ci, H + 2, ci);
    for (let r = H; r <= H + 2; r++) for (let j = 0; j < nc; j++) if (!rows[r][j]) put(r, j, '', 2);
    let r = H + 3;
    sh.rows.forEach((z) => {
      const dam = z.loai !== 'dong', sT = dam ? 22 : 3, sN = dam ? 23 : 4;
      put(r, 0, z.stt, dam ? 20 : 26); put(r, 1, z.ten, sT); put(r, 2, z.kb, sT);
      let j = 3;
      ['kh', 'lk', 'th'].forEach((p) => ar.forEach((x) => { put(r, j++, Math.round((z[p][x.c] || 0) * 100) / 100, sN); }));
      const tl = (cols) => { const k = tong(z.kh, cols), l = tong(z.lk, cols), v = tyLe(l, k); return v === null ? '' : String(v).replace('.', ',') + '%'; };
      const all = SPEC[sh.id].n;
      put(r, j++, tl(all), dam ? 20 : 26); ng.forEach((g) => put(r, j++, tl(g.cols), dam ? 20 : 26));
      let su = 0; ng.forEach((g) => { su += z.uoc[g.i] || 0; }); put(r, j++, Math.round(su * 100) / 100, sN); ng.forEach((g) => put(r, j++, Math.round((z.uoc[g.i] || 0) * 100) / 100, sN));
      put(r, j, z.ghi || '', sT); r++;
    });
    if (!b.du) { put(r + 1, 0, 'Ghi chú: còn ' + (b.soCdt - b.soXong) + '/' + b.soCdt + ' chủ đầu tư chưa được Kho bạc và Sở Tài chính xác nhận đủ (số liệu tạm).', 7); mg(r + 1, 0, r + 1, nc - 1); }
    sheets.push({ name: sh.title.replace('Biểu ', 'B').replace(' – ', ' ').slice(0, 31), cols: [6, 40, 20].concat(Array(nc - 4).fill(13), [36]), rows, merges, titleRows: [H + 1, H + 3] });
  });
  if (!sheets.length) throw E('Không có số liệu để xuất.');
  await nk(a.ten, 'Xuất Excel', b.ten || 'tổng hợp', b.nhan);
  return { b64: X.writeMulti(sheets).toString('base64'), ten: 'BC_giai_ngan_CDT_' + b.ky + (b.ten ? '_' + b.ten.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40) : '_tong_hop') + '.xlsx' };
}

/* ---------- quản trị ---------- */
async function laQT(token) { const a = await quyen(token); if (a.loai !== 'QT') throw E('Chỉ tài khoản quản trị.'); return a; }
async function adTaiKhoan(token) { await laQT(token); return (await db().q('SELECT ten,ma,loai,donvi,hoten FROM cdt_tk')).sort((x, y) => x.loai.localeCompare(y.loai) || x.ten.localeCompare(y.ten, 'vi')); }
async function adDatMa(token, ten, ma) {
  const a = await laQT(token); ma = String(ma || '').trim() || maNgau();
  if (ma.length < 6) throw E('Mã tối thiểu 6 ký tự.');
  const r = await db().q('UPDATE cdt_tk SET ma=$1 WHERE ten=$2 RETURNING ten', [ma, String(ten || '')]); if (!r.length) throw E('Không có tài khoản này.');
  await db().q('DELETE FROM cdt_phien WHERE ten=$1', [ten]); await nk(a.ten, 'Đặt mã', ten);
  return ma;
}
async function adKy(token, kyIn, han) {   // đặt hạn nộp của kỳ (han = {cdt,kb,stc} dạng 'YYYY-MM-DD HH:mm')
  const a = await laQT(token), c = await chonKy(kyIn), h = han || {};
  ['cdt', 'kb', 'stc'].forEach((k) => { if (h[k] && !C.parseHan(h[k])) throw E('Hạn không hợp lệ (định dạng YYYY-MM-DD HH:mm).'); });
  await db().q('INSERT INTO cdt_ky (ky,han_cdt,han_kb,han_stc) VALUES ($1,$2,$3,$4) ON CONFLICT (ky) DO UPDATE SET han_cdt=excluded.han_cdt, han_kb=excluded.han_kb, han_stc=excluded.han_stc', [c.ky, h.cdt || '', h.kb || '', h.stc || '']);
  await nk(a.ten, 'Đặt hạn', c.ky, JSON.stringify(h)); return chonKy(c.ky);
}
async function adMoKy(token, ky) {   // chuyển kỳ hiện tại (tiến sang tháng sau hoặc lùi lại)
  const a = await laQT(token); ky = String(ky || '').trim(); if (!/^\d{4}-\d{2}$/.test(ky)) throw E('Kỳ không hợp lệ (YYYY-MM).');
  await kvSet('ky', ky); await nk(a.ten, 'Đổi kỳ hiện tại', ky); return ky;
}
async function adNhatKy(token) {
  await laQT(token);
  return (await db().q('SELECT ts,who,act,x,y FROM cdt_nk ORDER BY ts DESC LIMIT 300')).map((x) => ({ luc: C.dinhDang(x.ts), who: x.who, act: x.act, x: x.x, y: x.y }));
}

const FN = { dsTaiKhoan, dangNhap, dangXuat, phien, doiMa, luuHoTen, dsKy, layBaoCao, luu, laySoBcdt, guiBaoCao, thuHoi, deNghiSua, xacNhan, huyXacNhan, traLai, tongQuan, tongHop, xuatExcel, adTaiKhoan, adDatMa, adKy, adMoKy, adNhatKy };
module.exports = { FN, init, SPEC, TT, _: { reset: () => { DM = null; ready = null; } } };
