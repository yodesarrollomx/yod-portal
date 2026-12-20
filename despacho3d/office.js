import {createCouncilAvatars} from './avatars/council.mjs?v=m1705';
import {createFrameBudget} from './frame-budget.mjs?v=m1705';
import {openOfficeDestination} from './office-destination.mjs?v=m1705';
import {nearbyResident} from './nearby-resident.mjs?v=m1705';
import {createAvatarHUD} from './avatar-hud.mjs?v=m1705';
import {assignStationOwners} from './station-ownership.mjs?v=m1705';
import {AUTONES_MULTIPLES,OFICINA_ESTADOS_REALES,OFICINA_PRIMERA_PERSONA} from './office-config.mjs?v=m1705';
import {createOfficeResidents} from './avatars/office-residents.mjs?v=m1705';
import * as T from 'three';
import {createAvatar,animateAvatar,disposeAvatar} from './avatars/avatar.mjs?v=m1705';
import {WAITING_SEATS} from './resident-motion.mjs?v=m1705';
import {createEncounterGate,createPreparationGate,ENCOUNTER_RANGE} from './agent-proximity.mjs?v=m1705';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from './vendor/RoomEnvironment.js';
import {createOffice} from './scene.js?v=m1705';
import {panels} from './office-panels.mjs?v=m1705';
import {createChinches3D} from './chinches3d.mjs?v=m1705';
import {createOfficePilot,chooseOfficeHit} from './avatars/office-pilot.mjs?v=m1705';
import {ENTORNO_AGENTE_CAMINA} from './entorno-config.mjs?v=m1705';
import {crearAgenteIr} from './entorno-ruta.mjs?v=m1705';
import {fitOfficeOverview,visibleOfficeHit} from './office-overview.mjs?v=m1705';
import {places,allowed} from './office-layout.mjs?v=m1705';

