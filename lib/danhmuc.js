'use strict';
// Danh mục dự án (sheet CDT): dữ liệu nằm ở CSDL Supabase "bcgiaingan" (dùng chung với ứng dụng /tonghop/).
// Máy chủ CV 1953 gọi các hàm SQL (SECURITY DEFINER) qua REST, kèm khóa dùng chung TONGHOP_KHOA.
// Phạm vi: Cán bộ tổng hợp xem/sửa toàn bộ; Phòng giao dịch / Nghiệp vụ 2 chỉ dự án của phòng mình.
const L = require('./logic');
const XL = require('./xlsx');
const TEN_MAU = require('./tenmau.json');

const URL_ = () => process.env.TONGHOP_URL || 'https://omtcphhbbrizxybmyiuh.supabase.co';
const ANON = () => process.env.TONGHOP_ANON || 'sb_publishable_fF-qdkYisDpmjlATOuixbA_csqgP9K1';
const E = (m) => { const e = new Error(m); e.user = true; return e; };
const COT = { dac_thu: 'Tính chất dự án', ctmt: 'Chương trình mục tiêu' };
const TINH_CHAT = ['Trọng điểm', 'Chuyển đổi số'];
const CTMT = ['DTTS', 'NTM', 'GNBV', 'PTVH', 'PCMT', 'GDDT', 'SKDS'];
const CU = new Set(['Trường nội trú', 'KCM']); // giá trị cũ còn tồn tại, chưa có phương án thay thế
const chuan = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const MAU0 = new Map(TEN_MAU.map((t) => [chuan(t), t]));
// Danh sách chủ đầu tư chuẩn lấy từ CSDL (Danh mục chủ đầu tư), lưu đệm 30 giây
let _ct = null, _ctT = 0;
async function ctInfo() {
  if (_ct && Date.now() - _ctT < 30000) return _ct;
  let r = null; try { r = await rpc('cv_dm_cdt_ten', {}); } catch (e) { if (!_ct) r = null; else return _ct; }
  const ten = r && Array.isArray(r.ten) && r.ten.length ? r.ten : TEN_MAU;
  _ct = { ten, lon: (r && Array.isArray(r.lon)) ? r.lon : [], tt: (r && r.tt && !Array.isArray(r.tt)) ? r.tt : {}, mau: new Map(ten.map((x) => [chuan(x), x])) };
  _ctT = Date.now(); return _ct;
}
const ctReset = () => { _ct = null; };
const PER = 15;
const DOI = require('./dmdoichieu'), BT = require('./bieutong'), DMB = require('./dmcdt.json');
// Dòng có sẵn trong Biểu tổng đối chiếu THBC: khóa = tên CĐT (đã chuẩn hóa) | phòng giao dịch
const pgdChuan = (x) => String(x || '').replace(/^Phòng giao dịch (\d)/, 'Phòng giao dịch số $1');
let DONG_BIEU = new Set(), CO_DONG = new Set();
const lapDong = () => { DONG_BIEU = new Set(DMB.filter((x) => x.ten && x.c).map((x) => BT.chuan(x.ten) + '|' + pgdChuan(x.c))); CO_DONG = new Set([...DONG_BIEU].map((k) => k.split('|')[0])); }; lapDong();
// Chuẩn hóa tên dự án: Unicode NFC, bỏ khoảng trắng thừa, dấu thanh kiểu mới (hòa, thủy) cho vần mở – giống hàm cv_chuan_ten trong CSDL
function chuanTen(v) {
  let r = String(v == null ? '' : v).normalize('NFC').replace(/\s+/g, ' ').trim();
  const A = ['à', 'á', 'ả', 'ã', 'ạ'], B = ['ò', 'ó', 'ỏ', 'õ', 'ọ'], E = ['è', 'é', 'ẻ', 'ẽ', 'ẹ'], U1 = ['ỳ', 'ý', 'ỷ', 'ỹ', 'ỵ'], U2 = ['ù', 'ú', 'ủ', 'ũ', 'ụ'];
  const L = '(?![A-Za-zÀ-ỹ])';
  for (let i = 0; i < 5; i++) {
    r = r.replace(new RegExp('o' + A[i] + L, 'g'), B[i] + 'a').replace(new RegExp('O' + A[i].toUpperCase() + L, 'g'), B[i].toUpperCase() + 'A');
    r = r.replace(new RegExp('o' + E[i] + L, 'g'), B[i] + 'e').replace(new RegExp('O' + E[i].toUpperCase() + L, 'g'), B[i].toUpperCase() + 'E');
    r = r.replace(new RegExp('(?<![qQ])u' + U1[i] + L, 'g'), U2[i] + 'y').replace(new RegExp('(?<![qQ])U' + U1[i].toUpperCase() + L, 'g'), U2[i].toUpperCase() + 'Y');
  }
  return r;
}

// Cho phép kiểm thử thay thế đường gọi mạng
const api = { goi: null };
// Bộ nhớ đệm ngắn trong tiến trình: giảm số lần tải lại toàn bộ danh sách đề xuất (máy khách hỏi định kỳ nên rất tốn băng thông Supabase)
const _DEM = new Map();
function nho(k, ms, f) { const c = _DEM.get(k), t = Date.now(); if (c && t - c.t < ms) return c.p; const p = Promise.resolve().then(f); _DEM.set(k, { t, p }); p.catch(() => { if (_DEM.get(k) && _DEM.get(k).p === p) _DEM.delete(k); }); return p; }
const xoaDem = () => _DEM.clear();
async function rpc(ten, body) {
  if (api.goi) return api.goi(ten, body);
  if (ten === 'cv_dm_ban_do' || ten === 'cv_dm_canh_bao') return nho(ten + '|' + ((body && (body.p_kbnn || '')) || ''), 10000, () => rpcGoc(ten, body)).then((r) => (r == null ? r : JSON.parse(JSON.stringify(r))));   // bản sao: nơi gọi có thể sửa trực tiếp kết quả (thêm nhãn cảnh báo)   // một lần kết xuất gọi nhiều chỗ: dùng chung kết quả trong 10 giây (ghi dữ liệu sẽ xóa đệm)
  if (ten === 'cv_dm_dx_ds') return nho('dx|' + ((body && body.p_kbnn) || ''), 30000, () => rpcGoc(ten, body));
  if (/^cv_dm_/.test(ten) && !/_ds$/.test(ten) && ten !== 'cv_dm_ban_do' && ten !== 'cv_dm_canh_bao') {   // lệnh ghi: bỏ đệm và đánh dấu phiên bản mới cho các máy khác
    xoaDem(); const r = await rpcGoc(ten, body); xoaDem();
    try { await L._.db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', ['dm:ver', JSON.stringify({ t: Date.now() })]); } catch (e) { /* không chặn */ }
    return r;
  }
  return rpcGoc(ten, body);
}
const loiDm = (m) => {
  if (/Sai khóa/.test(m)) return E('Khóa kết nối Danh mục dự án không đúng, báo cán bộ quản trị.');
  return E(/không thuộc phòng|Không có dự án|Không có dòng|Không xóa được|đã có trong danh mục|Chưa nhập|trùng một dòng|Khối chỉ chọn|Không có đề xuất|không có trong danh mục|Không được đổi|Mã .* đã có|Chưa nhập|Cột không/.test(m) ? m : 'Lỗi Danh mục dự án: ' + m);
};
const MANG_TEXT = new Set(['p_mas', 'p_ten_mau']);   // tham số kiểu text[]; còn lại mảng/đối tượng là jsonb
// Gọi hàm trực tiếp qua kết nối Postgres (không đi qua cổng REST của Supabase nên không bị khóa khi cổng REST vượt hạn mức)
async function rpcTrucTiep(ten, body, khoa) {
  if (!/^cv_[a-z0-9_]+$/.test(ten)) throw E('Tên hàm không hợp lệ.');
  const o = Object.assign({ p_khoa: khoa }, body), ks = Object.keys(o).filter((k) => /^p_[a-z0-9_]+$/.test(k) && o[k] !== undefined);
  const ps = ks.map((k) => { const v = o[k]; if (v === null || typeof v !== 'object') return v; return Array.isArray(v) && MANG_TEXT.has(k) ? v : JSON.stringify(v); });
  const r = await L._.db().q('SELECT public.' + ten + '(' + ks.map((k, n) => k + ' => $' + (n + 1)).join(', ') + ') AS r', ps);
  return r.length ? r[0].r : null;
}
async function rpcGoc(ten, body) {
  if (api.goi) return api.goi(ten, body);
  const khoa = process.env.TONGHOP_KHOA;
  if (!khoa) throw E('Chưa cấu hình kết nối Danh mục dự án (thiếu biến môi trường TONGHOP_KHOA trên Vercel).');
  if (process.env.DATABASE_URL && process.env.TONGHOP_REST !== '1') {
    try { return await rpcTrucTiep(ten, body, khoa); }
    catch (e) {
      if (e && e.code === 'P0001') throw loiDm(String(e.message || ''));
      // chỉ khi không kết nối được CSDL mới quay về REST; lỗi khác thì báo rõ nguyên nhân để sửa
      if (!(e && (/^(ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)/.test(String(e.code || '')) || /^08/.test(String(e.code || '')) || /timeout|terminating connection|Connection terminated/i.test(String(e.message || ''))))) {
        console.error('rpcTrucTiep', ten, e && e.code, e && e.message);
        throw E('Lỗi Danh mục dự án (kết nối trực tiếp, ' + ten + '): ' + String((e && e.message) || e).substring(0, 160));
      }
    }
  }
  const r = await fetch(URL_() + '/rest/v1/rpc/' + ten, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON(), Authorization: 'Bearer ' + ANON() },
    body: JSON.stringify(Object.assign({ p_khoa: khoa }, body)),
  });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = null; }
  if (!r.ok) throw loiDm((j && (j.message || j.hint)) || t.substring(0, 120));
  return j;
}

// Phạm vi theo tài khoản: kbnn = null → toàn bộ
async function pv(token) {
  const q = await L.quyen(token);
  if (q.vt === 'TH') return { q, kbnn: null, ten: q.tk.hoten || q.ten };
  const dv = String(q.tk.donvi || q.ten).replace(/^Phòng giao dịch (\d)/, 'Phòng giao dịch số $1');
  return { q, kbnn: dv, ten: (q.tk.hoten || q.ten) };
}
const s = (v) => (v == null ? '' : String(v).trim());
function locChuan(l, p) {
  l = l || {};
  const o = { tim: s(l.tim), cdt: s(l.cdt), dt: s(l.dac_thu), c1: s(l.ctmt), c2: s(l.ctmt_2630) };
  return { kbnn: p.kbnn || s(l.kbnn) || null, o };
}
const goiDs = (kbnn, o, trang, per) => rpc('cv_dm_ds', { p_kbnn: kbnn, p_tim: o.tim, p_cdt: o.cdt, p_dt: o.dt, p_c1: o.c1, p_c2: o.c2, p_trang: trang, p_per: per });
const HANG = (r) => ({ ma_da: r[0], ten_da: r[1] || '', cdt: r[2] || '', cdt2: r[3] || '', kbnn: r[4] || '', dac_thu: r[5] || '', ctmt: r[6] || '', ctmt_2630: r[7] || '', sua_tay: !!r[8], them_tay: !!r[9], luc: r[10] || '', boi: r[11] || '' });

