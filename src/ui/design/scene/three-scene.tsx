'use client';
/** Original GildedIn's holographic core, orbital rings, wireframe globe and
 * connecting data nodes, implemented with the project's existing Three.js.
 * Pure decorative rendering: never fetches owner data or handles user input.
 * Three.js is dynamically imported and WebGL is created only after first paint.
 */
import {useEffect,useRef} from 'react';
import type {QualityLevel} from '../../../domain/design/motion.ts';
import {deriveSceneQuality} from '../../../domain/design/motion.ts';
import type {SceneGraph} from '../../../domain/design/scene.ts';
import type {ScenePreset} from '../../../domain/design/theme.ts';
interface Props {preset:ScenePreset;quality:QualityLevel;color:string;graph?:SceneGraph;onFailure:()=>void;}

export default function ThreeScene({preset,quality,color,graph,onFailure}:Props){
  const holder=useRef<HTMLDivElement>(null),fail=useRef(onFailure);fail.current=onFailure;
  useEffect(()=>{
    const element=holder.current;if(!element||quality==='off'||preset==='off')return;
    let disposed=false,animation=0,lastFrame=0,resize:ResizeObserver|undefined,observer:IntersectionObserver|undefined;
    let detach:(()=>void)|undefined;
    const start=async()=>{
      try{
        const THREE=await import('three');
        if(disposed)return;
        const scene=new THREE.Scene();
        const camera=new THREE.PerspectiveCamera(50,1,.1,150);camera.position.set(0,0,12);
        const r=new THREE.WebGLRenderer({alpha:true,antialias:quality==='high',powerPreference:'low-power'});
        r.setClearColor(0x000000,0);r.domElement.tabIndex=-1;
        r.domElement.setAttribute('aria-hidden','true');r.domElement.style.pointerEvents='none';
        element.appendChild(r.domElement);
        const accent=new THREE.Color(color);
        const resources:{dispose():void}[]=[];
        function tracking<T extends {dispose():void}>(x:T):T{resources.push(x);return x;}
        const coreGroup=new THREE.Group();scene.add(coreGroup);
        const core=new THREE.Mesh(tracking(new THREE.IcosahedronGeometry(1.55,quality==='high'?2:1)),
          tracking(new THREE.MeshBasicMaterial({color:accent,transparent:true,opacity:.18,wireframe:true,
            depthWrite:false,side:THREE.DoubleSide})));
        coreGroup.add(core);
        const coreInner=new THREE.Mesh(tracking(new THREE.IcosahedronGeometry(.87,1)),
          tracking(new THREE.MeshBasicMaterial({color:accent,wireframe:true,transparent:true,opacity:.24,
            depthWrite:false})));
        coreGroup.add(coreInner);
        // Original HeroScene's three blue orbital rings at 3.5, 4.2 and 5.0 units.
        const orbitalGroup=new THREE.Group();scene.add(orbitalGroup);
        const rings=[{radius:3.5,tube:.018,speed:.2,rot:Math.PI/3},
          {radius:4.2,tube:.018,speed:-.15,rot:-Math.PI/4},
          {radius:5.0,tube:.010,speed:.1,rot:Math.PI/5}];
        const ringObjects=rings.map((ring,index)=>{
          const mesh=new THREE.Mesh(tracking(new THREE.TorusGeometry(ring.radius,ring.tube,8,100)),
            tracking(new THREE.MeshBasicMaterial({color:accent,transparent:true,opacity:index===2 ? 0.13 : 0.3,
              depthWrite:false})));
          mesh.rotation.x=ring.rot;orbitalGroup.add(mesh);return mesh;
        });
        const globe=new THREE.Mesh(tracking(new THREE.IcosahedronGeometry(6,2)),
          tracking(new THREE.MeshBasicMaterial({color:accent,wireframe:true,transparent:true,opacity:.047,
            depthWrite:false})));scene.add(globe);
        const grid=new THREE.GridHelper(22,22,accent,accent);grid.position.y=-3.4;
        grid.rotation.x=.1;const gridMaterials=Array.isArray(grid.material)?grid.material:[grid.material];
        for(const mat of gridMaterials){mat.transparent=true;mat.opacity=.09;tracking(mat);}
        tracking(grid.geometry);scene.add(grid);
        // A bounded deterministic decorative constellation when no public-approved scene graph exists.
        const maxNodes=quality==='high'?54:quality==='medium'?34:16;
        const nodes=(graph?.nodes??Array.from({length:maxNodes},(_,i)=>({
          id:String(i),x:Math.sin(i*7.19)*3.7,y:Math.cos(i*4.41)*2.45,
          z:Math.sin(i*2.91)*2.0,kind:'project' as const}))).slice(0,maxNodes);
        if(nodes.length){
          const coords=nodes.flatMap(n=>[n.x,n.y,n.z]);
          const geom=tracking(new THREE.BufferGeometry());
          geom.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
          const material=tracking(new THREE.PointsMaterial({size:.075,color:accent,
            transparent:true,opacity:.68,depthWrite:false,sizeAttenuation:true}));
          const cloud=new THREE.Points(geom,material);scene.add(cloud);
          const edges:number[]=[];
          if(graph){
            const byId=new Map(nodes.map(n=>[n.id,n]));
            for(const edge of graph.edges.slice(0,100)){
              const a=byId.get(edge.from),b=byId.get(edge.to);
              if(a&&b)edges.push(a.x,a.y,a.z,b.x,b.y,b.z);
            }
          }else{
            for(let i=1;i<nodes.length;i++)if(i%4!==0)
              edges.push(...coords.slice((i-1)*3,i*3),...coords.slice(i*3,(i+1)*3));
          }
          if(edges.length){
            const linesGeometry=tracking(new THREE.BufferGeometry());
            linesGeometry.setAttribute('position',new THREE.Float32BufferAttribute(edges,3));
            const linesMaterial=tracking(new THREE.LineBasicMaterial({color:accent,transparent:true,
              opacity:.17,depthWrite:false}));
            scene.add(new THREE.LineSegments(linesGeometry,linesMaterial));
          }
        }
        let active=document.visibilityState==='visible',onscreen=true,samples=0,average=0;
        const baseline=deriveSceneQuality({motion:quality==='high'?'cinematic':quality==='medium'?'standard':'subtle',
          density:'standard',devicePixelRatio:window.devicePixelRatio,
          hardwareConcurrency:navigator.hardwareConcurrency,
          saveData:(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData});
        r.setPixelRatio(baseline.pixelRatio);
        const measure=()=>{if(disposed||!element.isConnected)return;
          const width=Math.max(1,element.clientWidth),height=Math.max(1,element.clientHeight);
          camera.aspect=width/height;camera.updateProjectionMatrix();r.setSize(width,height,false);
        };
        const halt=()=>{if(animation)cancelAnimationFrame(animation);animation=0;};
        const schedule=()=>{if(!disposed&&active&&onscreen&&!animation)animation=requestAnimationFrame(render);};
        const render=(ms:number)=>{
          animation=0;if(disposed||!active||!onscreen||document.hidden)return;
          schedule();const interval=1000/Math.max(1,baseline.targetFps);
          if(ms-lastFrame<interval)return;
          const dt=Math.min((ms-lastFrame)/1000,.05);lastFrame=ms;
          if(dt>0&&dt<.2){average=average*.93+dt*.07;samples++;
            if(samples%90===0&&average>.038)r.setPixelRatio(1);}
          // Slow rotation, identical ratios to OG floating core and rings.
          coreGroup.rotation.y-=dt*.5;coreGroup.rotation.x+=dt*.2;
          coreInner.rotation.y+=dt*.16;
          orbitalGroup.rotation.z+=dt*.06;
          ringObjects.forEach((mesh,i)=>{mesh.rotation.z+=dt*rings[i].speed*.5;
            mesh.rotation.y+=dt*rings[i].speed*.2;});
          globe.rotation.y+=dt*.1;grid.rotation.z=Math.sin(ms*.00009)*.028;
          r.render(scene,camera);
        };
        const onLost=(event:Event)=>{event.preventDefault();halt();fail.current();};
        const onVisibility=()=>{active=document.visibilityState==='visible';if(active)schedule();else halt();};
        r.domElement.addEventListener('webglcontextlost',onLost,false);
        document.addEventListener('visibilitychange',onVisibility);
        observer=new IntersectionObserver(entries=>{onscreen=entries.some(e=>e.isIntersecting);
          if(onscreen)schedule();else halt();});observer.observe(element);
        resize=new ResizeObserver(measure);resize.observe(element);measure();schedule();
        detach=()=>{halt();r.domElement.removeEventListener('webglcontextlost',onLost);
          document.removeEventListener('visibilitychange',onVisibility);
          resources.forEach(resource=>resource.dispose());r.dispose();r.forceContextLoss();r.domElement.remove();};
      }catch{if(!disposed)fail.current();}
    };
    void start();
    return()=>{disposed=true;cancelAnimationFrame(animation);observer?.disconnect();resize?.disconnect();detach?.();};
  },[preset,quality,color,graph]);
  return <div ref={holder} className="gi-three-canvas gi-original-three" aria-hidden="true"/>;
}
