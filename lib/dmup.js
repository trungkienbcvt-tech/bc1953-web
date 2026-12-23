'use strict';
// Tải file B501 / TT85 bất kỳ lúc nào để phát hiện dự án mới phát sinh; đơn vị chọn thêm vào danh mục hay không.
const L = require('./logic');
const M = require('./danhmuc');
const DOI = require('./dmdoichieu');
const { docXlsx } = require('./xlsxread');
const { E, db } = L._;
const nf = (x) => String(x == null ? '' : x).normalize('NFC');
const isn = (x) => typeof x === 'number' && isFinite(x) && Math.abs(x) > 1e-9;
const luuKv = (k, v) => db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [k, v]);
async function doc(k, mac) { try { const r = await db().q('SELECT v FROM kv WHERE k=$1', [k]); return r.length ? JSON.parse(r[0].v) : mac; } catch (e) { return mac; } }
const DAU = (rows, n) => nf(rows.slice(0, n).map((r) => (r || []).filter((x) => x != null).join(' ')).join(' '));

// Mã dự án đặc biệt: B501 ghi mã 7 số, TT85/THBC ghi mã có hậu tố → tạm nhận diện chung theo mã của TT85/danh mục
const ALIAS = { '7389105': '738910501' };
const maChuan = (m) => ALIAS[m] || m, maHopLe = (m) => /^\d{7}$/.test(m) || Object.values(ALIAS).indexOf(m) >= 0;
// Hệ số đổi số trong file TT85 về ĐỒNG: theo dòng "Đơn vị tính" ở đầu file; không ghi thì suy từ số liệu (file tính bằng triệu đồng có phần thập phân, file tính bằng đồng thì là số nguyên)
function heSoDong(rows, h, cMa) {
  const m = /Đơn vị\s*(?:tính)?\s*:?\s*(triệu|nghìn|ngàn|đồng)/i.exec(DAU(rows, Math.max(h, 8)));
  if (m) { const u = m[1].toLowerCase(); return u === 'triệu' ? 1e6 : (u === 'đồng' ? 1 : 1e3); }
  let le = 0, tong = 0; for (let i = h + 1; i < rows.length; i++) { const r = rows[i] || []; if (!maHopLe(maChuan(nf(r[cMa]).trim()))) continue; for (let j = cMa + 6; j <= cMa + 15; j++) if (isn(r[j])) { tong++; if (Math.abs(r[j] - Math.round(r[j])) > 1e-6) le++; } }
  return tong && le / tong > 0.3 ? 1e6 : 1;
}
function docT85(rows) {
  let h = -1, cMa = -1; for (let i = 0; i < Math.min(rows.length, 15) && h < 0; i++) (rows[i] || []).forEach((x, j) => { if (h < 0 && /^Mã\s*dự\s*án\s*đầu\s*tư/i.test(nf(x).trim())) { h = i; cMa = j; } });
  if (h < 0) return null;
  const hd = rows[h], cNd = hd.findIndex((x) => /^Nội dung/i.test(nf(x).trim())), cKb = hd.findIndex((x) => /^Địa điểm mở/i.test(nf(x).trim()));
  const hs = heSoDong(rows, h, cMa), map = {}, so = {}, nm = /đến\s*ngày\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(DAU(rows, 8));
  const ngay = nm ? nm[3] + '-' + String(nm[2]).padStart(2, '0') + '-' + String(nm[1]).padStart(2, '0') : '';
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [], ma = maChuan(nf(r[cMa]).trim()); if (!maHopLe(ma)) continue;
    // số cho BC KPI (đơn vị đồng): kéo dài – thanh toán KLHT (cột 12), kéo dài – tạm ứng (13), năm – thanh toán KLHT (18), năm – tạm ứng (19); cộng theo (mã dự án, KBNN)
    const v4 = [8, 9, 14, 15].map((d) => (typeof r[cMa + d] === 'number' && isFinite(r[cMa + d]) ? r[cMa + d] * hs : 0));
    if (v4.some((x) => Math.abs(x) > 1e-9)) { const kb0 = nf(r[cKb]).trim() || '-'; const z = (so[ma] = so[ma] || {})[kb0] = (so[ma][kb0] || [0, 0, 0, 0]); v4.forEach((x, j) => { z[j] += x; }); }
    const o = map[ma] = map[ma] || { t: nf(r[cNd]).replace(/^\d{7,9}\s*-\s*/, '').trim(), a: 0, l: 0, k: [] };
    for (let j = cMa + 6; j <= cMa + 18; j++) if (isn(r[j])) o.a = 1;
    [cMa + 2, cMa + 3, cMa + 4, cMa + 5, cMa + 19].forEach((j) => { if (isn(r[j])) o.l = 1; });
    const k = nf(r[cKb]).trim(); if (/^\d{4}$/.test(k) && o.k.indexOf(k) < 0) o.k.push(k);
  }
  return { loai: 'TT85', map, so, ngay };
}
function docB501(rows) {
  if (!/TÌNH HÌNH SỬ DỤNG DỰ TOÁN CHI ĐẦU TƯ/i.test(DAU(rows, 12))) return null;
  let cKb = 6; for (let i = 0; i < 14; i++) (rows[i] || []).forEach((x, j) => { if (/^Mã kho bạc/i.test(nf(x).trim())) cKb = j; });
  const cap = /CẤP PHƯỜNG\/XÃ|CẤP XÃ/i.test(DAU(rows, 12)) ? 'xã' : 'tỉnh', map = {}; let cur = null;
  for (let i = 10; i < rows.length; i++) {
    const r = rows[i] || [], m = /^(\d{7})\.(.*)$/s.exec(nf(r[1]).trim());
    if (m) { m[1] = maChuan(m[1]); cur = map[m[1]] = { t: m[2].trim(), n: 0, bk: [], ct: [] }; for (let j = cKb + 1; j <= cKb + 17; j++) if (isn(r[j])) cur.n = 1; continue; }
    const k = nf(r[cKb]).trim(); if (cur && /^\d{4}$/.test(k) && cur.bk.indexOf(k) < 0) cur.bk.push(k);
    const ct = nf(r[5]).trim(); if (cur && /^\d{5}$/.test(ct) && ct.slice(1) !== '0000' && cur.ct.indexOf(ct.slice(1)) < 0) cur.ct.push(ct.slice(1));
  }
  return { loai: 'B501', cap, map };
}
function phanTich(b64) {
  b64 = String(b64 || ''); if (!b64) throw E('Chưa chọn file.'); if (b64.length > 6e6) throw E('File quá lớn (tối đa khoảng 4 MB mỗi file).');
  let rows; try { rows = docXlsx(Buffer.from(b64, 'base64'), /BaoCao|Sheet1/i); } catch (e) { throw E(e.message || 'Không đọc được file Excel.'); }
  const r = docB501(rows) || docT85(rows); if (!r) throw E('Không nhận ra file: cần B501 (Tình hình sử dụng dự toán chi đầu tư XDCB) hoặc TT85 (Báo cáo quyết toán – có cột "Mã dự án đầu tư").');
  if (!Object.keys(r.map).length) throw E('Không đọc được dự án nào trong file.');
  return r;
}
const coSL = (o) => (o.s === 'B' ? o.n : (o.s === 'T' ? (o.ta || o.tl) : (o.n || o.ta || o.tl)));
function kbCua(o) { const a = new Set((o.k || []).concat(o.bk || [])); return a.size === 1 ? (M._MA_PGD[[...a][0]] || '') : ''; }

