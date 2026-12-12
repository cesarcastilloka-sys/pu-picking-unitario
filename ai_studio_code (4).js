/* ============================================================================
   PU – PICKING UNITARIO | MOTOR OPERATIVO COMPLETO
   ============================================================================ */

const STORAGE_STATE_KEY = 'pu_picking_unitario_state_v2';
const STORAGE_FB_KEY    = 'pu_picking_unitario_fb_v2';
const SHIFTS = ['Mañana', 'Tarde', 'Noche'];
const MODULES_7_12 = [7, 8, 9, 10, 11, 12];

let isAdmin = false;
let currentShift = 'Mañana';
let db = null;
let unsubscribeSnapshot = null;
let isApplyingRemoteUpdate = false;

async function hashPin(pin) {
  const enc = new TextEncoder().encode('PU_SALT_' + pin);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function createInitialState() {
  const defaultWorkers = [
    { id: 'w1',  name: 'Carlos Mendoza',  type: 'FIJO', shift: 'Mañana', code: 'F-01' },
    { id: 'w2',  name: 'Andrea Rojas',    type: 'FIJO', shift: 'Mañana', code: 'F-02' },
    { id: 'w3',  name: 'Luis Valdivia',   type: 'FIJO', shift: 'Mañana', code: 'F-03' },
    { id: 'w4',  name: 'Camila Fuentes',  type: 'FIJO', shift: 'Mañana', code: 'F-04' },
    { id: 'w5',  name: 'Matías Paredes',  type: 'FIJO', shift: 'Mañana', code: 'F-05' },
    { id: 'w6',  name: 'Sofía Contreras', type: 'FIJO', shift: 'Mañana', code: 'F-06' },
    { id: 'w7',  name: 'Diego Navarro',   type: 'FIJO', shift: 'Mañana', code: 'F-07' },

    { id: 'w8',  name: 'Jorge Silva',     type: 'FIJO', shift: 'Tarde', code: 'F-08' },
    { id: 'w9',  name: 'Valentina Paz',   type: 'FIJO', shift: 'Tarde', code: 'F-09' },
    { id: 'w10', name: 'Felipe Araya',    type: 'FIJO', shift: 'Tarde', code: 'F-10' },
    { id: 'w11', name: 'Paula Castro',    type: 'FIJO', shift: 'Tarde', code: 'F-11' },
    { id: 'w12', name: 'Tomás Herrera',   type: 'FIJO', shift: 'Tarde', code: 'F-12' },
    { id: 'w13', name: 'Daniela Muñoz',   type: 'FIJO', shift: 'Tarde', code: 'F-13' },
    { id: 'w14', name: 'Sebastián Díaz',  type: 'FIJO', shift: 'Tarde', code: 'F-14' },

    { id: 'w15', name: 'Rodrigo Vega',    type: 'FIJO', shift: 'Noche', code: 'F-15' },
    { id: 'w16', name: 'Fernanda Soto',   type: 'FIJO', shift: 'Noche', code: 'F-16' },
    { id: 'w17', name: 'Ignacio Tapia',   type: 'FIJO', shift: 'Noche', code: 'F-17' },
    { id: 'w18', name: 'Natalia León',    type: 'FIJO', shift: 'Noche', code: 'F-18' },
    { id: 'w19', name: 'Cristian Reyes',  type: 'FIJO', shift: 'Noche', code: 'F-19' },
    { id: 'w20', name: 'Javiera Bravo',   type: 'FIJO', shift: 'Noche', code: 'F-20' },
    { id: 'w21', name: 'Bastián Cortés',  type: 'FIJO', shift: 'Noche', code: 'F-21' },

    { id: 'r1', name: 'Roberto Gómez (Relevista)',  type: 'RELEVISTA', shift: 'Rotativo', code: 'R-01' },
    { id: 'r2', name: 'Carolina Núñez (Relevista)', type: 'RELEVISTA', shift: 'Rotativo', code: 'R-02' },
    { id: 'r3', name: 'Héctor Morales (Relevista)', type: 'RELEVISTA', shift: 'Rotativo', code: 'R-03' }
  ];

  const makeShiftData = (ids) => ({
    status: 'active',
    pauseReason: '',
    pausedAt: null,
    cycleNumber: 1,
    queue: ids,
    absences: {},
    m7_12: { slot1: [7, 8], slot2: [9, 10], slot3: [11], slot4: [12] }
  });

  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    adminPinHash: '',
    workers: defaultWorkers,
    shifts: {
      'Mañana': makeShiftData(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']),
      'Tarde':  makeShiftData(['w8', 'w9', 'w10', 'w11', 'w12', 'w13', 'w14']),
      'Noche':  makeShiftData(['w15', 'w16', 'w17', 'w18', 'w19', 'w20', 'w21'])
    },
    audits: [
      {
        id: 'aud_init',
        at: new Date().toLocaleString('es-CL'),
        shift: 'Mañana',
        area: 'Auditoría Independiente',
        target: 'Módulos 1–6 (Unidad)',
        responsible: 'Diego Navarro',
        result: 'Conforme',
        notes: 'Control inicial de apertura de turno sin observaciones.'
      }
    ],
    history: [
      {
        id: 'h_init',
        at: new Date().toLocaleString('es-CL'),
        shift: 'Mañana',
        event: 'Inicio de Sistema',
        detail: 'PU – PICKING UNITARIO operativo (M1-6 Unidad, M7-12 x4, Auditorio, Auditoría Ind.).'
      }
    ]
  };
}

let appState = loadLocalState();

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.audits) parsed.audits = [];
      return parsed;
    }
  } catch (e) { console.error(e); }
  return createInitialState();
}

(async () => {
  if (!appState.adminPinHash) {
    appState.adminPinHash = await hashPin('1234');
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(appState));
  }
})();

function saveAndSync(logEvent, logDetail) {
  if (logEvent) {
    appState.history.unshift({
      id: 'h_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      at: new Date().toLocaleString('es-CL'),
      shift: currentShift,
      event: logEvent,
      detail: logDetail || ''
    });
    if (appState.history.length > 400) appState.history = appState.history.slice(0, 400);
  }

  appState.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(appState));

  if (db && !isApplyingRemoteUpdate) {
    const fbCfg = getSavedFirebaseCfg();
    const roomId = (fbCfg && fbCfg.roomId) ? fbCfg.roomId : 'bodega_principal';
    db.collection('pu_picking_unitario').doc(roomId).set(appState)
      .catch(err => showToast('Error al sincronizar en Firebase: ' + err.message, 'err'));
  }
  renderAll();
}

/* ============================================================================
   FIREBASE FIRESTORE (SINCRONIZACIÓN EN TIEMPO REAL ENTRE TELÉFONOS)
   ============================================================================ */
