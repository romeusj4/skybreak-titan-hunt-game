import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import htm from "htm";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";

const html = htm.bind(React.createElement);

const FIXED_FACES = {
  aria: "faces/scout-01.jpg",
  kade: "faces/scout-02.jpg",
  mira: "faces/scout-03.jpg",
  sunbrand: "faces/titan-01.jpg",
  dustmaw: "faces/titan-02.jpg",
  thornback: "faces/titan-03.jpg",
};

const SCOUTS = [
  { id: "aria", name: "Aria Vale", call: "THE SKYRUNNER", role: "Aerial blade scout", ability: "Gale Break", color: "#e5ad67", dark: "#533d33", stats: [4, 3, 5], bio: "A fearless rooftop courier who turned a hand-built tether rig into the fastest rescue route in the district.", team: "scouts" },
  { id: "kade", name: "Kade Rowan", call: "THE IRONWARD", role: "Heavy vanguard", ability: "Aegis Crash", color: "#93bdac", dark: "#354b4a", stats: [5, 5, 2], bio: "A patient defender carrying a custom counterweight rig and a reputation for never leaving a squadmate behind.", team: "scouts" },
  { id: "mira", name: "Mira Sol", call: "THE LANTERN", role: "Field medic", ability: "Pulse Bloom", color: "#dd9e9c", dark: "#543b44", stats: [2, 4, 5], bio: "A quick-thinking medic whose signal flares and precise strikes keep the whole squad moving.", team: "scouts" },
];

const TITANS = [
  { id: "sunbrand", name: "Ridgeback Brute", call: "THE WILDBACK", role: "Feral frontier titan", ability: "Rift Howl", color: "#b6a48e", dark: "#514842", stats: [3, 4, 3], bio: "A broad-backed frontier creature with a sweeping mane of dark stone ridges and a rattling ground pulse.", team: "titans", form: "beast" },
  { id: "dustmaw", name: "Dune Crawler", call: "THE DUNE CRAWLER", role: "Four-limbed siege beast", ability: "Rift Charge", color: "#c5ad82", dark: "#665440", stats: [4, 4, 2], bio: "A low-slung stoneback that barrels through barricades and pins down fast-moving squads.", team: "titans", form: "crawler" },
  { id: "thornback", name: "Colossal Cinder", call: "THE COLOSSAL EMBER", role: "Steam-shrouded colossus", ability: "Cinderfall", color: "#dc8968", dark: "#552d2c", stats: [2, 5, 2], bio: "A towering heat-shrouded giant whose ember seams glow beneath dark, layered plates.", team: "titans", form: "colossus" },
];

const ROSTER = [...SCOUTS, ...TITANS];
const TEAM_NAMES = { scouts: "Scout Amazing Trio", titans: "Titan Terrible Trio" };
const CHARACTER_NAMES_KEY = "skybreak-original-names-v2";

function readCharacterNames() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHARACTER_NAMES_KEY) || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return ROSTER.reduce((names, character) => {
      const name = saved[character.id];
      if (typeof name === "string" && name.trim()) names[character.id] = name.trim().slice(0, 32);
      return names;
    }, {});
  } catch (error) {
    console.warn("Could not read saved character names.", error);
    return {};
  }
}

const BLOCKS = (() => {
  const blocks = [];
  const rows = [-58, -39, -20, 20, 39, 58];
  const columns = [-58, -39, -18, 18, 39, 58];
  rows.forEach((z, zi) => columns.forEach((x, xi) => {
    if ((xi * 3 + zi * 5) % 7 === 0 || (Math.abs(x) < 12 && Math.abs(z) < 12)) return;
    const seed = (xi * 17 + zi * 29 + 13) % 100;
    blocks.push({
      x: x + (seed % 5) - 2,
      z: z + ((seed * 3) % 5) - 2,
      w: 12 + seed % 5,
      d: 12 + (seed * 7) % 5,
      h: 12 + (seed * 11) % 23,
      hue: seed % 4,
    });
  }));
  return blocks;
})();

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distanceXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function findGrappleAnchor(camera, scene) {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hit = raycaster.intersectObjects(scene.children, true).find((item) => item.object.userData.grappleable);
  if (hit && hit.distance < 72) return hit.point.clone();

  const direction = camera.getWorldDirection(new THREE.Vector3());
  const ray = new THREE.Ray(camera.position.clone(), direction);
  let nearest = null;
  let nearestDistance = 72;
  BLOCKS.forEach((block) => {
    const box = new THREE.Box3(
      new THREE.Vector3(block.x - block.w / 2, 0, block.z - block.d / 2),
      new THREE.Vector3(block.x + block.w / 2, block.h, block.z + block.d / 2),
    );
    const point = ray.intersectBox(box, new THREE.Vector3());
    if (point) {
      const distance = point.distanceTo(camera.position);
      if (distance < nearestDistance) {
        nearest = point.clone();
        nearestDistance = distance;
      }
    }
  });
  return nearest;
}

function useFaceTexture(face) {
  const [texture, setTexture] = useState(null);
  useEffect(() => {
    if (!face) {
      setTexture(null);
      return undefined;
    }
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      const next = new THREE.Texture(image);
      next.colorSpace = THREE.SRGBColorSpace;
      next.needsUpdate = true;
      setTexture((previous) => {
        if (previous) previous.dispose();
        return next;
      });
    };
    image.onerror = () => console.error(`Unable to load fixed face image: ${face}`);
    image.src = `./${face}`;
    return () => { active = false; };
  }, [face]);
  return texture;
}

function FaceDecal({ face, position = [0, 1.8, 0.3], size = [0.34, 0.34] }) {
  const texture = useFaceTexture(face);
  if (!texture) return null;
  return html`<mesh position=${position} renderOrder=${2}>
    <planeGeometry args=${size} />
    <meshBasicMaterial map=${texture} transparent=${true} toneMapped=${false} />
  </mesh>`;
}

