import { useState, useRef, useCallback, useEffect, useMemo } from "react";

const C = {
  bg:"#09090B", surface:"#111113", card:"#17171A", border:"#27272A",
  accent:"#C8A96E", accentDim:"#C8A96E28",
  text:"#E8E0D0", muted:"#6B6356",
  red:"#C05C5C", green:"#5C9E78", blue:"#5C82C0", purple:"#9B6BC0",
  wall:"#A09070", floor:"#161410", grid:"#1C1A16", WS:7,
};
const GRID=24, FT=0.5;
const snap=v=>Math.round(v/GRID)*GRID;
const uid=()=>Math.random().toString(36).slice(2,9);
const segLen=(a,b)=>Math.sqrt((b.x-a.x)**2+(b.y-a.y)**2);
const polyStr=pts=>pts.map(p=>`${p.x},${p.y}`).join(" ");
const ftToCell=ft=>Math.max(1,Math.round(ft/FT));

function polyArea(pts){
  let a=0;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++)a+=(pts[j].x+pts[i].x)*(pts[j].y-pts[i].y);
  return Math.abs(a/2);
}
function closestOnSeg(px,py,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy;
  if(!l2)return{t:0,dist:Math.hypot(px-ax,py-ay)};
  const t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/l2));
  return{t,dist:Math.hypot(px-(ax+t*dx),py-(ay+t*dy))};
}
function cornerWorld(f,cxf,cyf){
  const rad=(f.rotation||0)*Math.PI/180;
  const lx=cxf*f.w*GRID,ly=cyf*f.h*GRID;
  return{x:f.x+lx*Math.cos(rad)-ly*Math.sin(rad),y:f.y+lx*Math.sin(rad)+ly*Math.cos(rad)};
}
function hitF(f,px,py){
  const rad=-(f.rotation||0)*Math.PI/180;
  const cx=f.x+f.w*GRID/2,cy=f.y+f.h*GRID/2;
  const dx=px-cx,dy=py-cy;
  const lx=dx*Math.cos(rad)-dy*Math.sin(rad);
  const ly=dx*Math.sin(rad)+dy*Math.cos(rad);
  return Math.abs(lx)<=f.w*GRID/2&&Math.abs(ly)<=f.h*GRID/2;
}

const CAT=[
  {group:"Seating",items:[
    {type:"sofa",       label:"Sofa",        w:7, h:3, color:"#3D4D5C",icon:"🛋"},
    {type:"loveseat",   label:"Loveseat",    w:5, h:3, color:"#3D4D5C",icon:"🛋"},
    {type:"armchair",   label:"Armchair",    w:3, h:3, color:"#4A3D3D",icon:"🪑"},
    {type:"deskchair",  label:"Desk Chair",  w:2, h:2, color:"#3A3A4A",icon:"🪑"},
    {type:"diningchair",label:"Dining Chair",w:2, h:2, color:"#3D3530",icon:"🪑"},
  ]},
  {group:"Tables",items:[
    {type:"coffeetable",label:"Coffee Table",w:4, h:2, color:"#5C4C38",icon:"▭"},
    {type:"diningtable",label:"Dining Table",w:6, h:4, color:"#6B5B45",icon:"▭"},
    {type:"sidetable",  label:"Side Table",  w:2, h:2, color:"#4A3D30",icon:"▭"},
    {type:"desk",       label:"Desk",        w:6, h:3, color:"#4A4A30",icon:"🖥"},
  ]},
  {group:"Beds",items:[
    {type:"bed_king",   label:"King Bed",    w:10,h:10,color:"#2D4A5A",icon:"🛏"},
    {type:"bed_queen",  label:"Queen Bed",   w:8, h:10,color:"#2D4A5A",icon:"🛏"},
    {type:"bed_twin",   label:"Twin Bed",    w:6, h:10,color:"#2D4A5A",icon:"🛏"},
  ]},
  {group:"Storage",items:[
    {type:"wardrobe",   label:"Wardrobe",    w:6, h:2, color:"#3A3028",icon:"🚪"},
    {type:"dresser",    label:"Dresser",     w:5, h:2, color:"#4A3C2E",icon:"📦"},
    {type:"bookshelf",  label:"Bookshelf",   w:5, h:1, color:"#3E3226",icon:"📚"},
    {type:"tv_stand",   label:"TV Stand",    w:6, h:2, color:"#323232",icon:"📺"},
  ]},
  {group:"Lighting",items:[
    {type:"lamp_floor", label:"Floor Lamp",  w:1, h:1, color:"#5C5020",icon:"🪔"},
    {type:"lamp_table", label:"Table Lamp",  w:1, h:1, color:"#5C5020",icon:"💡"},
  ]},
  {group:"Other",items:[
    {type:"plant",      label:"Plant",       w:2, h:2, color:"#2D4A2D",icon:"🪴"},
    {type:"rug",        label:"Area Rug",    w:8, h:6, color:"#6B4545",icon:"▭",isRug:true},
    {type:"bathtub",    label:"Bathtub",     w:5, h:10,color:"#3A4A5A",icon:"🛁"},
    {type:"toilet",     label:"Toilet",      w:3, h:4, color:"#454545",icon:"🚽"},
    {type:"sink",       label:"Sink",        w:3, h:3, color:"#454545",icon:"🚿"},
  ]},
];

const WALL_EL_TYPES=[
  {type:"door",   label:"Door",   icon:"🚪",color:C.accent},
  {type:"window", label:"Window", icon:"🪟",color:C.blue},
  {type:"archway",label:"Archway",icon:"⌒", color:"#9B8560"},
  {type:"closet", label:"Closet", icon:"👔",color:C.purple},
];

const CORNERS=[
  {cxf:0,cyf:0,axf:1,ayf:1},
  {cxf:1,cyf:0,axf:0,ayf:1},
  {cxf:1,cyf:1,axf:0,ayf:0},
  {cxf:0,cyf:1,axf:1,ayf:0},
];

const SYSTEM_PROMPT=`You are an expert interior designer and feng shui consultant. Analyze the floorplan JSON thoroughly. Respond ONLY with valid JSON (no markdown fences, no extra text):
{"overview":"2-3 sentence expert assessment","score":{"overall":75,"flow":70,"light":80,"harmony":75},"layout":[{"title":"title","detail":"specific advice","priority":"high"}],"fengShui":[{"principle":"principle","issue":"issue","fix":"fix"}],"purchases":[{"item":"item","reason":"reason","budget":"$50-$200"}],"optimize":[{"area":"area","suggestion":"suggestion"}]}
Keep all string values concise (under 120 chars each) to avoid truncation.`;

// ── Save/load via window.storage (persistent artifact storage)
async function saveRoom(name,data){
  try{
    const key=`room:${name}`;
    await window.storage.set(key,JSON.stringify(data));
    return true;
  }catch(e){return false;}
}
async function listRooms(){
  try{
    const res=await window.storage.list('room:');
    return res?.keys||[];
  }catch(e){return[];}
}
async function loadRoom(key){
  try{
    const res=await window.storage.get(key);
    return res?JSON.parse(res.value):null;
  }catch(e){return null;}
}
async function deleteRoom(key){
  try{await window.storage.delete(key);}catch(e){}
}