function getSavedFirebaseCfg() {
  try {
    const raw = localStorage.getItem(STORAGE_FB_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function checkUrlShareParam() {
  const params = new URLSearchParams(window.location.search);
  const cfgEncoded = params.get('fb');
  if (cfgEncoded) {
    try {
      const decoded = JSON.parse(decodeURIComponent(atob(cfgEncoded)));
      if (decoded && decoded.apiKey && decoded.projectId) {
        localStorage.setItem(STORAGE_FB_KEY, JSON.stringify(decoded));
        window.history.replaceState({}, document.title, window.location.pathname);
        showToast('Base de datos compartida vinculada automáticamente', 'ok');
      }
    } catch (e) { console.error(e); }
  }
}

function initFirebaseFromStorage() {
  const cfg = getSavedFirebaseCfg();
  if (!cfg || !cfg.apiKey || !cfg.projectId) {
    updateSyncBadges(false);
    return;
  }
  try {
    document.getElementById('fbConfigInput').value = JSON.stringify({
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain || '',
      projectId: cfg.projectId,
      storageBucket: cfg.storageBucket || '',
      messagingSenderId: cfg.messagingSenderId || '',
      appId: cfg.appId || ''
    }, null, 2);
    document.getElementById('fbRoomId').value = cfg.roomId || 'bodega_principal';

    if (!firebase.apps.length) firebase.initializeApp(cfg);
    db = firebase.firestore();
    const roomId = cfg.roomId || 'bodega_principal';

    if (unsubscribeSnapshot) unsubscribeSnapshot();
    const docRef = db.collection('pu_picking_unitario').doc(roomId);

    unsubscribeSnapshot = docRef.onSnapshot((snap) => {
      updateSyncBadges(true, roomId);
      if (snap.exists) {
        const remote = snap.data();
        if (remote && remote.shifts && remote.workers) {
          isApplyingRemoteUpdate = true;
          if (!remote.audits) remote.audits = [];
          appState = remote;
          localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(appState));
          renderAll();
          isApplyingRemoteUpdate = false;
        }
      } else {
        docRef.set(appState);
      }
    }, () => {
      updateSyncBadges(false);
      showToast('Error de lectura en Firestore. Verifica las reglas.', 'err');
    });
  } catch (err) {
    console.error(err);
    updateSyncBadges(false);
  }
}

function parseFirebaseConfigInput(rawText) {
  let txt = rawText.trim();
  if (txt.includes('{')) txt = txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1);
  const normalized = txt
    .replace(/\/\/.*$/gm, '')
    .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?\s*:/g, '"$2":')
    .replace(/'/g, '"')
    .replace(/,\s*}/g, '}');
  return JSON.parse(normalized);
}

function saveFirebaseConfig() {
  if (!requireAdmin()) return;
  const raw = document.getElementById('fbConfigInput').value;
  const roomId = (document.getElementById('fbRoomId').value || 'bodega_principal').trim();
  try {
    const parsed = parseFirebaseConfigInput(raw);
    if (!parsed.apiKey || !parsed.projectId) {
      showToast('Falta apiKey o projectId', 'err');
      return;
    }
    parsed.roomId = roomId;
    localStorage.setItem(STORAGE_FB_KEY, JSON.stringify(parsed));
    showToast('Conectando a Firestore...', 'info');
    setTimeout(() => location.reload(), 400);
  } catch {
    showToast('Formato inválido. Pega el objeto { apiKey: ... } de Firebase.', 'err');
  }
}

function disconnectFirebase() {
  if (!requireAdmin()) return;
  localStorage.removeItem(STORAGE_FB_KEY);
  if (unsubscribeSnapshot) unsubscribeSnapshot();
  db = null;
  updateSyncBadges(false);
  showToast('Modo local activado', 'info');
}

function copyPhoneShareLink() {
  const cfg = getSavedFirebaseCfg();
  if (!cfg || !cfg.apiKey) {
    showToast('Primero guarda la configuración de Firebase', 'err');
    return;
  }
  const encoded = btoa(encodeURIComponent(JSON.stringify(cfg)));
  const url = `${window.location.origin}${window.location.pathname}?fb=${encoded}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => showToast('Enlace copiado para enviar a teléfonos', 'ok'));
  } else {
    prompt('Copia este enlace:', url);
  }
}

function updateSyncBadges(connected, roomId = '') {
  const top = document.getElementById('topSyncBadge');
  const side = document.getElementById('sidebarSyncBadge');
  const adm = document.getElementById('dbStatusText');
  if (connected) {
    top.className = 'badge badge-green';
    top.innerHTML = `<span class="dot dot-green"></span> En Vivo (${roomId})`;
    side.className = 'badge badge-green';
    side.innerHTML = `<span class="dot dot-green"></span> Sincronizado (${roomId})`;
    if (adm) { adm.className = 'badge badge-green'; adm.textContent = `Conectado (${roomId})`; }
  } else {
    top.className = 'badge badge-turq';
    top.innerHTML = `<span class="dot dot-turq"></span> Modo Local`;
    side.className = 'badge badge-turq';
    side.innerHTML = `<span class="dot dot-turq"></span> Modo Local`;
    if (adm) { adm.className = 'badge badge-turq'; adm.textContent = 'Modo Local'; }
  }
}

/* ============================================================================
   LÓGICA DE ROTACIONES, PAUSA, M1-6 UNIDAD, M7-12 x4, AUDITORIO Y AUDITORÍA
   ============================================================================ */
function getWorkerById(id) {
  return appState.workers.find(w => w.id === id) || null;
}

function resolveSlotOccupant(shiftData, titularId) {
  const titular = getWorkerById(titularId);
  if (!titular) return null;
  const absence = shiftData.absences[titularId];
  if (!absence) {
    return { titular, actual: titular, isAbsent: false, reason: '', replacedBy: null };
  }
  const rep = absence.replacementId ? getWorkerById(absence.replacementId) : null;
  return { titular, actual: rep, isAbsent: true, reason: absence.reason, replacedBy: rep };
}

function getSlotLabel(index) {
  if (index === 0) return 'Módulos 1 al 6 (Unidad Única)';
  if (index === 1) return 'Módulos 7–12 (Trabajador #1)';
  if (index === 2) return 'Módulos 7–12 (Trabajador #2)';
  if (index === 3) return 'Módulos 7–12 (Trabajador #3)';
  if (index === 4) return 'Módulos 7–12 (Trabajador #4)';
  if (index === 5) return 'Auditorio';
  if (index === 6) return 'Auditoría Independiente';
  return `Apoyo / Reserva #${index - 6}`;
}

