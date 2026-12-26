import type { Agenda, Doa, Majelis, Ndy, PrayerSchedule, Session, SuratDetail, SuratMeta, TafsirItem } from "./api";
export class SdkRequestError extends Error {}
const err=(m:string)=>new SdkRequestError(m);
/* Data lokal (GitHub Pages = statis). Untuk database bersama antar pengguna,
   pakai skema di folder supabase/ lalu ganti fungsi-fungsi ini dengan query Supabase. */
const load=<T,>(k:string,f:T):T=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v) as T:f}catch{return f}};
const save=(k:string,v:unknown)=>localStorage.setItem(k,JSON.stringify(v));
const OFFICIAL_NDY:Ndy[]=[
 {id:1,title:"Bahagia mematuhi Allah Swt",body:"Ingat mati dan setia pada kebenaran."},
 {id:2,title:"Bersyukur, rendah hati dan sederhana",body:"Mensyukuri nikmat Allah dengan hati yang rendah dan hidup yang sederhana."},
 {id:3,title:"Patuh pemimpin dan taat peraturan",body:"Taat kepada pemimpin dan menaati peraturan yang berlaku."},
 {id:4,title:"Cinta ilmu dan suka diskusi",body:"Gemar menuntut ilmu dan berdiskusi untuk menambah pemahaman."},
 {id:5,title:"Suka membantu, melayani dan memudahkan orang lain",body:"Hadir untuk membantu, melayani, dan memudahkan urusan sesama."},
 {id:6,title:"Responsif, solutif dan tidak pemarah",body:"Cepat tanggap, mencari jalan keluar, dan menjaga emosi."},
 {id:7,title:"Pembersih, bersih diri dan bersih lingkungan",body:"Menjaga kebersihan diri dan lingkungan sekitar."}];
