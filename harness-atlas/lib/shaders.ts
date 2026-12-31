import { CylinderGeometry, Mesh, ShaderMaterial, TorusGeometry, type Group } from "three";

// Qualitative overlays for the exposure guide. These colors are illustrative,
// with no calibrated physical scale. The model's local X axis follows the cable.
export function addExposure(model: Group, type: "thermal" | "emi") {
  const clock = { value: 0 };
  const surface = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: clock },
    vertexShader: `
      varying vec2 surfaceUV;
      varying float rim;
      void main() {
        surfaceUV = uv;
        rim = 1.0 - abs(normalize(normalMatrix * normal).z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: type === "thermal" ? `
      varying vec2 surfaceUV;
      varying float rim;
      uniform float time;
      void main() {
        float x = surfaceUV.y + 0.06 * cos(surfaceUV.x * 6.283 + time);
        float heat = smoothstep(0.10, 0.85, x + 0.10 * sin(time));
        vec3 cold = vec3(0.02, 0.25, 0.92);
        vec3 hot = vec3(1.0, 0.1, 0.01);
        vec3 color = mix(cold, vec3(1.0, 0.87, 0.08), smoothstep(0.1, 0.6, heat));
        color = mix(color, hot, smoothstep(0.6, 1.0, heat));
        float contour = pow(0.5 + 0.5 * sin(x * 66.0), 18.0);
        gl_FragColor = vec4(color + 0.25 * contour + 0.18 * rim, 0.74);
      }` : `
      varying vec2 surfaceUV;
      varying float rim;
      uniform float time;
      void main() {
        float wave = 0.5 + 0.5 * cos(12.56 * surfaceUV.y - time * 3.0);
        gl_FragColor = vec4(0.12, 0.4 + wave * 0.45, 1.0, 0.27 + 0.3 * wave + rim * 0.18);
      }`,
  });
  const overlay = new Mesh(new CylinderGeometry(0.97, 0.97, 4.3, 72, 1, true), surface);
  overlay.rotation.z = -Math.PI / 2;
  overlay.position.x = 1;
  model.add(overlay);

  const rings = type === "emi" ? Array.from({ length: 7 }, (_, index) => {
    const ring = new Mesh(new TorusGeometry(1.22, 0.025, 8, 80), surface);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = -1.05 + index * 0.65;
    model.add(ring);
    return ring;
  }) : [];

  return (seconds: number) => {
    clock.value = seconds;
    rings.forEach((ring, index) => {
      ring.scale.setScalar(1 + 0.11 * Math.sin(seconds * 3 - index));
    });
  };
}
