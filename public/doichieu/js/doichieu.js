// ĐỐI CHIẾU SỐ LIỆU – bản độc lập (không đăng nhập, không máy chủ): mọi file Excel chỉ đọc và xử lý trên máy người dùng.
//   B5-01 (TABMIS) ⇄ THBC Thông tư 37 · B5-01 ⇄ THBC Thông tư 85 · THBC Thông tư 37 ⇄ Thông tư 85
import * as E from './engine.js';
import * as B5 from './b501.js';
import * as DTE from './dt.js';
import * as CH from './cham.js';
import * as Q3 from './qt03.js';

const TABS = { b5: 'B5-01 ↔ Thông tư 37', b585: 'B5-01 ↔ Thông tư 85', tt3785: 'Thông tư 37 ↔ Thông tư 85', dtkb: 'Thông tư 85 ↔ ĐTKB-GD', dbhc: 'Mã địa bàn hành chính', cham: 'Chấm số liệu theo MLNS', qt03: 'Mẫu 01, 03/QTNĐ từ TT85' };
const ICON_TAB = { b5: '🔍', b585: '🔎', tt3785: '🔁', dtkb: '🧾', dbhc: '📍', cham: '✅', qt03: '📑' };
const S = { tab: TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'b5', cdt: [] };
const tabsCua = () => TABS;
const coXuat = () => true;
// Danh mục hành chính dùng chung với hệ thống Tổng hợp: đọc công khai từ máy chủ (bảng th_dmhc), không cần đăng nhập
const DMHC_API = { url: 'https://omtcphhbbrizxybmyiuh.supabase.co', key: 'sb_publishable_fF-qdkYisDpmjlATOuixbA_csqgP9K1' };
const ngay = s => s ? new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '';

// ---------------------------------------------------------------- Tiện ích
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const fmtDong = n => nf0.format(Math.round(n || 0));
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const ddmmyyyy = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.textContent = msg;
  document.getElementById('toast').append(el);
  setTimeout(() => el.remove(), type === 'err' ? 7000 : 3500);
}
const fail = e => { console.error(e); toast(e?.message || String(e), 'err'); };
async function loadXLSX() {
  for (const u of ['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm', 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs']) {
    try { return await import(u); } catch (e) { console.warn('Không tải được', u, e); }
  }
  throw new Error('Không tải được thư viện đọc Excel. Kiểm tra kết nối mạng.');
}
function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    s.onload = () => res(window.ExcelJS); s.onerror = () => rej(new Error('Không tải được thư viện xuất Excel.'));
    document.head.append(s);
  });
}
// Lưu file tải về: chạy trong trang claude.ai (artifact) thì dùng quyền "downloads" của Claude, còn lại tải bình thường
async function luuFile(buf, ten) {
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const dl = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
  if (dl) {
    try { await dl.save({ filename: ten, data: blob }); toast('Đã lưu file ' + ten, 'ok'); }
    catch (e) { if (e?.code !== 'declined') toast('Không lưu được file: ' + (e?.message || e?.code || e), 'err'); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = ten; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function tenPhongKB(k, tenFile) {
  const p = DTE.KB_PHONG[k];
  if (p) return DTE.tenPhong(p);
  return (tenFile || '').replace(/^.*?KBNN\s*/i, '').trim() || 'KBNN ' + k;
}

// ---------------------------------------------------------------- Khung trang
const view = () => document.getElementById('view');
function menuAn() { try { return localStorage.getItem('dc_an_menu') === '1'; } catch { return false; } }
function khung() {
  document.getElementById('app').innerHTML = `
    <header class="topbar">
      <div><div class="org">KBNN KHU VỰC VIII</div><h1>⚖️ Đối chiếu số liệu TABMIS – THBC</h1></div>
      <div class="who"><div><b>Bản độc lập</b><span>File Excel chỉ xử lý trên máy bạn, không gửi lên máy chủ</span></div></div>
    </header>
    <div class="khung ${menuAn() ? 'an-menu' : ''}">
    <nav class="tabs side">
      <button class="tab-thu" id="thuMenu" title="Thu gọn / mở menu">«</button>
      <div class="nhom"><div class="nhom-dau">⚖️ Đối chiếu số liệu<span></span></div>
        ${Object.entries(TABS).map(([k, t]) => `<button class="tab ${k === S.tab ? 'on' : ''}" data-tab="${k}" title="${esc(t)}"><i>${ICON_TAB[k]}</i>${esc(t)}</button>`).join('')}</div>
    </nav>
    <main id="view"></main></div>`;
  document.getElementById('thuMenu').onclick = () => { const k = document.querySelector('.khung'); k.classList.toggle('an-menu'); try { localStorage.setItem('dc_an_menu', k.classList.contains('an-menu') ? '1' : ''); } catch { /* bỏ qua */ } };
  document.querySelectorAll('.tab[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; history.replaceState(null, '', '#' + S.tab); show(); window.scrollTo(0, 0); });
}
function show() {
  document.querySelectorAll('.tab[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  const v = view();
  try { ({ b5: viewB501, b585: viewB501, tt3785: viewTT3785, dtkb: viewDTKB, dbhc: viewDBHC, cham: viewCham, qt03: viewQt03 })[S.tab](v); } catch (e) { fail(e); }
}
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS[t] && t !== S.tab) { S.tab = t; show(); } });

// ---------------------------------------------------------------- Đối chiếu (giống mục "Đối chiếu số liệu" của hệ thống Tổng hợp)
const B5S = { file: {} };   // file tải lên ở trang Đối chiếu (độc lập với Dữ liệu đầu vào): TINH, XA, TT37, TT85
const f3 = n => (n === null || n === undefined) ? '' : (Math.abs(n) < 0.0005 ? '-' : n.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 3 }));
const tinhB5 = () => { };   // giữ tên gọi cũ (mục Dự án trọng điểm, Chuyển đổi số gọi sau khi nạp B5-01)
// Trạng thái lọc từng trang đối chiếu
const DCS = { b5: { ct: '*', loc: 'lech', tim: '', phong: '*' }, b585: { ct: '*', loc: 'lech', tim: '', phong: '*' }, tt3785: { ct: '*', loc: 'lech', tim: '', phong: '*' }, dtkb: { ct: '*', loc: 'lech', tim: '', phong: '*' }, tk: { ct: '*', loc: 'lech', tim: '', phong: '*', cot: {} } };
// Tên chỉ tiêu = tên cột của biểu THBC
const COT_THBC_TEN = {
  TT37: { KD: ['F', 'Kế hoạch vốn kéo dài năm trước chuyển sang'], NAM: ['H', 'Kế hoạch vốn giao trong năm'], GN: ['I', 'Lũy kế vốn thanh toán từ đầu năm – Tổng số'] },
  TT85: { TC: ['V', 'Tổng cộng vốn đã thanh toán KLHT quyết toán trong năm'], TU: ['W', 'Lũy kế số vốn tạm ứng theo chế độ chưa thu hồi đến hết năm quyết toán'] },
};
const COT_B5_TEN = { KD: 'Dư dự toán năm trước chuyển sang (cột J)', NAM: 'Dự toán giao đầu năm + Dự toán điều chỉnh (cột M + N)', TC: 'Thực chi (cột P)', TU: 'Dư tạm ứng chưa thanh toán (cột Q)' };
const COT_TT85_TEN = { KD: 'cột J', NAM: 'cột P', GN: 'cột K + Q' };
const dsDC = () => [['b5', 'B5-01', 'Thông tư 37'], ['b585', 'B5-01', 'Thông tư 85'], ['tt3785', 'Thông tư 37', 'Thông tư 85']];
const dongDC = (nhan, noi) => `<div class="dc-dong"><span class="dc-lbl">${nhan}</span><div class="dc-noi">${noi}</div></div>`;
const B5_TEN = { TT15: 'File THBC riêng (2461_TT15 hoặc TT37 – mẫu 01b/TTKHN)', XA: 'B5-01 Ngân sách xã/phường', TINH: 'B5-01 Ngân sách tỉnh' };
const oNguon = (ten, x, phu = '') => `<span class="dc-chip ${x ? 'ok' : 'no'}" title="${x ? esc(`${x.ten_file || ''}${x.ky ? ` · kỳ ${x.ky.tu} – ${x.ky.den}` : ''}${x.luu ? ' · số liệu đã nạp ở mục Dữ liệu đầu vào' : ''}`) : ''}">
  ${x ? '✓' : '○'} <b>${esc(ten)}</b>${x ? ` <span>${esc(x.ten_file || '')}${x.ky ? ` · đến ${esc(x.ky.den)}` : ''} · ${fmtDong(x.ds.size)} DA</span>` : ` <span>${phu || 'chưa tải file'}</span>`}</span>`;

const TEN_FILE_DC = { TINH: 'B5-01 NS tỉnh', XA: 'B5-01 NS xã', TT37: 'THBC Thông tư 37', TT85: 'THBC Thông tư 85', DTKB: 'Sổ ĐTKB-GD', TK8211: 'Số dư TK 8211', TK1713: 'Số dư TK 1713' };
B5S.dtkb = {};   // sổ ĐTKB-GD theo mã KBNN lập sổ
// Đọc file tải lên ở trang Đối chiếu: tự nhận B5-01 NS tỉnh / NS xã, THBC TT37 (mẫu 01b/TTKHN), THBC TT85 (biểu 03KBQT)
async function docFileDC(files) {
  const XLSX = await loadXLSX();
  for (const fl of files) {
    const wb = XLSX.read(await fl.arrayBuffer(), { type: 'array' });
    let gap = false;
    for (const n of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true, blankrows: true });
      const loai = B5.nhanDang(rows);
      let l = '', x = null;
      if (loai === 'TINH' || loai === 'XA') { l = loai; x = B5.docB501(rows, loai); }
      else if (loai === 'TT15') { l = 'TT37'; x = B5.docTT15(rows); }        // mẫu 01b/TTKHN (TT37, 2461_TT15)
      else if (loai === 'TT85') {
        l = 'TT85';
        const hs = E.heSoNguon(rows, 'TT85'), ky = E.docKyIn(rows);
        x = B5.tuNguonLuu(E.docNguon(rows, 'TT85', hs), { tong: E.docTong(rows, 'TT85', hs), ky_in: ky?.text || '', ten_file: fl.name }, 'TT85');
        x.luu = false;
      }
      else if (loai === 'DTKB') { l = 'DTKB'; x = B5.docDTKB(rows); }
      else { const tk = B5.nhanDangTK(rows); if (tk) { l = tk; x = B5.docTK(rows, tk); delete DCS.tk.cot[x.tk]; } }
      if (!x) continue;
      x.ten_file = fl.name + (wb.SheetNames.length > 1 ? ` (sheet ${n})` : ''); gap = true;
      if (l === 'DTKB') {
        if (!x.kb) { toast(`Sổ ĐTKB-GD ${fl.name}: không nhận ra mã KBNN từ tên đơn vị "${x.donVi}".`, 'err'); break; }
        B5S.dtkb[x.kb] = x;
        toast(`Đã đọc sổ ĐTKB-GD của KBNN ${x.kb} – ${tenPhongKB(x.kb)}: ${fmtDong(x.ds.size)} dự án.`, 'ok');
        break;
      }
      B5S.file[l] = x;
      toast(`Đã đọc ${TEN_FILE_DC[l]}: ${fmtDong(x.ds.size)} dự án.`, 'ok');
      break;
    }
    if (!gap) toast(`Không nhận ra file: ${fl.name} (cần B5-01 NS tỉnh / NS xã, BC TT37 mẫu 01b/TTKHN, BC TT85 biểu 03KBQT, sổ ĐTKB-GD hoặc số dư TK 8211 / 1713 có mã COA).`, 'err');
  }
}
const nutTaiDC = ds => `<label class="btn small primary">📂 Tải file ${ds}…<input type="file" id="dcf" accept=".xls,.xlsx" multiple hidden></label>
  <span class="muted small">Chọn được nhiều file cùng lúc, phần mềm tự nhận ra từng loại. File chỉ xử lý trên máy bạn, dùng chung cho các trang đối chiếu, không gửi lên máy chủ.</span>`;
function ganTaiDC(v, ve) {
  v.querySelector('#dcf').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = '';
    try { await docFileDC(files); ve(v); } catch (err) { fail(err); }
  });
}