async function dmTuyChon(token) {
  const p = await pv(token);
  const t = await rpc('cv_dm_tuychon', { p_kbnn: p.kbnn });
  const ci = await ctInfo();
  try {   // danh sách lọc chủ đầu tư: chỉ chủ đầu tư LỚN; đơn vị trực thuộc hiện ở ô phụ sau khi chọn chủ đầu tư lớn
    const c = await rpc('cv_dm_cdt_ds', {}), rs = (c && c.rows) || [], lon = new Set(), tts = new Set(), M = {};
    rs.forEach((x) => { if (p.kbnn && !(x[7] && Number(x[7][p.kbnn]) > 0)) return; lon.add(x[2]); if (x[3]) { tts.add(x[3]); (M[x[2]] = M[x[2]] || []).push(x[3]); } });
    (t.cdt || []).forEach((n) => { if (!lon.has(n) && !tts.has(n)) lon.add(n); });
    const ord = new Map(); DMB.forEach((o, i) => { const k = BT.chuan(o.ten || o.b || ''); if (k && !ord.has(k)) ord.set(k, i); });
    const vt = (s) => { const v = ord.get(BT.chuan(s || '')); return v == null ? 1e9 : v; }, vi = (a, b) => String(a).localeCompare(String(b), 'vi', { numeric: true });
    t.cdtLon = [...lon].sort((a, b) => vt(a) - vt(b) || vi(a, b)); Object.keys(M).forEach((k) => M[k].sort((a, b) => vt(a) - vt(b) || vi(a, b))); t.cdtTt = M;
  } catch (e) { /* dùng danh sách cũ */ }
  return Object.assign(t, { dac_thu: TINH_CHAT, ctmt: CTMT, mau: ci.ten, lon: ci.lon, ttMap: ci.tt, cot: COT, phamVi: p.kbnn || '', toanBo: !p.kbnn, per: PER });
}
// Dự án có tên B501 khác nội dung với tên TT85: chỉ được chọn một trong hai tên, không sửa tay
const KHAC_TEN = { 'Khác nội dung tên': 1, 'Tên một bên ngắn hơn (thiếu phần đuôi)': 1 };
function haiTen(ma) { const o = DOI.ss()[ma]; return o && o.s === 'BT' && KHAC_TEN[o.x] && o.b && o.t ? [o.b, o.t] : null; }
// Mã CTMT theo B501 (cột "Mã chương trình, mục tiêu và dự án quốc gia") tra tên gọi trong file danh mục mã CTMT (lib/ctmt_list.json)
const CT_GD = ['2021-2025', '2026-2030', 'khac'], CT_NHAN = { '0470': 'GNBV', '0490': 'NTM', '0510': 'DTTS' };
function ctG(L, g, c) { return L[g + '|' + c] || L[CT_GD[0] + '|' + c] || L[CT_GD[1] + '|' + c] || L[CT_GD[2] + '|' + c]; }
// Gộp mã CTMT đã gắn sẵn (ctmt_map.json) với mã quét từ các file B501 tải lên (kv dmup:ct); x = mã không có trong mục lục NSNN
// Nhãn chương trình mục tiêu theo mã (hiển thị ở Tra cứu; cột "Chương trình mục tiêu" cũ DTTS/NTM/GNBV… giữ nguyên cho báo cáo)
const CT_LABEL = { '0470': 'GNBV 21-25', '0490': 'NTM 21-25', '0510': 'DTTS 21-25', '0100': 'NTM-GNBV-DTTS 26-30', '0170': 'VHXH-NT-DTMN 26-35', '0030': 'PTVH 25-35', '0060': 'PCMT 2030', '0130': 'SKDS 26-30', '0150': 'GDDT 26-30' };
const laQg = (c) => { const n = nhanMa([c]); return !!n && n !== 'Không xác định'; };   // mã thuộc CTMT QG (ra được nhãn chương trình)
function nhanMa(codes) {
  const LS = require('./ctmt_list.json'), set = new Set();
  (codes || []).forEach((c) => { const g = CT_GD.find((k) => LS[k + '|' + c]); if (!g) return; let e = LS[g + '|' + c], m = c, n = 0; while (e && e.c && n++ < 5) { m = e.c; e = LS[g + '|' + m]; } if (CT_LABEL[m]) set.add(CT_LABEL[m]); });
  return set.size ? [...set].sort().join(' + ') : ((codes || []).length ? 'Không xác định' : '');
}
async function kvDoc(k) { try { const r = await L._.db().q('SELECT v FROM kv WHERE k=$1', [k]); return r.length ? (JSON.parse(r[0].v) || {}) : {}; } catch (e) { return {}; } }
async function ctmtGop() {
  const LS = require('./ctmt_list.json'), M0 = JSON.parse(JSON.stringify(require('./ctmt_map.json')));
  const up = await kvDoc('dmup:ct'), tay = await kvDoc('dmct:tay');
  const dan = (o) => {   // giai đoạn + nhãn chương trình (GNBV/NTM/DTTS) suy từ mã
    const gs = new Set(); o.c.forEach((c) => { const g = CT_GD.find((k) => LS[k + '|' + c]); if (g) gs.add(g); }); o.g = [...gs];
    const nh = new Set(); o.c.forEach((c) => { let e = ctG(LS, o.g[0] || CT_GD[0], c), n = 0; while (e && e.c && n++ < 4) e = ctG(LS, o.g[0] || CT_GD[0], e.c); const k = e && Object.keys(LS).find((q) => LS[q] === e); if (k && CT_NHAN[k.split('|')[1]]) nh.add(CT_NHAN[k.split('|')[1]]); });
    o.n = [...nh].sort().join('+');
  };
  Object.keys(up).forEach((m) => { const o = M0[m] = M0[m] || { c: [], g: [], n: '' }; o.c = [...new Set(o.c.concat(up[m]))].sort(); dan(o); });
  Object.keys(tay).forEach((m) => { const o = M0[m] = M0[m] || { c: [], g: [], n: '' }; o.c = [...new Set(tay[m])].sort(); dan(o); });   // nhập tay thay hẳn mã từ B501
  const khac = await kvDoc('dmct:khac');   // {mã DA: {c:[mã CTMT không thuộc CTMT QG], t:'tên CTMT do cán bộ nhập'}} (bản cũ: chuỗi mã)
  const hopLe = (o, c) => !!ctG(LS, (o.g || [])[0] || CT_GD[0], c);
  Object.keys(khac).forEach((m) => { let k = khac[m]; if (typeof k === 'string') k = { c: k.split(/[;,\s]+/).filter(Boolean), t: '' }; const o = M0[m] = M0[m] || { c: [], g: [], n: '' }; o.c = tay[m] ? [...new Set(tay[m])].sort() : o.c.filter((c) => CT_GD.some((g) => LS[g + '|' + c])); dan(o); o.k = k.c || []; o.kt = k.t || ''; });
  Object.keys(M0).forEach((m) => { const o = M0[m]; if (!o.k) { o.k = []; o.kt = ''; } const qg = o.c.filter((c) => hopLe(o, c) && laQg(c)); o.k = [...new Set(o.k.concat(o.c.filter((c) => !qg.includes(c))))]; o.c = qg; o.x = o.kt ? [] : o.k; });   // mã không thuộc CTMT QG (không ra nhãn NTM/GNBV/DTTS…) = mã CTMT, phải điền tên   // x = mã CTMT chưa xác định → vào nhóm bắt buộc hoàn thiện
  return M0;
}
// Tra mã CTMT (nhập mã nhiệm vụ/dự án như 1102 → ra cả tiểu chương trình 0102 và chương trình 0100, kèm tên gọi)
const CAP = { ctmt: 'Chương trình mục tiêu', tieu: 'Tiểu chương trình / dự án thành phần', nv: 'Nhiệm vụ, dự án' };
function ctmtTra(text) {
  const LS = require('./ctmt_list.json'), out = [], loi = [], seen = new Set();
  String(text || '').split(/[;,\s]+/).filter(Boolean).forEach((raw) => {
    let c = raw.replace(/\D/g, ''); if (c.length === 5) c = c.slice(1); if (c.length !== 4) { loi.push(raw); return; }
    if (seen.has(c)) return; seen.add(c);
    const g = CT_GD.find((k) => LS[k + '|' + c]); if (!g) { loi.push(c); return; }
    const chuoi = []; let e = LS[g + '|' + c], m = c, n = 0;
    while (e && n++ < 5) { chuoi.unshift({ ma: m, ten: e.t, cap: CAP[e.p] || '', p: e.p }); m = e.c; e = e.c ? ctG(LS, g, e.c) : null; }
    out.push({ ma: c, gd: g, chuoi, nhan: nhanMa([c]), qg: laQg(c), tenMuc: (chuoi[chuoi.length - 1] || {}).ten || '' });
  });
  return { rows: out, loi };
}
async function dmCtmtTra(token, text) { await pv(token); return ctmtTra(text); }
async function dmCtmtLuu(token, ma, text, tenKhac) {
  const p = await pv(token); ma = s(ma); if (!ma) throw E('Thiếu mã dự án.');
  const r = ctmtTra(text);
  if (p.kbnn) { const b = (await banDo()).find((x) => x[0] === ma); if (!b || (b[4] || '') !== p.kbnn) throw E('Dự án không thuộc phòng giao dịch của bạn.'); }
  const qgR = r.rows.filter((x) => laQg(x.ma)), khR = r.rows.filter((x) => !laQg(x.ma)).map((x) => x.ma), loi = khR.concat(r.loi);
  const tay = await kvDoc('dmct:tay'); if (qgR.length || loi.length) tay[ma] = qgR.map((x) => x.ma); else delete tay[ma];
  await L._.db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', ['dmct:tay', JSON.stringify(tay)]);
  {
    const kh = await kvDoc('dmct:khac'), cu = kh[ma] && typeof kh[ma] === 'object' ? kh[ma] : {};
    if (loi.length) kh[ma] = { c: loi, t: tenKhac !== undefined ? s(tenKhac).replace(/\s+/g, ' ').substring(0, 200) : ((cu.c || []).join(';') === loi.join(';') ? (cu.t || '') : '') }; else delete kh[ma];
    await L._.db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', ['dmct:khac', JSON.stringify(kh)]);
  }
  _ctmtC = null; _cbM.v = null; return { ok: 1, so: r.rows.length, khac: loi.length };
}
// ---- Xuất Excel danh sách dự án cần hoàn thiện (chỉ để xem) ----
const HT_NGAN = { 'Tên B501 khác TT85': 'Tên B501 ≠ TT85', 'Thiếu tên dự án': 'Thiếu tên', 'Thiếu KBNN giao dịch': 'Thiếu phòng GD', 'KBNN không chuẩn': 'Phòng GD không chuẩn', 'CĐT không có trong danh mục chuẩn': 'Chủ đầu tư không có trong Danh mục chủ đầu tư', 'Phòng chưa có dòng chủ đầu tư này trong biểu': 'Chưa có dòng trong biểu', 'Chủ đầu tư chưa có dòng nào trong biểu': 'Chưa có dòng trong biểu' };
const HT_HD = ['STT', 'Mã dự án', 'Tên dự án', 'Phòng giao dịch', 'Tình trạng', 'Chủ đầu tư lớn', 'Chủ đầu tư trực thuộc', 'Mã CTMT', 'Cán bộ chuyên quản'];
async function dmHtXuat(token, tinhTrang) {
  const p = await pv(token), cb = await dmCanhBao(token), CM = await ctmtMap(), tt = s(tinhTrang), CQ = new Map((await cbqDoc()).map((x) => [x.ma, x]));
  const tts = tt ? tt.split('|') : [], ds = cb.rows.filter((x) => tts.length ? x.loai.some((l) => tts.includes(HT_NGAN[l] || l)) : x.loai.some((l) => l !== 'Bỏ qua trực thuộc' && l !== 'Đã phân công cán bộ'));
  const rows = [[{ v: 'DANH SÁCH DỰ ÁN CẦN HOÀN THIỆN' + (p.kbnn ? ' – ' + p.kbnn.toUpperCase() : '') + (tt ? ' – ' + tt.split('|').join(', ') : ''), s: 6 }],
    [], HT_HD.map((v) => ({ v, s: 2 }))];
  ds.forEach((x, i) => rows.push([i + 1, x.ma_da, x.ten_da, x.kbnn, [...new Set(x.loai.map((l) => HT_NGAN[l] || l))].join('; '), x.cdt2 || x.cdt || '', (x.cdt2 && x.cdt && x.cdt !== x.cdt2) ? x.cdt : '', [(CM.get(x.ma_da) || {}).ma, (CM.get(x.ma_da) || {}).k].filter(Boolean).join('; '), (CQ.get(x.cq) ? CQ.get(x.cq).ten + ' (' + x.cq + ')' : '')].map((v, j) => ({ v, s: j === 0 ? 4 : 3 }))));
  const buf = XL.write({ name: 'Hoan thien', cols: [6, 13, 60, 22, 34, 40, 40, 18, 24], rows, merges: ['A1:I1'], landscape: true });
  return { name: 'Hoan_thien_du_an' + (tt ? '_loc' : '') + '.xlsx', b64: buf.toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', so: ds.length };
}
async function ctmtRows() {
  const L = require('./ctmt_list.json'), M0 = await ctmtGop(), out = [];
  const tenCha = (g, c) => { const e = ctG(L, g, c); if (!e) return ''; if (e.p === 'ctmt') return e.t; const f = ctG(L, g, e.c); return f ? (f.p === 'ctmt' ? f.t : (ctG(L, g, f.c) || {}).t || f.t) : ''; };
  Object.keys(M0).forEach((m) => { const o = M0[m], g = (o.g[0] || ''); out.push({ m, c: o.c.join('; '), k: (o.k || []).join('; '), kt: o.kt || '', t: o.c.map((c) => (ctG(L, g, c) || {}).t || '').join(' | '), h: [...new Set(o.c.map((c) => tenCha(g, c)))].filter(Boolean).join(' | '), g: o.g.join('+'), n: o.n, l: nhanMa(o.c) }); });
  return out;
}
async function dmCtmtDongBo(token, ghi) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được gắn mã CTMT hàng loạt.');
  const r = await rpc('cv_dm_ctmt_dong_bo', { p_rows: await ctmtRows(), p_ghi: !!ghi, p_who: p.ten + ' (gắn mã CTMT theo B501)' });
  _ctmtC = null; return r;
}
let _ctmtC = null, _ctmtT = 0;
async function ctmtMap() {
  if (_ctmtC && Date.now() - _ctmtT < 60000) return _ctmtC;
  // Nền: mã CTMT lấy trực tiếp từ các file B501 đã tải (ctmt_map.json + kv dmup:ct), không cần bấm "Gắn mã CTMT"; bảng cv_ctmt_da (nếu đã gắn) ghi đè
  const m = new Map(); try { (await ctmtRows()).forEach((x) => m.set(x.m, { ma: x.c, ten: x.t, gd: x.g, cha: x.h, nhan: x.l, k: x.k, kt: x.kt })); } catch (e) { /* bỏ qua */ }
  let r = []; try { const z = await rpc('cv_ctmt_ds', {}); r = Array.isArray(z) ? z : []; } catch (e) { /* chưa gọi được CSDL */ }
  r.forEach((x) => { if (!m.has(x[0])) m.set(x[0], { ma: x[1], ten: x[2], gd: x[3], cha: x[4], nhan: nhanMa(String(x[1] || '').split(/[;\s]+/).filter(Boolean)) }); });
  _ctmtC = m; _ctmtT = Date.now(); return m;
}
let _cbM = { k: '', t: 0, v: null };
let _cbP = null;
async function canhBaoMa(token, kb) {
  const p = await pv(token), key = p.kbnn || kb || '*';
  if (_cbM.v && _cbM.k === key && Date.now() - _cbM.t < 120000) return _cbM.v;
  if (_cbP && _cbP.k === key && Date.now() - _cbP.t < 30000) return _cbP.p;   // các lời gọi cùng lúc dùng chung một lần tính
  const pr = (async () => { const v = new Set(((await dmCanhBao(token, kb)).rows || []).filter((x) => x.loai.some((l) => l !== 'Bỏ qua trực thuộc' && l !== 'Đã phân công cán bộ')).map((x) => x.ma_da)); _cbM = { k: key, t: Date.now(), v }; return v; })();
  _cbP = { k: key, t: Date.now(), p: pr }; try { return await pr; } finally { if (_cbP && _cbP.p === pr) _cbP = null; }
}
async function dmDs(token, loc, trang) {
  await DOI.nap(); const CM = await ctmtMap(), ctm = (x) => { const c = CM.get(x.ma_da); if (c && c.k) { x.ctK = c.k; x.ctKt = c.kt || ''; } return c ? Object.assign(x, { ctMa: c.ma, ctTen: c.ten, ctNhan: c.nhan || '' }) : x; };
  const p = await pv(token), { kbnn, o } = locChuan(loc, p), tr = Math.max(0, parseInt(trang, 10) || 0);
  if (loc && loc.sach) {   // tra cứu: không hiện dự án đang bị cảnh báo cần hoàn thiện
    const ex = await canhBaoMa(token, kbnn), r0 = await goiDs(kbnn, o, 0, 20000);
    let tat = (r0.rows || []).map(HANG).filter((x) => !ex.has(x.ma_da)).filter((x) => { const c = CM.get(x.ma_da); return !(c && c.k && !c.kt); });   // mã CTMT không thuộc QG phải có tên mới vào danh mục
    const cbm = (await kvDoc('dm:cbcq')).m || {}, cbn = new Map((await cbqDoc()).map((c) => [c.ma, c.ten + ' (' + c.ma + ')']));
    if (loc.cb === '__none') tat = tat.filter((x) => !cbm[x.ma_da]); else if (loc.cb) tat = tat.filter((x) => cbm[x.ma_da] === s(loc.cb));   // lọc theo cán bộ chuyên quản
    const bq0 = (await kvDoc('dm:ttbq')).m || {}, thieuTt = (x) => thieuTtXa(x) && !bq0[x.ma_da], soThieuTt = tat.filter(thieuTt).length;   // nhắc việc: dự án khối xã chưa có trực thuộc
    if (loc.ttThieu) tat = tat.filter(thieuTt);
    const qg = (x) => !!(CM.get(x.ma_da) || {}).ma, kk = (x) => !!(CM.get(x.ma_da) || {}).k, soQg = tat.filter(qg).length, soKhac = tat.filter((x) => !qg(x) && kk(x)).length, soCo = soQg + soKhac, soKhong = tat.length - soCo;
    if (loc.ctf === 'qg') tat = tat.filter(qg); else if (loc.ctf === 'khac') tat = tat.filter((x) => !qg(x) && kk(x)); else if (loc.ctf === 'co') tat = tat.filter((x) => qg(x) || kk(x)); else if (loc.ctf === 'khong') tat = tat.filter((x) => !qg(x) && !kk(x));
    if (loc.chiMa) { const L = new Map(); tat.forEach((x) => { const l = x.cdt2 || x.cdt || ''; L.set(l, (L.get(l) || 0) + 1); }); return { mas: tat.map((x) => x.ma_da), lons: [...L].map(([lon, n]) => ({ lon, n })) }; }   // gán trực thuộc hàng loạt: trả toàn bộ mã đang lọc
    return { kpi: r0.kpi, soCo, soQg, soKhac, soKhong, soThieuTt, tong: tat.length, trang: tr, per: PER, rows: tat.slice(tr * PER, tr * PER + PER).map((x) => { const t = haiTen(x.ma_da); return ctm(Object.assign(t ? Object.assign(x, { tenB: t[0], tenT: t[1] }) : x, { cb: cbn.get(cbm[x.ma_da]) || '' })); }) };
  }
  const r = await goiDs(kbnn, o, tr, PER);
  return { kpi: r.kpi, tong: r.tong, trang: tr, per: PER, rows: (r.rows || []).map(HANG).map((x) => { const t = haiTen(x.ma_da); return ctm(t ? Object.assign(x, { tenB: t[0], tenT: t[1] }) : x); }) };
}
function kiemRec(rec, cho, MAU) {
  const o = {};
  for (const k of ['ten_da', 'cdt', 'cdt2', 'kbnn', 'dac_thu', 'ctmt', 'ctmt_2630']) if (rec && Object.prototype.hasOwnProperty.call(rec, k) && (cho || []).includes(k)) o[k] = s(rec[k]);
  for (const k of ['cdt', 'cdt2']) if (o[k]) {
    const t = (MAU || MAU0).get(chuan(o[k])); if (!t) throw E('"' + o[k] + '" chưa có trên mẫu báo cáo. Hãy chọn tên chủ đầu tư trong danh sách gợi ý.');
    o[k] = t;
  }
  if (o.dac_thu && !TINH_CHAT.includes(o.dac_thu) && !CU.has(o.dac_thu)) throw E('Tính chất dự án chỉ chọn: ' + TINH_CHAT.join(', ') + '.');
  if (o.ctmt && !o.ctmt.split('+').every((x) => CTMT.includes(x.trim()))) throw E('Chương trình mục tiêu chỉ chọn: ' + CTMT.join(', ') + '.');
  if (o.ten_da) o.ten_da = chuanTen(o.ten_da);
  if (o.ten_da && o.ten_da.length > 500) throw E('Tên dự án quá dài.');
  return o;
}
const CAC_COT = ['ten_da', 'cdt', 'cdt2', 'kbnn', 'dac_thu', 'ctmt'];
async function dmSua(token, ma, rec) {
  _cbM.v = null;
  await DOI.nap();
  const p = await pv(token); ma = s(ma); if (!ma) throw E('Thiếu mã dự án.');
  const o = kiemRec(rec, CAC_COT, (await ctInfo()).mau); if (!Object.keys(o).length) throw E('Không có gì để lưu.');
  if (p.kbnn) { delete o.ten_da; delete o.kbnn; }   // tên dự án, mã dự án, phòng giao dịch: chỉ Chuyên viên THBC được sửa
  // Tên dự án chỉ Chuyên viên THBC được sửa (PGD đã bị bỏ ten_da ở trên): chọn tên B501 / TT85, hoặc nhập tên khác khi cả hai đều chưa đúng
  // Phòng giao dịch không tự sửa chủ đầu tư trực thuộc (cdt) – phải đề xuất, chuyên viên THBC duyệt
  if (p.kbnn && o.cdt && !(o.cdt2 && o.cdt2 === o.cdt)) delete o.cdt;
  if (!Object.keys(o).length) throw E('Phòng giao dịch chỉ đề xuất chủ đầu tư trực thuộc, chưa lưu trực tiếp.');
  // Chuyên viên THBC đổi phòng giao dịch của dự án đã có phòng: dự án quay về trạng thái ban đầu ở phòng mới (chưa phân công chuyên quản, cần hoàn thiện lại thông tin)
  let doi = false;
  if (!p.kbnn && o.kbnn) {
    const bd = await banDo(), cu = Array.isArray(bd) ? bd.find((x) => x[0] === ma) : null;
    if (cu && s(cu[4]) && s(cu[4]) !== s(o.kbnn)) {
      doi = true;
      const lon = s(o.cdt2 || cu[3] || cu[2]); if (XA_RE.test(lon)) { o.cdt2 = lon; o.cdt = lon; }   // khối xã, phường: xóa chủ đầu tư trực thuộc để phòng mới khai lại
    }
  }
  await rpc('cv_dm_sua', { p_ma: ma, p_rec: o, p_who: p.ten + ' (CV1953)', p_gh: p.kbnn });
  if (doi) {
    for (const k of ['dm:cbcq', 'dm:ttbq', 'dm:htxn']) { const d = (await kvDoc(k)).m || {}; if (d[ma] !== undefined) { delete d[ma]; await kvGhi(k, { m: d }); } }
    _cbM.v = null;
  }
  return { ok: 1, doiPgd: doi };
}
async function dmThem(token, ma, rec) {
  _cbM.v = null;
  const p = await pv(token); ma = s(ma); if (!ma) throw E('Chưa nhập mã dự án.');
  if (!/^[0-9A-Za-z._-]{3,30}$/.test(ma)) throw E('Mã dự án không hợp lệ.');
  const o = kiemRec(rec, CAC_COT, (await ctInfo()).mau);
  if (!o.cdt || !o.cdt2) throw E('Phải chọn chủ đầu tư lớn.');
  if (p.kbnn) o.kbnn = p.kbnn; else if (!o.kbnn) throw E('Chưa chọn phòng giao dịch (KBNN giao dịch).');
  const tt = p.kbnn && o.cdt !== o.cdt2 ? o.cdt : '';
  if (p.kbnn) o.cdt = o.cdt2;
  await rpc('cv_dm_them', { p_ma: ma, p_rec: o, p_who: p.ten + ' (CV1953)', p_gh: p.kbnn });
  if (tt) { await rpc('cv_dm_dx_gui', { p_ma: ma, p_tt: tt, p_who: p.ten + ' (CV1953)', p_gh: p.kbnn }); try { await dongBoDx(); } catch (e) { /* bỏ qua */ } }
  return { ok: 1, deXuat: tt ? 1 : 0 };
}
async function dmHangLoat(token, dsMa, cot, val) {
  const p = await pv(token);
  if (!COT[cot]) throw E('Cột không hợp lệ.');
  if (val && !(cot === 'dac_thu' ? TINH_CHAT : CTMT).includes(s(val))) throw E('Giá trị không nằm trong danh sách lựa chọn.');
  const mas = [...new Set(String(dsMa || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean))];
  if (!mas.length) throw E('Chưa nhập mã dự án.');
  if (mas.length > 2000) throw E('Tối đa 2000 mã mỗi lần.');
  const r = await rpc('cv_dm_hangloat', { p_mas: mas, p_f: cot, p_val: s(val), p_who: p.ten + ' (CV1953)', p_gh: p.kbnn });
  return { so: r.so, tong: mas.length };
}
// Cập nhật tên dự án theo file "So sánh tên DA B501 – TT85": chỉ đổi tên khi độ giống >= 60% (cột "Xử lý tên" = "Đã thay…"),
// thêm dự án chưa có trong danh mục (chưa có chủ đầu tư). Các dự án độ giống thấp được giữ nguyên để rà soát.
async function dmTenFile(token, tenFile, b64, ghi) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được cập nhật tên dự án hàng loạt.');
  const { docXlsx } = require('./xlsxread'), nf = (x) => String(x == null ? '' : x).normalize('NFC').trim(), buf = Buffer.from(String(b64 || ''), 'base64');
  const doc = (re) => { try { return docXlsx(buf, re); } catch (e) { throw E(e.message || 'Không đọc được file Excel.'); } };
  const a = doc(/So s[aá]nh t[eê]n/i), b = doc(/B5 c[oó]/i);
  const tim = (rows, tieuDe) => { const h = rows.findIndex((r) => (r || []).some((x) => nf(x) === tieuDe)); return h; };
  const ha = tim(a, 'Mã dự án'), hb = tim(b, 'Mã dự án');
  if (ha < 0 || hb < 0) throw E('File không đúng mẫu "So sánh tên DA B501 – TT85" (cần sheet "So sánh tên B5-TT85" và "B5 có - TT85 không").');
  const ca = (re) => a[ha].findIndex((x) => re.test(nf(x))), cb = (re) => b[hb].findIndex((x) => re.test(nf(x)));
  const cMa = ca(/^Mã dự án/), cTen = ca(/^Tên trong B501/), cGiong = ca(/^Độ giống/), cXl = ca(/^Xử lý tên/);
  const bMa = cb(/^Mã dự án/), bTen = cb(/^Tên dự án \(B501\)/), bCdt = cb(/^Chủ đầu tư lớn/);
  if ([cMa, cTen, cGiong, cXl, bMa, bTen, bCdt].some((x) => x < 0)) throw E('Thiếu cột trong file (Mã dự án, Tên trong B501, Độ giống, Xử lý tên…).');
  const ren = [], giu = []; let khop = 0;
  for (const r of a.slice(ha + 1)) {
    const ma = nf(r[cMa]); if (!ma) continue; const gi = Number(String(r[cGiong]).replace(',', '.')), xl = nf(r[cXl]);
    if (/^Đã thay/i.test(xl) && gi >= 0.6 && nf(r[cTen])) ren.push({ m: ma, t: nf(r[cTen]) });
    else if (/^Giữ/i.test(xl)) giu.push(ma); else khop++;
  }
  const add = []; for (const r of b.slice(hb + 1)) { const ma = nf(r[bMa]); if (ma && /^Chưa có trong Danh mục/i.test(nf(r[bCdt])) && nf(r[bTen])) add.push({ m: ma, t: nf(r[bTen]) }); }
  const kq = { soDoiTen: ren.length, soThem: add.length, soGiu: giu.length, soKhop: khop };
  if (!ghi) return kq;
  const r = await rpc('cv_dm_cap_nhat_ten', { p_ren: ren, p_add: add, p_who: p.ten + ' (cập nhật theo file B501)' });
  return Object.assign(kq, { daDoi: r.doi, daThem: r.them });
}
// Áp dụng danh sách đã chốt (lib/b501_ten.json, lập từ file so sánh B501 – TT85): đổi tên khi độ giống >= 60%, thêm dự án chưa có trong danh mục
async function dmTenCoSan(token, ghi) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được cập nhật tên dự án hàng loạt.');
  const d = require('./b501_ten.json'), kq = { soDoiTen: d.ren.length, soThem: d.add.length, soGiu: d.giu, soKhop: d.khop };
  if (!ghi) return kq;
  const r = await rpc('cv_dm_cap_nhat_ten', { p_ren: d.ren, p_add: d.add, p_who: p.ten + ' (cập nhật tên theo B501)' });
  return Object.assign(kq, { daDoi: r.doi, daThem: r.them });
}
// Đồng bộ danh mục theo B501 + TT85 (lib/dm_moi.json): giữ dự án có số liệu, tên theo B501, phòng GD theo mã kho bạc. ghi=false chỉ đếm.
async function dmDongBo(token, ghi) {
  _cbM.v = null;
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được cập nhật danh mục hàng loạt.');
  const r = await rpc('cv_dm_dong_bo', { p_rows: require('./dm_moi.json'), p_ghi: !!ghi, p_who: p.ten + ' (đồng bộ danh mục theo B501/TT85)' });
  _ct = null; return r;
}
async function dmCanHT(token) {
  const p = await pv(token);
  const ds = await rpc('cv_dm_can_ht', { p_ten_mau: (await ctInfo()).ten, p_kbnn: p.kbnn });
  return ds || [];
}
const catTt = async (lon, tt) => { const r = ((await rpc('cv_dm_cdt_ds', {}) || {}).rows); return (Array.isArray(r) ? r : []).find((x) => x[3] && chuan(x[2]) === chuan(lon) && chuan(x[3]) === chuan(tt)); };
async function dmDeXuat(token, ma, tt) {
  const p = await pv(token); ma = s(ma); tt = s(tt);
  if (!ma) throw E('Thiếu mã dự án.');
  if (!p.kbnn) throw E('Phòng NV2 sửa trực tiếp, không cần đề xuất.');
  if (tt) { const m = (await ctInfo()).mau.get(chuan(tt)); if (!m) throw E('"' + tt + '" chưa có trên mẫu báo cáo. Hãy chọn tên chủ đầu tư trong danh sách.'); tt = m; }
  if (tt) {   // đơn vị trực thuộc đã có trong Danh mục chủ đầu tư dưới chủ đầu tư lớn của dự án: phòng giao dịch tự gán, không cần đề xuất
    const bd0 = await banDo(), b = Array.isArray(bd0) ? bd0.find((x) => x[0] === ma) : null, lon = b ? (b[3] || b[2] || '') : '';
    const cat = b && (b[4] || '') === p.kbnn ? await catTt(lon, tt) : null;
    if (cat) { await rpc('cv_dm_sua', { p_ma: ma, p_rec: { cdt2: cat[2], cdt: cat[3] }, p_who: p.ten + ' (CV1953)', p_gh: p.kbnn }); _cbM.v = null; return { ok: 1, truc: 1 }; }
  }
  const r = await rpc('cv_dm_dx_gui', { p_ma: ma, p_tt: tt, p_who: p.ten + ' (CV1953)', p_gh: p.kbnn });
  try { await dongBoDx(); } catch (e) { /* không chặn việc gửi đề xuất */ }
  return r;
}
// Khóa so sánh tên chủ đầu tư lớn: bỏ tiền tố UBND / xã / phường / thị trấn (Cao Bồ = Xã Cao Bồ = UBND xã Cao Bồ)
const khoaLon = (x) => khoaTen(x).replace(/^(ubnd|hđnd và ubnd)\s+/, '').replace(/^(xã|phường|thị trấn)\s+/, '');
// Khóa so sánh tên chủ đầu tư: bỏ khác biệt viết hoa, "&" = "và", "VP" = "Văn phòng", dấu câu, khoảng trắng
const khoaTen = (x) => String(x || '').toLowerCase().replace(/&/g, ' và ').replace(/\bvp\b/g, ' văn phòng ').replace(/[.,;:()\-–/]/g, ' ').replace(/\s+/g, ' ').trim();
// Đề xuất chủ đầu tư trực thuộc đang chờ duyệt: tự đổi đúng từng ký tự theo tên chuẩn đã có trong Danh mục chủ đầu tư (tên cũ nhất trong các cách viết giống nhau)
async function dongBoDx() {
  const ld = await rpc('cv_dm_dx_ds', { p_kbnn: null }); if (!Array.isArray(ld)) return 0;
  let cho = ld.filter((x) => x[8] === 'cho' && x[4]); if (!cho.length) return 0;
  const dm = ((await rpc('cv_dm_cdt_ds', {}) || {}).rows || []).filter((x) => x[3]).map((x) => ({ id: x[0], lon: x[2], tt: x[3] }));
  const idx = new Map(); dm.slice().sort((a, b) => a.id - b.id).forEach((x) => { const k = khoaTen(x.lon) + '|' + khoaTen(x.tt); if (!idx.has(k)) idx.set(k, x.tt); });
  const co = new Set(dm.map((x) => x.lon + '|' + x.tt)); let tu = 0;
  for (const x of cho) {
    let tt = x[4]; const t = idx.get(khoaTen(x[2]) + '|' + khoaTen(x[4]));
    if (t && t !== tt) { await rpc('cv_dm_dx_doi_tt', { p_ma: x[0], p_tt: t }); tt = t; }
    // Chủ đầu tư trực thuộc đã có trong Danh mục chủ đầu tư (đã được Chuyên viên THBC duyệt): tự duyệt đề xuất của dự án
    if (co.has(x[2] + '|' + tt)) { await rpc('cv_dm_dx_duyet', { p_ma: x[0], p_ok: true, p_who: 'Hệ thống (tự duyệt – chủ đầu tư trực thuộc đã có trong danh mục)', p_ly_do: '' }); tu++; }
  }
  if (tu) _cbM.v = null;
  return tu;
}
async function dmDxDs(token) {
  const p = await pv(token);
  if (!p.kbnn) { try { await dongBoDx(); } catch (e) { /* không chặn việc xem danh sách */ } }
  const r = await rpc('cv_dm_dx_ds', { p_kbnn: p.kbnn }) || [];
  return { duyet: !p.kbnn, rows: r.map((x) => ({ ma_da: x[0], ten_da: x[1] || '', cdt2: x[2] || '', cdt: x[3] || '', tt: x[4] || '', nguoi: x[5] || '', kbnn: x[6] || '', luc: x[7] || '', tt_: x[8], ly_do: x[9] || '' })) };
}
async function dmDxDuyet(token, ma, ok, lyDo) {
  const p = await pv(token);
  if (p.kbnn) throw E('Chỉ Phòng NV2 mới duyệt được chủ đầu tư trực thuộc.');
  ma = s(ma);
  const ld = ok ? await rpc('cv_dm_dx_ds', { p_kbnn: null }) : null, dx = Array.isArray(ld) ? ld.find((x) => x[0] === ma) : null;
  const r = await rpc('cv_dm_dx_duyet', { p_ma: ma, p_ok: !!ok, p_who: p.ten + ' (CV1953)', p_ly_do: s(lyDo) });
  _cbM.v = null;
  if (ok && dx && dx[4] && dx[2]) {   // duyệt xong: cặp CĐT lớn › trực thuộc chưa có trong Danh mục chủ đầu tư thì tự thêm
    const k = (x) => chuan(x || ''), d = await cdtDs(token);
    if (!d.rows.some((x) => k(x.lon) === k(dx[2]) && k(x.tt) === k(dx[4]))) {
      const l = d.rows.find((x) => k(x.lon) === k(dx[2]));
      await cdtLuu(token, null, { khoi: l ? l.khoi : 'Khối tỉnh', cdt_lon: dx[2], cdt_tt: dx[4], ghi_chu: '' });
    }
  }
  return r;
}
async function dmCanhBao(token, kb, pvSan) {
  const p0 = pvSan || await pv(token), p = (kb && !p0.kbnn) ? Object.assign({}, p0, { kbnn: kb }) : p0;   // kb: chuyên viên THBC xem riêng một phòng
  let _bd; const BDm = () => _bd || (_bd = banDo());   // bản đồ dự án chỉ tải 1 lần cho mỗi lần tính cảnh báo (trước đây tải 4 lần)
  const r = await rpc('cv_dm_canh_bao', { p_kbnn: p.kbnn }) || {};
  const rows = (r.rows || []).map((x) => ({ ma_da: x[0], ten_da: x[1] || '', cdt: x[2] || '', cdt2: x[3] || '', kbnn: x[4] || '', loai: x[5] || [], ly_do: x[6] || '' }));
  const nhom = Object.assign({}, r.nhom || {}); let tong = r.tong || 0;
  // Cảnh báo "chưa có dòng trong biểu" do CSDL tính theo khung cũ: bỏ nếu khung biểu (đã tự thêm chủ đầu tư/phòng mới) nay đã có dòng
  try {
    await require('./dmdyn').nap(); lapDong();
    const L1 = 'Phòng chưa có dòng chủ đầu tư này trong biểu', L2 = 'Chủ đầu tư chưa có dòng nào trong biểu';
    for (let i = rows.length - 1; i >= 0; i--) {
      const x = rows[i], k = BT.chuan(x.cdt || x.cdt2 || '');
      x.loai = x.loai.filter((l) => !((l === L1 && DONG_BIEU.has(k + '|' + pgdChuan(x.kbnn))) || (l === L2 && CO_DONG.has(k))));
      if (!x.loai.length) rows.splice(i, 1);
    }
    Object.keys(nhom).forEach((k) => { nhom[k] = 0; }); rows.forEach((x) => x.loai.forEach((l) => { nhom[l] = (nhom[l] || 0) + 1; }));
    Object.keys(nhom).forEach((k) => { if (!nhom[k]) delete nhom[k]; });
  } catch (e) { /* giữ nguyên cảnh báo gốc nếu lỗi */ }
  tong = rows.length;
  // Cảnh báo đối chiếu B501 / TT85 (theo file so sánh lib/so_sanh_b501_tt85.json)
  try {
    const SS = await DOI.nap(), KHAC = { 'Khác nội dung tên': 1, 'Tên một bên ngắn hơn (thiếu phần đuôi)': 1 }, idx = new Map(rows.map((x) => [x.ma_da, x])), HX = await htDoc();
    const them = (b, nhan, ly) => {
      if (HX[b[0]] && nhan !== 'CTMT chưa xác định') return;   // đã hoàn thiện ở màn hình Hoàn thiện (chọn tên / xác nhận theo dõi)
      let e = idx.get(b[0]); if (!e) { e = { ma_da: b[0], ten_da: b[1] || '', cdt: b[2] || '', cdt2: b[3] || '', kbnn: b[4] || '', loai: [], ly_do: '' }; idx.set(b[0], e); rows.push(e); tong++; }
      e.loai.push(nhan); e.ly_do = (e.ly_do ? e.ly_do + '; ' : '') + ly; nhom[nhan] = (nhom[nhan] || 0) + 1;
    };
    (await BDm()).forEach((b) => {
      if (p.kbnn && (b[4] || '') !== p.kbnn) return;
      const o = SS[b[0]];
      if (!o) return them(b, 'Không có ở B501 và TT85', 'Mã dự án không có trong file B501 và TT85');
      if (o.s === 'B') return them(b, 'Có ở B501, không có ở TT85', o.n ? 'B501 có số liệu, TT85 không có mã này' : 'B501 toàn số 0, TT85 không có mã này');
      if (o.s === 'T') return them(b, 'Có ở TT85, không có ở B501', 'TT85: ' + (o.t || '') + (o.ph ? ' (phần ' + o.ph + ')' : ''));
      if (KHAC[o.x]) them(b, 'Tên B501 khác TT85', 'B501: ' + o.b + ' | TT85: ' + (o.t || '') + ' (giống ' + Math.round((o.g || 0) * 100) + '%)');
    });
    // Mã CTMT trên B501 không có trong mục lục ngân sách (TT 324/2016, TT 130/2025, TT 123/2026) – có thể hạch toán sai
    const M0 = await ctmtGop(), BD = new Map((await BDm()).map((b) => [b[0], b]));
    Object.keys(M0).forEach((m) => { const x = M0[m].x, b = BD.get(m); if (!x || !x.length || !b || (p.kbnn && (b[4] || '') !== p.kbnn)) return; them(b, 'CTMT chưa xác định', 'Mã CTMT ' + x.join(', ') + ' không thuộc CTMT QG – xác định là CTMT và điền tên CTMT (hoặc sửa thành mã CTMT QG đúng)'); });
  } catch (e) { /* bỏ qua cảnh báo bổ sung nếu lỗi */ }
  // Bổ sung thông tin: chưa có cán bộ chuyên quản; thiếu chủ đầu tư trực thuộc (chỉ khi chủ đầu tư lớn có đơn vị trực thuộc trong Danh mục; được bỏ qua nếu không có)
  const LBQ = 'Bỏ qua trực thuộc', LTC = 'Đề xuất chọn tên bị từ chối';
  try {
    const cq = (await kvDoc('dm:cbcq')).m || {}, bq = (await kvDoc('dm:ttbq')).m || {}, cbMa = new Set((await cbqDoc()).map((x) => x.ma)), ci = await ctInfo();
    const ttL = new Map(); Object.keys(ci.tt || {}).forEach((k) => { if ((ci.tt[k] || []).length) ttL.set(chuan(k), 1); });
    const idx = new Map(rows.map((x) => [x.ma_da, x])), them = (b, nhan, ly) => {
      let e = idx.get(b[0]); if (!e) { e = { ma_da: b[0], ten_da: b[1] || '', cdt: b[2] || '', cdt2: b[3] || '', kbnn: b[4] || '', loai: [], ly_do: '' }; idx.set(b[0], e); rows.push(e); }
      e.loai.push(nhan);
    };
    (await BDm()).forEach((b) => {
      if (p.kbnn && (b[4] || '') !== p.kbnn) return;
      if (!cq[b[0]] || !cbMa.has(cq[b[0]])) them(b, 'Chưa có cán bộ chuyên quản'); else them(b, 'Đã phân công cán bộ');
      const lon = b[3] || b[2] || '';
      if (lon && ttL.has(chuan(lon)) && !/^(Xã|Phường|Thị trấn) /.test(lon) && (!b[2] || b[2] === lon))   // khối xã/phường thiếu trực thuộc KHÔNG chặn: vẫn vào danh mục, chỉ đánh dấu "Thiếu – đề nghị bổ sung" khi tra cứu/xuất
         them(b, bq[b[0]] ? LBQ : 'Thiếu chủ đầu tư trực thuộc');
    });
    rows.forEach((x) => { x.cq = cbMa.has(cq[x.ma_da]) ? cq[x.ma_da] : ''; });
  } catch (e) { /* bỏ qua phần bổ sung nếu lỗi */ }
  // Phòng NV2 từ chối đề xuất đổi tên: dự án quay lại màn hình Hoàn thiện của phòng giao dịch để chọn lại tên (hết nhắc khi đã gửi đề xuất mới / giữ tên hiện tại)
  try {
    const tatCa = await tenDxDoc(), mp = new Map(); tatCa.forEach((x) => { const o = mp.get(x.ma); if (!o || x.luc > o.luc) mp.set(x.ma, x); }); [...mp.keys()].forEach((k) => { const x = mp.get(k); if (x.st !== 'tu_choi' || x.dd) mp.delete(k); });   // chỉ xét đề xuất mới nhất của từng dự án
    if (mp.size) {
      const idx = new Map(rows.map((x) => [x.ma_da, x])), moi = new Set((await tenDxDoc()).filter((x) => x.st === 'cho').map((x) => x.ma));
      (await BDm()).forEach((b) => {
        const x = mp.get(b[0]); if (!x || moi.has(b[0]) || (p.kbnn && (b[4] || '') !== p.kbnn)) return;
        let e = idx.get(b[0]); if (!e) { e = { ma_da: b[0], ten_da: b[1] || '', cdt: b[2] || '', cdt2: b[3] || '', kbnn: b[4] || '', loai: [], ly_do: '' }; idx.set(b[0], e); rows.push(e); }
        e.loai.push(LTC); e.ly_do = (e.ly_do ? e.ly_do + '; ' : '') + 'Phòng NV2 từ chối đề xuất chọn tên “' + x.ten_moi + '”' + (x.ly_tc ? ' – lý do: ' + x.ly_tc : '') + '. Chọn lại tên dự án hoặc giữ tên hiện tại';
      });
    }
  } catch (e) { /* bỏ qua nếu lỗi */ }
  try { const CM = await ctmtMap(), BD = new Map((await BDm()).map((b) => [b[0], b[6] || ''])); rows.forEach((x) => { const c = CM.get(x.ma_da); if (c) { x.ctMa = c.ma; x.ctTen = c.ten; x.ctNhan = c.nhan || ''; } if (c && c.k) { x.ctK = c.k; x.ctKt = c.kt || ''; } x.ctmt = BD.get(x.ma_da) || ''; }); } catch (e) { /* thiếu CTMT thì bỏ qua */ }
  Object.keys(nhom).forEach((k) => delete nhom[k]); rows.forEach((x) => x.loai.forEach((l) => { nhom[l] = (nhom[l] || 0) + 1; }));
  tong = rows.filter((x) => x.loai.some((l) => l !== LBQ && l !== 'Đã phân công cán bộ')).length;
  return { tong, nhom, rows };
}
// ---- Cán bộ chuyên quản: danh sách khai báo theo phòng (kv dm:cbql) và gán cho dự án (kv dm:cbcq: mã dự án -> mã nhân viên) ----
const CBQ_MA = /^[a-z][a-z0-9._-]{2,31}$/;
const kvGhi = (k, v) => { xoaDem(); return kvGhiGoc(k, v); };
const kvGhiGoc = (k, v) => L._.db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [k, JSON.stringify(v)]);
async function cbqDoc() { const r = await kvDoc('dm:cbql'); return Array.isArray(r.ds) ? r.ds : []; }
async function cbqDem() { const m = (await kvDoc('dm:cbcq')).m || {}, c = {}; Object.keys(m).forEach((k) => { c[m[k]] = (c[m[k]] || 0) + 1; }); return c; }
// ---- Hoàn thiện phòng giao dịch: dự án chưa có phòng giao dịch, mọi phòng đều thấy và gán được ----
const dsPgd = () => [...new Set(Object.values(MA_PGD))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
async function pgdThieuDs(token) {
  await pv(token);
  const rows = (await banDo()).filter((b) => !(b[4] || '').trim()).map((b) => ({ ma: b[0], ten: b[1] || '', cdt2: b[3] || '', cdt: b[2] || '' }));
  return { rows: rows.sort((a, b) => a.ma.localeCompare(b.ma)), pgd: dsPgd() };
}
async function pgdThieuGan(token, ma, kbnn) {
  const p = await pv(token); ma = s(ma); kbnn = s(kbnn);
  if (!ma) throw E('Thiếu mã dự án.');
  if (!dsPgd().includes(kbnn)) throw E('Phòng giao dịch không hợp lệ.');
  const b = (await banDo()).find((x) => x[0] === ma);
  if (!b) throw E('Không có mã dự án ' + ma + '.');
  if ((b[4] || '').trim()) throw E('Dự án ' + ma + ' đã có phòng giao dịch (' + b[4] + '), tải lại danh sách.');
  await rpc('cv_dm_sua', { p_ma: ma, p_rec: { kbnn }, p_who: p.ten + ' (CV1953 – hoàn thiện phòng GD)', p_gh: null });
  _cbM.v = null; return { ok: 1 };
}
async function cbqDs(token) {
  const p = await pv(token), ds = (await cbqDoc()).filter((x) => !p.kbnn || x.kbnn === p.kbnn), dem = await cbqDem();
  return { phong: p.kbnn || '', phongs: p.kbnn ? [] : [...new Set(Object.values(MA_PGD))], rows: ds.sort((a, b) => (a.kbnn || '').localeCompare(b.kbnn || '', 'vi') || (a.ten || '').localeCompare(b.ten || '', 'vi')).map((x) => Object.assign({}, x, { so: dem[x.ma] || 0 })) };
}
async function cbqLuu(token, rec) {
  const p = await pv(token); rec = rec || {}; const ten = s(rec.ten).replace(/\s+/g, ' '), ma = s(rec.ma).toLowerCase(), id = s(rec.id);
  if (ten.length < 2 || ten.length > 60) throw E('Nhập họ và tên cán bộ chuyên quản (2–60 ký tự).');
  if (!CBQ_MA.test(ma)) throw E('Mã nhân viên gồm chữ cái đầu, chữ thường hoặc số, 3–32 ký tự, ví dụ: hanhht04.');
  const kb = p.kbnn || s(rec.kbnn); if (!kb) throw E('Chọn phòng giao dịch của cán bộ.');
  const ds = await cbqDoc(), trung = ds.find((x) => x.ma === ma && x.id !== id); if (trung) throw E('Mã nhân viên "' + ma + '" đã có (' + trung.ten + ' – ' + trung.kbnn + ').');
  if (id) {
    const i = ds.findIndex((x) => x.id === id); if (i < 0) throw E('Không tìm thấy cán bộ.');
    const cu = ds[i]; if (p.kbnn && cu.kbnn !== p.kbnn) throw E('Cán bộ không thuộc phòng giao dịch của bạn.');
    if (cu.ma !== ma) { const d = (await kvDoc('dm:cbcq')).m || {}; let n = 0; Object.keys(d).forEach((k) => { if (d[k] === cu.ma) { d[k] = ma; n++; } }); if (n) await kvGhi('dm:cbcq', { m: d }); }
    ds[i] = Object.assign({}, cu, { ten, ma });
  } else ds.push({ id: Date.now() + '' + Math.floor(Math.random() * 1000), ten, ma, kbnn: kb, nguoi: p.ten, luc: Date.now() });
  await kvGhi('dm:cbql', { ds }); _cbM.v = null; return { ok: 1 };
}
async function cbqXoa(token, id) {
  const p = await pv(token), ds = await cbqDoc(), x = ds.find((y) => y.id === s(id)); if (!x) throw E('Không tìm thấy cán bộ.');
  if (p.kbnn && x.kbnn !== p.kbnn) throw E('Cán bộ không thuộc phòng giao dịch của bạn.');
  const n = (await cbqDem())[x.ma] || 0; if (n) throw E('Cán bộ đang được phân công cho ' + n + ' dự án – không xóa được.');
  await kvGhi('dm:cbql', { ds: ds.filter((y) => y.id !== x.id) }); _cbM.v = null; return { ok: 1 };
}
async function kiemDa(p, mas) {   // dự án có trong danh mục; phòng giao dịch chỉ thao tác dự án của phòng mình
  const BD = new Map((await banDo()).map((b) => [b[0], b]));
  mas.forEach((m) => { const b = BD.get(m); if (!b) throw E('Dự án ' + m + ' không có trong danh mục.'); if (p.kbnn && (b[4] || '') !== p.kbnn) throw E('Dự án ' + m + ' không thuộc phòng giao dịch của bạn.'); });
  return BD;
}
const dsMa = (mas) => { mas = (Array.isArray(mas) ? mas : [mas]).map(s).filter(Boolean); if (!mas.length) throw E('Thiếu mã dự án.'); if (mas.length > 500) throw E('Quá nhiều dự án một lần (tối đa 500).'); return mas; };
// Gán cán bộ chuyên quản (mã nhân viên) cho dự án; maNv rỗng = hủy phân công. Cán bộ phải thuộc đúng phòng giao dịch của dự án.
async function dmCbcqLuu(token, mas, maNv) {
  const p = await pv(token); maNv = s(maNv).toLowerCase(); mas = dsMa(mas);
  const BD = await kiemDa(p, mas);
  if (maNv) { const cb = (await cbqDoc()).find((x) => x.ma === maNv); if (!cb) throw E('Cán bộ "' + maNv + '" chưa có trong danh sách – khai báo ở mục Cán bộ chuyên quản.'); mas.forEach((m) => { const kb = BD.get(m)[4] || ''; if (kb !== cb.kbnn) throw E('Dự án ' + m + ' thuộc ' + kb + ', còn cán bộ ' + cb.ten + ' thuộc ' + cb.kbnn + '.'); }); }
  const m = (await kvDoc('dm:cbcq')).m || {}; mas.forEach((x) => { if (maNv) m[x] = maNv; else delete m[x]; });
  await kvGhi('dm:cbcq', { m }); _cbM.v = null; return { ok: 1, so: mas.length };
}
// Tiến độ danh mục (trang chủ): bao nhiêu dự án đã xong, chưa phân công, cần hoàn thiện
async function dmTienDo(token) {
  const p = await pv(token), cb = await dmCanhBao(token), rows = cb.rows || [];
  let tong = 0, bd = []; try { bd = await banDo(); tong = bd.filter((b) => !p.kbnn || (b[4] || '') === p.kbnn).length; } catch (e) { tong = 0; }
  const co = (x) => x.loai.filter((l) => l !== 'Đã phân công cán bộ' && l !== 'Bỏ qua trực thuộc');
  const chuaPc = rows.filter((x) => x.loai.includes('Chưa có cán bộ chuyên quản')).length;
  const canHt = rows.filter((x) => x.cq && co(x).length).length;
  const con = rows.filter((x) => co(x).length).length;
  // Nhắc việc: dự án khối xã/phường đã vào danh mục (đã hoàn thiện) nhưng còn thiếu chủ đầu tư trực thuộc – cùng tiêu chí với nút lọc "Thiếu trực thuộc" ở Tra cứu
  const thieuPgd = new Map(); let thieuTt = 0;
  try {
    const ex = await canhBaoMa(token), CM = await ctmtMap(), bq = (await kvDoc('dm:ttbq')).m || {};
    bd.forEach((b) => {
      if (p.kbnn && (b[4] || '') !== p.kbnn) return;
      if (ex.has(b[0]) || bq[b[0]] || !thieuTtXa({ cdt: b[2], cdt2: b[3] })) return;
      const c = CM.get(b[0]); if (c && c.k && !c.kt) return;
      thieuTt++; thieuPgd.set(b[4] || '', (thieuPgd.get(b[4] || '') || 0) + 1);
    });
  } catch (e) { thieuTt = 0; }
  const tenSuaPgd = new Map(); let tenSua = 0;
  try { (await tenSuaRows(p)).forEach((x) => { tenSua++; tenSuaPgd.set(x.kbnn, (tenSuaPgd.get(x.kbnn) || 0) + 1); }); } catch (e) { tenSua = 0; }
  let phong;
  if (!p.kbnn) {   // Chuyên viên THBC: tiến độ hoàn thiện danh mục dự án theo từng phòng giao dịch
    const M = new Map(); [...new Set(bd.map((b) => b[4] || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })).forEach((k) => M.set(k, { pgd: k, tong: 0, con: 0, chuaPc: 0 }));
    bd.forEach((b) => { const e = M.get(b[4] || ''); if (e) e.tong++; });
    rows.forEach((x) => { const e = M.get(x.kbnn); if (!e) return; if (co(x).length) e.con++; if (x.loai.includes('Chưa có cán bộ chuyên quản')) e.chuaPc++; });
    phong = [...M.values()].filter((e) => e.tong > 0).map((e) => ({ pgd: e.pgd, tong: e.tong, xong: Math.max(0, e.tong - e.con), chuaPc: e.chuaPc, thieuTt: thieuPgd.get(e.pgd) || 0, tenSua: tenSuaPgd.get(e.pgd) || 0 }));
  }
  return { tong, xong: Math.max(0, tong - con), chuaPc, canHt, thieuTt, tenSua, phong };
}
// Liên hệ hỗ trợ (kv tb:lienhe): THBC ghi, mọi người xem ở trang chủ
const LIEN_HE_MAC_DINH = 'Liên hệ phòng Nghiệp vụ 2 để được hỗ trợ: Đ/c Hoàng Thúy Hạnh - 0368684368, Đ/c Trương Trung Kiên - 0962659686';   // hiện khi chưa ai nhập liên hệ
async function lhLay(token) { const p = await pv(token), r = await kvDoc('tb:lienhe'); return { text: s(r.text) || LIEN_HE_MAC_DINH, sua: !p.kbnn }; }
async function lhGhi(token, text) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 mới sửa được thông tin liên hệ.');
  text = s(text); if (text.length > 500) throw E('Thông tin liên hệ tối đa 500 ký tự.');
  await kvGhi('tb:lienhe', { text }); return { ok: 1 };
}
// Hòm thư góp ý (kv gopy): mọi tài khoản gửi; phòng giao dịch chỉ thấy góp ý của phòng mình; Phòng NV2 thấy tất cả và trả lời
const GY_LOAI = ['Lỗi / sự cố', 'Đề xuất tính năng', 'Số liệu / danh mục', 'Hướng dẫn sử dụng', 'Khác'];
async function gyGui(token, loai, nd) {
  const p = await pv(token); nd = s(nd).replace(/\r/g, '');
  if (nd.length < 5) throw E('Nội dung góp ý quá ngắn.'); if (nd.length > 1500) throw E('Nội dung góp ý tối đa 1500 ký tự.');
  const r = await kvDoc('gopy'), ds = r.ds || [];
  if (ds.length >= 1500) ds.shift();
  ds.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ten: p.ten, dv: p.kbnn || 'Phòng Nghiệp vụ 2', loai: GY_LOAI.includes(loai) ? loai : 'Khác', nd, luc: Date.now(), tl: '', tlNguoi: '', tlLuc: 0 });
  await kvGhi('gopy', { ds }); return { ok: 1 };
}
async function gyDs(token) {
  const p = await pv(token), ds = (await kvDoc('gopy')).ds || [], sua = !p.kbnn;
  return { sua, loai: GY_LOAI, chua: sua ? ds.filter((x) => !x.tl).length : 0, ds: (sua ? ds : ds.filter((x) => x.dv === p.kbnn)).slice().reverse().slice(0, 200) };
}
async function gyTraLoi(token, id, text) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 mới trả lời góp ý.');
  text = s(text); if (text.length > 1000) throw E('Nội dung trả lời tối đa 1000 ký tự.');
  const r = await kvDoc('gopy'), x = (r.ds || []).find((y) => y.id === id); if (!x) throw E('Không tìm thấy góp ý.');
  x.tl = text; x.tlNguoi = text ? p.ten : ''; x.tlLuc = text ? Date.now() : 0; await kvGhi('gopy', r); return { ok: 1 };
}
// Thông báo chung (kv tb:chung): THBC ghi, mọi người xem ở trang chủ
// Thông báo có định dạng (đậm, nghiêng, gạch chân, cỡ chữ, màu chữ, màu nền, căn lề): chỉ giữ lại một tập thẻ/kiểu an toàn, bỏ mọi thứ khác (chống chèn mã).
const TB_MAU = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[0-9.]+\s*)?\)|[a-z]{3,20})$/i;
const TB_CO = /^(xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|(1[0-9]|2[0-9]|3[0-9]|40)px)$/;
function tbKieu(st) {
  const o = [];
  String(st || '').split(';').forEach((kv) => {
    const i = kv.indexOf(':'); if (i < 0) return;
    const k = kv.slice(0, i).trim().toLowerCase(), v = kv.slice(i + 1).trim().toLowerCase();
    if ((k === 'color' || k === 'background-color') && TB_MAU.test(v) && !/(url|expression|var)/.test(v)) o.push(k + ':' + v);
    else if (k === 'font-size' && TB_CO.test(v)) o.push(k + ':' + v);
    else if (k === 'font-weight' && /^(bold|700|800|900|normal|400)$/.test(v)) o.push(k + ':' + (/^(bold|7|8|9)/.test(v) ? 'bold' : 'normal'));
    else if (k === 'font-style' && /^(italic|normal)$/.test(v)) o.push(k + ':' + v);
    else if (k === 'text-decoration' || k === 'text-decoration-line') { const t = v.split(/\s+/).filter((x) => x === 'underline' || x === 'line-through'); if (t.length) o.push('text-decoration:' + t.join(' ')); }
    else if (k === 'text-align' && /^(left|center|right)$/.test(v)) o.push(k + ':' + v);
  });
  return o.join(';');
}
function sachTb(html) {
  html = String(html == null ? '' : html); if (html.length > 6000) html = html.slice(0, 6000);
  const FS = { 1: 'x-small', 2: 'small', 3: 'medium', 4: 'large', 5: 'x-large', 6: 'xx-large', 7: 'xxx-large' }, out = [], stk = [], re = /<(\/?)([a-zA-Z0-9]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) { out.push(m[4].replace(/&(?!(amp|lt|gt|nbsp|quot|#39);)/g, '&amp;').replace(/>/g, '&gt;')); continue; }
    if (m[2] === undefined) { out.push('&lt;'); continue; }
    const cl = m[1] === '/', tg = m[2].toLowerCase(), at = m[3] || '';
    const map = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', div: 'div', p: 'div', span: 'span', font: 'span', br: 'br' }, t = map[tg]; if (!t) continue;
    if (t === 'br') { if (!cl) out.push('<br>'); continue; }
    if (cl) { const k = stk.lastIndexOf(t); if (k < 0) continue; while (stk.length > k) out.push('</' + stk.pop() + '>'); continue; }
    let st = '';
    if (t === 'span' || t === 'div') {
      const g = (n) => { const x = new RegExp('\\b' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(at); return x ? (x[1] !== undefined ? x[1] : x[2]) : ''; };
      st = tbKieu(g('style'));
      if (tg === 'font') { const c = g('color'), z = g('size'); st = tbKieu((c ? 'color:' + c + ';' : '') + (z && FS[z] ? 'font-size:' + FS[z] + ';' : '')) + (st ? ';' + st : ''); }
    }
    stk.push(t); out.push('<' + t + (st ? ' style="' + st + '"' : '') + '>');
  }
  while (stk.length) out.push('</' + stk.pop() + '>');
  return out.join('');
}
function tbThuan(html) { return String(html).replace(/<br>|<\/div>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim(); }
async function tbLay(token) { const p = await pv(token), r = await kvDoc('tb:chung'); return { text: s(r.text), html: r.html ? sachTb(r.html) : '', luc: r.luc || 0, nguoi: s(r.nguoi), sua: !p.kbnn }; }
async function tbGhi(token, text, html) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 mới đăng thông báo.');
  html = html ? sachTb(html) : ''; text = html ? tbThuan(html) : s(text); if (text.length > 600) throw E('Thông báo tối đa 600 ký tự.');
  if (!text) html = '';
  await kvGhi('tb:chung', { text, html, luc: Date.now(), nguoi: p.ten }); return { ok: 1 };
}
// Hoàn thiện danh mục dự án (kv dm:htxn: mã dự án -> {tn:'theo'|'tam', ly, st:''|'cho'|'duyet'}): xác nhận tên dự án / dự án chỉ có ở một trong B501, TT85.
// 'tam' = tạm chưa theo dõi (không xóa, khôi phục được); phòng giao dịch đề nghị → THBC xác nhận.
async function htDoc() { return (await kvDoc('dm:htxn')).m || {}; }
async function dmHtLuu(token, ma, tn, lyDo) {
  const p = await pv(token); ma = s(ma); tn = s(tn) || 'theo'; lyDo = s(lyDo);
  if (!ma) throw E('Thiếu mã dự án.');
  if (tn !== 'theo' && tn !== 'tam') throw E('Lựa chọn không hợp lệ.');
  if (tn === 'tam' && lyDo.length < 10) throw E('Ghi lý do tạm chưa theo dõi (ít nhất 10 ký tự).');
  await kiemDa(p, [ma]); await tenDxDong(ma);
  const m = await htDoc(); m[ma] = { tn, ly: tn === 'tam' ? lyDo : '', st: tn === 'tam' ? (p.kbnn ? 'cho' : 'duyet') : '', nguoi: p.ten, luc: Date.now() };
  await kvGhi('dm:htxn', { m }); _cbM.v = null; return { ok: 1 };
}
async function dmHtDs(token) {   // đề nghị "tạm chưa theo dõi" đang chờ THBC xác nhận
  const p = await pv(token); if (p.kbnn) return { duyet: false, rows: [] };
  const m = await htDoc(), BD = new Map((await banDo()).map((b) => [b[0], b]));
  return { duyet: true, rows: Object.keys(m).filter((k) => m[k].st === 'cho').map((k) => ({ ma_da: k, ten_da: (BD.get(k) || [])[1] || '', kbnn: (BD.get(k) || [])[4] || '', ly: m[k].ly, nguoi: m[k].nguoi, luc: m[k].luc })) };
}
async function dmHtXacNhan(token, ma, ok) {   // ok: xác nhận tạm chưa theo dõi; không ok: tiếp tục theo dõi (cảnh báo hiện lại)
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 mới xác nhận được.');
  const m = await htDoc(), k = s(ma); if (!m[k]) throw E('Không còn đề nghị cho dự án này.');
  if (ok) m[k].st = 'duyet'; else delete m[k];
  await kvGhi('dm:htxn', { m }); _cbM.v = null; return { ok: 1 };
}
// Bỏ qua cảnh báo "Thiếu chủ đầu tư trực thuộc" (dự án không thuộc đơn vị trực thuộc nào); bo=false: hủy bỏ qua
async function dmTtBoQua(token, mas, bo) {
  const p = await pv(token); mas = dsMa(mas); await kiemDa(p, mas);
  const m = (await kvDoc('dm:ttbq')).m || {}; mas.forEach((x) => { if (bo) m[x] = 1; else delete m[x]; });
  await kvGhi('dm:ttbq', { m }); _cbM.v = null; return { ok: 1, so: mas.length };
}
async function cdtDs(token) {
  const p = await pv(token);
  await require('./dmdyn').nap(); lapDong();   // khung dòng của biểu đã tự thêm chủ đầu tư mới
  const r = await rpc('cv_dm_cdt_ds', {}) || {};
  const rows = (r.rows || []).map((x) => {
    const o = { id: x[0], khoi: x[1], lon: x[2], tt: x[3] || '', ghi_chu: x[4] || '', so: x[6] || 0, thieu: x[10] || [], co_bieu: x[11] !== false, pgd: x[7] || {}, luc: x[8] || '', boi: x[9] || '' };
    const k = BT.chuan(o.tt || o.lon);
    o.khongDong = !CO_DONG.has(k);                                   // CĐT chưa có dòng nào trong biểu
    o.thieu = Object.keys(o.pgd).filter((g) => !DONG_BIEU.has(k + '|' + pgdChuan(g))).sort(); // phòng có dự án nhưng biểu không có dòng
    return o;
  });
  const kh = (x) => /tỉnh/i.test(x.khoi || '') ? 0 : 1, vi = (a, b) => String(a || '').localeCompare(String(b || ''), 'vi', { numeric: true, sensitivity: 'base' });
  try {   // cán bộ chuyên quản của từng chủ đầu tư (mã cán bộ các dự án thuộc chủ đầu tư đó; PGD chỉ tính dự án của phòng mình)
    const cbm = (await kvDoc('dm:cbcq')).m || {}, M = new Map();
    (await banDo()).forEach((b) => { const mc = cbm[b[0]]; if (!mc) return; const lo = b[3] || b[2], tt = (b[3] && b[2] !== b[3]) ? b[2] : '', k = BT.chuan(lo) + '|' + BT.chuan(tt), kb = b[4] || ''; if (p.kbnn && kb !== p.kbnn) return; if (!M.has(k)) M.set(k, new Set()); M.get(k).add(mc); });
    rows.forEach((o) => { o.cb = [...(M.get(BT.chuan(o.lon) + '|' + BT.chuan(o.tt)) || [])].sort(); });
  } catch (e) { rows.forEach((o) => { o.cb = o.cb || []; }); }
  const TT = new Map(); DMB.forEach((o, i) => { const k = BT.chuan(o.ten || o.b || ''); if (k && !TT.has(k)) TT.set(k, i); });   // thứ tự dòng trong biểu 1953 (khung Đối chiếu THBC)
  const vt = (s) => { const v = TT.get(BT.chuan(s || '')); return v == null ? 1e9 : v; };
  rows.sort((a, b) => kh(a) - kh(b) || vt(a.lon) - vt(b.lon) || vi(a.lon, b.lon) || (a.tt ? 1 : 0) - (b.tt ? 1 : 0) || vt(a.tt) - vt(b.tt) || vi(a.tt, b.tt));   // khối → chủ đầu tư lớn theo thứ tự biểu 1953 (chưa có trong biểu: xếp sau, A→Z) → trực thuộc ngay dưới
  return { sua: !p.kbnn, phong: p.kbnn || '', tatCa: rows.map((x) => ({ khoi: x.khoi, lon: x.lon, tt: x.tt })), rows: p.kbnn ? rows.filter((x) => x.pgd[p.kbnn]).map((x) => Object.assign({}, x, { thieu: x.thieu.filter((k) => k === p.kbnn), so: x.pgd[p.kbnn] || 0, pgd: x.pgd[p.kbnn] ? { [p.kbnn]: x.pgd[p.kbnn] } : {} })) : rows,
    ngoai: p.kbnn ? [] : (r.ngoai || []).map((x) => ({ lon: x[0], tt: x[1], so: x[2] })) };
}
async function cdtLuu(token, id, rec) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 mới sửa được Danh mục chủ đầu tư.');
  const o = {}; for (const k of ['khoi', 'cdt_lon', 'cdt_tt', 'ghi_chu']) o[k] = s(rec && rec[k]); o.cdt_tt = chuanTtHoa(o.cdt_tt);
  o.chua_co_dong = false;
  if (!o.cdt_lon) throw E('Chưa nhập chủ đầu tư lớn.');
  {   // chủ đầu tư lớn mới mà chỉ khác cách viết (thêm/bớt UBND, xã, phường) so với tên đã có: không cho thêm
    const dml = (await rpc('cv_dm_cdt_ds', {}) || {}).rows || [], lons = [...new Set(dml.map((x) => x[2]))];
    if (!lons.includes(o.cdt_lon)) { const g = lons.find((x) => khoaLon(x) === khoaLon(o.cdt_lon)); if (g) throw E('Đã có chủ đầu tư lớn "' + g + '" (chỉ khác cách viết). Hãy dùng đúng tên đó.'); }
  }
  if (o.cdt_tt) {   // không thêm một cách viết khác của tên đã có (VP/Văn phòng, &/và, hoa/thường) – dùng đúng tên chuẩn
    const kl = khoaTen(o.cdt_lon), kt = khoaTen(o.cdt_tt), dm = (await rpc('cv_dm_cdt_ds', {}) || {}).rows || [];
    const trung = dm.find((x) => x[0] !== (id == null ? null : parseInt(id, 10)) && x[3] && khoaTen(x[2]) === kl && khoaTen(x[3]) === kt && x[3] !== o.cdt_tt && (id == null || false));
    if (trung) throw E('Danh mục đã có tên chuẩn "' + trung[3] + '" (chỉ khác cách viết). Hãy dùng đúng tên đó, hoặc sửa/xóa dòng cũ trước.');
  }
  let cu = null;
  if (id != null) { const l = await rpc('cv_dm_cdt_ds', {}) || {}, h = (l.rows || []).find((x) => x[0] === parseInt(id, 10)); if (h) cu = { lon: h[2], tt: h[3] || '' }; }
  const r = await rpc('cv_dm_cdt_luu', { p_id: id == null ? null : parseInt(id, 10), p_rec: o, p_who: p.ten + ' (CV1953)' });
  if (cu && cu.tt !== o.cdt_tt && o.cdt_tt) {   // đổi tên trực thuộc: đề xuất dự án đang chờ duyệt theo tên cũ đổi sang tên mới
    try { const ld = await rpc('cv_dm_dx_ds', { p_kbnn: null }); if (Array.isArray(ld)) for (const x of ld) if (x[8] === 'cho' && x[2] === cu.lon && x[4] === cu.tt) await rpc('cv_dm_dx_doi_tt', { p_ma: x[0], p_tt: o.cdt_tt }); } catch (e) { /* bỏ qua */ }
  }
  if (cu) {   // đổi tên: các đề xuất đã duyệt trước đó hiện theo tên mới
    const ds = await cdtDxDoc(); let doi = 0;
    ds.forEach((x) => { if (x.st === 'duyet' && x.lon === cu.lon && (x.tt || '') === cu.tt) { x.lon = o.cdt_lon; x.tt = o.cdt_tt; doi++; } else if (x.st === 'duyet' && x.lon === cu.lon && o.cdt_lon !== cu.lon) { x.lon = o.cdt_lon; doi++; } });
    if (doi) await cdtDxLuu(ds);
  }
  ctReset(); try { await dongBoDx(); } catch (e) { /* đồng bộ đề xuất không chặn việc lưu */ }
  return r;
}
async function cdtXoa(token, id) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 mới xóa được dòng chủ đầu tư.');
  const r = await rpc('cv_dm_cdt_xoa', { p_id: parseInt(id, 10) }); ctReset(); return r;
}
// Đề xuất thêm chủ đầu tư (lớn hoặc trực thuộc) từ phòng giao dịch → Chuyên viên THBC duyệt rồi mới vào Danh mục chủ đầu tư
const KHOI = ['Khối tỉnh', 'Khối xã, phường'];
async function cdtDxDoc() { const r = await kvDoc('cdt:dx'); return Array.isArray(r.ds) ? r.ds : []; }
const cdtDxLuu = (ds) => { xoaDem(); return cdtDxLuuGoc(ds); };
const cdtDxLuuGoc = (ds) => L._.db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', ['cdt:dx', JSON.stringify({ ds })]);
// Phòng giao dịch không được gõ tên chủ đầu tư lớn mới: chỉ chọn tên đã có trong danh mục (tránh "Cao Bồ", "UBND xã Cao Bồ" thay cho "Xã Cao Bồ")
function lonPhaiCo(tatCa, lon) {
  const ds = [...new Set((tatCa || []).map((x) => x.lon))];
  if (ds.includes(lon)) return;
  const g = ds.find((x) => khoaLon(x) === khoaLon(lon));
  throw E(g ? 'Chủ đầu tư lớn "' + lon + '" không đúng tên trong danh mục. Hãy chọn đúng tên: "' + g + '".' : 'Chủ đầu tư lớn "' + lon + '" chưa có trong danh mục. Phòng giao dịch chỉ chọn tên có sẵn; cần thêm chủ đầu tư lớn mới thì báo Phòng NV2.');
}
async function cdtDeXuat(token, rec) {
  const p = await pv(token); if (!p.kbnn) throw E('Phòng NV2 thêm trực tiếp vào danh mục, không cần đề xuất.');
  const khoi = s(rec && rec.khoi), lon = s(rec && rec.cdt_lon), tt = chuanTtHoa(s(rec && rec.cdt_tt)), gc = s(rec && rec.ghi_chu);
  if (!KHOI.includes(khoi)) throw E('Chọn khối: ' + KHOI.join(' / ') + '.');
  if (!lon) throw E('Chưa nhập chủ đầu tư lớn.'); if (lon.length > 300 || tt.length > 300 || gc.length > 300) throw E('Tên quá dài.');
  const d = await cdtDs(token); lonPhaiCo(d.tatCa, lon);
  const k = (x) => chuan(x || ''), co = d.rows.some((x) => k(x.lon) === k(lon) && k(x.tt) === k(tt));
  if (co) throw E('Chủ đầu tư này đã có trong Danh mục chủ đầu tư.');
  const ds = await cdtDxDoc();
  if (ds.some((x) => x.st === 'cho' && k(x.lon) === k(lon) && k(x.tt) === k(tt))) throw E('Đã có đề xuất giống như vậy đang chờ duyệt.');
  ds.push({ id: Date.now() + '' + Math.floor(Math.random() * 1000), khoi, lon, tt, gc, kbnn: p.kbnn, nguoi: p.ten, luc: Date.now(), st: 'cho', ly: '' });
  await cdtDxLuu(ds.slice(-3000)); return { ok: 1 };
}
// ---- Khai nhanh đơn vị trực thuộc cho nhiều xã/phường cùng lúc: nhập tên mẫu (mỗi dòng một đơn vị), hệ thống tự thêm " xã X" ở cuối ----
const XA_RE = /^(Xã|Phường|Thị trấn) /, KHOI_XA = 'Khối xã, phường';
// Mã dự án chưa khai báo chủ đầu tư trực thuộc (chưa bỏ qua): khối xã/phường chưa chọn trực thuộc, hoặc chủ đầu tư lớn có đơn vị trực thuộc trong Danh mục chủ đầu tư mà dự án chưa chọn
async function thieuTtMa() {
  const bq = (await kvDoc('dm:ttbq')).m || {}, ci = await ctInfo(), ttL = new Set(); Object.keys(ci.tt || {}).forEach((k) => { if ((ci.tt[k] || []).length) ttL.add(chuan(k)); });
  const kq = new Set(); ((await banDo()) || []).forEach((b) => {
    if (bq[b[0]]) return; const lon = b[3] || b[2] || '';
    if (thieuTtXa({ cdt: b[2], cdt2: b[3] }) || (lon && ttL.has(chuan(lon)) && !XA_RE.test(lon) && (!b[2] || b[2] === lon))) kq.add(String(b[0]).trim());
  });
  return kq;
}
const thieuTtXa = (x) => XA_RE.test(x.cdt2 || x.cdt || '') && (!x.cdt2 || x.cdt === x.cdt2 || !x.cdt);   // dự án khối xã/phường chưa có chủ đầu tư trực thuộc
// Cách viết thống nhất cho các đơn vị trực thuộc phổ biến (thứ tự này cũng là thứ tự gợi ý khi khai nhanh)
const TT_CHUAN = ['Văn phòng HĐND và UBND', 'Văn phòng Đảng ủy', 'Phòng Kinh tế', 'Phòng Văn hóa - Xã hội', 'Phòng Văn hóa', 'Ban quản lý Dự án và dịch vụ', 'Trung tâm dịch vụ sự nghiệp công', 'Trung tâm dịch vụ công'];
const TT_KEY = new Map(TT_CHUAN.map((x) => [x.toLowerCase(), x]));
function chuanTtHoa(tt) {   // gộp khoảng trắng; tên đơn vị phổ biến viết đúng một kiểu (Phòng Kinh tế, không phải Phòng Kinh Tế)
  let x = String(tt || '').replace(/\s+/g, ' ').trim(), l = x.toLowerCase();
  for (const c of TT_CHUAN.slice().sort((a, b) => b.length - a.length)) { const k = c.toLowerCase(); if (l === k || l.startsWith(k + ' ')) return c + x.slice(c.length); }
  return x;
}
const hauTo = (lon) => lon.charAt(0).toLowerCase() + lon.slice(1);
function tenTtNhanh(mau, lon) {   // dòng có {xã} thì thay vào đúng chỗ đó, không thì thêm vào cuối
  return [...new Set(mau.map((m) => chuanTtHoa((/\{xã\}/i.test(m) ? m.replace(/\{xã\}/gi, hauTo(lon)) : m + ' ' + hauTo(lon)))))];
}
async function cdtXaDs(token) {   // danh sách xã/phường để chọn: THBC thấy tất cả, phòng giao dịch chỉ thấy xã có dự án của phòng mình
  const p = await pv(token), d = await cdtDs(token), m = new Map();
  (d.tatCa || []).forEach((x) => { if (XA_RE.test(x.lon || '')) { const o = m.get(x.lon) || { lon: x.lon, tt: 0, da: 0, daTt: 0, pgd: new Set() }; if (x.tt) o.tt++; m.set(x.lon, o); } });
  (await banDo()).forEach((b) => { const lon = b[3] || b[2] || '', o = m.get(lon); if (!o || (p.kbnn && (b[4] || '') !== p.kbnn)) return; o.da++; if (b[2] && b[2] !== lon) o.daTt++; if (b[4]) o.pgd.add(b[4]); });
  const xa = [...m.values()].filter((o) => !p.kbnn || o.da).map((o) => ({ lon: o.lon, tt: o.tt, da: o.da, daTt: o.daTt, pgd: [...o.pgd].sort() })).sort((a, b) => a.lon.localeCompare(b.lon, 'vi'));
  const dem = new Map();   // tên đơn vị trực thuộc đã khai ở các xã, bỏ phần "xã X" ở cuối → gợi ý tên mẫu
  (d.tatCa || []).forEach((x) => { if (!x.tt || !XA_RE.test(x.lon || '')) return; const h = ' ' + hauTo(x.lon); if (x.tt.endsWith(h) && x.tt.length > h.length) { const b = chuanTtHoa(x.tt.slice(0, -h.length)); dem.set(b, (dem.get(b) || 0) + 1); } });
  const ks = [...dem.keys()].map((k) => k.toLowerCase()), thu = (b) => { const i = TT_CHUAN.indexOf(b); return i < 0 ? 99 : i; };
  const mau = [...dem.entries()].filter((e) => !ks.some((k) => k !== e[0].toLowerCase() && k.startsWith(e[0].toLowerCase() + ' '))).sort((a, b) => thu(a[0]) - thu(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0], 'vi')).slice(0, 8).map((e) => e[0]);
  return { xa, mau, phong: p.kbnn || '', duyet: !p.kbnn };
}
async function themNhieuCdt(items, p) {   // THBC thêm thẳng vào Danh mục chủ đầu tư, song song từng nhóm nhỏ
  for (let i = 0; i < items.length; i += 8) await Promise.all(items.slice(i, i + 8).map((x) => rpc('cv_dm_cdt_luu', { p_id: null, p_rec: { khoi: x.khoi || KHOI_XA, cdt_lon: x.lon, cdt_tt: x.tt, ghi_chu: x.gc || '', chua_co_dong: false }, p_who: p.ten + ' (CV1953 – khai nhanh)' })));
  ctReset(); try { await dongBoDx(); } catch (e) { /* không chặn */ }
}
async function cdtTtNhanh(token, lons, mau) {
  const p = await pv(token);
  lons = [...new Set((Array.isArray(lons) ? lons : []).map(s))].filter(Boolean);
  mau = (Array.isArray(mau) ? mau : String(mau || '').split(/\n/)).map((x) => s(x).replace(/\s+/g, ' ')).filter(Boolean);
  if (!lons.length) throw E('Chọn ít nhất một Xã/Phường.'); if (!mau.length) throw E('Nhập ít nhất một tên đơn vị trực thuộc (mỗi dòng một đơn vị).');
  if (mau.length > 20) throw E('Tối đa 20 đơn vị mỗi lần.'); if (mau.some((x) => x.length > 150)) throw E('Tên đơn vị quá dài (tối đa 150 ký tự).');
  if (lons.length * mau.length > 600) throw E('Quá nhiều (tối đa 600 đơn vị mỗi lần) – chia làm nhiều lần.');
  const d = await cdtDs(token), ok = new Set((d.tatCa || []).filter((x) => XA_RE.test(x.lon || '')).map((x) => x.lon));
  lons.forEach((l) => { if (!ok.has(l)) throw E('"' + l + '" không phải Xã/Phường trong danh mục.'); });
  const kk = (a, b) => khoaTen(a) + '|' + khoaTen(b), co = new Set((d.tatCa || []).filter((x) => x.tt).map((x) => kk(x.lon, x.tt)));
  const items = []; let trung = 0;
  lons.forEach((l) => tenTtNhanh(mau, l).forEach((tt) => { const k = kk(l, tt); if (co.has(k)) trung++; else { co.add(k); items.push({ lon: l, tt }); } }));
  if (!items.length) return { them: 0, trung, guiDuyet: !!p.kbnn };
  if (p.kbnn) {
    const ds = await cdtDxDoc(), cho = new Set(ds.filter((x) => x.st === 'cho').map((x) => kk(x.lon, x.tt))); let n = 0, i = 0;
    items.forEach((x) => { if (cho.has(kk(x.lon, x.tt))) { trung++; return; } ds.push({ id: Date.now() + '' + (i++) + Math.floor(Math.random() * 100), khoi: KHOI_XA, lon: x.lon, tt: x.tt, gc: '', kbnn: p.kbnn, nguoi: p.ten, luc: Date.now(), st: 'cho', ly: '' }); n++; });
    await cdtDxLuu(ds.slice(-3000)); return { them: n, trung, guiDuyet: true };
  }
  await themNhieuCdt(items, p); return { them: items.length, trung, guiDuyet: false };
}
// Chuyên viên THBC duyệt hàng loạt các đề xuất đang chờ (tối đa 120 mỗi lần; còn thì gọi lại)
async function cdtDxDuyetHet(token) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được duyệt.');
  const ds = await cdtDxDoc(), cho = ds.filter((x) => x.st === 'cho'), lo = cho.slice(0, 120), d = await cdtDs(token), kk = (a, b) => khoaTen(a) + '|' + khoaTen(b);
  const co = new Set((d.tatCa || []).map((x) => kk(x.lon, x.tt || ''))), items = [];
  lo.forEach((x) => { const k = kk(x.lon, x.tt || ''); if (!co.has(k)) { co.add(k); items.push({ khoi: x.khoi, lon: x.lon, tt: x.tt || '', gc: x.gc }); } });
  await themNhieuCdt(items, p);
  lo.forEach((x) => { x.st = 'duyet'; x.boi = p.ten; x.luc2 = Date.now(); });
  await cdtDxLuu(ds); return { duyet: lo.length, con: cho.length - lo.length };
}
// ---- Thông báo đẩy (Web Push) về điện thoại/trình duyệt của chuyên viên THBC khi các phòng đệ trình ----
let _wp;
const webPush = () => { if (_wp === undefined) { try { _wp = require('web-push'); } catch (e) { _wp = null; } } return _wp; };
async function pushKhoaVapid() {   // khóa VAPID tạo một lần, lưu trong CSDL (không cần cấu hình môi trường)
  const wp = webPush(); if (!wp) return null;
  let v = await kvDoc('push:vapid');
  if (!v.pub || !v.pri) { const k = wp.generateVAPIDKeys(); v = { pub: k.publicKey, pri: k.privateKey }; await kvGhi('push:vapid', v); }
  return v;
}
async function pushKhoa(token) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ chuyên viên THBC nhận thông báo đẩy.');
  const v = await pushKhoaVapid(); if (!v) throw E('Máy chủ chưa cài thư viện thông báo đẩy.');
  return { pub: v.pub };
}
async function pushDangKy(token, sub) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ chuyên viên THBC nhận thông báo đẩy.');
  if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) throw E('Đăng ký thông báo không hợp lệ.');
  const m = (await kvDoc('push:sub')).m || {};
  m[sub.endpoint] = { sub: { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } }, ten: p.ten, luc: Date.now() };
  const k = Object.keys(m); if (k.length > 40) k.sort((a, b) => m[a].luc - m[b].luc).slice(0, k.length - 40).forEach((e) => delete m[e]);
  await kvGhi('push:sub', { m }); return { ok: 1 };
}
async function pushHuy(token, endpoint) {
  await pv(token); const m = (await kvDoc('push:sub')).m || {}; delete m[s(endpoint)]; await kvGhi('push:sub', { m }); return { ok: 1 };
}
async function pushThbc(tieuDe, noiDung, tag) {   // trả về {gui, loi[]} để biết vì sao không nhận được
  const wp = webPush(), kq = { gui: 0, loi: [] }; if (!wp) { kq.loi.push('Máy chủ chưa cài thư viện web-push'); return kq; }
  const v = await pushKhoaVapid(), m = (await kvDoc('push:sub')).m || {}, ds = Object.keys(m); if (!v || !ds.length) { kq.loi.push('Chưa có thiết bị nào đăng ký'); return kq; }
  wp.setVapidDetails('mailto:admin@bcdttq.vercel.app', v.pub, v.pri);
  const body = JSON.stringify({ t: tieuDe, b: noiDung, tag: tag || 'bcdt', u: '/cv1953/' }); let hong = 0;
  await Promise.race([Promise.all(ds.map(async (e) => { try { await wp.sendNotification(m[e].sub, body, { TTL: 86400, urgency: 'high' }); kq.gui++; } catch (er) { kq.loi.push((er && (er.statusCode || er.code)) + ' ' + String((er && (er.body || er.message)) || '').slice(0, 120)); if (er && (er.statusCode === 404 || er.statusCode === 410)) { delete m[e]; hong++; } } })), new Promise((r) => setTimeout(r, 7000))]);
  if (hong) await kvGhi('push:sub', { m });
  try { const lg = (await kvDoc('push:log')).ds || []; lg.push({ luc: Date.now(), t: tieuDe, gui: kq.gui, loi: kq.loi.slice(0, 3) }); await kvGhi('push:log', { ds: lg.slice(-20) }); } catch (e) { /* bỏ qua */ }
  return kq;
}
async function pushThu(token) {   // nút "Gửi thử": gửi một thông báo thật tới các thiết bị đã đăng ký và báo kết quả
  const p = await pv(token); if (p.kbnn) throw E('Chỉ chuyên viên THBC.');
  const kq = await pushThbc('Thông báo thử', 'Nếu anh thấy dòng này trên màn hình điện thoại là đã bật thành công.', 'bcdt-thu'); return kq;
}
// Các hàm ghi mà phòng giao dịch dùng để đệ trình (có thể tạo đề xuất bên trong)
const PUSH_GUI = new Set(['dmHtLuu', 'dmHtXacNhan', 'dmTtBoQua', 'cdtDeXuat', 'cdtDxSua', 'cdtTtNhanh', 'dmTenDeXuat', 'dmDeXuat', 'gyGui', 'dmSua', 'dmThem']);
const PUSH_LOAI = { cdt: 'chủ đầu tư', tt: 'chủ đầu tư trực thuộc', ten: 'tên dự án', gy: 'góp ý' };
// api/rpc.js gọi sau mỗi hàm ghi thành công. So các mục đang chờ duyệt với danh sách đã báo: mục nào mới thì báo cho chuyên viên THBC
async function pushSauGhi(fn, args, data) {
  try {
    if (!Array.isArray(args) || (fn !== 'guiBaoCao' && !PUSH_GUI.has(fn))) return;
    const p = await pv(args[0]); if (!p.kbnn) return; const pg = String(p.kbnn).replace(/^Phòng giao dịch (số )?/, 'PGD ');
    if (fn === 'guiBaoCao') { await pushThbc(pg + ' vừa gửi báo cáo', p.ten + ' – mở hệ thống để xem.', 'bcdt-bc-' + pg); return; }
    const it = await demCho(), sn = await kvDoc('push:seen'), da = new Set(Array.isArray(sn.k) ? sn.k : []), lan1 = !Array.isArray(sn.k);
    const gan = Date.now() - 30 * 60e3, moi = it.filter((x) => !da.has(x.k) && (!lan1 || (Number(x.luc) || 0) > gan));   // lần đầu: chỉ báo các mục vừa gửi trong 30 phút, không báo dồn mục cũ
    const ks = it.map((x) => x.k); if (lan1 || ks.length !== da.size || ks.some((k) => !da.has(k))) await kvGhi('push:seen', { k: ks });   // chỉ giữ các mục còn chờ; mục đã xử lý rồi gửi lại sẽ được báo lại
    if (!moi.length) return;
    const nh = {}; moi.forEach((x) => { nh[x.loai] = (nh[x.loai] || 0) + 1; });
    const dvs = [...new Set(moi.map((x) => x.dv).filter(Boolean))].join(', ') || pg;
    await pushThbc(dvs + ' vừa gửi ' + moi.length + ' mục chờ duyệt', Object.keys(nh).map((k) => nh[k] + ' ' + PUSH_LOAI[k]).join(', ') + ' – mở hệ thống để duyệt.', 'bcdt-cho');
  } catch (e) { /* không để lỗi thông báo ảnh hưởng thao tác chính */ }
}
// ---- Ai đang online: mỗi tài khoản báo "còn đang mở" định kỳ; chuyên viên THBC xem danh sách ----
let _onl = false;
async function hienDien(token) {
  const p = await pv(token), db = L._.db();
  if (!_onl) { await db.q('CREATE TABLE IF NOT EXISTS online (ten TEXT PRIMARY KEY, luc TIMESTAMPTZ NOT NULL DEFAULT now())'); _onl = true; }
  await db.q('INSERT INTO online (ten, luc) VALUES ($1, now()) ON CONFLICT (ten) DO UPDATE SET luc = now()', [p.ten]);
  if (p.kbnn) return { ok: 1 };   // chỉ chuyên viên THBC xem được danh sách
  const ds = require('./common').DS_PGD, tk = require('./common').TK_NV2_LD;
  const ol = {}; (await db.q("SELECT ten, EXTRACT(EPOCH FROM (now() - luc))::int AS giay FROM online")).forEach((r) => { ol[r.ten] = r.giay; });
  const rows = (await db.q('SELECT ten,vt,donvi,cv FROM accounts')).filter((a) => a.vt !== 'AD' && a.vt !== 'NV2' && !(a.vt === 'PGD' && !a.donvi) && a.ten !== tk)
    .map((a) => ({ ten: a.ten, vt: a.vt, donvi: a.donvi || (a.vt === 'PGD' ? a.ten : (a.vt === 'TH' ? 'Phòng Nghiệp vụ 2' : '')), cv: a.cv || '', giay: ol[a.ten] == null ? null : ol[a.ten] }));
  rows.sort((a, b) => ((a.donvi === 'Phòng Nghiệp vụ 2') ? 0 : 1) - ((b.donvi === 'Phòng Nghiệp vụ 2') ? 0 : 1) || ds.indexOf(a.donvi) - ds.indexOf(b.donvi) || (a.ten < b.ten ? -1 : 1));
  return { ok: 1, ds: rows };
}
// ---- Lời nhắn mỗi ngày: quản trị xem và chỉnh sửa ----
async function tdLay(token) { await pv(token); const r = await kvDoc('tdiep'); return { ds: Array.isArray(r.ds) && r.ds.length ? r.ds : null }; }
async function adTdGhi(token, ds) {
  await adQ(token); if (!Array.isArray(ds)) throw E('Danh sách không hợp lệ.');
  ds = ds.map((x) => s(x).replace(/\s+/g, ' ')).filter(Boolean);
  if (ds.length < 7) throw E('Cần giữ ít nhất 7 lời nhắn.'); if (ds.length > 200) throw E('Tối đa 200 lời nhắn.'); if (ds.some((x) => x.length > 300)) throw E('Mỗi lời nhắn tối đa 300 ký tự.');
  await kvGhi('tdiep', { ds }); return { ok: 1, n: ds.length };
}
// Phòng giao dịch sửa lại đề xuất bị Phòng NV2 từ chối rồi gửi lại để duyệt
async function cdtDxSua(token, id, rec) {
  const p = await pv(token); if (!p.kbnn) throw E('Phòng NV2 dùng chức năng Sửa & duyệt.');
  const ds = await cdtDxDoc(), x = ds.find((y) => y.id === String(id));
  if (!x || x.kbnn !== p.kbnn) throw E('Không tìm thấy đề xuất của phòng bạn.');
  if (x.st !== 'tu_choi') throw E('Chỉ sửa được đề xuất đã bị từ chối.');
  const khoi = s(rec && rec.khoi), lon = s(rec && rec.cdt_lon), tt = s(rec && rec.cdt_tt), gc = s(rec && rec.ghi_chu);
  if (!KHOI.includes(khoi)) throw E('Chọn khối: ' + KHOI.join(' / ') + '.');
  if (!lon) throw E('Chưa nhập chủ đầu tư lớn.'); if (lon.length > 300 || tt.length > 300 || gc.length > 300) throw E('Tên quá dài.');
  const d = await cdtDs(token), k = (v) => chuan(v || ''); lonPhaiCo(d.tatCa, lon);
  if (d.rows.some((r) => k(r.lon) === k(lon) && k(r.tt) === k(tt))) throw E('Chủ đầu tư này đã có trong Danh mục chủ đầu tư.');
  if (ds.some((y) => y !== x && y.st === 'cho' && k(y.lon) === k(lon) && k(y.tt) === k(tt))) throw E('Đã có đề xuất giống như vậy đang chờ duyệt.');
  x.truoc = { khoi: x.khoi, lon: x.lon, tt: x.tt, gc: x.gc, ly: x.ly, boi: x.boi, luc2: x.luc2 };
  x.khoi = khoi; x.lon = lon; x.tt = tt; x.gc = gc; x.nguoi = p.ten; x.luc = Date.now(); x.st = 'cho'; x.an = 0; x.ly = ''; x.boi = ''; x.luc2 = 0;
  await cdtDxLuu(ds); return { ok: 1 };
}
// Phòng giao dịch xóa đề xuất của phòng mình (đang chờ hoặc đã bị từ chối); đề xuất đã duyệt thì giữ lại làm lịch sử
async function cdtDxXoa(token, id) {
  const p = await pv(token); if (!p.kbnn) throw E('Phòng NV2 xử lý đề xuất bằng Duyệt hoặc Từ chối.');
  const ds = await cdtDxDoc(), x = ds.find((y) => y.id === String(id));
  if (!x || x.kbnn !== p.kbnn) throw E('Không tìm thấy đề xuất của phòng bạn.');
  if (x.st === 'duyet') throw E('Đề xuất đã được duyệt, không xóa được.');
  await cdtDxLuu(ds.filter((y) => y !== x)); return { ok: 1 };
}
// Phòng NV2 gỡ đề xuất đã từ chối khỏi danh sách của mình; phòng giao dịch vẫn thấy để sửa, gửi lại hoặc xóa
async function cdtDxAn(token, id) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 dùng được chức năng này.');
  const ds = await cdtDxDoc(), x = ds.find((y) => y.id === String(id));
  if (!x || x.st !== 'tu_choi') throw E('Chỉ gỡ được đề xuất đã bị từ chối.');
  x.an = 1; await cdtDxLuu(ds); return { ok: 1 };
}
async function cdtDxDs(token) {
  const p = await pv(token), ds = await cdtDxDoc(), rows = ds.filter((x) => p.kbnn ? x.kbnn === p.kbnn : !x.an).sort((a, b) => b.luc - a.luc);
  return { duyet: !p.kbnn, rows: rows.filter((x) => x.st === 'cho').concat(rows.filter((x) => x.st !== 'cho').slice(0, 20)) };
}
async function cdtDxDuyet(token, id, ok, ly, rec) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được duyệt.');
  const ds = await cdtDxDoc(), x = ds.find((y) => y.id === String(id)); if (!x || x.st !== 'cho') throw E('Đề xuất không còn chờ duyệt.');
  if (ok && rec) {   // THBC sửa lại nội dung đề xuất rồi duyệt
    const khoi = s(rec.khoi), lon = s(rec.cdt_lon), tt = s(rec.cdt_tt), gc = s(rec.ghi_chu);
    if (!KHOI.includes(khoi)) throw E('Chọn khối: ' + KHOI.join(' / ') + '.'); if (!lon) throw E('Chưa nhập chủ đầu tư lớn.');
    x.sua = { khoi: x.khoi, lon: x.lon, tt: x.tt, gc: x.gc }; x.khoi = khoi; x.lon = lon; x.tt = tt; x.gc = gc;
  }
  if (ok) await cdtLuu(token, null, { khoi: x.khoi, cdt_lon: x.lon, cdt_tt: x.tt, ghi_chu: x.gc });
  x.st = ok ? 'duyet' : 'tu_choi'; x.ly = s(ly); x.boi = p.ten; x.luc2 = Date.now(); await cdtDxLuu(ds); return { ok: 1 };
}
// Đề xuất tên dự án khác cả hai tên B501/TT85: phòng giao dịch nhập + bắt buộc ghi lý do → Chuyên viên THBC duyệt
async function tenDxDoc() { const r = await kvDoc('dm:tendx'); return Array.isArray(r.ds) ? r.ds : []; }
const tenDxLuu = (ds) => { xoaDem(); return tenDxLuuGoc(ds); };
const tenDxLuuGoc = (ds) => L._.db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', ['dm:tendx', JSON.stringify({ ds })]);
async function tenDxDong(ma) { const ds = await tenDxDoc(); let n = 0; ds.forEach((x) => { if (x.ma === ma && x.st === 'tu_choi' && !x.dd) { x.dd = 1; n++; } }); if (n) { await tenDxLuu(ds); _cbM.v = null; } return n; }
// Gán nhanh một chủ đầu tư trực thuộc (đã có trong Danh mục chủ đầu tư) cho nhiều dự án cùng chủ đầu tư lớn.
// Đơn vị trực thuộc đã có trong Danh mục chủ đầu tư nên cả THBC và phòng giao dịch (chỉ dự án của phòng mình) đều gán thẳng, không cần đề xuất.
async function dmTtHangLoat(token, dsMa, lon, tt) {
  const p = await pv(token); lon = s(lon); tt = s(tt);
  const mas = [...new Set((Array.isArray(dsMa) ? dsMa : String(dsMa || '').split(/[\s,;]+/)).map(s).filter(Boolean))];
  if (!mas.length) throw E('Chưa có dự án nào để gán.'); if (mas.length > 2000) throw E('Tối đa 2000 dự án mỗi lần.');
  if (!lon || !tt) throw E('Chọn chủ đầu tư lớn và chủ đầu tư trực thuộc.');
  const cat = await catTt(lon, tt);
  if (!cat) throw E('"' + tt + '" chưa có trong Danh mục chủ đầu tư dưới "' + lon + '". Hãy thêm vào Danh mục chủ đầu tư (hoặc khai nhanh trực thuộc theo xã) trước.');
  const bd = new Map((await banDo()).map((b) => [b[0], b]));
  const dich = mas.filter((m) => { const b = bd.get(m); return b && (!p.kbnn || (b[4] || '') === p.kbnn) && chuan(b[3] || b[2] || '') === chuan(lon); });
  const who = p.ten + ' (CV1953, gán nhanh trực thuộc)'; let so = 0;
  for (let i = 0; i < dich.length; i += 8) {
    await Promise.all(dich.slice(i, i + 8).map(async (m) => {
      await rpc('cv_dm_sua', { p_ma: m, p_rec: { cdt2: cat[2], cdt: cat[3] }, p_who: who, p_gh: p.kbnn || null });
      so++;
    }));
  }
  _cbM.v = null; return { so, tong: mas.length, boQua: mas.length - dich.length };
}
async function dmLonCua(token, dsMa) {   // chủ đầu tư lớn của các dự án đã chọn (để chọn đơn vị trực thuộc khi gán hàng loạt)
  const p = await pv(token), mas = new Set((Array.isArray(dsMa) ? dsMa : []).map(s)), L = new Map(), bd = await banDo();
  (Array.isArray(bd) ? bd : []).forEach((b) => { if (!mas.has(b[0]) || (p.kbnn && (b[4] || '') !== p.kbnn)) return; const l = b[3] || b[2] || ''; L.set(l, (L.get(l) || 0) + 1); });
  return { lons: [...L].map(([lon, n]) => ({ lon, n })) };
}
// "Phiên bản" dữ liệu duyệt (chủ đầu tư trực thuộc, tên dự án): máy khách hỏi định kỳ, thấy đổi thì tự tải lại, không cần thoát ra vào lại
async function dmPhienBan(token) {
  const p = await pv(token);
  return nho('pb|' + (p.kbnn || ''), 20000, () => dmPhienBanTinh(p));
}
// Dấu phiên bản nhẹ: chỉ lấy mã băm của 3 dòng kv (vài chục byte) thay vì tải cả danh sách; danh sách đề xuất đọc lại tối đa 5 phút/lần
async function dauKv(ks) {
  const d = L._.db();
  if (d.kind === 'pg') { const r = await d.q('SELECT k, md5(v) AS h FROM kv WHERE k = ANY($1)', [ks]); return r.map((x) => x.k + ':' + x.h).sort().join(','); }
  const r = await d.q('SELECT k, v FROM kv WHERE k IN (' + ks.map((_, i) => '$' + (i + 1)).join(',') + ')', ks);
  return r.map((x) => x.k + ':' + require('crypto').createHash('md5').update(String(x.v)).digest('hex')).sort().join(',');
}
async function dmPhienBanTinh(p) {
  const [a, b] = await Promise.all([dauKv(['cdt:dx', 'dm:tendx', 'dm:ver']).catch(() => ''), nho('dxpb|' + (p.kbnn || ''), 300000, () => rpcGoc('cv_dm_dx_ds', { p_kbnn: p.kbnn })).catch(() => [])]);
  const sg = a + '|' + (Array.isArray(b) ? b : []).map((x) => [x[0], x[8], x[7]].join(':')).join(',');
  return { v: require('crypto').createHash('md5').update(sg).digest('hex').slice(0, 12) };
}
async function dmTenDxGiu(token, ma) {   // phòng giao dịch đã xem đề xuất tên bị từ chối và giữ nguyên tên hiện tại
  const p = await pv(token); ma = s(ma); if (!ma) throw E('Thiếu mã dự án.'); await kiemDa(p, [ma]); await tenDxDong(ma); return { ok: 1 };
}
async function dmTenDeXuat(token, ma, tenMoi, lyDo) {
  await DOI.nap();
  const p = await pv(token); ma = s(ma); tenMoi = chuanTen(s(tenMoi)); lyDo = s(lyDo);
  if (!p.kbnn) throw E('Phòng NV2 sửa tên trực tiếp, không cần đề xuất.');
  if (!ma) throw E('Thiếu mã dự án.'); if (!tenMoi) throw E('Chưa nhập tên dự án đề xuất.'); if (tenMoi.length > 500) throw E('Tên dự án quá dài.');
  const h = (haiTen(ma) || []).map(chuanTen); const theoMot = h.length && (tenMoi === h[0] || tenMoi === h[1]);   // so sánh sau khi chuẩn hóa chính tả (thuỷ→thủy…) như tên đề xuất
  if (!theoMot && lyDo.length < 10) throw E('Bắt buộc ghi lý do tên dự án khác cả hai tên B501 và TT85 (ít nhất 10 ký tự).');
  const b = (await banDo()).find((x) => x[0] === ma); if (!b || (b[4] || '') !== p.kbnn) throw E('Dự án không thuộc phòng giao dịch của bạn.');
  if (theoMot && !lyDo) lyDo = 'Đề nghị chọn tên theo ' + (tenMoi === h[0] ? 'B501' : 'TT85');
  const ds = (await tenDxDoc()).filter((x) => !(x.ma === ma && x.st === 'cho'));
  ds.forEach((x) => { if (x.ma === ma && x.st === 'tu_choi') x.dd = 1; });   // đã chọn lại tên: hết nhắc việc bị từ chối
  const theoB = theoMot && tenMoi === h[0];
  const x = { id: Date.now() + '' + Math.floor(Math.random() * 1000), ma, ten_cu: b[1] || '', ten_moi: tenMoi, ly: lyDo, kbnn: p.kbnn, nguoi: p.ten, luc: Date.now(), st: 'cho', ly_tc: '' };
  if (theoB) {   // chọn đúng tên theo B501: áp dụng ngay, không cần Phòng NV2 duyệt (chỉ nhắc cán bộ đổi tên trên ĐTKB-GD)
    await rpc('cv_dm_sua', { p_ma: ma, p_rec: { ten_da: tenMoi }, p_who: p.ten + ' (CV1953, chọn tên theo B501)', p_gh: null });
    _cbM.v = null; x.st = 'duyet'; x.boi = 'Hệ thống (tự duyệt – chọn tên theo B501)'; x.luc2 = Date.now(); x.auto = 1;
  }
  ds.push(x); await tenDxLuu(ds.slice(-300)); return { ok: 1, tuDuyet: theoB ? 1 : 0, ten: tenMoi };
}
// Bảng kết quả các dự án phòng giao dịch chọn tên theo TT85 (đang chờ Phòng NV2 duyệt) – để xem và xuất gửi lãnh đạo
async function tenBangRows(token) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 xem được bảng này.');
  await DOI.nap();
  const cho = (await tenDxDoc()).filter((x) => x.st === 'cho' && (() => { const h = haiTen(x.ma); return h && x.ten_moi === chuanTen(h[1]); })());
  if (!cho.length) return [];
  const cb = (await kvDoc('dm:cbcq')).m || {}, ql = await cbqDoc(), tenCb = (ma) => { const c = ql.find((y) => y.ma === ma); return c ? c.ten + ' (' + c.ma + ')' : (ma || ''); };
  const goi = await goiDs(null, locChuan({}, p).o, 0, 20000), mp = new Map((goi.rows || []).map(HANG).map((x) => [x.ma_da, x]));
  return cho.sort((a, b) => (a.kbnn < b.kbnn ? -1 : a.kbnn > b.kbnn ? 1 : a.ma < b.ma ? -1 : 1)).map((x) => {
    const h = haiTen(x.ma), d = mp.get(x.ma) || {}, lon = d.cdt2 || d.cdt || '';
    return { id: x.id, kbnn: x.kbnn, cb: tenCb(cb[x.ma]), ma: x.ma, tenB: h[0], tenT: h[1], pgd: d.kbnn || x.kbnn, lon, tt: (d.cdt2 && d.cdt !== d.cdt2) ? d.cdt : '', nguoi: x.nguoi, luc: x.luc };
  });
}
async function dmTenBang(token) { return { rows: await tenBangRows(token) }; }
async function dmTenBangXuat(token) {
  const rs = await tenBangRows(token);
  const hd = ['STT', 'Phòng giao dịch', 'Cán bộ phụ trách', 'Mã dự án', 'Tên dự án theo B501', 'Tên dự án theo TT85 (phòng chọn)', 'Phòng GD (dự án)', 'Chủ đầu tư lớn', 'Chủ đầu tư trực thuộc'];
  const rows = [[{ v: 'DỰ ÁN PHÒNG GIAO DỊCH CHỌN TÊN THEO TT85 – CHỜ PHÒNG NGHIỆP VỤ 2 DUYỆT', s: 6 }], [{ v: 'Tổng số: ' + rs.length + ' dự án', s: 7 }], [], hd.map((v) => ({ v, s: 2 }))];
  rs.forEach((x, i) => rows.push([i + 1, x.kbnn, x.cb, x.ma, x.tenB, x.tenT, x.pgd, x.lon, x.tt].map((v, j) => ({ v, s: j === 0 ? 4 : 3 }))));
  const buf = XL.write({ name: 'Chon ten theo TT85', cols: [6, 22, 26, 12, 56, 56, 22, 32, 40], rows, merges: ['A1:I1'], landscape: true });
  return { name: 'Du_an_chon_ten_theo_TT85.xlsx', b64: buf.toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
// Dự án đã chọn tên theo B501 nhưng tên trên TT85 (chương trình ĐTKB-GD) còn khác: phải sửa tên trên ĐTKB-GD cho khớp B501 (phục vụ BC quyết toán niên độ).
// Tự hết khỏi danh sách khi dữ liệu TT85 mới được cập nhật và hai tên đã khớp.
async function tenSuaRows(p) {
  await DOI.nap();
  const bd = await banDo(), out = [];
  bd.forEach((b) => {
    if (p.kbnn && (b[4] || '') !== p.kbnn) return;
    const h = haiTen(b[0]); if (!h || chuanTen(s(b[1])) !== chuanTen(h[0])) return;
    out.push({ ma: b[0], ten: b[1] || '', tenB: h[0], tenT: h[1], kbnn: b[4] || '' });
  });
  return out;
}
async function tenSuaBang(token) {
  const p = await pv(token), rs = await tenSuaRows(p);
  const cb = (await kvDoc('dm:cbcq')).m || {}, ql = await cbqDoc(), tenCb = (ma) => { const c = ql.find((y) => y.ma === ma); return c ? c.ten + ' (' + c.ma + ')' : (ma || ''); };
  const cmp = (u, v) => (u < v ? -1 : u > v ? 1 : 0);
  return rs.map((x) => Object.assign(x, { cb: tenCb(cb[x.ma]) })).sort((a, b) => (!a.cb - !b.cb) || cmp(a.cb, b.cb) || cmp(a.kbnn, b.kbnn) || cmp(a.ma, b.ma));   // theo cán bộ chuyên quản (chưa phân công xếp cuối)
}
async function dmTenSuaDs(token) { return { rows: await tenSuaBang(token) }; }
async function dmTenSuaXuat(token) {
  const rs = await tenSuaBang(token);
  const hd = ['STT', 'Phòng giao dịch', 'Cán bộ phụ trách', 'Mã dự án', 'Tên dự án theo B501 (đã chọn – giữ nguyên)', 'Tên dự án hiện trên TT85 / ĐTKB-GD (cần sửa cho khớp B501)'];
  const rows = [[{ v: 'DỰ ÁN ĐÃ CHỌN TÊN THEO B501 – CẦN SỬA TÊN TRÊN CHƯƠNG TRÌNH ĐTKB-GD CHO KHỚP (phục vụ BC quyết toán niên độ)', s: 6 }], [{ v: 'Tổng số: ' + rs.length + ' dự án', s: 7 }], [], hd.map((v) => ({ v, s: 2 }))];
  rs.forEach((x, i) => rows.push([i + 1, x.kbnn.replace('Phòng giao dịch số ', 'PGD '), x.cb, x.ma, x.tenB, x.tenT].map((v, j) => ({ v, s: j === 0 ? 4 : 3 }))));
  const buf = XL.write({ name: 'Can sua ten tren DTKB-GD', cols: [6, 22, 26, 12, 60, 60], rows, merges: ['A1:F1'], landscape: true });
  return { name: 'Du_an_can_sua_ten_tren_DTKB-GD.xlsx', b64: buf.toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
async function tenDxTuDuyetB501() {   // đề xuất cũ đang chờ mà phòng đã chọn tên theo B501: áp dụng luôn
  await DOI.nap(); const all = await tenDxDoc(); let n = 0;
  for (const x of all) { const h = x.st === 'cho' ? haiTen(x.ma) : null; if (h && x.ten_moi === chuanTen(h[0])) { await rpc('cv_dm_sua', { p_ma: x.ma, p_rec: { ten_da: x.ten_moi }, p_who: x.nguoi + ' (CV1953, chọn tên theo B501)', p_gh: null }); x.st = 'duyet'; x.boi = 'Hệ thống (tự duyệt – chọn tên theo B501)'; x.luc2 = Date.now(); x.auto = 1; n++; } }
  if (n) { await tenDxLuu(all); _cbM.v = null; } return n;
}
// Thông báo cho Chuyên viên THBC: các cập nhật của phòng giao dịch đang chờ phê duyệt
async function demCho() { return nho('cho', 60000, demChoTinh); }
async function demChoTinh() {   // các mục đang chờ Phòng NV2 duyệt (mỗi mục có khóa riêng để biết mục nào đã báo)
  const it = [], dv = (x) => String((x && x.kbnn) || '').replace('Phòng giao dịch số ', 'PGD ');
  const [a, b, c, d] = await Promise.all([   // 4 nguồn đọc song song cho nhanh
    cdtDxDoc().catch(() => []), rpc('cv_dm_dx_ds', { p_kbnn: null }).catch(() => []), tenDxDoc().catch(() => []), kvDoc('gopy').catch(() => ({}))]);
  (Array.isArray(a) ? a : []).forEach((x) => { if (x.st === 'cho' && !x.an) it.push({ k: 'c' + x.id + '@' + (x.luc || 0), loai: 'cdt', dv: dv(x), luc: x.luc }); });
  (Array.isArray(b) ? b : []).forEach((x) => { if (x[8] === 'cho') it.push({ k: 't' + x[0] + '|' + x[6] + '@' + (x[7] || ''), loai: 'tt', dv: dv({ kbnn: x[6] }), luc: Date.parse(x[7]) || 0 }); });
  (Array.isArray(c) ? c : []).forEach((x) => { if (x.st === 'cho') it.push({ k: 'n' + x.id + '@' + (x.luc || 0), loai: 'ten', dv: dv(x), luc: x.luc }); });
  ((d && Array.isArray(d.ds)) ? d.ds : []).filter((x) => !x.tl).forEach((x) => it.push({ k: 'g' + (x.id || x.luc || s(x.nd).slice(0, 40)), loai: 'gy', dv: dv(x), luc: x.luc }));
  return it;
}
async function thongBaoCho(token) {
  const p = await pv(token); if (p.kbnn) return { ap: false };
  const it = await demCho(), n = (l) => it.filter((x) => x.loai === l).length, dv = new Set(it.filter((x) => x.loai !== 'gy' && x.dv).map((x) => x.dv));
  return { ap: true, cdt: n('cdt'), tt: n('tt'), ten: n('ten'), gy: n('gy'), tong: it.length, dv: [...dv].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })) };
}
async function dmTenDxDs(token) {
  { const p0 = await pv(token); if (!p0.kbnn) { try { await tenDxTuDuyetB501(); } catch (e) { /* không chặn việc xem danh sách */ } } }
  const p = await pv(token), ds = (await tenDxDoc()).filter((x) => !p.kbnn || x.kbnn === p.kbnn).sort((a, b) => b.luc - a.luc);
  return { duyet: !p.kbnn, rows: ds.filter((x) => x.st === 'cho').concat(ds.filter((x) => x.st !== 'cho').slice(0, 20)) };
}
async function dmTenDxDuyet(token, id, ok, ly) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được duyệt.');
  const ds = await tenDxDoc(), x = ds.find((y) => y.id === String(id)); if (!x || x.st !== 'cho') throw E('Đề xuất không còn chờ duyệt.');
  if (ok) await dmSua(token, x.ma, { ten_da: x.ten_moi });
  x.st = ok ? 'duyet' : 'tu_choi'; x.ly_tc = s(ly); x.boi = p.ten; x.luc2 = Date.now(); await tenDxLuu(ds); return { ok: 1, ma: x.ma, ten: x.ten_moi };
}
async function cdtXuat(token, kieu) {
  const d = await cdtDs(token), lon = kieu === 'lon';   // 'lon': chỉ chủ đầu tư lớn; còn lại: gồm cả trực thuộc (trực thuộc xếp thụt vào dưới chủ đầu tư lớn)
  const pgdNg = (ks) => { const a = Object.keys(ks || {}), nv = a.some((k) => /Nghiệp vụ 2/i.test(k)), so = a.filter((k) => !/Nghiệp vụ/i.test(k)).map((k) => (String(k).match(/(\d+)\s*$/) || [])[1]).filter(Boolean).map(Number).sort((x, y) => x - y); return [nv ? 'NV2' : '', so.length ? 'PGD ' + so.join(', ') : ''].filter(Boolean).join(', '); };
  const nhom = [], idx = new Map();   // d.rows đã được sắp: khối → chủ đầu tư lớn A→Z → trực thuộc
  d.rows.forEach((x) => { const k = x.khoi + '|' + x.lon; let g = idx.get(k); if (!g) { g = { khoi: x.khoi, lon: x.lon, own: null, tt: [], so: 0, pgd: {}, cb: new Set() }; idx.set(k, g); nhom.push(g); } if (x.tt) g.tt.push(x); else g.own = x; g.so += x.so; (x.cb || []).forEach((c) => g.cb.add(c)); Object.keys(x.pgd).forEach((q) => { g.pgd[q] = (g.pgd[q] || 0) + x.pgd[q]; }); });
  const ghiChu = (x) => (x && x.ghi_chu) || '';   // Biểu 1953 không tính chủ đầu tư trực thuộc nên không ghi chú "thiếu dòng biểu"
  const hd = lon ? ['STT', 'Chủ đầu tư lớn', 'Số đơn vị trực thuộc', 'Số dự án', 'Phòng giao dịch'] : ['STT', 'Chủ đầu tư (lớn / trực thuộc)', 'Số dự án', 'Phòng giao dịch', 'Cán bộ chuyên quản', 'Ghi chú'];
  const W = hd.length, rows = [[{ v: 'DANH MỤC CHỦ ĐẦU TƯ' + (lon ? ' (CHỦ ĐẦU TƯ LỚN)' : ' (GỒM CHỦ ĐẦU TƯ TRỰC THUỘC)') + (d.phong ? ' – ' + d.phong.toUpperCase() : ''), s: 6 }], [], hd.map((v) => ({ v, s: 2 }))], merges = ['A1:' + String.fromCharCode(64 + W) + '1'];
  const num = (v) => ({ v, s: 4 });
  [['Khối tỉnh', 'I. KHỐI TỈNH'], ['', 'II. KHỐI XÃ, PHƯỜNG']].forEach((kh, ki) => {
    const gs = nhom.filter((g) => (ki === 0) === /tỉnh/i.test(g.khoi || ''));
    if (!gs.length) return;
    rows.push([{ v: kh[1] + ' – ' + gs.length + ' chủ đầu tư lớn, ' + gs.reduce((s, g) => s + g.so, 0).toLocaleString('vi-VN') + ' dự án', s: 8 }].concat(Array(W - 1).fill({ v: '', s: 8 }))); merges.push('A' + rows.length + ':' + String.fromCharCode(64 + W) + rows.length);
    gs.forEach((g, i) => {
      if (lon) { rows.push([{ v: i + 1, s: 4 }, { v: g.lon, s: 9 }, num(g.tt.length), num(g.so), { v: pgdNg(g.pgd), s: 3 }]); return; }
      rows.push([{ v: i + 1, s: 4 }, { v: g.lon + (g.tt.length ? '  (' + g.tt.length + ' đơn vị trực thuộc)' : ''), s: 9 }, { v: g.so, s: 10 }, { v: pgdNg(g.pgd), s: 9 }, { v: [...g.cb].sort().join(', '), s: 9 }, { v: ghiChu(g.own), s: 9 }]);
      g.tt.forEach((x) => rows.push([{ v: '', s: 3 }, { v: '– ' + x.tt, s: 3 }, num(x.so), { v: pgdNg(x.pgd), s: 3 }, { v: (x.cb || []).join(', '), s: 3 }, { v: ghiChu(x), s: 3 }]));
    });
  });
  { const tg = nhom.reduce((s, g) => s + g.so, 0), tt = nhom.reduce((s, g) => s + g.tt.length, 0), L = 'TỔNG CỘNG (' + nhom.length + ' chủ đầu tư lớn, ' + tt + ' đơn vị trực thuộc)';
    rows.push(lon ? [{ v: '', s: 8 }, { v: L, s: 8 }, { v: tt, s: 8 }, { v: tg, s: 8 }, { v: '', s: 8 }] : [{ v: '', s: 8 }, { v: L, s: 8 }, { v: tg, s: 8 }, { v: '', s: 8 }, { v: '', s: 8 }, { v: '', s: 8 }]); }
  const buf = XL.write({ name: 'Danh muc chu dau tu', cols: lon ? [6, 56, 16, 14, 30] : [6, 62, 12, 24, 26, 30], rows, merges, landscape: true });
  return { name: lon ? 'Danh_muc_chu_dau_tu_lon.xlsx' : 'Danh_muc_chu_dau_tu_gom_truc_thuoc.xlsx', b64: buf.toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
async function banDo() { return (await rpc('cv_dm_ban_do', {})) || []; }
// Ghi chú hoàn thiện (ngắn gọn, đọc được ngay trong file Excel): nguồn tên B501/TT85, xác nhận theo dõi, trực thuộc, CTMT
function ghiChuHt(x, HX, bq, CM) {
  const n = [], so = DOI.ss()[x.ma_da], h = HX[x.ma_da], ct = CM.get(x.ma_da) || {};
  if (so) {
    if (so.s === 'BT') {
      if (so.x === 'Khớp') n.push('Tên khớp B501 và TT85');
      else if (KHAC_TEN[so.x]) { const a = chuanTen(x.ten_da); n.push('Tên B501 khác TT85 – đã chọn tên theo ' + (a === chuanTen(so.b) ? 'B501' : (a === chuanTen(so.t) ? 'TT85' : 'nội dung sửa tay'))); }
      else n.push('Tên chỉ lệch nhẹ giữa B501 và TT85 (hoa/thường, dấu câu) – lấy theo B501');
    } else if (so.s === 'B') n.push('Tên theo B501, không có trong TT85' + (h && h.tn === 'theo' ? ' – vẫn đưa vào theo dõi' : ''));
    else n.push('Tên theo TT85, không có trong B501' + (h && h.tn === 'theo' ? ' – vẫn đưa vào theo dõi' : ''));
  }
  if (h && h.tn === 'tam') n.push('Tạm chưa theo dõi' + (h.st === 'cho' ? ' (chờ Phòng NV2 xác nhận)' : '') + (h.ly ? ': ' + h.ly : ''));
  if (bq[x.ma_da]) n.push('Không thuộc đơn vị trực thuộc nào');
  if (ct.k) n.push('CTMT khác' + (ct.kt ? ': ' + ct.kt : ' – chưa có tên'));
  return n.join('; ');
}
async function dmXuat(token, loc) {
  const p = await pv(token), { kbnn, o } = locChuan(loc, p);
  const r = await goiDs(kbnn, o, 0, 20000); let ds = (r.rows || []).map(HANG);
  await DOI.nap(); const CM = await ctmtMap(), cbm = (await kvDoc('dm:cbcq')).m || {}, cbn = new Map((await cbqDoc()).map((c) => [c.ma, c.ten + ' (' + c.ma + ')'])), HX = await htDoc(), bq = (await kvDoc('dm:ttbq')).m || {};
  if (loc && loc.sach) { const ex = await canhBaoMa(token, kbnn); ds = ds.filter((x) => !ex.has(x.ma_da)).filter((x) => { const c = CM.get(x.ma_da); return !(c && c.k && !c.kt); }); }   // giống màn hình Tra cứu: chỉ dự án đã hoàn thiện
  if (loc && loc.cb === '__none') ds = ds.filter((x) => !cbm[x.ma_da]); else if (loc && loc.cb) ds = ds.filter((x) => cbm[x.ma_da] === s(loc.cb));
  await require('./dmdyn').nap();
  const ORD = new Map(); DMB.forEach((o, i) => { const k = BT.chuan(o.ten || o.b || ''); if (k && !ORD.has(k)) ORD.set(k, i); });
  const vb = (v) => { const r = ORD.get(BT.chuan(v || '')); return r == null ? 1e9 : r; }, pr = (k) => /Nghiệp vụ 2/i.test(k || '') ? 0 : (parseInt((String(k || '').match(/(\d+)\s*$/) || [])[1], 10) || 999), vi = (a, b) => String(a || '').localeCompare(String(b || ''), 'vi', { numeric: true });
  ds.sort((a, b) => pr(a.kbnn) - pr(b.kbnn) || vb(a.cdt2 || a.cdt) - vb(b.cdt2 || b.cdt) || vi(a.cdt2 || a.cdt, b.cdt2 || b.cdt) || ((a.cdt2 && a.cdt !== a.cdt2) ? 1 : 0) - ((b.cdt2 && b.cdt !== b.cdt2) ? 1 : 0) || vb(a.cdt) - vb(b.cdt) || vi(a.cdt, b.cdt) || vi(a.ma_da, b.ma_da));   // Phòng NV2 trước, rồi các phòng giao dịch 17→27; trong phòng: chủ đầu tư lớn theo thứ tự biểu 1953, trực thuộc ngay dưới, rồi mã dự án
  const hd = ['STT', 'Phòng giao dịch', 'Mã dự án', 'Tên dự án', 'Chủ đầu tư lớn', 'Chủ đầu tư trực thuộc', 'Cán bộ chuyên quản', 'Chương trình mục tiêu', 'Ghi chú hoàn thiện'];
  const W = [6, 20, 11, 64, 22, 44, 28, 30, 66], dong = (cells) => { const n = Math.max(...cells.map((v, k) => Math.max(1, Math.ceil(String(v == null ? '' : v).length * 1.08 / (W[k] - 2))))); const r = cells.map((v, k) => ({ v, s: [0, 2].includes(k) ? 26 : 3 })); r.ht = Math.max(24, n * 15.5 + 8); return r; };   // chiều cao dòng theo nội dung dài nhất, có đệm trên dưới; cột ngắn chỉ một dòng
  const rows = [[{ v: 'DANH MỤC DỰ ÁN' + (kbnn ? ' – ' + kbnn.toUpperCase() : ''), s: 6 }], [{ v: 'Ghi chú hoàn thiện: nguồn tên dự án (B501 / TT85), xác nhận đưa vào theo dõi, đơn vị trực thuộc, chương trình mục tiêu khác.', s: 7 }], hd.map((v) => ({ v, s: 2 }))];
  rows[2].ht = 30;
  ds.forEach((x, i) => { const c = CM.get(x.ma_da) || {}, ctmt = [[c.ma, c.k].filter(Boolean).join('; '), c.nhan || ''].filter(Boolean).join(' · '); rows.push(dong([i + 1, String(x.kbnn || '').replace('Phòng giao dịch số ', 'Phòng giao dịch '), x.ma_da, x.ten_da, x.cdt2 || x.cdt, (x.cdt2 && x.cdt !== x.cdt2) ? x.cdt : (thieuTtXa(x) && !bq[x.ma_da] ? 'THIẾU – đề nghị bổ sung' : ''), cbn.get(cbm[x.ma_da]) || '', ctmt, ghiChuHt(x, HX, bq, CM) + (thieuTtXa(x) && !bq[x.ma_da] ? (ghiChuHt(x, HX, bq, CM) ? '; ' : '') + 'Khối xã: thiếu chủ đầu tư trực thuộc, đề nghị bổ sung' : '')])); });
  const buf = XL.write({ name: 'Danh muc du an', cols: W, rows, merges: ['A1:I1', 'A2:I2'], landscape: true });
  return { name: 'Danh_muc_du_an.xlsx', b64: buf.toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
// Đề xuất phòng GD: theo mã kho bạc ở file B501 (lib/de_xuat.json). Đề xuất chủ đầu tư: chỉ khi tên dự án có tên xã/phường duy nhất và xã đó vẫn giao dịch ở đúng phòng suy ra từ B501.
const MA_PGD = { 2461: 'Phòng Nghiệp vụ 2', 2465: 'Phòng giao dịch số 17', 2466: 'Phòng giao dịch số 18', 2462: 'Phòng giao dịch số 19', 2470: 'Phòng giao dịch số 20', 2471: 'Phòng giao dịch số 21', 2472: 'Phòng giao dịch số 22', 2473: 'Phòng giao dịch số 23', 2474: 'Phòng giao dịch số 24', 2475: 'Phòng giao dịch số 25', 2476: 'Phòng giao dịch số 26', 2477: 'Phòng giao dịch số 27' };
async function dmXuatDeXuat(token) {
  const p = await pv(token); if (p.kbnn) throw E('Chỉ Phòng NV2 được xuất danh mục đề xuất.');
  const dx = require('./de_xuat.json'), ci = await ctInfo();
  const r = await goiDs(null, locChuan({}, p).o, 0, 20000), ds = (r.rows || []).map(HANG);
  // phòng giao dịch chính của từng xã/phường (theo các dự án đã có)
  const dem = {}; ds.forEach((x) => { const c = x.cdt2 || x.cdt; if (x.kbnn && /^(Xã|Phường) /.test(c)) { (dem[c] = dem[c] || {})[x.kbnn] = ((dem[c] || {})[x.kbnn] || 0) + 1; } });
  const chinh = {}; Object.keys(dem).forEach((c) => { chinh[c] = Object.keys(dem[c]).sort((a, b) => dem[c][b] - dem[c][a])[0]; });
  const xa = Object.keys(chinh).map((c) => ({ c, re: new RegExp('(?:^|[^\\p{L}])(?:xã|phường|thị trấn|tt\\.?)\\s+' + c.replace(/^(Xã|Phường) /, '').toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\d])', 'iu') }));
  const SS = await DOI.nap(), nt = (v) => String(v || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const hd = ['STT', 'Mã dự án', 'Tên dự án (trên web)', 'Chủ đầu tư lớn', 'Chủ đầu tư trực thuộc', 'KBNN giao dịch', 'Tính chất dự án', 'Chương trình mục tiêu', 'ĐỀ XUẤT: KBNN giao dịch', 'ĐỀ XUẤT: Chủ đầu tư lớn', 'Căn cứ đề xuất', 'Cần rà soát', 'Tên theo B501 (để đối chiếu)', 'Có ở B501', 'Có ở TT85', 'So sánh tên với B501', 'Tên TT85 gốc (khi khác)', 'KBNN theo TT85 (mã mở TK)', 'KBNN web so với TT85'];
  const rows = [[{ v: 'DANH MỤC DỰ ÁN CÓ SỐ LIỆU – ĐỐI CHIẾU B501 / TT85 VÀ ĐỀ XUẤT HOÀN THIỆN (xem trước, chưa sửa trên web)', s: 6 }], [{ v: 'Các cột "ĐỀ XUẤT" chỉ điền cho dự án thiếu phòng giao dịch / chủ đầu tư. Dự án nghi sai tên, thiếu thông tin được GIỮ NGUYÊN và ghi ở cột "Cần rà soát".', s: 7 }], [], hd.map((v) => ({ v, s: 2 }))];
  const dem2 = { lech: 0, pgd: 0, pgdCao: 0, cdtCao: 0, cdtThap: 0, giu: 0, rs: 0 }, cnt = { BT: 0, B: 0, T: 0, khong: 0, khop: 0, khac: 0 };
  const khoiCua = (c) => (/^(Xã|Phường|Thị trấn) /.test(c || '') ? 'Khối xã, phường' : 'Khối tỉnh');
  const nhomCdt = {}, nhomPgd = {}, khacTen = [], webKhongB = [], inDb = new Set(), PG = Object.keys(MA_PGD).map((k) => MA_PGD[k]);
  const loai = { khong: 0, bKhong: 0 }; let stt = 0;
  ds.forEach((x) => {
    inDb.add(x.ma_da);
    const s0 = SS[x.ma_da];
    if (!s0) { loai.khong++; return; }
    if (!s0.n && !s0.ta && !s0.tl) { loai.bKhong++; return; }
    const i = stt++;
    const nhan = [], cc = [], d1 = dx.pgd[x.ma_da], ss = SS[x.ma_da]; let dPgd = '', dCdt = '', b501 = '', soTen = '', tt85g = '';
    const cdtL = x.cdt2 || x.cdt, cdtT = (x.cdt2 && x.cdt !== x.cdt2) ? x.cdt : '';
    if (!x.kbnn) {
      if (s0.k && s0.k.length === 1 && MA_PGD[s0.k[0]] && !(d1 && d1.ma && d1.ma.length === 1 && MA_PGD[d1.ma[0]])) { dPgd = MA_PGD[s0.k[0]]; cc.push('Phòng GD: TT85, mã KBNN mở TK ' + s0.k[0]); dem2.pgd++; }
      else if (d1 && d1.ma && d1.ma.length === 1 && MA_PGD[d1.ma[0]]) { dPgd = MA_PGD[d1.ma[0]]; cc.push('Phòng GD: B501 ' + d1.src + ', mã kho bạc ' + d1.ma[0]); dem2.pgd++; }
      else if (d1 && d1.ma && d1.ma.length > 1) cc.push('B501 có nhiều mã kho bạc (' + d1.ma.join(', ') + ') – cần chọn tay');
      else if (d1) cc.push('B501 ' + d1.src + ' không có mã kho bạc – cần xác định phòng GD'); else cc.push('Không tìm thấy trong 2 file B501 – cần xác định phòng GD');
      nhan.push('Thiếu phòng giao dịch');
    }
    if (!cdtL) {
      nhan.push('Thiếu chủ đầu tư');
      const kq = xa.filter((a) => a.re.test(x.ten_da)).map((a) => a.c);
      if (kq.length === 1) {
        const pd = dPgd || x.kbnn;
        if (pd && chinh[kq[0]] === pd) { dCdt = kq[0]; cc.push('Chủ đầu tư: tên dự án có "' + kq[0] + '", xã này giao dịch tại ' + pd + ' (khớp mã kho bạc) – độ tin cậy cao'); dem2.cdtCao++; }
        else { cc.push('Tên dự án có "' + kq[0] + '" nhưng phòng GD không khớp (xã này thường ở ' + chinh[kq[0]] + ') – cần kiểm tra, chưa đề xuất'); dem2.cdtThap++; }
      } else if (kq.length > 1) { cc.push('Tên dự án nhắc nhiều xã/phường (' + kq.join(', ') + ') – cần chọn tay'); dem2.cdtThap++; }
      else cc.push('Không nhận diện được chủ đầu tư từ tên dự án – để trống');
    } else if (!ci.mau.get(chuan(x.cdt)) || !ci.mau.get(chuan(x.cdt2))) nhan.push('Chủ đầu tư không có trong danh mục chuẩn');
    if (!x.ten_da) nhan.push('Thiếu tên dự án');
    const g = dx.giu[x.ma_da]; if (g) { nhan.push('Tên nghi sai (độ giống với B501 chỉ ' + Math.round(g.g * 100) + '%) – giữ nguyên'); b501 = g.t; dem2.giu++; }
    // đối chiếu B501 / TT85
    const coB = ss && (ss.s === 'BT' || ss.s === 'B'), coT = ss && (ss.s === 'BT' || ss.s === 'T');
    if (!ss) { cnt.khong++; soTen = 'Không có trong B501 và TT85'; nhan.push('Không có ở B501 và TT85'); webKhongB.push([x, 'Không có ở cả B501 và TT85']); }
    else if (ss.s === 'T') { cnt.T++; soTen = 'Chỉ có ở TT85 (B501 không có)'; webKhongB.push([x, 'Chỉ có ở TT85' + (ss.ph ? ' (phần ' + ss.ph + ')' : '') + ' – ' + (ss.dg || '')]); }
    else {
      cnt[ss.s]++; b501 = b501 || ss.b || '';
      if (nt(ss.b) === nt(x.ten_da)) { soTen = 'Khớp B501'; cnt.khop++; b501 = g ? b501 : ''; }
      else { cnt.khac++; soTen = 'Khác B501' + (ss.g != null ? ' (độ giống ' + Math.round(ss.g * 100) + '%)' : ''); tt85g = ss.t || ''; b501 = ss.b || ''; khacTen.push([x, ss, soTen]); if (!g) nhan.push('Tên web khác tên B501'); }
    }
    if (nhan.length) dem2.rs++;
    const kt = (ss && ss.k || []).map((c) => (MA_PGD[c] || c)).join('; ');
    const lech = !x.kbnn || !(ss && ss.k && ss.k.length) ? '' : (ss.k.some((c) => MA_PGD[c] === x.kbnn) ? 'Khớp' : 'LỆCH: web ' + x.kbnn + ' ≠ TT85 ' + kt);
    if (lech.indexOf('LỆCH') === 0) { nhan.push('KBNN trên web lệch TT85'); dem2.lech++; }
    // thống kê theo CĐT và KBNN
    const kg = cdtL || '(chưa có chủ đầu tư)', k2 = kg + '|' + cdtT, kp = x.kbnn || '(chưa có phòng GD)';
    const o = nhomCdt[k2] = nhomCdt[k2] || { lon: kg, tt: cdtT, khoi: cdtL ? khoiCua(cdtL) : '', so: 0, p: {}, b: 0, kb: 0, khac: 0 };
    o.so++; o.p[kp] = (o.p[kp] || 0) + 1; if (coB) o.b++; else o.kb++; if (soTen.indexOf('Khác') === 0) o.khac++;
    const q = nhomPgd[kp] = nhomPgd[kp] || { so: 0, bt: 0, b: 0, t: 0, kh: 0, khop: 0, khac: 0, cdt: new Set(), thieuCdt: 0 };
    q.so++; if (ss && ss.s === 'BT') q.bt++; else if (ss && ss.s === 'B') q.b++; else if (ss && ss.s === 'T') q.t++; else q.kh++; if (soTen === 'Khớp B501') q.khop++; if (soTen.indexOf('Khác') === 0) q.khac++; if (cdtL) q.cdt.add(cdtL); else q.thieuCdt++;
    const nb = (v, j) => ({ v, s: j === 0 ? 4 : ((j === 8 || j === 9) && v ? 8 : 3) });
    rows.push([i + 1, x.ma_da, x.ten_da, cdtL, cdtT, x.kbnn, x.dac_thu, x.ctmt, dPgd, dCdt, cc.join('; '), nhan.join('; '), b501, coB ? 'Có' : 'Không', coT ? (ss.ta ? 'Có' : 'Có (chỉ dư tạm ứng)') : 'Không', soTen, tt85g, kt, lech].map(nb));
  });
  // Sheet theo chủ đầu tư
  const hdC = ['STT', 'Khối', 'Chủ đầu tư lớn', 'Chủ đầu tư trực thuộc', 'Tổng số dự án'].concat(PG, ['(chưa có phòng GD)', 'Có ở B501', 'Không có ở B501', 'Tên khác B501']);
  const cd = Object.keys(nhomCdt).map((k) => nhomCdt[k]).sort((a, b) => (a.khoi < b.khoi ? -1 : a.khoi > b.khoi ? 1 : a.lon.localeCompare(b.lon, 'vi') || a.tt.localeCompare(b.tt, 'vi')));
  const rC = [[{ v: 'DỰ ÁN THEO TỪNG CHỦ ĐẦU TƯ VÀ PHÒNG GIAO DỊCH (theo danh mục trên web)', s: 6 }], [], hdC.map((v) => ({ v, s: 2 }))];
  cd.forEach((o, i) => rC.push([i + 1, o.khoi, o.lon, o.tt, o.so].concat(PG.map((p) => o.p[p] || 0), [o.p['(chưa có phòng GD)'] || 0, o.b, o.kb, o.khac]).map((v, j) => ({ v, s: j >= 4 ? 4 : 3 }))));
  // Sheet theo KBNN
  const rP = [[{ v: 'DỰ ÁN THEO PHÒNG GIAO DỊCH – ĐỐI CHIẾU B501 / TT85', s: 6 }], [], ['Phòng giao dịch', 'Tổng số dự án', 'Số chủ đầu tư', 'Có ở cả B501 và TT85', 'Chỉ có ở B501', 'Chỉ có ở TT85', 'Không có ở cả hai', 'Tên khớp B501', 'Tên khác B501', 'Dự án chưa có chủ đầu tư'].map((v) => ({ v, s: 2 }))];
  PG.concat(['(chưa có phòng GD)']).concat(Object.keys(nhomPgd).filter((k) => PG.indexOf(k) < 0 && k !== '(chưa có phòng GD)')).filter((k) => nhomPgd[k]).forEach((k) => { const q = nhomPgd[k]; rP.push([k, q.so, q.cdt.size, q.bt, q.b, q.t, q.kh, q.khop, q.khac, q.thieuCdt].map((v, j) => ({ v, s: j === 0 ? 3 : 4 }))); });
  // Sheet tên khác B501
  const rK = [[{ v: 'DỰ ÁN CÓ TÊN TRÊN WEB KHÁC TÊN TRONG B501', s: 6 }], [], ['STT', 'Mã dự án', 'Tên trên web', 'Tên theo B501', 'Tên TT85 gốc', 'Độ giống', 'Loại khác biệt', 'Chủ đầu tư lớn', 'KBNN giao dịch'].map((v) => ({ v, s: 2 }))];
  khacTen.sort((a, b) => (a[1].g == null ? 1 : a[1].g) - (b[1].g == null ? 1 : b[1].g)).forEach((e, i) => rK.push([i + 1, e[0].ma_da, e[0].ten_da, e[1].b, e[1].t || '', e[1].g == null ? '' : Math.round(e[1].g * 100) + '%', e[1].x || '', e[0].cdt2 || e[0].cdt, e[0].kbnn].map((v, j) => ({ v, s: j === 0 ? 4 : 3 }))));
  // B501 có - web không có
  const rB = [[{ v: 'DỰ ÁN CÓ TRONG B501 NHƯNG CHƯA CÓ TRONG DANH MỤC TRÊN WEB', s: 6 }], [], ['STT', 'Mã dự án', 'Tên dự án (B501)', 'File B501', 'Có ở TT85', 'Đánh giá', 'Lý do'].map((v) => ({ v, s: 2 }))];
  Object.keys(SS).filter((m) => SS[m].s !== 'T' && SS[m].n && !inDb.has(m)).forEach((m, i) => rB.push([i + 1, m, SS[m].b, SS[m].f || '', SS[m].s === 'BT' ? 'Có' : 'Không', SS[m].dg || '', SS[m].ly || ''].map((v, j) => ({ v, s: j === 0 ? 4 : 3 }))));
  // Web có - B501 không có (TT85 có hoặc không)
  const rW = [[{ v: 'DỰ ÁN CÓ TRÊN WEB NHƯNG KHÔNG CÓ TRONG B501', s: 6 }], [], ['STT', 'Mã dự án', 'Tên dự án (trên web)', 'Chủ đầu tư lớn', 'Chủ đầu tư trực thuộc', 'KBNN giao dịch', 'Tình trạng'].map((v) => ({ v, s: 2 }))];
  webKhongB.forEach((e, i) => rW.push([i + 1, e[0].ma_da, e[0].ten_da, e[0].cdt2 || e[0].cdt, (e[0].cdt2 && e[0].cdt !== e[0].cdt2) ? e[0].cdt : '', e[0].kbnn, e[1]].map((v, j) => ({ v, s: j === 0 ? 4 : 3 }))));
  const soB = Object.keys(SS).filter((m) => SS[m].s !== 'T' && SS[m].n && !inDb.has(m)).length;
  const tt = [[{ v: 'TÓM TẮT', s: 6 }], [], ['Tổng số dự án trong danh mục trên web', ds.length], ['Loại bỏ: không có ở cả B501 và TT85', loai.khong], ['Loại bỏ: B501 = 0 và TT85 không có số liệu (kể cả dư tạm ứng)', loai.bKhong], ['Số dự án giữ lại trong file này', stt], ['  Có ở cả B501 và TT85 (gồm các dự án B501 = 0 nhưng có ở TT85)', cnt.BT], ['  Chỉ có ở B501 (không có ở TT85)', cnt.B], ['  Chỉ có ở TT85 (không có ở B501)', cnt.T], ['Tên trên web khớp B501', cnt.khop], ['Tên trên web khác B501 (sheet "Ten khac B501")', cnt.khac], ['Dự án có số liệu trong B501 nhưng chưa có trên web (sheet "B501 co - web khong")', soB], ['Dự án thiếu phòng GD được đề xuất theo mã kho bạc B501', dem2.pgd], ['Dự án thiếu chủ đầu tư được đề xuất (độ tin cậy cao)', dem2.cdtCao], ['Dự án thiếu chủ đầu tư có gợi ý nhưng cần kiểm tra', dem2.cdtThap], ['Dự án nghi sai tên (giữ nguyên)', dem2.giu], ['Dự án có KBNN trên web lệch với TT85', dem2.lech], ['Dự án có ít nhất một mục cần rà soát', dem2.rs]].map((r, i) => (i < 2 ? r : [{ v: r[0], s: 3 }, { v: r[1], s: 4 }]));
  const nC = hdC.length, col = (n) => String.fromCharCode(64 + n);
  const buf = XL.writeMulti([
    { name: 'Danh muc tong the', cols: [6, 12, 60, 36, 36, 22, 16, 18, 22, 34, 60, 50, 60, 10, 10, 26, 50, 26, 34], rows, merges: ['A1:S1', 'A2:S2'], landscape: true },
    { name: 'Theo chu dau tu', cols: [6, 16, 40, 38, 10].concat(PG.map(() => 11), [12, 11, 12, 11]), rows: rC, merges: ['A1:' + col(nC) + '1'], landscape: true },
    { name: 'Theo phong GD', cols: [24, 12, 12, 14, 12, 12, 12, 12, 12, 14], rows: rP, merges: ['A1:J1'], landscape: true },
    { name: 'Ten khac B501', cols: [6, 12, 60, 60, 50, 10, 30, 36, 22], rows: rK, merges: ['A1:I1'], landscape: true },
    { name: 'B501 co - web khong', cols: [6, 12, 70, 16, 10, 16, 50], rows: rB, merges: ['A1:G1'], landscape: true },
    { name: 'Web co - B501 khong', cols: [6, 12, 60, 36, 36, 22, 50], rows: rW, merges: ['A1:G1'], landscape: true },
    { name: 'Tom tat', cols: [72, 14], rows: tt, merges: ['A1:B1'], landscape: false }]);
  return { name: 'Danh_muc_du_an_tong_the.xlsx', b64: buf.toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}

/* ---------- Tài khoản quản trị (vt 'AD'): không xem/sửa số liệu, chỉ quản trị hệ thống ---------- */
async function adQ(token) { const q = await L.quyen(token, null, true); if (!q.ad) throw E('Chỉ tài khoản quản trị mới dùng được chức năng này.');
  if (String(q.tk.ma).toLowerCase() === 'bc1953') throw E('Hãy đổi mật khẩu mặc định của tài khoản quản trị trước (nút "Đổi mật khẩu" ở góc trên).'); return q; }
const MA_MD = ['123456', 'bc1953'];   // mật khẩu mặc định: người dùng đổi rồi thì không còn nằm trong danh sách này, và màn hình quản trị không hiện mật khẩu riêng của họ
async function adDs(token) {
  await adQ(token);
  const uu = { TH: 0, NV2: 1, PGD: 2 }, ds = require('./common').DS_PGD;
  const rv = (a) => a.ten === 'Chuyên viên THBC' ? 0 : (/Người lập biểu/.test(a.ten) ? 1 : (/Kế toán trưởng/.test(a.ten) ? 2 : 3));   // cùng thứ tự với màn hình đăng nhập
  return (await L._.db().q('SELECT ten,vt,donvi,cv,hoten,ma FROM accounts')).filter((a) => a.vt !== 'AD' && a.vt !== 'NV2' && !(a.vt === 'PGD' && !a.donvi) && a.ten !== require('./common').TK_NV2_LD)   // ẩn tài khoản cũ không còn dùng để đăng nhập
    .map((a) => ({ ten: a.ten, vt: a.vt, donvi: a.donvi || (a.vt === 'PGD' ? a.ten : ''), cv: a.cv || '', hoten: a.hoten || '', ma: a.ma || '', macdinh: MA_MD.includes(String(a.ma).toLowerCase()) }))
    .sort((a, b) => ((a.donvi === 'Phòng Nghiệp vụ 2' || a.vt === 'TH') ? 0 : 1) - ((b.donvi === 'Phòng Nghiệp vụ 2' || b.vt === 'TH') ? 0 : 1) || (uu[a.vt] ?? 9) - (uu[b.vt] ?? 9) || ds.indexOf(a.donvi) - ds.indexOf(b.donvi) || rv(a) - rv(b) || (a.ten < b.ten ? -1 : 1));
}
async function adDatMa(token, ten, ma) {
  const q = await adQ(token); ten = s(ten); ma = s(ma);
  if (!/^[A-Za-z0-9]{6,12}$/.test(ma)) throw E('Mật khẩu gồm 6 đến 12 ký tự chữ hoặc số, không dấu, không khoảng trắng.');
  const r = await L._.db().q('SELECT vt FROM accounts WHERE ten=$1', [ten]);
  if (!r.length || r[0].vt === 'AD') throw E('Không tìm thấy tài khoản.');
  await L._.db().q('UPDATE accounts SET ma=$1 WHERE ten=$2', [ma, ten]);
  if (ten === require('./common').TK_TH_TP) { await L._.db().q('UPDATE accounts SET ma=$1 WHERE ten=$2', [ma, require('./common').TK_NV2_LD]); await L._.db().q('DELETE FROM sessions WHERE ten=$1', [require('./common').TK_NV2_LD]); }
  await L._.db().q('DELETE FROM sessions WHERE ten=$1', [ten]);   // buộc đăng nhập lại bằng mật khẩu mới
  await L._.db().q('DELETE FROM fails WHERE ten=$1', [ten]);
  await L._.nk(q.ten, 'Quản trị đặt lại mật khẩu', ten, '', ''); return { ok: 1 };
}
async function adNoiDung(token) {
  await adQ(token); const a = await kvDoc('tb:chung'), b = await kvDoc('tb:lienhe');
  return { tb: s(a.text), lh: s(b.text) || LIEN_HE_MAC_DINH };
}
async function adTbGhi(token, text) {
  const q = await adQ(token); text = s(text); if (text.length > 600) throw E('Thông báo tối đa 600 ký tự.');
  await kvGhi('tb:chung', { text, html: '', luc: Date.now(), nguoi: 'Quản trị hệ thống' }); return { ok: 1 };
}
async function adLhGhi(token, text) {
  await adQ(token); text = s(text); if (text.length > 500) throw E('Thông tin liên hệ tối đa 500 ký tự.');
  await kvGhi('tb:lienhe', { text }); return { ok: 1 };
}

// Trưởng phòng Tổng hợp chỉ xem Danh mục dự án: mọi thao tác ghi bị chặn ở máy chủ
const GHI = ['dmTtHangLoat', 'dmTenDxGiu', 'cdtTtNhanh', 'cdtDxDuyetHet', 'pgdThieuGan', 'dmHtLuu', 'dmHtXacNhan', 'cbqLuu', 'cbqXoa', 'dmTtBoQua', 'dmCbcqLuu', 'dmCtmtDongBo', 'cdtDeXuat', 'cdtDxSua', 'cdtDxXoa', 'cdtDxAn', 'cdtDxDuyet', 'dmTenDeXuat', 'dmTenDxDuyet', 'dmCtmtLuu', 'dmDongBo', 'dmSua', 'dmThem', 'dmHangLoat', 'dmDeXuat', 'dmDxDuyet', 'cdtLuu', 'cdtXoa'];
const chanGhi = (fn) => async function (token, ...a) {
  const q = await L.quyen(token);
  if (q.ten === require('./common').TK_TH_TP) throw E('Tài khoản Lãnh đạo phòng Tổng hợp chỉ được xem Danh mục dự án, không sửa.');
  return fn.call(this, token, ...a);
};

// ---- Tra cứu công khai cho ứng dụng Đối chiếu (ungdungdoichieukv8): chỉ nhận danh sách mã dự án (file Excel không gửi lên máy chủ),
// trả chủ đầu tư, phòng giao dịch, CTMT và các thông tin bắt buộc còn thiếu trong Danh mục dự án. Đệm 15 phút để không tải CSDL nhiều lần.
let _traC = { t: 0, bd: null, cb: null };
const TRA_DEM = 15 * 60000, TRA_MOI = 30000;   // đệm 15 phút; "Kiểm tra lại" (moi) đọc lại nếu đệm cũ hơn 30 giây
async function dmTraCong(maDs, moi) {
  const ds = [...new Set((Array.isArray(maDs) ? maDs : []).map((x) => s(x)).filter((x) => /^[0-9A-Za-z._-]{1,20}$/.test(x)))];
  if (!ds.length) throw E('Chưa có mã dự án để tra.'); if (ds.length > 6000) throw E('Quá nhiều mã dự án (tối đa 6.000).');
  const tuoi = Date.now() - _traC.t;
  if (!_traC.bd || tuoi > TRA_DEM || (moi && tuoi > TRA_MOI)) {
    const bd = await banDo(), cb = await dmCanhBao(null, null, { q: { vt: 'TH' }, kbnn: null, ten: 'Ứng dụng đối chiếu' });
    _traC = { t: Date.now(), bd: new Map(bd.map((b) => [String(b[0]).trim(), b])), cb: new Map((cb.rows || []).map((x) => [x.ma_da, x.loai || []])) };
  }
  const { BAT_BUOC_CB } = require('./export')._cb, out = {};
  ds.forEach((m) => { const b = _traC.bd.get(m); if (!b) return; const loai = (_traC.cb.get(m) || []).filter((l) => BAT_BUOC_CB.has(l)); out[m] = { ten: b[1] || '', cdt: b[2] || '', cdt2: b[3] || '', kbnn: b[4] || '', ct: b[6] || '', can: loai }; });
  return { luc: _traC.t, da: out };
}
module.exports = { dmTraCong, _chuanTen: chuanTen, _tenSuaRows: tenSuaRows, dmLonCua, dmTtHangLoat, dmPhienBan, dmTenDxGiu, sachTb, tbThuan, dmTenSuaDs, dmTenSuaXuat, tdLay, adTdGhi, hienDien, pushThu, pushKhoa, pushDangKy, pushHuy, pushSauGhi, cdtXaDs, cdtTtNhanh, cdtDxDuyetHet, thongBaoCho, gyGui, gyDs, gyTraLoi, pgdThieuDs, pgdThieuGan, adDs, adDatMa, adNoiDung, adTbGhi, adLhGhi, lhLay, lhGhi, dmTienDo, tbLay, tbGhi, dmHtLuu, dmHtDs, dmHtXacNhan, cbqDs, cbqLuu, cbqXoa, dmTtBoQua, dmHtXuat, dmCbcqLuu, dmCtmtDongBo, _cbReset: () => { _cbM.v = null; _ctmtC = null; }, cdtDeXuat, cdtDxSua, cdtDxXoa, cdtDxAn, cdtDxDs, cdtDxDuyet, dmTenDeXuat, dmTenDxDs, dmTenDxDuyet, dmTenBang, dmTenBangXuat, ctmtGop, ctmtTra, dmCtmtTra, dmCtmtLuu, _pv: pv, _rpc: rpc, _MA_PGD: MA_PGD, dmDongBo, dmXuatDeXuat, dmTenCoSan, dmTenFile, dmTuyChon, dmDs, dmSua, dmThem, dmHangLoat, dmCanHT, dmCanhBao, dmDeXuat, dmDxDs, dmDxDuyet, cdtDs, cdtLuu, cdtXoa, cdtXuat, dmXuat, _banDo: banDo, _ctInfo: ctInfo, _thieuTtMa: thieuTtMa, _reset: () => { _ct = null; }, api };
GHI.forEach((k) => { if (typeof module.exports[k] === 'function') module.exports[k] = chanGhi(module.exports[k]); });