function ScoutModel({ character, face, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, moving = false, attacking = false }) {
  const gait = useRef(0);
  const leftLeg = useRef();
  const rightLeg = useRef();
  const leftArm = useRef();
  const rightArm = useRef();
  const blade = useRef();
  const index = Math.max(0, SCOUTS.findIndex((person) => person.id === character?.id));
  const tint = character?.color || ROSTER[0].color;
  const cloak = character?.dark || ROSTER[0].dark;
  const mantle = "#263b3d";
  const tunic = "#d8cfbb";
  const harness = "#493c32";
  useFrame((_, delta) => {
    const gaitSpeed = [12, 8.5, 10.5, 9.5, 11][index];
    gait.current += delta * (moving ? gaitSpeed : 2);
    const swing = moving ? Math.sin(gait.current) * (index === 1 ? 0.32 : 0.48) : Math.sin(gait.current) * 0.025;
    if (leftLeg.current) leftLeg.current.rotation.x = swing;
    if (rightLeg.current) rightLeg.current.rotation.x = -swing;
    if (leftArm.current) leftArm.current.rotation.x = -swing * 0.65;
    if (rightArm.current) rightArm.current.rotation.x = swing * 0.65;
    if (rightArm.current) rightArm.current.rotation.z = attacking ? -1.05 : 0;
    if (blade.current) blade.current.rotation.z = attacking ? -1.1 : -0.12;
  });
  const limb = (ref, x, y, color, size) => html`<group ref=${ref} position=${[x, y, 0]}>
    <mesh castShadow=${true} position=${[0, -0.31, 0]}><capsuleGeometry args=${[size, 0.55, 4, 8]} /><meshStandardMaterial color=${color} roughness=${0.8} /></mesh>
  </group>`;
  return html`<group position=${position} rotation=${rotation} scale=${scale}>
    <group position=${[0, 0.13, 0]}>
      ${limb(leftLeg, -0.17, 0.88, index === 1 ? "#566663" : "#39424a", 0.12)}
      ${limb(rightLeg, 0.17, 0.88, index === 1 ? "#566663" : "#39424a", 0.12)}
      <mesh castShadow=${true} position=${[0, 1.12, 0]} scale=${index === 1 ? [1.14, 1.04, 1] : [1, 1, 1]}><capsuleGeometry args=${[0.28, 0.48, 4, 10]} /><meshStandardMaterial color=${tunic} roughness=${0.9} /></mesh>
      <mesh castShadow=${true} position=${[-0.2, 0.97, -0.31]} rotation=${[0, 0, 0.035]}><boxGeometry args=${[0.4, 0.98, 0.075]} /><meshStandardMaterial color=${mantle} roughness=${0.95} /></mesh>
      <mesh castShadow=${true} position=${[0.2, 0.97, -0.31]} rotation=${[0, 0, -0.035]}><boxGeometry args=${[0.4, 0.98, 0.075]} /><meshStandardMaterial color=${mantle} roughness=${0.95} /></mesh>
      <mesh castShadow=${true} position=${[0, 1.4, 0.12]}><boxGeometry args=${[0.7, 0.16, 0.45]} /><meshStandardMaterial color=${mantle} roughness=${0.82} /></mesh>
      <mesh castShadow=${true} position=${[0.03, 1.16, 0.29]} rotation=${[0, 0, -0.36]}><boxGeometry args=${[0.075, 0.66, 0.04]} /><meshStandardMaterial color=${harness} roughness=${0.9} /></mesh>
      <mesh castShadow=${true} position=${[0, 0.88, 0.24]}><boxGeometry args=${[0.66, 0.08, 0.06]} /><meshStandardMaterial color=${harness} roughness=${0.9} /></mesh>
      <mesh castShadow=${true} position=${[0, 0.88, 0.28]}><boxGeometry args=${[0.11, 0.12, 0.035]} /><meshStandardMaterial color="#c0a36d" metalness=${0.35} roughness=${0.55} /></mesh>
      ${limb(leftArm, -0.37, 1.38, mantle, 0.105)}
      ${limb(rightArm, 0.37, 1.38, mantle, 0.105)}
      ${index === 0 ? html`<mesh castShadow=${true} position=${[0, 1.46, 0.35]}><sphereGeometry args=${[0.075, 10, 8]} /><meshStandardMaterial color=${tint} metalness=${0.35} roughness=${0.5} /></mesh>` : null}
      ${index === 1 ? [-1, 1].map((side) => html`<mesh key=${side} castShadow=${true} position=${[side * 0.43, 1.48, 0]} rotation=${[0, 0, side * -0.12]}><boxGeometry args=${[0.27, 0.22, 0.31]} /><meshStandardMaterial color="#73847d" metalness=${0.18} roughness=${0.72} /></mesh>`) : null}
      ${index === 2 ? html`<group>
        <mesh castShadow=${true} position=${[0.47, 1.08, -0.04]} rotation=${[0, 0, -0.12]}><boxGeometry args=${[0.23, 0.3, 0.22]} /><meshStandardMaterial color="#7b5553" roughness=${0.9} /></mesh>
        <mesh castShadow=${true} position=${[-0.38, 1.04, 0.02]} rotation=${[0, 0, 0.08]}><cylinderGeometry args=${[0.06, 0.06, 0.34, 8]} /><meshStandardMaterial color="#c47e63" metalness=${0.25} roughness=${0.6} /></mesh>
      </group>` : null}
      ${[-1, 1].map((side) => html`<mesh key=${`rig-${side}`} castShadow=${true} position=${[side * 0.51, 1.02, 0]} rotation=${[0, 0, Math.PI / 2]}><cylinderGeometry args=${[0.085, 0.085, 0.32, 8]} /><meshStandardMaterial color="#787d78" metalness=${0.58} roughness=${0.42} /></mesh>`)}
      <mesh castShadow=${true} position=${[0, 1.73, 0]}><sphereGeometry args=${[0.25, 16, 12]} /><meshStandardMaterial color="#d6b7a0" roughness=${0.9} /></mesh>
      <mesh position=${[0, 1.73, 0.215]}><sphereGeometry args=${[0.07, 12, 8]} /><meshStandardMaterial color="#25252b" /></mesh>
      <mesh castShadow=${true} position=${[0, 1.98, 0]}><sphereGeometry args=${[0.27, 16, 10]} /><meshStandardMaterial color=${index % 2 ? "#3d3431" : "#4a3933"} roughness=${0.92} /></mesh>
      <${FaceDecal} face=${face} />
      <mesh castShadow=${true} position=${[0, 0.89, 0]}><boxGeometry args=${[0.78, 0.16, 0.52]} /><meshStandardMaterial color=${tint} roughness=${0.7} /></mesh>
      <mesh castShadow=${true} position=${[-0.52, 1.31, 0]}><boxGeometry args=${[0.42, 0.12, 0.24]} /><meshStandardMaterial color="#c7c0ad" metalness=${0.4} /></mesh>
      <mesh castShadow=${true} position=${[0.52, 1.31, 0]}><boxGeometry args=${[0.42, 0.12, 0.24]} /><meshStandardMaterial color="#c7c0ad" metalness=${0.4} /></mesh>
      <mesh castShadow=${true} position=${[0.41, 0.96, 0.09]} rotation=${[0, 0, -0.15]}><boxGeometry args=${[0.08, 0.72, 0.08]} /><meshStandardMaterial color="#bac3c1" metalness=${0.62} roughness=${0.3} /></mesh>
      <mesh ref=${blade} castShadow=${true} position=${[0.5, 1.24, 0.17]}><boxGeometry args=${[0.055, 0.95, 0.07]} /><meshStandardMaterial color="#d7ddda" metalness=${0.8} roughness=${0.22} /></mesh>
    </group>
  </group>`;
}

function SteamWisp({ position, phase }) {
  const cloud = useRef();
  const material = useRef();
  useFrame(({ clock }) => {
    if (!cloud.current || !material.current) return;
    const progress = (clock.elapsedTime * 0.3 + phase) % 1;
    cloud.current.position.y = position[1] + progress * 0.9;
    cloud.current.scale.set(0.7 + progress * 0.4, 0.8 + progress * 0.8, 0.7 + progress * 0.3);
    material.current.opacity = 0.22 * (1 - progress);
  });
  return html`<mesh ref=${cloud} position=${position}>
    <sphereGeometry args=${[0.24, 9, 7]} />
    <meshBasicMaterial ref=${material} color="#d7ccc0" transparent=${true} opacity=${0.22} depthWrite=${false} />
  </mesh>`;
}

