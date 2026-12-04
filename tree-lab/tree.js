import * as THREE from 'three';

// BAD COMPANY — isolated 3D tree study (no localStorage, no Telegram credentials)
const box=document.getElementById('scene');
const message=document.getElementById('message');
const status=document.getElementById('status');
let renderer,scene,camera,tree,starGroup,clock,newW=0,newH=0;
try{
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.35;
  renderer.setClearColor(0x000000,0);
  box.insertBefore(renderer.domElement,box.querySelector('.snow-overlay'));
  scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2(0x170d28,.028);
  camera=new THREE.PerspectiveCamera(33,1,.1,80);
  camera.position.set(0,4.0,16.9);
  camera.lookAt(0,3.8,0);
  scene.add(new THREE.HemisphereLight(0xdbdcff,0x182318,2.1));
  const key=new THREE.DirectionalLight(0xffe6bf,2.8);
  key.position.set(-5,9,7);scene.add(key);
  const rim=new THREE.DirectionalLight(0xa15ef9,1.55);
  rim.position.set(6,7,-4);scene.add(rim);
  const fill=new THREE.PointLight(0xa073ff,120,18);
  fill.position.set(-4,3.5,4);scene.add(fill);
  tree=new THREE.Group();scene.add(tree);
  clock=new THREE.Clock();
  let seed=91024;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const green=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,metalness:0,side:THREE.DoubleSide});
  const bark=new THREE.MeshStandardMaterial({color:0x50342b,roughness:1});
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.065,.24,6.65,11),bark);
  trunk.position.y=3.25;tree.add(trunk);

  // Branches are woody radial limbs carrying many volumetric needle clusters.
  const tiers=31;
  let branchCount=0;
  for(let level=0;level<tiers;level++)branchCount+=Math.floor(13+(1-level/tiers)*5);
  const branchGeo=new THREE.CylinderGeometry(.015,.07,1,5,1);
  const limbs=new THREE.InstancedMesh(branchGeo,bark,branchCount);
  limbs.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  tree.add(limbs);
  const needles=[];
  let index=0;
  const up=new THREE.Vector3(0,1,0),quat=new THREE.Quaternion(),tmp=new THREE.Object3D();
  for(let level=0;level<tiers;level++){
    const t=level/(tiers-1),y=0.46+t*5.96;
    const spread=2.64*Math.pow(1-t,0.91)+.12;
    const count=Math.floor(10+(1-t)*4);
    for(let k=0;k<count;k++){
      const a=2*Math.PI*k/count+level*1.32+(random()-.5)*.19;
      const length=spread*(.83+.23*random());
      const dx=Math.cos(a),dz=Math.sin(a);
      const sy=y+(random()-.5)*.08, ey=y-.19*(1-t)-.10;
      const from=new THREE.Vector3(dx*.07,sy,dz*.07);
      const to=new THREE.Vector3(dx*length,ey,dz*length);
      const delta=to.clone().sub(from);
      tmp.position.copy(from).add(to).multiplyScalar(.5);
      tmp.quaternion.setFromUnitVectors(up,delta.clone().normalize());
      tmp.scale.set(1,delta.length(),1);tmp.updateMatrix();
      limbs.setMatrixAt(index++,tmp.matrix);
      // Needles fan out along every branch. Their 3D form makes the tree readable
      // from any angle, rather than a flat triangle or rotating photo.
      const segments=9;
      for(let j=1;j<=segments;j++){
        const u=j/(segments+1);
        const midX=dx*length*u,midZ=dz*length*u;
        const midY=sy+(ey-sy)*u;
        const fanRadius=(.29+.19*(1-t))*(.90-u*.20);
        for(let l=0;l<15;l++){
          const side=(l/14-.5)*2;
          const ang=a+side*1.24;
          const offset=fanRadius*(.25+random()*1.05);
          const px=midX+Math.cos(a+Math.PI/2)*side*offset+(random()-.5)*.12;
          const pz=midZ+Math.sin(a+Math.PI/2)*side*offset+(random()-.5)*.12;
          const py=midY+(random()-.5)*.25+Math.sin(l*1.3)*.055;
          const height=.28+random()*.31+(1-t)*.09;
          const width=.083+random()*.075+(1-t)*.017;
          needles.push({px,py,pz,height,width,ang:a+(random()-.5)*1.4,color:random()});
        }
      }
      // Fine branch-tip sprays keep the outline irregular.
      for(let m=0;m<14;m++){
        const r=.83+random()*.19;
        needles.push({px:dx*length*r+(random()-.5)*.22,py:sy+(ey-sy)*r+(random()-.5)*.2,pz:dz*length*r+(random()-.5)*.22,height:.29+random()*.31,width:.085+random()*.073,ang:a+(random()-.5),color:random()});
      }
    }
  }
  limbs.instanceMatrix.needsUpdate=true;
  const coneGeo=new THREE.ConeGeometry(1,1,6,1);
  const foliage=new THREE.InstancedMesh(coneGeo,green,needles.length);
  foliage.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const palette=[new THREE.Color('#0c382a'),new THREE.Color('#15543a'),new THREE.Color('#216a48'),new THREE.Color('#2c7651'),new THREE.Color('#356e50'),new THREE.Color('#1b5f43')];
  const tilt=new THREE.Euler(),rot=new THREE.Quaternion(),col=new THREE.Color();
  needles.forEach((v,i)=>{
    tmp.position.set(v.px,v.py,v.pz);
    tilt.set(.24+(v.color-.5)*.38,v.ang,.43+(v.color-.5)*.55,'YXZ');
    rot.setFromEuler(tilt);tmp.quaternion.copy(rot);
    tmp.scale.set(v.width,v.height,v.width);tmp.updateMatrix();
    foliage.setMatrixAt(i,tmp.matrix);
    col.copy(palette[Math.min(palette.length-1,Math.floor(v.color*palette.length))]).multiplyScalar(.88+v.color*.26);
    foliage.setColorAt(i,col);
  });
  foliage.instanceMatrix.needsUpdate=true;
  foliage.instanceColor.needsUpdate=true;
  foliage.frustumCulled=false;
  tree.add(foliage);
  // A single star, without preset baubles, gifts or decorations.
  const starShape=new THREE.Shape();
  for(let i=0;i<10;i++){
    const a=-Math.PI/2+i*Math.PI/5;
    const radius=i%2?.17:.38;
    const x=Math.cos(a)*radius,y=Math.sin(a)*radius;
    if(i===0)starShape.moveTo(x,y);else starShape.lineTo(x,y);
  }
  starShape.closePath();
  const starGeo=new THREE.ExtrudeGeometry(starShape,{depth:.07,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.034,bevelThickness:.03});
  const starMat=new THREE.MeshStandardMaterial({color:0xffe3a0,emissive:0xffbe44,emissiveIntensity:1.55,metalness:.65,roughness:.17});
  starGroup=new THREE.Group();
  const star=new THREE.Mesh(starGeo,starMat);
  star.position.z=-.035;starGroup.add(star);
  starGroup.position.y=6.9;tree.add(starGroup);
  const starLight=new THREE.PointLight(0xffd48d,7,3.4);starGroup.add(starLight);

  // Soft snowy ground, outside the rotating tree.
  const ground=new THREE.Mesh(new THREE.CircleGeometry(3.35,64),new THREE.MeshStandardMaterial({color:0xddd4f3,roughness:1,transparent:true,opacity:.85}));
  ground.rotation.x=-Math.PI/2;ground.position.y=.02;scene.add(ground);
  for(let i=0;i<120;i++){
    const a=random()*Math.PI*2,r=2.2+random()*1.08;
    const pebble=new THREE.Mesh(new THREE.IcosahedronGeometry(.025+random()*.042,0),new THREE.MeshBasicMaterial({color:0xfffaff}));
    pebble.position.set(Math.cos(a)*r,.035,Math.sin(a)*r);scene.add(pebble);
  }
  message.hidden=true;
  status.textContent='Готово: вращай дерево пальцем • 3D-тест без игрушек';
  const reset=document.getElementById('reset');
  reset.addEventListener('click',()=>{targetRotation=0});
  let targetRotation=.14,currentRotation=.14,drag=false,lastX=0,lastMove=0;
  function pointerDown(e){drag=true;lastX=e.clientX;lastMove=performance.now();renderer.domElement.setPointerCapture(e.pointerId)}
  function pointerMove(e){if(!drag)return;const dx=e.clientX-lastX;lastX=e.clientX;targetRotation+=dx*.012;lastMove=performance.now()}
  function pointerUp(){drag=false}
  renderer.domElement.addEventListener('pointerdown',pointerDown);
  renderer.domElement.addEventListener('pointermove',pointerMove);
  renderer.domElement.addEventListener('pointerup',pointerUp);
  renderer.domElement.addEventListener('pointercancel',pointerUp);
  function resize(){const rect=box.getBoundingClientRect();const w=Math.max(1,Math.floor(rect.width)),h=Math.max(1,Math.floor(rect.height));if(w===newW&&h===newH)return;newW=w;newH=h;renderer.setSize(w,h,false);camera.aspect=w/h;
    // Keep the entire spruce visible, including the star and the base.
    const aspect=w/h;camera.position.z=aspect<.65?18.7:16.5;
    camera.lookAt(0,3.55,0);camera.updateProjectionMatrix()}
  const observer=new ResizeObserver(resize);observer.observe(box);resize();
  function frame(){
    requestAnimationFrame(frame);
    const elapsed=clock.getElapsedTime();
    currentRotation+=(targetRotation-currentRotation)*.085;
    tree.rotation.y=currentRotation;
    // Barely perceptible natural sway, not a continuous carousel spin.
    tree.rotation.z=Math.sin(elapsed*.53)*.007+Math.sin(elapsed*.27+.6)*.004;
    tree.rotation.x=Math.sin(elapsed*.39+.7)*.004;
    starGroup.rotation.y=Math.sin(elapsed*.6)*.14;starGroup.position.y=6.9+Math.sin(elapsed*1.1)*.025;
    renderer.render(scene,camera);
  }
  frame();
  // Do not show the geometric placeholder while awaiting the real model.
  tree.visible=false;
  message.hidden=false;
  message.textContent='Загрузка 3D-модели настоящей ели…';
  status.textContent='Ожидаем текстурированную модель, не показываем прежнюю пиксельную ёлку';
  (async()=>{
    try{
      const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
      const loader=new GLTFLoader();
      const gltf=await loader.loadAsync('https://tevy.dev/models/norway-spruce/v1/lod0.glb');
      const model=gltf.scene;
      const bounds=new THREE.Box3().setFromObject(model);
      const dims=bounds.getSize(new THREE.Vector3());
      if(!(dims.y>0))throw new Error('3D model has no measurable height');
      const scale=6.55/dims.y;
      const center=bounds.getCenter(new THREE.Vector3());
      model.scale.setScalar(scale);
      model.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
      model.traverse(obj=>{
        if(!obj.isMesh)return;
        for(const mat of (Array.isArray(obj.material)?obj.material:[obj.material])){
          if(mat){mat.side=THREE.DoubleSide;mat.needsUpdate=true;}
        }
      });
      tree.children.slice().forEach(child=>{if(child!==starGroup)tree.remove(child)});
      tree.add(model);
      tree.visible=true;
      message.hidden=true;
      status.textContent='Текстурированная 3D-модель загружена • вращение пальцем';
    }catch(error){
      tree.visible=false;
      console.warn('Real 3D tree unavailable:',error);
      message.hidden=false;
      message.textContent='Реалистичная 3D-модель не загрузилась. Старую искусственную ёлку больше не показываем.';
      status.textContent='Нужна проверенная локальная модель ели с текстурами';
    }
  })();

  // CSS particles are intentionally independent of WebGL camera.
  const overlay=box.querySelector('.snow-overlay');
  for(let i=0;i<60;i++){let p=document.createElement('i');p.style.setProperty('--x',((i*37.27)%100)+'%');p.style.setProperty('--r',(1+(i%4)*.65)+'px');p.style.setProperty('--t',(7+i%12)+'s');p.style.setProperty('--d',(-i*.47)+'s');p.style.setProperty('--o',(.35+(i%5)*.1));overlay.append(p)}
}catch(error){
  console.error('3D preview unavailable',error);
  message.textContent='3D-просмотр не запустился на этом устройстве. Проверь подключение к интернету и попробуй открыть страницу ещё раз.';
  status.textContent='Ошибка загрузки 3D-сцены';
}
