// =====================================================================
//  MẪU SỐ 03/QTNĐ (Thông tư 91/2025/TT-BTC) THEO CHỦ ĐẦU TƯ, LẬP TỪ FILE THBC THÔNG TƯ 85 (Biểu 03KBQT)
//  File Excel chỉ đọc trên máy người dùng; chỉ gửi danh sách MÃ DỰ ÁN lên hệ thống BCĐT-TQ (bcdttq.vercel.app) để biết
//  chủ đầu tư, chương trình mục tiêu và các thông tin còn thiếu trong Danh mục dự án dùng chung.
// =====================================================================
export const SO_COT = 16;   // TT85 cột 6 → 21 (F → U) = Mẫu 03 cột 5 → 20 (E → T)
const nf = x => String(x ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const n0 = x => typeof x === 'number' && isFinite(x) ? x : (typeof x === 'string' && /^-?[\d.,]+$/.test(x.trim()) ? Number(x.replace(/\./g, '').replace(',', '.')) || 0 : 0);
export const CTMT_TEN = {
  DTTS: 'Chương trình mục tiêu quốc gia phát triển kinh tế - xã hội vùng đồng bào dân tộc thiểu số và miền núi',
  NTM: 'Chương trình mục tiêu quốc gia xây dựng nông thôn mới', GNBV: 'Chương trình mục tiêu quốc gia giảm nghèo bền vững',
  PTVH: 'Chương trình mục tiêu quốc gia phát triển văn hóa', PCMT: 'Chương trình mục tiêu quốc gia phòng, chống ma túy',
  GDDT: 'Chương trình mục tiêu quốc gia về giáo dục và đào tạo', SKDS: 'Chương trình mục tiêu quốc gia chăm sóc sức khỏe, dân số và phát triển',
};
const CHUA_NGANH = { ma: '', ten: 'Ngành, lĩnh vực chưa xác định trên báo cáo TT85' };
const pgdCua = b => /Nghiệp vụ 2/i.test(b) ? 'Phòng Nghiệp vụ 2' : ((/(?:PGD|Phòng giao dịch)\s*(?:số)?\s*(\d+)/i.exec(b) || [])[1] ? 'Phòng giao dịch ' + /(?:PGD|Phòng giao dịch)\s*(?:số)?\s*(\d+)/i.exec(b)[1] : b);

// ---- Đọc Biểu 03KBQT: rows = mảng 2 chiều (sheet_to_json header:1)
export function phanTich(rows) {
  const dau = nf(rows.slice(0, 12).map(r => (r || []).filter(x => x != null).join(' ')).join(' '));
  if (!/03\s*KBQT/i.test(dau) && !/QUYẾT TOÁN CÁC NGUỒN VỐN/i.test(dau)) throw new Error('File không đúng mẫu TT85: cần Biểu 03KBQT (Báo cáo quyết toán các nguồn vốn đầu tư thuộc NSNN, tổng hợp theo đơn vị và chi tiết dự án).');
  let h = -1, cMa = -1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) { const j = (rows[i] || []).findIndex(x => /^Mã\s*dự\s*án/i.test(nf(x))); if (j >= 0) { h = i; cMa = j; break; } }
  if (h < 0) throw new Error('Không thấy cột "Mã dự án đầu tư" trong tiêu đề báo cáo TT85.');
  const c0 = cMa + 2;
  if (!/^Lu[ỹỹy]\s*kế\s*vốn/i.test(nf(rows[h][c0]))) throw new Error('Không đúng bố cục cột Biểu 03KBQT (cột sau "Tổng mức đầu tư" phải là "Luỹ kế vốn đã thanh toán…").');
  const dv = (/Đơn vị tính\s*:\s*([^\s,;]+)/i.exec(dau) || [])[1] || 'Đồng', heSo = /^triệu/i.test(dv) ? 1e6 : (/^nghìn|^ngàn/i.test(dv) ? 1e3 : 1);
  const nm = /đến ngày\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(dau), tm = /từ ngày\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(dau);
  const den = nm ? `${nm[1].padStart(2, '0')}/${nm[2].padStart(2, '0')}/${nm[3]}` : '';
  const nam = (/NĂM\s*(\d{4})/i.exec(dau) || [])[1] || (nm ? nm[3] : String(new Date().getFullYear()));
  const A = r => nf(r[0]), B = r => nf(r[1]), MA = r => nf(r[cMa]);
  const laNguon = r => r && !A(r) && B(r) && !MA(r) && !/^\d{3} - /.test(B(r)) && !/^\d+ - Ngân sách cấp/i.test(B(r)) && !/^(NGƯỜI LẬP|\()/i.test(B(r));
  const sau = i => { for (let j = i + 1; j < rows.length; j++) { const r = rows[j] || []; if (A(r) || B(r)) return r; } return null; };
  const vec = (r, k0) => Array.from({ length: SO_COT }, (_, k) => n0(r[k0 + k]) * heSo);
  const khoi = [], dong = [], loi = []; let cur = null, kh = '', nguonLon = '', chuong = null, nguon = '', nganh = null;
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [], a = A(r), b = B(r), ma = MA(r);
    if (!a && !b) continue;
    if (/^\d{4}$/.test(a) && /KBNN/i.test(b)) { cur = { ma: a, pgd: pgdCua(b), ten: b, tong: vec(r, c0) }; khoi.push(cur); kh = nguonLon = nguon = ''; chuong = nganh = null; continue; }
    if (!cur) continue;
    if (ma) { dong.push({ ma, ten: b.replace(/^\S+\s*-\s*/, ''), pgd: cur.pgd, kb: nf(r[2]) || cur.ma, tmdt: n0(r[cMa + 1]) * heSo, kh, nguonLon, chuong, nguon, nganh, v: vec(r, c0), tt85: [n0(r[c0 + 16]) * heSo, n0(r[c0 + 17]) * heSo] }); continue; }
    if (/^[AB]$/.test(a)) { kh = a; nguonLon = nguon = ''; chuong = nganh = null; continue; }
    if (/^(I|II|III|IV)$/.test(a)) { nguonLon = b; nguon = ''; chuong = nganh = null; continue; }
    if (/^\d+ - Ngân sách cấp/i.test(b)) { nguon = ''; chuong = nganh = null; continue; }
    if (/^\d{3}$/.test(a)) { if (laNguon(sau(i))) { chuong = { ma: a, ten: b }; nguon = ''; nganh = null; } else nganh = { ma: a, ten: b }; continue; }
    if (laNguon(r)) { nguon = b; nganh = null; }
    // "599 - Khác", "000 - Khác", "101 - Nguồn vốn…": chi tiết nguồn, giữ nguyên ngành đang xét
  }
  if (!khoi.length) throw new Error('Không đọc được khối KBNN nào (dòng có mã 4 chữ số và tên "KBNN Khu vực VIII…").');
  return { khoi, dong, den, tu: tm ? tm[1] : '', nam, donVi: dv, loi };
}
export const coSo = v => v.some(y => Math.abs(y) > 0.5);