// ---- Mô hình đối chiếu chung: mỗi dòng dự án mang số của tất cả chỉ tiêu
//   M = { a, b (tên 2 bên), cts: [{ k, ten, cot, moTa, kq: { tong, dongTong, soLech } }], rows: [{ key, ma_da, ten, kb, v: { k: { a, b, lech, coLech, ly_do, xa, tinh } }, soLech }], coPhong }
function moHinhB5(l, t, f) {
  const cts = B5.CT_CAP[l].map(k => {
    const kq = B5.soSanhB501(t, f.XA, f.TINH, k), [cot, ten] = COT_THBC_TEN[l][k];
    return { k, ten, cot, moTa: `${l} cột ${cot} ⇄ B5-01 ${COT_B5_TEN[k]}`, kq: { tong: { a: kq.tong.tt15, b: kq.tong.b501, lech: kq.tong.lech, xa: kq.tong.xa, tinh: kq.tong.tinh }, dongTong: { a: kq.dongTong.tt15, b: (kq.dongTong.xa || 0) + (kq.dongTong.tinh || 0) }, soLech: kq.soLech, kbLoc: kq.kbLoc }, rows: kq.rows };
  });
  const m = new Map();
  for (const c of cts) for (const r of c.rows) {
    const kbB5 = () => Object.keys(f.XA?.ds.get(r.ma_da)?.theoKB || f.TINH?.ds.get(r.ma_da)?.theoKB || {})[0] || '';
    const x = m.get(r.ma_da) || { key: r.ma_da, ma_da: r.ma_da, ten: r.ten, kb: r.kb || t.ds.get(r.ma_da)?.kb || kbB5(), v: {} };
    x.v[c.k] = { a: r.tt15, b: r.b501, xa: r.xa, tinh: r.tinh, lech: r.lech, coLech: r.coLech, ly_do: r.ly_do };
    m.set(r.ma_da, x);
  }
  return { a: `THBC ${l}`, b: 'B5-01', cts, rows: hoanTatDong(m, cts), coPhong: true, kbLoc: cts[0]?.kq.kbLoc };
}
function moHinhTT(a, b) {
  const cts = ['KD', 'NAM', 'GN'].map(k => {
    const kq = B5.soSanhTHBC(a, b, k), [cot, ten] = COT_THBC_TEN.TT37[k];
    return { k, ten, cot, moTa: `TT37 cột ${cot} ⇄ TT85 ${COT_TT85_TEN[k]}`, kq: { tong: kq.tong, dongTong: kq.dongTong, soLech: kq.soLech }, rows: kq.rows };
  });
  const m = new Map();
  for (const c of cts) for (const r of c.rows) {
    const key = r.ma_da + '|' + r.kb;
    const x = m.get(key) || { key, ma_da: r.ma_da, ten: r.ten, kb: r.kb, v: {} };
    x.v[c.k] = { a: r.a, b: r.b, lech: r.lech, coLech: r.coLech, ly_do: r.ly_do };
    m.set(key, x);
  }
  return { a: 'TT37', b: 'TT85', cts, rows: hoanTatDong(m, cts), coPhong: true, theoKB: true };
}
// TT85 ↔ ĐTKB-GD: cột cùng màu trên 2 file (vàng L⇄W, đỏ M⇄Y, xanh dương R⇄AC, xanh lá S⇄AD), theo dự án có trong sổ và KBNN lập sổ
const CT_DTKB = [
  { k: 'L', b: 'W', mau: '#FFFF00', ten: 'Thanh toán KH vốn kéo dài – Số vốn thanh toán KLHT', tenB: 'TTKLHT – vốn KH kéo dài' },
  { k: 'M', b: 'Y', mau: '#FF0000', ten: 'Thanh toán KH vốn kéo dài – Số vốn tạm ứng theo chế độ chưa thu hồi', tenB: 'Vốn tạm ứng theo chế độ chưa thu hồi – KH kéo dài' },
  { k: 'R', b: 'AC', mau: '#00B0F0', ten: 'Thanh toán KH vốn năm 2026 – Số vốn thanh toán KLHT', tenB: 'TTKLHT – vốn KH năm' },
  { k: 'S', b: 'AD', mau: '#92D050', ten: 'Thanh toán KH vốn năm 2026 – Số vốn tạm ứng theo chế độ chưa thu hồi', tenB: 'Vốn tạm ứng theo chế độ chưa thu hồi – KH năm' },
];
function moHinhDTKB(t, so) {
  const kbs = Object.keys(so).sort(), m = new Map();
  for (const kb of kbs) {
    const d = so[kb];
    // phạm vi = các dự án có trong sổ (sổ có thể lập cho một đơn vị / chủ đầu tư, không phải cả KBNN)
    for (const mda of d.ds.keys()) {
      const x = t.ds.get(mda), a = x?.theoKB?.[kb], b = d.ds.get(mda);
      const r = { key: mda + '|' + kb, ma_da: mda, ten: x?.ten || b?.ten || '', kb, v: {} };
      for (const c of CT_DTKB) {
        const va = a?.c?.[c.k] || 0, vb = b?.v[c.b] || 0, lech = va - vb, coLech = Math.abs(lech) >= B5.SAI_SO;
        r.v[c.k] = { a: va, b: vb, lech, coLech, ly_do: !coLech ? '' : !a ? `Không có trên TT85 (KBNN ${kb})` : lech > 0 ? 'TT85 lớn hơn ĐTKB-GD' : 'ĐTKB-GD lớn hơn TT85' };
      }
      if (CT_DTKB.some(c => r.v[c.k].a || r.v[c.k].b)) m.set(r.key, r);
    }
  }
  const rows = [...m.values()];
  const cts = CT_DTKB.map(c => {
    const sum = f => rows.reduce((s, r) => s + r.v[c.k][f], 0);
    return { k: c.k, ten: c.ten, cot: c.k, mau: c.mau, moTa: `TT85 cột ${c.k} ⇄ ĐTKB-GD cột ${c.b} (${c.tenB})`,
      kq: { tong: { a: sum('a'), b: sum('b'), lech: sum('lech') }, soLech: rows.filter(r => r.v[c.k].coLech).length } };
  });
  return { a: 'TT85', b: 'ĐTKB-GD', cts, rows: hoanTatDong(new Map(rows.map(r => [r.key, r])), cts), coPhong: true, theoKB: true, kbs };
}
function viewDTKB(v) {
  const t = B5S.file.TT85, so = B5S.dtkb, kbs = Object.keys(so).sort(), st = DCS.dtkb;
  const ky = [t?.ky?.den, ...kbs.map(k => so[k].ky?.den)].filter(Boolean);
  const oSo = kbs.length ? kbs.map(k => `<span class="dc-chip ok" title="${esc(so[k].ten_file)}${so[k].ky ? ' · kỳ ' + esc(so[k].ky.tu) + ' – ' + esc(so[k].ky.den) : ''}">✓ <b>ĐTKB-GD ${esc(k)}</b> <span>${esc(tenPhongKB(k))} · ${esc(so[k].ten_file)} · ${fmtDong(so[k].ds.size)} DA</span></span>`).join('')
    : oNguon('Sổ ĐTKB-GD', null);
  v.innerHTML = `<div class="card dc-gon no-print"><h2>Đối chiếu số liệu: Thông tư 85 ⇄ ĐTKB-GD</h2>
    ${dongDC('Nguồn số liệu', `${oNguon(TEN_FILE_DC.TT85, t)}<span class="dc-ngan">⇄</span>${oSo}${nutTaiDC('BC TT85, sổ ĐTKB-GD (nhiều phòng)')}
      ${kbs.length ? '<button class="btn small ghost" id="dtkbXoa" title="Bỏ các sổ ĐTKB-GD đã tải để tải lại">Bỏ sổ ĐTKB-GD đã tải</button>' : ''}`)}
    ${dongDC('Cột đối chiếu', `<span class="muted small">Đối chiếu các cột cùng màu trên 2 file, theo từng dự án của KBNN lập sổ:</span> ${CT_DTKB.map(c => `<span class="dc-chip"><span class="mau-o" style="background:${c.mau}"></span><b>TT85 cột ${c.k}</b> ⇄ <b>ĐTKB-GD cột ${c.b}</b></span>`).join('')}`)}
    ${new Set(ky).size > 1 ? `<div class="warnbox">⚠ Các file khác ngày số liệu (${[...new Set(ky)].map(esc).join(', ')}) – nên dùng cùng ngày để đối chiếu chính xác.</div>` : ''}
    ${kbs.length && t ? `<div class="okbox">Đối chiếu các dự án có trong sổ ĐTKB-GD với số TT85 của đúng KBNN lập sổ: ${kbs.map(k => `<b>${esc(k)}</b> – ${esc(tenPhongKB(k))} (${fmtDong(so[k].ds.size)} dự án)`).join(', ')}. Muốn đối chiếu thêm đơn vị / phòng khác thì tải thêm sổ.</div>` : ''}
  </div><div id="dckq"></div>`;
  ganTaiDC(v, viewDTKB);
  v.querySelector('#dtkbXoa')?.addEventListener('click', () => { B5S.dtkb = {}; viewDTKB(v); });
  const box = v.querySelector('#dckq');
  const thieu = [!t && 'BC Thông tư 85', !kbs.length && 'sổ ĐTKB-GD'].filter(Boolean);
  if (thieu.length) { box.innerHTML = `<div class="card"><p class="muted" style="margin:0">Chưa đủ file: còn thiếu ${thieu.join(', ')}. Bấm <b>📂 Tải file…</b> ở trên để chọn (chọn được nhiều sổ ĐTKB-GD của các phòng cùng lúc).</p></div>`; return; }
  veDoiChieu(box, moHinhDTKB(t, so), st, { tenFile: 'Doi chieu TT85 - DTKB-GD', ngay: t.ky?.den });
}
function hoanTatDong(m, cts) {
  const rows = [...m.values()];
  for (const r of rows) { r.soLech = cts.filter(c => r.v[c.k]?.coLech).length; r.maxLech = Math.max(0, ...cts.map(c => Math.abs(r.v[c.k]?.lech || 0))); }
  return rows;
}