function TitanModel({ character, face, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, moving = false, attacking = false }) {
  const body = useRef();
  const gait = useRef(0);
  const form = character.form;
  const colossal = form === "colossus";
  const tint = character.color;
  const armor = character.dark;
  useFrame((_, delta) => {
    gait.current += delta * (moving ? 7 : 1.5);
    if (body.current) {
      body.current.position.y = moving ? Math.abs(Math.sin(gait.current)) * 0.08 : 0;
      body.current.rotation.z = form === "crawler" && moving ? Math.sin(gait.current) * 0.035 : 0;
      body.current.rotation.x = attacking ? -0.09 : 0;
    }
  });
  const limb = (x, y, z, dimensions, color = tint, key = "") => html`<mesh key=${key} castShadow=${true} position=${[x, y, z]} rotation=${[0, 0, x < 0 ? 0.09 : -0.09]}>
    <capsuleGeometry args=${dimensions} /><meshStandardMaterial color=${color} roughness=${0.95} />
  </mesh>`;
  return html`<group position=${position} rotation=${rotation} scale=${scale}>
    <group ref=${body}>
      ${form === "crawler" ? html`<group>
        <mesh castShadow=${true} position=${[0, 1.12, -0.05]} scale=${[1.4, 0.92, 1.9]}>
          <capsuleGeometry args=${[0.57, 0.9, 5, 9]} /><meshStandardMaterial color=${armor} roughness=${0.98} />
        </mesh>
        ${[-1, 1].flatMap((side) => [-1, 1].map((front) => limb(side * 0.8, 0.42, front * 1.05, [0.3, 0.42, 7], tint, `${side}-${front}`)))}
        <mesh castShadow=${true} position=${[0, 1.66, 1.48]}><sphereGeometry args=${[0.47, 12, 9]} /><meshStandardMaterial color=${tint} roughness=${0.95} /></mesh>
        <${FaceDecal} face=${face} position=${[0, 1.65, 2.02]} size=${[0.55, 0.5]} />
        <mesh position=${[-0.2, 1.72, 1.88]}><sphereGeometry args=${[0.08, 8, 6]} /><meshStandardMaterial color="#ffe09a" emissive="#ff9c49" emissiveIntensity=${1.7} /></mesh>
        <mesh position=${[0.2, 1.72, 1.88]}><sphereGeometry args=${[0.08, 8, 6]} /><meshStandardMaterial color="#ffe09a" emissive="#ff9c49" emissiveIntensity=${1.7} /></mesh>
        <mesh castShadow=${true} position=${[0, 1.79, -0.44]}><boxGeometry args=${[1.28, 0.2, 1.12]} /><meshStandardMaterial color=${tint} roughness=${0.92} /></mesh>
        <mesh castShadow=${true} position=${[0, 1.95, -0.48]}><boxGeometry args=${[0.88, 0.24, 0.72]} /><meshStandardMaterial color=${armor} roughness=${0.95} /></mesh>
        ${[-1, 1].map((side) => html`<mesh key=${`cargo-${side}`} castShadow=${true} position=${[side * 0.55, 1.94, -0.55]} rotation=${[0, 0, Math.PI / 2]}><cylinderGeometry args=${[0.13, 0.13, 0.48, 9]} /><meshStandardMaterial color="#817358" metalness=${0.25} roughness=${0.7} /></mesh>`)}
        ${[-1, 1].map((side) => html`<mesh key=${side} castShadow=${true} position=${[side * 0.38, 1.85, 0.3]} rotation=${[0.1, 0, side * 0.42]}><coneGeometry args=${[0.3, 0.8, 5]} /><meshStandardMaterial color="#817358" roughness=${1} /></mesh>`)}
      </group>` : form === "beast" ? html`<group>
        <mesh castShadow=${true} position=${[0, 1.28, 0]} scale=${[1.32, 0.9, 1.05]}><capsuleGeometry args=${[0.62, 0.92, 5, 10]} /><meshStandardMaterial color=${armor} roughness=${0.98} /></mesh>
        <mesh castShadow=${true} position=${[0, 2.02, 0.86]} scale=${[1.02, 0.85, 0.92]}><sphereGeometry args=${[0.48, 13, 10]} /><meshStandardMaterial color=${tint} roughness=${0.98} /></mesh>
        <${FaceDecal} face=${face} position=${[0, 2.03, 1.34]} size=${[0.52, 0.5]} />
        ${[-1, 1].map((side) => html`<mesh key=${side} castShadow=${true} position=${[side * 0.78, 1.67, -0.08]} scale=${[0.72, 0.48, 0.58]}><sphereGeometry args=${[0.48, 10, 8]} /><meshStandardMaterial color=${armor} roughness=${1} /></mesh>`)}
        ${[-1, 1].map((side) => html`<${limb} key=${side} x=${side * 1.02} y=${0.78} z=${0.4} dimensions=${[0.37, 1.18, 7]} color=${tint} />`)}
        ${[-1, 1].map((side) => html`<${limb} key=${`leg-${side}`} x=${side * 0.55} y=${0.45} z=${-0.18} dimensions=${[0.4, 0.62, 6]} color=${armor} />`)}
        ${[-2, -1, 0, 1, 2].map((side) => html`<mesh key=${`ridge-${side}`} castShadow=${true} position=${[side * 0.28, 1.83 - Math.abs(side) * 0.08, -0.55]} rotation=${[0.2, 0, side * -0.25]}><coneGeometry args=${[0.36, side === 0 ? 1.1 : 0.82, 5]} /><meshStandardMaterial color=${side === 0 ? tint : armor} roughness=${1} /></mesh>`)}
      </group>` : html`<group>
        <mesh castShadow=${true} position=${[0, colossal ? 1.92 : 1.35, 0]} scale=${colossal ? [1.04, 1.25, 0.82] : [1, 1, 1]}><capsuleGeometry args=${[0.64, colossal ? 1.52 : 1.35, 5, 10]} /><meshStandardMaterial color=${armor} roughness=${0.97} /></mesh>
        <mesh castShadow=${true} position=${[0, colossal ? 3.47 : 2.55, 0]} scale=${colossal ? [0.9, 1.14, 0.85] : [1, 1, 1]}><sphereGeometry args=${[0.56, 14, 11]} /><meshStandardMaterial color=${tint} roughness=${0.95} /></mesh>
        <${FaceDecal} face=${face} position=${[0, colossal ? 3.38 : 2.48, colossal ? 0.52 : 0.6]} size=${colossal ? [0.55, 0.57] : [0.62, 0.66]} />
        <mesh position=${[-0.22, colossal ? 3.45 : 2.52, colossal ? 0.53 : 0.62]}><sphereGeometry args=${[0.08, 8, 6]} /><meshStandardMaterial color="#ffe09a" emissive="#ff9c49" emissiveIntensity=${1.8} /></mesh>
        <mesh position=${[0.22, colossal ? 3.45 : 2.52, colossal ? 0.53 : 0.62]}><sphereGeometry args=${[0.08, 8, 6]} /><meshStandardMaterial color="#ffe09a" emissive="#ff9c49" emissiveIntensity=${1.8} /></mesh>
        ${limb(-1.06, colossal ? 1.84 : 1.37, 0, colossal ? [0.34, 1.58, 6] : [0.38, 1.12, 6], tint, "left-arm")}
        ${limb(1.06, colossal ? 1.84 : 1.37, 0, colossal ? [0.34, 1.58, 6] : [0.38, 1.12, 6], tint, "right-arm")}
        ${limb(-0.43, colossal ? 0.78 : 0.35, 0, colossal ? [0.32, 0.92, 6] : [0.34, 0.55, 6], armor, "left-leg")}
        ${limb(0.43, colossal ? 0.78 : 0.35, 0, colossal ? [0.32, 0.92, 6] : [0.34, 0.55, 6], armor, "right-leg")}
        <mesh castShadow=${true} position=${[0, colossal ? 1.83 : 1.45, colossal ? 0.4 : 0.49]}><boxGeometry args=${colossal ? [0.82, 0.22, 0.16] : [0.9, 0.3, 0.22]} /><meshStandardMaterial color=${tint} metalness=${0.08} /></mesh>
        ${form === "horned" ? [-1, 1].map((side) => html`<mesh key=${side} castShadow=${true} position=${[side * 0.43, 2.91, 0.02]} rotation=${[0, 0, side * -0.62]}><coneGeometry args=${[0.23, 0.9, 6]} /><meshStandardMaterial color="#ddd0a7" roughness=${1} /></mesh>`) : colossal ? html`<group>
          ${[-1, 1].map((side) => html`<mesh key=${side} castShadow=${true} position=${[side * 0.83, 2.7, -0.08]} scale=${[0.7, 0.86, 0.75]}><sphereGeometry args=${[0.48, 10, 8]} /><meshStandardMaterial color=${armor} roughness=${0.99} /></mesh>`)}
          ${[-1, 0, 1].map((side) => html`<mesh key=${side} position=${[side * 0.31, 1.85, 0.54]} rotation=${[0, 0, side * 0.08]}><boxGeometry args=${[0.12, 0.82, 0.035]} /><meshStandardMaterial color="#dc8968" emissive="#a74d31" emissiveIntensity=${0.75} /></mesh>`)}
        </group>` : html`<group>
          <mesh castShadow=${true} position=${[-0.66, 1.55, -0.15]} rotation=${[0, 0, 0.25]}><coneGeometry args=${[0.4, 1.1, 5]} /><meshStandardMaterial color=${tint} roughness=${1} /></mesh>
          <mesh castShadow=${true} position=${[0.66, 1.55, -0.15]} rotation=${[0, 0, -0.25]}><coneGeometry args=${[0.4, 1.1, 5]} /><meshStandardMaterial color=${tint} roughness=${1} /></mesh>
        </group>`}
        ${colossal ? [[-1.18, 2.35, 0.45], [1.18, 2.35, 0.45], [-0.95, 1.18, 0.5], [0.95, 1.18, 0.5], [0, 3.78, 0.2]].map((point, index) => html`<${SteamWisp} key=${index} position=${point} phase=${index * 0.19} />`) : null}
      </group>`}
    </group>
  </group>`;
}

function Building({ block }) {
  const wallColors = ["#4c5654", "#626057", "#49545b", "#62594f"];
  const wall = wallColors[block.hue];
  const windows = [];
  for (let y = 2.2; y < block.h - 1; y += 3.2) {
    for (let x = -block.w / 2 + 1.8; x < block.w / 2 - 1; x += 2.7) {
      windows.push(html`<mesh key=${`${x}-${y}`} position=${[x, y, -block.d / 2 - 0.02]}>
        <boxGeometry args=${[0.75, 1.2, 0.05]} />
        <meshStandardMaterial color=${(Math.round(x * 7 + y) % 4 === 0) ? "#c8985e" : "#28363a"} emissive=${(Math.round(x * 7 + y) % 4 === 0) ? "#4c2b12" : "#10191c"} emissiveIntensity=${0.55} />
      </mesh>`);
    }
  }
  return html`<group position=${[block.x, 0, block.z]}>
    <mesh position=${[0, block.h / 2, 0]} castShadow=${true} receiveShadow=${true} userData=${{ grappleable: true }}>
      <boxGeometry args=${[block.w, block.h, block.d]} />
      <meshStandardMaterial color=${wall} roughness=${0.93} />
    </mesh>
    ${windows}
    <mesh position=${[0, block.h + 0.28, 0]} castShadow=${true}><boxGeometry args=${[block.w + 0.8, 0.55, block.d + 0.8]} /><meshStandardMaterial color="#353c3a" roughness=${0.86} /></mesh>
    <mesh position=${[0, 0.35, block.d / 2 + 0.24]}><boxGeometry args=${[block.w * 0.7, 0.16, 0.12]} /><meshStandardMaterial color="#d1a96b" emissive="#543818" emissiveIntensity=${0.35} /></mesh>
  </group>`;
}

