import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const params = new URLSearchParams(location.search);
const house = params.get("house") ?? "valkyrie";
const roles = ["fighter", "wise", "ruler", "healer"];
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(1400, 620);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#211b37");
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(30, 1400 / 620, 0.1, 100);
camera.position.set(0, 1.02, 3.75);
camera.lookAt(0, 0.52, 0);
scene.add(new THREE.HemisphereLight("#fff3e0", "#3a2b6a", 0.75));
const key = new THREE.DirectionalLight("#fff1d6", 2.4); key.position.set(2.5, 4.2, 4.0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); scene.add(key);
const rim = new THREE.DirectionalLight("#72a9ff", 1.8); rim.position.set(-3.0, 2.6, -2.5); scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 48), new THREE.MeshStandardMaterial({ color: "#3a315c", roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const loader = new GLTFLoader();
for (let i = 0; i < roles.length; i++) {
  const role = roles[i];
  const gltf = await loader.loadAsync(`/assets/characters/${house}/${role}.glb`);
  const root = gltf.scene;
  root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.position.set((i - 1.5) * 0.94, 0, 0);
  root.rotation.y = (i - 1.5) * -0.20;
  scene.add(root);
}
renderer.render(scene, camera);
(window as any).__READY = true;
