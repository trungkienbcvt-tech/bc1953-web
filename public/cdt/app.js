/* Chủ đầu tư báo cáo giải ngân – giao diện (gọi POST /api/cdt) */
(function () {
  'use strict';
  var S = { token: null, me: null, ky: '', kyDs: [], view: '', cdt: '', bc: null, bieu: '', ed: {}, tq: null, loc: 'cho', tim: '', th: null, thBieu: '' };
  var VAI = [['CDT', '🏗️', 'Chủ đầu tư'], ['KB', '🏛️', 'Kho bạc'], ['STC', '📊', 'Sở Tài chính'], ['QT', '⚙️', 'Quản trị']];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var luuLS = function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  var docLS = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };

  function api(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    return fetch('/api/cdt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn: fn, args: args }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.ok) { if (/hết hạn|không còn hiệu lực/.test(r.error || '')) { thoat(true); } throw new Error(r.error || 'Lỗi'); }
        return r.data;
      });
  }
  function bao(msg, loi) {
    var t = document.createElement('div'); t.className = 'toast' + (loi ? ' loi' : ''); t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, loi ? 6500 : 3200);
  }
  var baoLoi = function (e) { bao(e.message || String(e), true); };
  function fmt(n, bo0) {
    if (n === '' || n == null || isNaN(n)) return '';
    n = Math.round(Number(n) * 100) / 100; if (bo0 && Math.abs(n) < 0.005) return '';
    return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  }
  function docSo(s) {
    s = String(s == null ? '' : s).trim().replace(/\s/g, ''); if (s === '') return '';
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
  }
  var tl = function (a, b) { return b ? Math.round(a / b * 10000) / 100 : null; };
  var fmtTl = function (v) { return v == null ? '' : fmt(v) + '%'; };
  function ngay(ms) { if (!ms) return ''; var d = new Date(Number(ms)), p = function (x) { return ('0' + x).slice(-2); }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  var hanTxt = function (h) { var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(h || ''); return m ? m[4] + ' ' + m[3] + '/' + m[2] : h; };
  var rutPgd = function (p) { return String(p || '').replace('Phòng giao dịch', 'PGD').replace('Phòng Nghiệp vụ 2', 'Phòng NV2'); };
  var ttLop = function (t) { return { 'Chưa gửi': 't-chua', 'Đã gửi': 't-gui', 'Bị trả lại': 't-tra', 'Hoàn thành': 't-xong' }[t] || 't-chua'; };
  var ttHien = function (t) { return t === 'Đã gửi' ? 'Chờ xác nhận' : t; };
  function hop(tieuDe, noiDung, nutOk, cb) {   // hộp thoại có ô lý do
    var n = document.createElement('div'); n.className = 'nen-mo';
    n.innerHTML = '<div class="hop"><h3>' + esc(tieuDe) + '</h3><div class="ghi">' + noiDung + '</div><textarea id="hopLd" placeholder="Ghi lý do…"></textarea><div class="loi" id="hopLoi"></div><div class="nut"><button class="btn" data-x>Hủy</button><button class="btn c" data-ok>' + esc(nutOk) + '</button></div></div>';
    document.body.appendChild(n); $('#hopLd', n).focus();
    n.addEventListener('click', function (e) {
      if (e.target === n || e.target.hasAttribute('data-x')) n.remove();
      if (e.target.hasAttribute('data-ok')) { var v = $('#hopLd', n).value.trim(); if (!v) { $('#hopLoi', n).textContent = 'Vui lòng ghi lý do.'; return; } n.remove(); cb(v); }
    });
  }
  function taiFile(b64, ten) {
    var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    var u = URL.createObjectURL(new Blob([a], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), l = document.createElement('a');
    l.href = u; l.download = ten; document.body.appendChild(l); l.click(); setTimeout(function () { URL.revokeObjectURL(u); l.remove(); }, 1000);
  }

  /* =============== ĐĂNG NHẬP =============== */
  var TK = null, VAI_CHON = docLS('cdt_vai') || 'CDT';
  function manDangNhap() {
    document.title = 'Đăng nhập – Chủ đầu tư báo cáo giải ngân';
    $('#app').innerHTML = '<div class="dn"><div class="dn-the"><div class="dn-dau">' + huy(56) +
      '<div class="org">KHO BẠC NHÀ NƯỚC · KHU VỰC VIII</div><h1>Chủ đầu tư báo cáo giải ngân<br>vốn đầu tư công</h1><div class="sub">Địa bàn Tuyên Quang · CĐT nhập – Kho bạc xác nhận giải ngân – Sở Tài chính xác nhận kế hoạch vốn</div></div>' +
      '<div class="dn-than"><div class="vai">' + VAI.map(function (v) { return '<button data-v="' + v[0] + '"' + (v[0] === VAI_CHON ? ' class="on"' : '') + '><b>' + v[1] + '</b>' + v[2] + '</button>'; }).join('') + '</div>' +
      '<label class="o" for="dnTen">Tài khoản</label><div id="dnO"></div>' +
      '<label class="o" for="dnMa">Mã đăng nhập</label><input id="dnMa" class="inp" type="password" autocomplete="current-password">' +
      '<label class="nho"><input type="checkbox" id="dnNho" checked> Ghi nhớ đăng nhập trên máy này (30 ngày)</label>' +
      '<button class="btn c to" id="dnVao">Đăng nhập</button><div class="loi" id="dnLoi"></div>' +
      '<div class="ghi" style="margin-top:6px">Mã đăng nhập do Phòng Nghiệp vụ 2 – KBNN khu vực VIII cấp. Quên mã: liên hệ Phòng Nghiệp vụ 2.</div></div></div></div>';
    $$('.vai button').forEach(function (b) { b.onclick = function () { VAI_CHON = b.getAttribute('data-v'); luuLS('cdt_vai', VAI_CHON); $$('.vai button').forEach(function (x) { x.classList.toggle('on', x === b); }); oTen(); }; });
    $('#dnVao').onclick = vao; $('#dnMa').onkeydown = function (e) { if (e.key === 'Enter') vao(); };
    var ve = function () { oTen(); };
    if (TK) ve(); else api('dsTaiKhoan').then(function (d) { TK = d; ve(); }).catch(function (e) { $('#dnLoi').textContent = e.message; });
  }
  function oTen() {
    var ds = (TK || []).filter(function (a) { return a.loai === VAI_CHON; }), cu = docLS('cdt_ten') || '';
    if (VAI_CHON === 'CDT') {
      $('#dnO').innerHTML = '<input id="dnTen" class="inp" list="dnDs" placeholder="Gõ để tìm tên chủ đầu tư / UBND xã, phường…" autocomplete="off"><datalist id="dnDs">' + ds.map(function (a) { return '<option value="' + esc(a.ten) + '">' + esc(a.khoi) + '</option>'; }).join('') + '</datalist>';
      if (ds.some(function (a) { return a.ten === cu; })) $('#dnTen').value = cu;
    } else {
      $('#dnO').innerHTML = '<select id="dnTen" class="inp">' + ds.map(function (a) { return '<option' + (a.ten === cu ? ' selected' : '') + '>' + esc(a.ten) + '</option>'; }).join('') + '</select>';
    }
  }
  function vao() {
    var ten = $('#dnTen').value.trim(), ma = $('#dnMa').value, nho = $('#dnNho').checked;
    if (!ten) { $('#dnLoi').textContent = 'Chọn tài khoản.'; return; }
    $('#dnVao').disabled = true; $('#dnLoi').textContent = '';
    api('dangNhap', ten, ma, nho).then(function (d) { luuLS('cdt_ten', ten); batDau(d); })
      .catch(function (e) { $('#dnLoi').textContent = e.message; $('#dnVao').disabled = false; });
  }
  function thoat(hetHan) {
    if (S.token && !hetHan) api('dangXuat', S.token).catch(function () {});
    S.token = null; S.me = null; luuLS('cdt_token', null); manDangNhap();
  }
  function huy(w) {
    return '<svg viewBox="0 0 96 96" width="' + w + '" height="' + w + '"><defs><linearGradient id="kbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6d77a"/><stop offset="1" stop-color="#c99a2e"/></linearGradient></defs><circle cx="48" cy="48" r="45" fill="#0f3d6e" stroke="url(#kbg)" stroke-width="3"/><path d="M22 40 L48 24 L74 40 Z" fill="url(#kbg)"/><rect x="24" y="41" width="48" height="4" rx="1" fill="url(#kbg)"/><g fill="url(#kbg)"><rect x="28" y="47" width="5" height="18" rx="1"/><rect x="38" y="47" width="5" height="18" rx="1"/><rect x="53" y="47" width="5" height="18" rx="1"/><rect x="63" y="47" width="5" height="18" rx="1"/></g><rect x="22" y="66" width="52" height="5" rx="1" fill="url(#kbg)"/></svg>';
  }

  /* =============== KHUNG CHÍNH =============== */
  function batDau(d) {
    S.token = d.token || S.token; S.me = d; S.ky = d.ky; luuLS('cdt_token', S.token);
    api('dsKy', S.token).then(function (k) { S.kyDs = k; khung(); if (d.phaiDoi) { bao('Tài khoản đang dùng mã mặc định – vui lòng đổi mã.', true); doiMa(); } }).catch(baoLoi);
  }
  function menuDs() {
    var l = S.me.loai;
    if (l === 'CDT') return [['bc', '📝 Báo cáo của đơn vị']];
    var m = [['ds', l === 'QT' ? '📋 Tình hình báo cáo' : '📋 Danh sách chủ đầu tư']];
    if (l !== 'CDT') m.push(['th', '📑 Biểu tổng hợp']);
    if (l === 'QT') m.push(['ky', '🗓️ Kỳ & hạn nộp'], ['tk', '🔑 Tài khoản'], ['nk', '🕘 Nhật ký']);
    return m;
  }
  function khung() {
    document.title = 'Chủ đầu tư báo cáo giải ngân – KBNN khu vực VIII';
    $('#app').innerHTML = '<div class="dau"><div class="lg">' + huy(34) + '<div><small>KBNN KHU VỰC VIII · TUYÊN QUANG</small><b>Chủ đầu tư báo cáo giải ngân</b></div></div><div class="gian"></div>' +
      '<label style="font-size:12.5px">Kỳ <select id="chonKy">' + S.kyDs.map(function (k) { return '<option value="' + k.ky + '"' + (k.ky === S.ky ? ' selected' : '') + '>Tháng ' + k.nhan + (k.hienTai ? ' (hiện tại)' : '') + '</option>'; }).join('') + '</select></label>' +
      '<div class="toi"><b>' + esc(S.me.ten) + '</b>' + esc(S.me.loaiTen) + (S.me.hoten ? ' · ' + esc(S.me.hoten) : '') + '</div>' +
      '<button class="btn" id="nutMa" title="Đổi mã đăng nhập, họ tên người lập">👤</button><button class="btn" id="nutThoat">Thoát</button></div>' +
      '<div class="menu" id="menu"></div><div class="trang" id="trang"></div>';
    $('#chonKy').onchange = function () { if (!boQua()) { this.value = S.ky; return; } S.ky = this.value; S.ed = {}; moView(S.view, S.cdt); };
    $('#nutThoat').onclick = function () { if (boQua()) thoat(); };
    $('#nutMa').onclick = doiMa;
    var m = menuDs(); $('#menu').innerHTML = m.map(function (x) { return '<button data-m="' + x[0] + '">' + x[1] + '</button>'; }).join('');
    $$('#menu button').forEach(function (b) { b.onclick = function () { if (boQua()) moView(b.getAttribute('data-m')); }; });
    moView(m[0][0]);
  }
  function boQua() { return !Object.keys(S.ed).length || confirm('Có số liệu chưa lưu. Bỏ qua các thay đổi?') ? (S.ed = {}, true) : false; }
  window.addEventListener('beforeunload', function (e) { if (Object.keys(S.ed).length) { e.preventDefault(); e.returnValue = ''; } });
  function moView(v, cdt) {
    S.view = v; S.cdt = cdt || (S.me.loai === 'CDT' ? S.me.ten : '');
    $$('#menu button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-m') === v || (v === 'bc' && b.getAttribute('data-m') === 'ds')); });
    var t = $('#trang'); t.innerHTML = '<div class="the ghi">Đang tải…</div>';
    if (v === 'bc') return taiBc();
    if (v === 'ds') return taiDs();
    if (v === 'th') return taiTh();
    if (v === 'ky') return taiKy();
    if (v === 'tk') return taiTk();
    if (v === 'nk') return taiNk();
  }
  function doiMa() {
    var n = document.createElement('div'); n.className = 'nen-mo';
    n.innerHTML = '<div class="hop"><h3>Tài khoản ' + esc(S.me.ten) + '</h3><label class="o">Họ tên người lập / xác nhận (hiện trên nhật ký)</label><input class="inp" id="hHt" value="' + esc(S.me.hoten) + '"><div class="nut" style="justify-content:flex-start"><button class="btn" id="hLuuHt">Lưu họ tên</button></div>' +
      '<hr style="border:0;border-top:1px solid #e5e9f0;margin:14px 0"><label class="o">Mã hiện tại</label><input class="inp" type="password" id="hCu"><label class="o">Mã mới (≥ 6 ký tự)</label><input class="inp" type="password" id="hMoi"><div class="loi" id="hLoi"></div><div class="nut"><button class="btn" data-x>Đóng</button><button class="btn c" id="hDoi">Đổi mã</button></div></div>';
    document.body.appendChild(n);
    n.addEventListener('click', function (e) { if (e.target === n || e.target.hasAttribute('data-x')) n.remove(); });
    $('#hLuuHt', n).onclick = function () { var v = $('#hHt', n).value; api('luuHoTen', S.token, v).then(function () { S.me.hoten = v.trim(); bao('Đã lưu họ tên.'); khungToi(); }).catch(baoLoi); };
    $('#hDoi', n).onclick = function () { api('doiMa', S.token, $('#hCu', n).value, $('#hMoi', n).value).then(function () { S.me.phaiDoi = false; n.remove(); bao('Đã đổi mã đăng nhập.'); }).catch(function (e) { $('#hLoi', n).textContent = e.message; }); };
  }
  function khungToi() { var t = $('.dau .toi'); if (t) t.innerHTML = '<b>' + esc(S.me.ten) + '</b>' + esc(S.me.loaiTen) + (S.me.hoten ? ' · ' + esc(S.me.hoten) : ''); }

  /* =============== BÁO CÁO MỘT CHỦ ĐẦU TƯ =============== */
  function taiBc() { return api('layBaoCao', S.token, S.cdt, S.ky).then(function (d) { S.bc = d; S.ed = {}; veBc(); }).catch(function (e) { $('#trang').innerHTML = '<div class="the bao do">' + esc(e.message) + '</div>'; }); }
  function cheDo() {
    var q = S.bc.quyen, l = S.me.loai;
    if (l === 'CDT') return q.nhap ? 'nhap' : 'xem';
    if (l === 'KB') return 'kb';
    if (l === 'STC') return 'stc';
    return 'xem';
  }
  function veBc() {
    var b = S.bc, q = b.quyen, cd = cheDo(), l = S.me.loai;
    if (!b.sheets.some(function (s) { return s.id === S.bieu; })) S.bieu = b.sheets.length ? b.sheets[0].id : '';
    var kbXong = b.xnKB.filter(function (k) { return k.xn; }).length;
    var h = '<div class="the khong-in">' + (l !== 'CDT' ? '<button class="btn" id="veDs" style="float:right">← Danh sách</button>' : '') +
      '<h2>' + esc(b.cdt) + '</h2><div class="ghi">' + esc(b.khoi) + ' · Kỳ báo cáo tháng ' + esc(b.nhan) + (b.kyCu ? ' (kỳ cũ)' : '') + ' · Đơn vị tính: triệu đồng</div>' +
      '<div class="buoc">' +
      '<div class="b ' + (b.ttRaw && b.ttRaw.tt === 'Đã gửi' ? 'xong' : 'cho') + '"><div class="t">① Chủ đầu tư lập và gửi · hạn ' + esc(hanTxt(b.han.cdt)) + '</div><div class="v"><span class="nhan ' + ttLop(b.tt) + '">' + esc(ttHien(b.tt)) + '</span>' +
      (b.ttRaw && b.ttRaw.gui && b.ttRaw.tt !== 'Chưa gửi' ? ' <span class="ghi">gửi ' + ngay(b.ttRaw.gui) + (b.ttRaw.so_gui > 1 ? ' (lần ' + b.ttRaw.so_gui + ')' : '') + '</span>' : '') + (b.tre.cdt && (!b.ttRaw || b.ttRaw.tt !== 'Đã gửi') ? ' <span class="tre">Quá hạn</span>' : '') + '</div></div>' +
      '<div class="b ' + (kbXong === b.xnKB.length && b.ttRaw && b.ttRaw.tt === 'Đã gửi' ? 'xong' : 'cho') + '"><div class="t">② KBNN xác nhận số giải ngân · hạn ' + esc(hanTxt(b.han.kb)) + '</div><div class="v">' +
      b.xnKB.map(function (k) { return '<span class="chip' + (k.xn ? ' ok' : '') + '" title="' + (k.xn ? 'Xác nhận ' + ngay(k.xn.ts) + ' – ' + esc(k.xn.nguoi) : 'Chưa xác nhận') + '">' + (k.xn ? '✓ ' : '') + esc(k.pgd.replace('Phòng giao dịch', 'PGD').replace('Phòng Nghiệp vụ 2', 'Phòng NV2')) + '</span>'; }).join('') + '</div></div>' +
      '<div class="b ' + (b.xnSTC ? 'xong' : 'cho') + '"><div class="t">③ Sở Tài chính xác nhận kế hoạch vốn · hạn ' + esc(hanTxt(b.han.stc)) + '</div><div class="v">' + (b.xnSTC ? '<span class="chip ok">✓ ' + ngay(b.xnSTC.ts) + ' – ' + esc(b.xnSTC.nguoi) + '</span>' : '<span class="chip">Chưa xác nhận</span>') + '</div></div></div>';
    if (b.tt === 'Bị trả lại' && b.ttRaw) h += '<div class="bao do"><b>Báo cáo bị trả lại</b> (' + ngay(b.ttRaw.tra) + ' – ' + esc(b.ttRaw.nguoi_tra) + '): ' + esc(b.ttRaw.ly_do) + '</div>';
    if (b.deNghi) h += '<div class="bao vang"><b>Chủ đầu tư đề nghị sửa</b> (' + ngay(b.deNghi.luc) + '): ' + esc(b.deNghi.lyDo) + (l !== 'CDT' ? ' — bấm <b>Trả lại</b> để chủ đầu tư sửa.' : ' — đang chờ Kho bạc / Sở Tài chính trả lại.') + '</div>';
    if (cd === 'nhap') h += '<div class="bao xanh">Nhập <b>kế hoạch vốn</b>, <b>giải ngân lũy kế</b> đến hết tháng và <b>ước giải ngân tháng sau</b> cho từng dòng. Ô để trống = giữ số kỳ trước (số mờ). Giải ngân trong tháng và tỷ lệ tự tính. Số liệu tự lưu khi rời ô.</div>';
    if (cd === 'kb') h += '<div class="bao xanh">Kiểm tra <b>số giải ngân lũy kế</b> của chủ đầu tư với số Kho bạc. Dòng của phòng mình: nếu khác thì điền số KBNN và ghi lý do, rồi bấm <b>Xác nhận số giải ngân</b>. Có thể bấm <b>Điền số BCĐT-TQ</b> để lấy số phòng đã nhập trên hệ thống BCĐT-TQ.</div>';
    if (cd === 'stc') h += '<div class="bao xanh">Kiểm tra <b>kế hoạch vốn</b> chủ đầu tư nhập. Nếu khác số Sở Tài chính đã giao thì điền số STC và ghi lý do, rồi bấm <b>Xác nhận kế hoạch vốn</b>.</div>';
    h += '<div class="hang" style="margin-top:8px">';
    if (cd === 'nhap' || (cd === 'kb' && q.kb) || (cd === 'stc' && q.stc)) h += '<button class="btn" id="nLuu">💾 Lưu</button>';
    if (q.gui) h += '<button class="btn c" id="nGui">📤 Gửi báo cáo</button>';
    if (q.thuHoi) h += '<button class="btn" id="nThuHoi">↩ Thu hồi</button>';
    if (q.deNghi) h += '<button class="btn" id="nDeNghi">✏️ Đề nghị sửa</button>';
    if (q.kb) h += '<button class="btn" id="nLaySo">⇩ Điền số BCĐT-TQ</button><button class="btn x" id="nXn">✓ Xác nhận số giải ngân</button>';
    if (q.kbHuy || q.stcHuy) h += '<button class="btn" id="nHuyXn">Hủy xác nhận</button>';
    if (q.stc) h += '<button class="btn x" id="nXn">✓ Xác nhận kế hoạch vốn</button>';
    if (q.traLai) h += '<button class="btn d" id="nTra">⤺ Trả lại chủ đầu tư</button>';
    h += '<span class="gian"></span><span class="ghi" id="trangThaiLuu"></span>';
    if (q.inBc) h += '<button class="btn" id="nIn">🖨 In</button><button class="btn" id="nXls">⬇ Excel</button>';
    else if (l === 'CDT') h += '<span class="ghi">In / xuất Excel khi Kho bạc và Sở Tài chính đã xác nhận.</span>';
    h += '</div></div>';
    h += '<div class="the"><div class="tabs khong-in">' + b.sheets.map(function (s) { return '<button data-b="' + s.id + '"' + (s.id === S.bieu ? ' class="on"' : '') + '>' + esc(s.title) + ' <span class="ghi">(' + s.rows.length + ')</span></button>'; }).join('') + '</div>' +
      (cd === 'xem' || cd === 'kb' || cd === 'stc' ? '<div class="chu-thich"><span style="--o:var(--lech)">Ô vàng: số chốt khác số chủ đầu tư (KBNN / STC đã điều chỉnh, rê chuột để xem)</span></div>' : '') +
      '<div class="cuon" id="cuon"></div></div>';
    $('#trang').innerHTML = h;
    $$('.tabs button').forEach(function (x) { x.onclick = function () { S.bieu = x.getAttribute('data-b'); $$('.tabs button').forEach(function (y) { y.classList.toggle('on', y === x); }); veBang(); }; });
    var on = function (id, f) { var e = $('#' + id); if (e) e.onclick = f; };
    on('veDs', function () { if (boQua()) moView('ds'); });
    on('nLuu', function () { luuNgay(true); });
    on('nGui', guiBc);
    on('nThuHoi', function () { if (confirm('Thu hồi báo cáo để sửa?')) api('thuHoi', S.token, S.ky).then(nap).catch(baoLoi); });
    on('nDeNghi', function () { hop('Đề nghị sửa báo cáo', 'Kho bạc / Sở Tài chính sẽ nhận đề nghị và trả lại để đơn vị sửa.', 'Gửi đề nghị', function (v) { api('deNghiSua', S.token, S.ky, v).then(nap).then(function () { bao('Đã gửi đề nghị sửa.'); }).catch(baoLoi); }); });
    on('nLaySo', function () { luuNgay().then(function () { return api('laySoBcdt', S.token, S.cdt, S.ky); }).then(function (r) { nap(r.data); bao(r.ok ? 'Đã điền ' + r.ok + ' ô theo BCĐT-TQ (khác số CĐT). Hãy ghi lý do cho các dòng đó.' : 'Số CĐT đã khớp BCĐT-TQ ở tất cả dòng của phòng.'); }).catch(baoLoi); });
    on('nXn', function () { luuNgay().then(function () { return api('xacNhan', S.token, S.cdt, S.ky); }).then(function (d) { nap(d); bao('Đã xác nhận.'); }).catch(baoLoi); });
    on('nHuyXn', function () { if (confirm('Hủy xác nhận của bạn?')) api('huyXacNhan', S.token, S.cdt, S.ky).then(nap).catch(baoLoi); });
    on('nTra', function () { hop('Trả lại báo cáo cho chủ đầu tư', 'Mọi xác nhận của kỳ này sẽ bị xóa; chủ đầu tư sửa và gửi lại.', 'Trả lại', function (v) { api('traLai', S.token, S.cdt, S.ky, v).then(nap).then(function () { bao('Đã trả lại báo cáo.'); }).catch(baoLoi); }); });
    on('nIn', function () { inBieu(S.cdt); });
    on('nXls', function () { api('xuatExcel', S.token, S.ky, S.cdt).then(function (r) { taiFile(r.b64, r.ten); }).catch(baoLoi); });
    veBang();
  }
  function nap(d) { S.bc = d; S.ed = {}; veBc(); }
  function guiBc() {
    luuNgay().then(function () {
      if (!confirm('Gửi báo cáo tháng ' + S.bc.nhan + ' đến Kho bạc và Sở Tài chính? Sau khi gửi không sửa được (trừ khi thu hồi / đề nghị sửa).')) return;
      return api('guiBaoCao', S.token, S.ky).then(function (r) { nap(r.data); bao('Đã gửi báo cáo.' + (r.canhBao.length ? ' Lưu ý: ' + r.canhBao.slice(0, 3).join('; ') : ''), r.canhBao.length > 0); });
    }).catch(baoLoi);
  }
  var hen = null;
  function henLuu() { clearTimeout(hen); hen = setTimeout(function () { luuNgay(); }, 900); var t = $('#trangThaiLuu'); if (t) t.textContent = 'Có thay đổi chưa lưu…'; }
  function luuNgay(baoXong) {
    clearTimeout(hen);
    var ks = Object.keys(S.ed); if (!ks.length) { if (baoXong) bao('Không có thay đổi.'); return Promise.resolve(); }
    var ed = ks.map(function (k) { var p = k.split('#'); return { id: p[0], r: Number(p[1]), k: p[2], v: S.ed[k] }; }), gui = Object.assign({}, S.ed);
    var t = $('#trangThaiLuu'); if (t) t.textContent = 'Đang lưu…';
    return api('luu', S.token, S.cdt, S.ky, ed).then(function (r) {
      Object.keys(gui).forEach(function (k) { if (S.ed[k] === gui[k]) delete S.ed[k]; });
      S.bc = r.data; var t2 = $('#trangThaiLuu'); if (t2) t2.textContent = 'Đã lưu ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      if (r.loi.length) bao(r.loi.slice(0, 3).join(' '), true); else if (baoXong) bao('Đã lưu ' + r.ok + ' ô.');
      $$('#cuon input.o.sua').forEach(function (i) { if (S.ed[i.getAttribute('data-k')] === undefined) i.classList.remove('sua'); });
      capNhatSo();
    }).catch(function (e) { if (t) t.textContent = ''; baoLoi(e); throw e; });
  }

  /* ----- tính số một dòng theo chế độ ----- */
  function tinhTong(sh, o) { sh.tot.forEach(function (t) { var s = 0; t[1].forEach(function (c) { s += Number(o[c]) || 0; }); o[t[0]] = s; }); return o; }
  function giaTri(r, sh, cd) {   // trả về {kh, lk, th, uoc, gocKh, gocLk}
    var ed = function (k) { var v = S.ed[sh.id + '#' + r.r + '#' + k]; return v === undefined ? undefined : docSo(v); };
    var kh = {}, lk = {}, uoc = {};
    sh.n.forEach(function (c) {
      if (cd === 'nhap') {
        var a = ed('kh' + c), b = ed('lk' + c);
        a = a !== undefined ? a : r.cdt['kh' + c]; b = b !== undefined ? b : r.cdt['lk' + c];
        kh[c] = a === '' || a == null ? (r.truoc.kh[c] || 0) : Number(a); lk[c] = b === '' || b == null ? (r.truoc.lk[c] || 0) : Number(b);
      } else if (cd === 'kb') {
        var k = ed('lk' + c); k = k !== undefined ? k : r.kb['lk' + c];
        kh[c] = r.chot.kh[c]; lk[c] = k === '' || k == null ? r.goc.lk[c] : Number(k);
      } else if (cd === 'stc') {
        var s = ed('kh' + c); s = s !== undefined ? s : r.stc['kh' + c];
        lk[c] = r.chot.lk[c]; kh[c] = s === '' || s == null ? r.goc.kh[c] : Number(s);
      } else { kh[c] = r.chot.kh[c]; lk[c] = r.chot.lk[c]; }
      if (isNaN(kh[c]) || kh[c] === null) kh[c] = 0; if (isNaN(lk[c]) || lk[c] === null) lk[c] = 0;
    });
    sh.nhom.forEach(function (g) { var u = cd === 'nhap' ? ed('u' + g.i) : undefined; u = u !== undefined ? u : r.cdt['u' + g.i]; uoc[g.i] = Number(u) || 0; });
    tinhTong(sh, kh); tinhTong(sh, lk);
    var th = {}; sh.n.forEach(function (c) { th[c] = lk[c] - (r.truoc.lk[c] || 0); }); tinhTong(sh, th);
    return { kh: kh, lk: lk, th: th, uoc: uoc };
  }
  var sumCols = function (o, cols) { return cols.reduce(function (s, c) { return s + (Number(o[c]) || 0); }, 0); };

  /* ----- vẽ bảng ----- */
  function dauBang(sh, khoi, them) {   // khoi: [['kh','KẾ HOẠCH VỐN'],...]; them: cột cuối
    var ar = sh.area, h1 = '<tr><th class="gd" rowspan="3">STT</th><th class="gd2" rowspan="3">Chủ đầu tư / đơn vị</th><th rowspan="3">KBNN nơi giao dịch</th>' + (them.nguon ? '<th rowspan="3">Nguồn số</th>' : ''), h2 = '<tr>', h3 = '<tr>';
    khoi.forEach(function (k) {
      if (k[0] === 'tl' || k[0] === 'uoc') {
        h1 += '<th class="' + k[0] + '" colspan="' + (sh.nhom.length + 1) + '">' + k[1] + '</th>';
        h2 += '<th class="' + k[0] + '" rowspan="2">Tổng số</th>' + sh.nhom.map(function (g) { return '<th class="' + k[0] + '" rowspan="2" style="min-width:110px">' + esc(g.ten) + '</th>'; }).join('');
        return;
      }
      h1 += '<th class="' + k[0] + '" colspan="' + ar.length + '">' + k[1] + '</th>';
      for (var j = 0; j < ar.length; j++) {
        var x = ar[j];
        if (!x.h2) { h2 += '<th class="' + k[0] + '" rowspan="2" style="min-width:100px">' + esc(x.h1) + '</th>'; continue; }
        var e = j; while (e + 1 < ar.length && ar[e + 1].h2 && ar[e + 1].h1 === x.h1) e++;
        h2 += '<th class="' + k[0] + '" colspan="' + (e - j + 1) + '">' + esc(x.h1) + '</th>';
        for (var z = j; z <= e; z++) h3 += '<th class="' + k[0] + '" style="min-width:104px">' + esc(ar[z].h2) + '</th>';
        j = e;
      }
    });
    (them.cot || []).forEach(function (t) { h1 += '<th rowspan="3" style="min-width:230px">' + t + '</th>'; });
    return '<thead>' + h1 + '</tr>' + h2 + '</tr>' + h3 + '</tr></thead>';
  }
  function oSo(val, tinh, lech, title, o) { return '<td class="so' + (tinh ? ' tinh' : '') + (lech ? ' lech' : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + (o ? ' data-o="' + o + '"' : '') + '>' + fmt(val, true) + '</td>'; }
  function oNhap(sh, r, k, val, ph, cls) {
    var key = sh.id + '#' + r.r + '#' + k, v = S.ed[key] !== undefined ? S.ed[key] : (val === undefined || val === null ? '' : fmt(val));
    return '<td class="so"><input class="o' + (S.ed[key] !== undefined ? ' sua' : '') + (cls ? ' ' + cls : '') + '" data-k="' + key + '" value="' + esc(v) + '" placeholder="' + esc(ph == null ? '' : fmt(ph, true)) + '" inputmode="decimal"></td>';
  }
  function veBang() {
    var sh = S.bc.sheets.filter(function (s) { return s.id === S.bieu; })[0], box = $('#cuon');
    if (!sh) { box.innerHTML = '<div class="ghi" style="padding:14px">Chủ đầu tư không có dòng nào trên các biểu.</div>'; return; }
    var cd = cheDo(), me = S.me.donvi, h = '<table class="bg">';
    if (cd === 'nhap' || cd === 'xem') {
      h += dauBang(sh, [['kh', 'KẾ HOẠCH VỐN'], ['lk', 'GIẢI NGÂN LŨY KẾ ĐẾN HẾT THÁNG'], ['th', 'GIẢI NGÂN TRONG THÁNG'], ['tl', 'TỶ LỆ GIẢI NGÂN (%)'], ['uoc', 'ƯỚC GIẢI NGÂN THÁNG SAU']], { cot: cd === 'xem' ? ['Ghi chú CĐT / lý do điều chỉnh'] : ['Ghi chú'] });
      h += '<tbody>' + dongCong(sh) + sh.rows.map(function (r) {
        var g = giaTri(r, sh, cd), s = '<tr class="' + (cd === 'nhap' ? 'nhap' : '') + '"><td class="stt gd">' + esc(r.a) + '</td><td class="ten gd2">' + esc(r.ten) + '</td><td class="kbn">' + esc(rutPgd(r.pgd)) + '</td>';
        sh.area.forEach(function (x) {
          if (cd === 'nhap' && x.t === 'n') s += oNhap(sh, r, 'kh' + x.c, r.cdt['kh' + x.c], r.truoc.kh[x.c]);
          else { var lc = cd === 'xem' && x.t === 'n' && Math.abs(r.chot.kh[x.c] - r.goc.kh[x.c]) > 0.0001; s += oSo(g.kh[x.c], x.t !== 'n', lc, lc ? 'CĐT: ' + fmt(r.goc.kh[x.c]) + ' → STC: ' + fmt(r.chot.kh[x.c]) : '', r.r + '|kh|' + x.c); }
        });
        sh.area.forEach(function (x) {
          if (cd === 'nhap' && x.t === 'n') s += oNhap(sh, r, 'lk' + x.c, r.cdt['lk' + x.c], r.truoc.lk[x.c]);
          else { var lc = cd === 'xem' && x.t === 'n' && Math.abs(r.chot.lk[x.c] - r.goc.lk[x.c]) > 0.0001; s += oSo(g.lk[x.c], x.t !== 'n', lc, lc ? 'CĐT: ' + fmt(r.goc.lk[x.c]) + ' → KBNN: ' + fmt(r.chot.lk[x.c]) : '', r.r + '|lk|' + x.c); }
        });
        sh.area.forEach(function (x) { s += oSo(g.th[x.c], true, false, 'Lũy kế kỳ trước: ' + fmt(r.truoc.lk[x.c]), r.r + '|th|' + x.c); });
        s += '<td class="so tinh" data-o="' + r.r + '|tl|t">' + fmtTl(tl(g.lk[4], g.kh[4])) + '</td>' + sh.nhom.map(function (gr) { return '<td class="so tinh" data-o="' + r.r + '|tl|' + gr.i + '">' + fmtTl(tl(sumCols(g.lk, gr.cols), sumCols(g.kh, gr.cols))) + '</td>'; }).join('');
        s += '<td class="so tinh" data-o="' + r.r + '|uoc|t">' + fmt(sumCols(g.uoc, sh.nhom.map(function (x) { return x.i; })), true) + '</td>';
        s += sh.nhom.map(function (gr) { return cd === 'nhap' ? oNhap(sh, r, 'u' + gr.i, r.cdt['u' + gr.i], '') : oSo(g.uoc[gr.i]); }).join('');
        if (cd === 'nhap') { var key = sh.id + '#' + r.r + '#ld'; s += '<td><input class="o ld" data-k="' + key + '" value="' + esc(S.ed[key] !== undefined ? S.ed[key] : (r.ld.cdt || '')) + '" placeholder="Ghi chú (nếu có)"></td>'; }
        else s += '<td>' + [r.ld.cdt, r.ld.kb ? '<b>KBNN:</b> ' + esc(r.ld.kb) : '', r.ld.stc ? '<b>STC:</b> ' + esc(r.ld.stc) : ''].filter(Boolean).map(function (x, i) { return i === 0 && x === r.ld.cdt ? esc(x) : x; }).join('<br>') + '</td>';
        return s + '</tr>';
      }).join('') + '</tbody>';
    } else {
      var pre = cd === 'kb' ? 'lk' : 'kh', ten = cd === 'kb' ? 'GIẢI NGÂN LŨY KẾ ĐẾN HẾT THÁNG' : 'KẾ HOẠCH VỐN', ai = cd === 'kb' ? 'KBNN' : 'STC', q = S.bc.quyen;
      h += dauBang(sh, cd === 'kb' ? [['lk', ten], ['th', 'GIẢI NGÂN TRONG THÁNG (theo số chốt)']] : [['kh', ten], ['tl', 'TỶ LỆ GIẢI NGÂN (%)']], { nguon: true, cot: ['Lý do ' + ai + ' điều chỉnh', 'Ghi chú của CĐT'] });
      h += '<tbody>' + sh.rows.map(function (r) {
        var cua = cd === 'stc' || r.pgd === me, sua = cua && (cd === 'kb' ? q.kb : q.stc), g = giaTri(r, sh, cd), so = cd === 'kb' ? r.kb : r.stc;
        var nrow = 2 + (cd === 'kb' && r.bcdt ? 1 : 0);
        var s = '<tr><td class="stt gd" rowspan="' + nrow + '">' + esc(r.a) + '</td><td class="ten gd2" rowspan="' + nrow + '">' + esc(r.ten) + '</td><td class="kbn" rowspan="' + nrow + '">' + esc(rutPgd(r.pgd)) + (cd === 'kb' && !cua ? '<div class="ghi">(phòng khác xác nhận)</div>' : '') + '</td><td class="ghi ng">Số CĐT</td>';
        sh.area.forEach(function (x) { s += oSo(r.goc[pre][x.c], x.t !== 'n'); });
        if (cd === 'kb') sh.area.forEach(function (x) { s += oSo(r.goc.lk[x.c] - (r.truoc.lk[x.c] || 0), true); });
        else s += '<td class="so tinh">' + fmtTl(tl(r.chot.lk[4], r.goc.kh[4])) + '</td>' + sh.nhom.map(function (gr) { return '<td class="so tinh">' + fmtTl(tl(sumCols(r.chot.lk, gr.cols), sumCols(r.goc.kh, gr.cols))) + '</td>'; }).join('');
        var key = sh.id + '#' + r.r + '#ld';
        s += '<td rowspan="' + nrow + '">' + (sua ? '<input class="o ld" data-k="' + key + '" value="' + esc(S.ed[key] !== undefined ? S.ed[key] : (r.ld[cd] || '')) + '" placeholder="Bắt buộc nếu số khác CĐT">' : esc(r.ld[cd] || '')) + '</td><td rowspan="' + nrow + '">' + esc(r.ld.cdt || '') + '</td></tr>';
        s += '<tr class="phu"><td class="ghi ng"><b>Số ' + ai + '</b></td>';
        sh.area.forEach(function (x) {
          if (x.t === 'n' && sua) s += oNhap(sh, r, pre + x.c, so[pre + x.c], r.goc[pre][x.c]);
          else { var v = x.t === 'n' ? (so[pre + x.c] !== undefined ? so[pre + x.c] : '') : g[pre][x.c], lc = x.t === 'n' && so[pre + x.c] !== undefined && Math.abs(so[pre + x.c] - r.goc[pre][x.c]) > 0.0001; s += x.t === 'n' && v === '' ? '<td class="so ghi" data-o="' + r.r + '|' + pre + '|' + x.c + '">= CĐT</td>' : oSo(v, x.t !== 'n', lc, '', r.r + '|' + pre + '|' + x.c); }
        });
        if (cd === 'kb') sh.area.forEach(function (x) { s += oSo(g.th[x.c], true, false, '', r.r + '|th|' + x.c); });
        else s += '<td class="so tinh" data-o="' + r.r + '|tl|t">' + fmtTl(tl(g.lk[4], g.kh[4])) + '</td>' + sh.nhom.map(function (gr) { return '<td class="so tinh" data-o="' + r.r + '|tl|' + gr.i + '">' + fmtTl(tl(sumCols(g.lk, gr.cols), sumCols(g.kh, gr.cols))) + '</td>'; }).join('');
        s += '</tr>';
        if (nrow === 3) {
          var b = tinhTong(sh, Object.assign({}, r.bcdt));
          s += '<tr class="phu"><td class="ghi ng" title="Số phòng giao dịch đã nhập trên hệ thống BCĐT-TQ">BCĐT-TQ</td>' + sh.area.map(function (x) { var lc = x.t === 'n' && Math.abs((b[x.c] || 0) - r.goc.lk[x.c]) > 0.0001; return oSo(b[x.c], x.t !== 'n', lc, lc ? 'Khác số CĐT' : ''); }).join('') + sh.area.map(function () { return '<td></td>'; }).join('') + '</tr>';
        }
        return s;
      }).join('') + '</tbody>';
    }
    box.innerHTML = h + '</table>';
    var th = $$('thead tr', box); if (th.length) { box.style.setProperty('--h1', th[0].offsetHeight + 'px'); box.style.setProperty('--h2', (th[0].offsetHeight + th[1].offsetHeight) + 'px'); }
    $$('input.o', box).forEach(function (i) {
      i.addEventListener('input', function () {
        var k = i.getAttribute('data-k'); S.ed[k] = i.value; i.classList.add('sua');
        if (!/#ld$/.test(k)) i.classList.toggle('sai', docSo(i.value) === null || docSo(i.value) < 0);
        capNhatSo(); var t = $('#trangThaiLuu'); if (t) t.textContent = 'Có thay đổi chưa lưu…';
      });
      i.addEventListener('change', henLuu);
      i.addEventListener('keydown', function (e) {   // Enter / mũi tên lên-xuống: sang ô cùng cột dòng kế
        if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        var td = i.closest('td'), idx = Array.prototype.indexOf.call(td.parentNode.children, td), tr = td.parentNode;
        for (var n = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling; n; n = e.key === 'ArrowUp' ? n.previousElementSibling : n.nextElementSibling) {
          var c = n.children[idx], inp = c && c.querySelector('input'); if (inp) { e.preventDefault(); inp.focus(); inp.select(); return; }
        }
      });
      i.addEventListener('focus', function () { i.select(); });
    });
  }
  function dongCong(sh) {
    var cd = cheDo(), T = { kh: {}, lk: {}, th: {}, uoc: {} };
    sh.rows.forEach(function (r) { var g = giaTri(r, sh, cd); ['kh', 'lk', 'th'].forEach(function (p) { sh.area.forEach(function (x) { T[p][x.c] = (T[p][x.c] || 0) + (g[p][x.c] || 0); }); }); sh.nhom.forEach(function (gr) { T.uoc[gr.i] = (T.uoc[gr.i] || 0) + g.uoc[gr.i]; }); });
    var s = '<tr class="cong"><td class="gd"></td><td class="gd2">CỘNG</td><td></td>';
    ['kh', 'lk', 'th'].forEach(function (p) { sh.area.forEach(function (x) { s += '<td class="so" data-o="T|' + p + '|' + x.c + '">' + fmt(T[p][x.c]) + '</td>'; }); });
    s += '<td class="so" data-o="T|tl|t">' + fmtTl(tl(T.lk[4], T.kh[4])) + '</td>' + sh.nhom.map(function (gr) { return '<td class="so" data-o="T|tl|' + gr.i + '">' + fmtTl(tl(sumCols(T.lk, gr.cols), sumCols(T.kh, gr.cols))) + '</td>'; }).join('');
    s += '<td class="so" data-o="T|uoc|t">' + fmt(sumCols(T.uoc, sh.nhom.map(function (x) { return x.i; }))) + '</td>' + sh.nhom.map(function (gr) { return '<td class="so" data-o="T|uoc|' + gr.i + '">' + fmt(T.uoc[gr.i]) + '</td>'; }).join('');
    return s + '<td></td></tr>';
  }
  function capNhatSo() {   // cập nhật các ô tự tính khi gõ
    var sh = S.bc && S.bc.sheets.filter(function (s) { return s.id === S.bieu; })[0], box = $('#cuon'); if (!sh || !box) return;
    var cd = cheDo(), T = { kh: {}, lk: {}, th: {}, uoc: {} }, val = {};
    sh.rows.forEach(function (r) {
      var g = giaTri(r, sh, cd); val[r.r] = g;
      ['kh', 'lk', 'th'].forEach(function (p) { sh.area.forEach(function (x) { T[p][x.c] = (T[p][x.c] || 0) + (g[p][x.c] || 0); }); });
      sh.nhom.forEach(function (gr) { T.uoc[gr.i] = (T.uoc[gr.i] || 0) + g.uoc[gr.i]; });
    });
    val.T = T;
    $$('[data-o]', box).forEach(function (e) {
      var p = e.getAttribute('data-o').split('|'), g = val[p[0]]; if (!g) return;
      if (p[1] === 'tl') { e.textContent = p[2] === 't' ? fmtTl(tl(g.lk[4], g.kh[4])) : fmtTl(tl(sumCols(g.lk, sh.nhom[p[2]].cols), sumCols(g.kh, sh.nhom[p[2]].cols))); return; }
      if (p[1] === 'uoc') { e.textContent = fmt(p[2] === 't' ? sumCols(g.uoc, sh.nhom.map(function (x) { return x.i; })) : g.uoc[p[2]], p[0] !== 'T'); return; }
      if (e.textContent === '= CĐT') return;
      e.textContent = fmt(g[p[1]][p[2]], p[0] !== 'T');
    });
  }

  /* =============== IN BIỂU (bảng tổng hợp đúng mẫu) =============== */
  function bangIn(b, sh) {
    var ar = sh.area, ng = sh.nhom, all = [];
    ar.forEach(function (x) { if (x.t === 'n') all.push(x.c); });
    var h = '<table class="bg"><thead><tr><th rowspan="3">STT</th><th rowspan="3">Chủ đầu tư</th><th rowspan="3">KBNN nơi giao dịch</th>';
    var h2 = '<tr>', h3 = '<tr>';
    [['kh', 'KẾ HOẠCH VỐN'], ['lk', 'GIẢI NGÂN LŨY KẾ'], ['th', 'GIẢI NGÂN TRONG THÁNG']].forEach(function (k) {
      h += '<th class="' + k[0] + '" colspan="' + ar.length + '">' + k[1] + '</th>';
      for (var j = 0; j < ar.length; j++) { var x = ar[j]; if (!x.h2) { h2 += '<th class="' + k[0] + '" rowspan="2">' + esc(x.h1) + '</th>'; continue; } var e = j; while (e + 1 < ar.length && ar[e + 1].h2 && ar[e + 1].h1 === x.h1) e++; h2 += '<th class="' + k[0] + '" colspan="' + (e - j + 1) + '">' + esc(x.h1) + '</th>'; for (var z = j; z <= e; z++) h3 += '<th class="' + k[0] + '">' + esc(ar[z].h2) + '</th>'; j = e; }
    });
    [['tl', 'TỶ LỆ GIẢI NGÂN (%)'], ['uoc', 'ƯỚC GIẢI NGÂN THÁNG SAU']].forEach(function (k) { h += '<th class="' + k[0] + '" colspan="' + (ng.length + 1) + '">' + k[1] + '</th>'; h2 += '<th class="' + k[0] + '" rowspan="2">Tổng số</th>' + ng.map(function (g) { return '<th class="' + k[0] + '" rowspan="2">' + esc(g.ten) + '</th>'; }).join(''); });
    h += '<th rowspan="3">Ghi chú</th></tr>' + h2 + '</tr>' + h3 + '</tr></thead><tbody>';
    sh.rows.forEach(function (z) {
      var lop = { tong: 'cong', khoi: 'khoi', cha: 'cha', dong: '' }[z.loai];
      h += '<tr class="' + lop + '"><td class="stt">' + esc(z.stt) + '</td><td class="ten">' + esc(z.ten) + '</td><td class="kbn">' + esc(rutPgd(z.kb)) + '</td>';
      ['kh', 'lk', 'th'].forEach(function (p) { ar.forEach(function (x) { h += '<td class="so">' + fmt(z[p][x.c], z.loai === 'dong') + '</td>'; }); });
      h += '<td class="so">' + fmtTl(tl(sumCols(z.lk, all), sumCols(z.kh, all))) + '</td>' + ng.map(function (g) { return '<td class="so">' + fmtTl(tl(sumCols(z.lk, g.cols), sumCols(z.kh, g.cols))) + '</td>'; }).join('');
      h += '<td class="so">' + fmt(sumCols(z.uoc, ng.map(function (g) { return g.i; })), z.loai === 'dong') + '</td>' + ng.map(function (g) { return '<td class="so">' + fmt(z.uoc[g.i], z.loai === 'dong') + '</td>'; }).join('');
      h += '<td style="font-size:11px">' + esc(z.ghi || '') + '</td></tr>';
    });
    return h + '</tbody></table>';
  }
  function dauIn(b, sh) {
    return '<div style="text-align:center;margin:0 0 6px"><div style="font-weight:700">KHO BẠC NHÀ NƯỚC KHU VỰC VIII</div><div style="font-weight:700;font-size:15px;margin-top:6px">' + esc(sh.tieuDe) + '</div><div style="font-weight:600">KỲ BÁO CÁO: THÁNG ' + esc(b.nhan) + (b.ten ? ' – ' + esc(b.ten.toUpperCase()) : '') + '</div>' +
      (b.du ? '' : '<div style="color:#b91c1c;font-style:italic;font-size:12px">Số liệu tạm: còn ' + (b.soCdt - b.soXong) + '/' + b.soCdt + ' chủ đầu tư chưa được xác nhận đủ.</div>') + '<div style="text-align:right;font-style:italic;font-size:12px">Đơn vị: triệu đồng</div></div>';
  }
  function inBieu(ten) {
    api('tongHop', S.token, S.ky, ten || '').then(function (b) {
      $('#in').innerHTML = b.sheets.map(function (sh, i) { return '<div style="' + (i ? 'page-break-before:always;' : '') + '">' + dauIn(b, sh) + bangIn(b, sh) + '</div>'; }).join('');
      document.body.classList.add('dang-in'); setTimeout(function () { window.print(); document.body.classList.remove('dang-in'); }, 100);
    }).catch(baoLoi);
  }

  /* =============== DANH SÁCH CHỦ ĐẦU TƯ =============== */
  function taiDs() { return api('tongQuan', S.token, S.ky).then(function (d) { S.tq = d; if (S.me.loai === 'QT' && S.loc === 'cho') S.loc = 'tat'; veDs(); }).catch(baoLoi); }
  function veDs() {
    var d = S.tq, l = S.me.loai, cho = d.ds.filter(function (x) { return x.choToi; }).length;
    var LOC = (l === 'QT' ? [] : [['cho', 'Chờ tôi xác nhận', cho]]).concat([['tat', 'Tất cả', d.ds.length], ['Chưa gửi', 'Chưa gửi', d.dem['Chưa gửi'] || 0], ['Đã gửi', 'Chờ xác nhận', d.dem['Đã gửi'] || 0], ['Bị trả lại', 'Bị trả lại', d.dem['Bị trả lại'] || 0], ['Hoàn thành', 'Hoàn thành', d.dem['Hoàn thành'] || 0], ['dn', 'Đề nghị sửa', d.ds.filter(function (x) { return x.deNghi; }).length]]);
    var kh = 0, lk = 0; d.ds.forEach(function (x) { kh += x.kh; lk += x.lk; });
    var h = '<div class="tk">' +
      '<div class="o"><b>' + d.ds.length + '</b><span>Chủ đầu tư ' + (l === 'KB' ? 'giao dịch tại phòng' : 'toàn tỉnh') + '</span></div>' +
      '<div class="o"><b>' + ((d.dem['Đã gửi'] || 0) + (d.dem['Hoàn thành'] || 0)) + '</b><span>Đã gửi báo cáo · hạn ' + esc(hanTxt(d.han.cdt)) + '</span></div>' +
      '<div class="o"><b>' + (d.dem['Hoàn thành'] || 0) + '</b><span>Đã đủ xác nhận (Hoàn thành)</span></div>' +
      (l === 'QT' ? '' : '<div class="o"><b style="color:var(--warn)">' + cho + '</b><span>Chờ ' + (l === 'KB' ? 'phòng' : 'Sở Tài chính') + ' xác nhận · hạn ' + esc(hanTxt(l === 'KB' ? d.han.kb : d.han.stc)) + '</span></div>') +
      '<div class="o"><b>' + fmtTl(tl(lk, kh)) + '</b><span>Tỷ lệ giải ngân (số chốt) · ' + fmt(lk) + ' / ' + fmt(kh) + ' tr.đ</span></div></div>';
    h += '<div class="the"><div class="hang"><div class="loc">' + LOC.map(function (x) { return '<button data-l="' + x[0] + '"' + (S.loc === x[0] ? ' class="on"' : '') + '>' + x[1] + '<i>' + x[2] + '</i></button>'; }).join('') + '</div><span class="gian"></span><input class="tim" id="dsTim" placeholder="Tìm chủ đầu tư…" value="' + esc(S.tim) + '"></div>' +
      '<div style="overflow:auto;margin-top:10px;max-height:calc(100vh - 300px)"><table class="ds"><thead><tr><th>#</th><th>Chủ đầu tư</th><th>Khối</th><th>Trạng thái</th><th>Gửi lúc</th><th>KBNN xác nhận</th><th>STC xác nhận</th><th class="so">Kế hoạch vốn</th><th class="so">Giải ngân lũy kế</th><th class="so">Tỷ lệ</th></tr></thead><tbody id="dsBody"></tbody></table></div></div>';
    $('#trang').innerHTML = h;
    $$('.loc button').forEach(function (b) { b.onclick = function () { S.loc = b.getAttribute('data-l'); $$('.loc button').forEach(function (x) { x.classList.toggle('on', x === b); }); dsBody(); }; });
    $('#dsTim').oninput = function () { S.tim = this.value; dsBody(); };
    dsBody();
  }
  function dsBody() {
    var bo = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase(); }, q = bo(S.tim.trim());
    var ds = S.tq.ds.filter(function (x) {
      if (q && bo(x.ten).indexOf(q) < 0) return false;
      if (S.loc === 'cho') return x.choToi; if (S.loc === 'dn') return x.deNghi; if (S.loc === 'tat') return true; return x.tt === S.loc;
    });
    $('#dsBody').innerHTML = ds.length ? ds.map(function (x, i) {
      return '<tr class="mo" data-t="' + esc(x.ten) + '"><td>' + (i + 1) + '</td><td><b>' + esc(x.ten) + '</b>' + (x.deNghi ? ' <span class="chip" style="background:#fef3c7;color:#92400e">Đề nghị sửa</span>' : '') + (x.lyDoTra ? '<div class="ghi">' + esc(x.lyDoTra) + '</div>' : '') + '</td><td>' + esc(x.khoi) + '</td>' +
        '<td><span class="nhan ' + ttLop(x.tt) + '">' + esc(ttHien(x.tt)) + '</span>' + (x.choToi ? ' <span class="tre" style="color:var(--warn)">● chờ bạn</span>' : '') + '</td><td>' + (x.gui && x.tt !== 'Chưa gửi' ? ngay(x.gui) + (x.guiTre ? ' <span class="tre">trễ</span>' : '') : '') + '</td>' +
        '<td>' + x.kb.map(function (k) { return '<span class="chip' + (k.ts ? ' ok' : '') + '">' + (k.ts ? '✓ ' : '') + esc(k.pgd.replace('Phòng giao dịch', 'PGD').replace('Phòng Nghiệp vụ 2', 'NV2')) + '</span>'; }).join('') + '</td>' +
        '<td>' + (x.stc ? '<span class="chip ok">✓ ' + ngay(x.stc) + '</span>' : '') + '</td><td class="so">' + fmt(x.kh, true) + '</td><td class="so">' + fmt(x.lk, true) + '</td><td class="so">' + fmtTl(tl(x.lk, x.kh)) + '</td></tr>';
    }).join('') : '<tr><td colspan="10" class="ghi" style="padding:16px">Không có chủ đầu tư nào' + (S.loc === 'cho' ? ' đang chờ bạn xác nhận' : '') + '.</td></tr>';
    $$('#dsBody tr.mo').forEach(function (tr) { tr.onclick = function () { moView('bc', tr.getAttribute('data-t')); }; });
  }

  /* =============== BIỂU TỔNG HỢP =============== */
  function taiTh() {
    return api('tongHop', S.token, S.ky, '').then(function (b) {
      S.th = b; if (!b.sheets.some(function (s) { return s.id === S.thBieu; })) S.thBieu = b.sheets.length ? b.sheets[0].id : '';
      var h = '<div class="the khong-in"><h2>Biểu tổng hợp – tháng ' + esc(b.nhan) + '</h2><div class="ghi">Số chốt: giải ngân theo KBNN xác nhận, kế hoạch vốn theo Sở Tài chính xác nhận. Chủ đầu tư chưa gửi (hoặc bị trả lại): lũy kế lấy theo BCĐT-TQ.</div>' +
        (b.du ? '<div class="bao xanh">Tất cả ' + b.soCdt + ' chủ đầu tư đã đủ xác nhận.</div>' : '<div class="bao vang">Đã hoàn thành ' + b.soXong + '/' + b.soCdt + ' chủ đầu tư – số liệu còn tạm.</div>') +
        '<div class="hang"><div class="tabs">' + b.sheets.map(function (s) { return '<button data-b="' + s.id + '"' + (s.id === S.thBieu ? ' class="on"' : '') + '>' + esc(s.title) + '</button>'; }).join('') + '</div><span class="gian"></span><button class="btn" id="thIn">🖨 In tất cả biểu</button><button class="btn c" id="thXls">⬇ Xuất Excel</button></div></div>' +
        '<div class="the"><div id="thDau"></div><div class="cuon" id="thBang"></div></div>';
      $('#trang').innerHTML = h;
      var ve = function () { var sh = b.sheets.filter(function (s) { return s.id === S.thBieu; })[0]; $('#thDau').innerHTML = sh ? dauIn(b, sh) : ''; $('#thBang').innerHTML = sh ? bangIn(b, sh) : '<div class="ghi" style="padding:14px">Không có số liệu.</div>'; };
      $$('.tabs button').forEach(function (x) { x.onclick = function () { S.thBieu = x.getAttribute('data-b'); $$('.tabs button').forEach(function (y) { y.classList.toggle('on', y === x); }); ve(); }; });
      $('#thIn').onclick = function () { inBieu(''); };
      $('#thXls').onclick = function () { api('xuatExcel', S.token, S.ky, '').then(function (r) { taiFile(r.b64, r.ten); }).catch(baoLoi); };
      ve();
    }).catch(baoLoi);
  }

  /* =============== QUẢN TRỊ =============== */
  function taiKy() {
    return api('tongQuan', S.token, S.ky).then(function (d) {
      var dt = function (s) { return String(s || '').replace(' ', 'T'); };
      $('#trang').innerHTML = '<div class="the"><h2>Kỳ báo cáo hiện tại</h2><div class="ghi">Kỳ hiện tại là kỳ chủ đầu tư đang nhập. Đầu tháng sau, chuyển sang kỳ mới để chủ đầu tư nhập tháng tiếp theo (kỳ cũ vẫn xem, xác nhận, in được).</div>' +
        '<div class="hang" style="margin-top:10px"><input class="inp" id="kyMoi" type="month" style="width:200px" value="' + esc(S.kyDs[0].ky) + '"><button class="btn c" id="kyDoi">Đặt làm kỳ hiện tại</button></div></div>' +
        '<div class="the"><h2>Hạn nộp – tháng ' + esc(d.nhan) + '</h2><div class="ghi">Mặc định: chủ đầu tư 15h ngày 30, KBNN 15h ngày 01, Sở Tài chính 15h ngày 02 tháng sau.</div>' +
        '<div class="hang" style="margin-top:10px;align-items:flex-end">' + [['cdt', 'Chủ đầu tư gửi'], ['kb', 'KBNN xác nhận'], ['stc', 'Sở Tài chính xác nhận']].map(function (x) { return '<div><label class="o">' + x[1] + '</label><input class="inp" type="datetime-local" id="han_' + x[0] + '" value="' + esc(dt(d.han[x[0]])) + '"></div>'; }).join('') + '<button class="btn c" id="hanLuu">Lưu hạn</button></div></div>';
      $('#kyDoi').onclick = function () { var v = $('#kyMoi').value; if (!v || !confirm('Đặt tháng ' + v.slice(5) + '/' + v.slice(0, 4) + ' làm kỳ hiện tại?')) return; api('adMoKy', S.token, v).then(function () { S.ky = v; return api('dsKy', S.token); }).then(function (k) { S.kyDs = k; khung(); bao('Đã đổi kỳ hiện tại.'); }).catch(baoLoi); };
      $('#hanLuu').onclick = function () { var h = {}; ['cdt', 'kb', 'stc'].forEach(function (k) { h[k] = $('#han_' + k).value.replace('T', ' '); }); api('adKy', S.token, S.ky, h).then(function () { bao('Đã lưu hạn nộp.'); }).catch(baoLoi); };
    }).catch(baoLoi);
  }
  function taiTk() {
    return api('adTaiKhoan', S.token).then(function (ds) {
      var LT = { CDT: 'Chủ đầu tư', KB: 'Kho bạc', STC: 'Sở Tài chính', QT: 'Quản trị' };
      $('#trang').innerHTML = '<div class="the"><div class="hang"><div><h2>Tài khoản & mã đăng nhập</h2><div class="ghi">' + ds.length + ' tài khoản, tự tạo theo danh sách chủ đầu tư trên BCĐT-TQ. Gửi mã riêng cho từng đơn vị; đặt lại mã khi đơn vị quên.</div></div><span class="gian"></span><input class="tim" id="tkTim" placeholder="Tìm tài khoản…"><button class="btn" id="tkCsv">⬇ Danh sách mã (CSV)</button></div>' +
        '<div style="overflow:auto;max-height:calc(100vh - 260px);margin-top:10px"><table class="ds"><thead><tr><th>Tài khoản</th><th>Loại</th><th>Họ tên người dùng</th><th>Mã đăng nhập</th><th></th></tr></thead><tbody id="tkBody"></tbody></table></div></div>';
      var ve = function () {
        var q = $('#tkTim').value.toLowerCase();
        $('#tkBody').innerHTML = ds.filter(function (a) { return !q || a.ten.toLowerCase().indexOf(q) >= 0; }).map(function (a) { return '<tr><td>' + esc(a.ten) + '</td><td>' + LT[a.loai] + '</td><td>' + esc(a.hoten) + '</td><td><code>' + esc(a.ma) + '</code></td><td><button class="btn" data-t="' + esc(a.ten) + '">Cấp mã mới</button></td></tr>'; }).join('');
        $$('#tkBody button').forEach(function (b) { b.onclick = function () { var t = b.getAttribute('data-t'); if (!confirm('Cấp mã mới cho "' + t + '"? Mã cũ hết hiệu lực.')) return; api('adDatMa', S.token, t, '').then(function (m) { ds.forEach(function (a) { if (a.ten === t) a.ma = m; }); ve(); bao('Mã mới: ' + m); }).catch(baoLoi); }; });
      };
      $('#tkTim').oninput = ve; ve();
      $('#tkCsv').onclick = function () {
        var csv = '﻿Tài khoản,Loại,Mã đăng nhập\n' + ds.map(function (a) { return '"' + a.ten.replace(/"/g, '""') + '",' + LT[a.loai] + ',' + a.ma; }).join('\n');
        var u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), l = document.createElement('a'); l.href = u; l.download = 'ma_dang_nhap_cdt.csv'; l.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
      };
    }).catch(baoLoi);
  }
  function taiNk() {
    return api('adNhatKy', S.token).then(function (ds) {
      $('#trang').innerHTML = '<div class="the"><h2>Nhật ký thao tác (300 dòng gần nhất)</h2><div style="overflow:auto;max-height:calc(100vh - 220px)"><table class="ds"><thead><tr><th>Lúc</th><th>Tài khoản</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead><tbody>' +
        ds.map(function (x) { return '<tr><td>' + esc(x.luc) + '</td><td>' + esc(x.who) + '</td><td>' + esc(x.act) + '</td><td>' + esc(x.x) + '</td><td>' + esc(x.y) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
    }).catch(baoLoi);
  }

  /* =============== KHỞI ĐỘNG =============== */
  var tk = docLS('cdt_token');
  if (tk) { S.token = tk; api('phien', tk).then(function (d) { batDau(d); }).catch(function () { S.token = null; luuLS('cdt_token', null); manDangNhap(); }); }
  else manDangNhap();
})();