function City() {
  const ground = useMemo(() => new THREE.PlaneGeometry(200, 200), []);
  return html`<group>
    <mesh geometry=${ground} rotation=${[-Math.PI / 2, 0, 0]} receiveShadow=${true} position=${[0, -0.12, 0]}>
      <meshStandardMaterial color="#74766b" roughness=${1} />
    </mesh>
    <mesh rotation=${[-Math.PI / 2, 0, 0]} position=${[0, -0.08, 0]} receiveShadow=${true}>
      <planeGeometry args=${[16, 200]} /><meshStandardMaterial color="#373d3d" roughness=${0.96} />
    </mesh>
    <mesh rotation=${[-Math.PI / 2, 0, 0]} position=${[0, -0.075, 0]}>
      <planeGeometry args=${[1.1, 200]} /><meshStandardMaterial color="#a99062" emissive="#5e4726" emissiveIntensity=${0.15} />
    </mesh>
    <mesh rotation=${[-Math.PI / 2, 0, 0]} position=${[0, -0.08, 0]} receiveShadow=${true}>
      <planeGeometry args=${[200, 16]} /><meshStandardMaterial color="#373d3d" roughness=${0.96} />
    </mesh>
    ${BLOCKS.map((block, i) => html`<${Building} key=${i} block=${block} />`)}
    ${Array.from({ length: 28 }, (_, i) => {
      const x = ((i * 37) % 150) - 75;
      const z = ((i * 53) % 150) - 75;
      if (Math.abs(x) < 12 || Math.abs(z) < 12) return null;
      const height = 0.4 + ((i * 11) % 12) / 10;
      return html`<group key=${`rubble-${i}`} position=${[x, 0, z]} rotation=${[0, i, 0]}>
        <mesh position=${[0, height / 2, 0]} castShadow=${true} rotation=${[0.12 * i, 0, 0.13 * i]}>
          <boxGeometry args=${[0.8 + (i % 3) * 0.4, height, 0.7]} /><meshStandardMaterial color=${i % 2 ? "#66645b" : "#85765e"} roughness=${1} />
        </mesh>
      </group>`;
    })}
  </group>`;
}

function Enemy({ data, enemyTeam, onKill }) {
  const root = useRef();
  const enemyCharacter = enemyTeam === "titans" ? TITANS[data.type] : SCOUTS[data.type];
  useFrame((_, delta) => {
    if (!root.current) return;
    if (data.dead) {
      data.respawn -= delta;
      root.current.visible = data.respawn <= 0;
      if (data.respawn <= 0) {
        data.dead = false;
        data.health = data.maxHealth;
        const angle = Math.random() * Math.PI * 2;
        data.pos.set(Math.sin(angle) * (32 + Math.random() * 18), 0, Math.cos(angle) * (32 + Math.random() * 18));
        root.current.visible = true;
      }
      return;
    }
    root.current.position.copy(data.pos);
    root.current.position.y = Math.sin(data.age * 2.4) * 0.08;
    root.current.rotation.y = Math.atan2(data.target.x - data.pos.x, data.target.z - data.pos.z);
    const dist = distanceXZ(data.pos, data.target);
    const attackRange = enemyTeam === "titans" ? 4.8 : 2.4;
    if (dist > attackRange) {
      const speed = enemyTeam === "titans" ? 1.8 : 3.1;
      data.pos.x += (data.target.x - data.pos.x) / dist * speed * delta;
      data.pos.z += (data.target.z - data.pos.z) / dist * speed * delta;
    } else {
      data.bite -= delta;
      if (data.bite <= 0) {
        data.bite = 1.25;
        data.onBite();
      }
    }
    data.age += delta;
    if (data.health <= 0 && !data.dead) {
      data.dead = true;
      data.respawn = 3.2;
      root.current.visible = false;
      onKill();
    }
  });
  return html`<group ref=${root}>
    ${enemyTeam === "titans"
      ? html`<${TitanModel} character=${enemyCharacter} scale=${1.25} moving=${true} />`
      : html`<${ScoutModel} character=${enemyCharacter} moving=${true} />`}
  </group>`;
}

function Cable({ engine }) {
  const cable = useRef();
  useFrame(() => {
    if (!cable.current) return;
    const active = engine.current.grappleTarget && engine.current.grappleTime > 0;
    cable.current.visible = Boolean(active);
    if (!active) return;
    const origin = engine.current.player.clone().add(new THREE.Vector3(0, 1.1, 0));
    const target = engine.current.grappleTarget;
    const delta = target.clone().sub(origin);
    cable.current.position.copy(origin).addScaledVector(delta, 0.5);
    cable.current.scale.set(1, delta.length(), 1);
    cable.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  });
  return html`<mesh ref=${cable} visible=${false}>
    <cylinderGeometry args=${[0.035, 0.035, 1, 6]} />
    <meshBasicMaterial color="#e9c27d" />
  </mesh>`;
}