function advanceRotation() {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  if (sd.status === 'paused') {
    showToast('Rotación PAUSADA por falta de trabajo. Reanuda primero.', 'err');
    return;
  }
  if (sd.queue.length < 2) {
    showToast('Se requieren al menos 2 personas en cola.', 'err');
    return;
  }
  const movedId = sd.queue.shift();
  sd.queue.push(movedId);
  sd.cycleNumber += 1;
  const w = getWorkerById(movedId);
  saveAndSync('Rotación Avanzada', `Ciclo #${sd.cycleNumber} (${currentShift}). ${w ? w.name : ''} pasó al final de la cola.`);
  showToast(`Rotación avanzada al Ciclo #${sd.cycleNumber}`, 'ok');
}

function revertRotation() {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  if (sd.status === 'paused') {
    showToast('Rotación PAUSADA. Reanuda primero.', 'err');
    return;
  }
  if (sd.queue.length < 2) return;
  const lastId = sd.queue.pop();
  sd.queue.unshift(lastId);
  if (sd.cycleNumber > 1) sd.cycleNumber -= 1;
  saveAndSync('Rotación Retrocedida', `Ciclo #${sd.cycleNumber} (${currentShift}) restaurado.`);
  showToast('Rotación retrocedida 1 posición', 'info');
}

function moveQueueItem(index, delta) {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  const target = index + delta;
  if (target < 0 || target >= sd.queue.length) return;
  const temp = sd.queue[index];
  sd.queue[index] = sd.queue[target];
  sd.queue[target] = temp;
  saveAndSync('Ajuste de Cola', `Posición ${index + 1} intercambiada con ${target + 1} en ${currentShift}.`);
}

function togglePauseModal() {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  const isPaused = sd.status === 'paused';
  document.getElementById('pauseModalTitle').textContent = isPaused ? '▶️ Reanudar Trabajo y Rotación' : '⏸️ Pausar por Falta de Trabajo';
  document.getElementById('pauseModalDesc').textContent = isPaused
    ? 'Al reanudar, la rotación continuará exactamente desde la posición congelada sin saltarse a ninguna persona.'
    : 'Al pausar por falta de trabajo, la cola se congela y nadie perderá su turno al volver la operación.';
  document.getElementById('pauseReasonWrap').style.display = isPaused ? 'none' : 'flex';
  const btn = document.getElementById('confirmPauseBtn');
  btn.className = isPaused ? 'btn btn-green' : 'btn btn-red';
  btn.textContent = isPaused ? '▶️ Reanudar Ahora' : '⏸️ Pausar Rotación';
  openModal('pauseModal');
}

function confirmTogglePause() {
  const sd = appState.shifts[currentShift];
  if (sd.status === 'active') {
    const reason = (document.getElementById('pauseReasonInput').value || 'Sin trabajo').trim();
    sd.status = 'paused';
    sd.pauseReason = reason;
    sd.pausedAt = new Date().toLocaleString('es-CL');
    closeModal('pauseModal');
    saveAndSync('Rotación Pausada', `Pausado en Ciclo #${sd.cycleNumber}. Motivo: ${reason}`);
    showToast('Rotación pausada sin pérdida de turno', 'info');
  } else {
    sd.status = 'active';
    const prev = sd.pauseReason;
    sd.pauseReason = '';
    sd.pausedAt = null;
    closeModal('pauseModal');
    saveAndSync('Rotación Reanudada', `Reanudado exactamente en Ciclo #${sd.cycleNumber} (pausa: ${prev}).`);
    showToast('Operación reanudada sin saltarse personas', 'ok');
  }
}

/* MÓDULOS 7–12 */
function toggleModule712(slotKey, modNumber) {
  if (!requireAdmin()) return;
  const dist = appState.shifts[currentShift].m7_12;
  const alreadyHere = dist[slotKey].includes(modNumber);
  ['slot1', 'slot2', 'slot3', 'slot4'].forEach(k => {
    dist[k] = dist[k].filter(m => m !== modNumber);
  });
  if (!alreadyHere) {
    dist[slotKey].push(modNumber);
    dist[slotKey].sort((a, b) => a - b);
  }
  saveAndSync('Módulos 7–12 Actualizados', `Módulo ${modNumber} ${alreadyHere ? 'liberado' : 'asignado a ' + slotKey}.`);
}

function presetM712Balanced() {
  if (!requireAdmin()) return;
  appState.shifts[currentShift].m7_12 = { slot1: [7, 8], slot2: [9, 10], slot3: [11], slot4: [12] };
  saveAndSync('Módulos 7–12 Equilibrados', `Distribución 2-2-1-1 aplicada en ${currentShift}.`);
  showToast('Módulos 7–12 equilibrados entre los 4 trabajadores', 'ok');
}

function clearM712() {
  if (!requireAdmin()) return;
  appState.shifts[currentShift].m7_12 = { slot1: [], slot2: [], slot3: [], slot4: [] };
  saveAndSync('Módulos 7–12 Limpiados', `Asignación de módulos 7–12 vaciada en ${currentShift}.`);
}

/* AUDITORÍA Y AUDITORIO */
function syncAuditorNameSuggestion() {
  const area = document.getElementById('audArea').value;
  const sd = appState.shifts[currentShift];
  const idx = area === 'Auditorio' ? 5 : 6;
  const occ = sd.queue[idx] ? resolveSlotOccupant(sd, sd.queue[idx]) : null;
  if (occ && occ.actual) {
    document.getElementById('audResponsible').value = occ.actual.name;
  }
}

function saveAuditEntry(e) {
  e.preventDefault();
  if (!requireAdmin()) return;
  const area = document.getElementById('audArea').value;
  const target = document.getElementById('audTarget').value;
  const result = document.getElementById('audResult').value;
  const responsible = document.getElementById('audResponsible').value.trim();
  const notes = document.getElementById('audNotes').value.trim();
  if (!responsible || !notes) return;

  appState.audits.unshift({
    id: 'aud_' + Date.now(),
    at: new Date().toLocaleString('es-CL'),
    shift: currentShift,
    area,
    target,
    responsible,
    result,
    notes
  });
  if (appState.audits.length > 250) appState.audits = appState.audits.slice(0, 250);
  document.getElementById('audNotes').value = '';
  saveAndSync(`Registro ${area}`, `${result} en ${target} por ${responsible}: ${notes}`);
  showToast('Auditoría registrada', 'ok');
}

