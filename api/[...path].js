const { neon } = require('@neondatabase/serverless');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');

const TABLES = {
  pigs:['pig_code','name','breed','gender','date_of_birth','current_weight','purchase_date','purchase_price','health_status','purpose','photo_url','notes'],
  health_records:['pig_id','observed_at','observation','symptoms','vet_diagnosis','medicine','treatment','recovery_status','medical_expense','notes'],
  vaccinations:['pig_id','vaccine_name','vaccination_date','next_due_date','status','notes'],
  feeding_records:['pig_id','feed_type','quantity_kg','feeding_date','feeding_time','cost_npr','notes'],
  weight_records:['pig_id','measured_at','weight_kg','notes'],
  breeding_records:['male_pig_id','female_pig_id','mating_date','pregnancy_status','expected_farrowing_date','actual_farrowing_date','piglets_born','piglets_surviving','notes'],
  financial_transactions:['transaction_type','category','amount_npr','transaction_date','description','pig_id'],
  marketplace_listings:['pig_id','title','breed','gender','age_months','weight_kg','asking_price_npr','province','district','contact_phone','description','photo_url','status'],
  notifications:['title','message','notification_type','due_at','is_read']
};
const REQUIRED = {pigs:['pig_code','breed','gender'],health_records:['observation'],vaccinations:['vaccine_name','vaccination_date'],feeding_records:['feed_type','quantity_kg'],weight_records:['pig_id','weight_kg'],breeding_records:['mating_date'],financial_transactions:['transaction_type','category','amount_npr'],marketplace_listings:['title','breed','asking_price_npr'],notifications:['title','message']};
const hash = v => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(v).digest('hex');
const email = v => String(v||'').trim().toLowerCase();
function send(res,status,data){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));}
function body(req){return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>1000000)reject(new Error('Request too large'));});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch(e){reject(new Error('Invalid JSON'));}});req.on('error',reject);});}
function recordId(req){
 const fromQuery=req.query&&req.query.id;
 if(fromQuery)return String(fromQuery).trim();
 try{return new URL(req.url||'/', 'http://localhost').searchParams.get('id')||'';}catch{return '';}
}
function getCookie(req){const parts=(req.headers.cookie||'').split(';');for(const p of parts){const i=p.indexOf('=');if(p.slice(0,i).trim()==='pigcare_session')return decodeURIComponent(p.slice(i+1));}return '';}
function setCookie(res,token,age){res.setHeader('Set-Cookie','pigcare_session='+encodeURIComponent(token)+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age);}
async function identity(db,req,tokenOverride){
 const token=tokenOverride||getCookie(req);if(!token)return null;
 const rows=(await db.query("SELECT u.id user_id,u.name,u.email,u.phone,u.preferred_language,f.id farm_id,f.name farm_name,f.province,f.district,f.municipality,f.address,f.phone farm_phone FROM public.sessions s JOIN public.users u ON u.id=s.user_id JOIN public.farm_memberships m ON m.user_id=u.id JOIN public.farms f ON f.id=m.farm_id WHERE s.token_hash=$1 AND s.expires_at>now() ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END,m.created_at LIMIT 1",[hash(token)])).rows;
 if(!rows.length)return null;const r=rows[0];return {user:{id:r.user_id,name:r.name,email:r.email,phone:r.phone,preferred_language:r.preferred_language},farm:{id:r.farm_id,name:r.farm_name,province:r.province,district:r.district,municipality:r.municipality,address:r.address,phone:r.farm_phone}};
}
module.exports=async function(req,res){
 const routeParts=req.query&&req.query.path;
 const fromQuery=Array.isArray(routeParts)?routeParts.join('/'):String(routeParts||'');
 const urlParts=String(req.url||'').split('?')[0].split('/').filter(Boolean);
 if(urlParts[0]==='api')urlParts.shift();
 const fromUrl=urlParts.join('/');
 const route=fromQuery||fromUrl;
 const path='/'+route.split('/').filter(Boolean).join('/');
 const method=req.method||'GET';
 if(method==='OPTIONS'){res.statusCode=204;res.setHeader('Allow','GET,POST,PATCH,DELETE,OPTIONS');return res.end();}
 if(!process.env.DATABASE_URL||!process.env.SESSION_SECRET)return send(res,503,{error:'Server setup is incomplete. Database configuration is required.'});
 const sql=neon(process.env.DATABASE_URL,{fullResults:true}); const db={query:(...args)=>sql.query(...args)};
 if(path==='/health'&&method==='GET'){try{const check=await db.query('SELECT 1 AS ok');return send(res,200,{status:'ok',database:Number(check.rows?.[0]?.ok)===1?'connected':'unknown'});}catch(e){console.error('PigCare health check failed:',e);return send(res,503,{status:'error',database:'unavailable'});}}
 try{
  if(path==='/auth/register'&&method==='POST'){
   const b=await body(req),name=String(b.name||'').trim(),mail=email(b.email),password=String(b.password||''),farmName=String(b.farm_name||'').trim();
   if(name.length<2||name.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)||password.length<10||password.length>200||farmName.length<2)return send(res,400,{error:'Enter a valid name, email, farm name and a password of at least 10 characters.'});
   if((await db.query('SELECT id FROM public.users WHERE email=$1',[mail])).rows.length)return send(res,409,{error:'An account with this email already exists.'});
   const u=(await db.query('INSERT INTO public.users(name,email,password_hash,phone) VALUES($1,$2,$3,$4) RETURNING id,name,email,phone,preferred_language',[name,mail,await bcrypt.hash(password,12),b.phone||null])).rows[0];
   const f=(await db.query('INSERT INTO public.farms(name,owner_user_id,phone) VALUES($1,$2,$3) RETURNING id,name,province,district,municipality,address,phone',[farmName,u.id,b.phone||null])).rows[0];
   await db.query("INSERT INTO public.farm_memberships(farm_id,user_id,role) VALUES($1,$2,'owner')",[f.id,u.id]);
   const token=crypto.randomBytes(32).toString('base64url');await db.query("INSERT INTO public.sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 days')",[u.id,hash(token)]);
   setCookie(res,token,2592000);return send(res,201,{user:u,farm:f});
  }
  if(path==='/auth/login'&&method==='POST'){
   const b=await body(req),mail=email(b.email),pass=String(b.password||'');const rows=(await db.query('SELECT id,password_hash FROM public.users WHERE email=$1',[mail])).rows;
   if(!rows.length||!(await bcrypt.compare(pass,rows[0].password_hash)))return send(res,401,{error:'Email or password is incorrect.'});
   const token=crypto.randomBytes(32).toString('base64url');await db.query("INSERT INTO public.sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 days')",[rows[0].id,hash(token)]);
   setCookie(res,token,2592000);return send(res,200,await identity(db,req,token));
  }
  if(path==='/auth/logout'&&method==='POST'){const token=getCookie(req);if(token)await db.query('DELETE FROM public.sessions WHERE token_hash=$1',[hash(token)]);setCookie(res,'',0);return send(res,200,{ok:true});}
  const who=await identity(db,req);
  if(path==='/auth/me'&&method==='GET')return who?send(res,200,who):send(res,401,{error:'Please sign in.'});
  if(!who)return send(res,401,{error:'Please sign in to access your farm.'});
  const farmId=who.farm.id,userId=who.user.id;
  if(path==='/farm'&&method==='GET')return send(res,200,{farm:who.farm});
  if(path==='/farm'&&method==='PATCH'){
   const b=await body(req),cols=['name','province','district','municipality','address','phone'],sets=[],vals=[];
   cols.forEach(k=>{if(Object.prototype.hasOwnProperty.call(b,k)){vals.push(b[k]||null);sets.push(k+'=$'+vals.length);}});
   if(sets.length){vals.push(farmId);await db.query('UPDATE public.farms SET '+sets.join(',')+',updated_at=now() WHERE id=$'+vals.length,vals);}
   const f=(await db.query('SELECT id,name,province,district,municipality,address,phone FROM public.farms WHERE id=$1',[farmId])).rows[0];return send(res,200,{farm:f});
  }
  const table=path.slice(1);if(!Object.prototype.hasOwnProperty.call(TABLES,table))return send(res,404,{error:'Endpoint not found.'});
  if(method==='GET'){
   const extra=table==='notifications'?' AND (user_id=$2 OR user_id IS NULL)':'';const vals=table==='notifications'?[farmId,userId]:[farmId];
   const rows=(await db.query('SELECT * FROM public.'+table+' WHERE farm_id=$1'+extra+' ORDER BY created_at DESC LIMIT 500',vals)).rows;return send(res,200,{items:rows});
  }
  if(method==='DELETE'){
   const id=recordId(req);if(!id)return send(res,400,{error:'Record ID is missing from the edit/delete request. Refresh the records and try again.'});
   const rows=(await db.query('DELETE FROM public.'+table+' WHERE id=$1 AND farm_id=$2 RETURNING id',[id,farmId])).rows;return rows.length?send(res,200,{ok:true}):send(res,404,{error:'Record not found.'});
  }
  if(method!=='POST'&&method!=='PATCH')return send(res,405,{error:'Method not allowed.'});
  const b=await body(req),data={};TABLES[table].forEach(k=>{if(Object.prototype.hasOwnProperty.call(b,k))data[k]=b[k]===''?null:b[k];});
  if(method==='POST'){
   const missing=(REQUIRED[table]||[]).filter(k=>data[k]===undefined||data[k]===null||data[k]==='');if(missing.length)return send(res,400,{error:'Required fields missing: '+missing.join(', ')});
   if(table==='notifications')data.user_id=userId;
   if(table==='marketplace_listings')data.seller_user_id=userId;
   const keys=Object.keys(data),cols=['farm_id'].concat(keys),vals=[farmId].concat(keys.map(k=>data[k])),ph=vals.map((v,i)=>'$'+(i+1)).join(',');
   const row=(await db.query('INSERT INTO public.'+table+'('+cols.join(',')+') VALUES('+ph+') RETURNING *',vals)).rows[0];return send(res,201,{item:row});
  }
  const id=recordId(req);if(!id)return send(res,400,{error:'Record ID is missing from the edit request. Refresh the records and try again.'});
  const keys=Object.keys(data);if(!keys.length)return send(res,400,{error:'No editable fields were provided.'});
  const vals=keys.map(k=>data[k]),set=keys.map((k,i)=>k+'=$'+(i+1)).join(',');vals.push(id,farmId);
  const row=(await db.query('UPDATE public.'+table+' SET '+set+(table==='marketplace_listings'?',updated_at=now()':'')+' WHERE id=$'+(vals.length-1)+' AND farm_id=$'+vals.length+' RETURNING *',vals)).rows[0];
  return row?send(res,200,{item:row}):send(res,404,{error:'Record not found.'});
 }catch(e){
  const m=String(e&&e.message||'');console.error('PigCare API request failed:',{path,method,code:e&&e.code,message:m});if(m.includes('duplicate key'))return send(res,409,{error:'An account or record with these details already exists.'});
  if(m.includes('violates check constraint')||m.includes('invalid input syntax'))return send(res,400,{error:'Please check the values entered.'});
  if(m.includes('password')||m.includes('hash'))return send(res,500,{error:'The account security service could not complete this request.'});
  return send(res,500,{error:'The server could not complete the request. Please try again.',reference:e&&e.code?String(e.code):'SERVER_ERROR'});
 }
};