// ---- Tra Danh mục dự án trên BCĐT-TQ (chỉ gửi mã dự án)
export async function traDanhMuc(maDs, moi = false) {
  // Tên miền ungdungdoichieukv8 gọi thẳng máy chủ bcdttq (nơi có kết nối CSDL Danh mục); gửi dạng text/plain để trình duyệt không phải hỏi trước (preflight)
  const tai = /^(localhost|127\.|bcdttq\.)/.test(location.hostname), url = tai ? '/api/rpc' : 'https://bcdttq.vercel.app/api/rpc';
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ fn: 'dcDanhMucTra', args: [maDs, !!moi] }) }); }
  catch (e) { throw new Error('không kết nối được tới ' + url.replace('/api/rpc', '') + ' (kiểm tra mạng hoặc tường lửa cơ quan có chặn trang bcdttq.vercel.app không).'); }
  let j; try { j = await r.json(); } catch (e) { throw new Error('máy chủ trả về không đúng định dạng (mã ' + r.status + ').'); }
  if (!j.ok) throw new Error(j.error || 'lỗi tra Danh mục dự án.');
  return j.data;
}
// Kiểm tra: dự án có số liệu nhưng còn thiếu thông tin bắt buộc / chưa có chủ đầu tư / chưa có trong danh mục
export function kiem(kq, dm, pgds) {
  const co = new Map(); kq.dong.forEach(d => { if (pgds.has(d.pgd) && coSo(d.v) && !co.has(d.ma)) co.set(d.ma, d); });
  const vanDe = [], chuaCo = [];
  co.forEach((d, ma) => {
    const b = dm[ma]; if (!b) { chuaCo.push({ ma, ten: d.ten, lk: d.v[0] }); return; }
    const loai = [...(b.can || [])]; if (!b.cdt && !b.cdt2 && !loai.some(l => /chủ đầu tư/i.test(l))) loai.push('Danh mục chưa có chủ đầu tư');
    if (loai.length) vanDe.push({ ma, ten: b.ten || d.ten, loai });
  });
  return { soDa: co.size, vanDe, chuaCo, ok: !vanDe.length };
}
export const khoaCdt = (b, lon) => lon ? (b.cdt2 || b.cdt) : (b.cdt || b.cdt2);
export function dsCdt(kq, dm, pgds, lon) {
  const m = new Map();
  kq.dong.forEach(d => { const b = dm[d.ma]; if (!pgds.has(d.pgd) || !b || !coSo(d.v)) return; const k = khoaCdt(b, lon); if (!k) return; const e = m.get(k) || { ten: k, lon: b.cdt2 || '', da: new Set(), dong: [] }; e.da.add(d.ma); e.dong.push(d); m.set(k, e); });
  return [...m.values()].map(e => ({ ten: e.ten, lon: e.lon !== e.ten ? e.lon : '', so: e.da.size, dong: e.dong })).sort((a, b) => a.ten.localeCompare(b.ten, 'vi'));
}