async function tai(token, tenFile, b64) {
  const p = await M._pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được tải file B501/TT85.');
  const r = phanTich(b64), key = r.loai === 'TT85' ? 'dmup:t85' : 'dmup:b5';
  await DOI.nap(true); const truoc = await chup(p);
  const cu = await doc(key, {}); Object.assign(cu, r.map); await luuKv(key, JSON.stringify(cu));
  if (r.loai === 'TT85') await luuKv('dmup:t85so', JSON.stringify({ ngay: r.ngay, luc: Date.now(), nguoi: p.ten, file: String(tenFile || '').substring(0, 100), so: r.so }));   // bản số liệu mới nhất, thay toàn bộ (TT85 là số lũy kế đầy đủ)
  const meta = await doc('dmup:meta', []); meta.unshift({ ten: String(tenFile || '').substring(0, 100), loai: r.loai + (r.cap ? ' ngân sách ' + r.cap : ''), so: Object.keys(r.map).length, luc: Date.now(), nguoi: p.ten }); await luuKv('dmup:meta', JSON.stringify(meta.slice(0, 8)));
  await DOI.nap(true);
  let ctLa = [], ctMoi = 0;
  if (r.loai === 'B501') {   // dò mã CTMT trong B501, đối chiếu mục lục ngân sách
    const ct = await doc('dmup:ct', {}), truoc = Object.keys(await M.ctmtGop()).length;
    Object.keys(r.map).forEach((ma) => { const c = r.map[ma].ct || []; if (c.length) ct[ma] = [...new Set((ct[ma] || []).concat(c))].sort(); });
    await luuKv('dmup:ct', JSON.stringify(ct)); const G = await M.ctmtGop(); ctMoi = Object.keys(G).length - truoc;
    ctLa = Object.keys(r.map).filter((ma) => (G[ma] || {}).x && G[ma].x.length).map((ma) => ({ ma, ten: r.map[ma].t.substring(0, 90), x: G[ma].x }));
    M._cbReset();
  }
  const sau = await chup(p), moi = [...sau.moi.values()].filter((x) => !truoc.moi.has(x.ma)), hetTen = [...truoc.ten].filter((ma) => !sau.ten.has(ma)), moiTen = [...sau.ten].filter((ma) => !truoc.ten.has(ma));
  return { loai: r.loai + (r.cap ? ' ngân sách ' + r.cap : ''), so: Object.keys(r.map).length, ctMoi, ctLa: ctLa.slice(0, 50), soCtLa: ctLa.length,
    moi: moi.length, moiDs: moi.slice(0, 30).map((x) => ({ ma: x.ma, ten: String(x.ten || '').substring(0, 90), nguon: x.nguon })), choXuLy: sau.moi.size, daChon: sau.soBo, hetTen: hetTen.length, moiTen: moiTen.length, conTen: sau.ten.size,
    suaHet: [...truoc.sua].filter((ma) => !sau.sua.has(ma)).length, suaCon: sau.sua.size, suaMoi: [...sau.sua].filter((ma) => !truoc.sua.has(ma)).length };
}
// Ảnh chụp trước/sau khi tải file: dự án chưa vào danh mục (chưa ai quyết) và dự án trong danh mục còn khác tên giữa B501 và TT85
const KHAC = { 'Khác nội dung tên': 1, 'Tên một bên ngắn hơn (thiếu phần đuôi)': 1 };
async function chup(p) {
  const u = await ungVien(p), db0 = new Set(((await M._banDo()) || []).map((x) => x[0])), ss = DOI.ss(), ten = new Set();
  Object.keys(ss).forEach((ma) => { const o = ss[ma]; if (db0.has(ma) && o.s === 'BT' && KHAC[o.x] && o.b && o.t) ten.add(ma); });
  const sua = new Set((await M._tenSuaRows(p)).map((x) => x.ma));   // đã chọn tên theo B501, chờ đơn vị sửa tên trên ĐTKB-GD cho khớp
  return { moi: new Map(u.rows.map((x) => [x.ma, x])), soBo: u.soBo, ten, sua };
}
async function ungVien(p) {
  const ss = await DOI.nap(), db0 = new Set(((await M._banDo()) || []).map((x) => x[0])), bo = new Set(await doc('dmup:bo', []));
  const rows = []; let soBo = 0;
  Object.keys(ss).forEach((ma) => {
    const o = ss[ma]; if (db0.has(ma) || !coSL(o)) return; if (bo.has(ma)) { soBo++; return; }
    const kb = kbCua(o); if (p.kbnn && kb !== p.kbnn) return;
    rows.push({ ma, ten: o.b || o.t || '', nguon: o.s === 'BT' ? 'Có ở cả B501 và TT85' : (o.s === 'B' ? 'Chỉ có ở B501' : 'Chỉ có ở TT85'), kbnn: kb, tenT: o.s === 'BT' && o.x !== 'Khớp' ? o.t : '' });
  });
  rows.sort((a, b) => a.nguon.localeCompare(b.nguon) || a.ma.localeCompare(b.ma));
  return { rows, soBo };
}
async function ds(token) {
  const p = await M._pv(token), u = await ungVien(p);
  return { tai: !p.kbnn, tong: u.rows.length, soBo: u.soBo, rows: u.rows.slice(0, 1500), meta: await doc('dmup:meta', []) };
}
async function quyet(token, mas, them) {
  const p = await M._pv(token); mas = (Array.isArray(mas) ? mas : []).map((x) => String(x)).map(maChuan).filter(maHopLe);
  if (!mas.length) throw E('Chưa chọn dự án nào.');
  const u = await ungVien(p), dich = new Set(mas), cho = u.rows.filter((x) => dich.has(x.ma));
  if (!cho.length) throw E('Các dự án đã chọn không còn trong danh sách (có thể đã được xử lý).');
  if (them) {
    const r = await M._rpc('cv_dm_them_moi', { p_rows: cho.map((x) => ({ m: x.ma, t: x.ten, k: x.kbnn || p.kbnn || '' })), p_who: p.ten + ' (thêm từ B501/TT85)' });
    M._cbReset(); return { them: (r && r.them) || 0 };
  }
  const bo = new Set(await doc('dmup:bo', [])); cho.forEach((x) => bo.add(x.ma)); await luuKv('dmup:bo', JSON.stringify([...bo]));
  return { bo: cho.length };
}
async function khoiPhuc(token) {
  const p = await M._pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được khôi phục.');
  const n = (await doc('dmup:bo', [])).length; await luuKv('dmup:bo', '[]'); return { khoiPhuc: n };
}
// Số TT85 mới nhất theo (mã dự án, KBNN) cho BC KPI: {ngay, luc, nguoi, file, so:{ma:{kb:[kd_tt,kd_tu,n_tt,n_tu]}}} (đơn vị đồng) hoặc null
const soT85 = () => doc('dmup:t85so', null);
// Thông tin số TT85 đang dùng cho BC KPI (tổng bốn cột, triệu đồng)
async function t85Tin(token) {
  const p = await M._pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được xem số TT85.');
  const T = await soT85(); if (!T || !T.so) return { co: false };
  const tong = [0, 0, 0, 0]; let da = 0;
  Object.keys(T.so).forEach((ma) => { da++; Object.values(T.so[ma]).forEach((v) => v.forEach((x, j) => { tong[j] += x / 1e6; })); });
  return { co: true, ngay: T.ngay || '', luc: T.luc, nguoi: T.nguoi, file: T.file, duAn: da, tong: tong.map((x) => Math.round(x * 10) / 10) };
}
// Tải riêng file TT85 (ghi đè toàn bộ số TT85 đang lưu) từ trang Tải số liệu THBC
async function taiT85(token, tenFile, b64) {
  const r = phanTich(b64); if (r.loai !== 'TT85') throw E('Đây không phải file TT85 (Báo cáo quyết toán – có cột "Mã dự án đầu tư"). File B501 tải ở mục "Dự án mới từ B501/TT85".');
  if (!Object.keys(r.so).length) throw E('File TT85 không có dự án nào có số liệu kéo dài / năm (cột 12, 13, 18, 19).');
  const kq = await tai(token, tenFile, b64); kq.t85 = await t85Tin(token); return kq;
}
// Số kế hoạch vốn + giải ngân theo (mã dự án, KBNN) cho "BC theo chủ đầu tư" (đơn vị đồng): [KHV kéo dài, GN kéo dài (tổng), KHV năm, GN năm (tổng)]
function docT85Kh(rows) {
  let h = -1, cMa = -1; for (let i = 0; i < Math.min(rows.length, 15) && h < 0; i++) (rows[i] || []).forEach((x, j) => { if (h < 0 && /^Mã\s*dự\s*án\s*đầu\s*tư/i.test(nf(x).trim())) { h = i; cMa = j; } });
  if (h < 0) throw E('File không đúng mẫu TT85: cần báo cáo có cột "Mã dự án đầu tư" (Báo cáo quyết toán).');
  const hd = rows[h], cNd = hd.findIndex((x) => /^Nội dung/i.test(nf(x).trim())), cKb = hd.findIndex((x) => /^Địa điểm mở/i.test(nf(x).trim()));
  if (cKb < 0) throw E('Không thấy cột "Địa điểm mở tài khoản" (mã KBNN) trong file TT85.');
  const nm = /đến\s*ngày\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(DAU(rows, 8)), ngay = nm ? nm[3] + '-' + String(nm[2]).padStart(2, '0') + '-' + String(nm[1]).padStart(2, '0') : '';
  const hs = heSoDong(rows, h, cMa), so = {}, ten = {}, num = (x) => (typeof x === 'number' && isFinite(x) ? x * hs : 0);
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [], ma = maChuan(nf(r[cMa]).trim()); if (!maHopLe(ma)) continue;
    const v = [cMa + 6, cMa + 7, cMa + 12, cMa + 13].map((j) => num(r[j])); if (!v.some((x) => Math.abs(x) > 1e-9)) continue;
    const kb = nf(r[cKb]).trim() || '-', z = (so[ma] = so[ma] || {})[kb] = (so[ma][kb] || [0, 0, 0, 0]); v.forEach((x, j) => { z[j] += x; });
    if (!ten[ma]) ten[ma] = nf(r[cNd]).replace(/^\d{7,9}\s*-\s*/, '').trim();
  }
  if (!Object.keys(so).length) throw E('File TT85 không có dự án nào có số kế hoạch vốn / giải ngân.');
  return { so, ten, ngay };
}
function docFileKh(b64) {
  b64 = String(b64 || ''); if (!b64) throw E('Chưa chọn file.'); if (b64.length > 6e6) throw E('File quá lớn (tối đa khoảng 4 MB).');
  let rows; try { rows = docXlsx(Buffer.from(b64, 'base64'), /BaoCao|Sheet1|TT\s*85/i); } catch (e) { throw E(e.message || 'Không đọc được file Excel.'); }
  return docT85Kh(rows);
}

