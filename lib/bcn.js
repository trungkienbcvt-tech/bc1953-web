'use strict';
// BC nhanh theo ngày: THBC tạo từ file TT85 (số giải ngân kéo dài / năm theo chủ đầu tư × phòng); phòng giao dịch xem, điều chỉnh, gửi lãnh đạo xác nhận (tương tự KPI).
// Dữ liệu độc lập, lưu dạng JSON trong kv: bcn:ds (danh sách id) và bcn:<id>.
const L = require('./logic');
const { E, db } = L._;
const DOC = async (k, mac) => { try { const r = await db().q('SELECT v FROM kv WHERE k=$1', [k]); return r.length ? JSON.parse(r[0].v) : mac; } catch (e) { return mac; } };
const GHI = (k, v) => db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [k, JSON.stringify(v)]);
const GIU = 1, EPS = 0.0005, r3 = (x) => Math.round(x * 1000) / 1000;
const LAP = (q) => ['LAP', undefined, ''].includes(q.tk.cv), TP = (q) => ['TP', undefined, ''].includes(q.tk.cv);
const nhan = (b) => ({ id: b.id, ngay: b.ngay, file: b.file, luc: b.luc, nguoi: b.nguoi, hen: b.hen || 0, dong: b.dong ? { ts: b.dong.ts, nguoi: b.dong.hoten || b.dong.nguoi } : null, t37: b.t37 ? { file: b.t37.file, ngay: b.t37.ngay, luc: b.t37.luc, so: b.t37.raw.length } : null });
const BDP = 'Ban điều phối các dự án vốn nước ngoài tỉnh Tuyên Quang';
// Số cộng tay mặc định (THBC): cộng vào cột của dòng (i: 0 KHV kéo dài, 1 GN kéo dài, 2 KHV năm, 3 GN năm), luôn kèm ghi chú hiển thị trên bảng và file Excel
const CONG = [{ ten: BDP, pgd: 'Phòng giao dịch 20', i: 1, v: 28038, gc: 'Đã cộng tay thêm 28.038 triệu đồng vào Giải ngân KHV kéo dài (KBNN 2470, theo chỉ đạo THBC)' }];
const pgChuan = (x) => String(x || '').replace('giao dịch số ', 'giao dịch ');
async function dsId() { return DOC('bcn:ds', []); }
// tới giờ hẹn: tự đóng kỳ ngay ở lần truy cập đầu tiên, giờ đóng ghi đúng giờ hẹn
async function tuDong(b) { if (b.hen && !b.dong && Date.now() >= b.hen) { b.dong = { ts: b.hen, nguoi: 'Tự động (hẹn giờ)', hoten: 'Tự động theo hẹn giờ' }; delete b.hen; await GHI('bcn:' + b.id, b); } }
// Ghi riêng phần của MỘT phòng (số điều chỉnh dc + trạng thái st): đọc lại báo cáo mới nhất ngay trước khi ghi rồi chỉ thay phần của phòng đó,
// để nhiều phòng bấm Lưu cùng lúc không ghi đè mất số của nhau (trước đây mỗi lần Lưu ghi lại cả báo cáo đã đọc từ trước đó vài giây)
async function ghiPgd(b, pgd, dcPgd, stPgd) {
  const f = (await DOC('bcn:' + b.id, null)) || b; f.dc = f.dc || {}; f.st = f.st || {};
  if (dcPgd) { Object.keys(f.dc).forEach((k) => { if (f.dc[k].pgd === pgd) delete f.dc[k]; }); Object.assign(f.dc, dcPgd); }
  if (stPgd) f.st[pgd] = stPgd; else delete f.st[pgd];
  await GHI('bcn:' + f.id, f); return f;
}
async function tai(id) { const b = await DOC('bcn:' + String(id || '').replace(/[^\w-]/g, ''), null); if (!b) throw E('Không có báo cáo này.');
  await tuDong(b);
 if (!b.raw || (b.raw[0] && b.raw[0].v.length !== 4)) throw E('Báo cáo này tạo bằng bản cũ, hãy xóa và tạo lại từ file TT85.'); return b; }
