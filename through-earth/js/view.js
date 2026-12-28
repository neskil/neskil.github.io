// The picture: one full-screen triangle that traces a straight line per pixel
// from the eye through the planet to the far surface, and the country outlines
// as lines on top. WebGL 2, no library. There is no mirrored-map trick here:
// the far side comes out left-to-right because it is seen from underneath.
import { COUNTRIES, toVec } from './geo.js';

// Shared by both programs: where the hole is, in pixels from the top left.
const HOLE = `
uniform vec2 uCentre, uAxes; uniform float uOpen;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n1(float x,float s){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(hash(vec2(i,s)),hash(vec2(i+1.,s)),f); }
float ragged(float a){ // periodic: a is an angle
  float u=(a/6.2831853+.5);
  float r=0.;
  r+=(n1(u*13.,1.)*(1.-smoothstep(.92,1.,u))+n1(0.,1.)*smoothstep(.92,1.,u))*.05;
  r+=(n1(u*47.,2.)*(1.-smoothstep(.97,1.,u))+n1(0.,2.)*smoothstep(.97,1.,u))*.035;
  r+=(n1(u*160.,3.)*(1.-smoothstep(.99,1.,u))+n1(0.,3.)*smoothstep(.99,1.,u))*.012;
  return r;
}
// Below 1 is hole. Grows with uOpen.
float holeAt(vec2 px){
  vec2 q=(px-uCentre)/uAxes; float l=length(q);
  return l/max(uOpen,1e-4)+ragged(atan(q.y,q.x))-.05;
}`;

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;