/* TRABAJADORES Y AUSENCIAS */
function saveWorker(e) {
  e.preventDefault();
  if (!requireAdmin()) return;
  const editId = document.getElementById('wEditId').value;
  const name = document.getElementById('wName').value.trim();
  const type = document.getElementById('wType').value;
  const shift = document.getElementById('wShift').value;
  const code = document.getElementById('wCode').value.trim();
  if (!name) return;

  if (editId) {
    const w = getWorkerById(editId);
    if (w) {
      const oldShift = w.shift;
      w.name = name; w.type = type; w.shift = shift; w.code = code;
      if (oldShift !== shift && SHIFTS.includes(oldShift)) {
        appState.shifts[oldShift].queue = appState.shifts[oldShift].queue.filter(id => id !== w.id);
      }
      if (SHIFTS.includes(shift) && !appState.shifts[shift].queue.includes(w.id)) {
        appState.shifts[shift].queue.push(w.id);
      }
      saveAndSync('Trabajador Editado', `${w.name} (${w.type}, ${w.shift}).`);
      showToast('Trabajador actualizado', 'ok');
    }
  } else {
    const newId = 'w_' + Date.now();
    appState.workers.push({ id: newId, name, type, shift, code });
    if (SHIFTS.includes(shift)) appState.shifts[shift].queue.push(newId);
    saveAndSync('Trabajador Nuevo', `${name} (${type}) en ${shift}.`);
    showToast('Trabajador registrado', 'ok');
  }
  resetWorkerForm();
}

function editWorker(id) {
  if (!requireAdmin()) return;
  const w = getWorkerById(id);
  if (!w) return;
  document.getElementById('wEditId').value = w.id;
  document.getElementById('wName').value = w.name;
  document.getElementById('wType').value = w.type;
  document.getElementById('wShift').value = w.shift;
  document.getElementById('wCode').value = w.code || '';
  document.getElementById('btnCancelEditWorker').style.display = 'inline-flex';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetWorkerForm() {
  document.getElementById('wEditId').value = '';
  document.getElementById('wName').value = '';
  document.getElementById('wType').value = 'FIJO';
  document.getElementById('wShift').value = currentShift;
  document.getElementById('wCode').value = '';
  document.getElementById('btnCancelEditWorker').style.display = 'none';
}

function deleteWorker(id) {
  if (!requireAdmin()) return;
  const w = getWorkerById(id);
  if (!w || !confirm(`¿Eliminar a ${w.name}?`)) return;
  appState.workers = appState.workers.filter(x => x.id !== id);
  SHIFTS.forEach(s => {
    appState.shifts[s].queue = appState.shifts[s].queue.filter(q => q !== id);
    delete appState.shifts[s].absences[id];
    Object.keys(appState.shifts[s].absences).forEach(absId => {
      if (appState.shifts[s].absences[absId].replacementId === id) {
        appState.shifts[s].absences[absId].replacementId = '';
      }
    });
  });
  saveAndSync('Trabajador Eliminado', `${w.name} eliminado de la nómina.`);
  showToast('Trabajador eliminado', 'info');
}

function syncQueueWithShiftWorkers() {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  const eligible = appState.workers.filter(w => w.shift === currentShift && w.type === 'FIJO').map(w => w.id);
  const cleaned = sd.queue.filter(id => getWorkerById(id));
  eligible.forEach(id => { if (!cleaned.includes(id)) cleaned.push(id); });
  sd.queue = cleaned;
  saveAndSync('Cola Sincronizada', `Cola de ${currentShift} actualizada.`);
  showToast('Cola sincronizada', 'ok');
}

function addWorkerToQueue(workerId) {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  if (!sd.queue.includes(workerId)) {
    sd.queue.push(workerId);
    const w = getWorkerById(workerId);
    saveAndSync('Ingreso a Cola', `${w ? w.name : ''} añadido a rotación ${currentShift}.`);
  }
}

function removeWorkerFromQueue(workerId) {
  if (!requireAdmin()) return;
  const sd = appState.shifts[currentShift];
  sd.queue = sd.queue.filter(id => id !== workerId);
  const w = getWorkerById(workerId);
  saveAndSync('Salida de Cola', `${w ? w.name : ''} retirado de rotación ${currentShift}.`);
}

function openAbsenceModal(workerId) {
  if (!requireAdmin()) return;
  const w = getWorkerById(workerId);
  if (!w) return;
  document.getElementById('absWorkerId').value = workerId;
  document.getElementById('absWorkerNameDisplay').textContent = `Trabajador: ${w.name} (${w.type})`;
  const sd = appState.shifts[currentShift];
  const used = new Set(Object.values(sd.absences).map(a => a.replacementId).filter(Boolean));
  const select = document.getElementById('absReplacementId');
  select.innerHTML = '<option value="">-- Sin reemplazo aún --</option>';

  const candidates = appState.workers.filter(c => c.id !== workerId && !sd.absences[c.id]);
  candidates.sort((a, b) => (a.type === 'RELEVISTA' ? -1 : 1));
  candidates.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.name} [${c.type}]${used.has(c.id) ? ' (Ya asignado)' : ''}`;
    select.appendChild(opt);
  });

  if (sd.absences[workerId] && sd.absences[workerId].replacementId) {
    select.value = sd.absences[workerId].replacementId;
  }
  openModal('absenceModal');
}

function confirmAbsence() {
  const workerId = document.getElementById('absWorkerId').value;
  const reason = document.getElementById('absReason').value;
  const replacementId = document.getElementById('absReplacementId').value;
  appState.shifts[currentShift].absences[workerId] = {
    reason, replacementId, at: new Date().toLocaleString('es-CL')
  };
  const w = getWorkerById(workerId);
  const rep = replacementId ? getWorkerById(replacementId) : null;
  closeModal('absenceModal');
  saveAndSync('Ausencia Registrada', `${w ? w.name : ''} (${reason}) -> Reemplaza: ${rep ? rep.name : 'Pendiente'}.`);
  showToast('Ausencia y reemplazo actualizados', 'info');
}

function markPresent(workerId) {
  if (!requireAdmin()) return;
  const w = getWorkerById(workerId);
  delete appState.shifts[currentShift].absences[workerId];
  saveAndSync('Reintegro', `${w ? w.name : ''} marcado PRESENTE en ${currentShift}.`);
  showToast('Trabajador reintegrado', 'ok');
}

/* ============================================================================
   RENDERIZADO DE TODAS LAS VISTAS
   ============================================================================ */
function renderAll() {
  renderTopAndBanner();
  renderDashboard();
  renderRotationView();
  renderAuditView();
  renderWorkers();
  renderHistoryView();
  applyAdminPermissionsUI();
}

function renderTopAndBanner() {
  const sd = appState.shifts[currentShift];
  const isPaused = sd.status === 'paused';

  const topBadge = document.getElementById('topOpStatusBadge');
  topBadge.className = isPaused ? 'badge badge-red' : 'badge badge-green';
  topBadge.innerHTML = isPaused
    ? '<span class="dot dot-red"></span> PAUSADO (SIN TRABAJO)'
    : '<span class="dot dot-green"></span> EN TRABAJO';

  const banner = document.getElementById('opBanner');
  banner.className = 'op-banner ' + (isPaused ? 'paused-work' : 'active-work');
  document.getElementById('opBannerTitle').textContent = isPaused
    ? `⏸️ OPERACIÓN PAUSADA — SIN TRABAJO (${sd.pauseReason})`
    : '✅ OPERACIÓN ACTIVA — ROTACIÓN HABILITADA';
  document.getElementById('opBannerDesc').textContent = isPaused
    ? `Congelada desde ${sd.pausedAt || 'ahora'}. No avanza ni se salta personas al reanudar.`
    : `Turno ${currentShift} operando en Ciclo #${sd.cycleNumber}.`;

  const btnAdvTop = document.getElementById('btnAdvanceTop');
  const btnPauseTop = document.getElementById('btnTogglePauseTop');
  const btnPauseRot = document.getElementById('btnPauseRotView');

  btnAdvTop.disabled = isPaused || !isAdmin;
  if (isPaused) {
    btnPauseTop.className = 'btn btn-green admin-only';
    btnPauseTop.textContent = '▶️ Reanudar Trabajo';
    btnPauseRot.className = 'btn btn-green admin-only';
    btnPauseRot.textContent = '▶️ Reanudar Rotación';
  } else {
    btnPauseTop.className = 'btn btn-red admin-only';
    btnPauseTop.textContent = '⏸️ Pausar por Falta de Trabajo';
    btnPauseRot.className = 'btn btn-red admin-only';
    btnPauseRot.textContent = '⏸️ Pausar Rotación';
  }
}