// ---- Lập bảng Mẫu 03 cho một nhóm dòng dự án
const z = () => Array(SO_COT).fill(0);
const cong = (a, v) => { for (let k = 0; k < SO_COT; k++) a[k] += v[k]; return a; };
// cột 5..20 = TT85 6..21; cột 21 không có trên TT85; 22 = 8+11+17; 23 = 6−7−8+12+18; 24 = 5−7+10+16−21
export function cot24(v) { const U = 0; return v.concat([U, v[3] + v[6] + v[12], v[1] - v[2] - v[3] + v[7] + v[13], v[0] - v[2] + v[5] + v[11] - U]); }
export function nhomMau(ds, dm) {
  const nganhDa = new Map(), chuongDa = new Map();
  ds.forEach(d => { if (d.nganh && !nganhDa.has(d.ma)) nganhDa.set(d.ma, d.nganh); if (d.chuong && !chuongDa.has(d.ma)) chuongDa.set(d.ma, d.chuong); });
  const A = new Map(), B = new Map(), D = new Map(), NG = new Map(), tong = z();
  const them = (m, k, ten, d) => {
    let g = m.get(k); if (!g) { g = { ten, v: z(), da: new Map() }; m.set(k, g); } cong(g.v, d.v);
    let p = g.da.get(d.ma); if (!p) { p = { ma: d.ma, ten: (dm[d.ma] && dm[d.ma].ten) || d.ten, chuong: new Set(), v: z() }; g.da.set(d.ma, p); }
    cong(p.v, d.v); const ch = d.chuong || chuongDa.get(d.ma); if (ch) p.chuong.add(ch.ma);
  };
  ds.forEach(d => {
    const ng = d.nganh || nganhDa.get(d.ma) || CHUA_NGANH, kNg = ng.ma ? ng.ma + ' - ' + ng.ten : ng.ten, b = dm[d.ma] || {};
    cong(tong, d.v); them(NG, kNg, kNg, d);
    const ct = String(b.ct || '').split('+').map(s => s.trim()).filter(Boolean);
    if (ct.length) them(B, ct.join('+'), ct.map(c => CTMT_TEN[c] || c).join('; '), d);
    else if (/trung ương/i.test(d.nguonLon) && /bổ sung ngoài kế hoạch/i.test(d.nguon)) them(D, kNg, kNg, d);
    else them(A, kNg, kNg, d);
  });
  const sx = m => [...m.entries()].sort((a, b) => (a[0] === CHUA_NGANH.ten) - (b[0] === CHUA_NGANH.ten) || a[0].localeCompare(b[0], 'vi'));
  return { tong, A: sx(A), B: sx(B), D: sx(D), nganh: sx(NG) };
}
// Danh sách dòng của biểu: { stt, nd, c, d, v (20 số) | null, k: 'dam' | 'nghieng' | 'thuong' }
export function dongMau(g) {
  const out = [], dong = (stt, nd, v, k, c = '', d = '') => out.push({ stt, nd, c, d, v: v ? cot24(v) : null, k });
  const bon = v => { dong('', 'Vốn trong nước', v, 'nghieng'); dong('', 'Vốn nước ngoài, trong đó:', null, 'nghieng'); dong('', '- Giải ngân theo cơ chế ghi thu, ghi chi', null, 'nghieng'); dong('', '- Giải ngân theo cơ chế tài chính trong nước', null, 'nghieng'); };
  const tongM = ls => ls.length ? ls.reduce((a, [, x]) => cong(a, x.v), z()) : null;
  const duAn = x => [...x.da.values()].sort((a, b) => a.ma.localeCompare(b.ma)).forEach(p => dong('', p.ten, p.v, 'thuong', [...p.chuong].sort().join(', '), p.ma));
  dong('', 'TỔNG SỐ', g.tong, 'dam'); bon(g.tong);
  g.nganh.forEach(([k, x], i) => dong(i + 1, k, x.v, 'dam'));
  dong('A', 'Vốn ngân sách nhà nước theo ngành, lĩnh vực', tongM(g.A), 'dam'); bon(tongM(g.A));
  g.A.forEach(([k, x], i) => { dong(i + 1, k, x.v, 'dam'); duAn(x); });
  dong('B', 'Vốn Chương trình mục tiêu quốc gia', tongM(g.B), 'dam'); bon(tongM(g.B));
  g.B.forEach(([, x], i) => { dong(i + 1, x.ten, x.v, 'dam'); duAn(x); });
  dong('C', 'Kế hoạch vốn chưa phân bổ hủy bỏ (nếu có)', null, 'dam');
  dong(1, 'Kế hoạch vốn đầu tư theo ngành, lĩnh vực chưa phân bổ (nếu có):', null, 'thuong'); dong(2, 'Vốn Chương trình mục tiêu Quốc gia chưa phân bổ (nếu có):', null, 'thuong');
  dong('D', 'Vốn ngân sách trung ương bổ sung ngoài kế hoạch được giao (nếu có)', tongM(g.D), 'dam');
  g.D.forEach(([k, x], i) => { dong(i + 1, k, x.v, 'dam'); duAn(x); });
  return out;
}
// Tiêu đề bảng 5 dòng (theo mẫu): [ô, nội dung, gộp đến]
export const HD = [
  ['A1', 'Số TT', 'A5'], ['B1', 'Nội dung', 'B5'], ['C1', 'Mã chương của đơn vị', 'C5'], ['D1', 'Mã dự án', 'D5'],
  ['E1', 'Luỹ kế vốn đã giải ngân từ khởi công đến hết năm ngân sách trước năm quyết toán', 'F3'], ['E4', 'Tổng số', 'E5'], ['F4', 'Trong đó: vốn tạm ứng theo chế độ chưa thu hồi', 'F5'],
  ['G1', 'Số vốn tạm ứng theo chế độ chưa thu hồi của các năm trước nộp điều chỉnh giảm trong năm quyết toán', 'G5'],
  ['H1', 'Thanh toán khối lượng hoàn thành trong năm quyết toán phần vốn tạm ứng theo chế độ chưa thu hồi từ khởi công đến hết năm ngân sách trước năm quyết toán', 'H5'],
  ['I1', 'Kế hoạch và giải ngân vốn kế hoạch các năm trước được kéo dài thời gian thực hiện và giải ngân sang năm quyết toán', 'N2'], ['I3', 'Vốn kế hoạch được kéo dài', 'I5'], ['J3', 'Giải ngân', 'L3'],
  ['J4', 'Tổng số', 'J5'], ['K4', 'Thanh toán khối lượng hoàn thành', 'K5'], ['L4', 'Vốn tạm ứng', 'L5'],
  ['M3', 'Vốn kế hoạch tiếp tục được phép kéo dài thời gian thực hiện và giải ngân sang năm sau năm quyết toán (nếu có)', 'M5'], ['N3', 'Số vốn còn lại chưa giải ngân hủy bỏ (nếu có)', 'N5'],
  ['O1', 'Kế hoạch và giải ngân vốn kế hoạch năm quyết toán', 'T2'], ['O3', 'Vốn kế hoạch năm quyết toán', 'O5'], ['P3', 'Giải ngân', 'R3'], ['P4', 'Tổng số', 'P5'], ['Q4', 'Thanh toán khối lượng hoàn thành', 'Q5'], ['R4', 'Vốn tạm ứng', 'R5'],
  ['S3', 'Vốn kế hoạch được phép kéo dài thời gian thực hiện và giải ngân sang năm sau năm quyết toán (nếu có)', 'S5'], ['T3', 'Số vốn còn lại chưa phân bổ, chưa giải ngân hủy bỏ (nếu có)', 'T5'],
  ['U1', 'Số vốn nộp điều chỉnh giảm hoàn trả NSNN trong năm quyết toán do thực hiện kết luận của cơ quan thanh tra, KTNN… (không bao gồm số vốn đã nộp giảm trừ tại cột 8)', 'U5'],
  ['V1', 'Tổng số vốn đã thanh toán khối lượng hoàn thành được quyết toán trong năm', 'V5'], ['W1', 'Luỹ kế vốn tạm ứng theo chế độ chưa thu hồi đến hết năm quyết toán chuyển sang các năm sau', 'W5'],
  ['X1', 'Lũy kế số vốn đã giải ngân từ khởi công đến hết năm quyết toán', 'X5'],
];
export const SO_TT = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10=11+12', '11', '12', '13', '14=9-10-13', '15', '16=17+18', '17', '18', '19', '20=15-16-19', '21', '22=8+11+17', '23=6-7-8+12+18', '24=5-7+10+16-21'];