function ActionWorld({ character, face, onHud, onActions }) {
  const engine = useRef(null);
  const enemies = useRef([]);
  const { camera, gl, scene } = useThree();
  const enemyTeam = character.team === "scouts" ? "titans" : "scouts";
  const titanPlayer = character.team === "titans";
  const [swinging, setSwinging] = useState(false);
  useEffect(() => {
    scene.background = new THREE.Color("#929a98");
    scene.fog = new THREE.Fog("#929a98", 56, 165);
    return () => { scene.fog = null; scene.background = null; };
  }, [scene]);
  if (!engine.current) {
    const player = new THREE.Vector3(0, 0, 0);
    const maxHealth = titanPlayer ? 280 : 100;
    engine.current = {
      player, yaw: 0, pitch: 0.12, velocityY: 0, keys: new Set(), health: maxHealth, maxHealth, stamina: 100,
      kills: 0, sprinting: false, grappleTarget: null, grappleTime: 0, attackCooldown: 0,
      abilityCooldown: 0, dodgeCooldown: 0, enemyCooldown: 0, attackAnim: 0, pulse: 0,
      ground: true, speed: 0, hudTimer: 0, invulnerable: 0, respawnNotice: 0,
    };
    enemies.current = Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2 + 0.35;
      const radius = 23 + (i % 3) * 5;
      const type = i % 3;
      const maxEnemyHealth = enemyTeam === "titans" ? (type === 0 ? 150 : 115) : 58;
      const data = {
        pos: new THREE.Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius),
        target: player, type, maxHealth: maxEnemyHealth, health: maxEnemyHealth,
        age: i * 0.7, dead: false, respawn: 0, bite: 1.1 + i * 0.11,
        onBite: () => { if (!engine.current.dodging) engine.current.health = Math.max(0, engine.current.health - 10); },
      };
      return data;
    });
  }
  const playerModel = useRef();
  const startAttack = useCallback(() => {
    const e = engine.current;
    if (!e || e.attackCooldown > 0 || e.stamina < 5) return;
    e.attackCooldown = titanPlayer ? 0.88 : 0.48;
    e.attackAnim = 0.28;
    e.stamina = Math.max(0, e.stamina - (titanPlayer ? 8 : 4));
    setSwinging(true);
    window.setTimeout(() => setSwinging(false), 220);
    enemies.current.forEach((target) => {
      if (!target.dead && distanceXZ(target.pos, e.player) < (titanPlayer ? 9 : 6.8)) {
        target.health -= titanPlayer ? 95 : character.id === "kade" ? 52 : 38;
      }
    });
    playTone(titanPlayer ? 125 : 420, titanPlayer ? 45 : 95, titanPlayer ? 0.22 : 0.08, titanPlayer ? "sawtooth" : "triangle");
  }, [character.id, titanPlayer]);
  const useAbility = useCallback(() => {
    const e = engine.current;
    if (!e || e.abilityCooldown > 0 || e.stamina < 24) return;
    const ability = character.id;
    e.abilityCooldown = titanPlayer ? (ability === "dustmaw" ? 11 : 14) : ability === "aria" ? 9 : ability === "mira" ? 14 : 12;
    e.stamina -= titanPlayer ? 30 : ability === "aria" ? 20 : 24;
    e.pulse = 0.65;
    if (titanPlayer) {
      if (ability === "dustmaw") {
        const direction = new THREE.Vector3(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
        e.player.addScaledVector(direction, 12);
      }
      enemies.current.forEach((target) => {
        const distance = distanceXZ(target.pos, e.player);
        const radius = ability === "sunbrand" ? 19 : ability === "dustmaw" ? 14 : 13;
        if (!target.dead && distance < radius) {
          target.health -= ability === "sunbrand" ? 140 : ability === "dustmaw" ? 85 : 115;
          const dx = target.pos.x - e.player.x;
          const dz = target.pos.z - e.player.z;
          const magnitude = Math.max(1, Math.hypot(dx, dz));
          const force = ability === "dustmaw" ? 8 : 6;
          target.pos.x += dx / magnitude * force;
          target.pos.z += dz / magnitude * force;
        }
      });
      playTone(85, 390, 0.42, "sawtooth");
      return;
    }
    if (ability === "mira") e.health = Math.min(e.maxHealth, e.health + 35);
    if (ability === "aria") {
      const direction = new THREE.Vector3(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
      e.player.addScaledVector(direction, 9);
    }
    enemies.current.forEach((target) => {
      const distance = distanceXZ(target.pos, e.player);
      const radius = ability === "aria" ? 11 : ability === "mira" ? 9 : 15;
      if (!target.dead && distance < radius) {
        target.health -= ability === "mira" ? 46 : 68;
        const dx = target.pos.x - e.player.x;
        const dz = target.pos.z - e.player.z;
        const magnitude = Math.max(1, Math.hypot(dx, dz));
        const knockback = ability === "kade" ? 9 : ability === "aria" ? 2 : 6;
        target.pos.x += dx / magnitude * knockback;
        target.pos.z += dz / magnitude * knockback;
      }
    });
    if (ability === "kade") e.health = Math.min(e.maxHealth, e.health + 10);
    playTone(145, 480, 0.32, "sawtooth");
  }, [character.id, titanPlayer]);
  const grapple = useCallback(() => {
    const e = engine.current;
    if (titanPlayer) return;
    const anchor = findGrappleAnchor(camera, scene);
    if (anchor) {
      e.grappleTarget = anchor;
      e.grappleTime = 2.5;
      playTone(650, 310, 0.12, "sine");
    }
  }, [camera, scene, titanPlayer]);
  const secondary = useCallback(() => {
    if (!titanPlayer) {
      grapple();
      return;
    }
    const e = engine.current;
    if (e.stamina < 18) return;
    e.stamina -= 18;
    e.pulse = 0.5;
    enemies.current.forEach((target) => {
      if (!target.dead && distanceXZ(target.pos, e.player) < 13) target.health -= 72;
    });
    playTone(90, 50, 0.28, "sawtooth");
  }, [grapple, titanPlayer]);
  const jump = useCallback(() => {
    const e = engine.current;
    if (e.ground) { e.velocityY = 8.7; e.ground = false; }
  }, []);
  const dodge = useCallback(() => {
    const e = engine.current;
    if (e.dodgeCooldown > 0 || e.stamina < 12) return;
    e.dodgeCooldown = 0.8;
    e.dodging = 0.22;
    e.stamina -= 12;
    const direction = new THREE.Vector3(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
    direction.multiplyScalar(5);
    e.player.add(direction);
  }, []);
  useEffect(() => {
    onActions({ attack: startAttack, ability: useAbility, grapple, secondary, jump, dodge });
    return () => onActions(null);
  }, [onActions, startAttack, useAbility, grapple, secondary, jump, dodge]);

  useEffect(() => {
    const e = engine.current;
    const keyDown = (event) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(event.target?.tagName)) return;
      const key = event.key.toLowerCase();
      if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) event.preventDefault();
      e.keys.add(key);
      if (key === " ") jump();
      if (key === "f") useAbility();
      if ((key === "control" || key === "x") && e.dodgeCooldown <= 0 && e.stamina >= 12) {
        dodge();
      }
      if (key === "escape") document.exitPointerLock?.();
    };
    const keyUp = (event) => e.keys.delete(event.key.toLowerCase());
    const mouseMove = (event) => {
      if (document.pointerLockElement === gl.domElement || e.dragging) {
        e.yaw -= event.movementX * 0.0025;
        e.pitch = clamp(e.pitch - event.movementY * 0.0019, -0.35, 0.65);
      }
    };
    const mouseDown = (event) => {
      if (event.button === 0) {
        startAttack();
        if (document.pointerLockElement !== gl.domElement && !event.target.closest(".hud-interactive")) {
          gl.domElement.requestPointerLock?.();
        }
      }
      if (event.button === 2) {
        event.preventDefault();
        secondary();
      }
    };
    const pointerDown = (event) => { if (event.button === 0) e.dragging = true; };
    const pointerUp = () => { e.dragging = false; };
    const contextMenu = (event) => event.preventDefault();
    const touchStart = (event) => {
      event.preventDefault();
      Array.from(event.changedTouches).forEach((touch) => {
        if (touch.clientX < window.innerWidth * 0.46 && e.touchMoveId === undefined) {
          e.touchMoveId = touch.identifier;
          e.touchMoveOrigin = { x: touch.clientX, y: touch.clientY };
        } else if (e.touchLookId === undefined) {
          e.touchLookId = touch.identifier;
          e.touchLookOrigin = { x: touch.clientX, y: touch.clientY };
        }
      });
    };
    const touchMove = (event) => {
      event.preventDefault();
      Array.from(event.changedTouches).forEach((touch) => {
        if (touch.identifier === e.touchMoveId) {
          const dx = touch.clientX - e.touchMoveOrigin.x;
          const dy = touch.clientY - e.touchMoveOrigin.y;
          ["w", "a", "s", "d"].forEach((key) => e.keys.delete(key));
          if (dy < -18) e.keys.add("w");
          if (dy > 18) e.keys.add("s");
          if (dx < -18) e.keys.add("a");
          if (dx > 18) e.keys.add("d");
        } else if (touch.identifier === e.touchLookId) {
          const dx = touch.clientX - e.touchLookOrigin.x;
          const dy = touch.clientY - e.touchLookOrigin.y;
          e.yaw -= dx * 0.006;
          e.pitch = clamp(e.pitch - dy * 0.004, -0.35, 0.65);
          e.touchLookOrigin = { x: touch.clientX, y: touch.clientY };
        }
      });
    };
    const touchEnd = (event) => {
      Array.from(event.changedTouches).forEach((touch) => {
        if (touch.identifier === e.touchMoveId) {
          e.touchMoveId = undefined;
          ["w", "a", "s", "d"].forEach((key) => e.keys.delete(key));
        }
        if (touch.identifier === e.touchLookId) e.touchLookId = undefined;
      });
    };
    const canvas = gl.domElement;
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("mousemove", mouseMove);
    canvas.addEventListener("mousedown", mouseDown);
    canvas.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("contextmenu", contextMenu);
    canvas.addEventListener("touchstart", touchStart, { passive: false });
    canvas.addEventListener("touchmove", touchMove, { passive: false });
    canvas.addEventListener("touchend", touchEnd, { passive: false });
    canvas.addEventListener("touchcancel", touchEnd, { passive: false });
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("mousemove", mouseMove);
      canvas.removeEventListener("mousedown", mouseDown);
      canvas.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("contextmenu", contextMenu);
      canvas.removeEventListener("touchstart", touchStart);
      canvas.removeEventListener("touchmove", touchMove);
      canvas.removeEventListener("touchend", touchEnd);
      canvas.removeEventListener("touchcancel", touchEnd);
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
    };
  }, [camera, gl, scene, startAttack, useAbility, secondary, jump, dodge]);

  useFrame((_, delta) => {
    const e = engine.current;
    const dt = Math.min(delta, 0.04);
    e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    e.abilityCooldown = Math.max(0, e.abilityCooldown - dt);
    e.dodgeCooldown = Math.max(0, e.dodgeCooldown - dt);
    e.attackAnim = Math.max(0, e.attackAnim - dt);
    e.pulse = Math.max(0, e.pulse - dt);
    e.dodging = Math.max(0, (e.dodging || 0) - dt);
    e.invulnerable = Math.max(0, e.invulnerable - dt);
    e.respawnNotice = Math.max(0, e.respawnNotice - dt);
    e.grappleTime = Math.max(0, e.grappleTime - dt);
    if (e.grappleTime <= 0) e.grappleTarget = null;
    const forward = new THREE.Vector3(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
    const right = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
    const input = new THREE.Vector3();
    if (e.keys.has("w") || e.keys.has("arrowup")) input.add(forward);
    if (e.keys.has("s") || e.keys.has("arrowdown")) input.sub(forward);
    if (e.keys.has("d") || e.keys.has("arrowright")) input.add(right);
    if (e.keys.has("a") || e.keys.has("arrowleft")) input.sub(right);
    if (input.lengthSq() > 0) input.normalize();
    e.sprinting = (e.keys.has("shift")) && input.lengthSq() > 0 && e.stamina > 1;
    const speed = e.sprinting ? (titanPlayer ? 9.5 : 17) : (titanPlayer ? 6.2 : 10.5);
    e.speed = input.length() * speed;
    if (e.sprinting) e.stamina = Math.max(0, e.stamina - (titanPlayer ? 22 : 18) * dt);
    else e.stamina = Math.min(100, e.stamina + 15 * dt);
    let dx = input.x * speed * dt;
    let dz = input.z * speed * dt;
    if (e.grappleTarget) {
      const pull = e.grappleTarget.clone().sub(e.player);
      const pullDistance = pull.length();
      if (pullDistance > 2.4) {
        pull.normalize().multiplyScalar(Math.min(24, pullDistance * 1.25) * dt);
        dx += pull.x;
        dz += pull.z;
        e.velocityY += pull.y * 1.4 * dt;
      }
    }
    const collision = (x, z) => BLOCKS.some((block) =>
      Math.abs(x - block.x) < block.w / 2 + 0.65 &&
      Math.abs(z - block.z) < block.d / 2 + 0.65 &&
      e.player.y < block.h - 1.7);
    if (!collision(e.player.x + dx, e.player.z)) e.player.x += dx;
    if (!collision(e.player.x, e.player.z + dz)) e.player.z += dz;
    e.player.x = clamp(e.player.x, -91, 91);
    e.player.z = clamp(e.player.z, -91, 91);
    e.velocityY -= 21 * dt;
    e.player.y = Math.max(0, e.player.y + e.velocityY * dt);
    if (e.player.y === 0) { e.velocityY = 0; e.ground = true; }
    if (playerModel.current) {
      playerModel.current.position.set(e.player.x, e.player.y, e.player.z);
      playerModel.current.rotation.y = e.yaw + Math.PI;
    }
    const back = new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    const cameraTarget = e.player.clone().add(new THREE.Vector3(0, titanPlayer ? 4.8 : 2.7, 0));
    const cameraPosition = e.player.clone()
      .addScaledVector(back, titanPlayer ? 28.5 : 8.4)
      .add(new THREE.Vector3(0, titanPlayer ? 10.2 + e.pitch * 12 : 3.4 + e.pitch * 7, 0));
    camera.position.lerp(cameraPosition, 1 - Math.pow(0.001, dt));
    camera.lookAt(cameraTarget);

    if (e.health <= 0) {
      e.health = e.maxHealth;
      e.stamina = 100;
      e.player.set(0, 0, 0);
      e.kills = Math.max(0, e.kills - 1);
      e.invulnerable = 2.4;
      e.respawnNotice = 2.4;
    }
    e.hudTimer += dt;
    if (e.hudTimer >= 0.12) {
      e.hudTimer = 0;
      onHud({
        health: Math.round(e.health), stamina: Math.round(e.stamina), kills: e.kills,
        maxHealth: e.maxHealth, healthPercent: Math.round(e.health / e.maxHealth * 100),
        grapple: Boolean(e.grappleTarget), ability: Math.ceil(e.abilityCooldown),
        sprinting: e.sprinting, pulse: e.pulse, speed: Math.round(e.speed),
        swing: swinging, character, respawnNotice: e.respawnNotice,
      });
    }
  });

  const killed = useCallback(() => {
    engine.current.kills += 1;
    playTone(780, 560, 0.17, "triangle");
  }, []);
  const onBiteFor = useCallback((amount) => () => {
    if (!engine.current.dodging && engine.current.invulnerable <= 0) engine.current.health = Math.max(0, engine.current.health - amount);
  }, []);

  return html`<group>
    <ambientLight intensity=${1.08} color="#ccd1cb" />
    <directionalLight position=${[-28, 48, 24]} intensity=${2.05} color="#ffe0ad" castShadow=${true} shadow-mapSize-width=${1024} shadow-mapSize-height=${1024} />
    <hemisphereLight args=${["#d7e2e8", "#4d4a43", 0.68]} />
    <${City} />
    <group ref=${playerModel}>
      ${titanPlayer
        ? html`<${TitanModel} character=${character} face=${face} scale=${3} moving=${engine.current.speed > 0.1} attacking=${swinging} />`
        : html`<${ScoutModel} character=${character} face=${face} moving=${engine.current.speed > 0.1} attacking=${swinging} />`}
    </group>
    ${enemies.current.map((data, i) => {
      data.target = engine.current.player;
      data.onBite = onBiteFor(enemyTeam === "titans" ? (data.type === 0 ? 18 : 13) : 9);
      return html`<${Enemy} key=${i} data=${data} enemyTeam=${enemyTeam} onKill=${killed} />`;
    })}
    <${Cable} engine=${engine} />
    ${engine.current.pulse > 0 ? html`<mesh position=${[engine.current.player.x, 0.25, engine.current.player.z]} rotation=${[-Math.PI / 2, 0, 0]}>
      <ringGeometry args=${[4, 4.35, 48]} /><meshBasicMaterial color="#f4cc83" transparent=${true} opacity=${engine.current.pulse} />
    </mesh>` : null}
  </group>`;
}

