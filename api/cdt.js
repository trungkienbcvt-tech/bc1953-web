'use strict';
// Cổng API của ứng dụng "Chủ đầu tư báo cáo giải ngân" (public/cdt/): POST /api/cdt { fn, args } -> { ok, data } | { ok:false, error }
const B = require('../lib/cdtbc');
async function xuLy(body) {
  const fn = body && body.fn;
  if (!fn || !Object.prototype.hasOwnProperty.call(B.FN, fn)) return { ok: false, error: 'Chức năng không hợp lệ.' };
  try { await B.init(); return { ok: true, data: await B.FN[fn].apply(null, Array.isArray(body.args) ? body.args : []) }; }
  catch (e) {
    if (!e.user) console.error('[cdt]', fn, e);
    return { ok: false, error: e.user ? e.message : 'Lỗi máy chủ, vui lòng thử lại. (' + String(e.message).substring(0, 120) + ')' };
  }
}
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ ok: false, error: 'Chỉ nhận POST.' })); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const r = await xuLy(body);
  res.statusCode = 200; res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(r));
};
module.exports.xuLy = xuLy;