export async function startOfficeScene({
  win = window,
  doc = document,
  state = null,
  abortController = new AbortController(),
  on = (target, type, fn, opts) => {
    const o = typeof opts === 'boolean' ? { capture: opts } : { ...(opts || {}) };
    o.signal = abortController.signal;
    target?.addEventListener?.(type, fn, o);
  },
  registerTimer = (fn, ms) => setTimeout(fn, ms),
  registerObserver = obs => obs,
  registerDisposable = () => {}
} = {}) {
  const $ = s => doc.querySelector(s), mount = $('#scene'), coarse = win.matchMedia('(pointer:coarse)').matches;
  const compactBudget = coarse || (Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory <= 4);
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: compactBudget ? 'default' : 'high-performance' });
  } catch (e) {
    if ($('#loading')) $('#loading').hidden = true;
    if ($('#fallback')) $('#fallback').hidden = false;
    throw e;
  }
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, compactBudget ? 1.25 : 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.10;
  mount.appendChild(renderer.domElement);

  const scene = new T.Scene();
  scene.background = new T.Color('#223b3f');
  scene.fog = new T.Fog('#223b3f', 60, 180);
  const pmrem = new T.PMREMGenerator(renderer), room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, .04).texture;
  scene.environmentIntensity = .23;
  room.dispose();
  pmrem.dispose();

  const walkCamera = new T.PerspectiveCamera(43, 1, .08, 240);
  const overviewCamera = new T.OrthographicCamera(-30, 30, 20, -20, .08, 240);
  let camera = overviewCamera;
  const orbit = new OrbitControls(overviewCamera, renderer.domElement);
  orbit.enableDamping = true; orbit.dampingFactor = .11; orbit.enableRotate = false; orbit.enablePan = true;
  orbit.screenSpacePanning = true; orbit.minZoom = .75; orbit.maxZoom = 4; orbit.zoomSpeed = .7;
  orbit.mouseButtons = { LEFT: T.MOUSE.PAN, MIDDLE: T.MOUSE.DOLLY, RIGHT: T.MOUSE.PAN };
  orbit.touches = { ONE: T.TOUCH.PAN, TWO: T.TOUCH.DOLLY_PAN };

  scene.add(new T.HemisphereLight('#f5f2e9', '#98968a', 1.45));
  const sun = new T.DirectionalLight('#fff1d9', 2.4);
  sun.position.set(-10, 22, 10); sun.castShadow = true;
  sun.shadow.mapSize.set(compactBudget ? 1024 : 2048, compactBudget ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -31, right: 25, top: 25, bottom: -25, near: 1, far: 60 });
  sun.shadow.normalBias = .035; sun.shadow.bias = -.0002; sun.shadow.radius = 3;
  scene.add(sun);
  const fill = new T.DirectionalLight('#dce8ec', .8);
  fill.position.set(10, 10, -9); scene.add(fill);

  let office;
  try {
    office = await createOffice({ pilotFigure: false });
    scene.add(office.model);
  } catch (e) {
    if ($('#loading')) $('#loading').hidden = true;
    if ($('#fallback')) $('#fallback').hidden = false;
    throw e;
  }

  // Dirección is the local viewer, never a case or a source of permissions.
  const director = createAvatar('visitor', '#274c58', 'Dirección', { quality: 'office', seed: 'office-direction', role: 'studio' });
  director.name = 'Dirección'; director.userData.entity_kind = 'viewer';
  director.position.set(places.entry.eye[0], 0, places.entry.eye[2]);
  scene.add(director);
  walkCamera.position.fromArray(places.entry.eye);

  const waitingFurniture = new T.Group(); waitingFurniture.name = 'Espera de entrada';
  if (OFICINA_ESTADOS_REALES) {
    const fabric = new T.MeshStandardMaterial({ color: '#8faaa1', roughness: .9 });
    const legs = new T.MeshStandardMaterial({ color: '#6b5945', roughness: .85 });
    const piece = (w, h, d, x, y, z, material) => {
      const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true;
      waitingFurniture.add(mesh);
    };
    for (const [x, z] of WAITING_SEATS) {
      piece(.72, .2, .68, x, .52, z, fabric);
      piece(.8, .64, .14, x, .85, z - .37, fabric);
      for (const dx of [-.43, .43]) piece(.15, .4, .76, x + dx, .7, z, fabric);
      for (const dx of [-.28, .28]) for (const dz of [-.24, .24]) piece(.07, .42, .07, x + dx, .21, z + dz, legs);
    }
    scene.add(waitingFurniture);
  }
  registerDisposable(() => {
    disposeAvatar(director);
    waitingFurniture.traverse(o => { o.geometry?.dispose(); });
    const materials = new Set();
    waitingFurniture.traverse(o => { if (o.material) materials.add(o.material); });
    materials.forEach(m => m.dispose());
    waitingFurniture.removeFromParent();
  });

  function syncDirector(walking = false, time = 0) {
    director.position.set(walkCamera.position.x, 0, walkCamera.position.z);
    director.rotation.y = yaw + Math.PI;
    director.visible = mode === 'overview';
    animateAvatar(director, time, walking && !reducedMotion.matches, false);
  }

  let chinches = null;
  let agentOverlay = false, voicePhase = 'idle';
  on(win, 'yod-voice-state', event => { voicePhase = event.detail?.phase || 'idle'; });

  const proximity = createEncounterGate(), preparationGate = createPreparationGate(), sight = new T.Raycaster();
  let lastApproachPosition = null, recentApproach = null, lastProximitySample = -Infinity;
  on(win, 'yod-agent-menu-open', e => { if (!e.detail?.proximity) proximity.dismiss(e.detail?.case_id); });
  on(win, 'yod-agent-encounter-dismiss', e => proximity.dismiss(e.detail?.case_id));

  let walkInitialized = false;
  let mode = 'overview', selected = 'entry', yaw = 0, pitch = 0, near = null, sheet = null, look = null, stickId = null, stick = { x: 0, y: 0 };
  const keys = new Set();
  let last = performance.now(), frames = 0, transitionToken = 0, dirty = true, lastFocus = null;
  const reducedMotion = win.matchMedia('(prefers-reduced-motion:reduce)');
  let avatarShadowAt = 0;

  const pilot = (AUTONES_MULTIPLES ? createOfficeResidents : createOfficePilot)({
    scene, beforeOpen: () => closeSheets(false),
    onChange: () => { dirty = true; renderer.shadowMap.needsUpdate = true; avatarShadowAt = performance.now(); }
  });
  const council = createCouncilAvatars({
    scene, onSelect: () => openPanel('decisions'),
    onChange: () => { dirty = true; renderer.shadowMap.needsUpdate = true; }
  });
  let stopCouncilAuthority = null;
  const bindPilot = () => {
    const api = win.YodResidentAgents || win.CubefarmYOD;
    pilot.bind(api);
    stopCouncilAuthority?.();
    stopCouncilAuthority = api?.subscribeProfile?.(p => council.setAuthorized(!!p));
  };
  on(win, 'yod-council-state', e => {
    const id = win.YodResidentAgents?.getSelection?.()?.case_id;
    const st = e.detail?.case_id === id ? e.detail : null;
    council.observe(st); pilot.observeCouncil?.(st);
  });
  on(win, 'yod-agents-ready', bindPilot);
  on(win, 'yod-residents-ready', bindPilot);
  on(win, 'pageshow', bindPilot);
  bindPilot();
  registerDisposable(() => { stopCouncilAuthority?.(); council.dispose(); pilot.disconnect(); });

  let unwatchWork = null, unwatchRoom = null;
  const emptyScreen = { phase: 'unauthorized', case_id: null, work: null, image: null };
  let roomStates = [], selectedWork = null, observedWork = [];
  function paintWork() {
    const selection = win.YodResidentAgents?.getSelection?.(), id = selection?.case_id;
    const all = new Map(roomStates.map(s => [s.case_id, s]));
    if (selectedWork?.case_id === id) {
      const prior = all.get(id);
      all.set(id, { ...prior, ...selectedWork, ...(Object.hasOwn(prior || {}, 'auton_status') ? { auton_status: prior.auton_status } : {}) });
    }
    observedWork = [...all.values()];
    pilot.observeWork?.(observedWork);
    const seats = pilot.seatProfiles?.() || [];
    for (let slot = 0; slot < (office.deskScreens?.length || 0); slot++) {
      const p = seats.find(x => x.slot === slot);
      office.deskScreens[slot].update(p && all.has(p.case_id) ? { ...all.get(p.case_id), projectName: p.name } : emptyScreen);
    }
    const shown = id && all.get(id) ? { ...all.get(id), projectName: selection.name } : emptyScreen;
    if (!seats.length) office.computerScreen?.update(shown);
    const owners = assignStationOwners(observedWork, { profiles: (pilot.presentations?.() || []).map(p => p.profile), now: Date.now() });
    office.libraryScreen?.update(owners.library || { ...emptyScreen, surface: 'library' });
    office.researchScreen?.update(owners.research || { ...emptyScreen, surface: 'research' });
    dirty = true;
  }
  function bindWork() { unwatchWork?.(); unwatchWork = win.YodWorkObserver?.subscribe(s => { selectedWork = s; paintWork(); }); }
  function bindRoomWork() { unwatchRoom?.(); unwatchRoom = win.YodRoomWork?.subscribe(s => { roomStates = s; paintWork(); }); }
  on(win, 'yod-work-observer-ready', bindWork); bindWork();
  on(win, 'yod-room-work-ready', bindRoomWork); bindRoomWork();
  on(win, 'yod-meeting-slide', event => {
    const slide = event.detail, id = win.YodResidentAgents?.getSelection?.()?.case_id;
    office.meetingScreen?.update(slide && slide.case_id === id ? { ...emptyScreen, phase: 'ready', case_id: id, slide } : emptyScreen);
    dirty = true;
  });
  registerDisposable(() => {
    unwatchRoom?.(); unwatchWork?.();
    office.deskScreens?.forEach(s => s.dispose());
    office.computerScreen?.dispose();
    office.libraryScreen?.dispose();
    office.researchScreen?.dispose();
    office.meetingScreen?.dispose();
  });

  const avatarHUD = createAvatarHUD({
    container: mount,
    onSelect: caseId => { void (win.YodResidentAgents || win.CubefarmYOD)?.openForCase?.(caseId); }
  });
  function paintAgentMarker() {
    avatarHUD.update({
      residents: pilot.presentations?.() || [],
      observations: observedWork,
      camera, occluder: office.model,
      visibleHit: hit => visibleOfficeHit(hit, office.getCutaway()),
      hidden: !!sheet || agentOverlay,
      selectedCaseId: win.YodResidentAgents?.getSelection?.()?.case_id
    });
  }
  registerDisposable(() => avatarHUD.dispose());

  function pushCameraState() {
    if (!state) return;
    state.setCameraPose({
      mode, selected,
      position: camera.position.toArray(),
      rotation: camera.rotation.toArray(),
      zoom: camera.zoom
    });
  }

  function isMobile() { return win.innerWidth <= 700 || coarse; }
  function updateAngles(target) {
    const d = new T.Vector3().subVectors(target, camera.position);
    yaw = Math.atan2(-d.x, -d.z);
    pitch = T.MathUtils.clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -.75, .75);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }
  function fitOverview() { fitOfficeOverview(overviewCamera, orbit, mount.clientWidth / Math.max(1, mount.clientHeight)); dirty = true; }
  function resetStick() { stickId = null; stick = { x: 0, y: 0 }; if ($('#stick-knob')) $('#stick-knob').style.transform = 'translate(0px,0px)'; }
  function clearMovement() { keys.clear(); resetStick(); look = null; }
  function updateChrome() {
    const walk = mode === 'walk';
    $('#overview')?.setAttribute('aria-pressed', String(!walk));
    $('#walk')?.setAttribute('aria-pressed', String(walk));
    if ($('#joystick')) $('#joystick').hidden = !walk || !isMobile() || !!sheet;
    if ($('#walk-guide')) $('#walk-guide').hidden = !walk || !isMobile() || !!sheet;
    if ($('#crosshair')) $('#crosshair').hidden = !walk || isMobile() || !!sheet;
    if ($('#hint')) {
      $('#hint').hidden = walk && isMobile();
      $('#hint').textContent = walk ? 'WASD o flechas para caminar · Arrastra para mirar' : isMobile() ? 'Arrastra para desplazar · Dos dedos para acercar' : 'Arrastra para desplazar · Rueda para acercar';
    }
    if ($('#location')) $('#location').textContent = walk ? places[selected].label : 'Vista general';
    paintAgentMarker();
  }
  function setMode(next) {
    if (!['overview', 'walk'].includes(next)) return false;
    chinches?.stop(); transitionToken++;
    $('#fade')?.classList.remove('visible');
    closeSheets(false); clearMovement();
    mode = next; camera = next === 'overview' ? overviewCamera : walkCamera;
    office.setCutaway(next === 'overview');
    renderer.shadowMap.needsUpdate = true;
    orbit.enabled = next === 'overview';
    if (next === 'overview') fitOverview();
    else {
      camera.fov = isMobile() ? 70 : 72; camera.updateProjectionMatrix();
      if (!walkInitialized) {
        const d = places[selected] || places.entry;
        camera.position.fromArray(d.eye);
        updateAngles(new T.Vector3(...d.target));
        walkInitialized = true;
      }
    }
    syncDirector(); updateChrome(); pushCameraState(); dirty = true;
    if (!isMobile()) mount.focus({ preventScroll: true });
    return true;
  }
  async function visit(id) {
    if (!Object.hasOwn(places, id)) return false;
    chinches?.stop(); closeSheets(false); clearMovement();
    const token = ++transitionToken;
    $('#fade')?.classList.add('visible');
    await new Promise(r => registerTimer(r, reducedMotion.matches ? 0 : 130));
    if (token !== transitionToken || abortController.signal.aborted) return false;
    selected = id; mode = 'walk'; camera = walkCamera;
    office.setCutaway(false); renderer.shadowMap.needsUpdate = true; orbit.enabled = false;
    camera.fov = isMobile() ? 70 : 72; camera.updateProjectionMatrix();
    camera.position.fromArray(places[id].eye); walkInitialized = true;
    updateAngles(new T.Vector3(...places[id].target));
    syncDirector(); updateChrome(); pushCameraState(); dirty = true;
    $('#fade')?.classList.remove('visible');
    if (!isMobile()) mount.focus({ preventScroll: true });
    return true;
  }
  function showSheet(id) {
    chinches?.stop(); closeSheets(false); lastFocus = doc.activeElement; clearMovement(); sheet = id;
    const hdr = doc.querySelector('header'); if (hdr) hdr.inert = true;
    for (const e of mount.parentElement.children) if (!e.classList.contains('sheet') && e.id !== 'scrim') e.inert = true;
    $('#' + id).hidden = false; $('#scrim').hidden = false; $('#' + id).scrollTop = 0;
    orbit.enabled = false; if ($('#nearby')) $('#nearby').hidden = true;
    updateChrome(); $('#' + id + ' .close')?.focus({ preventScroll: true });
  }
  function closeSheets(focus = true) {
    doc.querySelectorAll('.sheet').forEach(e => e.hidden = true);
    if ($('#scrim')) $('#scrim').hidden = true;
    const hdr = doc.querySelector('header'); if (hdr) hdr.inert = false;
    for (const e of mount.parentElement.children) e.inert = false;
    const restore = lastFocus; sheet = null; clearMovement();
    orbit.enabled = mode === 'overview'; updateChrome();
    if (focus && restore?.isConnected) restore.focus({ preventScroll: true });
    dirty = true;
  }
  function openPanel(id) {
    const route = openOfficeDestination(id, { residents: win.YodResidentAgents, workspace: win.YodVoiceWorkspace, menu: win.YodAgentMenu, beforeOpen: () => closeSheets(false) });
    if (route.handled) return route.opened;
    const d = panels[id]; if (!d) return false;
    $('#panel-tag').textContent = d.tag; $('#panel-title').innerHTML = d.title; $('#panel-body').innerHTML = d.body;
    showSheet('panel'); chinches?.bindPanel(id);
    if (id === 'case' && win.CubefarmYOD) {
      const button = doc.createElement('button'); button.className = 'open-agent-panel'; button.textContent = 'Abrir panel de agentes';
      button.onclick = () => win.CubefarmYOD.open('chat');
      $('#panel-body').prepend(button);
    }
    return true;
  }

  $('#overview')?.setAttribute('aria-label', 'Volver a la vista desde arriba');
  if ($('#overview')) $('#overview').title = 'Vista desde arriba';
  on($('#overview'), 'click', () => setMode('overview'));
  on($('#walk'), 'click', () => setMode('walk'));
  on($('#areas-open'), 'click', () => showSheet('areas'));
  on($('#help-open'), 'click', () => showSheet('help'));
  on($('#case-open'), 'click', async () => { await visit('case'); openPanel('case'); });
  doc.querySelectorAll('[data-place]').forEach(b => on(b, 'click', () => visit(b.dataset.place)));
  doc.querySelectorAll('[data-close]').forEach(b => on(b, 'click', () => closeSheets()));
  on($('#scrim'), 'click', () => closeSheets());
  on($('#nearby'), 'click', () => near && openPanel(near));