function renderStationOccupantHTML(occ) {
  if (!occ) return `<div class="worker-assigned-box"><span class="badge badge-red">Sin Trabajador Asignado</span></div>`;
  if (occ.isAbsent) {
    return `
      <div class="worker-assigned-box" style="border-color:var(--red-500); background:var(--red-50); color:var(--navy-900);">
        <div style="font-size:12px; font-weight:700; color:var(--red-700); text-decoration:line-through;">
          ${occ.titular.name} (Ausente: ${occ.reason})
        </div>
        ${occ.replacedBy
          ? `<div class="worker-name-lg" style="color:var(--green-700); margin-top:4px;">↪ ${occ.replacedBy.name}</div>
             <span class="badge badge-green" style="margin-top:4px;">REEMPLAZO ACTIVO</span>`
          : `<div class="worker-name-lg" style="color:var(--red-700); margin-top:4px;">⚠ Sin Reemplazo</div>`}
      </div>
    `;
  }
  return `
    <div class="worker-assigned-box">
      <div class="worker-name-lg">${occ.actual.name}</div>
      <div class="btn-row" style="margin-top:6px;">
        <span class="badge ${occ.actual.type === 'FIJO' ? 'badge-turq' : 'badge-navy'}">${occ.actual.type}</span>
        ${occ.actual.code ? `<span class="badge badge-turq">${occ.actual.code}</span>` : ''}
      </div>
    </div>
  `;
}