export default function App(){
  const [tab,setTab]=useState("floorplan");
  const [mode,setMode]=useState("draw");

  const [roomPts,setRoomPts]=useState([]);
  const [drawPts,setDrawPts]=useState([]);
  const [roomClosed,setRoomClosed]=useState(false);
  const [mouse,setMouse]=useState(null);

  const [wallEls,setWallEls]=useState([]);
  const [addingWE,setAddingWE]=useState(null);

  const [furniture,setFurniture]=useState([]);
  const [pendingF,setPendingF]=useState(null);
  const [selId,setSelId]=useState(null);
  const [openG,setOpenG]=useState({Seating:true,Tables:true,Beds:false,Storage:false,Lighting:false,Other:false});

  // Save/load modal
  const [showSave,setShowSave]=useState(false);
  const [showLoad,setShowLoad]=useState(false);
  const [saveName,setSaveName]=useState("");
  const [savedRooms,setSavedRooms]=useState([]);
  const [saveMsg,setSaveMsg]=useState("");

  const [roomType,setRoomType]=useState("living room");
  const [reqs,setReqs]=useState("");
  const [photo,setPhoto]=useState(null);
  const [photoB64,setPhotoB64]=useState(null);
  const [photoMime,setPhotoMime]=useState(null);
  const [loading,setLoading]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState(null);

  // Interaction — all in refs to avoid stale closures
  const iaRef=useRef(null);   // current interaction
  const movedRef=useRef(false);
  const svgRef=useRef();
  const SVG_W=840,SVG_H=640;

  const svgPt=useCallback(e=>{
    const r=svgRef.current.getBoundingClientRect();
    return{x:e.clientX-r.left,y:e.clientY-r.top};
  },[]);

  const snapAngle=(raw,last,shift)=>{
    if(!shift||!last)return{x:snap(raw.x),y:snap(raw.y)};
    const dx=raw.x-last.x,dy=raw.y-last.y;
    const len=Math.sqrt(dx*dx+dy*dy);
    const sa=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4);
    return{x:snap(last.x+Math.cos(sa)*snap(len)),y:snap(last.y+Math.sin(sa)*snap(len))};
  };

  // ── mousedown: start interactions, select furniture
  const onMouseDown=useCallback(e=>{
    if(e.button!==0)return;
    const raw=svgPt(e);
    movedRef.current=false;
    iaRef.current=null;

    // vertex drag in edit mode
    if(roomClosed&&mode==='edit'&&!pendingF&&!addingWE){
      for(let i=0;i<roomPts.length;i++){
        if(Math.hypot(raw.x-roomPts[i].x,raw.y-roomPts[i].y)<14){
          iaRef.current={kind:'vtx',idx:i};
          return;
        }
      }
      return;
    }
    if(!roomClosed||mode!=='furnish')return;
    if(pendingF||addingWE)return;

    // resize handle check (selected item only)
    const sel=furniture.find(f=>f.id===selId);
    if(sel){
      for(let ci=0;ci<4;ci++){
        const c=CORNERS[ci];
        const hw=cornerWorld(sel,c.cxf,c.cyf);
        if(Math.hypot(raw.x-hw.x,raw.y-hw.y)<=12){
          const aw=cornerWorld(sel,c.axf,c.ayf);
          iaRef.current={kind:'resize',id:sel.id,axf:c.axf,ayf:c.ayf,
            anchorX:aw.x,anchorY:aw.y,rot:sel.rotation||0};
          e.stopPropagation();return;
        }
      }
    }

    // body hit → move
    for(let i=furniture.length-1;i>=0;i--){
      const f=furniture[i];
      if(hitF(f,raw.x,raw.y)){
        setSelId(f.id);
        iaRef.current={kind:'move',id:f.id,offX:raw.x-f.x,offY:raw.y-f.y};
        e.stopPropagation();return;
      }
    }
    // empty space — deselect handled in mouseup
  },[svgPt,roomClosed,mode,roomPts,furniture,selId,pendingF,addingWE]);

  // ── mousemove
  const onMouseMove=useCallback(e=>{
    const raw=svgPt(e);
    setMouse(snapAngle(raw,drawPts.length?drawPts[drawPts.length-1]:null,e.shiftKey));
    const ia=iaRef.current;
    if(!ia)return;
    movedRef.current=true;

    if(ia.kind==='vtx'){
      setRoomPts(p=>p.map((pt,i)=>i===ia.idx?{x:snap(raw.x),y:snap(raw.y)}:pt));
      return;
    }
    if(ia.kind==='move'){
      setFurniture(p=>p.map(f=>f.id===ia.id?{...f,x:snap(raw.x-ia.offX),y:snap(raw.y-ia.offY)}:f));
      return;
    }
    if(ia.kind==='resize'){
      const rad=-ia.rot*Math.PI/180;
      const dx=raw.x-ia.anchorX,dy=raw.y-ia.anchorY;
      const lx=dx*Math.cos(rad)-dy*Math.sin(rad);
      const ly=dx*Math.sin(rad)+dy*Math.cos(rad);
      const newW=Math.max(GRID,snap(Math.abs(lx)));
      const newH=Math.max(GRID,snap(Math.abs(ly)));
      const radFwd=ia.rot*Math.PI/180;
      const alx=ia.axf*newW,aly=ia.ayf*newH;
      const newX=ia.anchorX-(alx*Math.cos(radFwd)-aly*Math.sin(radFwd));
      const newY=ia.anchorY-(alx*Math.sin(radFwd)+aly*Math.cos(radFwd));
      setFurniture(p=>p.map(f=>f.id===ia.id?{...f,w:newW/GRID,h:newH/GRID,x:snap(newX),y:snap(newY)}:f));
    }
  },[svgPt,drawPts,snapAngle]);

  // ── mouseup — only deselect if click on empty space with no prior interaction
  const onMouseUp=useCallback(e=>{
    const ia=iaRef.current;
    const moved=movedRef.current;
    iaRef.current=null;
    movedRef.current=false;
    if(!ia&&!moved&&roomClosed&&mode==='furnish'&&!pendingF&&!addingWE){
      const raw=svgPt(e);
      if(!furniture.some(f=>hitF(f,raw.x,raw.y)))setSelId(null);
    }
  },[svgPt,roomClosed,mode,pendingF,addingWE,furniture]);

  // ── click: draw + place
  const onClick=useCallback(e=>{
    if(movedRef.current)return;
    const raw=svgPt(e);

    if(addingWE&&roomClosed){
      let best={dist:Infinity,segIdx:0,t:0};
      roomPts.forEach((pt,i)=>{
        const next=roomPts[(i+1)%roomPts.length];
        const c=closestOnSeg(raw.x,raw.y,pt.x,pt.y,next.x,next.y);
        if(c.dist<best.dist)best={dist:c.dist,segIdx:i,t:c.t};
      });
      if(best.dist<35){
        setWallEls(p=>[...p,{...addingWE,id:uid(),segIdx:best.segIdx,t:best.t,widthCells:3}]);
        setAddingWE(null);
      }
      return;
    }
    if(pendingF&&roomClosed){
      const nf={...pendingF,id:uid(),x:snap(raw.x-pendingF.w*GRID/2),y:snap(raw.y-pendingF.h*GRID/2),rotation:0};
      setFurniture(p=>[...p,nf]);
      setSelId(nf.id);
      if(!e.shiftKey)setPendingF(null);
      return;
    }
    if(!roomClosed){
      const last=drawPts.length?drawPts[drawPts.length-1]:null;
      const pt=snapAngle(raw,last,e.shiftKey);
      if(drawPts.length>=3&&Math.hypot(raw.x-drawPts[0].x,raw.y-drawPts[0].y)<18){
        setRoomPts(drawPts);setDrawPts([]);setRoomClosed(true);setMode("edit");return;
      }
      setDrawPts(p=>[...p,pt]);
    }
  },[svgPt,addingWE,pendingF,roomClosed,drawPts,roomPts,snapAngle]);

  // keyboard delete
  useEffect(()=>{
    const h=e=>{
      if((e.key==='Delete'||e.key==='Backspace')&&selId&&document.activeElement.tagName!=='INPUT'){
        setFurniture(p=>p.filter(f=>f.id!==selId));
        setWallEls(p=>p.filter(w=>w.id!==selId));
        setSelId(null);
      }
    };
    window.addEventListener('keydown',h);
    return()=>window.removeEventListener('keydown',h);
  },[selId]);

  // wall element renderer
  const renderWE=useCallback(we=>{
    if(!roomClosed||roomPts.length<2)return null;
    const a=roomPts[we.segIdx%roomPts.length],b=roomPts[(we.segIdx+1)%roomPts.length];
    const dx=b.x-a.x,dy=b.y-a.y;
    const cx=a.x+dx*we.t,cy=a.y+dy*we.t;
    const angle=Math.atan2(dy,dx)*180/Math.PI;
    const wPx=we.widthCells*GRID;
    const col=we.type==='window'?C.blue:we.type==='door'?C.accent:we.type==='closet'?C.purple:'#9B8560';
    const isSel=selId===we.id;
    return(
      <g key={we.id} transform={`translate(${cx},${cy}) rotate(${angle})`}
        style={{cursor:'pointer'}} onMouseDown={ev=>{ev.stopPropagation();setSelId(we.id);}}>
        <rect x={-wPx/2} y={-C.WS-1} width={wPx} height={C.WS*2+2} fill={col} rx="2" opacity={0.9}
          stroke={isSel?'#fff':'none'} strokeWidth="2.5"/>
        {we.type==='closet'&&<>
          <line x1={-wPx/2+2} y1={-C.WS+1} x2={wPx/2-2} y2={C.WS-1} stroke="#ffffff55" strokeWidth="1"/>
          <line x1={wPx/2-2} y1={-C.WS+1} x2={-wPx/2+2} y2={C.WS-1} stroke="#ffffff55" strokeWidth="1"/>
        </>}
        <text x={0} y={4} textAnchor="middle" fill="#fff" fontSize="8" fontFamily="monospace">
          {we.type==='window'?'W':we.type==='door'?'D':we.type==='closet'?'C':'A'}
        </text>
      </g>
    );
  },[roomClosed,roomPts,selId]);

  // build floorplan JSON for AI
  const buildFP=useCallback(()=>{
    if(!roomClosed||roomPts.length<3)return null;
    const pf=roomPts.map(p=>({x:+(p.x/GRID*FT).toFixed(1),y:+(p.y/GRID*FT).toFixed(1)}));
    return{
      roomType,requirements:reqs||'None',
      areaFt2:+(polyArea(roomPts)/(GRID*GRID)*FT*FT).toFixed(0),
      walls:roomPts.map((pt,i)=>{
        const next=roomPts[(i+1)%roomPts.length];
        return{from:pf[i],to:pf[(i+1)%roomPts.length],lengthFt:+(segLen(pt,next)/GRID*FT).toFixed(1)};
      }),
      wallElements:wallEls.map(w=>({type:w.type,wall:w.segIdx,pos:+w.t.toFixed(2),wFt:+(w.widthCells*FT).toFixed(1)})),
      furniture:furniture.map(f=>({type:f.type,label:f.label,
        x:+(f.x/GRID*FT).toFixed(1),y:+(f.y/GRID*FT).toFixed(1),
        w:+(f.w*FT).toFixed(1),h:+(f.h*FT).toFixed(1),rot:f.rotation||0})),
    };
  },[roomClosed,roomPts,roomType,reqs,wallEls,furniture]);

  const analyze=useCallback(async()=>{
    setLoading(true);setError(null);setResult(null);
    try{
      let content;
      if(tab==='photo'&&photoB64){
        content=[{type:'image',source:{type:'base64',media_type:photoMime,data:photoB64}},
          {type:'text',text:`Room: ${roomType}. Requirements: ${reqs||'None'}. Respond only with JSON.`}];
      }else{
        const fp=buildFP();
        if(!fp){setError('Draw the room first.');setLoading(false);return;}
        content=`Analyze this floorplan and respond ONLY with JSON:\n${JSON.stringify(fp)}`;
      }
      const res=await fetch('/api/analyze',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({model:'claude-sonnet-4-20250514',max_tokens:2000,system:SYSTEM_PROMPT,
          messages:[{role:'user',content}]})
      });
      const data=await res.json();
      const raw=data.content?.map(b=>b.text||'').join('').trim();
      // Extract JSON even if there's surrounding text
      const match=raw.match(/\{[\s\S]*\}/);
      if(!match)throw new Error('No JSON in response');
      setResult(JSON.parse(match[0]));
    }catch(err){setError('Analysis failed: '+err.message);}
    setLoading(false);
  },[tab,photoB64,photoMime,roomType,reqs,buildFP]);

  // Save/load
  const doSave=async()=>{
    if(!saveName.trim()){setSaveMsg('Enter a name');return;}
    const state={roomPts,drawPts,roomClosed,wallEls,furniture,roomType,reqs,mode};
    const ok=await saveRoom(saveName.trim(),state);
    setSaveMsg(ok?'Saved!':'Save failed');
    setTimeout(()=>setSaveMsg(''),2000);
  };
  const openLoad=async()=>{
    const keys=await listRooms();
    setSavedRooms(keys);
    setShowLoad(true);
  };
  const doLoad=async(key)=>{
    const state=await loadRoom(key);
    if(!state){alert('Failed to load');return;}
    setRoomPts(state.roomPts||[]);
    setDrawPts(state.drawPts||[]);
    setRoomClosed(state.roomClosed||false);
    setWallEls(state.wallEls||[]);
    setFurniture(state.furniture||[]);
    setRoomType(state.roomType||'living room');
    setReqs(state.reqs||'');
    setMode(state.mode||'edit');
    setSelId(null);setResult(null);setError(null);
    setShowLoad(false);
  };
  const doDelete=async(key)=>{
    await deleteRoom(key);
    const keys=await listRooms();
    setSavedRooms(keys);
  };

  const resetRoom=()=>{
    setRoomPts([]);setDrawPts([]);setRoomClosed(false);
    setFurniture([]);setWallEls([]);setSelId(null);
    setMode('draw');setResult(null);setError(null);
  };

  // dimension editing for selected furniture
  const selF=furniture.find(f=>f.id===selId);
  const selW=wallEls.find(w=>w.id===selId);

  const setSelDim=(axis,val)=>{
    const cells=ftToCell(parseFloat(val)||0.5);
    if(cells<1)return;
    setFurniture(p=>p.map(f=>f.id===selId?{...f,[axis]:cells}:f));
  };

  const drawLabels=useMemo(()=>{
    const pts=[...drawPts,...(mouse&&drawPts.length?[mouse]:[])];
    return pts.slice(0,-1).map((a,i)=>{
      const b=pts[i+1];
      return{mx:(a.x+b.x)/2,my:(a.y+b.y)/2,ft:(segLen(a,b)/GRID*FT).toFixed(1),live:i===drawPts.length-1,key:i};
    });
  },[drawPts,mouse]);

  const roomLabels=useMemo(()=>{
    if(!roomClosed)return[];
    return roomPts.map((pt,i)=>{
      const next=roomPts[(i+1)%roomPts.length];
      return{mx:(pt.x+next.x)/2,my:(pt.y+next.y)/2,ft:(segLen(pt,next)/GRID*FT).toFixed(1),key:i};
    });
  },[roomClosed,roomPts]);

  const stats=useMemo(()=>{
    if(!roomClosed||roomPts.length<3)return null;
    const ap=polyArea(roomPts);
    return{
      area:(ap/(GRID*GRID)*FT*FT).toFixed(0),
      items:furniture.length,openings:wallEls.length,
      cov:Math.min(99,Math.round(furniture.reduce((s,f)=>s+f.w*f.h,0)/(ap/(GRID*GRID))*100)),
    };
  },[roomClosed,roomPts,furniture,wallEls]);

  return(
    <div style={{minHeight:'100vh',background:C.bg,color:C.text,display:'flex',flexDirection:'column',overflow:'hidden'}}>
      <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet"/>
      <style>{`
        *{box-sizing:border-box;margin:0;padding:0;}
        ::-webkit-scrollbar{width:3px;height:3px;}::-webkit-scrollbar-track{background:${C.bg};}::-webkit-scrollbar-thumb{background:${C.border};border-radius:2px;}
        @keyframes spin{to{transform:rotate(360deg);}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
        .fade-up{animation:fadeUp 0.4s ease forwards;}
        input[type=range]{-webkit-appearance:none;appearance:none;background:${C.border};height:2px;border-radius:2px;outline:none;width:100%;}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;background:${C.accent};border-radius:50%;cursor:pointer;}
        .tbtn{transition:all 0.15s;font-family:'DM Mono',monospace;}
        .tbtn:hover{background:${C.accentDim}!important;color:${C.accent}!important;border-color:${C.accent}!important;}
        .fitem:hover{background:${C.accentDim}!important;border-color:${C.accent}!important;}
        input[type=number]{-moz-appearance:textfield;background:${C.card};border:1px solid ${C.border};color:${C.text};border-radius:4px;padding:3px 6px;font-family:'DM Mono',monospace;font-size:11px;outline:none;width:52px;}
        input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none;}
        .modal-bg{position:fixed;inset:0;background:#00000088;z-index:100;display:flex;align-items:center;justify-content:center;}
      `}</style>

      {/* SAVE MODAL */}
      {showSave&&(
        <div className="modal-bg" onClick={()=>setShowSave(false)}>
          <div onClick={e=>e.stopPropagation()} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:24,width:320}}>
            <div style={{fontFamily:"'Cormorant Garamond',serif",fontSize:18,fontWeight:600,marginBottom:16}}>Save Room</div>
            <input value={saveName} onChange={e=>setSaveName(e.target.value)}
              placeholder="Room name…"
              onKeyDown={e=>e.key==='Enter'&&doSave()}
              style={{width:'100%',background:C.surface,border:`1px solid ${C.border}`,color:C.text,borderRadius:6,padding:'8px 12px',fontSize:14,fontFamily:'inherit',outline:'none',marginBottom:12}}/>
            <div style={{display:'flex',gap:8}}>
              <button className="tbtn" onClick={doSave}
                style={{flex:1,background:C.accent,color:'#1A1200',border:'none',borderRadius:7,padding:'9px',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:"'Cormorant Garamond',serif"}}>
                Save
              </button>
              <button className="tbtn" onClick={()=>setShowSave(false)}
                style={{flex:1,background:C.surface,border:`1px solid ${C.border}`,color:C.muted,borderRadius:7,padding:'9px',fontSize:13,cursor:'pointer'}}>
                Cancel
              </button>
            </div>
            {saveMsg&&<div style={{marginTop:10,color:saveMsg==='Saved!'?C.green:C.red,fontSize:12,fontFamily:"'DM Mono',monospace",textAlign:'center'}}>{saveMsg}</div>}
          </div>
        </div>
      )}

      {/* LOAD MODAL */}
      {showLoad&&(
        <div className="modal-bg" onClick={()=>setShowLoad(false)}>
          <div onClick={e=>e.stopPropagation()} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:24,width:360,maxHeight:'60vh',overflow:'hidden',display:'flex',flexDirection:'column'}}>
            <div style={{fontFamily:"'Cormorant Garamond',serif",fontSize:18,fontWeight:600,marginBottom:16}}>Load Room</div>
            {savedRooms.length===0
              ?<p style={{color:C.muted,fontSize:13}}>No saved rooms yet.</p>
              :<div style={{overflowY:'auto',display:'flex',flexDirection:'column',gap:6}}>
                {savedRooms.map(key=>{
                  const name=key.replace('room:','');
                  return(
                    <div key={key} style={{display:'flex',alignItems:'center',gap:8,background:C.surface,borderRadius:8,padding:'8px 12px',border:`1px solid ${C.border}`}}>
                      <span style={{flex:1,fontSize:14}}>{name}</span>
                      <button className="tbtn" onClick={()=>doLoad(key)}
                        style={{background:C.accentDim,border:`1px solid ${C.accent}`,color:C.accent,borderRadius:6,padding:'4px 12px',fontSize:12,cursor:'pointer'}}>Load</button>
                      <button className="tbtn" onClick={()=>doDelete(key)}
                        style={{background:'#C05C5C18',border:'1px solid #C05C5C44',color:C.red,borderRadius:6,padding:'4px 10px',fontSize:12,cursor:'pointer'}}>✕</button>
                    </div>
                  );
                })}
              </div>
            }
            <button className="tbtn" onClick={()=>setShowLoad(false)}
              style={{marginTop:14,background:C.surface,border:`1px solid ${C.border}`,color:C.muted,borderRadius:7,padding:'8px',fontSize:13,cursor:'pointer'}}>
              Close
            </button>
          </div>
        </div>
      )}

      {/* HEADER */}
      <header style={{borderBottom:`1px solid ${C.border}`,padding:'10px 20px',display:'flex',alignItems:'center',gap:14,flexShrink:0,background:C.surface}}>
        <div style={{fontFamily:"'Cormorant Garamond',serif",fontSize:21,fontWeight:600,letterSpacing:'0.04em',flexShrink:0}}>
          <span style={{color:C.accent}}>空間</span> Kūkan
        </div>
        <div style={{display:'flex',background:C.card,border:`1px solid ${C.border}`,borderRadius:7,overflow:'hidden',flexShrink:0}}>
          {[['floorplan','⬡ Floorplan'],['photo','📷 Photo']].map(([t,l])=>(
            <button key={t} className="tbtn" onClick={()=>setTab(t)}
              style={{padding:'6px 14px',background:tab===t?C.accentDim:'transparent',color:tab===t?C.accent:C.muted,
                border:'none',borderRight:t==='floorplan'?`1px solid ${C.border}`:'none',cursor:'pointer',fontSize:12}}>
              {l}
            </button>
          ))}
        </div>
        {/* Save/Load */}
        <div style={{display:'flex',gap:6,flexShrink:0}}>
          <button className="tbtn" onClick={()=>{setSaveName('');setSaveMsg('');setShowSave(true);}}
            style={{background:C.card,border:`1px solid ${C.border}`,color:C.muted,borderRadius:6,padding:'6px 12px',cursor:'pointer',fontSize:12}}>
            💾 Save
          </button>
          <button className="tbtn" onClick={openLoad}
            style={{background:C.card,border:`1px solid ${C.border}`,color:C.muted,borderRadius:6,padding:'6px 12px',cursor:'pointer',fontSize:12}}>
            📂 Load
          </button>
        </div>
        <select value={roomType} onChange={e=>setRoomType(e.target.value)}
          style={{background:C.card,border:`1px solid ${C.border}`,color:C.text,borderRadius:6,padding:'6px 10px',fontSize:13,fontFamily:'inherit',outline:'none',cursor:'pointer',flexShrink:0}}>
          {['living room','bedroom','master bedroom','home office','dining room','kitchen','bathroom','studio'].map(r=>(
            <option key={r} value={r}>{r.charAt(0).toUpperCase()+r.slice(1)}</option>
          ))}
        </select>
        <input placeholder="Requirements…" value={reqs} onChange={e=>setReqs(e.target.value)}
          style={{flex:1,background:C.card,border:`1px solid ${C.border}`,color:C.text,borderRadius:6,padding:'6px 12px',fontSize:13,fontFamily:'inherit',outline:'none',minWidth:0}}/>
        <button onClick={analyze} disabled={loading}
          style={{background:loading?C.surface:C.accent,color:loading?C.muted:'#1A1200',border:'none',borderRadius:8,
            padding:'7px 20px',fontFamily:"'Cormorant Garamond',serif",fontSize:15,fontWeight:600,
            cursor:loading?'not-allowed':'pointer',display:'flex',alignItems:'center',gap:8,whiteSpace:'nowrap',flexShrink:0,transition:'all 0.2s'}}>
          {loading?<><span style={{display:'inline-block',width:12,height:12,border:`2px solid ${C.muted}`,borderTopColor:'transparent',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/>Analyzing…</>:'Analyze ↗'}
        </button>
      </header>

      <div style={{flex:1,display:'flex',overflow:'hidden'}}>
        {tab==='floorplan'?(<>

        {/* LEFT SIDEBAR */}
        <aside style={{width:212,borderRight:`1px solid ${C.border}`,background:C.surface,display:'flex',flexDirection:'column',overflow:'hidden',flexShrink:0}}>
          <div style={{padding:'12px 14px',borderBottom:`1px solid ${C.border}`}}>
            <Ml>Mode</Ml>
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              {[['draw','✏','Draw Room',!roomClosed],['edit','◈','Edit Vertices',roomClosed],['furnish','⬡','Furniture',roomClosed]].map(([m,icon,label,enabled])=>(
                <button key={m} className="tbtn" onClick={()=>{if(!enabled)return;setMode(m);setPendingF(null);setAddingWE(null);}}
                  style={{display:'flex',alignItems:'center',gap:8,background:mode===m?C.accentDim:C.card,
                    color:mode===m?C.accent:enabled?C.text:C.muted,border:`1px solid ${mode===m?C.accent:C.border}`,
                    borderRadius:6,padding:'7px 10px',cursor:enabled?'pointer':'not-allowed',fontSize:12,opacity:enabled?1:0.4}}>
                  <span>{icon}</span><span>{label}</span>
                </button>
              ))}
              {roomClosed&&(
                <button className="tbtn" onClick={resetRoom}
                  style={{display:'flex',alignItems:'center',gap:8,background:'#C05C5C18',border:`1px solid #C05C5C44`,color:C.red,borderRadius:6,padding:'7px 10px',cursor:'pointer',fontSize:12}}>
                  <span>↺</span><span>Reset Room</span>
                </button>
              )}
            </div>
          </div>

          {roomClosed&&(
            <div style={{padding:'10px 14px',borderBottom:`1px solid ${C.border}`}}>
              <Ml>Walls & Openings</Ml>
              <div style={{display:'flex',flexDirection:'column',gap:4}}>
                {WALL_EL_TYPES.map(we=>(
                  <button key={we.type} className="tbtn fitem" onClick={()=>{setAddingWE(addingWE?.type===we.type?null:we);setPendingF(null);}}
                    style={{display:'flex',alignItems:'center',gap:8,background:addingWE?.type===we.type?C.accentDim:C.card,
                      border:`1px solid ${addingWE?.type===we.type?C.accent:C.border}`,borderRadius:6,padding:'6px 10px',
                      cursor:'pointer',color:addingWE?.type===we.type?C.accent:C.text,fontSize:12}}>
                    <span>{we.icon}</span><span>{we.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {roomClosed&&(
            <div style={{flex:1,overflowY:'auto',padding:'10px 14px'}}>
              <Ml>Furniture</Ml>
              {CAT.map(group=>(
                <div key={group.group}>
                  <div onClick={()=>setOpenG(p=>({...p,[group.group]:!p[group.group]}))}
                    style={{display:'flex',justifyContent:'space-between',alignItems:'center',
                      padding:'4px 3px',cursor:'pointer',color:C.muted,fontSize:10,fontFamily:"'DM Mono',monospace",
                      letterSpacing:'0.08em',textTransform:'uppercase',userSelect:'none',marginBottom:2}}>
                    <span>{group.group}</span>
                    <span style={{transition:'transform 0.15s',transform:openG[group.group]?'rotate(180deg)':'none'}}>▾</span>
                  </div>
                  {openG[group.group]&&group.items.map(item=>(
                    <button key={item.type} className="fitem tbtn"
                      onClick={()=>{
                        // For rugs, open a mini size picker before placing
                        setPendingF(pendingF?.type===item.type?null:item);
                        setMode('furnish');setAddingWE(null);
                      }}
                      style={{display:'flex',alignItems:'center',gap:6,width:'100%',
                        background:pendingF?.type===item.type?C.accentDim:C.card,
                        border:`1px solid ${pendingF?.type===item.type?C.accent:C.border}`,
                        borderRadius:6,padding:'5px 8px',marginBottom:3,
                        color:pendingF?.type===item.type?C.accent:C.text,fontSize:11,textAlign:'left'}}>
                      <span style={{fontSize:13}}>{item.icon}</span>
                      <span style={{flex:1}}>{item.label}</span>
                      <span style={{fontFamily:"'DM Mono',monospace",fontSize:8,color:C.muted}}>{item.w*FT}×{item.h*FT}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}

          {!roomClosed&&(
            <div style={{padding:14,flex:1}}>
              <Ml>Instructions</Ml>
              <div style={{color:C.muted,fontSize:12,lineHeight:1.9}}>
                <p>① Click to place corners</p>
                <p>② <kbd style={{background:C.card,padding:'1px 5px',borderRadius:3,border:`1px solid ${C.border}`,fontSize:10}}>Shift</kbd> snaps 45°</p>
                <p>③ Click near <span style={{color:C.green}}>first ●</span> to close</p>
              </div>
              {drawPts.length>0&&(
                <div style={{marginTop:12,display:'flex',flexDirection:'column',gap:5}}>
                  <button className="tbtn" onClick={()=>setDrawPts(p=>p.slice(0,-1))}
                    style={{background:C.card,border:`1px solid ${C.border}`,color:C.muted,borderRadius:6,padding:'6px',fontSize:12,cursor:'pointer'}}>← Undo last</button>
                  <button className="tbtn" onClick={()=>setDrawPts([])}
                    style={{background:'#C05C5C18',border:`1px solid #C05C5C44`,color:C.red,borderRadius:6,padding:'6px',fontSize:12,cursor:'pointer'}}>✕ Clear</button>
                </div>
              )}
            </div>
          )}
        </aside>

        {/* CANVAS */}
        <div style={{flex:1,overflow:'auto',background:C.bg,padding:'16px 20px',display:'flex',flexDirection:'column',gap:8}}>

          {/* ── TOOLBAR (dimension entry + actions) */}
          <div style={{display:'flex',gap:6,alignItems:'center',minHeight:36,flexShrink:0,flexWrap:'wrap'}}>
            {selF&&(<>
              <TBtn icon="↻" tip="Rotate 90°" onClick={()=>setFurniture(p=>p.map(f=>f.id===selId?{...f,rotation:((f.rotation||0)+90)%360}:f))}/>
              <TBtn icon="✕" tip="Delete" red onClick={()=>{setFurniture(p=>p.filter(f=>f.id!==selId));setSelId(null);}}/>
              {/* Dimension fields */}
              <div style={{display:'flex',alignItems:'center',gap:6,background:C.card,border:`1px solid ${C.border}`,borderRadius:7,padding:'4px 10px'}}>
                <span style={{fontFamily:"'DM Mono',monospace",fontSize:10,color:C.muted}}>W</span>
                <input type="number" min={0.5} max={30} step={0.5}
                  value={(selF.w*FT).toFixed(1)}
                  onChange={e=>setSelDim('w',e.target.value)}/>
                <span style={{fontFamily:"'DM Mono',monospace",fontSize:10,color:C.muted}}>ft</span>
                <span style={{color:C.border,margin:'0 2px'}}>×</span>
                <span style={{fontFamily:"'DM Mono',monospace",fontSize:10,color:C.muted}}>H</span>
                <input type="number" min={0.5} max={30} step={0.5}
                  value={(selF.h*FT).toFixed(1)}
                  onChange={e=>setSelDim('h',e.target.value)}/>
                <span style={{fontFamily:"'DM Mono',monospace",fontSize:10,color:C.muted}}>ft</span>
              </div>
              <span style={{fontFamily:"'DM Mono',monospace",fontSize:11,color:C.accent}}>{selF.label}</span>
              <span style={{fontFamily:"'DM Mono',monospace",fontSize:9,color:C.border}}>drag corners or enter dims</span>
            </>)}
            {selW&&(<>
              <span style={{fontFamily:"'DM Mono',monospace",fontSize:11,color:C.muted,display:'flex',alignItems:'center',gap:6}}>
                Width
                <input type="range" min={1} max={14} value={selW.widthCells}
                  onChange={e=>setWallEls(p=>p.map(w=>w.id===selId?{...w,widthCells:+e.target.value}:w))}
                  style={{width:70}}/>
                {(selW.widthCells*FT).toFixed(1)}ft
              </span>
              <span style={{fontFamily:"'DM Mono',monospace",fontSize:11,color:C.muted,display:'flex',alignItems:'center',gap:6}}>
                Pos
                <input type="range" min={0.05} max={0.95} step={0.01} value={selW.t}
                  onChange={e=>setWallEls(p=>p.map(w=>w.id===selId?{...w,t:+e.target.value}:w))}
                  style={{width:70}}/>
              </span>
              <TBtn icon="✕" tip="Delete" red onClick={()=>{setWallEls(p=>p.filter(w=>w.id!==selId));setSelId(null);}}/>
            </>)}
            {(pendingF||addingWE)&&(
              <div style={{display:'flex',alignItems:'center',gap:8,color:C.accent,fontFamily:"'DM Mono',monospace",fontSize:11}}>
                ↪ Click to place <strong>{(pendingF||addingWE).label}</strong>
                {addingWE&&<span style={{color:C.muted,fontSize:10}}>(near a wall)</span>}
                <button className="tbtn" onClick={()=>{setPendingF(null);setAddingWE(null);}}
                  style={{background:'none',border:`1px solid ${C.border}`,color:C.muted,borderRadius:4,padding:'2px 8px',cursor:'pointer',fontSize:11}}>cancel</button>
              </div>
            )}
          </div>

          {/* SVG */}
          <svg ref={svgRef} width={SVG_W} height={SVG_H}
            style={{display:'block',cursor:pendingF||addingWE||!roomClosed?'crosshair':'default',
              userSelect:'none',background:C.bg,borderRadius:8,border:`1px solid ${C.border}`,flexShrink:0}}
            onClick={onClick} onMouseMove={onMouseMove} onMouseDown={onMouseDown}
            onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
            <defs>
              <pattern id="sg" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
                <path d={`M ${GRID} 0 L 0 0 0 ${GRID}`} fill="none" stroke={C.grid} strokeWidth="0.4"/>
              </pattern>
              <pattern id="bg2" width={GRID*4} height={GRID*4} patternUnits="userSpaceOnUse">
                <rect width={GRID*4} height={GRID*4} fill="url(#sg)"/>
                <path d={`M ${GRID*4} 0 L 0 0 0 ${GRID*4}`} fill="none" stroke={C.grid} strokeWidth="0.9"/>
              </pattern>
            </defs>
            <rect width={SVG_W} height={SVG_H} fill="url(#bg2)"/>

            {Array.from({length:Math.floor(SVG_W/(GRID*4))}).map((_,i)=>(
              <text key={i} x={(i+1)*GRID*4} y={11} textAnchor="middle" fill={C.muted} fontSize="9" fontFamily="monospace">{(i+1)*2}ft</text>
            ))}
            {Array.from({length:Math.floor(SVG_H/(GRID*4))}).map((_,i)=>(
              <text key={i} x={10} y={(i+1)*GRID*4+4} textAnchor="middle" fill={C.muted} fontSize="9" fontFamily="monospace"
                transform={`rotate(-90,10,${(i+1)*GRID*4})`}>{(i+1)*2}ft</text>
            ))}

            {roomClosed&&roomPts.length>2&&<polygon points={polyStr(roomPts)} fill={C.floor}/>}

            {/* rugs */}
            {roomClosed&&furniture.filter(f=>f.isRug).map(f=>(
              <g key={f.id} transform={`translate(${f.x+f.w*GRID/2},${f.y+f.h*GRID/2}) rotate(${f.rotation||0}) translate(${-f.w*GRID/2},${-f.h*GRID/2})`}>
                <rect width={f.w*GRID} height={f.h*GRID} fill={f.color} fillOpacity="0.25" rx="4"
                  stroke={selId===f.id?C.accent:f.color} strokeWidth={selId===f.id?2:1} strokeDasharray="5 3"/>
                <text x={f.w*GRID/2} y={f.h*GRID/2+4} textAnchor="middle" fill="#fff" fontSize="10" fontFamily="sans-serif" fillOpacity="0.4">Rug {(f.w*FT).toFixed(0)}×{(f.h*FT).toFixed(0)}ft</text>
                {selId===f.id&&CORNERS.map((c,ci)=>{
                  const hw=cornerWorld(f,c.cxf,c.cyf);
                  return(<g key={ci} style={{cursor:'nwse-resize'}}><circle cx={hw.x} cy={hw.y} r={8} fill={C.bg} stroke={C.accent} strokeWidth="2"/><circle cx={hw.x} cy={hw.y} r={3.5} fill={C.accent}/></g>);
                })}
              </g>
            ))}

            {/* furniture */}
            {roomClosed&&furniture.filter(f=>!f.isRug).map(f=>{
              const isSel=selId===f.id;
              return(
                <g key={f.id} style={{cursor:'grab'}}>
                  <g transform={`translate(${f.x+f.w*GRID/2},${f.y+f.h*GRID/2}) rotate(${f.rotation||0}) translate(${-f.w*GRID/2},${-f.h*GRID/2})`}>
                    <rect width={f.w*GRID} height={f.h*GRID} fill={f.color} rx="3"
                      stroke={isSel?C.accent:'#00000055'} strokeWidth={isSel?2.5:1}/>
                    <text x={f.w*GRID/2} y={f.h*GRID/2-4} textAnchor="middle" fill="#ffffffcc" fontSize={f.w*GRID>24?16:12}>{f.icon}</text>
                    {f.w*GRID>32&&<text x={f.w*GRID/2} y={f.h*GRID/2+10} textAnchor="middle" fill="#ffffff88" fontSize="9" fontFamily="sans-serif">{f.label}</text>}
                    {f.h*GRID>20&&<text x={f.w*GRID/2} y={f.h*GRID-5} textAnchor="middle" fill="#ffffff44" fontSize="8" fontFamily="monospace">{(f.w*FT).toFixed(1)}×{(f.h*FT).toFixed(1)}ft</text>}
                  </g>
                  {isSel&&CORNERS.map((c,ci)=>{
                    const hw=cornerWorld(f,c.cxf,c.cyf);
                    return(<g key={ci} style={{cursor:'nwse-resize'}}><circle cx={hw.x} cy={hw.y} r={9} fill={C.bg} stroke={C.accent} strokeWidth="2"/><circle cx={hw.x} cy={hw.y} r={4} fill={C.accent}/></g>);
                  })}
                </g>
              );
            })}

            {/* walls */}
            {roomClosed&&roomPts.length>2&&(
              <polygon points={polyStr(roomPts)} fill="none" stroke={C.wall} strokeWidth={C.WS} strokeLinejoin="round"/>
            )}

            {wallEls.map(renderWE)}

            {/* draw labels */}
            {!roomClosed&&drawLabels.map(({mx,my,ft,live,key})=>(
              <g key={key} transform={`translate(${mx},${my})`}>
                <rect x={-22} y={-10} width={44} height={16} rx="4"
                  fill={live?C.accentDim:C.surface} stroke={live?C.accent:C.border} strokeWidth="0.8" opacity="0.95"/>
                <text textAnchor="middle" y={4} fill={live?C.accent:C.text} fontSize="9" fontFamily="monospace">{ft}ft</text>
              </g>
            ))}

            {/* room labels in edit mode */}
            {roomClosed&&mode==='edit'&&roomLabels.map(({mx,my,ft,key})=>(
              <g key={key} transform={`translate(${mx},${my})`}>
                <rect x={-22} y={-10} width={44} height={16} rx="4" fill={C.surface} stroke={C.border} strokeWidth="0.8" opacity="0.9"/>
                <text textAnchor="middle" y={4} fill={C.accent} fontSize="9" fontFamily="monospace">{ft}ft</text>
              </g>
            ))}

            {/* drawing polyline */}
            {!roomClosed&&drawPts.length>0&&(<>
              <polyline points={drawPts.map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke={C.accent} strokeWidth="2" strokeDasharray="6 3"/>
              {mouse&&<line x1={drawPts[drawPts.length-1].x} y1={drawPts[drawPts.length-1].y}
                x2={mouse.x} y2={mouse.y} stroke={C.accent} strokeWidth="1.5" strokeDasharray="4 3" opacity="0.5"/>}
            </>)}

            {/* vertices */}
            {(roomClosed?roomPts:drawPts).map((pt,i)=>{
              const isFirst=i===0&&!roomClosed&&drawPts.length>=3;
              const nearFirst=isFirst&&mouse&&Math.hypot(mouse.x-pt.x,mouse.y-pt.y)<18;
              return(
                <g key={i}>
                  <circle cx={pt.x} cy={pt.y} r={nearFirst?10:6}
                    fill={nearFirst?C.green:C.accent} stroke={C.bg} strokeWidth="2" style={{cursor:roomClosed?'grab':'pointer'}} opacity="0.9"/>
                  {nearFirst&&<circle cx={pt.x} cy={pt.y} r={14} fill="none" stroke={C.green} strokeWidth="1.5" strokeDasharray="4 2" opacity="0.65"/>}
                  {roomClosed&&mode==='edit'&&<text x={pt.x} y={pt.y-10} textAnchor="middle" fill={C.muted} fontSize="8" fontFamily="monospace">V{i+1}</text>}
                </g>
              );
            })}

            {/* ghost */}
            {pendingF&&mouse&&roomClosed&&(
              <g transform={`translate(${mouse.x-pendingF.w*GRID/2},${mouse.y-pendingF.h*GRID/2})`} opacity="0.45">
                <rect width={pendingF.w*GRID} height={pendingF.h*GRID} fill={pendingF.color} rx="3" stroke={C.accent} strokeWidth="1.5" strokeDasharray="5 2"/>
                <text x={pendingF.w*GRID/2} y={pendingF.h*GRID/2+5} textAnchor="middle" fill="#fff" fontSize="16">{pendingF.icon}</text>
              </g>
            )}
          </svg>
        </div>

        {/* RIGHT PANEL */}
        <aside style={{width:272,borderLeft:`1px solid ${C.border}`,background:C.surface,display:'flex',flexDirection:'column',overflow:'hidden',flexShrink:0}}>
          {stats&&(
            <div style={{padding:'12px 14px',borderBottom:`1px solid ${C.border}`}}>
              <Ml>Room Stats</Ml>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6}}>
                {[['Area',stats.area+' ft²'],['Furniture',stats.items+' items'],['Openings',stats.openings],['Coverage',stats.cov+'%']].map(([k,v])=>(
                  <div key={k} style={{background:C.card,borderRadius:6,padding:'7px 10px',border:`1px solid ${C.border}`}}>
                    <div style={{fontFamily:"'DM Mono',monospace",fontSize:9,color:C.muted,textTransform:'uppercase',letterSpacing:'0.1em'}}>{k}</div>
                    <div style={{fontSize:15,fontFamily:"'Cormorant Garamond',serif",fontWeight:600,color:C.accent,marginTop:1}}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {roomClosed&&roomPts.length>2&&(
            <div style={{padding:'10px 14px',borderBottom:`1px solid ${C.border}`,maxHeight:130,overflowY:'auto'}}>
              <Ml>Walls</Ml>
              {roomPts.map((pt,i)=>{
                const next=roomPts[(i+1)%roomPts.length];
                const len=(segLen(pt,next)/GRID*FT).toFixed(1);
                const els=wallEls.filter(w=>w.segIdx===i);
                return(
                  <div key={i} style={{display:'flex',alignItems:'center',gap:5,marginBottom:4,fontSize:11}}>
                    <span style={{fontFamily:"'DM Mono',monospace",fontSize:9,color:C.accent,minWidth:22}}>W{i+1}</span>
                    <span style={{color:C.muted}}>{len}ft</span>
                    {els.map(el=>{
                      const col=el.type==='window'?C.blue:el.type==='closet'?C.purple:C.accent;
                      return(<span key={el.id} style={{background:col+'33',color:col,fontSize:8,padding:'1px 5px',borderRadius:10,fontFamily:"'DM Mono',monospace"}}>
                        {el.type==='window'?'W':el.type==='door'?'D':el.type==='closet'?'C':'A'}
                      </span>);
                    })}
                  </div>
                );
              })}
            </div>
          )}

          <div style={{flex:1,overflowY:'auto'}}>
            {error&&<div style={{margin:14,background:'#C05C5C18',border:'1px solid #C05C5C44',borderRadius:8,padding:'12px',color:C.red,fontSize:12}}>{error}</div>}
            {!result&&!loading&&(
              <div style={{padding:24,textAlign:'center'}}>
                <div style={{fontSize:26,opacity:0.1,marginBottom:12}}>⬡</div>
                <p style={{color:C.muted,fontSize:12,lineHeight:1.9}}>
                  {!roomClosed?'Draw your room shape first.':'Add furniture & openings, then Analyze ↗'}
                </p>
              </div>
            )}
            {loading&&(
              <div style={{padding:24,textAlign:'center'}}>
                <div style={{display:'inline-block',width:20,height:20,border:`2px solid ${C.border}`,borderTopColor:C.accent,borderRadius:'50%',animation:'spin 0.8s linear infinite',marginBottom:12}}/>
                <p style={{color:C.muted,fontSize:12}}>Consulting the space…</p>
              </div>
            )}
            {result&&<ResultPanel result={result}/>}
          </div>
        </aside>

        </>):(
          <div style={{flex:1,display:'flex',gap:24,padding:24,overflow:'auto'}}>
            <PhotoUpload photo={photo} setPhoto={setPhoto} setPhotoB64={setPhotoB64} setPhotoMime={setPhotoMime}/>
            {result&&<ResultPanel result={result} wide/>}
          </div>
        )}
      </div>
    </div>
  );
}

function Ml({children}){
  return <div style={{fontFamily:"'DM Mono',monospace",fontSize:9,color:C.muted,letterSpacing:'0.14em',textTransform:'uppercase',marginBottom:7}}>{children}</div>;
}
function TBtn({icon,tip,onClick,red}){
  return(
    <button title={tip} onClick={onClick} className="tbtn"
      style={{background:red?'#C05C5C18':C.surface,border:`1px solid ${red?'#C05C5C44':C.border}`,
        color:red?C.red:C.muted,borderRadius:6,width:32,height:32,cursor:'pointer',
        fontSize:15,display:'flex',alignItems:'center',justifyContent:'center'}}>
      {icon}
    </button>
  );
}

function PhotoUpload({photo,setPhoto,setPhotoB64,setPhotoMime}){
  const ref=useRef();
  const [drag,setDrag]=useState(false);
  const handle=f=>{
    if(!f?.type.startsWith('image/'))return;
    const r=new FileReader();
    r.onload=e=>{setPhoto(e.target.result);setPhotoB64(e.target.result.split(',')[1]);setPhotoMime(f.type);};
    r.readAsDataURL(f);
  };
  return(
    <div style={{width:380,flexShrink:0}}>
      <div onDrop={e=>{e.preventDefault();setDrag(false);handle(e.dataTransfer.files[0]);}}
        onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)}
        onClick={()=>!photo&&ref.current.click()}
        style={{border:`1px dashed ${drag?C.accent:C.border}`,borderRadius:12,background:C.surface,
          cursor:photo?'default':'pointer',overflow:'hidden',minHeight:260,display:'flex',alignItems:'center',justifyContent:'center',position:'relative'}}>
        {photo?(
          <>
            <img src={photo} alt="room" style={{width:'100%',display:'block',maxHeight:340,objectFit:'cover'}}/>
            <button onClick={e=>{e.stopPropagation();setPhoto(null);setPhotoB64(null);}}
              style={{position:'absolute',top:10,right:10,background:'#00000088',border:'none',color:'#fff',borderRadius:'50%',width:27,height:27,cursor:'pointer',fontSize:13}}>✕</button>
          </>
        ):(
          <div style={{textAlign:'center',padding:40}}>
            <div style={{fontSize:38,opacity:0.25,marginBottom:14}}>📷</div>
            <div style={{color:C.muted,fontSize:14}}>Drop a room photo here</div>
            <div style={{color:C.border,fontSize:12,marginTop:4}}>or click to browse</div>
          </div>
        )}
        <input ref={ref} type="file" accept="image/*" style={{display:'none'}} onChange={e=>handle(e.target.files[0])}/>
      </div>
      {photo&&<button className="tbtn" onClick={()=>ref.current.click()}
        style={{marginTop:8,background:'none',border:`1px solid ${C.border}`,color:C.muted,borderRadius:6,padding:'7px',fontSize:12,cursor:'pointer',width:'100%'}}>
        Change image
      </button>}
    </div>
  );
}

const PC={high:'#C05C5C',medium:'#C8A96E',low:'#5C9E78'};
function ResultPanel({result,wide}){
  if(!result)return null;
  return(
    <div className="fade-up" style={{display:'flex',flexDirection:'column',gap:10,padding:14,...(wide?{flex:1}:{})}}>
      <div style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:10,padding:14}}>
        <div style={{fontFamily:"'DM Mono',monospace",fontSize:9,color:C.accent,letterSpacing:'0.12em',textTransform:'uppercase',marginBottom:8}}>Assessment</div>
        <p style={{fontSize:13,lineHeight:1.75,color:C.text,marginBottom:12}}>{result.overview}</p>
        {result.score&&(
          <div style={{display:'flex',gap:7,flexWrap:'wrap'}}>
            {Object.entries(result.score).map(([k,v])=>(
              <div key={k} style={{flex:'1 1 50px',background:C.surface,borderRadius:7,padding:'7px',border:`1px solid ${C.border}`,textAlign:'center'}}>
                <div style={{fontSize:16,fontFamily:"'Cormorant Garamond',serif",fontWeight:600,color:C.accent}}>{v}</div>
                <div style={{fontFamily:"'DM Mono',monospace",fontSize:8,color:C.muted,textTransform:'uppercase',letterSpacing:'0.1em',marginTop:1}}>{k}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      {result.layout?.length>0&&<RS title="Layout" icon="⌂">
        {result.layout.map((r,i)=>(
          <div key={i} style={{borderLeft:`3px solid ${PC[r.priority]||PC.medium}`,paddingLeft:10,marginBottom:10}}>
            <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:3}}>
              <span style={{fontSize:13,fontWeight:600}}>{r.title}</span>
              <span style={{background:(PC[r.priority]||PC.medium)+'22',color:PC[r.priority]||PC.medium,fontSize:9,padding:'1px 7px',borderRadius:20,fontFamily:"'DM Mono',monospace",textTransform:'uppercase'}}>{r.priority}</span>
            </div>
            <p style={{fontSize:12,color:C.muted,lineHeight:1.65}}>{r.detail}</p>
          </div>
        ))}
      </RS>}
      {result.fengShui?.length>0&&<RS title="Feng Shui" icon="☯">
        {result.fengShui.map((f,i)=>(
          <div key={i} style={{marginBottom:10,paddingBottom:10,borderBottom:i<result.fengShui.length-1?`1px solid ${C.border}`:'none'}}>
            <div style={{color:C.accent,fontFamily:"'DM Mono',monospace",fontSize:9,textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:2}}>{f.principle}</div>
            <div style={{color:PC.high,fontSize:12,marginBottom:2}}>↯ {f.issue}</div>
            <div style={{color:PC.low,fontSize:12}}>✓ {f.fix}</div>
          </div>
        ))}
      </RS>}
      {result.purchases?.length>0&&<RS title="Purchases" icon="◇">
        {result.purchases.map((p,i)=>(
          <div key={i} style={{background:C.surface,borderRadius:7,padding:'9px 11px',marginBottom:6,border:`1px solid ${C.border}`}}>
            <div style={{display:'flex',justifyContent:'space-between',marginBottom:2}}>
              <span style={{fontSize:13,fontWeight:600}}>{p.item}</span>
              <span style={{color:C.accent,fontFamily:"'DM Mono',monospace",fontSize:11}}>{p.budget}</span>
            </div>
            <div style={{fontSize:12,color:C.muted,lineHeight:1.5}}>{p.reason}</div>
          </div>
        ))}
      </RS>}
      {result.optimize?.length>0&&<RS title="Optimize" icon="◈">
        {result.optimize.map((o,i)=>(
          <div key={i} style={{marginBottom:8}}>
            <div style={{fontSize:13,fontWeight:600,marginBottom:2}}>{o.area}</div>
            <div style={{fontSize:12,color:C.muted,lineHeight:1.5}}>{o.suggestion}</div>
          </div>
        ))}
      </RS>}
    </div>
  );
}
function RS({title,icon,children}){
  return(
    <div style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:10,padding:13}}>
      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:10}}>
        <span style={{color:C.accent,fontSize:12}}>{icon}</span>
        <span style={{fontFamily:"'DM Mono',monospace",fontSize:9,color:C.muted,textTransform:'uppercase',letterSpacing:'0.12em'}}>{title}</span>
      </div>
      {children}
    </div>
  );
}