function movement(dt){let forward=(keys.has('w')||keys.has('ArrowUp')?1:0)-(keys.has('s')||keys.has('ArrowDown')?1:0)-stick.y,sideways=(keys.has('d')||keys.has('ArrowRight')?1:0)-(keys.has('a')||keys.has('ArrowLeft')?1:0)+stick.x;const length=Math.hypot(forward,sideways);if(length<.05)return false;const speed=2.1*dt/Math.max(1,length),dx=(-Math.sin(yaw)*forward+Math.cos(yaw)*sideways)*speed,dz=(-Math.cos(yaw)*forward-Math.sin(yaw)*sideways)*speed;const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.1)||1;for(let i=0;i<steps;i++){if(allowed(camera.position.x+dx/steps,camera.position.z))camera.position.x+=dx/steps;if(allowed(camera.position.x,camera.position.z+dz/steps))camera.position.z+=dz/steps;}return true;}
let nearbyFlight=false,nearbyCandidate=null,nearbySince=0,lastWalkIntent=-Infinity,lastSelectionAttempt=-Infinity,lastNearbySample=-Infinity;
  function followNearbyResident(now) {
    const api = win.YodResidentAgents;
    if (mode !== 'walk' || sheet || agentOverlay || doc.hidden || !['idle', 'error'].includes(voicePhase) || !api?.selectCase) return;
    if (keys.size || Math.hypot(stick.x, stick.y) > .05) lastWalkIntent = now;
    if (now - lastWalkIntent > 2500 || now - lastNearbySample < 100) return;
    lastNearbySample = now;
    const chosen = nearbyResident({ residents: pilot.presentations?.() || [], point: [camera.position.x, camera.position.z], currentCaseId: api.getProfile?.()?.case_id });
    if (!chosen || chosen.case_id === api.getProfile?.()?.case_id) { nearbyCandidate = null; return; }
    if (nearbyCandidate !== chosen.case_id) { nearbyCandidate = chosen.case_id; nearbySince = now; return; }
    if (nearbyFlight || now - nearbySince < 300 || now - lastSelectionAttempt < 5000) return;
    nearbyFlight = true; lastSelectionAttempt = now;
    void api.selectCase(chosen.case_id).finally(() => { nearbyFlight = false; });
  }
  function updateAgentProximity(now) {
    followNearbyResident(now);
    const fresh = win.YodResidentAgents?.getSelection?.(), position = pilot.posicion();
    const id = fresh?.avatar?.case_id === fresh?.case_id ? fresh?.case_id : null;
    const distance = position ? Math.hypot(camera.position.x - position[0], camera.position.z - position[1]) : Infinity;
    const manual = keys.size > 0 || Math.hypot(stick.x, stick.y) > .05;
    const previous = lastApproachPosition;
    const moved = previous && Math.hypot(camera.position.x - previous.x, camera.position.z - previous.z) > .0005;
    lastApproachPosition = { x: camera.position.x, z: camera.position.z };
    const enabled = mode === 'walk' && !sheet && !agentOverlay && !doc.hidden && !chinches?.isSelecting() &&
      doc.getElementById('office-accessible')?.hidden !== false && !!win.YodAgentMenu;
    const shownId = win.YodResidentAgents?.getProfile?.()?.case_id;
    if (recentApproach && recentApproach.id !== shownId) recentApproach = null;
    if (enabled && manual && moved && shownId) recentApproach = { id: shownId, at: now };
    if (enabled && id && recentApproach?.id === id && now - recentApproach.at < 60000 && distance < ENCOUNTER_RANGE.leave) proximity.approach(id);
    if (now - lastProximitySample < 100) return;
    lastProximitySample = now;
    const preparation = preparationGate.sample({ caseId: id, distance, enabled: enabled && !!fresh?.can_enqueue, now });
    if (preparation === 'prepare') win.YodVoiceWorkspace?.prepareNearby?.(id);
    if (preparation === 'release') win.YodVoiceWorkspace?.releaseNearby?.();
    let visible = false, facing = false;
    if (enabled && id && distance <= ENCOUNTER_RANGE.menu) {
      const target = new T.Vector3(position[0], 1.4, position[1]), direction = target.clone().sub(camera.position), length = direction.length();
      const horizontal = new T.Vector3(direction.x, 0, direction.z).normalize(), forward = camera.getWorldDirection(new T.Vector3());
      forward.y = 0; forward.normalize();
      facing = forward.dot(horizontal) >= Math.cos(Math.PI / 3);
      sight.set(camera.position, direction.normalize()); sight.far = Math.max(0, length - .2);
      visible = !sight.intersectObject(office.model, true).some(hit => {
        const materials = Array.isArray(hit.object.material) ? hit.object.material : [hit.object.material];
        return hit.object.visible && materials.some(m => m?.visible && (!m.transparent || m.opacity >= .95));
      });
    }
    const approaching = !!(previous && position && distance < Math.hypot(previous.x - position[0], previous.z - position[1]) - .0005);
    const hit = proximity.sample({ caseId: id, distance, enabled, visible, facing, moving: !!(manual && moved), approaching, agentMoving: pilot.getMovementState().motion === 'walk', canTalk: !!fresh?.can_enqueue && typeof win.YodVoiceWorkspace?.openForCase === 'function', now });
    if (hit === 'menu') win.YodAgentMenu.showRadial(id, { proximity: true });
    if (hit === 'voice') {
      win.YodAgentMenu.close('transition');
      void win.YodVoiceWorkspace?.openForCase(id, 'ppp', { startVoice: true, encounter: true, compactOnly: true });
    }
    if (hit === 'leave') {
      if (win.YodAgentMenu?.isProximity?.()) win.YodAgentMenu.close('leave');
      win.YodVoiceWorkspace?.pauseEncounter?.(id);
    }
  }

  function updateNear() {
    near = null; let distance = 2.3;
    for (const [id, p] of Object.entries(places)) {
      if (id === 'entry') continue;
      const d = camera.position.distanceTo(new T.Vector3(...p.eye));
      if (d < distance) { distance = d; near = id; }
    }
    if (selected === 'case' && camera.position.distanceTo(new T.Vector3(...places.case.eye)) < 2) near = 'case';
    const show = !!near && mode === 'walk' && !sheet;
    if ($('#nearby')) {
      $('#nearby').hidden = !show;
      if (show) $('#nearby').textContent = near === 'case' ? 'Abrir puesto del proyecto' : 'Ver ' + places[near].label;
    }
  }

  on(win, 'keydown', e => {
    if (agentOverlay) return;
    if (!sheet && doc.getElementById('office-accessible')?.hidden === false) return;
    if (e.key === 'Escape') { if (win.YodAgentMenu?.isProximity?.()) win.YodAgentMenu.close(); closeSheets(); return; }
    if (sheet) {
      if (e.key === 'Tab') {
        const nodes = [...$('#' + sheet).querySelectorAll('button,a[href]')], first = nodes[0], lastNode = nodes[nodes.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); lastNode.focus(); }
        else if (!e.shiftKey && doc.activeElement === lastNode) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (mode === 'walk' && ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) { e.preventDefault(); keys.add(k); }
    if (k === 'e' && near) openPanel(near);
  });
  on(win, 'keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
  on(win, 'blur', clearMovement);
  on(doc, 'visibilitychange', () => { clearMovement(); last = performance.now(); });

  const base = $('#stick-base');
  function updateStick(e) {
    const rect = base.getBoundingClientRect(), dx = e.clientX - (rect.x + rect.width / 2), dy = e.clientY - (rect.y + rect.height / 2);
    const length = Math.hypot(dx, dy), limit = 35 * rect.width / 112, factor = Math.min(1, limit / (length || 1));
    const x = dx * factor, y = dy * factor;
    stick = { x: Math.abs(x) < 3 ? 0 : x / limit, y: Math.abs(y) < 3 ? 0 : y / limit };
    $('#stick-knob').style.transform = `translate(${x * 112 / rect.width}px,${y * 112 / rect.width}px)`;
  }
  on(base, 'pointerdown', e => { if (stickId !== null) return; e.preventDefault(); e.stopPropagation(); stickId = e.pointerId; base.setPointerCapture(e.pointerId); updateStick(e); });
  on(base, 'pointermove', e => { if (e.pointerId === stickId) { e.preventDefault(); updateStick(e); } });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) on(base, name, e => { if (e.pointerId === stickId) resetStick(); });

  const raycaster = new T.Raycaster(); let press = null; const pointers = new Set();
  on(renderer.domElement, 'pointerdown', e => {
    if (sheet) return;
    pointers.add(e.pointerId);
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, multiple: pointers.size > 1 };
    if (mode === 'walk' && look === null) { look = { id: e.pointerId, x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); }
    if (!isMobile()) mount.focus({ preventScroll: true });
  });
