const $=id=>document.getElementById(id)
const api='https://photo-guesser-api.lvtm-pal.workers.dev/questions'
const sample={id:'demo',place:'東京都港区・東京タワー',lat:35.65858,lng:139.74543,author:'練習問題',count:1,hints:['関東地方です','港区の展望台から撮影','高さ333 mの電波塔です']}
const image=(q,i)=>q.id==='demo'?'https://upload.wikimedia.org/wikipedia/commons/8/8f/View_seen_from_Tokyo_Tower.JPG':`https://raw.githubusercontent.com/drkamoshika/photo-guesser/main/photos/${q.id}/${i}.jpg`
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const date=q=>q.created?new Date(q.created).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'})+' JST':'撮影地点を当ててみよう'
const code=q=>q.id==='demo'?'DEMO':'#'+q.id.slice(0,6).toUpperCase()
function distance(a,b){
  const r=Math.PI/180
  const h=Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lng-b.lng)*r/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
const fmt=d=>Math.round(d)<1000?[Math.round(d),'m']:[(d/1000).toFixed(d>=100000?0:2),'km']
function read(k){try{return JSON.parse(localStorage.getItem('pg:'+k))}catch{return null}}
function save(k,v){try{localStorage.setItem('pg:'+k,JSON.stringify(v))}catch{toast('この端末に履歴を保存できませんでした')}}
let list=[],timer,map,busy=false
function toast(t){clearTimeout(timer);$('toast').textContent=t;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,4000)}
function go(route=''){if(!busy){if(location.hash.slice(1)===route)render();else location.hash=route}}
async function share(q,text='この写真、どこで撮った？'){
  const url=location.href.split('#')[0]+'#q/'+q.id
  try{if(navigator.share)await navigator.share({text,url})
    else{await navigator.clipboard.writeText(text+'\n'+url);toast('コピーしました')}
  }catch(e){if(e.name!=='AbortError')prompt('問題のリンク',url)}
}
let activeViewer
function render(){
  activeViewer?.destroy();activeViewer=null
  if(map){map.remove();map=null}
  window.scrollTo(0,0)
  const [route,id]=location.hash.slice(1).split('/')
  const q=[...list,sample].find(x=>x.id===id)
  $('nav').textContent=route?'ホームへ':'出題する ＋'
  $('nav').onclick=()=>go(route?'':'new')
  if(route==='new')return create()
  if(route==='q'&&q)return play(q)
  if(route==='result'&&q&&read(q.id))return result(q,read(q.id))
  if(route==='q')toast('問題を読み込めませんでした')
  const home=route!=='list'
  $('main').innerHTML=(home?$('cover').innerHTML:'<h1>挑戦する</h1>')+`
    <div class="row"><h2>${home?'最近の投稿':'問題一覧'}　<small>${list.length} 問</small></h2>
    ${home?'<button class="plain" onclick="go(\'list\')">すべて見る →</button>':'<select aria-label="絞り込み" id="filter"><option>すべて</option><option>未挑戦</option><option>挑戦済み</option></select>'}</div>
    <div id="cards" class="grid"></div>`
  function draw(){
    const f=$('filter')?.selectedIndex||0
    const data=(home?list.slice(0,3):list).concat(sample).filter(q=>!f||!!read(q.id)===(f===2))
    $('cards').innerHTML=data.map(q=>{
      const a=read(q.id)
      return `<button class="card" data-q="${esc(q.id)}"><img loading="lazy" alt="" src="${image(q,0)}"><span class="badge">${a?'挑戦済み · '+fmt(a.d).join(' '):code(q)}</span><section>${esc(q.author)}${q.count>1?' · '+q.count+'枚':''}<small>${date(q)}</small></section></button>`
    }).join('')||'<p>該当する問題はありません。</p>'
    for(const card of document.querySelectorAll('.card'))card.onclick=()=>go('q/'+card.dataset.q)
  }
  if(!home)$('filter').onchange=draw
  draw()
}
function makeMap(id,choose){
  if(!window.L){toast('地図を読み込めません。再読み込みしてください');return}
  map=L.map(id,{minZoom:2,worldCopyJump:true}).setView([36,138],5)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
  if(!choose)return
  let marker
  function point(p){
    if(Math.abs(p.lat)>85.05113)return
    if(!marker)marker=L.marker(p,{draggable:true}).addTo(map).on('dragend',()=>point(marker.getLatLng()))
    marker.setLatLng(p);choose(p.wrap())
  }
  map.on('click',e=>point(e.latlng))
  return point
}
function photoViewer(){
  const frame=$('stage'),box=$('lens'),img=$('photo'),points=new Map()
  let z=1,x=0,y=0,fit=0,tap,pinch,lastTap=0,safari=0
  const clamp=(v,n)=>Math.max(-n,Math.min(v,n))
  function draw(){
    const w=box.clientWidth,h=box.clientHeight
    if(!w||!h)return
    if(img.naturalWidth){
      const f=Math.min(w/img.naturalWidth,h/img.naturalHeight)
      if(fit&&fit!==f){x*=f/fit;y*=f/fit}
      fit=f
      x=clamp(x,Math.max(0,(img.naturalWidth*f*z-w)/2))
      y=clamp(y,Math.max(0,(img.naturalHeight*f*z-h)/2))
    }
    img.style.transform=`translate3d(${x}px,${y}px,0) scale(${z})`
    box.classList.toggle('panning',z>1)
    $('scale').textContent=Number(z.toFixed(1))+'×'
    $('minus').disabled=$('reset').disabled=z===1
    $('plus').disabled=z===10
  }
  const zero={x:0,y:0}
  function zoom(value,from=zero,to=from){
    const next=Math.max(1,Math.min(10,value))
    x=to.x+(x-from.x)*next/z
    y=to.y+(y-from.y)*next/z
    z=next;draw()
  }
  function pos(e){
    const r=box.getBoundingClientRect()
    return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}
  }
  function pair(){
    const [a,b=a]=points.values()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  box.onpointerdown=e=>{
    if(e.button!==0||points.size>=2)return
    box.setPointerCapture(e.pointerId)
    const p=pos(e)
    points.set(e.pointerId,p)
    tap=points.size===1?{...p,time:e.timeStamp}:null
    if(!tap){lastTap=0;pinch={origin:pair(),z,x,y}}
  }
  box.onpointermove=e=>{
    if(!points.has(e.pointerId))return
    const old=pair(),p=pos(e)
    points.set(e.pointerId,p)
    const now=pair()
    if(tap&&Math.hypot(p.x-tap.x,p.y-tap.y)>5)tap=null
    if(points.size===2){
      x=pinch.x;y=pinch.y;z=pinch.z
      zoom(z*now.d/pinch.origin.d,pinch.origin,now)
    }else zoom(z,old,now)
  }
  box.onpointerup=e=>{
    if(!points.delete(e.pointerId))return
    if(tap&&e.timeStamp-tap.time<400){
      if(z===1)zoom(2.5,tap,zero)
      else if(lastTap&&e.timeStamp-lastTap<320)zoom(1)
      else zoom(z,tap,zero)
      lastTap=e.timeStamp
    }
    tap=null
  }
  box.onpointercancel=box.onlostpointercapture=e=>{if(points.delete(e.pointerId))tap=null}
  box.addEventListener('wheel',e=>{
    e.preventDefault()
    if(!safari)zoom(z*Math.exp(clamp(-e.deltaY*(e.deltaMode?0.07:e.ctrlKey?0.014:0.003),0.6)),pos(e))
  },{passive:false})
  // Safari trackpad gestures. Touchscreens already use two pointer events.
  box.addEventListener('gesturestart',e=>{e.preventDefault();safari=z})
  box.addEventListener('gesturechange',e=>{
    e.preventDefault()
    if(safari&&points.size===0)zoom(safari*e.scale,Number.isFinite(e.clientX)?pos(e):zero)
  })
  box.addEventListener('gestureend',e=>{e.preventDefault();safari=0})
  $('plus').onclick=()=>zoom(z*1.5)
  $('minus').onclick=()=>zoom(z/1.5)
  $('reset').onclick=()=>zoom(1)
  $('expand').onclick=()=>{
    const wide=frame.classList.toggle('wide')
    $('expand').textContent=wide?'閉じる':'全画面'
    $('expand').setAttribute('aria-pressed',wide)
    for(const el of document.querySelectorAll('header,main > :not(#stage)'))el.inert=wide
    box.focus({preventScroll:true});draw()
  }
  frame.onkeydown=e=>{
    if(e.key==='Escape'&&frame.classList.contains('wide'))$('expand').click()
    else if(e.key==='+'||e.key==='=')zoom(z*1.5)
    else if(e.key==='-')zoom(z/1.5)
    else if(e.key==='0')zoom(1)
    else if(e.key.startsWith('Arrow')){
      x+=e.key==='ArrowLeft'?45:e.key==='ArrowRight'?-45:0
      y+=e.key==='ArrowUp'?45:e.key==='ArrowDown'?-45:0
      draw()
    }else return
    e.preventDefault()
  }
  const observer=new ResizeObserver(draw)
  observer.observe(box)
  img.onload=draw
  return {reset(){fit=x=y=lastTap=0;zoom(1)},destroy(){observer.disconnect();document.querySelector('header').inert=false}}
}
function play(q){
  const help=matchMedia('(pointer:coarse)').matches?'タップ・ピンチで拡大、ドラッグで移動。':'クリック・ホイールで拡大、ドラッグで移動。'
  let pin,used=0,i=1
  $('main').innerHTML=`<div class="row"><b>${code(q)} · ${esc(q.author)}</b><button id="link">問題を共有</button></div>
    <div id="stage">
      <div id="lens" tabindex="0" aria-label="問題写真の拡大と移動"><img id="photo" draggable="false" alt="問題写真"></div>
      <div id="zoomBar"><button id="minus" aria-label="縮小">−</button><span id="scale">1×</span><button id="plus" aria-label="拡大">＋</button>
      <button id="reset">全体</button><button id="expand" aria-pressed="false">全画面</button></div></div>
    <div id="guess" hidden class="map playmap"></div>
    <div class="row" id="tools"><button id="next">次の写真</button><button id="hint">ヒント</button></div>
    <div id="clues" hidden class="notice"></div>
    <p id="how" class="muted" style="margin-top:12px">${help}</p>
    <div class="actions"><button id="toggle" class="primary">地図を開く →</button><button hidden class="primary" disabled id="send">ここで回答</button></div>
    <p><small>${q.id==='demo'?'Photo · Tokumeigakarinoaoshima / CC0':date(q)}</small></p>`
  $('link').onclick=()=>share(q)
  activeViewer=photoViewer()
  function show(){
    activeViewer.reset()
    $('photo').src=image(q,i);$('next').hidden=q.count===1;$('next').textContent=i+' / '+q.count+'　次へ'
  }
  show()
  $('next').onclick=()=>{i=i%q.count+1;show()}

  function hints(){
    $('hint').disabled=used===q.hints.length;$('hint').textContent=q.hints.length?'ヒント '+used+'/'+q.hints.length:'ヒントなし'
    $('clues').hidden=!used;$('clues').innerHTML=q.hints.slice(0,used).map((h,j)=>`${j+1}. ${esc(h)}`).join('<br>')
  }
  hints();$('hint').onclick=()=>{used++;hints()}
  $('toggle').onclick=()=>{
    const open=$('guess').hidden
    $('stage').hidden=$('tools').hidden=open;$('guess').hidden=$('send').hidden=!open
    $('toggle').textContent=open?'← 写真に戻る':'地図を開く →'
    $('toggle').classList.toggle('primary',!open)
    $('how').textContent=open?'地図をタップしてピンを置き、ドラッグで調整できます。':help
    if(open){if(!map)makeMap('guess',p=>{pin=p;$('send').disabled=false});else map.invalidateSize()}
  }
  $('send').onclick=()=>{
    if(!pin||!confirm('この位置で回答しますか？'))return
    const a={lat:pin.lat,lng:pin.lng,d:distance(q,pin),used}
    save(q.id,a)
    history.pushState(null,'','#result/'+q.id);map.remove();map=null;activeViewer?.destroy();activeViewer=null;result(q,a)
  }
}
function result(q,a){
  window.scrollTo(0,0)
  const [n,u]=fmt(a.d)
  $('main').innerHTML=`<div class="panel"><div class="score"><span class="tag">PHOTO GUESSER　/　${code(q)}</span>
    <img src="${image(q,1)}" alt="問題写真" style="display:block;width:100%;height:clamp(120px,25dvh,245px);object-fit:contain;margin:12px auto 16px;border-radius:12px;background:#112628">
    正解までの距離<br><strong>${n}</strong> <b>${u}</b><br>
    <small>ヒント ${a.used} / ${q.hints.length}</small></div>
    <details id="detail"><summary>正解と回答位置を見る</summary><p></p><b style="color:#b83926">● 正解　${esc(q.place)}</b><br>
    ${q.lat.toFixed(5)}, ${q.lng.toFixed(5)}<br><b style="color:#165ea0">● あなたの回答</b><br>${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}
    <div class="map" id="answer"></div></details>
    <div class="actions"><button id="share">結果を共有</button><button class="primary" onclick="go('list')">次の問題へ</button></div>
    <small>共有するのは距離と問題リンクだけです。</small></div>`
  $('share').onclick=()=>share(q,'正解まで '+n+' '+u+'！')
  $('detail').ontoggle=()=>{
    if(!$('detail').open)return
    if(map)return map.invalidateSize()
    makeMap('answer')
    const line=[[q.lat,q.lng],[a.lat,a.lng+360*Math.round((q.lng-a.lng)/360)]]
    map.fitBounds(line,{padding:[34,34],maxZoom:18})
    L.polyline(line,{color:'#24394c',dashArray:'6 6'}).addTo(map)
    line.forEach((p,i)=>L.circleMarker(p,{radius:i?7:11,color:'white',fillColor:i?'#165ea0':'#d1442d',fillOpacity:1,weight:2}).addTo(map))
  }
}
async function encode(file,size,limit){
  const img=new Image(),url=URL.createObjectURL(file)
  try{
    img.src=url;await img.decode()
    const c=document.createElement('canvas')
    let ratio=Math.min(1,size/Math.max(img.width,img.height))
    for(let i=0;i<6;i++){
      c.width=Math.max(1,Math.round(ratio*img.width));c.height=Math.max(1,Math.round(ratio*img.height))
      c.getContext('2d').drawImage(img,0,0,c.width,c.height)
      const data=c.toDataURL('image/jpeg',.85).split(',')[1]
      if(data&&data.length<=limit)return data
      ratio*=.78
    }
    throw Error()
  }finally{URL.revokeObjectURL(url)}
}
function create(){
  let pin,photos=[],thumb
  $('main').innerHTML=`<form class="panel" id="form">
  <span class="tag">NEW QUESTION</span><h1>写真を出題する</h1>
  <label for="files">同じ場所から撮った写真（1〜5枚）</label>
  <input id="files" required type="file" multiple accept="image/*"><div id="preview"></div>
  <label for="author">ニックネーム</label><input id="author" maxlength="32" required>
  <label>正解の位置</label><p id="coords" class="muted">地図をタップしてピンを置いてください。</p>
  <div class="map" id="pick"></div>
  <label for="place">正解の地名</label><input id="place" placeholder="例　秋田県横手市 横手駅西口" maxlength="120" required>
  <label for="hint1">ヒント（任意）</label>${[1,2,3].map(i=>`<input id="hint${i}" maxlength="160" placeholder="ヒント ${i}">`).join('')}
  <label for="password">投稿用の合言葉</label><input type="password" id="password" required autocomplete="off">
  <div class="notice">写真・地名・正解座標はGitHubで一般公開され、履歴に残ります。写真の位置情報などのメタデータは取り除きます。</div>
  <button class="primary" id="post" disabled>問題を公開する</button></form>`
  $('author').value=read('author')||''
  const ready=()=>{$('post').disabled=!pin||!photos.length||busy}
  const point=makeMap('pick',p=>{pin=p;$('coords').textContent=p.lat.toFixed(6)+', '+p.lng.toFixed(6)+'　ピンを移動して調整できます';ready()})
  $('files').onchange=async e=>{
    const files=[...e.target.files],preview=$('preview')
    photos=[];ready();preview.textContent=''
    if(!files.length||files.length>5){toast('写真は1〜5枚選んでください');return}
    e.target.disabled=true;preview.textContent='写真を準備中…'
    try{
      const tmp=[]
      for(const f of files)tmp.push(await encode(f,2200,1800000))
      thumb=await encode(files[0],480,250000)
      if(!preview.isConnected)return
      preview.innerHTML=tmp.map(p=>`<img alt="投稿予定の写真" src="data:image/jpeg;base64,${p}">`).join('')
      if(!pin&&window.exifr&&point){
        const gps=await exifr.gps(files[0]).catch(()=>null)
        if(preview.isConnected&&gps&&!pin&&Number.isFinite(gps.latitude)&&Number.isFinite(gps.longitude)){
          const p=L.latLng(gps.latitude,gps.longitude)
          map.setView(p,16);point(p)
        }
      }
      photos=tmp
    }catch{preview.textContent='写真を開けません。JPEGまたはPNGでお試しください。'}
    finally{e.target.disabled=false;if(preview.isConnected)ready()}
  }
  $('form').onsubmit=async e=>{
    e.preventDefault()
    if(!pin||!photos.length||busy)return
    const val=id=>$(id).value.trim()
    const author=val('author'),place=val('place')
    if(!author||!place)return toast('地名とニックネームを入力してください')
    if(!confirm('写真と正解位置を一般公開します。よろしいですか？'))return
    busy=true;ready();$('post').textContent='公開中…'
    try{
      const body={author,place,lat:pin.lat,lng:pin.lng,hints:[1,2,3].map(i=>val('hint'+i)).filter(Boolean),photos,thumb,password:$('password').value}
      const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      const q=await res.json()
      if(!res.ok){toast(q.error||'投稿に失敗しました');return}
      save('author',author);list.unshift(q);busy=false
      location.replace('#q/'+q.id);toast('公開しました。「問題を共有」から友達に送れます。')
    }catch{toast('通信を確認し、問題一覧に反映されたか確認してください')}
    finally{busy=false;if($('post')){$('post').textContent='問題を公開する';ready()}}
  }
}
async function start(){
  for(const url of [api,'questions.json']){
    try{
      const res=await fetch(url,{cache:'no-store'})
      if(!res.ok)continue
      const data=await res.json()
      if(Array.isArray(data)){list=data;break}
    }catch{}
    if(url==='questions.json')toast('一覧を取得できません。再読み込みしてください')
  }
  window.onhashchange=render;render()
}
start()
