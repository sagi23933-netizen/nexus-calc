import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const mat = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const target = (o = {}) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
const STEPS = 5;

/**
 * Scene, glow and lens in as few full-size passes as possible: the scene is resolved once, the glow lives
 * on a quarter-size pyramid, and the lens, tone curve and grade are one pass straight to the canvas.
 */
export class Post {
  constructor(renderer) {
    this.r = renderer; this.rt = target({ samples: 4, depthBuffer: true }); this.mips = Array.from({ length: STEPS }, () => target());
    this.down = new FullScreenQuad(mat({ t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: -1 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float th;
      vec3 s(vec2 o){ return min(texture2D(t,vUv+o*px).rgb,vec3(24.)); }
      void main(){ vec3 c=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25; if(th>=0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(th,th+.6,l); } gl_FragColor=vec4(c,1.); }`));
    this.up = new FullScreenQuad(mat({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; vec3 s(vec2 o){ return texture2D(t,vUv+o*px).rgb; }
      void main(){ vec3 c=s(vec2(0.))*4.+(s(vec2(1.,0.))+s(vec2(-1.,0.))+s(vec2(0.,1.))+s(vec2(0.,-1.)))*2.+s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)); gl_FragColor=vec4(c/16.*k,1.); }`, { blending: THREE.AdditiveBlending, transparent: true }));
    this.frost = Array.from({ length: 3 }, () => target()); this.soft = new FullScreenQuad(mat({ t: { value: null }, px: { value: new THREE.Vector2() }, cap: { value: 2 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float cap; vec3 s(vec2 o){ return min(texture2D(t,vUv+o*px).rgb,vec3(cap)); }
      void main(){ vec3 c=s(vec2(0.))*2.+s(vec2(1.5,.5))+s(vec2(-1.5,-.5))+s(vec2(-.5,1.5))+s(vec2(.5,-1.5))+s(vec2(2.,-2.))*.5+s(vec2(-2.,2.))*.5+s(vec2(2.,2.))*.5+s(vec2(-2.,-2.))*.5; gl_FragColor=vec4(c/8.,1.); }`));
    this.u = { tDiffuse: { value: this.rt.texture }, tGlow: { value: this.mips[0].texture }, uGlow: { value: 0.3 }, uT: { value: 0 }, uSpeed: { value: 0 }, uRain: { value: 0 }, uAsp: { value: 1.78 }, uSharp: { value: 0 }, uPx: { value: new THREE.Vector2() }, uC: { value: new THREE.Vector2(0.5, 0.55) } };
    this.lens = new FullScreenQuad(mat(this.u, `varying vec2 vUv; uniform sampler2D tDiffuse,tGlow; uniform float uT,uSpeed,uRain,uAsp,uGlow,uSharp; uniform vec2 uC,uPx;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      vec2 drops(vec2 uv,float n){ vec2 p=uv*vec2(uAsp,1.)*n, id=floor(p); float r=h(id), life=fract(uT*.16+r*7.); vec2 o=vec2(h(id+1.7),h(id+4.1))*.5-.25; vec2 d=fract(p)-.5-o; d.y*=.82; float s=.16*fract(r*17.)*(1.-life)+.03; float m=smoothstep(s,s*.55,length(d))*step(1.-uRain*.42,r); return d*m; }
      void main(){ vec2 uv=vUv; if(uRain>.01){ uv-=(drops(vUv,9.)+drops(vUv+.37,17.)*.6)*.55; }
        vec2 d=uv-uC; float w=uSpeed*smoothstep(.20,.75,length(d*vec2(1.,1.1)))*.05; vec3 c=texture2D(tDiffuse,uv).rgb;
        if(w>.0008){ for(int i=1;i<6;i++) c+=texture2D(tDiffuse,uv-d*w*(float(i)/5.)).rgb; c/=6.; }
        else if(uSharp>0.){ vec3 n=texture2D(tDiffuse,uv+vec2(uPx.x,0.)).rgb+texture2D(tDiffuse,uv-vec2(uPx.x,0.)).rgb+texture2D(tDiffuse,uv+vec2(0.,uPx.y)).rgb+texture2D(tDiffuse,uv-vec2(0.,uPx.y)).rgb; vec3 m=n*.25; c=clamp(c+(c-m)*uSharp,m*.5,m*2.+.02); }
        c+=texture2D(tGlow,uv).rgb*uGlow;
        vec2 v=vUv-.5; c*=1.-dot(v,v)*.62; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10); c*=mix(vec3(.965,.99,1.05),vec3(1.035,1.,.955),smoothstep(.03,.7,l)); c+=(h(vUv*711.+fract(uT))-.5)*.006*(1.+l); gl_FragColor=vec4(max(c,0.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, { toneMapped: true })); this.threshold = 1;
  }
  setSize(w, h, samples) {
    if (this.rt.samples !== samples) { this.rt.dispose(); this.rt.samples = samples; } this.rt.setSize(w, h); this.u.uPx.value.set(1 / w, 1 / h); this.u.uAsp.value = w / h;
    this.frost.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2))));
  }
  /** `over` is a second scene that lies on the first one; scene may be null when it covers everything. */
  render(scene, camera, over, glass) {
    const { r, mips, down, up } = this, auto = r.autoClear; r.setRenderTarget(this.rt); if (scene) r.render(scene, camera); r.autoClear = false; if (over) { if (scene) r.clearDepth(); else r.clear(); r.render(over, camera); }
    let src = this.rt; mips.forEach((m, i) => { const u = down.material.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.th.value = i ? -1 : this.threshold; r.setRenderTarget(m); down.render(r); src = m; });
    for (let i = STEPS - 1; i > 0; i--) { const u = up.material.uniforms; u.t.value = mips[i].texture; u.px.value.set(1 / mips[i].width, 1 / mips[i].height); u.k.value = 0.85; r.setRenderTarget(mips[i - 1]); up.render(r); }
    const frosted = glass?.any, [a, b, c] = this.frost, blur = (from, to) => { const u = this.soft.material.uniforms; u.t.value = from.texture; u.px.value.set(1 / from.width, 1 / from.height); u.cap.value = 2.4 / Math.max(r.toneMappingExposure, 0.05); r.setRenderTarget(to); this.soft.render(r); }; if (frosted) { blur(this.rt, a); blur(a, b); blur(b, c); blur(c, b); blur(b, a); }
    r.setRenderTarget(null); this.lens.render(r); if (frosted) glass.draw(r, a.texture, this.rt.texture, this.rt.width, this.rt.height); r.autoClear = auto;
  }
}
