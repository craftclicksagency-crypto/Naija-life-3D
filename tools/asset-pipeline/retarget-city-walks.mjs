/** Retarget the authored city walk and run onto the two uploads that had no skeleton. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { Matrix4, Quaternion, Vector3 } from 'three';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const publicModels = 'apps/client/public/models';
const source = await io.read(publicModels+'/outfits/musician_star.glb');
const sourceRoot = source.getRoot();
const name = node => node.getName().replace(/^mixamorig:/i,'');
const nodes = new Map(sourceRoot.listSkins()[0].listJoints().map(node=>[name(node),node]));
const rest = new Map([...nodes].map(([key,node])=>[key,{rotation:[...node.getRotation()],position:[...node.getTranslation()]}]));
const position = node => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(node.getWorldMatrix()));
const rotation = node => new Quaternion().setFromRotationMatrix(new Matrix4().fromArray(node.getWorldMatrix()).extractRotation(new Matrix4().fromArray(node.getWorldMatrix())));

const nextJoint = {
  LeftArm:'LeftForeArm',LeftForeArm:'LeftHand',RightArm:'RightForeArm',RightForeArm:'RightHand',
  LeftUpLeg:'LeftLeg',LeftLeg:'LeftFoot',RightUpLeg:'RightLeg',RightLeg:'RightFoot',
};

function sample(channel, time) {
  const sampler = channel.getSampler();
  const input = sampler.getInput(), output = sampler.getOutput();
  const keys = input.getArray();
  let frame = 0;
  while (frame + 1 < keys.length && keys[frame+1] < time) frame++;
  const next = Math.min(keys.length-1,frame+1);
  const t = frame===next ? 0 : Math.max(0,Math.min(1,(time-keys[frame])/(keys[next]-keys[frame])));
  const a = output.getElement(frame,[]), b = output.getElement(next,[]);
  if (channel.getTargetPath()==='rotation') return new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b),t).normalize().toArray();
  return a.map((value,i)=>value+(b[i]-value)*t);
}

for(const id of ['street_guy','rider']){
  const file=publicModels+'/characters/'+id+'.glb';
  const doc=await io.read(file), content=doc.getRoot();
  const target=new Map(content.listSkins()[0].listJoints().map(node=>[name(node),node]));
  const frames=new Map([...target].map(([key,node])=>[key,{p:position(node),q:rotation(node),local:[...node.getRotation()]}]));
  const acc=(type,values)=>doc.createAccessor().setBuffer(content.listBuffers()[0]).setType(type).setArray(new Float32Array(values));
  content.listAnimations().forEach(clip=>clip.dispose());
  for(const clipName of ['Walking','Running']){
    const original=sourceRoot.listAnimations().find(clip=>clip.getName()===clipName);
    const channels=original.listChannels().filter(channel=>nodes.has(name(channel.getTargetNode()))&&['rotation','translation'].includes(channel.getTargetPath()));
    const duration=Math.max(...channels.map(channel=>channel.getSampler().getInput().getMax([])[0]));
    const count=Math.max(2,Math.ceil(duration*30)+1);
    const times=Array.from({length:count},(_,i)=>i*duration/(count-1));
    const bindSource=new Map();
    function resetSource() {
      for(const [key,node] of nodes){const pose=rest.get(key);node.setRotation(pose.rotation).setTranslation(pose.position);}
    }
    resetSource();
    nodes.forEach((node,key)=>bindSource.set(key,rotation(node)));
    const tracks=new Map([...target].map(([key])=>[key,[]]));
    const pelvis=[];
    let origin;
    for(const time of times){
      resetSource();
      for (const channel of channels) {
        const target=channel.getTargetNode(), value=sample(channel,time);
        if(channel.getTargetPath()==='rotation') target.setRotation(value);
        else target.setTranslation(value);
      }
      const hip=position(nodes.get('Hips'));
      origin??=hip.y;
      pelvis.push(0,frames.get('Hips').p.y + Math.max(-.09,Math.min(.09,hip.y-origin)),0);
      const world=new Map();
      for(const [key,node] of target){
        const frame=frames.get(key), from=nodes.get(key), child=nextJoint[key];
        let desired=frame.q.clone();
        if(child&&target.has(child)&&nodes.has(child)&&from){
          const bindDir=frames.get(child).p.clone().sub(frame.p).normalize();
          const direction=position(nodes.get(child)).sub(position(from)).normalize();
          const stunt=id==='street_guy'&&key.startsWith('Right')&&/Arm/.test(key);
          if(stunt)direction.lerp(bindDir,.82).normalize();
          desired.premultiply(new Quaternion().setFromUnitVectors(bindDir,direction));
        } else if(from){
          const delta=rotation(from).multiply(bindSource.get(key).clone().invert());
          const amount=key==='Hips'?.6:key==='Head'?.55:key==='Spine'?.7:.85;
          desired.premultiply(new Quaternion().slerp(delta,amount));
        }
        const parent=node.getParentNode();
        const parentRotation=parent ? world.get(name(parent)) ?? rotation(parent) : new Quaternion();
        const q=parentRotation.clone().invert().multiply(desired);
        if(/Hand/.test(key)){
          // Keep the authored glove or hand and any held prop aligned with the forearm.
          q.fromArray(frame.local);
          desired=parentRotation.clone().multiply(q);
        }
        world.set(key,desired);
        const track=tracks.get(key);
        if(track.length && new Quaternion().fromArray(track.slice(-4)).dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);
        track.push(...q.toArray());
      }
    }
    const clip=doc.createAnimation(clipName), input=acc('SCALAR',times);
    const add=(node,path,output)=>{
      const sampler=doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
      clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    add(target.get('Hips'),'translation',acc('VEC3',pelvis));
    for(const [key,values] of tracks)add(target.get(key),'rotation',acc('VEC4',values));
    console.log(id,clipName,count+' samples');
  }
  await doc.transform(prune({keepAttributes:true}));
  await io.write(file,doc);
}