// số hiệu lực của một dòng: nếu phòng đã được xác nhận thì lấy số điều chỉnh (nếu có), ngược lại số THBC
const hieuLuc = (b, rows, khoa, che) => { const x = rows[khoa], d = b.dc[khoa], s = (b.st[x.pgd] || {}).tt; return d && (che === 'phong' || (che === 'sau' && s === 'xn')) ? d.v : x.v; };
// Xếp số liệu từng dự án vào chủ đầu tư theo Danh mục HIỆN TẠI (mỗi lần xem / xuất đều tính lại, nên Danh mục bổ sung xong báo cáo tự đúng chủ đầu tư)
async function xep(token, b) {
  const M = require('./danhmuc'), BT = require('./bieutong'), bd = {}, rows = {}, chua = [], canHt = [];
  (await M._banDo()).forEach((x) => { bd[String(x[0]).trim()] = { cdt: x[2] || '', cdt2: x[3] || '' }; });
  const cb = {}; try { ((await M.dmCanhBao(token)).rows || []).forEach((x) => { const l = (x.loai || []).filter((y) => require('./export')._cb.BAT_BUOC_CB.has(y)); if (l.length) cb[x.ma_da] = l; }); } catch (e) { /* bỏ qua cảnh báo */ }
  // Ban điều phối (vốn nước ngoài): nếu THBC đã tải file TT37 thì lấy số của Ban điều phối theo TT37, bỏ số của các dự án đó trong TT85
  const kB = BT.chuan(BDP), laBdp = (d) => !!d && (BT.chuan(d.cdt) === kB || BT.chuan(d.cdt2) === kB);
  let nguon = b.raw || []; if (b.t37) nguon = nguon.filter((x) => !laBdp(bd[x.ma])).concat(b.t37.raw.filter((x) => laBdp(bd[x.ma])));
  nguon.forEach((x) => {
    const d = bd[x.ma];
    if (!d || !d.cdt) { if (Math.abs(x.v[1] + x.v[3]) <= EPS) return; chua.push({ ma: x.ma, ten: x.ten, pgd: x.pgd, v: x.v, lyDo: d ? 'Danh mục chưa có chủ đầu tư' : 'Chưa có trong Danh mục dự án', viec: d ? 'Hoàn thiện thông tin trong Danh mục dự án' : 'Phòng Nghiệp vụ 2 thêm vào Danh mục (Dự án mới từ B501/TT85), sau đó phân công cán bộ chuyên quản và hoàn thiện thông tin' }); return; }
    const xa = /^(xã|phường|thị trấn)\s/i.test(d.cdt2 || ''), ten = xa ? d.cdt2 : d.cdt;   // khối xã, phường: gộp đơn vị trực thuộc vào xã, phường, không xếp riêng
    const khoa = BT.chuan(ten) + '|' + x.pgd, o = rows[khoa] = rows[khoa] || { ten, lon: xa ? d.cdt2 : (d.cdt2 || d.cdt), pgd: x.pgd, v: [0, 0, 0, 0] };
    for (let i = 0; i < 4; i++) o.v[i] = r3(o.v[i] + x.v[i]);
    if (cb[x.ma]) canHt.push({ ma: x.ma, ten: x.ten, pgd: x.pgd, v: x.v, lyDo: cb[x.ma].join('; '), viec: 'Hoàn thiện thông tin trong Danh mục dự án' });
  });
  CONG.forEach((c) => { const khoa = BT.chuan(c.ten) + '|' + c.pgd, o = rows[khoa] = rows[khoa] || { ten: c.ten, lon: c.ten, pgd: c.pgd, v: [0, 0, 0, 0] }; o.v[c.i] = r3(o.v[c.i] + c.v); o.gc = (o.gc ? o.gc + '; ' : '') + c.gc; });
  Object.keys(rows).forEach((k) => { rows[k].v = rows[k].v.map(Math.round); if (!rows[k].v.some((y) => y !== 0)) delete rows[k]; });   // làm tròn triệu đồng
  return { rows, chua, canHt };
}
// Lịch sử các kỳ: khi tải file TT85 mới, số cuối cùng của báo cáo cũ (phòng đã xác nhận thì lấy số xác nhận, còn lại theo THBC) được lưu thành một kỳ để so sánh
const KY_TOI_DA = 40;
async function chup(token, b) {
  const rows = (await xep(token, b)).rows, o = {};
  Object.keys(rows).forEach((k) => { o[k] = { ten: rows[k].ten, pgd: rows[k].pgd, v: hieuLuc(b, rows, k, b.dong ? 'sau' : 'phong') }; });
  const id = 'K' + Date.now().toString(36), meta = { id, ngay: b.ngay || '', file: b.file || '', luc: b.luc || 0, chotLuc: Date.now(), dong: !!b.dong };
  await GHI('bcn:ky:' + id, Object.assign({ rows: o }, meta));
  let ls = [meta].concat(await DOC('bcn:kys', [])); const bo = ls.slice(KY_TOI_DA); ls = ls.slice(0, KY_TOI_DA); await GHI('bcn:kys', ls);
  for (const x of bo) await db().q('DELETE FROM kv WHERE k=$1', ['bcn:ky:' + x.id]);
}
// So sánh số liệu theo chủ đầu tư giữa hai kỳ (mặc định: kỳ gần nhất đã lưu với báo cáo hiện tại)
async function soSanh(token, idA, idB) {
  const q = await L.quyen(token); const th = q.vt !== 'PGD', kys = await DOC('bcn:kys', []);
  const lay1 = async (id) => {
    if (!id || id === 'cur') { const ids = await dsId(); if (!ids[0]) return null; const b = await tai(ids[0]), rows = (await xep(token, b)).rows, o = {};
      Object.keys(rows).forEach((k) => { o[k] = { ten: rows[k].ten, pgd: rows[k].pgd, v: hieuLuc(b, rows, k, b.dong ? 'sau' : 'phong') }; });
      return { id: 'cur', ngay: b.ngay || '', file: b.file || '', luc: b.luc, dong: !!b.dong, hienTai: true, rows: o }; }
    const k = await DOC('bcn:ky:' + String(id).replace(/[^\w-]/g, ''), null); if (!k) throw E('Không có kỳ này.'); return k;
  };
  const A = await lay1(idA || (kys[0] && kys[0].id)), B = await lay1(idB || 'cur');
  const nho = (x) => x && { id: x.id, ngay: x.ngay, file: x.file, luc: x.luc, hienTai: !!x.hienTai, dong: !!x.dong };
  if (!A || !B) return { kys, a: nho(A), b: nho(B), rows: [], tong: null };
  const rows = [], z = [0, 0, 0, 0], T = { a: [0, 0, 0, 0], b: [0, 0, 0, 0] };
  Object.keys(Object.assign({}, A.rows, B.rows)).forEach((k) => {
    const a = A.rows[k], b = B.rows[k], r = b || a; if (!th && r.pgd !== q.pgd) return;
    const va = a ? a.v : z, vb = b ? b.v : z, d = vb.map((y, i) => y - va[i]);
    for (let i = 0; i < 4; i++) { T.a[i] += va[i]; T.b[i] += vb[i]; }
    if (!d.some((y) => Math.abs(y) >= 1)) return;
    rows.push({ khoa: k, ten: r.ten, pgd: r.pgd, a: va, b: vb, d, tt: !a ? 'moi' : (!b ? 'mat' : 'doi') });
  });
  rows.sort((x, y) => Math.abs(y.d[1] + y.d[3]) - Math.abs(x.d[1] + x.d[3]));
  return { kys, a: nho(A), b: nho(B), rows, tong: { a: T.a, b: T.b, soCdt: Object.keys(Object.assign({}, A.rows, B.rows)).length } };
}
async function ds(token) {
  const q = await L.quyen(token), out = [];
  const giu = [];
  for (const id of await dsId()) { const b = await DOC('bcn:' + id, null); if (!b) continue; await tuDong(b);
    if (!b.raw || (b.raw[0] && b.raw[0].v.length !== 4)) { await db().q('DELETE FROM kv WHERE k=$1', ['bcn:' + id]); continue; }   // báo cáo tạo bằng bản cũ: tự dọn, THBC tải lại file TT85
    giu.push(id); const o = nhan(b); if (q.vt === 'PGD') { const s = b.st[q.pgd]; o.tt = s ? s.tt : (Object.keys(b.dc).some((k) => (b.dc[k] || {}).pgd === q.pgd) ? 'tam' : ''); } else { const ps = [...new Set((b.raw || []).map((x) => x.pgd))]; o.tong = ps.length; o.xn = ps.filter((p) => (b.st[p] || {}).tt === 'xn').length; } out.push(o); }
  if (giu.length !== (await dsId()).length) await GHI('bcn:ds', giu);
  return { ds: out, th: q.vt !== 'PGD' };
}
const X0 = (token, b64) => require('./export')._docTt85(token, b64, '*');
async function tao(token, tenFile, b64) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp tạo báo cáo nhanh.');
  const X = require('./export'), { kq, g, raw, ps } = await X0(token, b64), kt = await X._kiemTuFile(token, ps, kq, g);
  const id = 'N' + Date.now().toString(36), b = { id, ngay: kq.ngay || '', file: String(tenFile || '').substring(0, 100), luc: Date.now(), nguoi: q.ten, raw: raw.map((x) => Object.assign({}, x, { v: x.v.map(r3) })).filter((x) => x.v.some((y) => Math.abs(y) > EPS)), dc: {}, st: {} };
  if (!b.raw.length) throw E('File TT85 không có số giải ngân nào.');
  const xp = await xep(token, b); if (!Object.keys(xp.rows).length && !xp.chua.length) throw E('File TT85 không có số giải ngân nào.');
  try { await require('./dmup').themUngVien(b64); } catch (e) { /* không chặn việc tạo báo cáo */ }
  await GHI('bcn:' + id, b);
  let lst = [id].concat(await dsId()); const bo = lst.slice(GIU); lst = lst.slice(0, GIU); await GHI('bcn:ds', lst);
  for (const o of bo) { try { const cu = await DOC('bcn:' + o, null); if (cu) await chup(token, cu); } catch (e) { /* không chặn */ } await db().q('DELETE FROM kv WHERE k=$1', ['bcn:' + o]); }   // lưu lại số của kỳ cũ để so sánh biến động
  return { id, soDong: Object.keys(xp.rows).length, ngay: b.ngay, vanDe: kt.vanDe.length, chuaCo: xp.chua.length };
}
// THBC tải thêm file TT37 để lấy số của Ban điều phối các dự án vốn nước ngoài (TT85 không đủ số của đơn vị này)
async function themT37(token, tenFile, b64) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp tải file TT37.');
  const id0 = (await dsId())[0]; if (!id0) throw E('Hãy tạo BC nhanh từ file TT85 trước, rồi tải TT37 để bổ sung số Ban điều phối.');
  const b = await tai(id0); if (b.dong) throw E('Báo cáo đã đóng kỳ. Mở lại kỳ trước khi tải TT37.'); const kq = require('./tt37')._docFile(b64), raw = [];
  kq.khoi.forEach((k) => Object.values(k.da).forEach((x) => { const v = [x.kh[1], x.v[1] + x.v[2], x.kh[0] - x.kh[1], x.v[3] + x.v[4]].map(r3); if (v.some((y) => Math.abs(y) > EPS)) raw.push({ ma: x.ma, ten: x.ten, kb: k.ma, pgd: pgChuan(k.pgd), v }); }));
  if (!raw.length) throw E('File TT37 không có số liệu nào.');
  b.t37 = { file: String(tenFile || '').substring(0, 100), ngay: kq.ngay || '', luc: Date.now(), nguoi: q.ten, raw };
  await GHI('bcn:' + b.id, b);
  const xp = await xep(token, b), M = require('./danhmuc'), bd = {}; (await M._banDo()).forEach((x) => { bd[String(x[0]).trim()] = { cdt: x[2] || '', cdt2: x[3] || '' }; });
  const BT = require('./bieutong'), kB = BT.chuan(BDP), sb = raw.filter((x) => bd[x.ma] && (BT.chuan(bd[x.ma].cdt) === kB || BT.chuan(bd[x.ma].cdt2) === kB));
  return { soBdp: sb.length, ngay: kq.ngay || '', lech: b.ngay && kq.ngay && b.ngay !== kq.ngay, chuaCo: xp.chua.length };
}
// Đóng kỳ: THBC khóa báo cáo; phòng nào chưa xác nhận thì coi số THBC là số chốt (số điều chỉnh chưa được xác nhận không tính)
async function dongKy(token, id) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp đóng kỳ.');
  const b = await tai(id); if (b.dong) throw E('Báo cáo đã đóng kỳ.');
  const ps = [...new Set(Object.values((await xep(token, b)).rows).map((x) => x.pgd))], chua = ps.filter((p) => (b.st[p] || {}).tt !== 'xn');
  delete b.hen; b.dong = { ts: Date.now(), nguoi: q.ten, hoten: await hoTen(q.ten), chua }; await GHI('bcn:' + b.id, b);
  return { chua: chua.length, tong: ps.length };
}
async function henGio(token, id, ts) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp hẹn giờ đóng kỳ.');
  const b = await tai(id); if (b.dong) throw E('Báo cáo đã đóng kỳ.'); ts = Number(ts) || 0;
  if (!ts) { delete b.hen; await GHI('bcn:' + b.id, b); return { hen: 0 }; }
  if (ts <= Date.now() + 30000) throw E('Giờ hẹn phải ở tương lai.'); if (ts > Date.now() + 60 * 864e5) throw E('Giờ hẹn quá xa (tối đa 60 ngày).');
  b.hen = ts; b.henNguoi = q.ten; await GHI('bcn:' + b.id, b); return { hen: ts };
}
async function moKy(token, id) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp mở lại kỳ.');
  const b = await tai(id); if (!b.dong) throw E('Báo cáo chưa đóng kỳ.'); delete b.dong; await GHI('bcn:' + b.id, b); return { ok: true };
}
async function xoa(token, id) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp xóa báo cáo.');
  await tai(id); await db().q('DELETE FROM kv WHERE k=$1', ['bcn:' + id]); await GHI('bcn:ds', (await dsId()).filter((x) => x !== id)); return { ok: true };
}
async function lay(token, id, xemPgd) {
  const q = await L.quyen(token), b = await tai(id), meta = nhan(b), xp = await xep(token, b), R = xp.rows, kk = Object.keys(R);
  const chua = xp.chua.concat(xp.canHt.map((x) => Object.assign({ tinh: 1 }, x))).filter((x) => q.vt !== 'PGD' || x.pgd === q.pgd).sort((a, c) => (c.v[1] + c.v[3]) - (a.v[1] + a.v[3]));
  const tongChua = r3(xp.chua.filter((x) => q.vt !== 'PGD' || x.pgd === q.pgd).reduce((a, x) => a + x.v[1] + x.v[3], 0));
  const pp = q.vt === 'PGD' ? q.pgd : (xemPgd ? String(xemPgd) : '');
  if (pp) {
    const rows = kk.filter((k) => R[k].pgd === pp).map((k) => { const x = R[k], d = b.dc[k]; return { khoa: k, ten: x.ten, lon: x.lon, v: x.v, gc: x.gc || '', dc: d ? d.v : null, ly: d ? d.ly : '' }; }).sort((a, c) => String(a.lon).localeCompare(String(c.lon), 'vi') || String(a.ten).localeCompare(String(c.ten), 'vi'));
    return { meta, pgd: pp, xem: q.vt !== 'PGD', cv: q.vt === 'PGD' ? (q.tk.cv || '') : 'XEM', st: b.st[pp] || null, rows, chua: chua.filter((x) => x.pgd === pp), tongChua: r3(xp.chua.filter((x) => x.pgd === pp).reduce((a, x) => a + x.v[1] + x.v[3], 0)) };
  }
  const ps = [...new Set(kk.map((k) => R[k].pgd).concat(xp.chua.map((x) => x.pgd)))].sort((a, c) => String(a).localeCompare(String(c), 'vi', { numeric: true }));
  const tk = ps.map((p) => { const ks = kk.filter((k) => R[k].pgd === p), s = b.st[p] || null, nd = ks.filter((k) => b.dc[k]).length, sum = (che) => ks.reduce((a, k) => { const v = hieuLuc(b, R, k, che); return a.map((y, i) => y + v[i]); }, [0, 0, 0, 0]);
    return { pgd: p, tt: s ? s.tt : (nd ? 'tam' : ''), nguoi: s ? (s.hoten || s.nguoi) : '', ts: s ? s.ts : 0, nd, soDong: ks.length, goc: sum('goc').map(r3), sau: sum('sau').map(r3) }; });
  return { meta, th: true, tk, chua, tongChua };
}
// Phòng Nghiệp vụ 2 (không có người nhập riêng): chuyên viên THBC gửi số liệu của phòng; Trưởng phòng (tài khoản Trưởng phòng Tổng hợp / Lãnh đạo Phòng NV2 dùng chung) ký xác nhận ngay trên màn hình THBC
async function pgdCtx(token, id, vaiTro, pgdChon) {
  let q = await L.quyen(token);
  if (q.vt === 'TH' && pgdChon === require('./common').PHONG_NV2) {
    if (vaiTro === 'TP' && !(q.ten === require('./common').TK_TH_TP || q.ad)) throw E('Chỉ Trưởng phòng (Lãnh đạo Phòng Nghiệp vụ 2) xác nhận số liệu của phòng.');
    q = Object.assign({}, q, { pgd: pgdChon });
  } else {
    if (q.vt !== 'PGD') throw E('Chỉ phòng giao dịch thực hiện bước này.');
    if (vaiTro === 'LAP' && !LAP(q)) throw E('Chỉ người nhập thực hiện bước này.'); if (vaiTro === 'TP' && !TP(q)) throw E('Chỉ Lãnh đạo phòng thực hiện bước này.');
  }
  const b = await tai(id); if (b.dong) throw E('Báo cáo đã đóng kỳ, không thể thay đổi. Phòng chưa xác nhận được chốt theo số THBC.');
  return { q, b };
}
async function hoTen(ten) { const r = (await db().q('SELECT hoten FROM accounts WHERE ten=$1', [ten]))[0]; return (r && r.hoten) || ''; }
async function luu(token, id, items, pgd) {
  const { q, b } = await pgdCtx(token, id, 'LAP', pgd); const s = b.st[q.pgd]; const nv2 = !!pgd && q.vt === 'TH';   // THBC nhập số điều chỉnh thay Phòng Nghiệp vụ 2: chỉ lưu nháp, sau đó gửi Trưởng phòng xác nhận
  if (nv2 && s) throw E(s.tt === 'xn' ? 'Phòng Nghiệp vụ 2 đã xác nhận. Trưởng phòng bấm "Mở lại để sửa" trước khi sửa.' : 'Đã gửi Trưởng phòng. Chờ xác nhận hoặc trả lại trước khi sửa.'); if (s && !s.tuLap) throw E(s.tt === 'xn' ? 'Phòng đã xác nhận. Lãnh đạo phòng bấm "Mở lại" trước khi sửa.' : 'Báo cáo đã gửi Lãnh đạo phòng. Chờ xác nhận hoặc trả lại trước khi sửa.');
  const loi = [], dc = {}, R = (await xep(token, b)).rows;
  Object.keys(b.dc).forEach((k) => { if (b.dc[k].pgd !== q.pgd) dc[k] = b.dc[k]; });
  (Array.isArray(items) ? items : []).forEach((it) => {
    const x = it && R[it.khoa]; if (!x || x.pgd !== q.pgd) { loi.push('Dòng không thuộc phòng.'); return; }
    const v = (Array.isArray(it.v) ? it.v : []).map((y) => (y === '' || y == null ? NaN : Math.round(Number(y))));
    if (v.length !== 4 || v.some((y) => !isFinite(y) || y < 0)) { loi.push(x.ten + ': số liệu không hợp lệ.'); return; }
    if (v.every((y, i) => Math.abs(y - x.v[i]) <= EPS)) return;
    const ly = String(it.ly || '').replace(/\s+/g, ' ').trim().substring(0, 300); if (ly.length < 3) { loi.push(x.ten + ': bắt buộc ghi lý do khi số khác THBC.'); return; }
    dc[it.khoa] = { v, ly, pgd: q.pgd, nguoi: q.ten, ts: Date.now() };
  });
  if (loi.length) throw E(loi.slice(0, 6).join('\n'));
  const mine = {}; Object.keys(dc).forEach((k) => { if (dc[k].pgd === q.pgd) mine[k] = dc[k]; });
  if (nv2) { await ghiPgd(b, q.pgd, mine, null); return lay(token, id); }
  await ghiPgd(b, q.pgd, mine, { tt: 'xn', tuLap: true, nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now() });   // người lập lưu là xong: không cần Lãnh đạo duyệt (người lập sửa lại được tới khi đóng kỳ)
  return lay(token, id);
}
async function gui(token, id, pgd) {
  const { q, b } = await pgdCtx(token, id, 'LAP', pgd); if (b.st[q.pgd] && !b.st[q.pgd].tuLap) throw E('Báo cáo đã gửi hoặc đã xác nhận.');
  { const xp = await xep(token, b); if (!Object.values(xp.rows).some((x) => x.pgd === q.pgd)) throw E('Phòng không có dòng số liệu nào.'); }
  await ghiPgd(b, q.pgd, null, pgd ? { tt: 'gui', nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now() } : { tt: 'xn', tuLap: true, nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now() });   // phòng giao dịch: người lập xác nhận luôn; riêng Phòng NV2 (THBC gửi) vẫn chờ Trưởng phòng ký
  return lay(token, id);
}
async function xacNhan(token, id, pgd) {
  const { q, b } = await pgdCtx(token, id, 'TP', pgd); const s = b.st[q.pgd]; if (!s) throw E('Người nhập chưa gửi báo cáo.'); if (s.tt === 'xn') throw E('Phòng đã xác nhận.');
  await ghiPgd(b, q.pgd, null, { tt: 'xn', nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now(), gui: s }); return lay(token, id);
}
async function traLai(token, id, pgd) {
  const { q, b } = await pgdCtx(token, id, 'TP', pgd); if (!b.st[q.pgd] || b.st[q.pgd].tt !== 'gui') throw E('Không có báo cáo đang chờ xác nhận.');
  await ghiPgd(b, q.pgd, null, null); return lay(token, id);
}
async function moLai(token, id, pgd) {
  const { q, b } = await pgdCtx(token, id, 'TP', pgd); if (!b.st[q.pgd]) throw E('Phòng chưa gửi hoặc xác nhận.');
  await ghiPgd(b, q.pgd, null, null); return lay(token, id);
}
// So sánh số giải ngân của BC nhanh với lũy kế THBC đã ghi trong BC 1953 (theo chủ đầu tư × phòng)
async function soThbc(token, id, ky) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ chuyên viên THBC xem so sánh này.');
  const c = await L._.chonKy(ky), b = await tai(id), rows = (await xep(token, b)).rows;
  const th = {}; (await db().q('SELECT khoa, ten, pgd, lk FROM thbc_cdt WHERE ky=$1', [c.ky])).forEach((x) => { th[x.khoa] = x; });
  const meta = await DOC('thbcc:' + c.ky, null), out = [], k0 = new Set(Object.keys(rows).concat(Object.keys(th)));
  k0.forEach((k) => {
    const x = rows[k], t = th[k], goc = x ? hieuLuc(b, rows, k, 'goc') : [0, 0, 0, 0], sau = x ? hieuLuc(b, rows, k, 'sau') : [0, 0, 0, 0];
    const g = Math.round(goc[1] + goc[3]), s = Math.round(sau[1] + sau[3]), h = t ? Math.round(Number(t.lk)) : 0;
    if (!g && !s && !h) return;
    out.push({ ten: (x || t).ten, pgd: (x || t).pgd, goc: g, sau: s, thbc: h, chenh: s - h, chenhGoc: g - h, coThbc: !!t, coBcn: !!x });
  });
  out.sort((u, w) => Math.abs(w.chenh) - Math.abs(u.chenh) || String(u.ten).localeCompare(String(w.ten), 'vi'));
  const tong = out.reduce((a, r) => [a[0] + r.goc, a[1] + r.sau, a[2] + r.thbc], [0, 0, 0]);
  const bl = Math.max(b.luc || 0, b.t37 ? b.t37.luc || 0 : 0), cu = !meta || bl > (meta.luc || 0);
  return { ky: c.ky, cu, bcnLuc: bl, nhan: c.nhan, file: meta ? meta.file : '', luc: meta ? meta.luc : 0, ngay: b.ngay || '', tong, rows: out, soLech: out.filter((r) => Math.abs(r.chenh) >= 1).length };
}
// THBC điều chỉnh số liệu trực tiếp (một phòng hoặc toàn tỉnh). Phòng giao dịch: lưu và coi như đã xác nhận (phòng vẫn sửa lại được); Phòng Nghiệp vụ 2: chỉ lưu nháp, sau đó gửi Trưởng phòng xác nhận.
async function luuTh(token, id, items) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ chuyên viên THBC điều chỉnh số liệu toàn tỉnh.');
  const b = await tai(id); if (b.dong) throw E('Báo cáo đã đóng kỳ, không thể thay đổi. Phòng chưa xác nhận được chốt theo số THBC.');
  const R = (await xep(token, b)).rows, loi = [], moi = {}, co = {}, NV = require('./common').PHONG_NV2;
  (Array.isArray(items) ? items : []).forEach((it) => {
    const x = it && R[it.khoa]; if (!x) { loi.push('Dòng không hợp lệ.'); return; }
    co[x.pgd] = true; const v = (Array.isArray(it.v) ? it.v : []).map((y) => (y === '' || y == null ? NaN : Math.round(Number(y))));
    if (v.length !== 4 || v.some((y) => !isFinite(y) || y < 0)) { loi.push(x.ten + ': số liệu không hợp lệ.'); return; }
    if (v.every((y, i) => Math.abs(y - x.v[i]) <= EPS)) return;
    const ly = String(it.ly || '').replace(/\s+/g, ' ').trim().substring(0, 300); if (ly.length < 3) { loi.push(x.ten + ': bắt buộc ghi lý do khi số khác THBC.'); return; }
    (moi[x.pgd] = moi[x.pgd] || {})[it.khoa] = { v, ly, pgd: x.pgd, nguoi: q.ten, ts: Date.now() };
  });
  if (loi.length) throw E(loi.slice(0, 6).join('\n'));
  let n = 0;
  for (const p of Object.keys(co)) {
    const mine = moi[p] || {}, cu = Object.keys(b.dc).some((k) => b.dc[k].pgd === p), s = b.st[p];
    if (!Object.keys(mine).length && !cu) continue;
    if (p === NV) { if (s) throw E('Phòng Nghiệp vụ 2 đã gửi hoặc đã xác nhận: Trưởng phòng "Trả lại"/"Mở lại để sửa" trước khi điều chỉnh.'); await ghiPgd(b, p, mine, null); }
    else await ghiPgd(b, p, mine, { tt: 'xn', tuLap: true, thbc: true, nguoi: q.ten, hoten: await hoTen(q.ten), ts: Date.now() });
    n++;
  }
  const r = await lay(token, id); r.daLuu = n; return r;
}
// THBC trả lại một phòng giao dịch đã gửi/xác nhận để phòng sửa và xác nhận lại (giữ nguyên số đã nhập, chỉ bỏ trạng thái xác nhận)
async function traPhong(token, id, pgd) {
  const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ chuyên viên THBC trả lại báo cáo cho phòng giao dịch.');
  const b = await tai(id); if (b.dong) throw E('Báo cáo đã đóng kỳ, không thể thay đổi. Phòng chưa xác nhận được chốt theo số THBC.');
  if (!b.st[pgd]) throw E('Phòng này chưa gửi hoặc xác nhận.');
  await ghiPgd(b, pgd, null, null); return lay(token, id);
}
module.exports = { soThbc, _dsId: dsId, luuTh, traPhong, soSanh, henGio, dongKy, moKy, ds, tao, themT37, xoa, lay, luu, gui, xacNhan, traLai, moLai, _CONG: CONG, _tai: tai, _xep: xep, _hieuLuc: hieuLuc };
