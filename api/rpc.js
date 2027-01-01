'use strict';
// Một điểm vào duy nhất: POST /api/rpc  { fn: "tenHam", args: [...] }  ->  { ok:true, data } | { ok:false, error }
const L = require('../lib/logic');
const X = require('../lib/export');
const D = require('../lib/doichieu');
const M = require('../lib/danhmuc');
const K = require('../lib/kpi');
const BCN = require('../lib/bcn');
const FN = {
  dsTaiKhoan: L.dsTaiKhoan, doiMa: L.doiMa, dangNhap: L.dangNhap, layDuLieu: L.layDuLieu, luu: L.luu, trangThai: L.trangThai, datHan: L.datHan, guiBaoCao: L.guiBaoCao,
  thuHoi: L.thuHoi, deNghiSua: L.deNghiSua, tiepNhan: L.tiepNhan, chuyenTra: L.chuyenTra, nopTongHop: L.nopTongHop, tongHop: L.tongHop,
  lamTron: L.lamTron, chotKy: L.chotKy, luuNguoiKy: L.luuNguoiKy, xuatBieu: X.xuatBieu, xuatTong: X.xuatTong, xuatThongKe: X.xuatThongKe,
  duyet: L.duyet, tinhTrang: require('../lib/tinhtrang').tinh, xuatTinhTrang: X.xuatTinhTrang, nhapThbc: require('../lib/thbc').nhap, xoaThbc: require('../lib/thbc').xoa, canhBaoThbc: require('../lib/thbc').canhBao, bieuTong: require('../lib/bieutong').bieuTong, xuatBieuTong: X.xuatBieuTong, doiChieu: D.doiChieu, nhapKbnn: D.nhapKbnn, xoaKbnn: D.xoaKbnn,
  kpiTuFile: (t, n, b, c, p, x, ch) => X.xuatTt85(t, n, b, c, p, x, ch, '37'), kpiTuFileXem: (t, n, b, c, p, ch) => X.xuatTt85(t, n, b, c, p, true, ch, '37'), kpiTt85: X.xuatTt85, kpiTt85Xem: (t, n, b, c, p, ch, b37) => X.xuatTt85(t, n, b, c, p, true, ch, undefined, b37), kpiTt85Kiem: X.kiemTt85Rpc, bcnDs: BCN.ds, bcnChuaXuat: X.xuatBcnChua, kpiT37Luu: X.t37KemLuu, kpiDsDaXuat: X.xuatDsDa, bcnTraPhong: BCN.traPhong, bcnSoThbc: BCN.soThbc, bcnLuuTh: BCN.luuTh, bcnSsXuat: X.xuatBcnSs, bcnDong: BCN.dongKy, bcnSoSanh: BCN.soSanh, bcnHen: BCN.henGio, bcnMoKy: BCN.moKy, bcnT37: BCN.themT37, bcnTao: BCN.tao, bcnXoa: BCN.xoa, bcnLay: BCN.lay, bcnLuu: BCN.luu, bcnGui: BCN.gui, bcnXn: BCN.xacNhan, bcnTraLai: BCN.traLai, bcnMoLai: BCN.moLai, bcnXuat: X.xuatBcn, bcnBang: X.bcnBang, kpiTt85Ganhat: X.tt85GanNhat, kpiTt85Tai: X.tt85Tai, kpiTuFileKiem: X.kiemTuFileRpc, kpiDs: K.dsKy, kpiLay: K.lay, kpiTai: K.taiThbc, kpiTaoTam: K.taoTuBc1953, kpiLuu: K.luuDc, kpiXacNhan: K.xacNhan, kpiLamMoi: K.lamMoiTheoDm, kpiGui: K.guiDuyet, kpiGuiThbc: K.guiThbc, kpiPheDuyet: K.pheDuyet, kpiTraLai: K.traLai, kpiMoLai: K.moLai, kpiChot: K.chotMoc, kpiDatHan: K.datHan, kpiXoa: K.xoaMoc, xuatKpi: X.xuatKpi, kpiXuatDc: X.xuatKpiDc, bangKemXem: X.bangKemXem, bangKemXuat: X.bangKemXuat, bangKemSua: X.bangKemSua, bangKemSuaXoa: X.bangKemSuaXoa, kpiSua: X.kpiSua, kpiSuaXoa: X.kpiSuaXoa, xuatCongVan: X.xuatCongVan, kpiVbLay: K.vbLay, kpiVbLuu: K.vbLuu, kpiVbTayLuu: K.vbTayLuu, kpiVbTayLam: K.vbTayLam, kpiVbTayXuat: K.vbTayXuat,
  dmTenSuaDs: M.dmTenSuaDs, dmTenDxGiu: M.dmTenDxGiu, dmPhienBan: M.dmPhienBan, dmTtHangLoat: M.dmTtHangLoat, dmLonCua: M.dmLonCua, dmTenSuaXuat: M.dmTenSuaXuat, thongBaoCho: M.thongBaoCho, pushKhoa: M.pushKhoa, hienDien: M.hienDien, tdLay: M.tdLay, adTdGhi: M.adTdGhi, pushThu: M.pushThu, pushDangKy: M.pushDangKy, pushHuy: M.pushHuy, cdtXaDs: M.cdtXaDs, cdtTtNhanh: M.cdtTtNhanh, cdtDxDuyetHet: M.cdtDxDuyetHet, pgdThieuDs: M.pgdThieuDs, pgdThieuGan: M.pgdThieuGan, btGhiChu: require('../lib/bieutong').btGhiChu, cvLay: require('../lib/cv1953').cvLay, cvLuu: require('../lib/cv1953').cvLuu, cvXuat: require('../lib/cv1953').cvXuat, cvLuuTay: require('../lib/cv1953').cvLuuTay, cvLamLai: require('../lib/cv1953').cvLamLai, cvXuatTay: require('../lib/cv1953').cvXuatTay, adDs: M.adDs, adDatMa: M.adDatMa, adNoiDung: M.adNoiDung, adTbGhi: M.adTbGhi, adLhGhi: M.adLhGhi, dmXuatDeXuat: M.dmXuatDeXuat, dmDongBo: M.dmDongBo, dmCtmtDongBo: M.dmCtmtDongBo, dmCtmtTra: M.dmCtmtTra, dmCtmtLuu: M.dmCtmtLuu, dmupTai: require('../lib/dmup').tai, t85Tai: require('../lib/dmup').taiT85, t85Tin: require('../lib/dmup').t85Tin, dmupDs: require('../lib/dmup').ds, dmupQuyet: require('../lib/dmup').quyet, dmupKhoiPhuc: require('../lib/dmup').khoiPhuc, dmTenFile: M.dmTenFile, dmTenCoSan: M.dmTenCoSan, dmTuyChon: M.dmTuyChon, dmDs: M.dmDs, dmSua: M.dmSua, dmThem: M.dmThem, dmHangLoat: M.dmHangLoat, dmCanHT: M.dmCanHT, dmCanhBao: M.dmCanhBao, dmDeXuat: M.dmDeXuat, dmDxDs: M.dmDxDs, dmDxDuyet: M.dmDxDuyet, cdtDs: M.cdtDs, cdtLuu: M.cdtLuu, cdtXoa: M.cdtXoa, cdtXuat: M.cdtXuat, cdtDeXuat: M.cdtDeXuat, dmTenDeXuat: M.dmTenDeXuat, dmCbcqLuu: M.dmCbcqLuu, cbqDs: M.cbqDs, cbqLuu: M.cbqLuu, cbqXoa: M.cbqXoa, dmTtBoQua: M.dmTtBoQua, lhLay: M.lhLay, gyGui: M.gyGui, gyDs: M.gyDs, gyTraLoi: M.gyTraLoi, lhGhi: M.lhGhi, dmTienDo: M.dmTienDo, tbLay: M.tbLay, tbGhi: M.tbGhi, dmHtLuu: M.dmHtLuu, dmHtDs: M.dmHtDs, dmHtXacNhan: M.dmHtXacNhan, dmHtXuat: M.dmHtXuat, dmTenDxDs: M.dmTenDxDs, dmTenBang: M.dmTenBang, dmTenBangXuat: M.dmTenBangXuat, dmTenDxDuyet: M.dmTenDxDuyet, cdtDxDs: M.cdtDxDs, cdtDxSua: M.cdtDxSua, cdtDxXoa: M.cdtDxXoa, cdtDxAn: M.cdtDxAn, cdtDxDuyet: M.cdtDxDuyet, dmXuat: M.dmXuat, tt37Xem: require('../lib/tt37').xem, tt37Ghi: require('../lib/tt37').ghi, thbcTuBcn: require('../lib/tt37').thbcTuBcn, tt37SoSanh: require('../lib/tt37').soSanh, tt37BaoCao: require('../lib/tt37bc').baoCao, tt37Ds: require('../lib/tt37').ds, tt37Xoa: require('../lib/tt37').xoa, tt37TaiXuong: require('../lib/tt37').taiXuong, dcDanhMucTra: M.dmTraCong,
};
// Tải file lớn: trình duyệt chia base64 thành nhiều phần (mỗi phần < 3 MB) gửi qua upChunk; các hàm khác nhận chuỗi "up:<id>:<số phần>" thay cho base64 và máy chủ ghép lại
const upKey = (id, n) => 'up:' + id + ':' + n;
FN.upChunk = async (token, id, n, data) => {
  await L.quyen(token); id = String(id || '').replace(/[^\w]/g, '').substring(0, 20); n = Number(n) | 0;
  if (!id || n < 0 || n > 20 || typeof data !== 'string' || data.length > 3.2e6) throw new Error('Dữ liệu tải lên không hợp lệ.');
  const db = L._.db();
  if (n === 0) await db.q("DELETE FROM kv WHERE k LIKE 'up:%' AND k < $1", ['up:T' + (Date.now() - 36e5).toString(36)]);
  await db.q('INSERT INTO kv (k,v) VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=excluded.v', [upKey(id, n), data]);
  return true;
};
async function ghepUp(args) {
  const out = [];
  for (const a of args) {
    const m = typeof a === 'string' && a.length < 60 && /^up:(\w+):(\d+)$/.exec(a);
    if (!m) { out.push(a); continue; }
    let s = '';
    for (let i = 0; i < Number(m[2]); i++) { const r = await L._.db().q('SELECT v FROM kv WHERE k=$1', [upKey(m[1], i)]); if (!r.length) throw new Error('Thiếu dữ liệu file tải lên, hãy chọn lại file.'); s += r[0].v; }
    out.push(s);
  }
  return out;
}
async function xuLy(body) {
  const fn = body && body.fn;
  if (!fn || !Object.prototype.hasOwnProperty.call(FN, fn)) return { ok: false, error: 'Chức năng không hợp lệ.' };
  try { await L.init(); const data = await FN[fn].apply(null, await ghepUp(Array.isArray(body.args) ? body.args : [])); await M.pushSauGhi(fn, body.args, data); return { ok: true, data }; }
  catch (e) {
    if (!e.user) console.error('[rpc]', fn, e);
    return { ok: false, error: e.user ? e.message : 'Lỗi máy chủ, vui lòng thử lại. (' + String(e.message).substring(0, 120) + ')' };
  }
}
// Tra cứu công khai (không đăng nhập) của ứng dụng Đối chiếu: giới hạn 10 lượt / phút cho mỗi địa chỉ truy cập
const _luot = new Map();
function quaLuot(req, fn) {
  if (fn !== 'dcDanhMucTra') return false;
  const ip = String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
  const now = Date.now(), ds = (_luot.get(ip) || []).filter((t) => now - t < 60000);
  if (_luot.size > 5000) _luot.clear();
  if (ds.length >= 10) { _luot.set(ip, ds); return true; }
  ds.push(now); _luot.set(ip, ds); return false;
}
// Ứng dụng Đối chiếu (tên miền riêng) gọi sang bcdttq để tra Danh mục: cho phép gọi chéo tên miền, chỉ với chức năng tra cứu công khai
const NGUON_CHEO = new Set(['https://ungdungdoichieukv8.vercel.app']);
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const nguon = req.headers && req.headers.origin, cheo = nguon && NGUON_CHEO.has(nguon);
  if (cheo) { res.setHeader('Access-Control-Allow-Origin', nguon); res.setHeader('Vary', 'Origin'); }
  if (req.method === 'OPTIONS') {
    if (cheo) { res.setHeader('Access-Control-Allow-Methods', 'POST'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Max-Age', '86400'); }
    res.statusCode = 204; return res.end();
  }
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ ok: false, error: 'Chỉ nhận POST.' })); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (cheo && !(body && body.fn === 'dcDanhMucTra')) { res.statusCode = 200; res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.end(JSON.stringify({ ok: false, error: 'Chức năng không hợp lệ.' })); }
  const r = quaLuot(req, body && body.fn) ? { ok: false, error: 'Tra cứu quá nhiều lần trong 1 phút. Vui lòng đợi một chút rồi bấm "Kiểm tra lại".' } : await xuLy(body);
  res.statusCode = 200; res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(r));
};
module.exports.xuLy = xuLy;