const FS = `#version 300 es
precision highp float; precision highp int;
out vec4 o;
uniform vec2 uRes; uniform float uFocal, uTime, uHeat, uCam, uSunLocal, uFlash;
uniform vec3 uEye, uSun; uniform mat3 uToEarth, uToLocal;
uniform sampler2D uDay, uNight;
${HOLE}
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  float a=hash(i.xy+i.z*37.),b=hash(i.xy+vec2(1,0)+i.z*37.),c=hash(i.xy+vec2(0,1)+i.z*37.),d=hash(i.xy+vec2(1,1)+i.z*37.);
  float e=hash(i.xy+(i.z+1.)*37.),g=hash(i.xy+vec2(1,0)+(i.z+1.)*37.),h=hash(i.xy+vec2(0,1)+(i.z+1.)*37.),k=hash(i.xy+vec2(1,1)+(i.z+1.)*37.);
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),mix(mix(e,g,f.x),mix(h,k,f.x),f.y),f.z); }
float fbm(vec3 p){ return n3(p)*.55+n3(p*2.1)*.28+n3(p*4.3)*.17; }

// How much of the ray ahead lies inside a sphere of radius r.
float inside(float b,float c0,float r){ float h=b*b-(c0-r*r); if(h<=0.) return 0.; h=sqrt(h); return max(0.,-b+h)-max(0.,-b-h); }

vec3 sky(vec3 d){
  float day=smoothstep(-.14,.12,uSunLocal), h=clamp(d.z,0.,1.);
  vec3 c=mix(mix(vec3(.05,.07,.13),vec3(.01,.015,.04),h),mix(vec3(.78,.87,.93),vec3(.25,.5,.8),sqrt(h)),day);
  c+=vec3(.7,.3,.08)*exp(-h*7.)*(1.-abs(day*2.-1.));
  vec2 g=vec2(atan(d.x,d.y)*60.,asin(d.z)*60.); vec2 id=floor(g);
  float s=hash(id); vec2 off=vec2(hash(id+3.),hash(id+7.))*.6+.2;
  c+=(1.-day)*step(.93,s)*smoothstep(.12,.0,length(fract(g)-off))*vec3(.9,.95,1.);
  return c;
}
vec3 earth(vec3 d,vec3 dl){
  float b=dot(uEye,d), c=dot(uEye,uEye)-1.;
  float h=b*b-c, t=-b+sqrt(max(h,0.));
  if(t<2e-4||h<0.) return sky(normalize(vec3(dl.xy,max(dl.z,0.))));
  vec3 p=normalize(uEye+d*t);
  vec2 uv=vec2(atan(p.y,p.x)/6.2831853+.5,.5-asin(clamp(p.z,-1.,1.))/3.14159265);
  float u2=fract(uv.x+.5);
  vec2 dx=dFdx(uv),dy=dFdy(uv); float ax=dFdx(u2),ay=dFdy(u2);
  if(abs(ax)<abs(dx.x)) dx.x=ax; if(abs(ay)<abs(dy.x)) dy.x=ay;
  vec3 day=textureGrad(uDay,uv,dx,dy).rgb, night=textureGrad(uNight,uv,dx,dy).rgb;
  float s=dot(p,uSun), lit=smoothstep(-.1,.16,s);
  day=pow(day,vec3(.82))*1.12;
  night=night*1.25+pow(night,vec3(2.2))*vec3(5.,3.6,2.)*smoothstep(.12,.4,night.r);
  vec3 col=mix(night,day,lit);
  col+=vec3(.42,.17,.05)*exp(-pow((s-.02)*13.,2.))*.35;
  // Close by, the line hardly leaves the bedrock.
  float rock=1.-smoothstep(.015,.11,t);
  col=mix(col,vec3(.13,.09,.07)*(.7+.6*fbm(p*90.)),rock*(1.-uHeat));
  // The planet's insides, thin enough to see through until you fall into them.
  float man=inside(b,c+1.,.996), out_=inside(b,c+1.,.5462), inn=inside(b,c+1.,.1917);
  vec3 q=uEye+d*max(-b,0.); float churn=fbm(q*7.+vec3(0.,uTime*.05,uTime*.03));
  float k=1.+uHeat*7.;
  float gm=1.-exp(-man*.055*k), go=1.-exp(-(out_-inn*.6)*(.12+.34*churn)*k), gi=1.-exp(-inn*.75*k);
  col=mix(col,vec3(.42,.09,.04)*(.6+.8*churn),gm);
  col=mix(col,vec3(1.,.38,.08)*(.65+.6*churn),go);
  col=mix(col,vec3(1.,.86,.52),gi);
  // A bright edge where a core begins.
  float near=length(q)*step(b,0.); vec2 w=vec2(fwidth(near)*1.4+1e-4);
  col+=vec3(1.,.5,.2)*.38*(smoothstep(w.x,0.,abs(near-.5462))+smoothstep(w.x,0.,abs(near-.1917)))*step(.02,near);
  return col;
}
vec3 floorAt(vec3 d){
  vec3 wall=vec3(.835,.812,.765);
  if(d.z>-.02) return wall;
  vec2 q=d.xy/-d.z*1.4; float dist=length(q);
  float row=floor(q.x/.19); vec2 f=vec2(fract(q.x/.19),(q.y+hash(vec2(row,9.))*2.6)/2.6);
  float id=hash(vec2(row,floor(f.y)));
  float grain=n1(q.x*70.+n1(q.y*1.7+id*40.,row)*7.,id*9.);
  float fine=n1(q.x*420.+n1(q.y*3.,row)*9.,2.);
  vec3 c=mix(vec3(.79,.735,.64),vec3(.70,.63,.525),id*.55+grain*.3)*(.965+.05*fine);
  float wx=fwidth(q.x/.19)*1.1, wy=fwidth((q.y)/2.6)*1.1;
  float seam=1.-smoothstep(.012,.012+wx,min(f.x,1.-f.x)); seam=max(seam,1.-smoothstep(.0011,.0011+wy,min(fract(f.y),1.-fract(f.y))));
  c=mix(c,vec3(.36,.29,.22),seam*.75/(1.+wx*3.));
  return mix(c,wall,smoothstep(1.5,7.,dist));
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec3 dc=normalize(vec3((px.x-uCentre.x)/uFocal,-(px.y-uCentre.y)/uFocal,1.));
  vec3 dl=normalize(uToLocal*dc), de=normalize(uToEarth*dc);
  float e=uOpen<=0.?9.:holeAt(px);
  vec3 col; float al=1.;
  if(e<1.){
    col=earth(de,dl);
    // The cut edge: board, screed, soil, rock, dark.
    float k=(1.-e)/mix(.075,.13,uOpen)+ (n1(atan(px.y-uCentre.y,px.x-uCentre.x)*40.,5.)-.5)*.22;
    if(k<1.){
      vec3 s=k<.16?vec3(.66,.52,.36):k<.24?vec3(.16,.11,.08):k<.42?vec3(.52,.5,.46):k<.72?vec3(.33,.22,.14):vec3(.2,.16,.14);
      s*=.72+.5*hash(floor(px/3.))*.5+.2*n1(px.x*.05+px.y*.07,6.);
      s*=1.-k*.65;
      col=mix(s,col,smoothstep(.82,1.,k));
    } else col*=.62+.38*smoothstep(1.,2.6,k);
  } else {
    col=floorAt(dl);
    float sh=1.-.5*exp(-(e-1.)*22.)*step(.001,uOpen);
    if(uCam>.5){ al=1.-sh; col=vec3(0.); } else col*=sh;
  }
  col=mix(col,vec3(1.,.97,.9),uFlash); al=max(al,uFlash);
  o=vec4(col*al,al);
}`;