function MenuBackdrop({ character, face, inspect = false, rotation = 0 }) {
  const { camera, scene } = useThree();
  const PreviewModel = character.team === "titans" ? TitanModel : ScoutModel;
  const colossal = character.form === "colossus";
  const modelScale = character.team === "titans"
    ? (inspect ? (colossal ? 1.25 : 1.65) : 1.25)
    : (inspect ? 1.8 : 2);
  useEffect(() => {
    const distance = !inspect ? 14 : character.team === "titans" ? (colossal ? 18 : 14) : 10.8;
    const targetHeight = !inspect ? 2 : character.team === "titans" ? (colossal ? 2.6 : 1.8) : 1.25;
    camera.position.set(0, targetHeight + (inspect ? 1.4 : 3.2), distance);
    camera.lookAt(0, targetHeight, 0);
    scene.background = new THREE.Color("#a38d7d");
    scene.fog = new THREE.Fog("#a38d7d", 24, 76);
    return () => { scene.fog = null; scene.background = null; };
  }, [camera, character.form, character.team, colossal, inspect, scene]);
  return html`<group>
    <ambientLight intensity=${1.35} color="#e8dccb" />
    <directionalLight position=${[-10, 20, 12]} intensity=${2.4} color="#ffe0b0" castShadow=${true} />
    <pointLight position=${[5, 9, -4]} intensity=${24} distance=${35} color="#e69a5a" />
    <mesh rotation=${[-Math.PI / 2, 0, 0]} position=${[0, -0.16, 0]} receiveShadow=${true}>
      <planeGeometry args=${[110, 110]} /><meshStandardMaterial color="#62574f" roughness=${1} />
    </mesh>
    ${Array.from({ length: 16 }, (_, i) => {
      const x = (i % 8 - 3.5) * 11.5;
      const z = -15 - Math.floor(i / 8) * 17;
      const height = 7 + (i * 9) % 16;
      return html`<group key=${i} position=${[x, 0, z]}>
        <mesh position=${[0, height / 2, 0]} castShadow=${true}><boxGeometry args=${[5.5, height, 5.5]} /><meshStandardMaterial color=${i % 3 ? "#75665b" : "#927662"} roughness=${0.92} /></mesh>
        <mesh position=${[-1.3, height + 0.45, 0]} rotation=${[0, 0, -0.42]}><boxGeometry args=${[3.55, 0.24, 6.1]} /><meshStandardMaterial color=${i % 2 ? "#995c45" : "#ae7051"} roughness=${0.88} /></mesh>
        <mesh position=${[1.3, height + 0.45, 0]} rotation=${[0, 0, 0.42]}><boxGeometry args=${[3.55, 0.24, 6.1]} /><meshStandardMaterial color=${i % 2 ? "#995c45" : "#ae7051"} roughness=${0.88} /></mesh>
        ${[2.2, 4.5, 6.8].filter((y) => y < height - 1).map((y) => html`<mesh key=${y} position=${[-1.45, y, 2.78]}><boxGeometry args=${[0.58, 0.92, 0.06]} /><meshStandardMaterial color="#d09c61" emissive="#6e3d21" emissiveIntensity=${0.34} /></mesh>`)}
      </group>`;
    })}
    <${PreviewModel} character=${character} face=${face} position=${[0, 0, 1]} rotation=${[0, rotation, 0]} scale=${modelScale} />
    <mesh position=${[-2.2, 4.3, -9]} rotation=${[0, 0, -0.2]}><planeGeometry args=${[0.05, 7]} /><meshBasicMaterial color="#ffd18a" transparent=${true} opacity=${0.78} /></mesh>
  </group>`;
}

