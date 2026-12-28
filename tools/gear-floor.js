// The soft shadow under the model: its outline is seen from below, blurred, and laid on an invisible floor.
import {
  CustomBlending, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, Scene,
  ShaderMaterial, WebGLRenderTarget,
} from "three";

const SPAN = 3.6;

export function floor(scene) {
  const plane = new PlaneGeometry(SPAN, SPAN).rotateX(Math.PI / 2);
  const eye = new OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0, 1.4);
  eye.rotation.x = Math.PI / 2;
  const depth = new ShaderMaterial({
    vertexShader: "varying float vNear; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vNear = gl_Position.z * 0.5 + 0.5; }",
    fragmentShader: "varying float vNear; void main() { float a = pow(1.0 - clamp(vNear, 0.0, 1.0), 2.6); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }",
  });
  const blur = new ShaderMaterial({
    uniforms: { tMap: { value: null }, uStep: { value: [0, 0] } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
      void main() {
        float sum = 0.0; float total = 0.0;
        for (int i = -6; i <= 6; i++) { float x = float(i); float w = exp(-x * x / 14.0); sum += texture2D(tMap, vUv + uStep * x).a * w; total += w; }
        gl_FragColor = vec4(0.0, 0.0, 0.0, sum / total);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const sheet = new Mesh(new PlaneGeometry(2, 2), blur);
  sheet.frustumCulled = false;
  const flat = new Scene();
  flat.add(sheet);
  const targets = [0, 1].map(() => new WebGLRenderTarget(256, 256));
  const ground = new Mesh(plane, new MeshBasicMaterial({
    map: targets[0].texture, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.62,
    premultipliedAlpha: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: 2,
  }));
  ground.scale.set(1, -1, 1);
  ground.renderOrder = -1;
  scene.add(ground);

  return {
    update(renderer, height) {
      ground.position.y = height;
      eye.position.y = height;
      ground.visible = false;
      const background = scene.environment;
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      scene.environment = null;
      scene.overrideMaterial = depth;
      renderer.setRenderTarget(targets[0]);
      renderer.clear();
      renderer.render(scene, eye);
      scene.overrideMaterial = null;
      scene.environment = background;
      for (const [from, to, step] of [[0, 1, [3 / 256, 0]], [1, 0, [0, 3 / 256]], [0, 1, [1.4 / 256, 0]], [1, 0, [0, 1.4 / 256]]]) {
        blur.uniforms.tMap.value = targets[from].texture;
        blur.uniforms.uStep.value = step;
        renderer.setRenderTarget(targets[to]);
        renderer.render(flat, eye);
      }
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = shadows;
      ground.visible = true;
    },
  };
}