// BC nhanh hằng ngày: đọc TT85 (hoặc TT15 – Biểu 01b/TTKHN) ra 6 số theo dự án (đơn vị đồng):
// [KHV kéo dài, KHV năm, GN kéo dài – KLHT, GN kéo dài – tạm ứng, GN năm – KLHT, GN năm – tạm ứng]
function docT85Nh(rows) {
  let h = -1, cMa = -1; for (let i = 0; i < Math.min(rows.length, 15) && h < 0; i++) (rows[i] || []).forEach((x, j) => { if (h < 0 && /^Mã\s*dự\s*án\s*đầu\s*tư/i.test(nf(x).trim())) { h = i; cMa = j; } });
  if (h < 0) return null;
  const hd = rows[h], cNd = hd.findIndex((x) => /^Nội dung/i.test(nf(x).trim())), cKb = hd.findIndex((x) => /^Địa điểm mở/i.test(nf(x).trim()));
  if (cKb < 0) throw E('Không thấy cột "Địa điểm mở tài khoản" (mã KBNN) trong file TT85.');
  const nm = /đến\s*ngày\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(DAU(rows, 8)), ngay = nm ? nm[3] + '-' + String(nm[2]).padStart(2, '0') + '-' + String(nm[1]).padStart(2, '0') : '';
  const hs = heSoDong(rows, h, cMa), so = {}, ten = {}, num = (x) => (typeof x === 'number' && isFinite(x) ? x * hs : 0);
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [], ma = maChuan(nf(r[cMa]).trim()); if (!maHopLe(ma)) continue;
    const v = [6, 12, 8, 9, 14, 15].map((d) => num(r[cMa + d])); if (!v.some((x) => Math.abs(x) > 1e-9)) continue;
    const kb = nf(r[cKb]).trim() || '-', z = (so[ma] = so[ma] || {})[kb] = (so[ma][kb] || [0, 0, 0, 0, 0, 0]); v.forEach((x, j) => { z[j] += x; });
    if (!ten[ma]) ten[ma] = nf(r[cNd]).replace(/^\d{7,9}\s*-\s*/, '').trim();
  }
  return { loai: 'TT85', so, ten, ngay };
}
function doc01bNh(rows) {
  let h = -1, cMa = -1; for (let i = 0; i < Math.min(rows.length, 15) && h < 0; i++) (rows[i] || []).forEach((x, j) => { if (h < 0 && /^Mã\s*số\s*dự\s*án/i.test(nf(x).trim())) { h = i; cMa = j; } });
  if (h < 0) return null;
  const dau = DAU(rows, 8), mu = /Đơn vị\s*(?:tính)?\s*:?\s*(triệu|nghìn|ngàn|đồng)/i.exec(dau), hs = mu ? ({ 'triệu': 1e6, 'đồng': 1 }[mu[1].toLowerCase()] || 1e3) : 1;
  const nm = /đến\s*ngày\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(dau), ngay = nm ? nm[3] + '-' + String(nm[2]).padStart(2, '0') + '-' + String(nm[1]).padStart(2, '0') : '';
  const so = {}, ten = {}, num = (x) => (typeof x === 'number' && isFinite(x) ? x * hs : 0);
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [], ma = maChuan(nf(r[cMa]).trim()); if (!maHopLe(ma)) continue;
    const v = [2, 4, 7, 8, 10, 11].map((d) => num(r[cMa + d])); if (!v.some((x) => Math.abs(x) > 1e-9)) continue;
    const z = so[ma] = so[ma] || [0, 0, 0, 0, 0, 0]; v.forEach((x, j) => { z[j] += x; });
    if (!ten[ma]) ten[ma] = nf(r[1]).replace(/^\d{7,9}\s*-\s*/, '').trim();
  }
  return { loai: 'TT15', so, ten, ngay };
}
function docFileNh(b64, can) {
  b64 = String(b64 || ''); if (!b64) throw E('Chưa chọn file ' + can + '.'); if (b64.length > 6e6) throw E('File ' + can + ' quá lớn (tối đa khoảng 4 MB).');
  let rows; try { rows = docXlsx(Buffer.from(b64, 'base64'), /BaoCao|Sheet1|TT\s*85|01b/i); } catch (e) { throw E(e.message || 'Không đọc được file Excel.'); }
  const r = can === 'TT85' ? docT85Nh(rows) : doc01bNh(rows);
  if (!r) throw E(can === 'TT85' ? 'File TT85 không đúng mẫu: cần báo cáo có cột "Mã dự án đầu tư" (Báo cáo quyết toán).' : 'File TT15 không đúng mẫu: cần Biểu 01b/TTKHN có cột "Mã số dự án đầu tư".');
  if (!Object.keys(r.so).length) throw E('File ' + can + ' không có dự án nào có số kế hoạch vốn / giải ngân.');
  return r;
}
module.exports = { _docFileNh: docFileNh, _docT85Nh: docT85Nh, _doc01bNh: doc01bNh, _docFileKh: docFileKh, _docT85Kh: docT85Kh, t85Tin, taiT85, soT85, tai, ds, quyet, khoiPhuc, phanTich, _docT85: docT85, _docB501: docB501 };
// Trưởng phòng Tổng hợp chỉ xem: chặn tải file / chọn thêm / khôi phục
['tai', 'quyet', 'khoiPhuc'].forEach((k) => { const f = module.exports[k]; module.exports[k] = async function (token, ...a) { const q = await L.quyen(token); if (q.ten === 'Trưởng phòng Tổng hợp') throw E('Tài khoản Lãnh đạo phòng Tổng hợp chỉ được xem, không cập nhật dữ liệu.'); return f.call(this, token, ...a); }; });