type Rec=Record<string,unknown>;
const asRec=(v:unknown):Rec=>v&&typeof v==="object"&&!Array.isArray(v)?v as Rec:{};
const asArr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const num=(v:unknown):number=>typeof v==="number"?v:Number(str(v))||0;
const strMap=(v:unknown):Record<string,string>=>{const o:Record<string,string>={};for(const[k,val]of Object.entries(asRec(v)))if(typeof val==="string"&&val)o[k]=val;return o};
const dataOf=(v:unknown):unknown=>{const r=asRec(v);return "data" in r?r.data:v};
async function fetchJson(url:string,source:string):Promise<unknown>{
 let res:Response; try{res=await fetch(url,{headers:{accept:"application/json"}})}catch{throw err(`Sumber ${source} sedang tidak terjangkau. Coba lagi sebentar lagi.`)}
 if(!res.ok)throw err(`Sumber ${source} sedang tidak terjangkau. Coba lagi sebentar lagi.`);
 return res.json();
}
async function tryJson(url:string):Promise<unknown|null>{try{const r=await fetch(url);return r.ok?await r.json():null}catch{return null}}
const cleanTime=(v:unknown)=>str(v).split(" ")[0].replace(":",".");
const valid=(t:{name:string;time:string}[])=>t.filter(x=>/^\d{1,2}\.\d{2}$/.test(x.time));
const MYQ:[string,string][]=[["imsak","Imsak"],["subuh","Subuh"],["terbit","Terbit"],["dhuha","Duha"],["dzuhur","Zuhur"],["ashar","Asar"],["maghrib","Maghrib"],["isya","Isya"]];
const ALA:[string,string][]=[["Imsak","Imsak"],["Fajr","Subuh"],["Sunrise","Terbit"],["Dhuhr","Zuhur"],["Asr","Asar"],["Maghrib","Maghrib"],["Isha","Isya"]];
const aladhanDate=(d:string)=>{const[y,m,dd]=d.split("-");return `${dd}-${m}-${y}`};
function aladhan(payload:unknown,lokasi:string):PrayerSchedule|null{
 const d=asRec(dataOf(payload));const tm=asRec(d.timings);
 const times=valid(ALA.map(([k,n])=>({name:n,time:cleanTime(tm[k])})));
 if(times.length<5)return null;
 const tz=str(asRec(d.meta).timezone);
 return{id:`aladhan:${lokasi}`,lokasi,daerah:tz?`Metode Kemenag · ${tz}`:"Metode Kemenag",tanggal:str(asRec(d.date).readable),times};
}
const toMeta=(v:unknown):SuratMeta=>{const r=asRec(v);return{nomor:num(r.nomor),nama:str(r.nama),namaLatin:str(r.namaLatin),jumlahAyat:num(r.jumlahAyat),tempatTurun:str(r.tempatTurun),arti:str(r.arti)}};
const isAdmin=()=>localStorage.getItem("bkmz_admin")==="1"||new URLSearchParams(location.search).get("admin")==="1";
export const client={
 async getSession():Promise<Session>{return{signedIn:true,isOwner:isAdmin()}},
 async listMajelis():Promise<Majelis[]>{return load<Majelis[]>("bkmz_majelis",[])},
 async saveMyMajelis(input:Omit<Majelis,"id"|"mine"|"updatedAt">):Promise<Majelis>{
   const list=load<Majelis[]>("bkmz_majelis",[]);const mine=list.find(m=>m.mine);
   const row:Majelis={...input,id:mine?.id??Date.now(),mine:true,updatedAt:new Date().toISOString()};
   save("bkmz_majelis",mine?list.map(m=>m.mine?row:m):[...list,row]);return row;},
 async deleteMyMajelis(){save("bkmz_majelis",load<Majelis[]>("bkmz_majelis",[]).filter(m=>!m.mine));return{ok:true}},
 async listAgenda():Promise<Agenda[]>{return load<Agenda[]>("bkmz_agenda",[])},
 async addAgenda(input:Omit<Agenda,"id">):Promise<Agenda>{const row={...input,id:Date.now()};save("bkmz_agenda",[row,...load<Agenda[]>("bkmz_agenda",[])]);return row},
 async deleteAgenda({id}:{id:number}){save("bkmz_agenda",load<Agenda[]>("bkmz_agenda",[]).filter(a=>a.id!==id));return{ok:true}},
 async listNdy():Promise<Ndy[]>{return load<Ndy[]>("bkmz_ndy",OFFICIAL_NDY)},
 async updateNdy({id,title,body}:Ndy):Promise<Ndy>{const list=load<Ndy[]>("bkmz_ndy",OFFICIAL_NDY).map(n=>n.id===id?{id,title,body}:n);save("bkmz_ndy",list);return{id,title,body}},
 async listSurat():Promise<SuratMeta[]>{const p=await fetchJson("https://equran.id/api/v2/surat","EQuran.id");return asArr(dataOf(p)).map(toMeta).filter(s=>s.nomor>=1)},
 async getSurat({nomor}:{nomor:number}):Promise<SuratDetail>{
   const p=await fetchJson(`https://equran.id/api/v2/surat/${nomor}`,"EQuran.id");const d=asRec(dataOf(p));
   const nav=(v:unknown)=>{const n=num(asRec(v).nomor);return n>=1&&n<=114?n:null};
   return{...toMeta(d),deskripsi:str(d.deskripsi).replace(/<[^>]*>/g,"").trim(),audioFull:strMap(d.audioFull),
     ayat:asArr(d.ayat).map(v=>{const r=asRec(v);return{nomor:num(r.nomorAyat),arab:str(r.teksArab),latin:str(r.teksLatin),indonesia:str(r.teksIndonesia),audio:strMap(r.audio)}}).filter(a=>a.nomor>=1),
     sebelumnya:nav(d.suratSebelumnya),selanjutnya:nav(d.suratSelanjutnya)};},
 async getTafsir({nomor}:{nomor:number}):Promise<TafsirItem[]>{
   const p=await fetchJson(`https://equran.id/api/v2/tafsir/${nomor}`,"EQuran.id");const d=asRec(dataOf(p));
   return asArr(d.tafsir).map(v=>{const r=asRec(v);return{ayat:num(r.ayat),teks:str(r.teks)}}).filter(t=>t.ayat>=1&&t.teks);},
 async listDoa():Promise<Doa[]>{
   const p=await fetchJson("https://equran.id/api/doa","EQuran.id");
   return asArr(dataOf(p)).map((v,i)=>{const r=asRec(v);const tag=r.tag??r.tags;return{
     id:str(r.id)||String(i+1),grup:str(r.grup)||str(r.group)||str(r.kategori),
     nama:str(r.nama)||str(r.judul)||str(r.title),arab:str(r.ar)||str(r.arab)||str(r.teksArab),
     latin:str(r.tr)||str(r.latin)||str(r.transliterasi),
     arti:str(r.idn)||str(r.arti)||str(r.terjemahan)||str(r.teksIndonesia),
     tentang:str(r.tentang)||str(r.sumber),
     tag:Array.isArray(tag)?tag.map(str).filter(Boolean):str(tag).split(",").map(t=>t.trim()).filter(Boolean)}})
     .filter(d=>d.nama&&(d.arab||d.arti));},
 async getPrayerByCity({city,date}:{city:string;date:string}):Promise<PrayerSchedule>{
   const search=await tryJson(`https://api.myquran.com/v2/sholat/kota/cari/${encodeURIComponent(city)}`);
   const rows=asArr(dataOf(search)).map(asRec).filter(r=>str(r.id));
   if(rows.length){const pick=rows.find(r=>str(r.lokasi).toLowerCase().includes(city.trim().toLowerCase()))??rows[0];
     const[y,m,d]=date.split("-");
     const payload=await tryJson(`https://api.myquran.com/v2/sholat/jadwal/${str(pick.id)}/${y}/${m}/${d}`);
     const data=asRec(dataOf(payload));const jadwal=asRec(data.jadwal);
     const times=valid(MYQ.map(([k,n])=>({name:n,time:cleanTime(jadwal[k])})));
     if(times.length>=5)return{id:`myquran:${str(pick.id)}`,lokasi:str(data.lokasi)||str(pick.lokasi)||city,
       daerah:str(data.daerah)?`${str(data.daerah)} · myQuran`:"myQuran",tanggal:str(jadwal.tanggal),times};}
   const p=await tryJson(`https://api.aladhan.com/v1/timingsByCity/${aladhanDate(date)}?city=${encodeURIComponent(city)}&country=Indonesia&method=20`);
   const s=aladhan(p,city);if(s)return s;
   throw err(`Kota/kabupaten "${city}" tidak ditemukan. Coba ejaan lain, misalnya Depok, Bekasi, atau Serang.`);},
 async getPrayerByCoords({lat,lng,date}:{lat:number;lng:number;date:string}):Promise<PrayerSchedule>{
   const p=await tryJson(`https://api.aladhan.com/v1/timings/${aladhanDate(date)}?latitude=${lat}&longitude=${lng}&method=20`);
   const s=aladhan(p,"Lokasi Anda");if(!s)throw err("Jadwal titik lokasi Anda belum terambil. Cari kota secara manual saja.");
   return s;},
};
