import { sessionData } from '../offline/storage.js';

export function scoreKey(candidateId, criterion) {
  return candidateId + '_' + criterion;
}

const key = location.pathname.replace(/\/$/, '') + '?turmaId=' + new URLSearchParams(location.search).get('turmaId');
const storageKey = 'ficha:' + key;

function sameSession(first, second) {
  return first.owner === second.owner && first.session === second.session;
}

function locked(action) {
  return navigator.locks ? navigator.locks.request(storageKey, action) : action();
}

export async function offlineEvaluation() {
  const record = await sessionData(storageKey);
  if (!record) return null;
  return { ...record.data, fromOfflineShell: true };
}

export function prepareEvaluation(data) {
  return locked(() => sessionData(storageKey, previous => {
    const queue = previous?.queue || {};
    if (previous && !sameSession(previous.data.offline, data.offline) && Object.keys(queue).length) {
      throw new Error('Esta ficha tem notas pendentes de outra sessão neste aparelho. Avise a Secretaria.');
    }
    const snapshot = {
      offline: data.offline, evaluatorName: data.evaluatorName, turmaId: data.turmaId,
      turma: { ritmos_avaliados: data.turma?.ritmos_avaliados },
      candidates: data.candidates.map(({ id, name, gender, presence }) => ({ id, name, gender, presence })),
      currentScores: data.currentScores, commonCriteria: data.commonCriteria,
      maleCriteria: data.maleCriteria, femaleCriteria: data.femaleCriteria,
    };
    return { data: snapshot, queue };
  }));
}

export function readEvaluation(data) {
  return sessionData(storageKey).then(record =>
    record && sameSession(record.data.offline, data.offline) ? record : null);
}

export function saveLocally(data, changes) {
  return locked(() => sessionData(storageKey, record => {
    if (!record || !sameSession(record.data.offline, data.offline)) throw new Error('Reabra a ficha com conexão.');
    for (const { candidateId, criterion, base, value } of changes) {
      const id = scoreKey(candidateId, criterion);
      const old = record.queue[id];
      if (old && Object.hasOwn(old, 'conflict')) continue;
      // Preserve a compensating change if an earlier batch may have reached the server.
      record.queue[id] = {
        id: candidateId, criterion, value,
        base: old?.base ?? base, revision: crypto.randomUUID(),
      };
    }
    return record;
  }));
}

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, {
      cache: 'no-store', ...options, signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('Servidor indisponível. As notas já gravadas neste aparelho continuam na fila.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || response.redirected) {
    throw new Error(payload.message || 'Confira sua sessão e o PIN para sincronizar as notas.');
  }
  return payload;
}

export function syncEvaluation(data) {
  return locked(async () => {
    let record = await readEvaluation(data);
    if (!record) throw new Error('Reabra a ficha com conexão.');
    if (!Object.values(record.queue).some(entry => !Object.hasOwn(entry, 'conflict'))) return record;
    const url = '/api/audicao-offline/notas/' + data.turmaId;
    const { csrf, workspace } = await request(url);
    if (!sameSession(data.offline, workspace)) throw new Error('A sessão mudou. Avise a Secretaria antes de encerrar a avaliação.');
    let queue;
    while ((queue = Object.values(record.queue).filter(entry => !Object.hasOwn(entry, 'conflict')).slice(0, 150)).length) {
      const result = await request(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ owner: workspace.owner, session: workspace.session, changes: queue }),
      });
      const conflicts = new Map(result.conflicts.map(item => [scoreKey(item.id, item.criterion), item.current]));
      record = await sessionData(storageKey, latest => {
        if (!latest || !sameSession(latest.data.offline, workspace)) throw new Error('Reabra a ficha com conexão.');
        for (const sent of queue) {
          const id = scoreKey(sent.id, sent.criterion);
          const current = latest.queue[id];
          if (!current || current.revision !== sent.revision) continue;
          const scores = latest.data.currentScores[sent.id] ||= {};
          if (conflicts.has(id)) {
            current.conflict = conflicts.get(id);
            scores[sent.criterion] = current.conflict;
          } else {
            scores[sent.criterion] = sent.value;
            delete latest.queue[id];
          }
        }
        return latest;
      });
    }
    return record;
  });
}

export function resolveConflict(data, id, keepLocal) {
  return locked(() => sessionData(storageKey, record => {
    if (!record || !sameSession(record.data.offline, data.offline)) throw new Error('Reabra a ficha com conexão.');
    const entry = record.queue[id];
    if (!entry || !Object.hasOwn(entry, 'conflict')) return record;
    if (keepLocal) {
      entry.base = entry.conflict;
      entry.revision = crypto.randomUUID();
      delete entry.conflict;
    } else delete record.queue[id];
    return record;
  }));
}

export function clearEvaluation(data) {
  return locked(() => sessionData(storageKey, record => {
    if (!record || !sameSession(record.data.offline, data.offline)) return record;
    if (Object.keys(record.queue).length) throw new Error('Sincronize as notas pendentes antes de sair.');
    return null;
  }));
}

export async function enableOfflineReload() {
  if (!navigator.serviceWorker) return false;
  const scope = '/evaluate/';
  const active = await navigator.serviceWorker.register('/evaluation-worker.js', { scope, updateViaCache: 'none' });
  if (active.active && navigator.serviceWorker.controller) return true;
  return new Promise(resolve => {
    const onChange = () => {
      if (navigator.serviceWorker.controller) finish(true);
    };
    const timer = setTimeout(() => finish(false), 10000);
    function finish(ready) {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      resolve(ready);
    }
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    onChange();
  });
}