function renderDashboard() {
  const sd = appState.shifts[currentShift];
  const fijosCount = appState.workers.filter(w => w.shift === currentShift && w.type === 'FIJO').length;
  const relCount = appState.workers.filter(w => w.type === 'RELEVISTA').length;
  const absKeys = Object.keys(sd.absences);
  const repCount = absKeys.filter(id => sd.absences[id].replacementId).length;
  const assignedMods = new Set([...sd.m7_12.slot1, ...sd.m7_12.slot2, ...sd.m7_12.slot3, ...sd.m7_12.slot4]);

  document.getElementById('kpiCycle').textContent = `#${sd.cycleNumber}`;
  document.getElementById('kpiShiftName').textContent = `Turno ${currentShift}`;
  document.getElementById('kpiActiveCount').textContent = sd.queue.length;
  document.getElementById('kpiFixedReliefCount').textContent = `${fijosCount} Fijos / ${relCount} Relevistas`;
  document.getElementById('kpiAbsentCount').textContent = absKeys.length;
  document.getElementById('kpiReplacedCount').textContent = `${repCount} con reemplazo`;
  document.getElementById('kpiM712Coverage').textContent = `${assignedMods.size}/6`;

  const coreGrid = document.getElementById('coreStationsGrid');
  const occ16 = sd.queue[0] ? resolveSlotOccupant(sd, sd.queue[0]) : null;
  const occAud = sd.queue[5] ? resolveSlotOccupant(sd, sd.queue[5]) : null;
  const occInd = sd.queue[6] ? resolveSlotOccupant(sd, sd.queue[6]) : null;

  coreGrid.innerHTML = `
    <div class="station-card unit-1-6">
      <span class="station-tag">Unidad Única Indivisible</span>
      <div style="font-size:20px; font-weight:900;">📦 Módulos 1 al 6</div>
      <div style="font-size:12px; color:var(--turq-200); font-weight:600;">Operan siempre agrupados como una sola unidad.</div>
      ${renderStationOccupantHTML(occ16)}
    </div>
    <div class="station-card">
      <span class="station-tag">Área Central</span>
      <div style="font-size:20px; font-weight:900;">🏢 Auditorio</div>
      <div class="card-subtitle">Puesto rotativo asignado en cola automática.</div>
      ${renderStationOccupantHTML(occAud)}
    </div>
    <div class="station-card">
      <span class="station-tag">Control de Calidad</span>
      <div style="font-size:20px; font-weight:900;">🔍 Auditoría Independiente</div>
      <div class="card-subtitle">Verificación independiente en rotación del turno.</div>
      ${renderStationOccupantHTML(occInd)}
    </div>
  `;

  document.getElementById('m712CoverageBar').innerHTML =
    '<strong style="font-size:12px;">Cobertura 7–12:</strong>' +
    MODULES_7_12.map(m => `<span class="badge ${assignedMods.has(m) ? 'badge-green' : 'badge-red'}">M${m} ${assignedMods.has(m) ? '✓' : 'Falta'}</span>`).join('');

  const slots = [
    { key: 'slot1', qIdx: 1, title: 'Trabajador #1 (M7–12)' },
    { key: 'slot2', qIdx: 2, title: 'Trabajador #2 (M7–12)' },
    { key: 'slot3', qIdx: 3, title: 'Trabajador #3 (M7–12)' },
    { key: 'slot4', qIdx: 4, title: 'Trabajador #4 (M7–12)' }
  ];

  document.getElementById('m712WorkersGrid').innerHTML = slots.map(sl => {
    const occ = sd.queue[sl.qIdx] ? resolveSlotOccupant(sd, sd.queue[sl.qIdx]) : null;
    const activeMods = sd.m7_12[sl.key] || [];
    return `
      <div class="m712-worker-box">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="badge badge-navy">${sl.title}</span>
          <span class="badge badge-turq">${activeMods.length} mód.</span>
        </div>
        ${renderStationOccupantHTML(occ)}
        <div class="module-chips">
          ${MODULES_7_12.map(m => {
            const sel = activeMods.includes(m);
            return `<button class="mod-chip ${sel ? 'selected' : ''}" ${!isAdmin ? 'disabled' : ''} onclick="toggleModule712('${sl.key}', ${m})">M${m}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
}

function renderRotationView() {
  const sd = appState.shifts[currentShift];
  document.getElementById('rotCycleBadge').textContent = `Ciclo #${sd.cycleNumber}`;
  document.getElementById('rotShiftLabel').textContent = currentShift;

  // Vista previa próximo ciclo
  const previewDiv = document.getElementById('nextRotationPreview');
  if (sd.queue.length >= 2) {
    const nextQueue = [...sd.queue.slice(1), sd.queue[0]];
    previewDiv.innerHTML = nextQueue.slice(0, 7).map((id, idx) => {
      const occ = resolveSlotOccupant(sd, id);
      const name = occ ? (occ.actual ? occ.actual.name : occ.titular.name + ' (Sin Reemplazo)') : '-';
      return `<div class="preview-row"><span>${getSlotLabel(idx)}</span><span>${name}</span></div>`;
    }).join('');
  } else {
    previewDiv.innerHTML = '<span class="badge badge-red">Cola insuficiente</span>';
  }

  const list = document.getElementById('rotationQueueList');
  if (!sd.queue.length) {
    list.innerHTML = '<span class="badge badge-red">Sin trabajadores en cola</span>';
    return;
  }

  list.innerHTML = sd.queue.map((wId, idx) => {
    const occ = resolveSlotOccupant(sd, wId);
    if (!occ) return '';
    return `
      <div class="queue-item ${occ.isAbsent ? 'absent-row' : ''}">
        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
          <span class="queue-pos">${idx + 1}</span>
          <div>
            <div style="font-weight:800; font-size:15px;">
              ${occ.titular.name}
              <span class="badge ${occ.titular.type === 'FIJO' ? 'badge-turq' : 'badge-navy'}">${occ.titular.type}</span>
              ${occ.isAbsent ? `<span class="badge badge-red">AUSENTE (${occ.reason})</span>` : ''}
            </div>
            <div class="card-subtitle">
              Puesto: <strong>${getSlotLabel(idx)}</strong>
              ${occ.isAbsent && occ.replacedBy ? ` • <strong style="color:var(--green-700);">Cubre: ${occ.replacedBy.name}</strong>` : ''}
            </div>
          </div>
        </div>
        <div class="btn-row admin-only">
          <button class="btn btn-outline btn-sm" onclick="moveQueueItem(${idx}, -1)" ${idx === 0 ? 'disabled' : ''}>⬆️</button>
          <button class="btn btn-outline btn-sm" onclick="moveQueueItem(${idx}, 1)" ${idx === sd.queue.length - 1 ? 'disabled' : ''}>⬇️</button>
          ${occ.isAbsent
            ? `<button class="btn btn-green btn-sm" onclick="markPresent('${wId}')">✅ Presente</button>`
            : `<button class="btn btn-red btn-sm" onclick="openAbsenceModal('${wId}')">🚨 Ausencia</button>`}
          <button class="btn btn-outline btn-sm" onclick="removeWorkerFromQueue('${wId}')">Quitar</button>
        </div>
      </div>
    `;
  }).join('');
}

function renderAuditView() {
  const sd = appState.shifts[currentShift];
  const occAud = sd.queue[5] ? resolveSlotOccupant(sd, sd.queue[5]) : null;
  const occInd = sd.queue[6] ? resolveSlotOccupant(sd, sd.queue[6]) : null;

  document.getElementById('auditStationSummary').innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">🏢 Responsable Auditorio (${currentShift})</div></div>
      ${renderStationOccupantHTML(occAud)}
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">🔍 Responsable Auditoría Independiente (${currentShift})</div></div>
      ${renderStationOccupantHTML(occInd)}
    </div>
  `;

  syncAuditorNameSuggestion();
  document.getElementById('auditTotalBadge').textContent = `${appState.audits.length} registros`;

  document.getElementById('auditsTableBody').innerHTML = appState.audits.slice(0, 80).map(a => {
    const cls = a.result === 'Conforme' ? 'badge-green' : (a.result === 'Observación' ? 'badge-turq' : 'badge-red');
    return `
      <tr>
        <td style="white-space:nowrap;">${a.at}</td>
        <td><span class="badge badge-navy">${a.shift}</span></td>
        <td><strong>${a.area}</strong></td>
        <td>${a.target}</td>
        <td>${a.responsible}</td>
        <td><span class="badge ${cls}">${a.result}</span></td>
        <td>${a.notes}</td>
      </tr>
    `;
  }).join('');
}

function renderWorkers() {
  const filterType = document.getElementById('filterWorkerType').value;
  const query = (document.getElementById('searchWorkerInput').value || '').toLowerCase().trim();
  const sd = appState.shifts[currentShift];
  document.getElementById('absShiftLabel').textContent = currentShift;

  const filtered = appState.workers.filter(w => {
    const matchType = filterType === 'ALL' || w.type === filterType;
    const matchText = !query || w.name.toLowerCase().includes(query) || (w.code && w.code.toLowerCase().includes(query));
    return matchType && matchText;
  });

  document.getElementById('workersTableBody').innerHTML = filtered.map(w => {
    const abs = sd.absences[w.id];
    const rep = abs && abs.replacementId ? getWorkerById(abs.replacementId) : null;
    const inQueue = sd.queue.includes(w.id);

    return `
      <tr>
        <td><strong>${w.name}</strong>${w.code ? `<div class="card-subtitle">${w.code}</div>` : ''}</td>
        <td><span class="badge ${w.type === 'FIJO' ? 'badge-turq' : 'badge-navy'}">${w.type}</span></td>
        <td>${w.shift}</td>
        <td>${abs ? `<span class="badge badge-red">Ausente: ${abs.reason}</span>` : `<span class="badge badge-green">Presente</span>`}</td>
        <td>${rep ? `<span class="badge badge-green">${rep.name}</span>` : (abs ? '<span class="badge badge-red">Pendiente</span>' : '—')}</td>
        <td class="admin-only">
          <div class="btn-row">
            <button class="btn btn-outline btn-sm" onclick="editWorker('${w.id}')">✏️</button>
            ${abs
              ? `<button class="btn btn-green btn-sm" onclick="markPresent('${w.id}')">Presente</button>`
              : `<button class="btn btn-red btn-sm" onclick="openAbsenceModal('${w.id}')">Ausencia</button>`}
            ${!inQueue ? `<button class="btn btn-turq btn-sm" onclick="addWorkerToQueue('${w.id}')">+ Cola</button>` : ''}
            <button class="btn btn-red btn-sm" onclick="deleteWorker('${w.id}')">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const absEntries = Object.entries(sd.absences);
  const absDiv = document.getElementById('absencesSummaryList');
  if (!absEntries.length) {
    absDiv.innerHTML = '<span class="badge badge-green">Sin ausencias registradas en este turno.</span>';
  } else {
    absDiv.innerHTML = absEntries.map(([wId, info]) => {
      const w = getWorkerById(wId);
      const rep = info.replacementId ? getWorkerById(info.replacementId) : null;
      return `
        <div class="queue-item absent-row">
          <div>
            <strong>${w ? w.name : wId}</strong> — <strong style="color:var(--red-700);">${info.reason}</strong>
            <div class="card-subtitle">
              Reemplazo: ${rep ? `<strong style="color:var(--green-700);">${rep.name}</strong>` : '<strong style="color:var(--red-700);">Sin asignar</strong>'} (${info.at})
            </div>
          </div>
          <div class="btn-row admin-only">
            <button class="btn btn-outline btn-sm" onclick="openAbsenceModal('${wId}')">Cambiar Reemplazo</button>
            <button class="btn btn-green btn-sm" onclick="markPresent('${wId}')">Reintegrar</button>
          </div>
        </div>
      `;
    }).join('');
  }
}

function renderHistoryView() {
  const q = (document.getElementById('searchHistoryInput').value || '').toLowerCase().trim();
  const filtered = appState.history.filter(h =>
    !q || h.event.toLowerCase().includes(q) || h.detail.toLowerCase().includes(q) || h.shift.toLowerCase().includes(q)
  );
  document.getElementById('historyTableBody').innerHTML = filtered.slice(0, 150).map(h => `
    <tr>
      <td style="white-space:nowrap;">${h.at}</td>
      <td><span class="badge badge-navy">${h.shift}</span></td>
      <td><strong>${h.event}</strong></td>
      <td>${h.detail}</td>
    </tr>
  `).join('');
}

/* ============================================================================
   REPORTES PDF Y EXCEL
   ============================================================================ */
function buildCurrentAssignmentRows() {
  const sd = appState.shifts[currentShift];
  const rows = [];

  const pushStation = (label, mods, idx) => {
    const occ = sd.queue[idx] ? resolveSlotOccupant(sd, sd.queue[idx]) : null;
    rows.push([
      label,
      mods,
      occ ? (occ.actual ? occ.actual.name : 'SIN REEMPLAZO') : 'Sin Asignar',
      occ ? occ.titular.type : '-',
      occ && occ.isAbsent ? `Ausente (${occ.titular.name}) - ${occ.reason}` : 'Activo'
    ]);
  };

  pushStation('Módulos 1 al 6 (Unidad Única)', 'M1, M2, M3, M4, M5, M6', 0);
  ['slot1', 'slot2', 'slot3', 'slot4'].forEach((sk, i) => {
    const mods = (sd.m7_12[sk] || []).map(m => 'M' + m).join(', ') || 'Sin módulos';
    pushStation(`Módulos 7–12 (Trabajador #${i + 1})`, mods, i + 1);
  });
  pushStation('Auditorio', 'Área Auditorio', 5);
  pushStation('Auditoría Independiente', 'Control Independiente', 6);
  return rows;
}

function exportPDF() {
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const sd = appState.shifts[currentShift];

    doc.setFillColor(10, 31, 60);
    doc.rect(0, 0, 210, 28, 'F');
    doc.setFillColor(0, 180, 216);
    doc.rect(0, 28, 210, 2.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('PU – PICKING UNITARIO | REPORTE OPERATIVO', 14, 13);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Turno: ${currentShift}  |  Ciclo: #${sd.cycleNumber}  |  Estado: ${sd.status === 'paused' ? 'PAUSADO' : 'EN TRABAJO'}`, 14, 21);

    doc.setTextColor(10, 31, 60);
    doc.setFontSize(9);
    doc.text(`Emitido: ${new Date().toLocaleString('es-CL')}`, 14, 37);

    doc.autoTable({
      startY: 42,
      head: [['Estación', 'Módulos', 'Trabajador', 'Tipo', 'Estado']],
      body: buildCurrentAssignmentRows(),
      headStyles: { fillColor: [10, 31, 60], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [242, 252, 254] },
      styles: { textColor: [10, 31, 60], lineColor: [179, 238, 250], lineWidth: 0.3, fontSize: 9 }
    });

    const audRows = appState.audits.slice(0, 15).map(a => [a.at, a.area, a.target, a.responsible, a.result]);
    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 8,
      head: [['Fecha', 'Área', 'Módulo', 'Responsable', 'Resultado']],
      body: audRows.length ? audRows : [['Sin registros', '-', '-', '-', '-']],
      headStyles: { fillColor: [0, 150, 199], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [242, 252, 254] },
      styles: { textColor: [10, 31, 60], lineColor: [179, 238, 250], lineWidth: 0.3, fontSize: 8 }
    });

    const absRows = Object.entries(sd.absences).map(([wId, info]) => {
      const w = getWorkerById(wId);
      const r = info.replacementId ? getWorkerById(info.replacementId) : null;
      return [w ? w.name : wId, info.reason, r ? r.name : 'SIN REEMPLAZO', info.at];
    });
    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 8,
      head: [['Ausente', 'Motivo', 'Reemplazo', 'Registro']],
      body: absRows.length ? absRows : [['Sin ausencias', '-', '-', '-']],
      headStyles: { fillColor: [220, 38, 38], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [254, 242, 242] },
      styles: { textColor: [10, 31, 60], lineColor: [254, 226, 226], lineWidth: 0.3, fontSize: 8 }
    });

    doc.save(`PU_Picking_${currentShift}_Ciclo${sd.cycleNumber}.pdf`);
    showToast('Reporte PDF descargado', 'ok');
  } catch (err) {
    showToast('Error PDF: ' + err.message, 'err');
  }
}