renderer.domElement.addEventListener('pointermove',e=>{if(mode==='walk'&&look?.id===e.pointerId&&!sheet){const dx=e.clientX-look.x,dy=e.clientY-look.y;yaw-=dx*.0036;pitch=T.MathUtils.clamp(pitch-dy*.0036,-.75,.75);camera.rotation.set(pitch,yaw,0,'YXZ');look.x=e.clientX;look.y=e.clientY;dirty=true;}},typeof abortController!=='undefined'?{signal:abortController.signal}:undefined);
function release(e, cancel = false) {
    pointers.delete(e.pointerId);
    if (look?.id === e.pointerId) look = null;
    if (!cancel && press && press.id === e.pointerId && !press.multiple && pointers.size === 0 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7 && !sheet) {
      const r = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
      const hits = [];
      for (const pick of office.pickBoxes) {
        const p = raycaster.ray.intersectBox(new T.Box3(new T.Vector3(...pick.min), new T.Vector3(...pick.max)), new T.Vector3());
        if (p) hits.push({ id: pick.id, d: p.distanceTo(camera.position) });
      }
      hits.sort((a, b) => a.d - b.d);
      if (chinches?.isSelecting()) {
        const surface = raycaster.intersectObject(office.model, true).filter(hit => visibleOfficeHit(hit, office.getCutaway())).find(hit => {
          const { x, y, z } = hit.point;
          const within = b => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
          return y >= -.35 && y <= 5 && (within(office.bounds) || within(office.annex));
        });
        if (surface) {
          const p = surface.point;
          const hitZone = office.pickBoxes.find(box => p.x >= box.min[0] && p.x <= box.max[0] && p.y >= box.min[1] && p.y <= box.max[1] && p.z >= box.min[2] && p.z <= box.max[2])?.id;
          chinches.selectPoint(p.toArray(), hitZone === 'computer' ? 'case' : hitZone || selected);
        }
      } else {
        const sel = chooseOfficeHit({
          avatarHit: raycaster.intersectObjects([...pilot.pickables(), ...council.pickables()], true)[0],
          boxHits: hits,
          sceneHits: raycaster.intersectObject(office.model, true).filter(hit => visibleOfficeHit(hit, office.getCutaway()))
        });
        if (sel?.type === 'avatar') { if (!council.selectIntersection(sel.hit)) pilot.selectIntersection(sel.hit); }
        else if (sel?.type === 'panel') openPanel(sel.id);
      }
    }
    press = null;
  }
  on(renderer.domElement, 'pointerup', e => release(e));
  on(renderer.domElement, 'pointercancel', e => release(e, true));
  on(renderer.domElement, 'lostpointercapture', e => { if (look?.id === e.pointerId) look = null; });
  orbit.addEventListener('change', () => { dirty = true; pushCameraState(); });

  function resize() {
    const width = mount.clientWidth, height = mount.clientHeight;
    renderer.setSize(width, height);
    walkCamera.aspect = width / Math.max(1, height);
    walkCamera.updateProjectionMatrix();
    if (mode === 'overview') fitOverview(); else updateChrome();
    dirty = true;
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mount);
  registerObserver(resizeObserver);
  resize();
  setMode(OFICINA_PRIMERA_PERSONA ? 'walk' : 'overview');

  let rendererLost = false, shadowBaked = false;
  function animate(now) {
    const dt = Math.min((now - last) / 1000, .1); last = now;
    const avatarChanged = pilot.update(now, { hidden: doc.hidden, overlay: agentOverlay, reducedMotion: reducedMotion.matches });
    if (council.update(now, { hidden: doc.hidden, overlay: agentOverlay, reducedMotion: reducedMotion.matches }) || avatarChanged) {
      dirty = true;
      if (now - avatarShadowAt >= 400) { renderer.shadowMap.needsUpdate = true; avatarShadowAt = now; }
    }
    if (doc.hidden) return;
    updateAgentProximity(now);
    if (mode === 'walk' && !sheet && !agentOverlay) {
      const walked = movement(dt); if (walked) pushCameraState(); syncDirector(walked, now / 1000); dirty = walked || dirty; updateNear();
    } else if (mode === 'overview' && !sheet && !agentOverlay) orbit.update();
    if (office.model.userData.needsRender) { dirty = true; office.model.userData.needsRender = false; }
    if (dirty && !rendererLost) {
      renderer.render(scene, camera); paintAgentMarker(); frames++; dirty = false;
      if (!shadowBaked) { renderer.shadowMap.autoUpdate = false; shadowBaked = true; }
    }
  }
  const frameBudget = createFrameBudget({ draw: animate, compact: compactBudget });
  function syncFrameBudget() { frameBudget.state({ hidden: doc.hidden, overlay: agentOverlay, lost: rendererLost }); }
  on(doc, 'visibilitychange', syncFrameBudget);
  on(win, 'yod-agents-visibility', syncFrameBudget);
  registerDisposable(() => frameBudget.dispose());
  syncFrameBudget();

  if ($('#loading')) $('#loading').hidden = true;
  win.officeReady = true;
  on(renderer.domElement, 'webglcontextlost', e => {
    e.preventDefault(); rendererLost = true; syncFrameBudget(); clearMovement();
    if ($('#fallback')) $('#fallback').hidden = false;
    if (win.despacho) win.despacho.view = 'map';
    win.dispatchEvent(new CustomEvent('yod-office-view-unavailable'));
  });
  on(renderer.domElement, 'webglcontextrestored', () => {
    rendererLost = false; shadowBaked = false; renderer.shadowMap.needsUpdate = true; dirty = true; last = performance.now();
    if ($('#fallback')) $('#fallback').hidden = true;
    if (win.despacho) win.despacho.view = '3d';
    syncFrameBudget();
  });

  const api = {
    setAgentActivity: pilot.setActivity, view: '3d', layout: office,
    get camera() { return camera; },
    getAgentState: () => pilot.getMovementState(),
    model: office.model, scene, visit, setMode, openPanel, closeSheets,
    getState: () => ({
      resourceBudget: compactBudget ? 'compact' : 'normal',
      computer: office.computerScreen?.snapshot(),
      projection: camera.isOrthographicCamera ? 'orthographic' : 'perspective',
      cutaway: office.getCutaway(), zoom: camera.zoom, mode, selected, near, sheet,
      position: camera.position.toArray(), rotation: camera.rotation.toArray(), frames,
      stick: { ...stick }, triangles: renderer.info.render.triangles, drawCalls: renderer.info.render.calls,
      allowed: allowed(camera.position.x, camera.position.z), mobile: isMobile(), colliders: office.collisions.length,
      avatar: pilot.getState(),
      director: { position: director.position.toArray(), visible: director.visible, mode: mode === 'walk' ? 'first-person' : 'overhead' }
    }),
    allowed
  };
  win.despacho = api;
  if(ENTORNO_AGENTE_CAMINA||/(?:^|[?&])camina=1(?:&|$)/.test(win.location.search)) {
    api.agenteIr = crearAgenteIr({
      lugares: places, piloto: pilot, permitido: allowed, limites: [office.bounds, office.annex],
      reducido: () => reducedMotion.matches,
      alLlegar: lugar => win.dispatchEvent(new CustomEvent('yod-agent-arrived', { detail: { lugar } }))
    });
  }

  chinches = createChinches3D({
    frameTransport: state?.getTransport?.() || null,
    readZone: () => selected,
    readView: () => doc.getElementById('office-accessible')?.hidden === false || win.despacho?.view === 'map'
      ? { position: null, quaternion: null, fov: null, mode: 'map' }
      : ({ position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.isPerspectiveCamera ? camera.fov : null, mode, ...(camera.isOrthographicCamera ? { orthographic: { left: camera.left, right: camera.right, top: camera.top, bottom: camera.bottom, zoom: camera.zoom } } : {}) }),
    closeSheets: () => closeSheets(),
    onChange: active => { clearMovement(); $('#scene')?.classList.toggle('pin-selecting', active); }
  });
  registerDisposable(chinches);

  async function routeOffice() {
    const place = win.location.hash.slice(1);
    if (!Object.hasOwn(places, place)) return;
    await visit(place);
    if (panels[place]) openPanel(place);
  }
  on(win, 'hashchange', routeOffice);
  await routeOffice();
  win.dispatchEvent(new CustomEvent('yod-office-ready', { detail: null }));

  function agentsVisibility(open) {
    if (agentOverlay === open) return;
    agentOverlay = open; chinches?.stop(); closeSheets(false); clearMovement();
    const hdr = doc.querySelector('header'); if (hdr) hdr.inert = agentOverlay;
    const ws = doc.getElementById('workspace'); if (ws) ws.inert = agentOverlay;
    orbit.enabled = !agentOverlay && mode === 'overview'; dirty = true; syncFrameBudget();
  }
  on(win, 'yod-agents-visibility', e => agentsVisibility(e.detail === true));
  if (win.CubefarmYOD?.isOpen?.()) agentsVisibility(true);

  return { scene, renderer, orbit, api };
}

if (typeof window !== 'undefined' && !window.__yodSceneControllerOwned) {
  void startOfficeScene();
}
