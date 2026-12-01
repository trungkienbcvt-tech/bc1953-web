// Kiểm thử: thêm đơn vị trực thuộc (khối tỉnh và khối xã) vào khung không được làm lệch các dòng khác của biểu đối chiếu THBC / tình trạng gửi BC.
const assert=require('assert');
const db=require('../lib/db')(); const {seed}=require('../lib/seed'); const raw=require('../seed/raw.json');
(async()=>{
  const codes=await seed(db,raw), ma=(t)=>codes.find((c)=>c.ten===t).ma;
  const L=require('../lib/logic'), BT=require('../lib/bieutong'), DD=require('../lib/dmdyn'), DM=require('../lib/dmcdt.json');
  const lg=async(n)=>(await L.dangNhap(n,ma(n))).token;
    const names=codes.map(c=>c.ten); 
  const thTen=names.find(n=>/THBC/.test(n)); const tokTh=await lg(thTen);
  const pg={}; for(const g of ['Phòng giao dịch 19','Phòng giao dịch 20','Phòng giao dịch 23']) pg[g]=await lg(g);
  const sig=(r)=>r.rows.map(x=>[x.k,x.a,x.b,x.c,x.lv,x.st||'',Math.round((x.lk||0)*1000)/1000,Math.round((x.tlk||0)*1000)/1000,x.ttl||''].join('¦'));
  const TT=require('../lib/tinhtrang'); const run=async()=>{const o={};o.full=await BT.bieuTong(tokTh,'');for(const g in pg)o[g]=await BT.bieuTong(pg[g],'');o['TT full']=await TT.tinh(tokTh,'');o['TT 19']=await TT.tinh(pg['Phòng giao dịch 19'],'');return o;};
  const base=await run();
  const rows=[
   ['1','Khối tỉnh','Trung tâm Phát triển quỹ đất tỉnh Tuyên Quang','Chi nhánh phát triển quỹ đất khu vực Chiêm Hoá','',false,10,{'Phòng giao dịch số 19':10}],
   ['2','Khối xã, phường','Xã Thượng Lâm','Phòng Kinh tế xã Thượng Lâm','',false,15,{'Phòng giao dịch số 19':15}],
   ['3','Khối xã, phường','Xã Thượng Lâm','Văn phòng HĐND và UBND xã Thượng Lâm','',false,26,{'Phòng giao dịch số 19':26}],
   ['4','Khối xã, phường','Xã Hoàng Su Phì','Phòng Kinh tế xã Hoàng Su Phì','',false,3,{'Phòng giao dịch số 23':3}],
  ];
  const arr=DD.xay(rows,BT); DM.splice(0,DM.length,...arr);
  console.log('DM',DM.length,'tt rows',DM.filter(o=>o.tt).map(o=>o.b+'|'+o.c).join(' ; '));
  const mut=await run();
  let bad=0;
  for(const k of Object.keys(base)){
    const a=sig(base[k]), b=sig(mut[k]);
    // so sánh theo khóa b|c: các dòng có ở cả hai phải giống nhau (trừ n)
    const ma=new Map(a.map(s=>[s.split('¦').slice(2,4).join('|'),s])), mb=new Map(b.map(s=>[s.split('¦').slice(2,4).join('|'),s]));
    let diff=0; ma.forEach((s,key)=>{ if(!mb.has(key)){console.log(k,'MẤT dòng',key);diff++;} else if(mb.get(key)!==s){console.log(k,'KHÁC',key,'\n  trước',s,'\n  sau  ',mb.get(key));diff++;} });
    mb.forEach((s,key)=>{ if(!ma.has(key)){console.log(k,'DÒNG MỚI',key);} });
    console.log(k,'dòng trước',a.length,'sau',b.length,'khác',diff); bad+=diff;
  }
  // Chủ đầu tư đang 1 dòng nay giao dịch thêm ở phòng khác (vd. Sở Tài chính: Nghiệp vụ 2 + PGD20): thành nhóm, tổng không đổi
  DM.splice(0,DM.length,...DD.BASE.map((o)=>JSON.parse(JSON.stringify(o))));
  const arr2=DD.xay([['9','Khối tỉnh','Sở Tài chính tỉnh Tuyên Quang','','',false,4,{'Phòng giao dịch số 20':1,'Phòng Nghiệp vụ 2':3}]],BT); DM.splice(0,DM.length,...arr2);
  const g=arr2.findIndex((o)=>o.kids&&/Sở Tài chính/.test(o.b)); assert(g>=0,'Sở Tài chính thành nhóm'); assert.deepStrictEqual([arr2[g+1].b,arr2[g+1].c,arr2[g+2].b,arr2[g+2].c],['Giao dịch tại','Phòng Nghiệp vụ 2','Giao dịch tại','Phòng giao dịch 20']); assert.strictEqual(arr2[g+1].a,arr2[g].a+'.1'); assert.strictEqual(arr2[g+2].a,arr2[g].a+'.2');
  const m2=await run();
  for(const k of ['full','Phòng giao dịch 19','Phòng giao dịch 20','Phòng giao dịch 23']){
    const tb=(r)=>r.rows.filter((x)=>x.k==='tot'||x.k==='khoi').map((x)=>x.b+'¦'+Math.round((x.lk||0)*1000)+'¦'+Math.round((x.tlk||0)*1000)).join('|');
    assert.strictEqual(tb(m2[k]),tb(base[k]),'tổng và tổng khối không đổi: '+k);
  }
  assert.strictEqual(m2.full.rows.length,base.full.rows.length+2,'thêm đúng 1 dòng nhóm và 1 dòng giao dịch tại');
  // Cảnh báo lệch khi trình báo cáo phải thống nhất với màn hình Đối chiếu THBC (đơn vị trực thuộc gộp vào xã), không báo từng đơn vị trực thuộc
  { DM.splice(0,DM.length,...arr.map((o)=>o));
    const ky=(await BT.bieuTong(tokTh,'')).ky0, TB=require('../lib/thbc'), D=require('../lib/db')();
    await D.q('DELETE FROM thbc_cdt WHERE ky=$1',[ky]);
    await D.q('INSERT INTO thbc_cdt (ky,khoa,ten,pgd,lk,th) VALUES ($1,$2,$3,$4,$5,$6)',[ky,BT.chuan('Phòng Kinh tế xã Thượng Lâm')+'|Phòng giao dịch 19','Phòng Kinh tế xã Thượng Lâm','Phòng giao dịch 19',777,null]);
    for (const g of ['Phòng giao dịch 19',null]) { const tk=g?pg[g]:tokTh, r=await BT.bieuTong(tk,''), cb=await TB.canhBao(tk,'');
      const want=r.rows.filter((x)=>x.k==='row'&&x.n!=null&&x.ttl&&x.ttl!=='khop').map((x)=>(x.ten||x.b)+'|'+x.c).sort(), got=cb.ds.map((x)=>x.ten+'|'+x.pgd).sort();
      assert.deepStrictEqual(got,want,'cảnh báo lệch khác màn hình đối chiếu: '+(g||'toàn tỉnh')); assert(!got.some((x)=>/^Phòng Kinh tế xã Thượng Lâm\|/.test(x)),'không báo riêng đơn vị trực thuộc'); }
    await D.q('DELETE FROM thbc_cdt WHERE ky=$1',[ky]);
    DM.splice(0,DM.length,...DD.BASE.map((o)=>JSON.parse(JSON.stringify(o)))); }
  // Quy tắc khớp: nghiêm (làm tròn bằng nhau) cho PGD chưa gửi; PGD trong danh sách 'bt:dscu' giữ dung sai ±1 triệu
  { const ky=(await BT.bieuTong(tokTh,'')).ky0, D=require('../lib/db')(), G='Phòng giao dịch 19';
    const r0=await BT.bieuTong(pg[G],''); const x0=r0.rows.find((x)=>x.k==='row'&&x.n>0&&x.c===G); assert(x0,'cần 1 dòng PGD19');
    const kh=BT.chuan(x0.ten)+'|'+G;
    await D.q('DELETE FROM thbc_cdt WHERE ky=$1',[ky]); await D.q('INSERT INTO thbc_cdt (ky,khoa,ten,pgd,lk,th) VALUES ($1,$2,$3,$4,$5,$6)',[ky,kh,x0.ten,G,x0.lk-40,null]);
    const tt=async()=>(await BT.bieuTong(pg[G],'')).rows.find((x)=>x.k==='row'&&x.n>0&&x.c===G&&x.ten===x0.ten).ttl;
    await D.q('DELETE FROM kv WHERE k=$1',['bt:dscu:'+ky]); assert.notStrictEqual(await tt(),'khop','lệch 40 phải báo lệch');
    { const f=await BT.bieuTong(tokTh,''), ds=f.rows.filter((x)=>x.k==='row'&&x.n!=null&&x.ttl&&x.ttl!=='khop'), tot=f.rows.find((x)=>x.k==='tot');
      assert(ds.length>=1); assert(Math.abs(tot.dlk-ds.reduce((a,x)=>a+x.dlk,0))<1e-6,'tổng cộng = tổng chênh các dòng lệch'); assert.notStrictEqual(tot.ttl,'khop');
      f.rows.filter((x)=>x.k==='khoi'&&x.n!=null).forEach((kh)=>assert(['khop','thap','cao'].includes(kh.ttl))); }
    await D.q('INSERT INTO kv (k,v) VALUES ($1,$2)',['bt:dscu:'+ky,JSON.stringify([G])]); assert.notStrictEqual(await tt(),'khop','PGD trong danh sách giữ dung sai cũ vẫn báo lệch khi chênh lớn');
    await D.q('DELETE FROM kv WHERE k=$1',['bt:dscu:'+ky]); await D.q('UPDATE thbc_cdt SET lk=$1 WHERE ky=$2 AND khoa=$3',[x0.lk-0.3,ky,kh]); assert.strictEqual(await tt(),'khop','chênh 0,3 nằm trong sai số làm tròn'); await D.q('UPDATE thbc_cdt SET lk=$1 WHERE ky=$2 AND khoa=$3',[x0.lk-1.4,ky,kh]); assert.strictEqual(await tt(),'khop','chênh ±1 không báo lệch'); await D.q('UPDATE thbc_cdt SET lk=$1 WHERE ky=$2 AND khoa=$3',[x0.lk-2.2,ky,kh]); assert.notStrictEqual(await tt(),'khop','chênh 2,2 phải báo lệch');
    await D.q('DELETE FROM kv WHERE k=$1',['bt:dscu:'+ky]); await D.q('DELETE FROM thbc_cdt WHERE ky=$1',[ky]); }
  // Ghi chú nhập ở biểu chi tiết tự hiện ở Đối chiếu THBC; ghi chú nhập tay ở Đối chiếu được ưu tiên
  { const D=require('../lib/db')(), G='Phòng giao dịch 19', c=await L._.chonKy(''), all=await L._.nap(c);
    const r0=await BT.bieuTong(pg[G],''), x0=r0.rows.find((x)=>x.k==='row'&&x.n>0&&x.c===G&&x.ten); assert(x0);
    const z=all.b01.find((y)=>y.d.pgd===G&&BT.chuan(y.d.b)===BT.chuan(x0.ten)); assert(z,'cần dòng b01 của '+x0.ten);
    await D.q('INSERT INTO cells (ky,bid,r,c,n,t) VALUES ($1,$2,$3,$4,NULL,$5) ON CONFLICT (ky,bid,r,c) DO UPDATE SET t=excluded.t, n=NULL',[c.ky,'b01',z.d.r,11,'Ghi thử biểu 01']);
    const gcOf=async()=>(await BT.bieuTong(pg[G],'')).rows.find((x)=>x.k==='row'&&x.c===G&&x.ten===x0.ten).gc;
    assert.strictEqual(await gcOf(),'Ghi thử biểu 01','ghi chú ở biểu chi tiết phải hiện ở Đối chiếu');
    await BT.btGhiChu(pg[G],'',BT.gcKey(x0),'Ghi chú tại đối chiếu'); assert.strictEqual(await gcOf(),'Ghi chú tại đối chiếu');
    await BT.btGhiChu(pg[G],'',BT.gcKey(x0),''); assert.strictEqual(await gcOf(),'Ghi thử biểu 01');
    await D.q('DELETE FROM cells WHERE ky=$1 AND bid=$2 AND r=$3 AND c=$4',[c.ky,'b01',z.d.r,11]); }
  // Thêm phòng giao dịch vào nhóm có sẵn: STT tiếp theo (22.1, 22.2 → 22.3), không để trống
  DM.splice(0,DM.length,...DD.BASE.map((o)=>JSON.parse(JSON.stringify(o))));
  const arr3=DD.xay([['8','Khối tỉnh','Trung tâm Phát triển quỹ đất tỉnh Tuyên Quang','','',false,3,{'Phòng Nghiệp vụ 2':3}]],BT);
  const q=arr3.findIndex((o)=>o.kids&&/Trung tâm Phát triển quỹ đất tỉnh/.test(o.b)); assert(q>=0);
  assert.deepStrictEqual(arr3.slice(q+1,q+4).map((o)=>o.a+'|'+o.c),[(arr3[q].a+'.1')+'|Phòng giao dịch 18',(arr3[q].a+'.2')+'|Phòng giao dịch 19',(arr3[q].a+'.3')+'|Phòng Nghiệp vụ 2']);
  DM.splice(0,DM.length,...arr3);
  assert.strictEqual(bad,0,'thêm dòng trực thuộc làm lệch biểu'); console.log('Kiểm thử khung trực thuộc đạt.');
})().catch(e=>{console.error(e);process.exit(1)});