// ---- Trang đối chiếu (3 cặp biểu): nguồn số liệu → tổng hợp kết quả → chi tiết dự án (đủ các chỉ tiêu)
function viewB501(v) {
  const tab = S.tab, l = tab === 'b585' ? 'TT85' : 'TT37', st = DCS[tab];
  const f = B5S.file, t = f[l];
  const ky = [t?.ky?.den, f.XA?.ky?.den, f.TINH?.ky?.den].filter(Boolean);
  v.innerHTML = `<div class="card dc-gon no-print"><h2>Đối chiếu số liệu: B5-01 ⇄ Thông tư ${l === 'TT85' ? '85' : '37'}</h2>
    ${dongDC('Nguồn số liệu', `${oNguon('B5-01 NS tỉnh', f.TINH)}${oNguon('B5-01 NS xã', f.XA)}<span class="dc-ngan">⇄</span>${oNguon(TEN_FILE_DC[l], t)}
      ${nutTaiDC(`B5-01 NS tỉnh, NS xã, BC TT${l === 'TT85' ? '85' : '37'}`)}`)}
    ${new Set(ky).size > 1 ? `<div class="warnbox">⚠ Các file khác ngày số liệu (${[...new Set(ky)].map(esc).join(', ')}) – nên dùng cùng ngày để đối chiếu chính xác.</div>` : ''}
  </div><div id="dckq"></div>${tab === 'b585' ? '<div id="dctk" style="margin-top:18px"></div>' : ''}`;
  ganTaiDC(v, viewB501);
  if (tab === 'b585') veTK(v);
  const box = v.querySelector('#dckq');
  const thieu = [!f.TINH && 'B5-01 NS tỉnh', !f.XA && 'B5-01 NS xã', !t && `BC Thông tư ${l === 'TT85' ? '85' : '37'}`].filter(Boolean);
  if (thieu.length) { box.innerHTML = `<div class="card"><p class="muted" style="margin:0">Chưa đủ file: còn thiếu ${thieu.map(esc).join(', ')}. Bấm <b>📂 Tải file…</b> ở trên để chọn.</p></div>`; return; }
  veDoiChieu(box, moHinhB5(l, t, f), st, { tenFile: `Doi chieu B5-01 - ${l}`, ngay: t.ky?.den });
}
// ---- TT85 ⇄ số dư TABMIS: cột V ⇄ TK 8211, cột W ⇄ TK 1713 (mã dự án lấy trong đoạn mã COA)
const TK_CT = { 8211: { k: 'TC', cot: 'V' }, 1713: { k: 'TU', cot: 'W' } };
function veTK(v) {
  const f = B5S.file, t = f.TT85, st = DCS.tk, ds = [f.TK8211, f.TK1713].filter(Boolean);
  const wrap = v.querySelector('#dctk'); if (!wrap) return;
  const chonCot = x => { const c = st.cot[x.tk] ?? x.cotMacDinh; return `<label class="small">Lấy số TK ${x.tk} ở cột <select data-tk="${x.tk}">${x.cots.map(o => `<option value="${o.c}" ${String(o.c) === String(c) ? 'selected' : ''}>${esc(o.ten)}</option>`).join('')}</select></label>`; };
  wrap.innerHTML = `<div class="card dc-gon no-print"><h2>Đối chiếu số liệu: Thông tư 85 ⇄ số dư TABMIS (TK 8211, TK 1713)</h2>
    ${dongDC('Nguồn số liệu', `${oNguon(TEN_FILE_DC.TT85, t)}<span class="dc-ngan">⇄</span>${oNguon(TEN_FILE_DC.TK8211, f.TK8211)}${oNguon(TEN_FILE_DC.TK1713, f.TK1713)}
      <label class="btn small primary">📂 Tải file TK 8211 / TK 1713…<input type="file" id="dcftk" accept=".xls,.xlsx" multiple hidden></label>
      <span class="muted small">File số dư tài khoản khai thác từ TABMIS, có cột tổ hợp tài khoản (mã COA); mã dự án là đoạn 7 chữ số, mã KBNN là đoạn 24xx trong COA. TT85 cột V ⇄ TK 8211, cột W ⇄ TK 1713.</span>`)}
    ${ds.length ? dongDC('Cột lấy số', ds.map(chonCot).join(' ')) : ''}
  </div><div id="dctkkq"></div>`;
  wrap.querySelector('#dcftk').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; try { await docFileDC(fs); veTK(v); } catch (err) { fail(err); } });
  wrap.querySelectorAll('select[data-tk]').forEach(s => s.onchange = () => { st.cot[s.dataset.tk] = s.value; veTK(v); });
  const box = wrap.querySelector('#dctkkq');
  const thieu = [!t && 'BC Thông tư 85', !ds.length && 'số dư TK 8211 hoặc TK 1713'].filter(Boolean);
  if (thieu.length) { box.innerHTML = `<div class="card"><p class="muted" style="margin:0">Chưa đủ file: còn thiếu ${thieu.join(', ')}.</p></div>`; return; }
  const cts = ds.map(x => {
    const c = st.cot[x.tk] ?? x.cotMacDinh, kq = B5.soSanhTK(t, x, c), d = TK_CT[x.tk], [cot, ten] = COT_THBC_TEN.TT85[d.k];
    const tenCot = x.cots.find(o => String(o.c) === String(c))?.ten || '';
    return { k: d.k, ten, cot, moTa: `TT85 cột ${cot} ⇄ TK ${x.tk} (${tenCot})`, kq, rows: kq.rows };
  });
  const m = new Map();
  for (const c of cts) for (const r of c.rows) {
    const o = m.get(r.ma_da) || { key: r.ma_da, ma_da: r.ma_da, ten: r.ten, kb: r.kb, v: {} };
    if (!o.ten) o.ten = r.ten; if (!o.kb) o.kb = r.kb;
    o.v[c.k] = { a: r.a, b: r.b, lech: r.lech, coLech: r.coLech, ly_do: r.ly_do }; m.set(r.ma_da, o);
  }
  veDoiChieu(box, { a: 'THBC TT85', b: 'TABMIS', cts, rows: hoanTatDong(m, cts), coPhong: true }, st, { tenFile: 'Doi chieu TT85 - TK 8211 1713', ngay: t.ky?.den });
}
function viewTT3785(v) {
  const f = B5S.file, a = f.TT37, b = f.TT85, st = DCS.tt3785;
  const ky = [a?.ky?.den, b?.ky?.den].filter(Boolean);
  v.innerHTML = `<div class="card dc-gon no-print"><h2>Đối chiếu số liệu: Thông tư 37 ⇄ Thông tư 85</h2>
    ${dongDC('Nguồn số liệu', `${oNguon(TEN_FILE_DC.TT37, a)}<span class="dc-ngan">⇄</span>${oNguon(TEN_FILE_DC.TT85, b)}${nutTaiDC('BC TT37, BC TT85')}`)}
    ${new Set(ky).size > 1 ? `<div class="warnbox">⚠ Hai biểu khác ngày số liệu (TT37 đến ${esc(a.ky.den)}, TT85 đến ${esc(b.ky.den)}) – một phần chênh lệch có thể do khác ngày.</div>` : ''}
  </div><div id="dckq"></div>`;
  ganTaiDC(v, viewTT3785);
  const box = v.querySelector('#dckq');
  if (!a || !b) { box.innerHTML = `<div class="card"><p class="muted" style="margin:0">Chưa đủ file: còn thiếu ${[!a && 'BC Thông tư 37', !b && 'BC Thông tư 85'].filter(Boolean).join(', ')}. Bấm <b>📂 Tải file…</b> ở trên để chọn.</p></div>`; return; }
  veDoiChieu(box, moHinhTT(a, b), st, { tenFile: 'Doi chieu TT37 - TT85', ngay: a.ky?.den });
}
function veDoiChieu(box, M, st, opt) {
  const cls = n => Math.abs(n) < B5.SAI_SO ? '' : n > 0 ? 'duong' : 'am';
  const cdt = new Map((S.cdt || []).map(x => [x.ma_da, x]));
  const soLechAny = M.rows.filter(r => r.soLech).length;
  if (st.ct !== '*' && !M.cts.some(c => c.k === st.ct)) st.ct = '*';
  const cts = st.ct === '*' ? M.cts : M.cts.filter(c => c.k === st.ct);
  const lechCT = r => st.ct === '*' ? r.soLech > 0 : !!r.v[st.ct]?.coLech;
  let ds = M.rows.filter(r => (st.loc === 'tat' || lechCT(r)) && (st.phong === '*' || r.kb === st.phong));
  const q = norm(st.tim);
  if (q) ds = ds.filter(r => norm(r.ma_da).includes(q) || norm(r.ten).includes(q) );
  const doLon = r => st.ct === '*' ? r.maxLech : Math.abs(r.v[st.ct]?.lech || 0);
  ds.sort((x, y) => doLon(y) - doLon(x) || x.ma_da.localeCompare(y.ma_da));
  // theo phòng giao dịch (TT37 ↔ TT85)
  let phong = [];
  if (M.coPhong) {
    const pm = new Map();
    for (const r of M.rows) { const p = pm.get(r.kb) || { kb: r.kb, soDA: 0, soLech: 0, lech: {}, soCT: {} }; p.soDA++; if (r.soLech) p.soLech++;
      for (const c of M.cts) { p.lech[c.k] = (p.lech[c.k] || 0) + (r.v[c.k]?.lech || 0); if (r.v[c.k]?.coLech) p.soCT[c.k] = (p.soCT[c.k] || 0) + 1; } pm.set(r.kb, p); }
    phong = [...pm.values()].sort((x, y) => x.kb.localeCompare(y.kb));
  }
  const nhanCT = c => `${c.mau ? `<span class="mau-o" style="background:${c.mau}"></span>` : ''}${esc(c.ten)} <small>(cột ${esc(c.cot)})</small>`;
  const ghi = r => [...new Set(cts.map(c => r.v[c.k]?.coLech ? r.v[c.k].ly_do : '').filter(Boolean))].join('; ');
  const HIEN = 1500;
  box.innerHTML = `<div class="card">
    <div class="dc-kq-dau"><h3>Tổng hợp kết quả</h3>
      <div class="actions" style="margin:0">${coXuat() ? '<button class="btn primary" id="dcxuat">⬇ Xuất Excel kết quả đối chiếu</button>' : '<span class="muted small"></span>'}</div></div>
    ${M.kbLoc ? `<div class="okbox">File THBC gồm nhiều KBNN: chỉ lấy số của khối KBNN <b>${esc(M.kbLoc)}</b> (đơn vị lập B5-01).</div>` : ''}
    <div class="${soLechAny ? 'warnbox' : 'okbox'}">${soLechAny ? `Có <b>${soLechAny}</b> dự án${M.theoKB ? ' (theo mã KBNN)' : ''} chênh lệch ở ít nhất một chỉ tiêu, trên tổng số ${M.rows.length} dự án có số liệu.` : `✓ ${M.a} và ${M.b} khớp ở tất cả chỉ tiêu, đến từng dự án.`}</div>
    <div class="tbl-wrap"><table class="tbl ss"><thead><tr><th>Chỉ tiêu (tên cột THBC)</th><th>Cột đối chiếu</th><th>${esc(M.a)}</th><th>${esc(M.b)}</th><th>Chênh lệch<br>${esc(M.a)} − ${esc(M.b)}</th><th>Số dự án<br>chênh lệch</th></tr></thead>
    <tbody>${M.cts.map(c => `<tr class="click ${st.ct === c.k ? 'chon' : ''}" data-ctk="${c.k}" title="Bấm để xem các dự án chênh lệch ở chỉ tiêu này"><td><b>${nhanCT(c)}</b></td><td class="small">${esc(c.moTa)}</td>
      <td class="num">${f3(c.kq.tong.a)}</td><td class="num">${f3(c.kq.tong.b)}</td><td class="num ${cls(c.kq.tong.lech)}"><b>${f3(c.kq.tong.lech)}</b></td>
      <td class="c">${c.kq.soLech ? `<span class="chip am">${c.kq.soLech}</span>` : '<span class="chip duong">✓ khớp</span>'}</td></tr>`).join('')}</tbody></table></div>
    ${M.coPhong ? `<h3 style="margin-top:16px">Thống kê theo phòng giao dịch</h3>
    <div class="tbl-wrap"><table class="tbl ss dc-phong"><thead><tr><th rowspan="2">Mã KBNN – phòng giao dịch</th><th rowspan="2">Số dự án</th><th rowspan="2">Dự án<br>chênh lệch</th>${M.cts.map(c => `<th colspan="2" class="nhomct">${nhanCT(c)}</th>`).join('')}</tr>
      <tr>${M.cts.map(() => '<th>Số DA lệch</th><th>Chênh lệch</th>').join('')}</tr></thead>
    <tbody>${phong.map(p => `<tr class="click ${st.phong === p.kb ? 'chon' : ''}" data-kb="${esc(p.kb)}" title="Bấm để xem dự án của phòng này"><td>${esc(p.kb || '(không rõ)')} – ${esc(p.kb ? tenPhongKB(p.kb) : '')}</td><td class="c">${p.soDA}</td><td class="c">${p.soLech ? `<span class="chip am">${p.soLech}</span>` : '<span class="chip duong">0</span>'}</td>
      ${M.cts.map(c => `<td class="c dauct">${p.soCT[c.k] ? `<b>${p.soCT[c.k]}</b>` : '-'}</td><td class="num ${cls(p.lech[c.k])}">${f3(p.lech[c.k])}</td>`).join('')}</tr>`).join('')}
      <tr class="l0"><td>Tổng cộng</td><td class="c">${M.rows.length}</td><td class="c">${soLechAny}</td>${M.cts.map(c => `<td class="c dauct">${c.kq.soLech || '-'}</td><td class="num">${f3(c.kq.tong.lech)}</td>`).join('')}</tr></tbody></table></div>` : ''}
  </div>
  <div class="card" id="dcct">
    <div class="dc-kq-dau"><h3>Chi tiết dự án</h3></div>
    <div class="bar">
      <label>Chỉ tiêu chênh lệch<select id="dcctl"><option value="*">Tất cả chỉ tiêu (${soLechAny})</option>${M.cts.map(c => `<option value="${c.k}" ${st.ct === c.k ? 'selected' : ''}>${esc(c.ten)} – cột ${esc(c.cot)} (${c.kq.soLech})</option>`).join('')}</select></label>
      ${M.coPhong ? `<label>Phòng giao dịch<select id="dcph"><option value="*">Tất cả phòng (${soLechAny} DA chênh lệch)</option>${phong.map(p => `<option value="${esc(p.kb)}" ${st.phong === p.kb ? 'selected' : ''}>${esc(p.kb)} – ${esc(p.kb ? tenPhongKB(p.kb) : '')} (${p.soLech} DA chênh lệch)</option>`).join('')}</select></label>` : ''}
      <label>Hiển thị<select id="dcloc"><option value="lech" ${st.loc === 'lech' ? 'selected' : ''}>Chỉ dự án chênh lệch</option><option value="tat" ${st.loc === 'tat' ? 'selected' : ''}>Tất cả dự án có số</option></select></label>
      <label style="min-width:240px">Tìm mã / tên dự án<input id="dctim" value="${esc(st.tim)}"></label>
    </div>
    <div class="tbl-wrap tall"><table class="tbl ss dc-bang"><thead>
      <tr><th rowspan="2">STT</th><th rowspan="2">Mã DA</th><th rowspan="2" class="ten">Tên dự án</th>${M.coPhong ? '<th rowspan="2" class="kbc">Mã KBNN –<br>phòng giao dịch</th>' : ''}
        ${cts.map(c => `<th colspan="3" class="nhomct">${nhanCT(c)}</th>`).join('')}<th rowspan="2" class="nxc">Nhận xét</th></tr>
      <tr>${cts.map(() => `<th>${esc(M.a)}</th><th>${esc(M.b)}</th><th>Chênh lệch</th>`).join('')}</tr></thead>
    <tbody>${ds.slice(0, HIEN).map((r, i) => `<tr><td class="c">${i + 1}</td><td>${esc(r.ma_da)}</td><td class="ten" title="${esc(r.ten)}">${esc(r.ten)}</td>${M.coPhong ? `<td class="kbc"><b>${esc(r.kb)}</b><br><span class="small muted">${esc(r.kb ? tenPhongKB(r.kb) : '')}</span></td>` : ''}
      ${cts.map(c => { const x = r.v[c.k] || { a: 0, b: 0, lech: 0 }; return `<td class="num dauct" ${x.xa !== undefined ? `title="B5-01 NS xã ${f3(x.xa) || 0} · NS tỉnh ${f3(x.tinh) || 0}"` : ''}>${f3(x.a)}</td><td class="num">${f3(x.b)}</td><td class="num ${x.coLech ? cls(x.lech) + ' lechct' : ''}"><b>${x.coLech ? f3(x.lech) : '-'}</b></td>`; }).join('')}
      <td class="small nxc">${esc(ghi(r))}</td></tr>`).join('') || `<tr><td colspan="${4 + (M.coPhong ? 1 : 0) + cts.length * 3}" class="empty">Không có dự án phù hợp.</td></tr>`}</tbody></table></div>
    <p class="small muted">Đơn vị: triệu đồng. Bỏ qua chênh dưới 0,001 triệu (làm tròn). Chênh lệch = ${esc(M.a)} − ${esc(M.b)}; xanh: ${esc(M.a)} lớn hơn, đỏ: ${esc(M.b)} lớn hơn. ${ds.length > HIEN ? `Đang hiện ${fmtDong(HIEN)}/${fmtDong(ds.length)} dự án – xuất Excel để xem đủ.` : `${fmtDong(ds.length)} dự án.`}</p></div>`;
  // tiêu đề 2 dòng: dòng thứ hai dính ngay dưới dòng thứ nhất khi cuộn
  const tb = box.querySelector('.dc-bang'), h1 = tb.querySelector('thead tr:first-child');
  const datTop = () => { const h = h1.getBoundingClientRect().height; tb.querySelectorAll('thead tr:nth-child(2) th').forEach(th => th.style.top = h + 'px'); };
  datTop(); requestAnimationFrame(datTop);
  const ve = () => veDoiChieu(box, M, st, opt);
  box.querySelectorAll('tr[data-ctk]').forEach(tr => tr.onclick = () => { st.ct = st.ct === tr.dataset.ctk ? '*' : tr.dataset.ctk; ve(); box.querySelector('#dcct').scrollIntoView({ behavior: 'smooth' }); });
  box.querySelectorAll('tr[data-kb]').forEach(tr => tr.onclick = () => { st.phong = st.phong === tr.dataset.kb ? '*' : tr.dataset.kb; ve(); box.querySelector('#dcct').scrollIntoView({ behavior: 'smooth' }); });
  box.querySelector('#dcctl').onchange = e => { st.ct = e.target.value; ve(); };
  box.querySelector('#dcph')?.addEventListener('change', e => { st.phong = e.target.value; ve(); });
  box.querySelector('#dcloc').onchange = e => { st.loc = e.target.value; ve(); };
  let hen; box.querySelector('#dctim').oninput = e => { st.tim = e.target.value; clearTimeout(hen); hen = setTimeout(() => { ve(); const i = box.querySelector('#dctim'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
  box.querySelector('#dcxuat')?.addEventListener('click', () => xuatDoiChieu(M, opt).catch(fail));
}
async function xuatDoiChieu(M, opt) {
  const ExcelJS = await loadExcelJS();
  const cdt = new Map((S.cdt || []).map(x => [x.ma_da, x]));
  const wb = new ExcelJS.Workbook(), NF = '#,##0.000;[Red]-#,##0.000;"-"';
  const w0 = wb.addWorksheet('Tong hop');
  w0.addRow([`ĐỐI CHIẾU SỐ LIỆU ${M.a.toUpperCase()} VỚI ${M.b.toUpperCase()}`]).font = { bold: true, size: 13 };
  w0.addRow([`Số liệu đến ngày ${opt.ngay || ''}. Đơn vị: triệu đồng. Chênh lệch = ${M.a} − ${M.b}.`]);
  w0.addRow([]);
  w0.addRow(['Chỉ tiêu (tên cột THBC)', 'Cột đối chiếu', M.a, M.b, 'Chênh lệch', 'Số dự án chênh lệch']).font = { bold: true };
  for (const c of M.cts) w0.addRow([`${c.ten} (cột ${c.cot})`, c.moTa, c.kq.tong.a, c.kq.tong.b, c.kq.tong.lech, c.kq.soLech]);
  w0.addRow(['Số dự án chênh lệch ở ít nhất một chỉ tiêu', '', '', '', '', M.rows.filter(r => r.soLech).length]).font = { bold: true };
  [60, 50, 18, 18, 18, 14].forEach((w, i) => w0.getColumn(i + 1).width = w); for (let c = 3; c <= 5; c++) w0.getColumn(c).numFmt = NF;
  if (M.coPhong) {
    const pm = new Map();
    for (const r of M.rows) { const p = pm.get(r.kb) || { kb: r.kb, soDA: 0, soLech: 0, ct: {} }; p.soDA++; if (r.soLech) p.soLech++;
      for (const c of M.cts) { const o = p.ct[c.k] ||= { so: 0, lech: 0 }; o.lech += r.v[c.k]?.lech || 0; if (r.v[c.k]?.coLech) o.so++; } pm.set(r.kb, p); }
    const wp = wb.addWorksheet('Theo phong giao dich');
    wp.addRow(['Mã KBNN', 'Phòng giao dịch', 'Số dự án', 'Dự án chênh lệch', ...M.cts.flatMap(c => [`${c.ten} (cột ${c.cot}) – số DA lệch`, 'Chênh lệch'])]).font = { bold: true };
    for (const p of [...pm.values()].sort((x, y) => x.kb.localeCompare(y.kb))) wp.addRow([p.kb, p.kb ? tenPhongKB(p.kb) : '', p.soDA, p.soLech, ...M.cts.flatMap(c => [p.ct[c.k].so, p.ct[c.k].lech])]);
    wp.addRow(['', 'Tổng cộng', M.rows.length, M.rows.filter(r => r.soLech).length, ...M.cts.flatMap(c => [c.kq.soLech, c.kq.tong.lech])]).font = { bold: true };
    [10, 24, 10, 12, ...M.cts.flatMap(() => [16, 18])].forEach((w, i) => wp.getColumn(i + 1).width = w);
    M.cts.forEach((c, i) => wp.getColumn(6 + i * 2).numFmt = NF);
    wp.getRow(1).alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; wp.getRow(1).height = 45;
  }
  const ws = wb.addWorksheet('Chi tiet du an', { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
  const dau = ['STT', 'Mã DA', 'Tên dự án', ...(M.coPhong ? ['Mã KBNN', 'Phòng giao dịch'] : [])];
  const h1 = ws.addRow([...dau, ...M.cts.flatMap(c => [`${c.ten} (cột ${c.cot})`, '', '']), 'Số chỉ tiêu chênh lệch', 'Nhận xét']);
  const h2 = ws.addRow([...dau.map(() => ''), ...M.cts.flatMap(() => [M.a, M.b, 'Chênh lệch']), '', '']);
  dau.forEach((_, i) => ws.mergeCells(1, i + 1, 2, i + 1));
  M.cts.forEach((c, i) => ws.mergeCells(1, dau.length + 1 + i * 3, 1, dau.length + 3 + i * 3));
  const cuoi = dau.length + M.cts.length * 3;
  ws.mergeCells(1, cuoi + 1, 2, cuoi + 1); ws.mergeCells(1, cuoi + 2, 2, cuoi + 2);
  [h1, h2].forEach(h => { h.font = { bold: true }; h.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }); h1.height = 45;
  M.cts.forEach((c, i) => { if (!c.mau) return; for (let j = 0; j < 3; j++) for (const h of [h1, h2]) h.getCell(dau.length + 1 + i * 3 + j).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + c.mau.slice(1) } }; });
  const ds = [...M.rows].sort((x, y) => (y.soLech > 0) - (x.soLech > 0) || y.maxLech - x.maxLech || x.ma_da.localeCompare(y.ma_da));
  ds.forEach((r, i) => {
    const row = ws.addRow([i + 1, r.ma_da, r.ten, ...(M.coPhong ? [r.kb, r.kb ? tenPhongKB(r.kb) : ''] : []),
      ...M.cts.flatMap(c => { const x = r.v[c.k] || { a: 0, b: 0, lech: 0 }; return [x.a, x.b, Math.round(x.lech * 1e6) / 1e6]; }), r.soLech,
      [...new Set(M.cts.map(c => r.v[c.k]?.coLech ? r.v[c.k].ly_do : '').filter(Boolean))].join('; ')]);
    M.cts.forEach((c, j) => { if (r.v[c.k]?.coLech) row.getCell(dau.length + 3 + j * 3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4E5' } }; });
  });
  [6, 11, 60, ...(M.coPhong ? [9, 20] : []), ...M.cts.flatMap(() => [16, 16, 16]), 10, 40].forEach((w, i) => ws.getColumn(i + 1).width = w);
  for (let c = dau.length + 1; c <= cuoi; c++) ws.getColumn(c).numFmt = NF;
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: cuoi + 2 } };
  const buf = await wb.xlsx.writeBuffer();
  await luuFile(buf, `${opt.tenFile} ${(opt.ngay || ddmmyyyy(new Date())).replace(/\//g, '.')}.xlsx`);
}

// ---- Đối chiếu MÃ ĐỊA BÀN HÀNH CHÍNH (báo cáo chi tiết số dư – TABMIS)
//   Tìm đơn vị sử dụng ngân sách (cột "Mã đơn vị sử dụng ngân sách") hạch toán trên từ 2 mã địa bàn trở lên (cột "Mã địa bàn"),
//   ưu tiên các tài khoản 1523, 1513, 1713, 8211, 8123, 8113, 8126; đối chiếu mã địa bàn với danh mục 34 tỉnh và 3.321 xã (dmhc.json).
const TK_UU_TIEN = ['1523', '1513', '1713', '8211', '8123', '8113', '8126'];
const DBS = { file: null, tk: TK_UU_TIEN.join(', '), phamVi: 'ut', nguong: 2, kb: '*', tim: '', loai: 'nhieu', mo: new Set(), bo0: true };
const la0 = r => Math.abs(r.du || 0) < 0.5;   // dòng dư cuối kỳ bằng 0
let DMHC = null;
// Danh mục lưu trên máy chủ (bảng th_dmhc, ai cũng đọc được); không đọc được máy chủ thì dùng bản kèm theo trang (dmhc.json)
async function taiDMHC(moi = false) {
  if (DMHC && !moi) return DMHC;
  let d = null;
  try {
    if (typeof sb !== 'undefined') d = await q(sb.from('th_dmhc').select('*').eq('id', 1).maybeSingle());
    else if (typeof DMHC_API !== 'undefined') {
      const res = await fetch(`${DMHC_API.url}/rest/v1/th_dmhc?id=eq.1&select=*`, { headers: { apikey: DMHC_API.key, Authorization: 'Bearer ' + DMHC_API.key } });
      if (res.ok) d = (await res.json())[0] || null;
    }
  } catch (e) { console.warn('Không đọc được danh mục hành chính trên máy chủ', e); }
  if (d?.tinh && d?.xa) d.luu = true;
  else { d = await (await fetch(new URL('./dmhc.json', import.meta.url))).json(); d.luu = false; }
  DMHC = d; return d;
}
const coSuaDMHC = () => typeof sb !== 'undefined' && typeof canEdit === 'function' && canEdit();
// Cập nhật danh mục từ file: tỉnh (xlsx: Mã số, Tên tỉnh) và/hoặc xã (docx của Cục Thống kê, hoặc xlsx: Mã số, Tên, Tỉnh)
async function capNhatDMHC(files) {
  const cu = await taiDMHC(), tinh = { ...cu.tinh }, xa = { ...cu.xa }, nguon = { ...(cu.nguon || {}) };
  const dsTinh = [], dsXa = [];
  for (const fl of files) {
    let rows = [];
    if (/\.docx$/i.test(fl.name)) {
      const JSZip = (await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm')).default;
      const xml = await (await JSZip.loadAsync(await fl.arrayBuffer())).file('word/document.xml').async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      rows = [...doc.getElementsByTagNameNS(W, 'tr')].map(tr => [...tr.getElementsByTagNameNS(W, 'tc')].map(tc => [...tc.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('').trim()));
    } else {
      const XLSX = await loadXLSX(), wb = XLSX.read(await fl.arrayBuffer(), { type: 'array' });
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false }).map(r => r.map(v => String(v).trim()));
    }
    // dòng có mã 2 số → tỉnh; mã 5 số → xã (cột kế tiếp là tên, cột sau nữa là tỉnh)
    for (const r of rows) for (let j = 0; j < r.length - 1; j++) {
      const m = r[j], ten = r[j + 1];
      if (!ten || /^\d+$/.test(ten)) continue;
      if (/^\d{1,2}$/.test(m) && /^(tỉnh|thành phố|tp)\b/i.test(ten)) { dsTinh.push([m.padStart(2, '0'), ten]); break; }
      if (/^\d{5}$/.test(m)) { dsXa.push([m, ten, r[j + 2] || '']); break; }
    }
  }
  if (!dsTinh.length && !dsXa.length) throw new Error('Không tìm thấy mã tỉnh (2 số) hoặc mã xã (5 số) trong file.');
  if (dsTinh.length) { for (const k in tinh) delete tinh[k]; for (const [m, t] of dsTinh) tinh[m] = t; nguon.tinh = files.map(f => f.name).join(', '); }
  if (dsXa.length) {
    const theoTen = new Map(Object.entries(tinh).map(([m, t]) => [boDau(t).replace(/^(tinh|thanh pho|tp)\s+/, ''), m]));
    for (const k in xa) delete xa[k];
    for (const [m, t, tt] of dsXa) xa[m] = [t, theoTen.get(boDau(tt).replace(/^(tinh|thanh pho|tp)\s+/, '')) || tt];
    nguon.xa = files.map(f => f.name).join(', ');
  }
  await q(sb.from('th_dmhc').upsert({ id: 1, tinh, xa, nguon, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: S.me?.ho_ten || null }));
  await taiDMHC(true);
  return { tinh: dsTinh.length, xa: dsXa.length };
}
const boDau = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
function tenDiaBan(db) {
  const x = DMHC?.xa?.[db];
  if (x) return { ten: x[0], tinh: x[1], tenTinh: DMHC.tinh[x[1]] || x[1], hopLe: true, cap: 'xã' };
  if (DMHC?.tinh?.[db]) return { ten: DMHC.tinh[db], tinh: db, tenTinh: DMHC.tinh[db], hopLe: true, cap: 'tỉnh' };
  return { ten: db === '00000' ? 'Mã chưa xác định (00000)' : 'Không có trong danh mục', hopLe: false, cap: '' };
}
// Đọc file "Báo cáo chi tiết số dư" (xuất từ TABMIS): tìm dòng tiêu đề có "Mã tài khoản" và "Mã địa bàn"
function docSoDu(rows) {
  let h = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i++) { const t = (rows[i] || []).map(v => norm(v)); if (t.includes('mã tài khoản') && t.includes('mã địa bàn')) { h = i; break; } }
  if (h < 0) throw new Error('Không tìm thấy dòng tiêu đề có "Mã tài khoản" và "Mã địa bàn" – cần file Báo cáo chi tiết số dư.');
  const hd = rows[h].map(v => norm(v)), c = re => hd.findIndex(t => re.test(t));
  const C = { tk: c(/^mã tài khoản/), nd: c(/^mã ndkt/), cap: c(/^mã cấp ngân sách/), dv: c(/^mã đơn vị sử dụng ngân sách/), db: c(/^mã địa bàn/), ch: c(/^mã chương/), kb: c(/^mã kho bạc/), du: c(/^dư cuối kỳ vnd/) };
  if (C.dv < 0) throw new Error('Không tìm thấy cột "Mã đơn vị sử dụng ngân sách".');
  const txt = v => (v === null || v === undefined) ? '' : String(v).trim();
  const out = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r) continue;
    const tk = txt(r[C.tk]); if (!/^\d{3,5}$/.test(tk)) continue;
    const dvs = txt(r[C.dv]), k = dvs.indexOf('_');
    out.push({ tk, nd: txt(r[C.nd]), cap: txt(r[C.cap]), dv: k > 0 ? dvs.slice(0, k) : dvs, ten: k > 0 ? dvs.slice(k + 1) : '', db: txt(r[C.db]), ch: txt(r[C.ch]), kb: txt(r[C.kb]), du: Number(r[C.du]) || 0 });
  }
  const tieuDe = rows.slice(0, h).map(r => (r || []).filter(v => v !== null && v !== '').join(' ')).filter(Boolean);
  const m = tieuDe.join(' ').match(/từ ngày hiệu lực\s*([\d/]+).*?(?:đến ngày hiệu lực|đến ngày kết sổ)\s*([\d/]+)/i);
  return { rows: out, ky: m ? { tu: m[1], den: m[2] } : null, tieuDe };
}
function phanTichDB(f, st) {
  const dsTK = st.phamVi === 'ut' ? new Set(st.tk.split(/[^\d]+/).filter(Boolean)) : null;
  const dv = new Map(), sai = new Map();
  for (const r of f.rows) {
    if (dsTK && !dsTK.has(r.tk)) continue;
    if (st.kb !== '*' && r.kb !== st.kb) continue;
    if (st.bo0 && la0(r)) continue;
    if (!/^0*$/.test(r.dv) && r.dv) {
      const x = dv.get(r.dv) || { ma: r.dv, ten: r.ten, kb: new Set(), db: new Map(), soDong: 0 };
      x.soDong++; x.kb.add(r.kb);
      const d = x.db.get(r.db) || { db: r.db, soDong: 0, tk: new Set(), du: 0 };
      d.soDong++; d.tk.add(r.tk); d.du += r.du; x.db.set(r.db, d); dv.set(r.dv, x);
    }
    const t = tenDiaBan(r.db);
    if (!t.hopLe) { const s2 = sai.get(r.db) || { db: r.db, soDong: 0, dv: new Set(), tk: new Set(), kb: new Set() }; s2.soDong++; s2.dv.add(r.dv); s2.tk.add(r.tk); s2.kb.add(r.kb); sai.set(r.db, s2); }
  }
  const nhieu = [];
  for (const x of dv.values()) {
    if (x.db.size < st.nguong) continue;
    const dbs = [...x.db.values()].sort((a, b) => b.soDong - a.soDong);
    const tenDV = boDau(x.ten);
    for (const d of dbs) { Object.assign(d, tenDiaBan(d.db)); const loi = boDau(d.ten).replace(/^(xa|phuong|dac khu|tinh|thanh pho)\s+/, ''); d.khopTen = d.cap === 'xã' && loi.length > 2 && tenDV.includes(loi); }
    const chinh = dbs.find(d => d.khopTen) || dbs[0];
    dbs.forEach(d => d.chinh = d === chinh);
    nhieu.push({ ...x, dbs, chinh, lech: dbs.filter(d => !d.chinh) });
  }
  // ít mã địa bàn trước (thường là hạch toán nhầm), đơn vị trung ương hạch toán trên rất nhiều xã xuống cuối
  nhieu.sort((a, b) => a.db.size - b.db.size || a.ma.localeCompare(b.ma));
  return { tongDV: dv.size, nhieu, sai: [...sai.values()].sort((a, b) => b.soDong - a.soDong) };
}
async function viewDBHC(v) {
  const st = DBS, f = st.file;
  if (!DMHC) { v.innerHTML = '<div class="loading">Đang tải danh mục hành chính…</div>'; try { await taiDMHC(); } catch (e) { fail(e); } }
  v.innerHTML = `<div class="card dc-gon no-print"><h2>Đối chiếu mã địa bàn hành chính</h2>
    ${dongDC('Nguồn số liệu', `${f ? `<span class="dc-chip ok" title="${esc(f.tieuDe.join(' · '))}">✓ <b>Báo cáo chi tiết số dư</b> <span>${esc(f.ten_file)}${f.ky ? ` · ${esc(f.ky.tu)} – ${esc(f.ky.den)}` : ''} · ${fmtDong(f.rows.length)} dòng</span></span>` : '<span class="dc-chip no">○ <b>Báo cáo chi tiết số dư</b> <span>chưa tải file</span></span>'}
      <label class="btn small primary">📂 Tải file báo cáo chi tiết số dư…<input type="file" id="dbf" accept=".xls,.xlsx" hidden></label>
      <span class="muted small">File xuất từ TABMIS (cột Mã tài khoản, Mã đơn vị sử dụng ngân sách, Mã địa bàn…); nạp mỗi lần đối chiếu, chỉ xử lý trên máy bạn.</span>`)}
    ${dongDC('Danh mục', `<span class="dc-chip ${DMHC?.luu ? 'ok' : ''}">${DMHC?.luu ? '✓' : '○'} <b>${fmtDong(Object.keys(DMHC?.tinh || {}).length)} tỉnh, thành phố · ${fmtDong(Object.keys(DMHC?.xa || {}).length)} xã, phường, đặc khu</b>
      <span>${DMHC?.luu ? `lưu trên máy chủ · cập nhật ${esc(ngay(DMHC.cap_nhat_luc))}${DMHC.cap_nhat_boi ? ' · ' + esc(DMHC.cap_nhat_boi) : ''}` : 'bản kèm theo trang'}</span></span>
      ${DMHC?.nguon?.van_ban ? `<span class="muted small">${esc(DMHC.nguon.van_ban)}</span>` : ''}
      ${coSuaDMHC() ? '<label class="btn small ghost" title="Chọn file danh mục tỉnh (.xlsx) và/hoặc danh mục xã (.docx hoặc .xlsx) mới để thay danh mục trên máy chủ">🔄 Cập nhật danh mục…<input type="file" id="dbdm" accept=".xlsx,.xls,.docx" multiple hidden></label>' : ''}`)}
    ${dongDC('Phạm vi', `<label class="chk"><input type="radio" name="dbpv" value="ut" ${st.phamVi === 'ut' ? 'checked' : ''}> Tài khoản ưu tiên</label>
      <input id="dbtk" class="dc-sel" style="min-width:300px" value="${esc(st.tk)}" ${st.phamVi === 'ut' ? '' : 'disabled'} title="Danh sách mã tài khoản, cách nhau bằng dấu phẩy">
      <label class="chk"><input type="radio" name="dbpv" value="all" ${st.phamVi === 'all' ? 'checked' : ''}> Tất cả tài khoản</label>
      <span class="muted small" style="margin-left:12px">Đơn vị có từ</span>
      <select id="dbng" class="dc-sel">${[2, 3, 4].map(n => `<option value="${n}" ${st.nguong === n ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="muted small">mã địa bàn trở lên</span>
      <label class="chk" style="margin-left:12px" title="Không tính các dòng có Dư cuối kỳ bằng 0 khi tìm đơn vị nhiều mã địa bàn, khi xem dòng và khi xuất Excel"><input type="checkbox" id="db0" ${st.bo0 ? 'checked' : ''}> Bỏ dòng có dư cuối kỳ bằng 0${f ? ` <span class="muted small">(${fmtDong(f.rows.filter(la0).length)} dòng)</span>` : ''}</label>`)}
  </div><div id="dbkq"></div>`;
  v.querySelector('#dbf').addEventListener('change', async e => {
    const fl = e.target.files[0]; e.target.value = ''; if (!fl) return;
    const box = v.querySelector('#dbkq');
    box.innerHTML = '<div class="card"><div class="loading">Đang đọc file (file lớn có thể mất 10–30 giây)…</div></div>';
    try {
      const XLSX = await loadXLSX(); await taiDMHC();
      const wb = XLSX.read(await fl.arrayBuffer(), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: true });
      const x = docSoDu(rows); x.ten_file = fl.name; st.file = x; st.mo = new Set();
      toast(`Đã đọc ${fmtDong(x.rows.length)} dòng số dư.`, 'ok');
    } catch (err) { fail(err); }
    viewDBHC(v);
  });
  v.querySelector('#dbdm')?.addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    try { const n = await capNhatDMHC(files); toast(`Đã cập nhật danh mục trên máy chủ${n.tinh ? `: ${n.tinh} tỉnh` : ''}${n.xa ? `${n.tinh ? ',' : ':'} ${fmtDong(n.xa)} xã` : ''}.`, 'ok'); } catch (err) { fail(err); }
    viewDBHC(v);
  });
  v.querySelectorAll('[name=dbpv]').forEach(r => r.onchange = () => { st.phamVi = r.value; viewDBHC(v); });
  v.querySelector('#dbtk').onchange = e => { st.tk = e.target.value; viewDBHC(v); };
  v.querySelector('#dbng').onchange = e => { st.nguong = Number(e.target.value); viewDBHC(v); };
  v.querySelector('#db0').onchange = e => { st.bo0 = e.target.checked; st.mo = new Set(); viewDBHC(v); };
  const box = v.querySelector('#dbkq');
  if (!f) { box.innerHTML = '<div class="card"><p class="muted" style="margin:0">Bấm <b>📂 Tải file báo cáo chi tiết số dư…</b> ở trên để bắt đầu.</p></div>'; return; }
  await taiDMHC();
  veDBHC(box, st);
}
function veDBHC(box, st) {
  const f = st.file, kq = phanTichDB(f, { ...st, kb: '*' });
  const kbs = [...new Set(f.rows.map(r => r.kb))].filter(Boolean).sort();
  const theoKB = new Map(kbs.map(k => [k, 0])); for (const x of kq.nhieu) for (const k of x.kb) theoKB.set(k, (theoKB.get(k) || 0) + 1);
  const theoTK = new Map(); for (const x of kq.nhieu) for (const d of x.dbs) for (const t of d.tk) { const o = theoTK.get(t) || new Set(); o.add(x.ma); theoTK.set(t, o); }
  let ds = kq.nhieu.filter(x => st.kb === '*' || x.kb.has(st.kb));
  const q = boDau(st.tim);
  if (q) ds = ds.filter(x => boDau(x.ma + ' ' + x.ten + ' ' + x.dbs.map(d => d.db + ' ' + d.ten).join(' ')).includes(q));
  const pv = (st.phamVi === 'ut' ? `tài khoản ${esc(st.tk)}` : 'tất cả tài khoản') + (st.bo0 ? ', bỏ dòng dư cuối kỳ bằng 0' : '');
  const chip = d => `<span class="db-chip ${!d.hopLe ? 'sai' : d.chinh ? 'chinh' : 'khac'}" title="${esc(d.db)} – ${esc(d.ten)}${d.tenTinh && d.cap === 'xã' ? ', ' + esc(d.tenTinh) : ''} · ${d.soDong} dòng · TK ${esc([...d.tk].join(', '))} · dư cuối kỳ ${fmtDong(d.du)} đ">
    <b>${esc(d.db)}</b> ${esc(d.ten)}${d.cap === 'xã' && d.tinh !== '08' ? ` <i>(${esc(d.tenTinh)})</i>` : ''}${d.khopTen ? ' ★' : ''} · ${d.soDong} dòng</span>`;
  const HIEN = 1000;
  box.innerHTML = `<div class="card">
    <div class="dc-kq-dau"><h3>Tổng hợp kết quả</h3><div class="actions" style="margin:0">${coXuat() ? '<button class="btn primary" id="dbxuat">⬇ Xuất Excel kết quả</button>' : ''}</div></div>
    <div class="${kq.nhieu.length ? 'warnbox' : 'okbox'}">Trong phạm vi ${pv}: <b>${fmtDong(kq.nhieu.length)}</b> / ${fmtDong(kq.tongDV)} đơn vị sử dụng ngân sách hạch toán trên từ <b>${st.nguong}</b> mã địa bàn trở lên${kq.sai.length ? `; <b>${kq.sai.length}</b> mã địa bàn không có trong danh mục (${fmtDong(kq.sai.reduce((s, x) => s + x.soDong, 0))} dòng)` : ''}.</div>
    <div class="db-hai">
      <div><h3>Theo phòng giao dịch (mã kho bạc)</h3><div class="tbl-wrap"><table class="tbl ss"><thead><tr><th>Mã KBNN – phòng giao dịch</th><th>Số đơn vị nhiều mã địa bàn</th></tr></thead>
        <tbody>${kbs.map(k => `<tr class="click ${st.kb === k ? 'chon' : ''}" data-kb="${esc(k)}"><td>${esc(k)} – ${esc(tenPhongKB(k))}</td><td class="c">${theoKB.get(k) ? `<span class="chip am">${theoKB.get(k)}</span>` : '<span class="chip duong">0</span>'}</td></tr>`).join('')}</tbody></table></div></div>
      <div><h3>Theo tài khoản</h3><div class="tbl-wrap"><table class="tbl ss"><thead><tr><th>Mã tài khoản</th><th>Số đơn vị nhiều mã địa bàn có hạch toán</th></tr></thead>
        <tbody>${[...theoTK.entries()].sort((a, b) => b[1].size - a[1].size).map(([t, o]) => `<tr><td>${esc(t)}${TK_UU_TIEN.includes(t) ? ' <span class="chip">ưu tiên</span>' : ''}</td><td class="c"><b>${o.size}</b></td></tr>`).join('') || '<tr><td colspan="2" class="empty">Không có.</td></tr>'}</tbody></table></div></div>
    </div></div>
  <div class="card" id="dbct">
    <div class="dc-kq-dau"><h3>Chi tiết</h3></div>
    <div class="bar">
      <label>Xem<select id="dbloai"><option value="nhieu" ${st.loai === 'nhieu' ? 'selected' : ''}>Đơn vị có nhiều mã địa bàn (${kq.nhieu.length})</option><option value="sai" ${st.loai === 'sai' ? 'selected' : ''}>Mã địa bàn không có trong danh mục (${kq.sai.length})</option></select></label>
      <label>Phòng giao dịch<select id="dbkb"><option value="*">Tất cả</option>${kbs.map(k => `<option value="${esc(k)}" ${st.kb === k ? 'selected' : ''}>${esc(k)} – ${esc(tenPhongKB(k))} (${theoKB.get(k) || 0})</option>`).join('')}</select></label>
      <label style="min-width:260px">Tìm mã / tên đơn vị, mã / tên địa bàn<input id="dbtim" value="${esc(st.tim)}"></label>
    </div>
    ${st.loai === 'sai' ? `<div class="tbl-wrap tall"><table class="tbl ss"><thead><tr><th>Mã địa bàn</th><th>Ghi chú</th><th>Số dòng</th><th>Số đơn vị</th><th>Tài khoản</th><th>Mã KBNN</th></tr></thead>
      <tbody>${kq.sai.filter(x => st.kb === '*' || x.kb.has(st.kb)).map(x => `<tr><td><b>${esc(x.db || '(trống)')}</b></td><td>${esc(tenDiaBan(x.db).ten)}</td><td class="c">${fmtDong(x.soDong)}</td><td class="c">${x.dv.size}</td><td class="small">${esc([...x.tk].join(', '))}</td><td class="small">${esc([...x.kb].join(', '))}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Không có mã sai.</td></tr>'}</tbody></table></div>`
    : `<p class="small muted" style="margin:0 0 6px"><span class="db-chip chinh">xanh</span> địa bàn chính của đơn vị (trùng tên xã trong tên đơn vị ★, hoặc nhiều dòng nhất) · <span class="db-chip khac">cam</span> địa bàn khác cần rà soát · <span class="db-chip sai">đỏ</span> mã không có trong danh mục. Bấm "Xem dòng" để xem các dòng hạch toán.</p>
    <div class="tbl-wrap tall"><table class="tbl ss db-bang"><thead><tr><th>STT</th><th>Mã ĐVSDNS</th><th class="ten">Tên đơn vị sử dụng ngân sách</th><th>Mã KBNN</th><th>Số mã<br>địa bàn</th><th>Các mã địa bàn</th><th></th></tr></thead>
    <tbody>${ds.slice(0, HIEN).map((x, i) => `<tr><td class="c">${i + 1}</td><td><b>${esc(x.ma)}</b></td><td class="ten" title="${esc(x.ten)}">${esc(x.ten)}</td><td class="small">${esc([...x.kb].join(', '))}</td><td class="c"><span class="chip am">${x.db.size}</span></td>
      <td class="db-ds">${(st.mo.has(x.ma) ? x.dbs : x.dbs.slice(0, 8)).map(chip).join(' ')}${!st.mo.has(x.ma) && x.dbs.length > 8 ? ` <span class="muted small">+ ${x.dbs.length - 8} mã khác (bấm "Xem dòng")</span>` : ''}</td><td><button class="btn small ghost" data-mo="${esc(x.ma)}">${st.mo.has(x.ma) ? 'Ẩn' : 'Xem dòng'}</button></td></tr>
      ${st.mo.has(x.ma) ? `<tr class="db-mo"><td></td><td colspan="6">${bangDongDB(f, x, st)}</td></tr>` : ''}`).join('') || '<tr><td colspan="7" class="empty">Không có đơn vị phù hợp.</td></tr>'}</tbody></table></div>
    <p class="small muted">${ds.length > HIEN ? `Đang hiện ${fmtDong(HIEN)}/${fmtDong(ds.length)} đơn vị – xuất Excel để xem đủ.` : `${fmtDong(ds.length)} đơn vị.`}</p>`}
  </div>`;
  const ve = () => veDBHC(box, st);
  box.querySelectorAll('tr[data-kb]').forEach(tr => tr.onclick = () => { st.kb = st.kb === tr.dataset.kb ? '*' : tr.dataset.kb; ve(); box.querySelector('#dbct').scrollIntoView({ behavior: 'smooth' }); });
  box.querySelector('#dbkb').onchange = e => { st.kb = e.target.value; ve(); };
  box.querySelector('#dbloai').onchange = e => { st.loai = e.target.value; ve(); };
  box.querySelectorAll('[data-mo]').forEach(b => b.onclick = () => { const m = b.dataset.mo; st.mo.has(m) ? st.mo.delete(m) : st.mo.add(m); ve(); });
  let hen; box.querySelector('#dbtim').oninput = e => { st.tim = e.target.value; clearTimeout(hen); hen = setTimeout(() => { ve(); const i = box.querySelector('#dbtim'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
  box.querySelector('#dbxuat')?.addEventListener('click', () => xuatDBHC(kq, st).catch(fail));
}
const dongCuaDV = (f, x, st) => { const dsTK = st.phamVi === 'ut' ? new Set(st.tk.split(/[^\d]+/).filter(Boolean)) : null; return f.rows.filter(r => r.dv === x.ma && (!dsTK || dsTK.has(r.tk)) && !(st.bo0 && la0(r))); };
function bangDongDB(f, x, st) {
  let ds = dongCuaDV(f, x, st);
  const it = ds.length > 200; if (it) ds = ds.filter(r => r.db !== x.chinh.db);
  return `${it ? `<p class="small muted" style="margin:4px 0">Đơn vị có nhiều dòng – chỉ hiện ${ds.length} dòng hạch toán khác địa bàn chính ${esc(x.chinh.db)}.</p>` : ''}
  <table class="tbl ss small"><thead><tr><th>Mã TK</th><th>Mã NDKT</th><th>Cấp NS</th><th>Mã địa bàn</th><th>Tên địa bàn</th><th>Mã chương</th><th>Mã KBNN</th><th>Dư cuối kỳ (đồng)</th></tr></thead>
  <tbody>${ds.sort((a, b) => (a.db === x.chinh.db) - (b.db === x.chinh.db) || a.db.localeCompare(b.db) || a.tk.localeCompare(b.tk)).map(r => `<tr class="${r.db === x.chinh.db ? '' : 'db-lech'}"><td>${esc(r.tk)}</td><td>${esc(r.nd)}</td><td class="c">${esc(r.cap)}</td><td><b>${esc(r.db)}</b></td><td>${esc(tenDiaBan(r.db).ten)}</td><td>${esc(r.ch)}</td><td>${esc(r.kb)}</td><td class="num">${fmtDong(r.du)}</td></tr>`).join('')}</tbody></table>`;
}
async function xuatDBHC(kq, st) {
  const ExcelJS = await loadExcelJS(), f = st.file, wb = new ExcelJS.Workbook(), NF = '#,##0;[Red]-#,##0;"-"';
  const w0 = wb.addWorksheet('Tong hop');
  w0.addRow(['ĐỐI CHIẾU MÃ ĐỊA BÀN HÀNH CHÍNH – ĐƠN VỊ SỬ DỤNG NGÂN SÁCH HẠCH TOÁN TRÊN NHIỀU MÃ ĐỊA BÀN']).font = { bold: true, size: 13 };
  w0.addRow([`File: ${f.ten_file}${f.ky ? ` (${f.ky.tu} – ${f.ky.den})` : ''}. Phạm vi: ${st.phamVi === 'ut' ? 'tài khoản ' + st.tk : 'tất cả tài khoản'}; từ ${st.nguong} mã địa bàn trở lên${st.bo0 ? '; bỏ dòng dư cuối kỳ bằng 0' : ''}.`]);
  w0.addRow([`Số đơn vị nhiều mã địa bàn: ${kq.nhieu.length} / ${kq.tongDV}. Mã địa bàn không có trong danh mục: ${kq.sai.length}.`]);
  const w1 = wb.addWorksheet('Don vi nhieu dia ban', { views: [{ state: 'frozen', ySplit: 1 }] });
  w1.addRow(['STT', 'Mã ĐVSDNS', 'Tên đơn vị sử dụng ngân sách', 'Mã KBNN', 'Số mã địa bàn', 'Mã địa bàn', 'Tên địa bàn', 'Tỉnh', 'Địa bàn chính', 'Khớp tên đơn vị', 'Có trong danh mục', 'Số dòng', 'Tài khoản', 'Dư cuối kỳ (đồng)']).font = { bold: true };
  kq.nhieu.forEach((x, i) => x.dbs.forEach(d => {
    const r = w1.addRow([i + 1, x.ma, x.ten, [...x.kb].join(', '), x.db.size, d.db, d.ten, d.tenTinh || '', d.chinh ? 'Chính' : 'Cần rà soát', d.khopTen ? 'Có' : '', d.hopLe ? 'Có' : 'Không', d.soDong, [...d.tk].join(', '), d.du]);
    if (!d.chinh) r.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: d.hopLe ? 'FFFFF4E5' : 'FFFDE2E2' } };
  }));
  [6, 11, 50, 12, 9, 10, 26, 22, 13, 10, 10, 8, 22, 18].forEach((w, i) => w1.getColumn(i + 1).width = w); w1.getColumn(14).numFmt = NF;
  w1.autoFilter = { from: 'A1', to: 'N1' };
  const w2 = wb.addWorksheet('Chi tiet dong', { views: [{ state: 'frozen', ySplit: 1 }] });
  w2.addRow(['Mã ĐVSDNS', 'Tên đơn vị', 'Mã TK', 'Mã NDKT', 'Cấp NS', 'Mã địa bàn', 'Tên địa bàn', 'Địa bàn chính', 'Mã chương', 'Mã KBNN', 'Dư cuối kỳ (đồng)']).font = { bold: true };
  for (const x of kq.nhieu) for (const r of dongCuaDV(f, x, st)) { const row = w2.addRow([x.ma, x.ten, r.tk, r.nd, r.cap, r.db, tenDiaBan(r.db).ten, r.db === x.chinh.db ? 'Chính' : 'Cần rà soát', r.ch, r.kb, r.du]); if (r.db !== x.chinh.db) row.getCell(8).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4E5' } }; }
  [11, 45, 8, 9, 7, 10, 26, 13, 9, 9, 18].forEach((w, i) => w2.getColumn(i + 1).width = w); w2.getColumn(11).numFmt = NF;
  w2.autoFilter = { from: 'A1', to: 'K1' };
  const w3 = wb.addWorksheet('Ma khong co trong DM');
  w3.addRow(['Mã địa bàn', 'Ghi chú', 'Số dòng', 'Số đơn vị', 'Tài khoản', 'Mã KBNN']).font = { bold: true };
  for (const x of kq.sai) w3.addRow([x.db, tenDiaBan(x.db).ten, x.soDong, x.dv.size, [...x.tk].join(', '), [...x.kb].join(', ')]);
  [12, 30, 10, 10, 40, 30].forEach((w, i) => w3.getColumn(i + 1).width = w);
  const buf = await wb.xlsx.writeBuffer();
  await luuFile(buf, `Doi chieu ma dia ban ${(f.ky?.den || ddmmyyyy(new Date())).replace(/\//g, '.')}.xlsx`);
}


// ---- CHẤM SỐ LIỆU BÁO CÁO CHI TIẾT SỐ DƯ THEO MỤC LỤC NGÂN SÁCH (kho dữ liệu mlns.json + danh mục hành chính)
const CHS = { file: null, tinh: '08', bo0: true, bat: { baibo: true, dbhc: true, cap3: true }, phong: '*', loai: '*', tim: '', tra: '' };
let MLNS = null;
async function taiMLNS() { if (!MLNS) MLNS = await (await fetch(new URL('./mlns.json', import.meta.url))).json(); return MLNS; }
async function docFileCham(files) {
  const XLSX = await loadXLSX(), sheets = [], ten = [];
  for (const fl of files) {
    const wb = XLSX.read(await fl.arrayBuffer(), { type: 'array' });
    let gap = 0;
    for (const n of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true, blankrows: false });
      const sh = CH.docSheetSoDu(rows, n);
      if (sh && sh.rows.length) { sh.tenFile = fl.name; sheets.push(sh); gap++; }
    }
    if (gap) ten.push(fl.name); else toast(`Không thấy báo cáo chi tiết số dư trong file ${fl.name} (cần dòng tiêu đề có "Mã tài khoản", "Mã địa bàn").`, 'err');
  }
  if (!sheets.length) throw new Error('Không đọc được sheet báo cáo chi tiết số dư nào.');
  const ky = sheets.find(x => x.ky)?.ky || null;
  return { sheets, ten, ky, soDong: sheets.reduce((s, x) => s + x.rows.length, 0) };
}
function traMa(M, q) {
  q = String(q || '').trim(); if (!q) return [];
  const bd = CH.boDau(q), kq = [], them = (phan, ma, ten, phu = '') => kq.push({ phan, ma, ten, phu, bo: M.baibo.find(b => b.ma === ma && b.phan === { 'Chương': 'chuong', 'Khoản': 'khoan', 'Tiểu mục': 'ndkt' }[phan]) });
  const khop = (ma, ten) => ma === q || (q.length >= 3 && (ma.startsWith(q) || CH.boDau(ten).includes(bd)));
  for (const [ma, ten] of Object.entries(M.chuong)) if (khop(ma, ten)) them('Chương', ma, ten);
  for (const [ma, [ten, l]] of Object.entries(M.khoan)) if (khop(ma, ten)) them('Khoản', ma, ten, `Loại ${l} – ${M.loai[l] || ''}`);
  for (const [ma, ten] of Object.entries(M.muc)) if (khop(ma, ten)) them('Mục', ma, ten);
  for (const [ma, [ten, mu]] of Object.entries(M.ndkt)) if (khop(ma, ten)) them('Tiểu mục', ma, ten, `Mục ${mu} – ${M.muc[mu] || ''}`);
  for (const [ma, ten] of Object.entries(M.ctmt || {})) if (khop(ma, ten)) them('CTMT', ma, ten);
  return kq.slice(0, 60);
}
async function viewCham(v) {
  const st = CHS, f = st.file;
  if (!MLNS || !DMHC) { v.innerHTML = '<div class="loading">Đang tải kho dữ liệu mục lục ngân sách…</div>'; try { await Promise.all([taiMLNS(), taiDMHC()]); } catch (e) { fail(e); } }
  const M = MLNS;
  v.innerHTML = `<div class="card dc-gon no-print"><h2>Chấm số liệu báo cáo chi tiết số dư theo Mục lục ngân sách</h2>
    ${dongDC('Nguồn số liệu', `${f ? `<span class="dc-chip ok" title="${esc(f.sheets.map(x => `${x.tenFile} · sheet ${x.ten}: ${x.rows.length} dòng`).join('\n'))}">✓ <b>Báo cáo chi tiết số dư</b> <span>${esc(f.ten.join(', '))} · ${f.sheets.length} sheet${f.ky ? ` · ${esc(f.ky.tu)} – ${esc(f.ky.den)}` : ''} · ${fmtDong(f.soDong)} dòng</span></span>` : '<span class="dc-chip no">○ <b>Báo cáo chi tiết số dư</b> <span>chưa tải file</span></span>'}
      <label class="btn small primary">📂 Tải file P_BAOCAOSODU_12_COA…<input type="file" id="chf" accept=".xls,.xlsx" multiple hidden></label>
      <span class="muted small">Chọn một hoặc nhiều file; đọc mọi sheet (mỗi phòng giao dịch một sheet). File chỉ xử lý trên máy bạn.</span>`)}
    ${dongDC('Kho dữ liệu', `<span class="dc-chip ok" title="${esc(M.nguon.van_ban)}">✓ <b>Mục lục NSNN</b> <span>${fmtDong(Object.keys(M.chuong).length)} chương · ${fmtDong(Object.keys(M.khoan).length)} khoản · ${fmtDong(Object.keys(M.ndkt).length)} tiểu mục · ${fmtDong(Object.keys(M.ctmt || {}).length)} mã CTMT · <b>${M.baibo.length}</b> mã bãi bỏ</span></span>
      <span class="dc-chip ${DMHC?.xa ? 'ok' : 'no'}">${DMHC?.xa ? '✓' : '○'} <b>Danh mục hành chính</b> <span>${fmtDong(Object.keys(DMHC?.xa || {}).length)} xã, phường, đặc khu</span></span>
      <span class="muted small">${esc(M.nguon.van_ban)}</span>`)}
    ${dongDC('Quy tắc', `${Object.entries(CH.NHOM_QT).map(([k, t]) => `<label class="chk"><input type="checkbox" data-qt="${k}" ${st.bat[k] ? 'checked' : ''}> ${esc(t)}</label>`).join('')}
      <span class="muted small" style="margin-left:8px">Mã tỉnh</span><input id="chtinh" class="dc-sel" style="width:56px" value="${esc(st.tinh)}">
      <label class="chk" style="margin-left:8px"><input type="checkbox" id="ch0" ${st.bo0 ? 'checked' : ''}> Bỏ dòng có dư cuối kỳ bằng 0</label>`)}
  </div><div id="chkq"></div>
  <div class="card no-print"><div class="dc-kq-dau"><h3>Kho dữ liệu mục lục ngân sách</h3></div>
    <div class="bar"><label style="min-width:340px">Tra mã hoặc tên (chương, khoản, mục, tiểu mục, CTMT)<input id="chtra" value="${esc(st.tra)}" placeholder="VD: 121, 7054, chuyển đổi số…"></label></div>
    <div id="chtrakq"></div>
    <h3 style="margin-top:14px">Mã đã bãi bỏ đang áp dụng khi chấm</h3>
    <div class="tbl-wrap"><table class="tbl ss"><thead><tr><th>Phân đoạn</th><th>Mã</th><th>Tên</th><th>Văn bản</th><th>Hiệu lực từ</th><th>Hạch toán thay bằng</th></tr></thead>
    <tbody>${M.baibo.map(b => `<tr><td>${{ chuong: 'Chương', khoan: 'Khoản (mã ngành kinh tế)', ndkt: 'Tiểu mục (mã NDKT)' }[b.phan]}</td><td class="c"><b>${esc(b.ma)}</b></td><td>${esc(b.ten)}</td><td class="small">${esc(b.vb)} – ${esc(b.dieu || '')}</td><td class="c">${esc(CH.ngayVN(b.tu))}</td><td class="small">${esc(b.thay || '')}</td></tr>`).join('')}</tbody></table></div></div>`;
  v.querySelector('#chf').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    const box = v.querySelector('#chkq');
    box.innerHTML = '<div class="card"><div class="loading">Đang đọc file (file lớn có thể mất 10–30 giây)…</div></div>';
    try { st.file = await docFileCham(files); st.phong = '*'; st.loai = '*'; toast(`Đã đọc ${fmtDong(st.file.soDong)} dòng số dư (${st.file.sheets.length} sheet).`, 'ok'); } catch (err) { fail(err); }
    viewCham(v);
  });
  v.querySelectorAll('[data-qt]').forEach(c => c.onchange = () => { st.bat[c.dataset.qt] = c.checked; viewCham(v); });
  v.querySelector('#chtinh').onchange = e => { st.tinh = e.target.value.trim().padStart(2, '0'); viewCham(v); };
  v.querySelector('#ch0').onchange = e => { st.bo0 = e.target.checked; viewCham(v); };
  const veTra = () => {
    const kq = traMa(M, st.tra), b = v.querySelector('#chtrakq');
    b.innerHTML = !st.tra.trim() ? '' : kq.length ? `<div class="tbl-wrap" style="max-height:340px"><table class="tbl ss"><thead><tr><th>Phân đoạn</th><th>Mã</th><th>Tên</th><th>Thuộc</th><th>Tình trạng</th></tr></thead>
      <tbody>${kq.map(x => `<tr><td>${esc(x.phan)}</td><td class="c"><b>${esc(x.ma)}</b></td><td>${esc(x.ten)}</td><td class="small">${esc(x.phu)}</td><td>${x.bo ? `<span class="chip am">Bãi bỏ từ ${esc(CH.ngayVN(x.bo.tu))}</span>` : '<span class="chip duong">Đang dùng</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Không tìm thấy mã phù hợp.</p>';
  };
  let hen; v.querySelector('#chtra').oninput = e => { st.tra = e.target.value; clearTimeout(hen); hen = setTimeout(veTra, 250); };
  veTra();
  const box = v.querySelector('#chkq');
  if (!f) { box.innerHTML = '<div class="card"><p class="muted" style="margin:0">Bấm <b>📂 Tải file P_BAOCAOSODU_12_COA…</b> ở trên để bắt đầu chấm.</p></div>'; return; }
  veCham(box, st);
}
function veCham(box, st) {
  const f = st.file, ctx = CH.taoNguCanh(MLNS, DMHC, { tinh: st.tinh, den: f.ky?.den });
  const kq = CH.chamTatCa(f, ctx, { bat: st.bat, bo0: st.bo0 });
  const loais = kq.loai.map(x => x[0]);
  const phongs = [...new Set(f.sheets.flatMap(s => s.rows.map(r => r.kb)))].filter(Boolean).sort();
  const pm = new Map(kq.phong.map(p => [p.kb, p]));
  let ds = kq.ds.filter(r => (st.phong === '*' || r.kb === st.phong) && (st.loai === '*' || r.loi.some(l => l.loai === st.loai)));
  const q = CH.boDau(st.tim);
  if (q) ds = ds.filter(r => CH.boDau([r.tk, r.nd, r.dv, r.ten, r.db, r.ch, r.nkt].join(' ')).includes(q));
  const coTay = f.sheets.some(s => s.coTay);
  const HIEN = 1500;
  const o = (kb, l, n) => n ? `<td class="c click-o" data-kb="${esc(kb)}" data-l="${esc(l)}"><span class="chip am">${fmtDong(n)}</span></td>` : '<td class="c">-</td>';
  box.innerHTML = `<div class="card">
    <div class="dc-kq-dau"><h3>Tổng hợp kết quả chấm</h3><div class="actions" style="margin:0">
      <label class="chk small"><input type="checkbox" id="chchiloi"> Chỉ xuất dòng lỗi</label>
      <button class="btn primary" id="chxuat">⬇ Xuất Excel theo mẫu (cột Lỗi)</button></div></div>
    <div class="${kq.ds.length ? 'warnbox' : 'okbox'}">${kq.ds.length ? `Có <b>${fmtDong(kq.ds.length)}</b> / ${fmtDong(f.soDong)} dòng có lỗi${f.ky ? ` (số liệu đến ${esc(f.ky.den)})` : ''}.` : '✓ Không phát hiện lỗi theo các quy tắc đang bật.'}
      ${st.bo0 ? ' Đã bỏ các dòng dư cuối kỳ bằng 0.' : ''}</div>
    <div class="tbl-wrap"><table class="tbl ss"><thead><tr><th>Mã KBNN – phòng giao dịch</th><th>Số dòng lỗi</th>${loais.map(l => `<th>${esc(l)}</th>`).join('')}</tr></thead>
    <tbody>${phongs.map(k => { const p = pm.get(k); return `<tr class="${st.phong === k ? 'chon' : ''}"><td class="click-o" data-kb="${esc(k)}" data-l="*">${esc(k)} – ${esc(tenPhongKB(k))}</td>${o(k, '*', p?.soDong)}${loais.map(l => o(k, l, p?.loai[l])).join('')}</tr>`; }).join('')}
      <tr class="l0"><td>Tổng cộng</td>${o('*', '*', kq.ds.length)}${kq.loai.map(([l, n]) => o('*', l, n)).join('')}</tr></tbody></table></div>
    ${coTay ? `<p class="small muted">File có sẵn cột “Lỗi” chấm tay: ${fmtDong(f.sheets.reduce((s, x) => s + x.rows.filter(r => r.tay).length, 0))} dòng; máy và tay cùng chấm lỗi ở ${fmtDong(kq.ds.filter(r => r.tay).length)} dòng. Khi xuất, cột Lỗi được chấm lại theo máy.</p>` : ''}
  </div>
  <div class="card" id="chct"><div class="dc-kq-dau"><h3>Chi tiết dòng lỗi</h3></div>
    <div class="bar">
      <label>Phòng giao dịch<select id="chph"><option value="*">Tất cả</option>${phongs.map(k => `<option value="${esc(k)}" ${st.phong === k ? 'selected' : ''}>${esc(k)} – ${esc(tenPhongKB(k))} (${pm.get(k)?.soDong || 0})</option>`).join('')}</select></label>
      <label>Loại lỗi<select id="chlo"><option value="*">Tất cả (${kq.ds.length})</option>${kq.loai.map(([l, n]) => `<option value="${esc(l)}" ${st.loai === l ? 'selected' : ''}>${esc(l)} (${n})</option>`).join('')}</select></label>
      <label style="min-width:260px">Tìm TK, NDKT, mã / tên đơn vị, ĐBHC…<input id="chtim" value="${esc(st.tim)}"></label>
    </div>
    <div class="tbl-wrap tall"><table class="tbl ss ch-bang"><thead><tr><th>STT</th><th>Mã KBNN</th><th>Mã TK</th><th>Mã NDKT</th><th>Cấp NS</th><th class="ten">Đơn vị sử dụng ngân sách</th><th>Mã ĐBHC</th><th>Mã chương</th><th>Mã NKT</th><th>Mã nguồn</th><th>Dư cuối kỳ (đồng)</th><th>Lỗi</th><th class="nxc">Ghi chú</th></tr></thead>
    <tbody>${ds.slice(0, HIEN).map((r, i) => { const t = n => r.loi.some(l => l.loai === n) ? ' lechct' : ''; return `<tr><td class="c">${i + 1}</td><td class="c">${esc(r.kb)}</td><td class="c">${esc(r.tk)}</td><td class="c${t(CH.LOI.NDKT)}">${esc(r.nd)}</td><td class="c${t(CH.LOI.CAP3)}">${esc(r.cap)}</td>
      <td class="ten" title="${esc(r.dv + '_' + r.ten)}"><b>${esc(r.dv)}</b> ${esc(r.ten)}</td><td class="c${t(CH.LOI.DBHC)}"><b>${esc(r.db)}</b></td><td class="c${t(CH.LOI.CHUONG)}">${esc(r.ch)}</td><td class="c${t(CH.LOI.NKT)}">${esc(r.nkt)}</td><td class="c">${esc(r.ng)}</td>
      <td class="num">${fmtDong(r.du)}</td><td class="small loi-c"><b>${[...new Set(r.loi.map(l => l.loai))].map(esc).join('<br>')}</b></td><td class="small nxc">${esc(r.loi.map(l => l.ghi).join('; '))}</td></tr>`; }).join('') || '<tr><td colspan="13" class="empty">Không có dòng lỗi phù hợp.</td></tr>'}</tbody></table></div>
    <p class="small muted">${ds.length > HIEN ? `Đang hiện ${fmtDong(HIEN)}/${fmtDong(ds.length)} dòng – xuất Excel để xem đủ.` : `${fmtDong(ds.length)} dòng.`} Ô tô màu là phân đoạn bị chấm lỗi.</p></div>`;
  const ve = () => veCham(box, st);
  box.querySelectorAll('.click-o').forEach(td => td.onclick = () => { st.phong = td.dataset.kb; st.loai = td.dataset.l; ve(); box.querySelector('#chct').scrollIntoView({ behavior: 'smooth' }); });
  box.querySelector('#chph').onchange = e => { st.phong = e.target.value; ve(); };
  box.querySelector('#chlo').onchange = e => { st.loai = e.target.value; ve(); };
  let hen; box.querySelector('#chtim').oninput = e => { st.tim = e.target.value; clearTimeout(hen); hen = setTimeout(() => { ve(); const i = box.querySelector('#chtim'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
  box.querySelector('#chxuat').onclick = async ev => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Đang tạo file…';
    try { await xuatCham(f, kq, st, box.querySelector('#chchiloi').checked); } catch (e) { fail(e); }
    b.disabled = false; b.textContent = '⬇ Xuất Excel theo mẫu (cột Lỗi)';
  };
}
// Xuất Excel đúng mẫu báo cáo chi tiết số dư: mỗi sheet gốc một sheet (giữ tiêu đề, cột gốc) + cột "Lỗi", "Ghi chú"; sheet đầu tổng hợp
async function xuatCham(f, kq, st, chiLoi) {
  const ExcelJS = await loadExcelJS(), wb = new ExcelJS.Workbook(), NF = '#,##0;[Red]-#,##0;0';
  const loais = kq.loai.map(x => x[0]);
  const w0 = wb.addWorksheet('Tong hop');
  w0.addRow(['TỔNG HỢP KẾT QUẢ CHẤM SỐ LIỆU BÁO CÁO CHI TIẾT SỐ DƯ THEO MỤC LỤC NGÂN SÁCH']).font = { bold: true, size: 13 };
  w0.addRow([`Số liệu${f.ky ? ` từ ngày ${f.ky.tu} đến ngày ${f.ky.den}` : ''}. File: ${f.ten.join(', ')}.`]);
  w0.addRow([`Quy tắc: ${Object.entries(CH.NHOM_QT).filter(([k]) => st.bat[k]).map(([, t]) => t).join('; ')}. Mã tỉnh ${st.tinh}.${st.bo0 ? ' Bỏ dòng dư cuối kỳ bằng 0.' : ''} Kho dữ liệu: ${MLNS.nguon.van_ban}.`]);
  w0.addRow([]);
  const hd = w0.addRow(['Mã KBNN', 'Phòng giao dịch', 'Số dòng lỗi', ...loais]); hd.font = { bold: true }; hd.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; hd.height = 32;
  for (const p of kq.phong) w0.addRow([p.kb, tenPhongKB(p.kb), p.soDong, ...loais.map(l => p.loai[l] || 0)]);
  w0.addRow(['', 'Tổng cộng', kq.ds.length, ...kq.loai.map(x => x[1])]).font = { bold: true };
  [10, 26, 12, ...loais.map(() => 18)].forEach((w, i) => w0.getColumn(i + 1).width = w);
  const ten = new Set(['Tong hop']);
  for (const sh of f.sheets) {
    let n = String(sh.ten || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Sheet', k = 2; while (ten.has(n)) n = `${n.slice(0, 26)}_${k++}`; ten.add(n);
    const ws = wb.addWorksheet(n);
    for (const r of sh.tieuDe) ws.addRow(r.map(v => v === '' ? null : v));
    const nc = sh.header.length, h = ws.addRow([...sh.header, 'Lỗi', 'Ghi chú']);
    h.font = { bold: true }; h.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
    h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F1' } }; c.border = { bottom: { style: 'thin' } }; });
    const hRow = h.number;
    ws.views = [{ state: 'frozen', ySplit: hRow }];
    for (const r of sh.rows) {
      if (chiLoi && !r.loi?.length) continue;
      const row = ws.addRow([...r.g.map(v => v === undefined ? null : v), r.loi?.length ? [...new Set(r.loi.map(l => l.loai))].join('; ') : null, r.loi?.length ? r.loi.map(l => l.ghi).join('; ') : null]);
      if (r.loi?.length) for (const c of [nc + 1, nc + 2]) { const cell = row.getCell(c); cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } }; cell.font = { color: { argb: 'FFC00000' }, bold: c === nc + 1 }; }
    }
    sh.header.forEach((t, i) => { const col = ws.getColumn(i + 1); const so = /dư|phát sinh/i.test(t); col.width = /đơn vị sử dụng/i.test(t) ? 42 : so ? 18 : 10; if (so) col.numFmt = NF; });
    ws.getColumn(nc + 1).width = 26; ws.getColumn(nc + 2).width = 60;
    ws.autoFilter = { from: { row: hRow, column: 1 }, to: { row: hRow, column: nc + 2 } };
  }
  const buf = await wb.xlsx.writeBuffer();
  await luuFile(buf, `Cham so lieu so du${f.ky ? ' den ' + f.ky.den.replace(/\//g, '.') : ''}.xlsx`);
}


// ---- MẪU SỐ 03/QTNĐ THEO CHỦ ĐẦU TƯ TỪ FILE TT85 (Biểu 03KBQT); chủ đầu tư lấy từ Danh mục dự án của BCĐT-TQ (bcdttq.vercel.app)
const BCDTTQ = 'https://bcdttq.vercel.app/';
const Q3S = { kq: null, ten: '', dm: null, luc: 0, kt: null, dang: '', phong: '*', cdt: '*', lon: false, xem: false, mau: '03', du: true };
const q3Pgd = () => new Set(Q3S.phong === '*' ? Q3S.kq.khoi.map(k => k.pgd) : [Q3S.phong]);
async function q3Tra(v, moi = false) {
  const st = Q3S; st.dang = 'Đang tra thông tin dự án trong Danh mục dự án (BCĐT-TQ)…'; st.kt = null; viewQt03(v);
  try {
    const ma = [...new Set(st.kq.dong.filter(d => Q3.coSo(d.v)).map(d => d.ma))];
    const r = await Q3.traDanhMuc(ma, moi); st.dm = r.da || {}; st.luc = r.luc || Date.now(); st.kt = Q3.kiem(st.kq, st.dm, q3Pgd());
  } catch (e) { st.dm = null; fail(new Error('Không tra được Danh mục dự án trên BCĐT-TQ: ' + (e.message || e))); }
  st.dang = ''; viewQt03(v);
}
function viewQt03(v) {
  const st = Q3S, kq = st.kq, kt = st.kt;
  v.innerHTML = `<div class="card dc-gon no-print"><h2>📑 Mẫu số 01, 03/QTNĐ theo chủ đầu tư từ báo cáo TT85</h2>
    <p class="muted small" style="margin:4px 0 6px">Tải báo cáo THBC theo <b>Thông tư 85 – Biểu 03KBQT</b> (tổng hợp theo đơn vị và chi tiết dự án). Mã dự án được xếp vào chủ đầu tư theo <b>Danh mục dự án</b> trên <a href="${BCDTTQ}" target="_blank" rel="noopener">BCĐT-TQ</a>, rồi lập <b>Mẫu số 01/QTNĐ</b> (báo cáo quyết toán của chủ đầu tư) hoặc <b>Mẫu số 03/QTNĐ</b> (báo cáo chi tiết) theo Thông tư 91/2025/TT-BTC cho từng chủ đầu tư. File Excel chỉ xử lý trên máy bạn; chỉ danh sách mã dự án được gửi đi để tra Danh mục.</p>
    ${dongDC('Nguồn số liệu', `${kq ? `<span class="dc-chip ok">✓ <b>Báo cáo TT85</b> <span>${esc(st.ten)}${kq.den ? ` · ${esc(kq.tu)} – ${esc(kq.den)}` : ''} · ${kq.khoi.length} khối KBNN · ${fmtDong(new Set(kq.dong.map(d => d.ma)).size)} dự án</span></span>` : '<span class="dc-chip no">○ <b>Báo cáo TT85 (Biểu 03KBQT)</b> <span>chưa tải file</span></span>'}
      <label class="btn small primary">📂 Tải file TT85…<input type="file" id="q3f" accept=".xls,.xlsx" hidden></label>`)}
    ${kq ? dongDC('Danh mục dự án', `${st.dm ? `<span class="dc-chip ok">✓ <b>BCĐT-TQ</b> <span>đã tra ${fmtDong(Object.keys(st.dm).length)} mã lúc ${esc(ngay(st.luc))}</span></span>` : '<span class="dc-chip no">○ <b>BCĐT-TQ</b> <span>chưa tra</span></span>'}
      <button class="btn small" id="q3k" ${st.dang ? 'disabled' : ''}>🔄 Kiểm tra lại</button> <a class="btn small" href="${BCDTTQ}" target="_blank" rel="noopener">↗ Mở Danh mục dự án (BCĐT-TQ)</a>`) : ''}
    ${dongDC('Mẫu báo cáo', `<select id="q3m" class="dc-sel"><option value="01" ${st.mau === '01' ? 'selected' : ''}>Mẫu số 01/QTNĐ – Báo cáo quyết toán của chủ đầu tư (25 cột)</option><option value="03" ${st.mau === '03' ? 'selected' : ''}>Mẫu số 03/QTNĐ – Báo cáo chi tiết quyết toán (24 cột)</option></select>
      ${st.mau === '01' ? `<label class="chk"><input type="checkbox" id="q3du" ${st.du ? 'checked' : ''}> Ghi đủ các dòng “Vốn trong nước / Vốn nước ngoài…” dưới từng ngành, dự án (như mẫu)</label>` : ''}`)}
    ${kq && kq.khoi.length > 1 ? dongDC('Phòng', `<select id="q3p" class="dc-sel"><option value="*">Tất cả các khối KBNN trong file (${kq.khoi.length})</option>${kq.khoi.map(k => `<option value="${esc(k.pgd)}" ${st.phong === k.pgd ? 'selected' : ''}>${esc(k.ma)} – ${esc(k.pgd)}</option>`).join('')}</select>`) : ''}
  </div><div id="q3kq"></div>`;
  v.querySelector('#q3f').addEventListener('change', async e => {
    const fl = e.target.files[0]; e.target.value = ''; if (!fl) return;
    try {
      const XLSX = await loadXLSX(), wb = XLSX.read(await fl.arrayBuffer(), { type: 'array' });
      const n = wb.SheetNames.find(x => /BaoCao|03KBQT|TT85/i.test(x)) || wb.SheetNames[0];
      st.kq = Q3.phanTich(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true }));
      st.ten = fl.name; st.phong = '*'; st.cdt = '*'; st.xem = false; st.dm = null;
      toast(`Đã đọc ${fmtDong(st.kq.dong.length)} dòng dự án của ${st.kq.khoi.length} khối KBNN.`, 'ok'); q3Tra(v);
    } catch (err) { fail(err); }
  });
  v.querySelector('#q3k')?.addEventListener('click', () => q3Tra(v, true));
  v.querySelector('#q3m').addEventListener('change', e => { st.mau = e.target.value; viewQt03(v); });
  v.querySelector('#q3du')?.addEventListener('change', e => { st.du = e.target.checked; viewQt03(v); });
  v.querySelector('#q3p')?.addEventListener('change', e => { st.phong = e.target.value; st.cdt = '*'; st.xem = false; if (st.dm) st.kt = Q3.kiem(kq, st.dm, q3Pgd()); viewQt03(v); });
  const box = v.querySelector('#q3kq');
  if (!kq) { box.innerHTML = '<div class="card"><p class="muted" style="margin:0">Bấm <b>📂 Tải file TT85…</b> ở trên để bắt đầu.</p></div>'; return; }
  if (st.dang) { box.innerHTML = `<div class="card"><div class="loading">${esc(st.dang)}</div></div>`; return; }
  if (!kt) { box.innerHTML = '<div class="card"><div class="warnbox">Chưa tra được Danh mục dự án. Bấm <b>🔄 Kiểm tra lại</b>.</div></div>'; return; }
  const bang = (rs, cs) => `<div class="tbl-wrap" style="max-height:340px"><table class="tbl ss"><thead><tr><th>Mã DA</th><th>Tên dự án</th><th>${cs}</th></tr></thead><tbody>${rs.map(x => `<tr><td class="c">${esc(x.ma)}</td><td>${esc(x.ten || '')}</td><td class="small">${esc(x.loai ? x.loai.join('; ') : 'Lũy kế đến hết năm trước ' + fmtDong(x.lk) + ' đồng')}</td></tr>`).join('')}</tbody></table></div>`;
  const ds = Q3.dsCdt(kq, st.dm, q3Pgd(), st.lon); if (st.cdt !== '*' && !ds.some(c => c.ten === st.cdt)) st.cdt = '*';
  let h = `<div class="card"><div class="dc-kq-dau"><h3>Kiểm tra thông tin dự án</h3></div>
    <div class="dmk"><div><b>${esc(kq.den || '—')}</b><span>Số liệu đến ngày (năm ${esc(kq.nam)})</span></div><div><b>${fmtDong(kt.soDa)}</b><span>Dự án có số liệu</span></div><div><b style="color:${kt.vanDe.length ? '#b91c1c' : '#15803d'}">${kt.vanDe.length}</b><span>Cần hoàn thiện (bắt buộc)</span></div><div><b>${ds.length}</b><span>Chủ đầu tư</span></div><div><b>${kt.chuaCo.length}</b><span>Chưa có trong danh mục</span></div></div>`;
  if (kt.vanDe.length) h += `<div class="warnbox"><b>⚠ Đơn vị chưa hoàn thiện thông tin chủ đầu tư của ${kt.vanDe.length} dự án trong Danh mục dự án. Vui lòng hoàn thiện trước khi xem báo cáo ${q3Mau().ten}.</b><br>
      <span class="small">Vào <a href="${BCDTTQ}" target="_blank" rel="noopener"><b>BCĐT-TQ → Danh mục dự án</b></a> (mục Hoàn thiện) để bổ sung, xong quay lại bấm <b>🔄 Kiểm tra lại</b>.</span>${bang(kt.vanDe, 'Thông tin cần hoàn thiện')}</div>`;
  else h += `<div class="okbox">✓ Thông tin chủ đầu tư của các dự án đã đủ. Chọn chủ đầu tư để xem hoặc xuất ${q3Mau().ten}.</div>
    <div class="bar"><label style="min-width:360px">Chủ đầu tư<select id="q3c"><option value="*">Tất cả chủ đầu tư – mỗi chủ đầu tư một sheet (${ds.length})</option>${ds.map(c => `<option value="${esc(c.ten)}" ${st.cdt === c.ten ? 'selected' : ''}>${esc(c.ten)}${c.lon ? ' – thuộc ' + esc(c.lon) : ''} (${c.so} dự án)</option>`).join('')}</select></label>
      <label class="chk" style="align-self:flex-end"><input type="checkbox" id="q3l" ${st.lon ? 'checked' : ''}> Gộp đơn vị trực thuộc vào chủ đầu tư lớn</label>
      <div class="actions" style="margin:0;align-self:flex-end"><button class="btn" id="q3xem">👁 Xem báo cáo</button><button class="btn primary" id="q3x">⬇ Xuất Excel ${q3Mau().ten.replace('Mẫu số', 'Mẫu')}</button></div></div>
    <p class="small muted">${st.mau === '01' ? 'Mẫu 01 giữ bố cục TT85: cột 3 địa điểm mở tài khoản, cột 5 tổng mức đầu tư, cột 6–21 lấy từ cột 6–21 của TT85; cột 22 (nộp hoàn trả theo kết luận thanh tra, KTNN) để trống; cột 23–25 tính theo công thức của mẫu. Mục A là dự án thuộc kế hoạch năm, mục A.2 là dự án không ghi kế hoạch còn dư tạm ứng; dự án có “Chương trình mục tiêu” trong Danh mục xếp vào mục II.' : 'Cột 5–20 lấy từ cột 6–21 của TT85; cột 21 (nộp hoàn trả theo kết luận thanh tra, KTNN) không có trên TT85 nên để trống; cột 22–24 tính theo công thức của mẫu. Dự án có “Chương trình mục tiêu” trong Danh mục được xếp vào mục B.'}</p>`;
  if (kt.chuaCo.length) h += `<div class="warnbox"><b>Dự án chưa có trong Danh mục dự án (${kt.chuaCo.length}):</b> báo Phòng Nghiệp vụ 2 bổ sung trên BCĐT-TQ. Các dự án này chưa được tính vào chủ đầu tư nào.${bang(kt.chuaCo, 'Số liệu trong file')}</div>`;
  h += '</div>';
  if (kt.ok && st.xem) { const c = st.cdt === '*' ? { ten: 'Tất cả chủ đầu tư (' + ds.length + ')', dong: ds.flatMap(x => x.dong) } : ds.find(x => x.ten === st.cdt); if (c) h += q3XemHtml(c, kq); }
  box.innerHTML = h;
  box.querySelector('#q3c')?.addEventListener('change', e => { st.cdt = e.target.value; if (st.xem) viewQt03(v); });
  box.querySelector('#q3l')?.addEventListener('change', e => { st.lon = e.target.checked; st.cdt = '*'; viewQt03(v); });
  box.querySelector('#q3xem')?.addEventListener('click', () => { st.xem = true; viewQt03(v); box.querySelector('#q3bang')?.scrollIntoView({ behavior: 'smooth' }); });
  box.querySelector('#q3x')?.addEventListener('click', async ev => { const b = ev.currentTarget; b.disabled = true; try { await q3Xuat(kq, ds, st); } catch (e) { fail(e); } b.disabled = false; });
}
// Hai mẫu đầu ra dùng chung bộ xử lý: Mẫu 03 (báo cáo chi tiết, 24 cột) và Mẫu 01 (báo cáo quyết toán của chủ đầu tư, 25 cột)
const Q3MAU = {
  '03': { ten: 'Mẫu số 03/QTNĐ', cot: 24, HD: Q3.HD, SO: Q3.SO_TT, rong: [6, 46, 9, 10],
    tieuDe: nam => 'BÁO CÁO CHI TIẾT QUYẾT TOÁN VỐN ĐẦU TƯ CÔNG NGUỒN NGÂN SÁCH NHÀ NƯỚC THEO NĂM NGÂN SÁCH ' + nam,
    dong: (c, kq) => Q3.dongMau(Q3.nhomMau(c.dong, Q3S.dm)), o: r => [r.stt, r.nd, r.c, r.d], ky: ['NGƯỜI LẬP BIỂU', '(Ký, ghi rõ họ tên)', 'THỦ TRƯỞNG ĐƠN VỊ', '(Ký, ghi rõ họ tên, chức vụ và đóng dấu)'] },
  '01': { ten: 'Mẫu số 01/QTNĐ', cot: 25, HD: Q3.HD01, SO: Q3.SO_TT01, rong: [6, 46, 10, 10, 16],
    tieuDe: nam => 'BÁO CÁO QUYẾT TOÁN VỐN ĐẦU TƯ CÔNG NGUỒN NGÂN SÁCH NHÀ NƯỚC THEO NĂM NGÂN SÁCH ' + nam,
    dong: (c, kq) => Q3.dongMau01(Q3.nhomMau01(c.dong, Q3S.dm), kq.nam, Q3S.du), o: r => [r.stt, r.nd, r.c, r.d, r.e], ky: ['THỦ TRƯỞNG CƠ QUAN THANH TOÁN', '(Ký, ghi rõ họ tên, chức vụ và đóng dấu)', 'THỦ TRƯỞNG ĐƠN VỊ BÁO CÁO', '(Ký, ghi rõ họ tên chức vụ và đóng dấu)'] },
};
const q3Mau = () => Q3MAU[Q3S.mau] || Q3MAU['03'];
const q3Col = c => c.charCodeAt(0) - 65, q3Chu = i => String.fromCharCode(65 + i);
function q3HeadHtml(M) {
  const g = Array.from({ length: 5 }, () => Array(M.cot).fill(null));
  M.HD.forEach(([a, t, b]) => { const r0 = +a.slice(1) - 1, c0 = q3Col(a[0]), r1 = +b.slice(1) - 1, c1 = q3Col(b[0]); for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) g[r][c] = 'x'; g[r0][c0] = { t, rs: r1 - r0 + 1, cs: c1 - c0 + 1 }; });
  return g.map(r => '<tr>' + r.map(c => c && c !== 'x' ? `<th${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.cs > 1 ? ` colspan="${c.cs}"` : ''}>${esc(c.t)}</th>` : '').join('') + '</tr>').join('') + '<tr>' + M.SO.map(t => `<th class="small">${t}</th>`).join('') + '</tr>';
}
function q3XemHtml(c, kq) {
  const M = q3Mau(), rows = M.dong(c, kq), so = x => (x == null || Math.abs(x) < 0.5) ? '' : fmtDong(x);
  return `<div class="card" id="q3bang"><div class="dc-kq-dau"><h3>${M.ten} – ${esc(c.ten)}</h3><span class="small muted">Năm ngân sách ${esc(kq.nam)}${kq.den ? ' · số liệu đến ' + esc(kq.den) : ''} · đơn vị: đồng</span></div>
    <div class="tbl-wrap tall"><table class="tbl ss q3"><thead>${q3HeadHtml(M)}</thead><tbody>${rows.map(r => { const o = M.o(r); return `<tr class="${r.k === 'dam' ? 'l0' : ''}"><td class="c">${esc(o[0])}</td><td class="${r.k === 'nghieng' ? 'muted small' : ''}" style="min-width:300px${r.k === 'nghieng' ? ';font-style:italic' : ''}">${r.k === 'dam' ? '<b>' + esc(o[1]) + '</b>' : esc(o[1])}</td><td class="c">${esc(o[2])}</td><td class="c">${esc(o[3])}</td>${o.length > 4 ? `<td class="num">${so(o[4])}</td>` : ''}${r.v ? r.v.map(x => `<td class="num">${so(x)}</td>`).join('') : '<td></td>'.repeat(20)}</tr>`; }).join('')}</tbody></table></div></div>`;
}
async function q3Xuat(kq, ds, st) {
  const M = q3Mau(), ExcelJS = await loadExcelJS(), wb = new ExcelJS.Workbook(), dung = new Set();
  const ten = t => { let n = String(t).replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'CDT', k = 2; const g = n; while (dung.has(n.toLowerCase())) n = g.slice(0, 25) + ' (' + k++ + ')'; dung.add(n.toLowerCase()); return n; };
  const ds2 = st.cdt === '*' ? ds : ds.filter(c => c.ten === st.cdt);
  if (!ds2.length) throw new Error('Chưa chọn được chủ đầu tư có số liệu.');
  const donVi = st.phong === '*' ? (kq.khoi.length === 1 ? kq.khoi[0].pgd : 'KBNN khu vực VIII') : st.phong;
  if (st.cdt === '*' && ds2.length > 1) q3Sheet(wb, M, ten('Tong hop'), { ten: 'Tất cả chủ đầu tư (' + ds2.length + ')', dong: ds2.flatMap(c => c.dong) }, kq, donVi);
  ds2.forEach(c => q3Sheet(wb, M, ten(c.ten), c, kq, donVi));
  const goc = (st.cdt === '*' ? 'Tat ca CDT' : st.cdt).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50);
  await luuFile(await wb.xlsx.writeBuffer(), `Mau_${st.mau}_QTND_${goc}${kq.den ? '_' + kq.den.replace(/\//g, '.') : ''}.xlsx`);
}
function q3Sheet(wb, M, tenSh, c, kq, donVi) {
  const ws = wb.addWorksheet(tenSh, { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, margins: { left: 0.4, right: 0.3, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } }, headerFooter: { oddFooter: '&C&P / &N' } });
  const F = (o = {}) => ({ name: 'Times New Roman', size: 11, ...o }), VIEN = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  const o = (ref, v, font, al) => { const x = ws.getCell(ref); x.value = v; x.font = F(font); x.alignment = { vertical: 'middle', wrapText: true, ...(al || {}) }; return x; };
  const gop = (a, b) => ws.mergeCells(a + ':' + b), L = q3Chu(M.cot - 1), P5 = q3Chu(M.cot - 5), P6 = q3Chu(M.cot - 6), K1 = q3Chu(M.cot - 9), K2 = q3Chu(M.cot - 2);
  const ky = kq.tu || kq.den ? ', số liệu' + (kq.tu ? ' từ ngày ' + kq.tu : '') + (kq.den ? ' đến ngày ' + kq.den : '') : '';
  if (M.cot === 25) {   // Mẫu 01: báo cáo của chủ đầu tư
    o('A1', String(c.ten).toUpperCase(), { bold: true }, { horizontal: 'center' }); gop('A1', 'C2');
    o('A6', `(Lập từ báo cáo THBC theo Thông tư 85 – Biểu 03KBQT của ${donVi}${ky})`, { italic: true, size: 10 }, { horizontal: 'center' }); gop('A6', L + '6');
    o('A5', '(Kèm theo văn bản số: ... ngày ... tháng ... năm ... của ...)', { italic: true }, { horizontal: 'center' }); gop('A5', L + '5');
  } else {
    o('A1', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', { bold: true }, { horizontal: 'center' }); gop('A1', 'D1');
    o('A2', String(donVi).toUpperCase(), { bold: true, underline: true }, { horizontal: 'center' }); gop('A2', 'D2');
    o('A5', 'Chủ đầu tư: ' + c.ten, { bold: true, size: 12 }, { horizontal: 'center' }); gop('A5', L + '5');
    o('A6', `(Lập từ báo cáo THBC theo Thông tư 85 – Biểu 03KBQT${ky})`, { italic: true, size: 10 }, { horizontal: 'center' }); gop('A6', L + '6');
  }
  o(P5 + '1', M.ten, { bold: true }, { horizontal: 'center' }); gop(P5 + '1', L + '1');
  o(P5 + '2', '(Kèm theo Thông tư số 91/2025/TT-BTC ngày 26 tháng 9 năm 2025 của Bộ trưởng Bộ Tài chính)', { italic: true, size: 10 }, { horizontal: 'center' }); gop(P5 + '2', L + '2'); ws.getRow(2).height = 32;
  o('A4', M.tieuDe(kq.nam), { bold: true, size: 14 }, { horizontal: 'center' }); gop('A4', L + '4'); ws.getRow(4).height = 22;
  o(P6 + '7', 'Đơn vị tính: đồng', { italic: true, size: 10 }, { horizontal: 'right' }); gop(P6 + '7', L + '7');
  const R0 = 8;
  for (let r = R0; r < R0 + 6; r++) for (let k = 0; k < M.cot; k++) { const x = ws.getCell(r, k + 1); x.border = VIEN; x.font = F({ bold: r < R0 + 5, size: r < R0 + 5 ? 10 : 9 }); x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }
  M.HD.forEach(([a, t, b]) => { const ra = R0 - 1 + +a.slice(1), rb = R0 - 1 + +b.slice(1); ws.getCell(a[0] + ra).value = t; if (a[0] + ra !== b[0] + rb) gop(a[0] + ra, b[0] + rb); });
  M.SO.forEach((t, k) => { ws.getCell(R0 + 5, k + 1).value = t; });
  [30, 24, 24, 70, 84].forEach((hh, i) => { ws.getRow(R0 + i).height = hh; });
  const nTxt = M.cot - 20;   // số cột chữ đầu bảng (4 hoặc 5; cột thứ 5 của Mẫu 01 là TMĐT – số)
  M.dong(c, kq).forEach(r => {
    const dau = M.o(r).map(x => (x === '' || x == null) ? null : x);
    const row = ws.addRow([...dau, ...(r.v ? r.v.map(x => Math.abs(x) < 0.5 ? null : Math.round(x)) : Array(20).fill(null))]);
    row.eachCell({ includeEmpty: true }, (x, k) => {
      if (k > M.cot) return; x.border = VIEN;
      x.font = F({ bold: r.k === 'dam', italic: r.k === 'nghieng', size: r.k === 'thuong' ? 10.5 : 11 });
      x.alignment = k === 2 ? { vertical: 'middle', wrapText: true, indent: r.k === 'thuong' ? 1 : 0 } : (k <= 4 ? { horizontal: 'center', vertical: 'middle', wrapText: true } : { vertical: 'middle' });
      if (k > 4) x.numFmt = '#,##0;-#,##0;""';
    });
  });
  const r1 = ws.rowCount + 2;
  o('B' + r1, `Ghi chú: (1) Số liệu lấy từ báo cáo THBC Thông tư 85 (Biểu 03KBQT); cột ${M.cot - 3} (nộp hoàn trả theo kết luận thanh tra, KTNN) không có trên TT85, bổ sung nếu có. (2) Dự án xếp vào chủ đầu tư theo Danh mục dự án dùng chung (BCĐT-TQ); dự án thuộc CTMT QG xếp vào mục Chương trình mục tiêu quốc gia.`, { italic: true, size: 10 }); gop('B' + r1, L + r1); ws.getRow(r1).height = 30;
  o(K1 + (r1 + 1), '..., ngày ... tháng ... năm ...', { italic: true }, { horizontal: 'center' }); gop(K1 + (r1 + 1), K2 + (r1 + 1));
  o('B' + (r1 + 2), M.ky[0], { bold: true }, { horizontal: 'center' }); o('B' + (r1 + 3), M.ky[1], { italic: true }, { horizontal: 'center' });
  o(K1 + (r1 + 2), M.ky[2], { bold: true }, { horizontal: 'center' }); gop(K1 + (r1 + 2), K2 + (r1 + 2));
  o(K1 + (r1 + 3), M.ky[3], { italic: true }, { horizontal: 'center' }); gop(K1 + (r1 + 3), K2 + (r1 + 3));
  [...M.rong, ...Array(20).fill(14.5)].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  if (nTxt === 5) ws.getColumn(5).numFmt = '#,##0;-#,##0;""';
  ws.views = [{ state: 'frozen', xSplit: 2, ySplit: R0 + 5 }];
  ws.pageSetup.printTitlesRow = `${R0}:${R0 + 5}`;
}

khung();
show();