// =====================================================================
//  MẪU SỐ 01/QTNĐ (Thông tư 91/2025/TT-BTC): báo cáo quyết toán của chủ đầu tư – giữ bố cục của TT85:
//  A. dự án thuộc kế hoạch năm (I ngành, II CTMT QG, III lệnh chi, IV chưa phân bổ, V NSTW bổ sung ngoài KH); A.2 dự án không ghi KH còn dư tạm ứng.
// =====================================================================
export function nhomMau01(ds, dm) {
  const nganhDa = new Map(); ds.forEach(d => { if (d.nganh && !nganhDa.has(d.ma)) nganhDa.set(d.ma, d.nganh); });
  const moi = () => ({ I: new Map(), II: new Map(), V: new Map() }), A = moi(), A2 = moi(), NG = new Map(), tong = z();
  const them = (m, k, ten, d) => {
    let g = m.get(k); if (!g) { g = { ten, v: z(), da: new Map() }; m.set(k, g); } cong(g.v, d.v);
    let p = g.da.get(d.ma); if (!p) { p = { ma: d.ma, ten: (dm[d.ma] && dm[d.ma].ten) || d.ten, kb: new Set(), tmdt: 0, v: z() }; g.da.set(d.ma, p); }
    cong(p.v, d.v); if (d.kb) p.kb.add(d.kb); p.tmdt = Math.max(p.tmdt, d.tmdt || 0);   // TMĐT không cộng dồn giữa các dòng nguồn của cùng dự án
  };
  ds.forEach(d => {
    const ng = d.nganh || nganhDa.get(d.ma) || CHUA_NGANH, kNg = ng.ma ? ng.ma + ' - ' + ng.ten : ng.ten, b = dm[d.ma] || {}, K = d.kh === 'B' ? A2 : A;
    cong(tong, d.v); them(NG, kNg, kNg, d);
    const ct = String(b.ct || '').split('+').map(s => s.trim()).filter(Boolean);
    if (ct.length) them(K.II, ct.join('+'), ct.map(c => CTMT_TEN[c] || c).join('; '), d);
    else if (K === A && /trung ương/i.test(d.nguonLon) && /bổ sung ngoài kế hoạch/i.test(d.nguon)) them(K.V, kNg, kNg, d);
    else them(K.I, kNg, kNg, d);
  });
  const sx = m => [...m.entries()].sort((a, b) => (a[0] === CHUA_NGANH.ten) - (b[0] === CHUA_NGANH.ten) || a[0].localeCompare(b[0], 'vi'));
  const ra = K => ({ I: sx(K.I), II: sx(K.II), V: sx(K.V) });
  return { tong, A: ra(A), A2: ra(A2), nganh: sx(NG) };
}
// Dòng của Mẫu 01: { stt, nd, c (địa điểm mở TK), d (mã DA), e (TMĐT), v (20 số: cột 6..25) | null, k }; du = ghi đủ 4 dòng vốn trong nước / nước ngoài
export function dongMau01(g, nam, du = true) {
  const out = [], dong = (stt, nd, v, k, c = '', d = '', e = null) => out.push({ stt, nd, c, d, e, v: v ? cot24(v) : null, k });
  const bon = (v, dai, luon) => { if (!du && !luon) return; dong('', 'Vốn trong nước', v || null, 'nghieng'); dong('', 'Vốn nước ngoài, trong đó:', null, 'nghieng'); dong('', dai ? '- Vốn nước ngoài giải ngân theo cơ chế ghi thu, ghi chi' : '- Theo cơ chế ghi thu, ghi chi', null, 'nghieng'); dong('', dai ? '- Vốn nước ngoài giải ngân theo cơ chế tài chính trong nước' : '- Theo cơ chế tài chính trong nước', null, 'nghieng'); };
  const tongM = ls => ls.length ? ls.reduce((a, [, x]) => cong(a, x.v), z()) : null;
  const duAn = x => [...x.da.values()].sort((a, b) => a.ma.localeCompare(b.ma)).forEach(p => { dong('', p.ten, p.v, 'thuong', [...p.kb].sort().join(', '), p.ma, p.tmdt || null); bon(p.v, true); });
  const nhomNg = ls => ls.forEach(([k, x], i) => { dong(i + 1, k, x.v, 'dam'); bon(x.v, true); duAn(x); });
  const nhomCt = ls => ls.forEach(([, x], i) => { dong(i + 1, x.ten, x.v, 'dam'); duAn(x); });
  dong('', 'TỔNG SỐ', g.tong, 'dam'); bon(g.tong, false, true);
  g.nganh.forEach(([k, x], i) => dong(i + 1, k, x.v, 'dam'));
  const tA = [g.A.I, g.A.II, g.A.V].map(tongM).filter(Boolean).reduce((a, v) => cong(a, v), z());
  dong('A', `Các dự án thuộc kế hoạch năm ${nam}:`, tA, 'dam');
  dong('I', 'Vốn đầu tư theo ngành, lĩnh vực:', tongM(g.A.I), 'dam'); nhomNg(g.A.I);
  dong('II', 'Vốn Chương trình mục tiêu Quốc gia', tongM(g.A.II), 'dam'); bon(tongM(g.A.II), true); nhomCt(g.A.II);
  dong('III', 'Vốn cấp bằng lệnh chi tiền (nếu có):', null, 'dam');
  dong('IV', 'Kế hoạch vốn chưa phân bổ hủy bỏ (nếu có)', null, 'dam');
  dong(1, 'Kế hoạch vốn đầu tư theo ngành, lĩnh vực chưa phân bổ (nếu có):', null, 'thuong'); dong(2, 'Vốn Chương trình mục tiêu Quốc gia chưa phân bổ (nếu có):', null, 'thuong');
  dong('V', 'Vốn ngân sách trung ương bổ sung ngoài kế hoạch được giao (nếu có)', tongM(g.A.V), 'dam'); g.A.V.forEach(([k, x], i) => { dong(i + 1, k, x.v, 'dam'); duAn(x); });
  const tA2 = [g.A2.I, g.A2.II].map(tongM).filter(Boolean).reduce((a, v) => cong(a, v), z());
  dong('A.2', `Các dự án không được ghi kế hoạch năm ${nam} còn dư vốn tạm ứng chưa thu hồi từ các năm trước chuyển sang năm ${nam}:`, tA2, 'dam');
  dong('I', 'Vốn đầu tư theo ngành, lĩnh vực:', tongM(g.A2.I), 'dam'); nhomNg(g.A2.I);
  dong('II', 'Vốn Chương trình mục tiêu Quốc gia', tongM(g.A2.II), 'dam'); bon(tongM(g.A2.II), true); nhomCt(g.A2.II);
  return out;
}
// Tiêu đề Mẫu 01: giống Mẫu 03 nhưng cột C là "Địa điểm mở tài khoản", thêm cột E "Tổng mức đầu tư", các cột sau dịch sang phải 1 cột
const dich = ref => (ref[0] >= 'E' ? String.fromCharCode(ref.charCodeAt(0) + 1) : ref[0]) + ref.slice(1);
export const HD01 = [['A1', 'Số TT', 'A5'], ['B1', 'Nội dung', 'B5'], ['C1', 'Địa điểm mở tài khoản', 'C5'], ['D1', 'Mã dự án đầu tư', 'D5'], ['E1', 'Tổng mức đầu tư', 'E5']]
  .concat(HD.filter(([a]) => a[0] >= 'E').map(([a, t, b]) => [dich(a), t, dich(b)]));
export const SO_TT01 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11=12+13', '12', '13', '14', '15=10-11-14', '16', '17=18+19', '18', '19', '20', '21=16-17-20', '22', '23=9+12+18', '24=7-8-9+13+19', '25=6-8+11+17-22'];