function exportExcel() {
  try {
    const sd = appState.shifts[currentShift];
    const wb = XLSX.utils.book_new();

    const ws1 = XLSX.utils.aoa_to_sheet([
      ['PU – PICKING UNITARIO', `Turno: ${currentShift}`, `Ciclo: #${sd.cycleNumber}`],
      [],
      ['Estación', 'Módulos', 'Trabajador', 'Tipo', 'Estado'],
      ...buildCurrentAssignmentRows()
    ]);
    XLSX.utils.book_append_sheet(wb, ws1, 'Asignación Actual');

    const ws2 = XLSX.utils.aoa_to_sheet([
      ['ID', 'Nombre', 'Tipo', 'Turno', 'Código', 'Estado Hoy', 'Reemplazo'],
      ...appState.workers.map(w => {
        const abs = sd.absences[w.id];
        const rep = abs && abs.replacementId ? getWorkerById(abs.replacementId) : null;
        return [w.id, w.name, w.type, w.shift, w.code || '', abs ? `Ausente (${abs.reason})` : 'Presente', rep ? rep.name : ''];
      })
    ]);
    XLSX.utils.book_append_sheet(wb, ws2, 'Trabajadores');

    const ws3 = XLSX.utils.aoa_to_sheet([
      ['Fecha', 'Turno', 'Área', 'Módulo', 'Responsable', 'Resultado', 'Detalle'],
      ...appState.audits.map(a => [a.at, a.shift, a.area, a.target, a.responsible, a.result, a.notes])
    ]);
    XLSX.utils.book_append_sheet(wb, ws3, 'Auditorías');

    const ws4 = XLSX.utils.aoa_to_sheet([
      ['Fecha', 'Turno', 'Evento', 'Detalle'],
      ...appState.history.map(h => [h.at, h.shift, h.event, h.detail])
    ]);
    XLSX.utils.book_append_sheet(wb, ws4, 'Historial');

    XLSX.writeFile(wb, `PU_Picking_${currentShift}_Ciclo${sd.cycleNumber}.xlsx`);
    showToast('Excel (.xlsx) descargado', 'ok');
  } catch (err) {
    showToast('Error Excel: ' + err.message, 'err');
  }
}

