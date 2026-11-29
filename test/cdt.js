// Kiểm thử ứng dụng Chủ đầu tư báo cáo giải ngân (SQLite trong bộ nhớ): node test/cdt.js
process.chdir('/home/claude/bc1953-web');
const assert=require('assert');
const db = require('../lib/db')(); const { seed } = require('../lib/seed');
(async()=>{ await seed(db, require('../seed/raw.json'));
const api=require('../api/cdt').xuLy; const call=async(fn,...args)=>{const r=await api({fn,args}); if(!r.ok) throw new Error(fn+': '+r.error); return r.data;};
const tk=await call('dsTaiKhoan'); console.log(tk.length, tk.slice(0,3));
const ma={}; (await db.q('SELECT ten,ma FROM cdt_tk')).forEach(x=>ma[x.ten]=x.ma);
const lg=async t=>(await call('dangNhap',t,ma[t])).token;
const CDT='Ban QLDA ĐTXD công trình số 01 tỉnh Tuyên Quang';
const c=await lg(CDT), kb2=await lg('KBNN - Phòng Nghiệp vụ 2'), kb17=await lg('KBNN - Phòng giao dịch 17'), stc=await lg('Sở Tài chính – xác nhận kế hoạch vốn'), qt=await lg('Quản trị - Phòng Nghiệp vụ 2');
let bc=await call('layBaoCao',c,'',''); console.log(bc.ky,bc.tt,bc.pgd,bc.sheets.map(s=>s.id+':'+s.rows.length), bc.quyen);
const r0=bc.sheets[0].rows[0]; console.log(r0.ten, r0.truoc, r0.th);
let s=await call('luu',c,'','',[{id:'b01',r:r0.r,k:'kh5',v:'200000'},{id:'b01',r:r0.r,k:'kh6',v:'250.000'},{id:'b01',r:r0.r,k:'lk5',v:'150000'},{id:'b01',r:r0.r,k:'lk6',v:'210000'},{id:'b01',r:r0.r,k:'u0',v:'5000'},{id:'b01',r:r0.r,k:'ld',v:'ghi chú'}]);
console.log(s.ok,s.loi); const r1=s.data.sheets[0].rows[0]; console.log(r1.chot, r1.th);
await assert.rejects(()=>call('luu',kb2,CDT,'',[{id:'b01',r:r0.r,k:'lk5',v:'1'}]),/đã gửi/);
const g=await call('guiBaoCao',c,''); console.log('gui',g.canhBao.slice(0,3), g.data.tt, g.data.quyen);
s=await call('luu',kb17,CDT,'',[{id:'b01',r:r0.r,k:'lk5',v:'1'}]); assert(s.loi.length&&/không thuộc phòng/.test(s.loi[0]));
s=await call('luu',kb2,CDT,'',[{id:'b01',r:r0.r,k:'lk5',v:'149000'}]); console.log(s.ok,s.loi);
await assert.rejects(()=>call('xacNhan',kb2,CDT,''),/chưa ghi lý do/);
await call('luu',kb2,CDT,'',[{id:'b01',r:r0.r,k:'ld',v:'Lệnh chi 1 tỷ chưa hạch toán'}]);
bc=await call('xacNhan',kb2,CDT,''); console.log(bc.xnKB.map(x=>x.pgd+':'+!!x.xn));
const lsb=await call('laySoBcdt',kb17,CDT,''); console.log('laySo',lsb.ok); if(lsb.ok){const ed=[];lsb.data.sheets.forEach(sh=>sh.rows.forEach(r=>{if(r.pgd==='Phòng giao dịch 17')ed.push({id:sh.id,r:r.r,k:'ld',v:'Theo số KBNN'})}));await call('luu',kb17,CDT,'',ed);}
bc=await call('xacNhan',kb17,CDT,'');
for (const p of bc.pgd) if(!['Phòng Nghiệp vụ 2','Phòng giao dịch 17'].includes(p)) { const t=await lg('KBNN - '+p); const b=await call('layBaoCao',t,CDT,''); console.log(p,b.quyen.kb,b.xnKB.map(x=>x.pgd+!!x.xn).join(),b.toi); await call('xacNhan',t,CDT,''); }
bc=await call('xacNhan',stc,CDT,''); console.log(bc.tt, bc.sheets[0].rows[0].chot.lk);
const th=await call('tongHop',c,'',''); console.log(th.du, th.sheets.map(x=>x.id+':'+x.rows.length), th.sheets[0].rows.slice(0,4).map(z=>z.loai+' '+z.stt+' '+z.ten+' '+z.lk[4]));
const x=await call('xuatExcel',c,'',''); assert(x.b64.length>1000); console.log(x.ten);
const tq=await call('tongQuan',qt,''); console.log(tq.dem, tq.ds.length);
const all=await call('xuatExcel',qt,'',''); assert(all.b64.length>1000);
// đề nghị sửa + trả lại
await call('deNghiSua',c,'','Sai số KHV'); bc=await call('traLai',stc,CDT,'','Đồng ý đề nghị sửa'); console.log(bc.tt, bc.ttRaw.ly_do, bc.quyen.nhap);
console.log('OK');
})().catch(e=>{console.error(e);process.exit(1)});