function ErrorBoundary({ children }) {
  const [error, setError] = useState(null);
  if (error) return html`<div class="scene-error"><strong>THE FRONTIER COULD NOT LOAD</strong><span>${error.message || "An unexpected rendering error occurred."}</span><button onClick=${() => window.location.reload()}>RELOAD GAME</button></div>`;
  return html`<${BoundaryCatcher} onError=${setError}>${children}</${BoundaryCatcher}>`;
}

class BoundaryCatcher extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { this.props.onError(error); }
  render() { return this.state.error ? null : this.props.children; }
}

let audioContext;
function playTone(from, to, duration, type = "sine") {
  try {
    audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, to), audioContext.currentTime + duration);
    gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audioContext.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch (error) {
    console.warn("Audio is unavailable in this browser.", error);
  }
}

function useAmbientMusic(enabled, volume) {
  useEffect(() => {
    if (!enabled) return undefined;
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume();
      const master = audioContext.createGain();
      master.gain.value = 0.045 * volume / 100;
      master.connect(audioContext.destination);
      const notes = [110, 146.83, 164.81];
      const oscillators = notes.map((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const layer = audioContext.createGain();
        oscillator.type = index === 0 ? "sine" : "triangle";
        oscillator.frequency.value = frequency;
        layer.gain.value = index === 0 ? 0.62 : 0.22;
        oscillator.connect(layer);
        layer.connect(master);
        oscillator.start();
        return oscillator;
      });
      return () => {
        oscillators.forEach((oscillator) => oscillator.stop());
        master.disconnect();
      };
    } catch (error) {
      console.warn("Ambient audio is unavailable in this browser.", error);
      return undefined;
    }
  }, [enabled, volume]);
}