function exportJSONBackup() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PU_Picking_Respaldo_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importJSONBackup(event) {
  if (!requireAdmin()) return;
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      if (!imported.shifts || !imported.workers) throw new Error('Archivo inválido');
      if (!imported.audits) imported.audits = [];
      appState = imported;
      saveAndSync('Respaldo Restaurado', 'Datos cargados desde JSON.');
      showToast('Respaldo importado', 'ok');
    } catch (err) {
      showToast('Error JSON: ' + err.message, 'err');
    }
  };
  reader.readAsText(file);
}

function clearHistoryLogs() {
  if (!requireAdmin()) return;
  if (!confirm('¿Limpiar el historial de movimientos?')) return;
  appState.history = [];
  saveAndSync('Historial Limpiado', 'Reinicio del historial por Administrador.');
}

async function resetToDefaultStructure() {
  if (!requireAdmin()) return;
  if (!confirm('¿Restablecer plantilla inicial?')) return;
  const pinHash = appState.adminPinHash;
  appState = createInitialState();
  appState.adminPinHash = pinHash;
  saveAndSync('Plantilla Restablecida', 'Estructura inicial cargada.');
}

/* ============================================================================
   ADMIN, NAVEGACIÓN Y UTILIDADES
   ============================================================================ */
function openAdminModal() {
  document.getElementById('adminLoginForm').style.display = isAdmin ? 'none' : 'block';
  document.getElementById('adminLogoutForm').style.display = isAdmin ? 'block' : 'none';
  document.getElementById('adminPinInput').value = '';
  openModal('adminModal');
  if (!isAdmin) setTimeout(() => document.getElementById('adminPinInput').focus(), 100);
}

async function verifyAdminPin() {
  const pin = document.getElementById('adminPinInput').value;
  if (!pin) return;
  const hashed = await hashPin(pin);
  if (hashed === appState.adminPinHash) {
    isAdmin = true;
    closeModal('adminModal');
    renderAll();
    showToast('Modo Administrador activado', 'ok');
  } else {
    showToast('PIN incorrecto', 'err');
  }
}

function logoutAdmin() {
  isAdmin = false;
  closeModal('adminModal');
  renderAll();
  showToast('Cambiado a Modo Lectura', 'info');
}

async function changeAdminPin() {
  if (!requireAdmin()) return;
  const np = document.getElementById('newAdminPin').value.trim();
  if (np.length < 4) {
    showToast('Mínimo 4 caracteres', 'err');
    return;
  }
  appState.adminPinHash = await hashPin(np);
  document.getElementById('newAdminPin').value = '';
  saveAndSync('Clave Admin Actualizada', 'Nuevo PIN configurado.');
  showToast('PIN actualizado en todos los dispositivos', 'ok');
}

function requireAdmin() {
  if (isAdmin) return true;
  showToast('Inicia sesión como Administrador para editar', 'err');
  openAdminModal();
  return false;
}

function applyAdminPermissionsUI() {
  const topBtn = document.getElementById('topAdminBtn');
  const sideBtn = document.getElementById('sidebarAdminBtn');
  if (isAdmin) {
    topBtn.className = 'btn btn-green btn-sm';
    topBtn.textContent = '🔓 Admin Activo';
    sideBtn.className = 'btn btn-green btn-sm';
    sideBtn.textContent = '🔓 Admin Activo (Cerrar)';
  } else {
    topBtn.className = 'btn btn-primary btn-sm';
    topBtn.textContent = '🔐 Modo Lectura';
    sideBtn.className = 'btn btn-turq btn-sm';
    sideBtn.textContent = '🔓 Acceso Administrador';
  }

  document.querySelectorAll('.admin-only').forEach(el => {
    if (el.tagName === 'TH' || el.tagName === 'TD') {
      el.style.display = isAdmin ? '' : 'none';
    } else if (el.classList.contains('card')) {
      el.style.display = isAdmin ? '' : 'none';
    } else if (el.tagName === 'BUTTON' || el.tagName === 'LABEL') {
      el.disabled = !isAdmin;
      el.style.opacity = isAdmin ? '1' : '0.5';
    } else {
      el.style.display = isAdmin ? '' : 'none';
    }
  });
}

function switchView(viewName) {
  document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
  document.getElementById('view-' + viewName).classList.add('active');
  document.querySelectorAll('.nav-btn, .mobile-nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.view === viewName);
  });
}

function changeShift(shiftName) {
  currentShift = shiftName;
  document.querySelectorAll('.shift-pill').forEach(p => p.classList.toggle('active', p.dataset.shift === shiftName));
  document.getElementById('wShift').value = shiftName;
  renderAll();
}

function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function showToast(msg, type = 'info') {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => t.remove(), 3400);
}

window.addEventListener('DOMContentLoaded', () => {
  checkUrlShareParam();
  initFirebaseFromStorage();
  renderAll();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});