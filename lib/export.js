'use strict';
// In / xuất biểu: tạo mô hình bảng từ số liệu rồi xuất Excel (.xlsx) hoặc HTML để in PDF (Ctrl+P).
const C = require('./common');
const X = require('./xlsx');
const L = require('./logic');
const { CFG, byId, T, DS_PGD } = C, { E, nap, struct, chonKy, docTT, docHan, db } = L._;
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').replace(/\s+/g, '_').replace(/[^\w\-()]/g, '');
const fmtN = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const escH = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function header(b) {
  const n = b.cols.length, H = [[], [], []], span = (i, j) => { let k = j; const key = b.cols[j].lv.slice(0, i + 1).join('|'); while (k + 1 < n && b.cols[k + 1].lv.slice(0, i + 1).join('|') === key && b.cols[k + 1].lv[i] !== '') k++; return k - j + 1; };
  H[0].push({ v: 'STT', cs: 1, rs: 3 }, { v: 'Chủ đầu tư / xã, phường', cs: 1, rs: 3 });
  for (let i = 0; i < 3; i++) for (let j = 0; j < n;) {
    const lv = b.cols[j].lv; if (lv[i] === '' || lv[i] == null) { j++; continue; }
    const cs = span(i, j), depth = lv.filter((x) => x !== '' && x != null).length;
    H[i].push({ v: lv[i], cs, rs: depth === i + 1 ? 3 - i : 1 }); j += cs;
  }
  return H;
}
const sumCols = (b, rows) => b.cols.map((c) => (c.t === 's' || c.t === 'g') ? '' : rows.reduce((s, r) => s + (Number(r.o[c.c]) || 0), 0));
// rows: [{d,o}]  -> thân bảng
function body(b, rows, st, tatCa) {
  const out = [{ k: 'tot', a: '', n: 'TỔNG CỘNG', v: sumCols(b, rows) }];
  // Chia theo khối (KHỐI TỈNH / KHỐI XÃ...). Đơn vị chủ quản và đơn vị độc lập hiển thị như nhau (đậm); chỉ đơn vị trực thuộc in nghiêng.
  // Biểu của một phòng: đánh số cây 1, 1.1, 1.2 (mỗi khối đánh lại từ 1), chỉ có dòng chủ quản khi phòng có từ 2 đơn vị trực thuộc. Biểu toàn tỉnh: giữ số thứ tự theo danh mục.
  (st.secs[b.id].length ? st.secs[b.id] : ['']).forEach((sec) => {
    const rr = rows.filter((z) => z.d.sec === sec); if (!rr.length && !tatCa) return;
    if (sec) out.push({ k: 'sec', a: '', n: sec, v: sumCols(b, rr) });
    const dem = {}; rr.forEach((z) => { if (z.d.par) dem[z.d.par] = (dem[z.d.par] || 0) + 1; });
    let par = null, n = 0, k = 0;
    rr.forEach((z) => {
      const nhom = z.d.par && (tatCa || dem[z.d.par] > 1);
      if (nhom && z.d.par !== par) {
        par = z.d.par; k = 0; n++;
        const m = /^(\d+)\.\s*(.*)$/.exec(par);
        out.push({ k: 'par', st: 'ind', a: tatCa ? (m ? m[1] : '') : n, n: m ? m[2] : par, v: sumCols(b, rr.filter((y) => y.d.par === par)) });
      }
      if (!nhom) par = null;
      out.push({ k: 'row', st: nhom ? 'sub' : 'ind', pg: z.d.pgd, a: tatCa ? z.d.a : (nhom ? n + '.' + (++k) : ++n), n: z.d.bd, v: b.cols.map((c) => z.o[c.c] === undefined ? '' : z.o[c.c]) });
    });
  });
  return out;
}
function ngayChu(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')), d = m ? { y: +m[1], m: +m[2], d: +m[3] } : (() => { const n = new Date(Date.now() + 7 * 3600e3); return { y: n.getUTCFullYear(), m: n.getUTCMonth() + 1, d: n.getUTCDate() }; })();
  return 'Tuyên Quang, ngày ' + d.d + ' tháng ' + d.m + ' năm ' + d.y;
}
async function chanTrang(c, pgd) {
  const han = await docHan(c.ky), h = C.parseHan(han.pgd);
  if (!pgd) return 'In lúc ' + C.dinhDang(Date.now()) + ' | Hạn nộp báo cáo: ' + (h ? C.dinhDang(h) : 'chưa đặt') + ' | Biểu tổng hợp toàn tỉnh';
  const x = (await docTT(c.ky))[pgd];
  let s = 'In lúc ' + C.dinhDang(Date.now()) + ' | Hạn nộp báo cáo: ' + (h ? C.dinhDang(h) : 'chưa đặt') + ' | Trạng thái: ' + (x.tt === T.TH_NHAN ? 'Phòng Nghiệp vụ 2 đã tiếp nhận' : x.tt);
  if (x.gui && x.tt !== T.CHUA && x.tt !== T.TRA) s += ' (gửi lúc ' + C.dinhDang(x.gui) + ')';
  return s;
}
/* ---- dựng mô hình bảng ---- */
async function modelBieu(b, c, tap, tatCa, tieuDe) {
  const all = await nap(c), st = await struct(), rows = all[b.id].filter((z) => tap.includes(z.d.pgd));
  const cols = b.cols.map((x) => (b.cc.th.includes(x.c) ? Object.assign({}, x, { t: 'a' }) : x));
  const hd = header(b), bd = body(b, rows, st, tatCa);
  let cs = cols, wd = [(b.cols.length > 20 ? 5 : 8), (b.cols.length > 20 ? 24 : 50)].concat(b.cols.map((x) => x.t === 'g' ? (b.cols.length > 20 ? 9 : 18) : x.t === 's' ? (b.cols.length > 20 ? 9 : 14) : (b.cols.length > 20 ? 9 : 12.5)));
  if (tatCa) {   // biểu toàn tỉnh: KBNN nơi mở tài khoản (phòng giao dịch) là cột riêng, không gộp vào tên chủ đầu tư
    hd[0].splice(2, 0, { v: 'KBNN nơi mở tài khoản', cs: 1, rs: 3 });
    bd.forEach((x) => x.v.unshift(x.k === 'row' ? x.pg : ''));
    cs = [{ t: 'g' }].concat(cols); wd.splice(2, 0, 20);
  }
  return { dv: true, bieu: b.title, title: tieuDe, ncol: 2 + cs.length, head: hd, body: bd, cols: cs, widths: wd };
}
async function modelCdt(c, tap, tieuDe) {
  const all = await nap(c), m = {}, ds = [];
  CFG.forEach((b) => all[b.id].filter((z) => tap.includes(z.d.pgd)).forEach((z) => {
    const k = z.d.sec + '|' + z.d.b; let e = m[k]; if (!e) { e = m[k] = { t: z.d.b, k: z.d.sec.replace(/^[IVX]+\s*-\s*/, ''), lk: 0, th: 0 }; ds.push(k); }
    e.lk += Number(z.o[C.TONG_COL[b.id][0]]) || 0; e.th += Number(z.o[C.TONG_COL[b.id][1]]) || 0;
  }));
  const head = [[{ v: 'STT', cs: 1, rs: 1 }, { v: 'Chủ đầu tư / xã, phường', cs: 1, rs: 1 }, { v: 'Khối', cs: 1, rs: 1 }, { v: 'Lũy kế giải ngân', cs: 1, rs: 1 }, { v: 'Giải ngân trong tháng', cs: 1, rs: 1 }]];
  const bodyR = ds.map((k, i) => ({ k: 'row', a: i + 1, n: m[k].t, v: [m[k].k, m[k].lk, m[k].th], t: ['g', 'n', 'n'] }));
  const L1 = ds.reduce((s, k) => s + m[k].lk, 0), T1 = ds.reduce((s, k) => s + m[k].th, 0);
  bodyR.unshift({ k: 'tot', a: '', n: 'TỔNG CỘNG (' + ds.length + ' chủ đầu tư)', v: ['', L1, T1], t: ['g', 'n', 'n'] });
  return { dv: true, title: tieuDe, ncol: 5, head, body: bodyR, cols: [{ t: 'g' }, { t: 'n' }, { t: 'n' }], widths: [6, 60, 18, 18, 18] };
}
/* ---- kết xuất ---- */
// Chiều cao dòng tính sẵn (Excel không tự giãn ô gộp; tránh dòng cao thấp lộn xộn): ước lượng số dòng chữ theo độ rộng cột
const BO = new Set([1, 2, 5, 6, 8, 9, 10, 11, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25]), VIEN = new Set([2, 3, 4, 5, 8, 9, 10, 15, 17, 18, 19, 20, 21, 22, 23, 25]), NHO = new Set([7, 12, 14, 18]);
const rongKyTu = (ch, bold) => {   // độ rộng gần đúng của ký tự Times New Roman, tính theo em
  const b = ch.normalize('NFD').charAt(0);
  let w = ch === ' ' ? 0.25 : /[0-9]/.test(b) ? 0.5 : /[ilIjt]/.test(b) ? 0.3 : /[fr]/.test(b) ? 0.34 : /[mwMW]/.test(b) ? 0.78 : /[A-ZĐ]/.test(b) ? 0.7 : /[.,:;'|()\-\/]/.test(b) ? 0.3 : 0.46;
  if (ch === 'Đ') w = 0.72; return bold ? w * 1.08 : w;
};
function soDong(t, wpx, bold, nho) {   // số dòng chữ khi xuống dòng tự động trong ô rộng wpx (px)
  const fs = nho ? 13.33 : 14.67, lim = Math.max(10, wpx - 9) / 1.03; let n = 0;
  String(t).split('\n').forEach((ln) => { let cur = 0, k = 1; ln.split(/ +/).forEach((wd) => { const L = [...wd].reduce((a, ch) => a + rongKyTu(ch, bold) * fs, 0), sp = cur ? 0.25 * fs : 0; if (!cur) cur = L; else if (cur + sp + L <= lim) cur += sp + L; else { k++; cur = L; } while (cur > lim) { k++; cur -= lim; } }); n += k; });
  return n;
}
function chieuCao(rows, merges, wd) {
  const span = {}, skip = {}, colN = (ref) => { const m = /^([A-Z]+)(\d+)$/.exec(ref); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return [+m[2] - 1, c - 1]; }, px = (c) => Math.round((wd[c] || 12) * 7 + 5);
  merges.forEach((m) => { const [a, b] = m.split(':').map(colN); if (a[0] !== b[0]) skip[a[0] + ',' + a[1]] = 1; else { let w = 0; for (let c = a[1]; c <= b[1]; c++) w += px(c); span[a[0] + ',' + a[1]] = w; } });
  rows.forEach((rw, ri) => {
    if (!rw) return; let ln = 1, big = 0, vien = 0, nho = 0, ul = 0;
    rw.forEach((c, ci) => { if (!c) return; if (VIEN.has(c.s)) vien = 1; if (c.s === 6) big = 1; if (c.ul) ul = 1; if (c.v === '' || c.v == null || typeof c.v === 'number' || skip[ri + ',' + ci] || c.s === 7 || c.ul) return; ln = Math.max(ln, soDong(c.v, span[ri + ',' + ci] || px(ci), BO.has(c.s), NHO.has(c.s))); });
    const ht = ul ? 27 : (big ? 26 : (ln > 1 ? ln * 15 + 4 : (vien ? 18.5 : 0))); if (ht) rw.ht = Math.round(ht * 10) / 10;
  });
}
function toSheet(mo, sig, foot, ten) {
  const n = mo.ncol, rows = [], merges = [], ref = (r, c) => X.colName(c) + (r + 1);
  const put = (r, c, cell) => { (rows[r] = rows[r] || [])[c] = cell; };
  // Thể thức văn bản: tên cơ quan góc trái, tiêu đề ở giữa, "Đơn vị: Triệu đồng" góc phải phía trên bảng
  const cw = Math.min(2, n), tw = Math.max(1, n); let r = 0;
  if (mo.bieu) { const c0 = Math.max(n - 3, 0); for (let c = c0; c < n; c++) put(0, c, { v: c === c0 ? mo.bieu : '', s: 16 }); if (n - 1 > c0) merges.push(ref(0, c0) + ':' + ref(0, n - 1)); }
  (mo.co || []).forEach((t, i) => { if (/^KHO BẠC NHÀ NƯỚC KHU VỰC VIII$/.test(t)) { const u = '\n' + '_'.repeat(38); put(r, 0, { v: t + u, rt: [{ t, b: 1 }, { t: u, b: 1, sz: 6 }], ul: 1, s: 11 }); } else put(r, 0, { v: t, s: i === (mo.co.length - 1) ? 11 : 13 }); if (cw > 1) merges.push(ref(r, 0) + ':' + ref(r, cw - 1)); r++; });
  (rows[r] = rows[r] || []).ht = 7; r++;
  mo.title.forEach((t, i) => { put(r, 0, { v: t, s: i === 0 ? 6 : (/^\(Kèm/.test(t) ? 14 : 11) }); if (tw > 1) merges.push(ref(r, 0) + ':' + ref(r, tw - 1)); r++; });
  (rows[r] = rows[r] || []).ht = 7; r++;
  if (mo.dv) { const c0 = Math.max(n - 3, 0); put(r, c0, { v: 'Đơn vị: Triệu đồng', s: 12 }); if (n - 1 > c0) merges.push(ref(r, c0) + ':' + ref(r, n - 1)); r++; }
  let r0 = r;
  const occ = {};
  mo.head.forEach((hr, hi) => { let c = 0; hr.forEach((h) => { while (occ[(r0 + hi) + ',' + c]) c++; for (let a = 0; a < h.rs; a++) for (let b2 = 0; b2 < h.cs; b2++) { occ[(r0 + hi + a) + ',' + (c + b2)] = 1; put(r0 + hi + a, c + b2, { v: a === 0 && b2 === 0 ? h.v : '', s: 2 }); } if (h.rs > 1 || h.cs > 1) merges.push(ref(r0 + hi, c) + ':' + ref(r0 + hi + h.rs - 1, c + h.cs - 1)); c += h.cs; }); });
  const hr0 = r0 + 1; r0 += mo.head.length; const titleRows = [hr0, r0];
  mo.body.forEach((x, i) => {
    const r = r0 + i, sec = x.k === 'sec', par = x.k === 'par', tot = x.k === 'tot';
    put(r, 0, { v: x.a, s: sec ? 8 : (tot ? 9 : 3) }); put(r, 1, { v: x.n, s: sec ? 8 : (tot ? 9 : (x.st === 'ind' || par ? 17 : (x.st === 'sub' ? 18 : 3))) });
    x.v.forEach((v, j) => { const t = (x.t && x.t[j]) || (mo.cols[j] && mo.cols[j].t); const num = typeof v === 'number' && t !== 's' && t !== 'g'; put(r, 2 + j, { v: v === '' ? '' : v, s: num && t === 'c' && (sec || tot) ? (sec ? 25 : 20) : sec ? (num ? 15 : 8) : (num ? (tot ? 10 : (par || x.st === 'ind' ? 19 : 4)) : (tot ? 9 : (t === 'c' ? 20 : (par || x.st === 'ind' ? 17 : 3)))) }); });
  });
  r = r0 + mo.body.length + 1;
  foot.forEach((f) => { put(r, 0, { v: f, s: 7 }); r++; });
  if (sig) {   // chữ ký: mỗi chức danh một ô gộp trải nhiều cột → không làm giãn cột số liệu
    const wd = (mo.widths || []).slice(0, n); while (wd.length < n) wd.push(12);
    const tot = wd.reduce((x, y) => x + y, 0), blocks = [['NGƯỜI LẬP BIỂU', sig.lap, 'LAP']];
    if (sig.coKtt) blocks.push(['KẾ TOÁN TRƯỞNG', sig.ktt, 'KTT']);
    blocks.push([sig.tpChucVu || 'TRƯỞNG PHÒNG', sig.tp, 'TP']);
    const seg = []; let acc = 0, ci = 0;
    for (let i = 0; i < blocks.length; i++) { const lim = tot * (i + 1) / blocks.length, c0 = ci; while (ci < n && (acc + wd[ci] / 2 <= lim || i === blocks.length - 1)) { acc += wd[ci]; ci++; } seg.push([c0, Math.max(ci - 1, c0)]); }
    const span = (row, [c0, c1], cell) => { put(row, c0, cell); for (let c = c0 + 1; c <= c1; c++) put(row, c, { v: '', s: cell.s }); if (c1 > c0) merges.push(ref(row, c0) + ':' + ref(row, c1)); };
    r++; const last = seg[seg.length - 1]; span(r, last, { v: sig.ngay, s: 14 }); r++;
    blocks.forEach((bl, i) => { span(r, seg[i], { v: bl[0], s: 11 }); if (sig.da && sig.da[bl[2]]) span(r + 2, seg[i], { v: '(đã ký)', s: 14 }); span(r + 5, seg[i], { v: bl[1] || '', s: 11 }); });
    r += 6;
  }
  if (!mo.giuMau) { const MAP = { 2: 21, 9: 22, 10: 23 }; rows.forEach((rw) => (rw || []).forEach((c) => { if (c && MAP[c.s]) c.s = MAP[c.s]; })); }   // BC 1953: dòng tiêu đề bảng và dòng tổng cộng không tô nền, chỉ còn nền ở khối tỉnh / khối xã
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
  chieuCao(rows, merges, mo.widths || []);
  return { name: ten, cols: mo.widths, rows, merges, titleRows, bodyStart: titleRows[1], hdr: [hr0 - 1, titleRows[1] - 1] };
}
function toXlsx(mo, sig, foot, ten) { return X.write(toSheet(mo, sig, foot, ten)); }
function toHtml(mo, sig, foot, ten) {
  let h = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>&nbsp;</title><style>td{white-space:pre-line}
@page{size:A4 landscape;margin:12mm 12mm 14mm}*{box-sizing:border-box}html{overflow-x:hidden}.bn{float:right;font-weight:700;font-size:13px;margin:0 0 4px 10px}body{font:13px 'Times New Roman',serif;color:#000;margin:0;padding:0 10px 0 2px;max-width:100%}h1{font-size:15px;text-align:center;margin:10px 0 2px;text-transform:uppercase}p.c{text-align:center;margin:2px 0}.co{width:46%;text-align:center;line-height:1.35}.co p{margin:0;text-transform:uppercase}.co p.l{font-weight:700}.co p.l:after{content:'';display:block;width:60px;border-top:1px solid #000;margin:2px auto 0}.dv{text-align:right;font-style:italic;margin:6px 0 -4px}thead{display:table-header-group}tr{page-break-inside:avoid}
table{border-collapse:collapse;width:100%;margin-top:8px;table-layout:fixed}th,td{border:1px solid #000;padding:2px 4px;vertical-align:middle;word-wrap:break-word;overflow-wrap:anywhere;font-size:12.5px}th{font-size:12px;background:#fff;text-align:center;overflow-wrap:normal;word-break:normal;hyphens:none}td:nth-child(2){text-align:left}
td.c{text-align:center;font-weight:700}td.nw{white-space:normal;text-align:center;line-height:1.2;font-size:12px}td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.z{color:#888;font-weight:400}thead tr:first-child th:first-child,td:first-child{white-space:nowrap;text-align:center}table.w{min-width:1500px}table.w th,table.w td{font-size:11px;padding:1px 2px}table.w th{font-size:10.5px;overflow-wrap:normal;word-break:keep-all;hyphens:none}table.w td:nth-child(2){font-size:11px;white-space:normal}table.w td.nw{white-space:normal;text-align:center;line-height:1.2}tr.sec td{background:#ecc3ca;color:#4a0a16;font-weight:700}tr.par td,tr.ind td{font-weight:700;color:#5c0f1b}tr.tot td{font-weight:700}tr.ind td:nth-child(2){font-weight:700}tr.sub td:nth-child(2){font-style:italic;padding-left:16px;color:#333}
.f{margin-top:8px;font-style:italic;font-size:11px}.sg{display:flex;justify-content:space-between;margin-top:14px;text-align:center}.sg div{min-width:180px}.sg b{display:block;margin-bottom:60px}.sg b.k{margin-bottom:0}.sg i.k{display:block;height:60px;line-height:60px;color:#dc2626;font-weight:700}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{.np{display:none}}</style></head><body><div class="np" style="margin-bottom:8px;font:14px sans-serif">Bấm <b>Ctrl+P</b> để in hoặc lưu PDF.</div>`;
  if (mo.bieu) h += `<div class="bn">${escH(mo.bieu)}</div>`;
  if ((mo.co || []).length) h += '<div class="co">' + mo.co.map((t, i) => `<p${i === mo.co.length - 1 ? ' class="l"' : ''}>${escH(t)}</p>`).join('') + '</div>';
  mo.title.forEach((t, i) => { h += i === 0 ? `<h1>${escH(t)}</h1>` : (/^\(Kèm/.test(t) ? `<p class="c" style="font-style:italic;margin:8px 0 14px;white-space:pre-wrap">${escH(t)}</p>` : `<p class="c" style="font-weight:700">${escH(t)}</p>`); });
  if (mo.dv) h += '<div class="dv">Đơn vị: Triệu đồng</div>';
  const wd = (mo.widths || []).slice(0, mo.ncol), sw = wd.reduce((x, y) => x + y, 0);
  h += '<table' + (mo.ncol > 26 ? ' class="w"' : '') + '>' + (wd.length === mo.ncol && sw ? '<colgroup>' + wd.map((w) => `<col style="width:${(w * 100 / sw).toFixed(2)}%">`).join('') + '</colgroup>' : '') + '<thead>';
  mo.head.forEach((hr) => { h += '<tr>' + hr.map((c) => `<th colspan="${c.cs}" rowspan="${c.rs}">${escH(c.v)}</th>`).join('') + '</tr>'; });
  h += '</thead><tbody>';
  mo.body.forEach((x) => {
    h += `<tr class="${x.k}${x.st ? ' ' + x.st : ''}"><td>${escH(x.a)}</td><td>${escH(x.n)}</td>` + x.v.map((v, j) => { const t = (x.t && x.t[j]) || (mo.cols[j] && mo.cols[j].t); const num = typeof v === 'number' && t !== 's' && t !== 'g'; const cl = num ? 'n' : (t === 'c' ? 'c' : (/^(Phòng (giao dịch|Nghiệp vụ)|Đã gửi BC|Gửi BC chậm|Chưa gửi BC|Không phát sinh|Chưa chọn)/.test(v) ? 'nw' : '')); return `<td${cl ? ' class="' + cl + '"' : ''}>${num ? (Number(v) === 0 ? '<span class="z">-</span>' : fmtN(v)) : escH(v)}</td>`; }).join('') + '</tr>';
  });
  h += '</tbody></table>' + foot.map((f) => `<div class="f">${escH(f)}</div>`).join('');
  if (sig) h += `<p class="c" style="text-align:right;margin-top:10px"><i>${escH(sig.ngay)}</i></p><div class="sg">${[['NGƯỜI LẬP BIỂU', sig.lap, 'LAP', true], ['KẾ TOÁN TRƯỞNG', sig.ktt, 'KTT', sig.coKtt], [sig.tpChucVu || 'TRƯỞNG PHÒNG', sig.tp, 'TP', true]].filter((x) => x[3]).map((x) => sig.da ? `<div><b class="k">${x[0]}</b><i class="k">${sig.da[x[2]] ? '(đã ký)' : ''}</i>${escH(x[1])}</div>` : `<div><b>${x[0]}</b>${escH(x[1])}</div>`).join('')}</div>`;
  const fit = mo.ncol > 26 ? '<script>(function(){var B=document.body,pr=false;function f(){B.style.zoom=pr?(1030/1500):Math.min(1,(document.documentElement.clientWidth-14)/1500)}f();window.addEventListener("resize",f);window.addEventListener("beforeprint",function(){pr=true;f()});window.addEventListener("afterprint",function(){pr=false;f()})})()</script>' : '';
  return h + fit + '<script>setTimeout(function(){window.print()},400)</script></body></html>';
}
const tenPhongHoa = (p) => (p === 'Phòng Nghiệp vụ 2' ? 'PHÒNG NGHIỆP VỤ 2' : p.replace(/^Phòng giao dịch\s*/i, 'PHÒNG GIAO DỊCH SỐ ').toUpperCase());
function coPhong(mo, pgd) {   // biểu của một phòng: KBNN KHU VỰC VIII + tên phòng ở góc trái (chỉ biểu của Tổng hợp toàn tỉnh mới có "KHO BẠC NHÀ NƯỚC")
  return Object.assign({}, mo, { co: ['KHO BẠC NHÀ NƯỚC KHU VỰC VIII', tenPhongHoa(pgd)], title: mo.title.filter((t) => !/^KHO BẠC NHÀ NƯỚC/.test(t)) });
}
function chuanHoa(mo) {   // tên cơ quan (các dòng đầu bắt đầu bằng "KHO BẠC NHÀ NƯỚC") đưa về góc trái
  if (mo.co) return mo; const t = mo.title.slice(), co = [];
  while (t.length > 1 && /^KHO BẠC NHÀ NƯỚC/.test(t[0])) co.push(t.shift());
  return Object.assign({}, mo, { co, title: t });
}
function dongGoi(mo, sig, foot, dinhDang, tenFile) {
  mo = chuanHoa(mo);
  if (dinhDang === 'xlsx') return { name: tenFile + '.xlsx', b64: toXlsx(mo, sig, foot, tenFile.substring(0, 30)).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  return { name: tenFile + '.html', b64: Buffer.from(toHtml(mo, sig, foot, tenFile), 'utf8').toString('base64'), mime: 'text/html' };
}
const kemVb = (so, ngay, nam) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(ngay || ''), p = (x) => (x.length < 2 ? '0' + x : x), sp = (n) => '\u00a0'.repeat(n); return '(Kèm theo văn bản số ' + (so || sp(14)) + '/KBVIII-NV2 ngày ' + (m ? p(m[1]) : sp(8)) + ' tháng ' + (m ? p(m[2]) : sp(8)) + ' năm ' + (m ? m[3] : (nam || sp(8))) + ' của Kho bạc Nhà nước khu vực VIII)'; };
async function tieuDeBieu(b, c) {
  const td = require('./tieude.json')[b.id] || [];
  return td.filter((t) => !/^\d+$/.test(t) && t.indexOf('(Kèm') < 0).map((t) => /^KỲ BÁO CÁO/.test(t) ? 'KỲ BÁO CÁO: THÁNG ' + c.nhan : t);
}
// Đơn vị thí điểm: họ tên lấy từ 3 tài khoản chức danh; "(đã ký)" theo các bước đã duyệt trong kỳ
async function chuKyThiDiem(sig, c, pgd) {
  const ds = await db().q('SELECT cv,hoten FROM accounts WHERE donvi=$1', [pgd]), kd = await db().q('SELECT buoc FROM ky_duyet WHERE ky=$1 AND pgd=$2', [c.ky, pgd]);
  const ten = (cv) => ((ds.find((a) => a.cv === cv) || {}).hoten) || '';
  sig.lap = ten('LAP') || sig.lap; sig.ktt = ten('KTT') || sig.ktt; sig.tp = ten('TP') || sig.tp; sig.coKtt = pgd !== C.PHONG_NV2; if (pgd === C.PHONG_NV2) sig.tpChucVu = 'LÃNH ĐẠO PHÒNG';
  sig.da = {}; kd.forEach((k) => { sig.da[k.buoc] = true; });
  const st = (await db().q('SELECT luu_luc FROM status WHERE ky=$1 AND pgd=$2', [c.ky, pgd]))[0];
  if (st && st.luu_luc) sig.da.LAP = true;   // người nhập "đã ký" ngay khi lưu số liệu; KTT, lãnh đạo chỉ khi đã phê duyệt
}
async function xuatBieu(token, bieu, ngay, xem, dinhDang, kyIn) {
  const q = await L.quyen(token, xem), c = await chonKy(kyIn), pgd = q.pgd;
  const sig = { ngay: ngayChu(ngay), lap: q.tk.lap || '', ktt: q.tk.ktt || '', tp: q.tk.tp || '', coKtt: q.vt === 'PGD' && pgd.indexOf('Nghiệp vụ') < 0 };
  if (q.vt !== 'PGD') { const a = (await db().q('SELECT * FROM accounts WHERE ten=$1', [pgd]))[0]; if (a) { sig.lap = a.lap || ''; sig.ktt = a.ktt || ''; sig.tp = a.tp || ''; sig.coKtt = pgd.indexOf('Nghiệp vụ') < 0; } }
  if (C.THI_DIEM.includes(pgd)) await chuKyThiDiem(sig, c, pgd);
  const foot = [await chanTrang(c, pgd)];
  if (bieu === 'BCĐT') {
    const mo = coPhong(await modelCdt(c, [pgd], ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'TÌNH HÌNH GIẢI NGÂN THEO CHỦ ĐẦU TƯ', 'KỲ BÁO CÁO: THÁNG ' + c.nhan]), pgd);
    return dongGoi(mo, sig, foot, dinhDang, 'BCDT_' + slug(pgd));
  }
  const bid = C.BIEU_IN[bieu]; if (!bid) throw E('Biểu không hợp lệ');
  const cvd = await require('./cv1953').doc(c.ky), b = byId[bid], mo = coPhong(await modelBieu(b, c, [pgd], false, (await tieuDeBieu(b, c)).concat([kemVb(cvd.so, cvd.ngay, c.ky.substring(0, 4))])), pgd);
  return dongGoi(mo, sig, foot, dinhDang, slug(bieu) + '_' + slug(pgd));
}
async function xuatTong(token, id, dinhDang, kyIn, loc) {
  if (id === 'bt') return xuatBieuTong(token, dinhDang, kyIn, '*', loc);
  const q = await L.quyen(token); if (q.vt !== 'TH' && !(q.tk.vt === 'PGD' && q.tk.donvi === C.PHONG_NV2 && q.tk.cv === 'TP')) throw E('Chỉ cán bộ tổng hợp hoặc lãnh đạo Phòng Nghiệp vụ 2 được in biểu toàn tỉnh.');
  const c = await chonKy(kyIn), foot = [await chanTrang(c, '')];
  if (id === 'cdt') return dongGoi(await modelCdt(c, DS_PGD, ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'TÌNH HÌNH GIẢI NGÂN THEO CHỦ ĐẦU TƯ – TOÀN TỈNH', 'KỲ BÁO CÁO: THÁNG ' + c.nhan]), null, foot, dinhDang, 'Tong_hop_cdt');
  const b = byId[id]; if (!b) throw E('Biểu không hợp lệ');
  const cvd = await require('./cv1953').doc(c.ky);
  return dongGoi(await modelBieu(b, c, DS_PGD, true, (await tieuDeBieu(b, c)).concat([kemVb(cvd.so, cvd.ngay, c.ky.substring(0, 4))])), null, foot, dinhDang, 'Tong_hop_' + id);
}
async function xuatBieuTong(token, dinhDang, kyIn, xem, loc) {
  const q = await L.quyen(token), xp = q.vt !== 'PGD' && xem && xem !== '*' && q.scope.includes(xem) ? xem : '';
  const r = await require('./bieutong').tinh(token, kyIn, xem), c = await chonKy(kyIn), foot = [await chanTrang(c, q.vt === 'PGD' ? q.pgd : xp)];
  const co = !!r.co, hd = ['STT', 'Chủ đầu tư / đơn vị / xã, phường', 'KBNN nơi giao dịch', 'Lũy kế tổng cộng 04 biểu'].concat(co ? ['Lũy kế theo THBC', 'Chênh lệch (hệ thống − THBC)'] : []).concat(['Ghi chú']);
  const head = [hd.map((v) => ({ v, cs: 1, rs: 1 }))];
  const sp = '\u00a0\u00a0\u00a0';
  // Lọc giống trên màn hình (Lệch / Thấp hơn / Cao hơn / Khớp): giữ dòng TỔNG CỘNG đầu bảng, tổng từng khối và tên chủ đầu tư lớn, đánh lại STT
  const LOC = { lech: 'Chủ đầu tư lệch so với THBC', thap: 'Chủ đầu tư thấp hơn THBC', cao: 'Chủ đầu tư cao hơn THBC', khop: 'Chủ đầu tư khớp THBC' };
  let dong = r.rows;
  if (co && LOC[loc]) {
    const giu = (x) => x.k === 'row' && x.n != null && (loc === 'lech' ? x.ttl !== 'khop' : x.ttl === loc), out = [], tot = r.rows.find((x) => x.k === 'tot');
    if (tot) out.push(tot);
    let cur = null, lastK = null, nhom = {}, gDa = null, nTop = 0, nSub = 0;
    r.rows.forEach((x) => {
      if (x.k === 'khoi') { cur = x; nTop = 0; nhom = {}; gDa = null; return; }
      if (x.k === 'nhom') { nhom[x.lv] = x; return; }
      if (!giu(x)) return;
      if (cur && cur !== lastK) { out.push(cur); lastK = cur; }
      const g = x.lv >= 2 ? nhom[x.lv - 1] : null;
      if (g) { if (gDa !== g) { gDa = g; nTop++; nSub = 0; out.push(Object.assign({}, g, { a: String(nTop) })); } out.push(Object.assign({}, x, { a: nTop + '.' + (++nSub) })); }
      else { gDa = null; out.push(Object.assign({}, x, { a: String(++nTop) })); }
    });
    dong = out;
  }
  const body = dong.map((x) => ({ k: x.k === 'khoi' ? 'sec' : (x.k === 'tot' ? 'tot' : (x.k === 'nhom' ? 'par' : 'row')), a: x.a, st: x.st, n: sp.repeat(Math.max(x.lv - 1, 0)) + x.b, v: [x.c, x.lk].concat(co ? (x.n != null ? [x.tlk, x.ttl === 'khop' ? 'Khớp' : Math.round(x.dlk * 10) / 10] : ['', '']) : []).concat([x.gc || '']), t: ['g', 'n'].concat(co ? ['n', 'n'] : []).concat(['g']) }));
  const mo = { dv: true, title: ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'TỔNG HỢP KẾT QUẢ GIẢI NGÂN VỐN ĐẦU TƯ THEO CHỦ ĐẦU TƯ', 'KỲ BÁO CÁO: THÁNG ' + c.nhan].concat(co && LOC[loc] ? ['ĐỐI CHIẾU THBC – CHỈ HIỆN: ' + LOC[loc].toUpperCase() + ' (số tổng cộng và tổng từng khối là của toàn bộ)'] : []), ncol: hd.length, head, body, cols: [{ t: 'g' }, { t: 'n' }, { t: 'n' }].concat(co ? [{ t: 'n' }, { t: 'n' }] : []).concat([{ t: 'g' }]), widths: [7, 56, 24, 18, 18].concat(co ? [18, 20] : []).concat([18]) };
  return dongGoi(!r.full && q.vt === 'PGD' ? coPhong(mo, q.pgd) : (xp ? coPhong(mo, xp) : mo), null, foot, dinhDang, 'Bieu_tong_THBC');
}
async function chuKyChung(q, pgd, c) {   // chữ ký cho biểu không có ngày lập riêng (lấy ngày hôm nay)
  const sig = { ngay: ngayChu(''), lap: q.tk.lap || '', ktt: q.tk.ktt || '', tp: q.tk.tp || '', coKtt: false };
  if (pgd) {
    sig.coKtt = pgd.indexOf('Nghiệp vụ') < 0;
    if (q.vt !== 'PGD') { const a = (await db().q('SELECT * FROM accounts WHERE ten=$1', [pgd]))[0]; if (a) { sig.lap = a.lap || ''; sig.ktt = a.ktt || ''; sig.tp = a.tp || ''; } }
    if (C.THI_DIEM.includes(pgd)) await chuKyThiDiem(sig, c, pgd);
  } else {
    const t = (await db().q('SELECT hoten FROM accounts WHERE ten=$1', ['Trưởng phòng Tổng hợp']))[0];
    if (t && t.hoten) sig.tp = t.hoten;
  }
  return sig;
}
async function ttModel(token, kyIn, xem) {
  const q = await L.quyen(token), xp = q.vt !== 'PGD' && xem && xem !== '*' && q.scope.includes(xem) ? xem : '';
  const r = await require('./tinhtrang').tinh(token, kyIn, xem), c = await chonKy(kyIn), foot = [await chanTrang(c, q.vt === 'PGD' ? q.pgd : xp)];
  const h = (v) => ({ v, cs: 1, rs: 1 });
  const head = [['STT', 'Chủ đầu tư / đơn vị / xã, phường', 'KBNN nơi giao dịch', 'Gửi đúng hạn', 'Gửi chậm', 'Gửi chưa đầy đủ', 'Chưa gửi', 'Ghi chú'].map(h)];
  const sp = '\u00a0\u00a0\u00a0', KEY = ['dung', 'cham', 'du', 'chua'];
  const body = r.rows.map((x) => {
    const sl = x.k === 'khoi' || x.k === 'tot';   // dòng tổng / khối: số đơn vị báo cáo mỗi nhóm; dòng chủ đầu tư: dấu X
    const v = [x.c || ''].concat(KEY.map((k) => (sl ? (x.u && x.u[k] ? x.u[k] : '') : (x.mk === k ? 'X' : '')))).concat([x.gc || '']);
    return { k: x.k === 'khoi' ? 'sec' : (x.k === 'tot' ? 'tot' : (x.k === 'nhom' ? 'par' : 'row')), a: x.a, st: x.st, n: sp.repeat(Math.max(x.lv - 1, 0)) + x.b, v, t: v.map((z, i) => (i >= 1 && i <= 4 ? 'c' : 'g')) };
  });
  const mo = { title: ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'TÌNH TRẠNG GỬI BÁO CÁO CỦA CHỦ ĐẦU TƯ' + (r.full ? '' : ' – ' + r.pgd.toUpperCase()), 'KỲ BÁO CÁO: THÁNG ' + c.nhan], ncol: 8, bieu: 'Biểu 04-KBNN', head, body, cols: Array(6).fill({ t: 'g' }), widths: [8, 50, 22, 12, 12, 14, 12, 30] };
  return { mo: !r.full && q.vt === 'PGD' ? coPhong(mo, q.pgd) : (xp ? coPhong(mo, xp) : mo), sig: null, foot };   // biểu tình trạng gửi BC không có phần ký tên
}
async function xuatTinhTrang(token, dinhDang, kyIn, xem) { const m = await ttModel(token, kyIn, xem); return dongGoi(m.mo, m.sig, m.foot, dinhDang, 'Bieu_04_KBNN_Tinh_trang_gui_BC'); }

async function xuatThongKe(token, dinhDang, kyIn) {
  const q = await L.quyen(token); if (q.vt === 'PGD') throw E('Không có quyền.');
  const t = await L.trangThai(token, kyIn), c = await chonKy(kyIn);
  const head = [['STT', 'Đơn vị', 'Trạng thái', 'Gửi lúc', 'Tiếp nhận lúc', 'Nộp tổng hợp lúc', 'Số lần bị trả', 'Chậm / quá hạn', 'Ghi chú (lý do trả)'].map((v) => ({ v, cs: 1, rs: 1 }))];
  const bd = t.list.map((x, i) => { const k = []; if (x.cham) k.push('Gửi chậm ' + x.tre); if (x.quaHan) k.push('Quá hạn chưa gửi'); if (x.nv2Cham) k.push('NV2 nộp chậm'); if (x.nv2QuaHan && !x.nv2Cham) k.push('Quá hạn nộp tổng hợp'); return { k: 'row', a: i + 1, n: x.pgd, v: [x.tt === T.TH_NHAN ? 'Phòng Nghiệp vụ 2 đã tiếp nhận' : x.tt, x.gui, x.nhan, x.nop, x.soTra, k.join('; '), x.lyDo], t: ['g', 'g', 'g', 'g', 'g', 'g', 'g'] }; });
  const mo = { giuMau: true, title: ['KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'THỐNG KÊ TÌNH HÌNH NỘP BÁO CÁO – KỲ THÁNG ' + c.nhan, 'Hạn PGD gửi: ' + (t.hanHienThi.pgd || 'chưa đặt') + '   |   Hạn Nghiệp vụ 2 nộp tổng hợp: ' + (t.hanHienThi.nv2 || 'chưa đặt')], ncol: 9, head, body: bd, cols: [], widths: [6, 28, 16, 17, 17, 17, 10, 30, 36] };
  return dongGoi(mo, null, ['In lúc ' + C.dinhDang(Date.now())], dinhDang, 'Thong_ke_nop_bao_cao');
}
// Bảng kèm theo công văn BC 1953: 4 biểu toàn tỉnh trong một file Excel 4 sheet; xem trước dạng lưới
const BK = [['b01', 'Biểu 01-KBNN'], ['b02', 'Biểu 02-KBNN'], ['b03a', 'Biểu 03 (21-25)'], ['b03b', 'Biểu 03 (26-30)'], ['b04', 'Biểu 04-KBNN']];
const xemSheet = (sh) => ({ name: sh.name, cols: sh.cols || [], rows: sh.rows.map((r) => (r || []).map((c) => (c ? { v: c.v, s: c.s || 0, rt: c.rt || undefined } : null))), ht: sh.rows.map((r) => (r && r.ht) || 0), merges: sh.merges || [], hdr: sh.hdr || null, keys: sh.keys || null, sua: sh.sua || [] });
const gcKhoa = (x, dem) => { const k = (x.a || '') + '|' + String(x.n || '').replace(/ /g, ' ').trim(); dem[k] = (dem[k] || 0) + 1; return k + '#' + dem[k]; };
async function suaDoc(khoa) { const r = await db().q('SELECT v FROM kv WHERE k=$1', [khoa]); try { return r.length ? JSON.parse(r[0].v) || {} : {}; } catch (e) { return {}; } }
async function suaGhi(khoa, v) { await db().q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [khoa, JSON.stringify(v)]); }
// Chuyên viên THBC / lãnh đạo phòng sửa trực tiếp ô trong bảng kèm theo: lưu theo "khóa dòng@cột", áp lên bảng khi xem và khi xuất
function giaTri(t, goc) {
  t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim().substring(0, 400);
  if (typeof goc === 'number' && t !== '') { const u = t.replace(/\s/g, ''); let n = NaN;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(u)) n = Number(u.replace(/\./g, '').replace(',', '.')); else if (/^-?\d+(,\d+)?$/.test(u)) n = Number(u.replace(',', '.')); else if (/^-?\d+(\.\d+)?$/.test(u)) n = Number(u);
    if (isFinite(n)) return n; }
  return t;
}
function apSua(sh, sua, khoaDong) {   // khoaDong(r) → khóa dòng ổn định; dòng không có khóa dùng "H<số dòng>"
  const ds = [];
  Object.keys(sua || {}).forEach((k) => { const m = /^(.*)@(\d+)$/.exec(k); if (!m) return; const c = +m[2]; let r = -1;
    for (let i = 0; i < sh.rows.length; i++) { const kk = khoaDong(i); if (kk === m[1]) { r = i; break; } }
    if (r < 0 || !sh.rows[r] || !sh.rows[r][c]) return; const o = sh.rows[r][c]; o.v = giaTri(sua[k], o.v); ds.push(r + ',' + c); });
  sh.sua = ds; return sh;
}
async function bkSheet(id, ten, c, foot, token, kyIn) {
  let mo, sig = null;
  if (id === 'b04') { const m = await ttModel(token, kyIn, '*'); mo = chuanHoa(m.mo); sig = m.sig; }
  else { const b = byId[id], cvd = await require('./cv1953').doc(c.ky); mo = chuanHoa(await modelBieu(b, c, DS_PGD, true, (await tieuDeBieu(b, c)).concat([kemVb(cvd.so, cvd.ngay, c.ky.substring(0, 4))]))); }
  const dem = {}; mo.body = mo.body.map((x) => { const v = x.v.slice(); if (v.length) v[v.length - 1] = ''; return Object.assign({}, x, { v, _k: gcKhoa(x, dem) }); });   // cột GHI CHÚ để trống, chuyên viên THBC tự hoàn thiện
  const sh = toSheet(mo, sig, [], ten), kd = {}; mo.body.forEach((x, i) => { kd[sh.bodyStart + i] = x._k; });
  const sua = (await suaDoc('bkgc:' + c.ky))[id] || {}, fix = {};
  Object.keys(sua).forEach((k) => { fix[/@\d+$/.test(k) ? k : k + '@' + (mo.ncol - 1)] = sua[k]; });   // khóa cũ (chỉ ghi chú) → cột cuối
  const khoaDong = (r) => (kd[r] != null ? kd[r] : 'H' + r);
  apSua(sh, fix, khoaDong); sh.keys = {}; for (let r = 0; r < sh.rows.length; r++) sh.keys[r] = khoaDong(r);
  return sh;
}
async function bangKemSua(token, kyIn, id, khoa, text) {
  await bkQuyen(token); const k = BK.find((x) => x[0] === id); if (!k) throw E('Biểu không hợp lệ'); const c = await chonKy(kyIn), g = await suaDoc('bkgc:' + c.ky), kk = String(khoa || '').substring(0, 300);
  if (!/@\d+$/.test(kk)) throw E('Ô không hợp lệ'); g[id] = g[id] || {}; g[id][kk] = String(text == null ? '' : text).substring(0, 400); await suaGhi('bkgc:' + c.ky, g); return { ok: true };
}
async function bangKemSuaXoa(token, kyIn, id) { await bkQuyen(token); const c = await chonKy(kyIn), g = await suaDoc('bkgc:' + c.ky); delete g[id]; await suaGhi('bkgc:' + c.ky, g); return { ok: true }; }
async function bkQuyen(token) { const q = await L.quyen(token); if (q.vt !== 'TH') throw E('Chỉ cán bộ tổng hợp mới xuất bảng kèm theo công văn.'); return q; }
async function bangKemXem(token, kyIn, id) {
  await bkQuyen(token); const k = BK.find((x) => x[0] === id); if (!k) throw E('Biểu không hợp lệ');
  const c = await chonKy(kyIn); return xemSheet(await bkSheet(k[0], k[1], c, [await chanTrang(c, '')], token, kyIn));
}
async function bangKemXuat(token, kyIn) {
  await bkQuyen(token); const c = await chonKy(kyIn), foot = [await chanTrang(c, '')], sh = [];
  for (const k of BK) sh.push(await bkSheet(k[0], k[1], c, foot, token, kyIn));
  return { name: 'Bang_kem_theo_BC1953_' + c.ky + '.xlsx', b64: X.writeMulti(sh).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
// Phòng giao dịch tự tải file TT37: kiểm tra thông tin dự án trong Danh mục dùng chung, rồi xuất báo cáo giải ngân theo chủ đầu tư (9 cột như BC đánh giá KPI).
// Chỉ số liệu của phòng đó; không ghi vào CSDL. Còn dự án thiếu thông tin trong Danh mục dự án thì bắt buộc hoàn thiện trước khi xuất.
const BO_QUA_CB = new Set(['Bỏ qua trực thuộc', 'Đã phân công cán bộ']);
// Cảnh báo ảnh hưởng thẳng đến việc xếp số liệu vào chủ đầu tư / phòng: bắt buộc hoàn thiện; các cảnh báo khác (đối chiếu B501/TT85, cán bộ chuyên quản...) chỉ nhắc
const BAT_BUOC_CB = new Set(['Thiếu KBNN giao dịch', 'KBNN không chuẩn', 'Thiếu chủ đầu tư', 'CĐT không có trong danh mục chuẩn', 'Phòng chưa có dòng chủ đầu tư này trong biểu', 'Chủ đầu tư chưa có dòng nào trong biểu', 'Danh mục chưa có chủ đầu tư']);
async function kiemTuFile(token, ps, kq, g) {
  const M = require('./danhmuc'), co = new Map(), pset = new Set(ps);
  kq.khoi.filter((k) => pset.has(k.pgd)).forEach((k) => Object.values(k.da).forEach((x) => { if (x.v.some((y) => Math.abs(y) > 1e-9)) co.set(String(x.ma).trim(), x); }));
  const vd = new Map();
  ((await M.dmCanhBao(token)).rows || []).forEach((x) => { const loai = (x.loai || []).filter((l) => !BO_QUA_CB.has(l)); if (loai.length && co.has(x.ma_da)) vd.set(x.ma_da, { ma: x.ma_da, ten: x.ten_da || co.get(x.ma_da).ten || '', loai, lyDo: x.ly_do || '' }); });
  const chuaCo = [];
  g.chuaKhop.filter((x) => pset.has(x.pgd)).forEach((x) => {
    if (x.lyDo === 'Chưa có trong danh mục dự án') { chuaCo.push({ ma: x.ma, ten: x.ten, lk: x.lk }); return; }
    const e = vd.get(x.ma); if (e) { if (!e.loai.includes(x.lyDo)) e.loai.push(x.lyDo); } else vd.set(x.ma, { ma: x.ma, ten: x.ten, loai: [x.lyDo], lyDo: '' });
  });
  const tat = [...vd.values()], vanDe = tat.filter((x) => x.loai.some((l) => BAT_BUOC_CB.has(l))), luuY = tat.filter((x) => !x.loai.some((l) => BAT_BUOC_CB.has(l)));
  return { soDa: co.size, ngay: kq.ngay || '', vanDe, luuY, chuaCo, ok: vanDe.length === 0 };
}
async function docTuFile(token, b64, pgd) {
  const q = await L.quyen(token), T = require('./tt37'), kq = T._docFile(b64), g = await T._ganCdt(kq);
  // Phòng giao dịch: chỉ phòng mình. Phòng NV2 / quản trị: chọn một phòng hoặc "*" = tất cả các phòng có trong file.
  let ps;
  if (q.vt === 'PGD') ps = [q.pgd];
  else { const co = kq.khoi.map((k) => k.pgd); ps = pgd && pgd !== '*' ? [String(pgd)] : [...new Set(co)]; if (pgd && pgd !== '*' && !co.includes(ps[0])) throw E('File không có khối số liệu của ' + ps[0] + '.'); }
  if (!ps.length || !kq.khoi.some((k) => ps.includes(k.pgd))) throw E('File không có khối số liệu của ' + (ps[0] || 'các phòng') + '. Kiểm tra lại file TT37.');
  return { q, kq, g, ps, tenPhong: q.vt === 'PGD' || ps.length === 1 ? ps[0] : 'Toàn tỉnh' };
}
async function kiemTuFileRpc(token, tenFile, b64, pgd) {
  const { ps, kq, g } = await docTuFile(token, b64, pgd);
  return kiemTuFile(token, ps, kq, g);
}
async function xuatKpiTuFile(token, tenFile, b64, chiTiet, pgd) {
  const { ps, tenPhong, kq, g } = await docTuFile(token, b64, pgd), K = require('./kpi'); chiTiet = !!chiTiet; await require('./dmdyn').nap();   // nạp khung đã mở rộng (chủ đầu tư trực thuộc, phòng mới)
  const kt = await kiemTuFile(token, ps, kq, g);
  if (!kt.ok) throw E('Còn ' + kt.vanDe.length + ' dự án thiếu thông tin trong Danh mục dự án. Hoàn thiện rồi bấm "Kiểm tra lại" trước khi xuất báo cáo.');
  const th = g.dong.filter((x) => ps.includes(x.pgd)).map((x) => ({ khoa: x.khoa, ten: x.ten, lon: x.lon, pgd: x.pgd, kd_tt: x.v[1], kd_tu: x.v[2], n_tt: x.v[3], n_tu: x.v[4] }));
  if (!th.length) throw E('File không có số liệu của ' + tenPhong + '. Kiểm tra lại file TT37 (cần khối KBNN của phòng này).');
  const r = K.bangTuFile(th, ps, chiTiet), rows = K.bieuIn(r, 'goc');
  const ngay = kq.ngay ? kq.ngay.split('-').reverse().join('/') : '', nam = kq.ngay ? kq.ngay.slice(0, 4) : String(new Date().getFullYear());
  const h = (v, cs, rs) => ({ v, cs: cs || 1, rs: rs || 1 }), nhom = ['Tổng cộng', 'Thanh toán KLHT', 'Tạm ứng'];
  const head = [[h('STT', 1, 4), h('Chủ đầu tư', 1, 4), h('GIẢI NGÂN', 9, 1)],
    [h('Tổng cộng', 3), h('Giải ngân KHV kéo dài', 3), h('Giải ngân KHV năm ' + nam, 3)], [].concat(nhom, ['Tổng số', 'Thanh toán KLHT', 'Tạm ứng'], ['Tổng số', 'Thanh toán KLHT', 'Tạm ứng']).map((v) => h(v)),
    ['1=2+3', '2', '3', '4=5+6', '5', '6', '7=8+9', '8', '9'].map((v) => h(v))];
  const sp = '   ';
  const body = rows.map((x) => ({ k: x.k === 'sec' ? 'sec' : (x.k === 'tot' ? 'tot' : (x.k === 'par' ? 'par' : 'row')), a: x.a, st: (x.lv || 1) >= 2 ? '' : 'ind', n: sp.repeat(Math.max((x.lv || 1) - 1, 0)) + x.b, v: x.v, t: Array(9).fill('n') }));   // dòng cấp 2 (đơn vị trực thuộc): chữ thường, không đậm
  const mo = { giuMau: true, dv: true, title: ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'BÁO CÁO TÌNH HÌNH GIẢI NGÂN VỐN ĐẦU TƯ NĂM ' + nam + ' – ' + tenPhong.toUpperCase(), (ngay ? 'Đến ngày ' + ngay + ' - ' : '') + 'Tỉnh Tuyên Quang'].concat(chiTiet ? ['(Chi tiết đến chủ đầu tư trực thuộc)'] : []), ncol: 11, head, body, cols: Array(9).fill({ t: 'n' }), widths: [7, 62].concat(Array(9).fill(14)) };
  const foot = ['Lập từ file TT37 (Biểu 01b/TTKHN) do ' + tenPhong + ' tải lên lúc ' + C.dinhDang(Date.now()) + ' · số liệu chưa qua xác nhận, không ghi vào hệ thống' + (kt.chuaCo.length ? ' · ' + kt.chuaCo.length + ' dự án chưa có trong Danh mục dự án (chưa tính vào chủ đầu tư)' : '')];
  const ten = 'BC_giai_ngan_theo_CDT_' + tenPhong.replace(/^Phòng giao dịch\s*/i, 'PGD_').replace(/\s+/g, '_') + (kq.ngay ? '_' + kq.ngay : '') + (chiTiet ? '_chi_tiet_truc_thuoc' : '');
  const sh = toSheet(chuanHoa(mo), null, foot, ten.substring(0, 30));
  return { name: ten + '.xlsx', b64: X.write(sh).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', soDong: th.length, chuaXep: r.thua, ngay: kq.ngay || '' };
}
// BC theo chủ đầu tư từ file TT85: cùng khung danh mục chủ đầu tư như BC KPI, chỉ các cột tổng số KHV (kéo dài, năm) và tổng số giải ngân (kéo dài, năm)
async function docTt85(token, b64, pgd) {
  const q = await L.quyen(token), D = require('./dmup'), T = require('./tt37'), M = require('./danhmuc'), BT2 = require('./bieutong'), f = D._docFileKh(b64);
  const pg = (x) => String(x || '').replace('giao dịch số ', 'giao dịch ');
  const bd = {}; (await M._banDo()).forEach((x) => { bd[String(x[0]).trim()] = { ten_da: x[1] || '', cdt: x[2] || '', cdt2: x[3] || '', kbnn: x[4] || '' }; });
  const khoi = {}, m = {}, chuaKhop = []; let boQuaKh = 0;
  for (const ma of Object.keys(f.so)) {
    const d = bd[ma];
    for (const kb of Object.keys(f.so[ma])) {
      const v = f.so[ma][kb].map((x) => x / 1e6), pp = pg(M._MA_PGD[kb]) || pg(d && d.kbnn);
      if (!pp) { if (Math.abs(v[1] + v[3]) > 1e-9) chuaKhop.push({ ma, ten: f.ten[ma] || '', pgd: '', lk: v[1] + v[3], lyDo: 'Không xác định phòng giao dịch' }); continue; }
      const k = khoi[pp] = khoi[pp] || { pgd: pp, da: {} }, e = k.da[ma] = k.da[ma] || { ma, ten: (d && d.ten_da) || f.ten[ma] || '', v: [0, 0, 0, 0, 0] };
      e.v[0] += v[1] + v[3];
      if (!d || !d.cdt) { if (Math.abs(v[1] + v[3]) > 1e-9) chuaKhop.push({ ma, ten: f.ten[ma] || '', pgd: pp, lk: v[1] + v[3], lyDo: d ? 'Danh mục chưa có chủ đầu tư' : 'Chưa có trong danh mục dự án' }); else boQuaKh++; continue; }
      const khoa = BT2.chuan(d.cdt) + '|' + pp, o = m[khoa] = m[khoa] || { khoa, ten: d.cdt, lon: d.cdt2 || d.cdt, pgd: pp, v: [0, 0, 0, 0] };
      v.forEach((y, j) => { o.v[j] += y; });
    }
  }
  const co = Object.keys(khoi); let ps;
  if (q.vt === 'PGD') ps = [q.pgd]; else ps = pgd && pgd !== '*' ? [String(pgd)] : co;
  if (!ps.length || !ps.some((p) => co.includes(p))) throw E('File không có số liệu của ' + (ps[0] || 'các phòng') + '. Kiểm tra lại file TT85.');
  chuaKhop.sort((a, b) => Math.abs(b.lk) - Math.abs(a.lk));
  return { q, ps, tenPhong: q.vt === 'PGD' || ps.length === 1 ? ps[0] : 'Toàn tỉnh', kq: { khoi: Object.values(khoi), ngay: f.ngay }, g: { chuaKhop }, dong: Object.values(m) };
}
const khoaT85 = (q) => 'tt85bc:' + (q.vt === 'PGD' ? q.pgd : 'th');
async function tt85GanNhat(token) {
  const q = await L.quyen(token), d = await suaDoc(khoaT85(q)); if (!d.b64) return { co: false };
  return { co: true, name: d.name, ngay: d.ngay, luc: d.luc, nguoi: d.nguoi, file: d.file, pham: d.pham, chiTiet: !!d.chiTiet };
}
async function tt85Tai(token) {
  const q = await L.quyen(token), d = await suaDoc(khoaT85(q)); if (!d.b64) throw E('Chưa có báo cáo nào được lưu.');
  return { name: d.name, b64: d.b64, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
async function kiemTt85Rpc(token, tenFile, b64, pgd) {
  const { ps, kq, g } = await docTt85(token, b64, pgd); return kiemTuFile(token, ps, kq, g);
}
async function xuatTt85(token, tenFile, b64, chiTiet, pgd) {
  const { q: q0, ps, tenPhong, kq, g, dong } = await docTt85(token, b64, pgd), K = require('./kpi'); chiTiet = !!chiTiet; await require('./dmdyn').nap();
  const kt = await kiemTuFile(token, ps, kq, g);
  if (!kt.ok) throw E('Còn ' + kt.vanDe.length + ' dự án thiếu thông tin trong Danh mục dự án. Hoàn thiện rồi bấm "Kiểm tra lại" trước khi xuất báo cáo.');
  // bốn số của mỗi dòng: KHV kéo dài, GN kéo dài, KHV năm, GN năm (đặt vào bốn ô kd_tt, kd_tu, n_tt, n_tu của khung KPI)
  const th = dong.filter((x) => ps.includes(x.pgd)).map((x) => ({ khoa: x.khoa, ten: x.ten, lon: x.lon, pgd: x.pgd, kd_tt: x.v[0], kd_tu: x.v[1], n_tt: x.v[2], n_tu: x.v[3] }));
  if (!th.length) throw E('File không có số liệu của ' + tenPhong + '. Kiểm tra lại file TT85.');
  const r = K.bangTuFile(th, ps, chiTiet), rows = K.bieuIn(r, 'goc');
  const ngay = kq.ngay ? kq.ngay.split('-').reverse().join('/') : '', nam = kq.ngay ? kq.ngay.slice(0, 4) : String(new Date().getFullYear());
  const h = (v, cs, rs) => ({ v, cs: cs || 1, rs: rs || 1 });
  const head = [[h('STT', 1, 3), h('Chủ đầu tư', 1, 3), h('TỔNG SỐ KẾ HOẠCH VỐN', 3), h('TỔNG SỐ GIẢI NGÂN', 3)],
    ['Tổng số', 'Kế hoạch vốn kéo dài', 'Kế hoạch vốn năm ' + nam, 'Tổng số', 'Giải ngân KHV kéo dài', 'Giải ngân KHV năm ' + nam].map((v) => h(v)),
    ['1=2+3', '2', '3', '4=5+6', '5', '6'].map((v) => h(v))];
  const sp = '   ', c6 = (v) => [v[4] + v[7], v[4], v[7], v[5] + v[8], v[5], v[8]];   // v: bố cục 9 cột của bieuIn (4,5 = kéo dài; 7,8 = năm)
  const body = rows.map((x) => ({ k: x.k === 'sec' ? 'sec' : (x.k === 'tot' ? 'tot' : (x.k === 'par' ? 'par' : 'row')), a: x.a, st: (x.lv || 1) >= 2 ? '' : 'ind', n: sp.repeat(Math.max((x.lv || 1) - 1, 0)) + x.b, v: c6(x.v), t: Array(6).fill('n') }));
  const mo = { giuMau: true, dv: true, title: ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'BÁO CÁO KẾ HOẠCH VỐN VÀ GIẢI NGÂN VỐN ĐẦU TƯ NĂM ' + nam + ' THEO CHỦ ĐẦU TƯ – ' + tenPhong.toUpperCase(), (ngay ? 'Đến ngày ' + ngay + ' - ' : '') + 'Tỉnh Tuyên Quang'].concat(chiTiet ? ['(Chi tiết đến chủ đầu tư trực thuộc)'] : []), ncol: 8, head, body, cols: Array(6).fill({ t: 'n' }), widths: [7, 62].concat(Array(6).fill(17)) };
  const foot = ['Lập từ file TT85 do ' + (tenPhong === 'Toàn tỉnh' ? 'Phòng Nghiệp vụ 2' : tenPhong) + ' tải lên lúc ' + C.dinhDang(Date.now()) + ' · số liệu chưa qua xác nhận, không ghi vào hệ thống' + (kt.chuaCo.length ? ' · ' + kt.chuaCo.length + ' dự án chưa có trong Danh mục dự án (chưa tính vào chủ đầu tư)' : '')];
  const dmy = (kq.ngay ? kq.ngay.split('-').reverse() : (() => { const d = new Date(); return [String(d.getDate()).padStart(2, '0'), String(d.getMonth() + 1).padStart(2, '0'), String(d.getFullYear())]; })()), tenBase = 'BC Chủ đầu tư đến ngày ' + dmy[0] + '.' + dmy[1] + '.' + dmy[2].slice(-2), ten = tenBase + (tenPhong === 'Toàn tỉnh' ? '' : ' (' + tenPhong.replace(/^Phòng giao dịch\s*/i, 'PGD ') + ')') + (chiTiet ? ' chi tiết' : '');
  const sh = toSheet(chuanHoa(mo), null, foot, ten.substring(0, 31));
  const out = { name: ten + '.xlsx', b64: X.write(sh).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', soDong: th.length, chuaXep: r.thua, ngay: kq.ngay || '', tong: c6(rows.find((x) => x.k === 'tot').v) };
  await suaGhi(khoaT85(q0), { name: out.name, b64: out.b64, ngay: out.ngay, luc: Date.now(), nguoi: q0.hoTen || q0.ten || q0.pgd || '', file: String(tenFile || '').substring(0, 100), pham: tenPhong, chiTiet });   // chỉ giữ báo cáo gần nhất
  return out;
}

// BC nhanh hằng ngày (cách làm của file "BC Chủ đầu tư" của Phòng NV2): số theo TT85 từng dự án, xếp vào chủ đầu tư theo Danh mục dùng chung;
// riêng Ban điều phối các dự án vốn nước ngoài tỉnh Tuyên Quang lấy theo TT15 (Biểu 01b/TTKHN). Xuất 12 cột: KHV (tổng · kéo dài · năm),
// giải ngân tổng cộng / kéo dài / năm × (tổng · thanh toán KLHT · tạm ứng). File chỉ dùng để lập báo cáo; chỉ lưu bản báo cáo gần nhất.
const BDP_NH = 'Ban điều phối các dự án vốn nước ngoài tỉnh Tuyên Quang';
async function docNhanh(token, b85, pgd) {
  const q = await L.quyen(token), D = require('./dmup'), M = require('./danhmuc'), BT2 = require('./bieutong');
  const f85 = D._docFileNh(b85, 'TT85'), s15 = await suaDoc(khoaNh(q) + ':15'), f15 = s15 && s15.so ? s15 : null;
  const pg = (x) => String(x || '').replace('giao dịch số ', 'giao dịch '), kB = BT2.chuan(BDP_NH), laBdp = (d) => !!d && (BT2.chuan(d.cdt) === kB || BT2.chuan(d.cdt2) === kB);
  const bd = {}; (await M._banDo()).forEach((x) => { bd[String(x[0]).trim()] = { ten_da: x[1] || '', cdt: x[2] || '', cdt2: x[3] || '', kbnn: x[4] || '' }; });
  const khoi = {}, m = {}, chuaKhop = [], gn = (v) => v[2] + v[3] + v[4] + v[5];
  const them = (ma, ten, pp, v, d) => {
    if (!pp) { if (Math.abs(gn(v)) > 1e-9) chuaKhop.push({ ma, ten, pgd: '', lk: gn(v), lyDo: 'Không xác định phòng giao dịch' }); return; }
    const k = khoi[pp] = khoi[pp] || { pgd: pp, da: {} }, e = k.da[ma] = k.da[ma] || { ma, ten: (d && d.ten_da) || ten || '', v: [0, 0, 0, 0, 0] };
    e.v[0] += gn(v);
    if (!d || !d.cdt) { if (Math.abs(gn(v)) > 1e-9) chuaKhop.push({ ma, ten, pgd: pp, lk: gn(v), lyDo: d ? 'Danh mục chưa có chủ đầu tư' : 'Chưa có trong danh mục dự án' }); return; }
    const khoa = BT2.chuan(d.cdt) + '|' + pp, o = m[khoa] = m[khoa] || { khoa, ten: d.cdt, lon: d.cdt2 || d.cdt, pgd: pp, v: [0, 0, 0, 0, 0, 0] };
    v.forEach((y, j) => { o.v[j] += y; });
  };
  let soBdp = 0;
  for (const ma of Object.keys(f85.so)) {
    const d = bd[ma]; if (f15 && laBdp(d)) continue;   // Ban điều phối: lấy theo TT15
    for (const kb of Object.keys(f85.so[ma])) them(ma, f85.ten[ma], pg(M._MA_PGD[kb]) || pg(d && d.kbnn), f85.so[ma][kb].map((x) => x / 1e6), d);
  }
  if (f15) for (const ma of Object.keys(f15.so)) { const d = bd[ma]; if (!laBdp(d)) continue; soBdp++; them(ma, f15.ten[ma] || '', pg(d.kbnn), f15.so[ma].map((x) => x / 1e6), d); }
  const co = Object.keys(khoi); let ps;
  if (q.vt === 'PGD') ps = [q.pgd]; else ps = pgd && pgd !== '*' ? [String(pgd)] : co;
  if (!ps.length || !ps.some((p) => co.includes(p))) throw E('File không có số liệu của ' + (ps[0] || 'các phòng') + '. Kiểm tra lại file TT85.');
  chuaKhop.sort((a, b) => Math.abs(b.lk) - Math.abs(a.lk));
  return { q, ps, tenPhong: q.vt === 'PGD' || ps.length === 1 ? ps[0] : 'Toàn tỉnh', kq: { khoi: Object.values(khoi), ngay: f85.ngay }, g: { chuaKhop }, dong: Object.values(m), ngay15: f15 ? f15.ngay : '', file15: f15 ? f15.file : '', soBdp, co15: !!f15 };
}
// File TT15 (Biểu 01b) tải riêng (tránh gửi hai file lớn trong một lần): chỉ giữ số các dự án của Ban điều phối
async function nhanh15Tai(token, ten, b64) {
  const q = await L.quyen(token), D = require('./dmup'), M = require('./danhmuc'), BT2 = require('./bieutong'), f = D._docFileNh(b64, 'TT15'), kB = BT2.chuan(BDP_NH);
  const bd = {}; (await M._banDo()).forEach((x) => { bd[String(x[0]).trim()] = { cdt: x[2] || '', cdt2: x[3] || '' }; });
  const so = {}, tn = {}; Object.keys(f.so).forEach((ma) => { const d = bd[ma]; if (d && (BT2.chuan(d.cdt) === kB || BT2.chuan(d.cdt2) === kB)) { so[ma] = f.so[ma]; tn[ma] = f.ten[ma] || ''; } });
  if (!Object.keys(so).length) throw E('File TT15 không có dự án nào của ' + BDP_NH + ' (theo Danh mục dự án).');
  const v = { ngay: f.ngay, so, ten: tn, file: String(ten || '').substring(0, 100), luc: Date.now() }; await suaGhi(khoaNh(q) + ':15', v);
  return nhanh15Tin(token);
}
async function nhanh15Tin(token) {
  const q = await L.quyen(token), d = await suaDoc(khoaNh(q) + ':15'); if (!d.so) return { co: false };
  const t = [0, 0, 0, 0, 0, 0]; Object.values(d.so).forEach((v) => v.forEach((x, j) => { t[j] += x / 1e6; }));
  return { co: true, ngay: d.ngay, file: d.file, luc: d.luc, soDa: Object.keys(d.so).length, tong: t };
}
const khoaNh = (q) => 'nhanh:' + (q.vt === 'PGD' ? q.pgd : 'th');
async function kiemNhanhRpc(token, ten85, b85, pgd) {
  const d = await docNhanh(token, b85, pgd), kt = await kiemTuFile(token, d.ps, d.kq, d.g);
  kt.ngay15 = d.ngay15; kt.soBdp = d.soBdp; kt.co15 = d.co15;
  if (d.co15 && d.ngay15 && d.kq.ngay && d.ngay15 !== d.kq.ngay) kt.lechNgay = 'File TT15 đến ngày ' + d.ngay15.split('-').reverse().join('/') + ', file TT85 đến ngày ' + d.kq.ngay.split('-').reverse().join('/') + '.';
  return kt;
}
async function xuatNhanh(token, ten85, b85, chiTiet, pgd) {
  const d = await docNhanh(token, b85, pgd), K = require('./kpi'); chiTiet = !!chiTiet; await require('./dmdyn').nap();
  const { q: q0, ps, tenPhong, kq, g, dong } = d, kt = await kiemTuFile(token, ps, kq, g);
  if (!kt.ok) throw E('Còn ' + kt.vanDe.length + ' dự án thiếu thông tin trong Danh mục dự án. Hoàn thiện rồi bấm "Kiểm tra lại" trước khi xuất báo cáo.');
  const ds = dong.filter((x) => ps.includes(x.pgd)); if (!ds.length) throw E('File không có số liệu của ' + tenPhong + '. Kiểm tra lại file TT85.');
  const mk = (a, b, c, e) => ds.map((x) => ({ khoa: x.khoa, ten: x.ten, lon: x.lon, pgd: x.pgd, kd_tt: x.v[a], kd_tu: b == null ? 0 : x.v[b], n_tt: x.v[c], n_tu: e == null ? 0 : x.v[e] }));
  const rG = K.bangTuFile(mk(2, 3, 4, 5), ps, chiTiet), rK = K.bangTuFile(mk(0, null, 1, null), ps, chiTiet);
  const rows = K.bieuIn(rG, 'goc'), rowsK = K.bieuIn(rK, 'goc');
  if (rows.length !== rowsK.length) throw E('Lỗi dựng biểu (số dòng KHV và giải ngân không khớp).');
  const ngay = kq.ngay ? kq.ngay.split('-').reverse().join('/') : '', nam = kq.ngay ? kq.ngay.slice(0, 4) : String(new Date().getFullYear());
  const h = (v, cs, rs) => ({ v, cs: cs || 1, rs: rs || 1 }), ba = ['Tổng số', 'Thanh toán KLHT', 'Tạm ứng'];
  const head = [[h('STT', 1, 4), h('Chủ đầu tư', 1, 4), h('KẾ HOẠCH VỐN', 3, 2), h('GIẢI NGÂN', 9, 1)],
    [h('Tổng cộng', 3), h('Giải ngân KHV kéo dài', 3), h('Giải ngân KHV năm ' + nam, 3)],
    ['Tổng số', 'KHV kéo dài', 'KHV năm ' + nam].concat(ba, ba, ba).map((v) => h(v)),
    ['1=2+3', '2', '3', '4=5+6', '5', '6', '7=8+9', '8', '9', '10=11+12', '11', '12'].map((v) => h(v))];
  const c12 = (v, k) => [k[4] + k[7], k[4], k[7]].concat(v);   // v: 9 cột của bieuIn; k: KHV (4 = kéo dài, 7 = năm)
  const sp = '   ', body = rows.map((x, i) => ({ k: x.k === 'sec' ? 'sec' : (x.k === 'tot' ? 'tot' : (x.k === 'par' ? 'par' : 'row')), a: x.a, st: (x.lv || 1) >= 2 ? '' : 'ind', n: sp.repeat(Math.max((x.lv || 1) - 1, 0)) + x.b, v: c12(x.v, rowsK[i].v), t: Array(12).fill('n') }));
  const mo = { giuMau: true, dv: true, title: ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'BÁO CÁO NHANH TÌNH HÌNH GIẢI NGÂN VỐN ĐẦU TƯ NĂM ' + nam + (tenPhong === 'Toàn tỉnh' ? '' : ' – ' + tenPhong.toUpperCase()), (ngay ? 'Đến ngày ' + ngay + ' - ' : '') + 'Tỉnh Tuyên Quang'].concat(chiTiet ? ['(Chi tiết đến chủ đầu tư trực thuộc)'] : []), ncol: 14, head, body, cols: Array(12).fill({ t: 'n' }), widths: [7, 52].concat(Array(12).fill(13)) };
  const foot = ['Lập từ file TT85' + (d.co15 ? ' (riêng ' + BDP_NH + ' theo file TT15 – Biểu 01b/TTKHN' + (d.ngay15 ? ' đến ngày ' + d.ngay15.split('-').reverse().join('/') : '') + ')' : '') + ' lúc ' + C.dinhDang(Date.now()) + ' · số liệu chưa qua xác nhận' + (kt.chuaCo.length ? ' · ' + kt.chuaCo.length + ' dự án chưa có trong Danh mục dự án (chưa tính vào chủ đầu tư)' : '')];
  const dmy = (kq.ngay ? kq.ngay.split('-').reverse() : (() => { const z = new Date(); return [String(z.getDate()).padStart(2, '0'), String(z.getMonth() + 1).padStart(2, '0'), String(z.getFullYear())]; })());
  const ten = 'BC nhanh giải ngân đến ngày ' + dmy[0] + '.' + dmy[1] + '.' + dmy[2].slice(-2) + (tenPhong === 'Toàn tỉnh' ? '' : ' (' + tenPhong.replace(/^Phòng giao dịch\s*/i, 'PGD ') + ')') + (chiTiet ? ' chi tiết' : '');
  const sh = toSheet(chuanHoa(mo), null, foot, ten.substring(0, 31)), tot = body.find((x) => x.k === 'tot');
  const out = { name: ten + '.xlsx', b64: X.write(sh).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', soDong: ds.length, chuaXep: rG.thua, ngay: kq.ngay || '', tong: tot ? tot.v : [] };
  await suaGhi(khoaNh(q0), { name: out.name, b64: out.b64, ngay: out.ngay, luc: Date.now(), nguoi: q0.hoTen || q0.ten || q0.pgd || '', file: [ten85, d.file15].filter(Boolean).join(' + ').substring(0, 160), pham: tenPhong, chiTiet, tong: out.tong });
  return out;
}
async function nhanhGanNhat(token) {
  const q = await L.quyen(token), d = await suaDoc(khoaNh(q)); if (!d.b64) return { co: false };
  return { co: true, name: d.name, ngay: d.ngay, luc: d.luc, nguoi: d.nguoi, file: d.file, pham: d.pham, chiTiet: !!d.chiTiet, tong: d.tong || [] };
}
async function nhanhTai(token) {
  const q = await L.quyen(token), d = await suaDoc(khoaNh(q)); if (!d.b64) throw E('Chưa có báo cáo nào được lưu.');
  return { name: d.name, b64: d.b64, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
async function kpiSua(token, id, che, khoa, text) {
  await bkQuyen(token); const kk = String(khoa || '').substring(0, 60); if (!/^H\d+@\d+$/.test(kk)) throw E('Ô không hợp lệ');
  const k = 'kpsua:' + String(id).substring(0, 20) + ':' + (che === 'goc' ? 'goc' : 'sau'), g = await suaDoc(k); g[kk] = String(text == null ? '' : text).substring(0, 400); await suaGhi(k, g); return { ok: true };
}
async function kpiSuaXoa(token, id, che) { await bkQuyen(token); await suaGhi('kpsua:' + String(id).substring(0, 20) + ':' + (che === 'goc' ? 'goc' : 'sau'), {}); return { ok: true }; }
async function xuatKpi(token, id, dinhDang, che) {
  const K = require('./kpi'), r = await K.lay(token, id); if (!r.co) throw E('Chưa có mốc báo cáo KPI.');
  const q = await L.quyen(token), nam = String(r.moc.nhan).slice(-4), pg = q.vt === 'PGD' ? q.pgd : '', vb = q.vt !== 'PGD' ? await K.vbLay(token, r.moc.id) : null;
  const h = (v, cs, rs) => ({ v, cs: cs || 1, rs: rs || 1 });
  const rows = K.bieuIn(r, che), cg = rows.some((x) => x.gc);   // có cột Ghi chú khi có dòng điều chỉnh
  const nhom = ['Tổng cộng', 'Thanh toán KLHT', 'Tạm ứng'], tong = ['Tổng cộng', 'Thanh toán KLHT', 'Tạm ứng'];
  const head = [[h('STT', 1, 4), h('Chủ đầu tư', 1, 4), h('GIẢI NGÂN', 9, 1)].concat(cg ? [h('Ghi chú (lý do điều chỉnh)', 1, 4)] : []),
    [h('Tổng cộng', 3), h('Giải ngân KHV kéo dài', 3), h('Giải ngân KHV năm ' + nam, 3)], [].concat(nhom, ['Tổng số', 'Thanh toán KLHT', 'Tạm ứng'], ['Tổng số', 'Thanh toán KLHT', 'Tạm ứng']).map((v) => h(v)),
    ['1=2+3', '2', '3', '4=5+6', '5', '6', '7=8+9', '8', '9'].map((v) => h(v))];
  void tong;
  const sp = '\u00a0\u00a0\u00a0';
  const body = rows.map((x) => ({ k: x.k === 'sec' ? 'sec' : (x.k === 'tot' ? 'tot' : (x.k === 'par' ? 'par' : 'row')), a: x.a, st: x.k === 'sub' ? 'sub' : 'ind', n: sp.repeat(Math.max((x.lv || 1) - 1, 0)) + x.b, v: cg ? x.v.concat([x.gc || '']) : x.v, t: Array(9).fill('n').concat(cg ? ['g'] : []) }));
  const sub = vb ? kemVb(vb.so, vb.ngay, nam) : '';
  const mo = { giuMau: true, dv: true, title: ['KHO BẠC NHÀ NƯỚC', 'KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'BÁO CÁO TÌNH HÌNH GIẢI NGÂN VỐN ĐẦU TƯ NĂM ' + nam + (pg ? ' – ' + pg.toUpperCase() : ''), 'Đến ngày ' + r.moc.nhan + ' - Tỉnh Tuyên Quang'].concat(sub ? [sub] : []), ncol: 11 + (cg ? 1 : 0), head, body, cols: Array(9).fill({ t: 'n' }).concat(cg ? [{ t: 'g' }] : []), widths: [7, cg ? 40 : 52].concat(Array(9).fill(cg ? 12 : 14), cg ? [36] : []) };
  let sig = null;
  if (q.vt !== 'PGD') {
    const ten = async (n) => (((await db().q('SELECT hoten FROM accounts WHERE ten=$1', [n]))[0]) || {}).hoten || '';
    sig = { ngay: ngayChu(''), lap: await ten(C.ADMIN), ktt: '', tp: await ten('Trưởng phòng Tổng hợp'), coKtt: false };
  }
  const sx = r.ds.filter((d) => d.tt === 'xn' || d.tt === 'xn_dc').length, tg = r.ds.filter((d) => d.tt !== 'khong').length;
  const foot = ['In lúc ' + C.dinhDang(Date.now()) + ' · ' + ({ goc: 'Số THBC gốc', de: 'Số đề nghị điều chỉnh (chưa phê duyệt)' }[che] || 'Số sau điều chỉnh') + ' · ' + sx + '/' + tg + ' phòng đã xác nhận'], ten = 'Bieu_KPI_den_ngay_' + r.moc.id + (che === 'goc' ? '_THBC' : '');
  if (dinhDang === 'xem' || dinhDang === 'xlsx') {
    const sh = toSheet(chuanHoa(mo), null, [], ten.substring(0, 30)); apSua(sh, (await suaDoc('kpsua:' + r.moc.id + ':' + (che === 'goc' ? 'goc' : 'sau'))), (i) => 'H' + i);
    if (dinhDang === 'xlsx') return { name: ten + '.xlsx', b64: X.write(sh).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    sh.keys = {}; for (let i = 0; i < sh.rows.length; i++) sh.keys[i] = 'H' + i; return xemSheet(sh);
  }
  return dongGoi(mo, sig, foot, dinhDang, ten);
}

// Bảng "Các dòng phòng đề nghị điều chỉnh khác THBC" xuất Excel (để báo cáo lãnh đạo)
async function xuatKpiDc(token, id) {
  const K = require('./kpi'), r = await K.lay(token, id); if (!r.co) throw E('Chưa có mốc báo cáo KPI.');
  const tm = {}; r.ds.forEach((d) => { tm[d.pgd] = d.tt; });
  const TT = { nhap: 'Đang soạn (chưa gửi)', gui: 'Chờ Lãnh đạo phòng phê duyệt', duyet: 'Đã phê duyệt', xn_dc: 'Đã phê duyệt, NV2 đã tiếp nhận', xn: 'NV2 đã tiếp nhận' };
  const tg = (x) => x.t0 + x.t1 + x.t2 + x.t3, de = (x) => x.p0 + x.p1 + x.p2 + x.p3, r1 = (n) => Math.round(n * 10) / 10;
  const lyx = (x) => (x.ly !== undefined ? x.ly : (x.gcs && x.gcs.length ? x.gcs.join('; ') : undefined)), cdt = (x) => (x.b === 'Giao dịch tại' ? (x.ten || x.b) : x.b), pn = (x) => parseInt(String(x.c).replace(/\D+/g, ''), 10) || 0;
  const rows = r.rows.filter((x) => x.k === 'row' && lyx(x) !== undefined).sort((p, q) => pn(p) - pn(q) || String(cdt(p)).localeCompare(String(cdt(q)), 'vi'));
  const head = [['STT', 'Phòng GD', 'Chủ đầu tư', 'Số THBC', 'Số đề nghị', 'Chênh lệch', 'Trạng thái', 'Lý do'].map((v) => ({ v, cs: 1, rs: 1 }))];
  const body = rows.map((x, i) => ({ k: 'row', a: i + 1, n: String(x.c).replace(/^Phòng giao dịch\s*/i, 'PGD ').replace(/^Phòng Nghiệp vụ\s*/i, 'NV'), v: [cdt(x), r1(tg(x)), r1(de(x)), r1(de(x) - tg(x)), TT[tm[x.c]] || '', lyx(x) || ''], t: ['g', 'n', 'n', 'n', 'g', 'g'] }));
  const mo = { giuMau: true, dv: true, title: ['KHO BẠC NHÀ NƯỚC KHU VỰC VIII', 'CÁC DÒNG PHÒNG GIAO DỊCH ĐỀ NGHỊ ĐIỀU CHỈNH KHÁC SỐ THBC', 'Số liệu đến ngày ' + r.moc.nhan + ' - Tỉnh Tuyên Quang'], ncol: 8, head, body, cols: [], widths: [6, 10, 38, 13, 13, 13, 26, 70] };
  return dongGoi(mo, null, ['In lúc ' + C.dinhDang(Date.now()) + ' · ' + rows.length + ' dòng'], 'xlsx', 'KPI_Phong_ghi_nhan_khac_THBC_' + r.moc.id);
}
async function xuatCongVan(token, id, che) {
  const K = require('./kpi'), D = require('./docx'), r = await K.lay(token, id); if (!r.co) throw E('Chưa có mốc báo cáo KPI.');
  const vb = await K.vbLay(token, r.moc.id), nam = String(r.moc.nhan).slice(-4), p = che === 'goc' ? 't' : 'e';
  const sm = (x) => { const c = K.COT9(x, p); return { tong: c[0], kd: c[3], n: c[6] }; };
  const tot = sm(r.rows.find((x) => x.k === 'tot')), kh = r.rows.filter((x) => x.k === 'khoi' && x.b !== 'CHƯA CÓ TRONG DANH MỤC'), tinh = sm(kh[0]), xa = sm(kh[1]), thua = r.rows.filter((x) => x.thua);
  const f = (v) => fmtN(v) + ' triệu đồng';
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(vb.ngay || ''), ngay = d ? { d: d[1], m: d[2], y: d[3] } : null;
  const R = D.run, P = D.para, C0 = { jc: 'center' };
  const [trai, phai] = D.dauVanBan({ so: vb.so, trichYeu: vb.trichYeu, diaNgay: (vb.diaDanh || 'Phú Thọ') + ', ngày ' + (ngay ? ngay.d : '......') + ' tháng ' + (ngay ? ngay.m : '......') + ' năm ' + (ngay ? ngay.y : nam) });
  const B = (t, o) => P(R(t, o), Object.assign({ first: 720, before: 60, ln: 312 }, o && o.p));
  const canCu = vb.canCu || ('Kho bạc Nhà nước khu vực VIII tổng hợp tình hình giải ngân vốn đầu tư công năm ' + nam + ' đến ngày ' + r.moc.nhan + ' như sau:');
  const kd = 'giải ngân kế hoạch vốn năm trước được phép kéo dài sang năm ' + nam, n26 = 'giải ngân kế hoạch vốn năm ' + nam;
  const nd = [
    P(R('Kính gửi:  ', { b: 1, i: 1 }) + R(vb.kinhGui + '.', {}), { jc: 'center', before: 240, after: 80 }),
    ...canCu.split(/\n+/).map((t) => B(t)),
    B('Lũy kế giải ngân từ đầu năm đến thời điểm báo cáo là: ' + f(tot.tong) + '. Trong đó: ' + kd.charAt(0).toUpperCase() + kd.slice(1) + ' là: ' + f(tot.kd) + '; ' + n26.charAt(0).toUpperCase() + n26.slice(1) + ' là: ' + f(tot.n) + '.'),
    B('Chia ra giải ngân theo các đơn vị, chủ đầu tư:'),
    B('+ Số giải ngân của các chủ đầu tư cấp tỉnh là: ' + f(tinh.tong) + '; trong đó: ' + kd + ' là: ' + f(tinh.kd) + ', ' + n26 + ' là: ' + f(tinh.n) + '.'),
    B('+ Số giải ngân của UBND xã/phường là: ' + f(xa.tong) + '; trong đó: ' + kd + ' là: ' + f(xa.kd) + ', ' + n26 + ' là: ' + f(xa.n) + '.'),
    ...(thua.length ? [B('(Lưu ý: ' + thua.length + ' dòng chưa có trong danh mục chủ đầu tư được tính vào tổng số.)', { i: 1 })] : []),
    P(R('(Số liệu chi tiết của các đơn vị theo biểu đính kèm)', { i: 1 }), { jc: 'center', before: 60 }),
    B('Trên đây là tổng hợp số liệu giải ngân vốn đầu tư công năm ' + nam + ' tỉnh Tuyên Quang đến ngày ' + r.moc.nhan + '. Kho bạc Nhà nước khu vực VIII trân trọng gửi ' + vb.kinhGui.replace(/\s*tỉnh Tuyên Quang\s*$/i, '') + ' tổng hợp./.'),
  ].join('');
  const nn = [P(R('Nơi nhận:', { sz: 24, b: 1, i: 1 }), { jc: 'left', keep: 1 }), ...String(vb.noiNhan).split(/\n+/).filter(Boolean).map((t) => P(R('- ' + t.replace(/^-\s*/, ''), { sz: 22 }), { jc: 'left' }))].join('');
  const ky = [P(R(vb.kt, { b: 1 }), C0), P(R(vb.chucVu, { b: 1 }), C0), P('', { before: 1100 }), P(R(vb.nguoiKy, { b: 1 }), C0)].join('');
  const xml = D.bang([4500, 4855], [trai, phai]) + nd + P('', { before: 480 }) + D.bang([4300, 5055], [nn, ky]);
  return { name: 'Cong_van_KPI_den_ngay_' + r.moc.id + '.docx', b64: D.ghi(xml).toString('base64'), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
}
module.exports = { _cb: { BAT_BUOC_CB, BO_QUA_CB }, xuatNhanh, kiemNhanhRpc, nhanhGanNhat, nhanhTai, nhanh15Tai, nhanh15Tin, xuatKpiTuFile, kiemTuFileRpc, xuatTt85, kiemTt85Rpc, tt85GanNhat, tt85Tai, bangKemXem, bangKemXuat, bangKemSua, bangKemSuaXoa, kpiSua, kpiSuaXoa, xuatKpi, xuatKpiDc, xuatCongVan, xuatBieu, xuatTong, xuatThongKe, xuatBieuTong, xuatTinhTrang };
