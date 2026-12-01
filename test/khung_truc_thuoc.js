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
  assert.strictEqual(bad,0,'thêm dòng trực thuộc làm lệch biểu'); console.log('Kiểm thử khung trực thuộc đạt.');
})().catch(e=>{console.error(e);process.exit(1)});