const LVS = `#version 300 es
in vec3 p; uniform vec3 uEye; uniform mat3 uToEarth; uniform vec2 uRes; uniform float uFocal; uniform vec2 uCentre; out float vLit; uniform vec3 uSun; out float vNear;
void main(){ vec3 r=p-uEye; vec3 c=r*uToEarth; vLit=smoothstep(-.1,.16,dot(p,uSun)); vNear=smoothstep(.04,.2,length(r));
  vec2 ndc=vec2((uCentre.x+0.)/uRes.x*2.-1.,1.-uCentre.y/uRes.y*2.);
  gl_Position=vec4(c.x*uFocal*2./uRes.x+ndc.x*c.z, c.y*uFocal*2./uRes.y+ndc.y*c.z, 0., c.z); }`;
const LFS = `#version 300 es
precision highp float; in float vLit,vNear; out vec4 o; uniform vec2 uRes; uniform float uLine;
${HOLE}
void main(){ vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); if(uOpen<=0.||holeAt(px)>.87) discard;
  float a=mix(.5,.3,vLit)*vNear*uLine; o=vec4(mix(vec3(.55,.8,1.),vec3(1.,.97,.88),vLit)*a,a); }`;

function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(t);
        gl.shaderSource(sh, s); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
        gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(p, i).name;
        u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u };
}

export function createView(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    let main, line, quad, coast, count, textures;
    const images = {};

    function texture(name) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(name === 'day' ? [18, 38, 70, 255] : [2, 10, 24, 255]));
        if (images[name]) fill(t, images[name]);
        return t;
    }
    function fill(t, img) {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const x = gl.getExtension('EXT_texture_filter_anisotropic');
        if (x) gl.texParameteri(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    function build() {
        main = program(gl, VS, FS); line = program(gl, LVS, LFS);
        quad = gl.createVertexArray(); gl.bindVertexArray(quad);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(main.p, 'a');
        gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        const v = [];
        for (const c of COUNTRIES) for (const r of c.rings) {
            for (let i = 0; i + 3 < r.length; i += 2) {
                // The map's own edges are not coastlines.
                if (Math.abs(r[i]) > 179.9 && Math.abs(r[i + 2]) > 179.9) continue;
                if (r[i + 1] < -89 || r[i + 3] < -89) continue;
                v.push(...toVec(r[i + 1], r[i]), ...toVec(r[i + 3], r[i + 2]));
            }
        }
        count = v.length / 3;
        coast = gl.createVertexArray(); gl.bindVertexArray(coast);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
        const l = gl.getAttribLocation(line.p, 'p');
        gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
        textures = { day: texture('day'), night: texture('night') };
    }
    build();
    let lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { build(); lost = false; });

    const ready = Promise.all(['day', 'night'].map(name => new Promise(done => {
        const img = new Image();
        img.onload = () => { images[name] = img; if (!lost) fill(textures[name], img); done(true); };
        img.onerror = () => done(false);
        img.src = 'img/' + name + '.webp';
    })));

    return {
        ready,
        /** s: { scale, centre, axes, focal, open, eye, sun, earth, local, time, heat, camera, sunLocal, flash } in CSS pixels. */
        draw(s) {
            if (lost) return;
            const W = canvas.width, H = canvas.height, k = s.scale;
            const cols = m => new Float32Array([...m.right, ...m.up, ...m.fwd]);
            gl.viewport(0, 0, W, H);
            for (const [pr, vao] of [[main, quad], [line, coast]]) {
                if (pr === line && s.open < 0.02) break;
                const u = pr.u;
                gl.useProgram(pr.p); gl.bindVertexArray(vao);
                gl.uniform2f(u.uRes, W, H);
                gl.uniform2f(u.uCentre, s.centre[0] * k, s.centre[1] * k);
                gl.uniform2f(u.uAxes, s.axes[0] * k, s.axes[1] * k);
                gl.uniform1f(u.uOpen, s.open); gl.uniform1f(u.uFocal, s.focal * k);
                gl.uniform3fv(u.uEye, s.eye); gl.uniform3fv(u.uSun, s.sun);
                gl.uniformMatrix3fv(u.uToEarth, false, cols(s.earth));
                if (pr === main) {
                    gl.uniformMatrix3fv(u.uToLocal, false, cols(s.local));
                    gl.uniform1f(u.uTime, s.time); gl.uniform1f(u.uHeat, s.heat); gl.uniform1f(u.uCam, s.camera ? 1 : 0);
                    gl.uniform1f(u.uSunLocal, s.sunLocal); gl.uniform1f(u.uFlash, s.flash);
                    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.day); gl.uniform1i(u.uDay, 0);
                    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.night); gl.uniform1i(u.uNight, 1);
                    gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3);
                } else {
                    gl.uniform1f(u.uLine, 1 - s.heat);
                    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.LINES, 0, count);
                }
            }
        },
    };
}