function CharacterCard({ character, defaultName, face, number, selected, onSelect, onNameChange, onNameCommit }) {
  return html`<article class=${`roster-card ${selected ? "is-selected" : ""}`} onClick=${onSelect}>
    <div class="card-topline"><span>${TEAM_NAMES[character.team].toUpperCase()}</span><span>${String(number).padStart(2, "0")}</span></div>
    <input
      class="character-name-input"
      type="text"
      value=${character.name}
      maxLength=${32}
      aria-label=${`Edit ${defaultName}'s character name`}
      onChange=${(event) => onNameChange(event.currentTarget.value)}
      onBlur=${(event) => onNameCommit(event.currentTarget.value)} />
    <p class="card-call">${character.call}</p>
    <div class="card-role">${character.role}</div>
    <div class="face-preview"><img class="face-current-thumb" src=${`./${face}`} alt="" /></div>
    <div class="stat-bars">${["MOBILITY", "IMPACT", "CONTROL"].map((label, index) => html`<div class="stat-row" key=${label}><span>${label}</span><div class="stat-track"><i style=${{ width: `${character.stats[index] * 20}%`, background: character.color }}></i></div></div>`)}</div>
  </article>`;
}

function Hud({ data, onExit, character, actions }) {
  const isTitan = character.team === "titans";
  const objectiveLabel = data.kills >= 3
    ? (isTitan ? "Scout patrol stopped" : "Avenue secured")
    : (isTitan ? "Break the scout patrol" : "Clear the avenue");
  return html`<div class="hud-layer">
    <div class="hud-top hud-interactive">
      <button class="hud-back" onClick=${onExit}>← MENU</button>
      <div class="mission-label"><span class="live-dot"></span> SOUTH DISTRICT / ${TEAM_NAMES[character.team].toUpperCase()}</div>
      <div class="hud-counter">TARGETS <b>${String(data.kills || 0).padStart(2, "0")}</b></div>
    </div>
    <div class="crosshair"><i></i><b></b></div>
    <div class="hud-bottom">
      <div class="operative-chip">
        <div class="chip-monogram" style=${{ borderColor: character.color, color: character.color }}>${character.name.slice(0, 1)}</div>
        <div><small>${isTitan ? "TITAN" : "SCOUT"}</small><strong>${character.name}</strong><span>${character.role}</span></div>
      </div>
      <div class="vitals">
        <div class="meter-line"><span>${isTitan ? "ENDURANCE" : "VITALS"}</span><b>${data.health || 0}</b></div>
        <div class="meter-track health-track"><i style=${{ width: `${data.healthPercent || 0}%` }}></i></div>
        <div class="meter-line stamina-label"><span>${isTitan ? "RAGE" : "RIG PRESSURE"}</span><b>${data.stamina || 0}%</b></div>
        <div class="meter-track stamina-track"><i style=${{ width: `${data.stamina || 0}%` }}></i></div>
      </div>
      <div class="action-hints">
        ${isTitan
          ? html`<span><kbd>LMB</kbd> SMASH</span><span><kbd>RMB</kbd> ${data.grapple ? "CHARGE" : "RUSH"}</span>`
          : html`<span><kbd>LMB</kbd> SLASH</span><span><kbd>RMB</kbd> ${data.grapple ? "REELING" : "GRAPPLE"}</span>`}
        <span><kbd>F</kbd> ${character.ability.toUpperCase()} ${data.ability ? html`<em>${data.ability}s</em>` : null}</span><span><kbd>SHIFT</kbd> SPRINT</span>
      </div>
    </div>
    <div class="objective"><small>OBJECTIVE</small><strong>${objectiveLabel}</strong><span>${data.kills >= 3 ? "SQUAD OBJECTIVE COMPLETE" : `Defeat 3 enemies · ${Math.min(data.kills || 0, 3)} / 3`}</span></div>
    <div class="mobile-controls hud-interactive">
      <div class="mobile-stick"><span>MOVE</span><i>⌖</i></div>
      <div class="mobile-actions">
        <button onClick=${actions?.jump}>JUMP</button><button onClick=${actions?.dodge}>DODGE</button>
        <button onClick=${actions?.secondary}>${isTitan ? "RUSH" : "HOOK"}</button><button class="mobile-attack" onClick=${actions?.attack}>${isTitan ? "SMASH" : "STRIKE"}</button>
        <button onClick=${actions?.ability}>SKILL</button>
      </div>
      ${data.respawnNotice > 0 ? html`<div class="respawn-notice"><small>EMERGENCY RETRIEVAL</small><strong>RETURNED TO THE SECTOR GATE</strong></div>` : null}
    </div>
    ${data.pulse > 0 ? html`<div class="pulse-flash" style=${{ opacity: data.pulse * 0.35 }}></div>` : null}
  </div>`;
}

function App() {
  const [screen, setScreen] = useState("title");
  const [team, setTeam] = useState("scouts");
  const [selected, setSelected] = useState(0);
  const [characterNames, setCharacterNames] = useState(readCharacterNames);
  const [rotation, setRotation] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef(null);
  const [hud, setHud] = useState({ health: 100, healthPercent: 100, maxHealth: 100, stamina: 100, kills: 0, ability: 0, pulse: 0 });
  const [gameActions, setGameActions] = useState(null);
  const [music, setMusic] = useState(false);
  const [settings, setSettings] = useState(false);
  const [volume, setVolume] = useState(50);
  const baseRoster = team === "scouts" ? SCOUTS : TITANS;
  const roster = baseRoster.map((character) => ({
    ...character,
    name: characterNames[character.id] ?? character.name,
  }));
  const selectedBaseCharacter = roster[selected] || roster[0];
  const selectedCharacter = selectedBaseCharacter;
  const selectedFace = FIXED_FACES[selectedBaseCharacter.id];
  useAmbientMusic(music, volume);

  useEffect(() => {
    try {
      localStorage.setItem(CHARACTER_NAMES_KEY, JSON.stringify(characterNames));
    } catch (error) {
      console.warn("Could not save character names on this device.", error);
    }
  }, [characterNames]);
  useEffect(() => {
    if (screen !== "select" || dragging) return undefined;
    const frame = window.setInterval(() => setRotation((value) => value + 0.002), 32);
    return () => window.clearInterval(frame);
  }, [screen, dragging]);
  useEffect(() => {
    const onMove = (event) => {
      if (dragging && dragStart.current !== null) {
        setRotation((value) => value + (event.clientX - dragStart.current) * 0.012);
        dragStart.current = event.clientX;
      }
    };
    const onUp = () => {
      setDragging(false);
      dragStart.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging]);
  const enterGame = () => {
    const maxHealth = selectedCharacter.team === "titans" ? 280 : 100;
    setHud({ health: maxHealth, maxHealth, healthPercent: 100, stamina: 100, kills: 0, ability: 0, pulse: 0 });
    setScreen("game");
  };
  const updateCharacterName = (id, name) => setCharacterNames((previous) => ({
    ...previous,
    [id]: name.slice(0, 32),
  }));
  const commitCharacterName = (id, name, defaultName) => setCharacterNames((previous) => ({
    ...previous,
    [id]: name.trim().slice(0, 32) || defaultName,
  }));
  const exitGame = () => {
    document.exitPointerLock?.();
    setScreen("title");
  };
  const updateHud = useCallback((snapshot) => setHud(snapshot), []);
  const updateActions = useCallback((actions) => setGameActions(actions), []);

  return html`<main class=${`game-shell ${screen === "game" ? "in-game" : ""}`}>
    <${ErrorBoundary}>
      <${Canvas} className="game-world-canvas" shadows=${true} dpr=${[1, 1.5]} camera=${{ position: [0, 6, 18], fov: 48 }} gl=${{ antialias: true, alpha: false, powerPreference: "high-performance" }}>
        ${screen === "game"
          ? html`<${ActionWorld} character=${selectedCharacter} face=${selectedFace} onHud=${updateHud} onActions=${updateActions} />`
          : html`<${MenuBackdrop} character=${selectedCharacter} face=${selectedFace} inspect=${screen === "select"} rotation=${rotation} />`}
      </${Canvas}>
    </${ErrorBoundary}>
    ${screen === "game"
      ? html`<${Hud} data=${hud} onExit=${exitGame} character=${selectedCharacter} actions=${gameActions} />`
      : html`<div class="menu-shell version-one-skin">
        <header class="topbar">
          <div class="brand-lockup"><div class="brand-symbol">S<span></span></div><div><b>FOURTH SQUADRON</b><small>INDEPENDENT FRONTIER DIVISION</small></div></div>
          <div class="topbar-right"><span class="signal"><i></i> SIGNAL STABLE</span><button class="sound-toggle" onClick=${() => setMusic(!music)}>${music ? "♫  AUDIO ON" : "♫  AUDIO OFF"}</button></div>
        </header>
        ${screen === "title" ? html`<section class="title-screen">
          <div class="title-copy">
            <div class="eyebrow"><span></span> A NEW FRONTIER BEGINS</div>
            <h1>SKYBREAK<span>:</span><br /><i>TITAN HUNT</i></h1>
            <p class="title-sub">THE SKY ISN'T THE LIMIT.<br />IT'S YOUR WAY THROUGH.</p>
            <div class="title-buttons"><button class="button-primary" onClick=${enterGame}><span>DEPLOY NOW</span><b>↗</b></button><button class="button-quiet" onClick=${() => setScreen("select")}>CHOOSE OPERATIVE <span>→</span></button></div>
            <div class="title-meta"><span>SOLO / SOUTH DISTRICT</span><i></i><span>FIELD TEST 02</span></div>
          </div>
          <div class="title-side">          <div class="side-index">01 <span>/ 06</span></div><div class="side-rule"></div><p>THE CITY<br />IS STILL<br /><em>BREATHING.</em></p><span class="side-scroll">W A S D &nbsp; TO MOVE</span></div>
          <div class="title-bottom"><div><span class="live-dot"></span> FRONTIER REPORT <b>—</b> MOVEMENT DETECTED IN SECTOR 04</div><div class="title-links"><button onClick=${() => setSettings(true)}>SETTINGS</button><button onClick=${() => setScreen("credits")}>CREDITS <span>↗</span></button></div></div>
        </section>` : null}
        ${screen === "select" ? html`<section class="selection-screen"
          onPointerDown=${(event) => {
            if (event.target.closest("button, input, select, .roster-scroller, .select-footer")) return;
            event.preventDefault();
            setDragging(true);
            dragStart.current = event.clientX;
          }}
          onPointerUp=${() => { setDragging(false); dragStart.current = null; }}
          onPointerCancel=${() => { setDragging(false); dragStart.current = null; }}>
          <div class="select-heading"><div><div class="eyebrow"><span></span> SQUADROSTER / SOUTH DISTRICT</div><h2>CHOOSE YOUR <em>${team === "scouts" ? "SCOUT" : "TITAN"}</em></h2></div><button class="close-button" onClick=${() => setScreen("title")}>BACK <span>×</span></button></div>
          <div class="team-tabs" role="tablist" aria-label="Choose team">
            <button role="tab" aria-selected=${team === "scouts"} class=${team === "scouts" ? "active" : ""} onClick=${() => { setTeam("scouts"); setSelected(0); setRotation(0); }}>SCOUT AMAZING TRIO <span>03</span></button>
            <button role="tab" aria-selected=${team === "titans"} class=${team === "titans" ? "active" : ""} onClick=${() => { setTeam("titans"); setSelected(0); setRotation(0); }}>TITAN TERRIBLE TRIO <span>03</span></button>
          </div>
          <div class="preview-hint">
            <span class="rotate-icon">⟳</span> DRAG TO INSPECT <span class="hint-divider">/</span> ${selectedCharacter.call}
          </div>
          <div class="character-detail"><span>0${selected + 1} / 03</span><h3>${selectedCharacter.name}</h3><p>${selectedCharacter.bio}</p><div class="ability-pill"><i></i> SIGNATURE MOVE · ${selectedCharacter.ability.toUpperCase()}</div></div>
          <div class="roster-scroller">${roster.map((person, index) => html`<${CharacterCard}
            key=${person.id}
            character=${person}
            defaultName=${baseRoster[index].name}
            face=${FIXED_FACES[person.id]}
            number=${index + 1}
            selected=${index === selected}
            onSelect=${() => { setSelected(index); setRotation(0); }}
            onNameChange=${(name) => updateCharacterName(person.id, name)}
            onNameCommit=${(name) => commitCharacterName(person.id, name, baseRoster[index].name)} />`)}</div>
          <div class="select-footer"><span>NAMES EDITABLE · FACES LOCKED</span><button class="button-primary compact" onClick=${enterGame}>DEPLOY ${selectedCharacter.name.split(" ")[0].toUpperCase()} <b>↗</b></button></div>
        </section>` : null}
        ${screen === "credits" ? html`<div class="modal-scrim"><section class="info-modal"><button class="close-button" onClick=${() => setScreen("title")}>CLOSE <span>×</span></button><div class="eyebrow"><span></span> THE CREW</div><h2>BUILT FOR THE <em>FRONTIER.</em></h2><p>An original browser-game prototype. Handcrafted city blocks, custom squad designs, synthesized field audio, and a little stubborn optimism.</p><div class="credit-line"><span>SCOUT TEAM</span><b>${TEAM_NAMES.scouts.toUpperCase()}</b></div><div class="credit-line"><span>TITAN TEAM</span><b>${TEAM_NAMES.titans.toUpperCase()}</b></div><div class="credit-line"><span>TECH</span><b>REACT · THREE.JS · REACT THREE FIBER</b></div></section></div>` : null}
        ${settings ? html`<div class="modal-scrim"><section class="info-modal settings-modal"><button class="close-button" onClick=${() => setSettings(false)}>CLOSE <span>×</span></button><div class="eyebrow"><span></span> FIELD SETTINGS</div><h2>MAKE IT <em>YOURS.</em></h2><label class="volume-control">AMBIENT AUDIO <span>${volume}%</span><input type="range" min="0" max="100" value=${volume} onChange=${(event) => setVolume(Number(event.target.value))} /></label><p class="settings-note">MOUSE sensitivity can be adjusted with your browser zoom. Audio is synthesized locally.</p></section></div>` : null}
        <footer class=${`global-footer ${screen === "title" ? "title-footer" : ""}`}><span>SKYBREAK / FIELD TEST</span><button onClick=${() => setSettings(true)}>SETTINGS <i>⚙</i></button><span>DESIGNED TO KEEP YOU MOVING <b>✳</b></span></footer>
      </div>`}
    ${screen !== "game" ? html`<div class="ambient-vignette"></div>` : null}
  </main>`;
}

createRoot(document.getElementById("root")).render(html`<${App} />`);
