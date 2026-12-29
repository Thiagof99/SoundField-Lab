import { pixelRatio } from '../floor-plan/viewport';
import { mesh, Model } from './mesh';

export interface Camera {
  x: number;
  y: number;
  yaw: number;
  tilt: number;
  zoom: number;
}
export const initial: Camera = { x: 0, y: 0, yaw: -0.38, tilt: 0.74, zoom: 1 };
const vertexSource = `
attribute vec3 position, colour;
uniform vec2 room, aspect, shift;
uniform vec3 view;
varying vec3 tint;
varying vec2 uv;
void main(){
 uv=position.xy/room; tint=colour;
 vec2 p=(position.xy-0.5*room)/max(room.x,room.y);
 float c=cos(view.x),s=sin(view.x);
 vec2 r=mat2(c,s,-s,c)*p;
 float z=position.z/max(room.x,room.y);
 float y=-r.y*cos(view.y)+z*sin(view.y);
 float d=-r.y*sin(view.y)-z*cos(view.y);
 gl_Position=vec4(vec2(r.x,y)*aspect*view.z+shift,d,1.);
}`;
const fragmentSource = `
precision mediump float;
varying vec3 tint;
varying vec2 uv;
uniform sampler2D field;
void main(){
 vec4 result=tint.r<0.?texture2D(field,uv):vec4(tint,1.);
 if(result.a<.5)discard;
 gl_FragColor=result;
}`;

export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const program = gl.createProgram(),
    buffer = gl.createBuffer(),
    texture = gl.createTexture();
  const dispose = () => {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.useProgram(null);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  if (!program || !buffer || !texture) {
    dispose();
    return null;
  }
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      dispose();
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, offset] of [
    ['position', 0],
    ['colour', 12],
  ] as const) {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, offset);
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const room = uniform('room'),
    aspect = uniform('aspect'),
    view = uniform('view'),
    shift = uniform('shift');
  gl.enable(gl.DEPTH_TEST);
  const backdrop = document.createElement('canvas');
  backdrop.width = backdrop.height = 512;
  let count = 0;
  return {
    update(model: Model) {
      const data = mesh(model);
      count = data.length / 6;
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.uniform2f(room, model.layout.room.widthM!, model.layout.room.depthM!);
    },
    floor(
      model: Pick<Model, 'outline' | 'layout'>,
      image: HTMLCanvasElement | null,
      stale: boolean,
    ) {
      const ctx = backdrop.getContext('2d')!;
      ctx.clearRect(0, 0, 512, 512);
      ctx.save();
      ctx.beginPath();
      for (const p of model.outline)
        ctx.lineTo(
          (p.x / model.layout.room.widthM!) * 512,
          (p.y / model.layout.room.depthM!) * 512,
        );
      ctx.clip();
      ctx.fillStyle = '#24364a';
      ctx.fillRect(0, 0, 512, 512);
      if (image) {
        ctx.globalAlpha = stale ? 0.4 : 1;
        ctx.drawImage(image, 0, 0, 512, 512);
      }
      ctx.restore();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backdrop);
    },
    render(cam: Camera) {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      const ratio = pixelRatio(w, h),
        width = Math.round(w * ratio),
        height = Math.round(h * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.05, 0.075, 0.11, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(aspect, Math.min(w, h * 1.25) / w, Math.min(w, h * 1.25) / h);
      gl.uniform3f(view, cam.yaw, cam.tilt, 1.42 * cam.zoom);
      gl.uniform2f(shift, (2 * cam.x) / w, (-2 * cam.y) / h);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
    dispose,
  };
}
