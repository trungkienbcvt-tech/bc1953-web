'use strict';
// BC nhanh theo ngày: THBC tạo từ file TT85 (số giải ngân kéo dài / năm theo chủ đầu tư × phòng); phòng giao dịch xem, điều chỉnh, gửi lãnh đạo xác nhận (tương tự KPI).
// Dữ liệu độc lập, lưu dạng JSON trong kv: bcn:ds (danh sách id) và bcn:<id>.
const L = require('./logic');
const { E, db } = L._;
const DOC = async (k, mac) => { try { const r = await db().q('SELECT v FROM kv WHERE k=$1', [k]); return r.length ? JSON.parse(r[0].v) : mac; } catch (e) { return mac; } };
const GHI = (k, v) => db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [k, JSON.stringify(v)]);
const GIU = 12, EPS = 0.0005, r3 = (x) => Math.round(x * 1000) / 1000;
const LAP = (q) => ['LAP', undefined, ''].includes(q.tk.cv), TP = (q) => ['TP', undefined, ''].includes(q.tk.cv);
const nhan = (b) => ({ id: b.id, ngay: b.ngay, file: b.file, luc: b.luc, nguoi: b.nguoi });
async function dsId() { return DOC('bcn:ds', []); }
async function tai(id) { const b = await DOC('bcn:' + String(id || '').replace(/[^\w-]/g, ''), null); if (!b) throw E('Không có báo cáo này.'); return b; }
// số hiệu lực của một dòng: nếu phòng đã được xác nhận thì lấy số điều chỉnh (nếu có), ngược lại số THBC
const hieuLuc = (b, khoa, che) => { const x = b.rows[khoa], d = b.dc[khoa], s = (b.st[x.pgd] || {}).tt; return che === 'sau' && d && s === 'xn' ? d.v : x.v; };
async function ds(token) {
  const q = await L.quyen(token), out = [];
  for (const id of await dsId()) { const b = await DOC('bcn:' + id, null); if (!b) continue; const o = nhan(b); if (q.vt === 'PGD') { const s = b.st[q.pgd]; o.tt = s ? s.tt : (Object.keys(b.dc).some((k) => b.rows[k] && b.rows[k].pgd === q.pgd) ? 'tam' : ''); } else { const ps = [...new Set(Object.values(b.rows).map((x) => x.pgd))]; o.tong = ps.length; o.xn = ps.filter((p) => (b.st[p] || {}).tt === 'xn').length; } out.push(o); }
  return { ds: out, th: q.vt !== 'PGD' };
}
async function tao(token, tenFile, b64) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp tạo báo cáo nhanh.');
  const X = require('./export'), { kq, g, dong, ps } = await X._docTt85(token, b64, '*'), kt = await X._kiemTuFile(token, ps, kq, g);
  const rows = {}; dong.forEach((x) => { const v = [r3(x.v[1]), r3(x.v[3])]; if (v.some((y) => Math.abs(y) > EPS)) rows[x.khoa] = { ten: x.ten, lon: x.lon, pgd: x.pgd, v }; });
  if (!Object.keys(rows).length) throw E('File TT85 không có số giải ngân nào xếp được vào chủ đầu tư.');
  const id = 'N' + Date.now().toString(36), b = { id, ngay: kq.ngay || '', file: String(tenFile || '').substring(0, 100), luc: Date.now(), nguoi: q.ten, rows, dc: {}, st: {} };
  await GHI('bcn:' + id, b);
  let lst = [id].concat(await dsId()); const bo = lst.slice(GIU); lst = lst.slice(0, GIU); await GHI('bcn:ds', lst);
  for (const o of bo) await db().q('DELETE FROM kv WHERE k=$1', ['bcn:' + o]);
  return { id, soDong: Object.keys(rows).length, ngay: b.ngay, vanDe: kt.vanDe.length, chuaCo: kt.chuaCo.length };
}
async function xoa(token, id) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp xóa báo cáo.');
  await tai(id); await db().q('DELETE FROM kv WHERE k=$1', ['bcn:' + id]); await GHI('bcn:ds', (await dsId()).filter((x) => x !== id)); return { ok: true };
}
async function lay(token, id) {
  const q = await L.quyen(token), b = await tai(id), meta = nhan(b);
  if (q.vt === 'PGD') {
    const rows = Object.keys(b.rows).filter((k) => b.rows[k].pgd === q.pgd).map((k) => { const x = b.rows[k], d = b.dc[k]; return { khoa: k, ten: x.ten, lon: x.lon, v: x.v, dc: d ? d.v : null, ly: d ? d.ly : '' }; }).sort((a, c) => String(a.lon).localeCompare(String(c.lon), 'vi') || String(a.ten).localeCompare(String(c.ten), 'vi'));
    return { meta, pgd: q.pgd, cv: q.tk.cv || '', st: b.st[q.pgd] || null, rows };
  }
  const ps = [...new Set(Object.values(b.rows).map((x) => x.pgd))].sort((a, c) => String(a).localeCompare(String(c), 'vi', { numeric: true }));
  const tk = ps.map((p) => { const ks = Object.keys(b.rows).filter((k) => b.rows[k].pgd === p), s = b.st[p] || null, nd = ks.filter((k) => b.dc[k]).length, sum = (che) => ks.reduce((a, k) => { const v = hieuLuc(b, k, che); return [a[0] + v[0], a[1] + v[1]]; }, [0, 0]);
    return { pgd: p, tt: s ? s.tt : (nd ? 'tam' : ''), nguoi: s ? (s.hoten || s.nguoi) : '', ts: s ? s.ts : 0, nd, soDong: ks.length, goc: sum('goc').map(r3), sau: sum('sau').map(r3) }; });
  return { meta, th: true, tk };
}
async function pgdCtx(token, id, vaiTro) {
  const q = await L.quyen(token); if (q.vt !== 'PGD') throw E('Chỉ phòng giao dịch thực hiện bước này.');
  if (vaiTro === 'LAP' && !LAP(q)) throw E('Chỉ người nhập thực hiện bước này.'); if (vaiTro === 'TP' && !TP(q)) throw E('Chỉ Lãnh đạo phòng thực hiện bước này.');
  return { q, b: await tai(id) };
}
async function hoTen(ten) { const r = (await db().q('SELECT hoten FROM accounts WHERE ten=$1', [ten]))[0]; return (r && r.hoten) || ''; }
async function luu(token, id, items) {
  const { q, b } = await pgdCtx(token, id, 'LAP'); const s = b.st[q.pgd]; if (s) throw E(s.tt === 'xn' ? 'Phòng đã xác nhận. Lãnh đạo phòng bấm "Mở lại" trước khi sửa.' : 'Báo cáo đã gửi Lãnh đạo phòng. Chờ xác nhận hoặc trả lại trước khi sửa.');
  const loi = [], dc = {};
  Object.keys(b.dc).forEach((k) => { if (b.rows[k] && b.rows[k].pgd !== q.pgd) dc[k] = b.dc[k]; });
  (Array.isArray(items) ? items : []).forEach((it) => {
    const x = it && b.rows[it.khoa]; if (!x || x.pgd !== q.pgd) { loi.push('Dòng không thuộc phòng.'); return; }
    const v = (Array.isArray(it.v) ? it.v : []).map((y) => (y === '' || y == null ? NaN : r3(Number(y))));
    if (v.length !== 2 || v.some((y) => !isFinite(y) || y < 0)) { loi.push(x.ten + ': số liệu không hợp lệ.'); return; }
    if (v.every((y, i) => Math.abs(y - x.v[i]) <= EPS)) return;
    const ly = String(it.ly || '').replace(/\s+/g, ' ').trim().substring(0, 300); if (ly.length < 3) { loi.push(x.ten + ': bắt buộc ghi lý do khi số khác THBC.'); return; }
    dc[it.khoa] = { v, ly, nguoi: q.ten, ts: Date.now() };
  });
  if (loi.length) throw E(loi.slice(0, 6).join('\n'));
  b.dc = dc; await GHI('bcn:' + b.id, b); return lay(token, id);
}
async function gui(token, id) {
  const { q, b } = await pgdCtx(token, id, 'LAP'); if (b.st[q.pgd]) throw E('Báo cáo đã gửi hoặc đã xác nhận.');
  if (!Object.values(b.rows).some((x) => x.pgd === q.pgd)) throw E('Phòng không có dòng số liệu nào.');
  b.st[q.pgd] = { tt: 'gui', nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now() }; await GHI('bcn:' + b.id, b); return lay(token, id);
}
async function xacNhan(token, id) {
  const { q, b } = await pgdCtx(token, id, 'TP'); const s = b.st[q.pgd]; if (!s) throw E('Người nhập chưa gửi báo cáo.'); if (s.tt === 'xn') throw E('Phòng đã xác nhận.');
  b.st[q.pgd] = { tt: 'xn', nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now(), gui: s }; await GHI('bcn:' + b.id, b); return lay(token, id);
}
async function traLai(token, id) {
  const { q, b } = await pgdCtx(token, id, 'TP'); if (!b.st[q.pgd] || b.st[q.pgd].tt !== 'gui') throw E('Không có báo cáo đang chờ xác nhận.');
  delete b.st[q.pgd]; await GHI('bcn:' + b.id, b); return lay(token, id);
}
async function moLai(token, id) {
  const { q, b } = await pgdCtx(token, id, 'TP'); if (!b.st[q.pgd]) throw E('Phòng chưa gửi hoặc xác nhận.');
  delete b.st[q.pgd]; await GHI('bcn:' + b.id, b); return lay(token, id);
}
module.exports = { ds, tao, xoa, lay, luu, gui, xacNhan, traLai, moLai, _tai: tai, _hieuLuc: hieuLuc };
