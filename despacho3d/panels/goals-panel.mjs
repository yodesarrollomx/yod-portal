// M17-05 · Panel diferido de Metas y Tareas (O05: 0 bytes de goals.mjs en el arranque inicial).
// Reemplaza DurableGoalsPanel.tsx sin React, conservando al 100 % el contrato de DurableGoals.
import {
  DEFAULT_DURABLE_GOAL,
  DurableGoals,
  watchGoals,
  goalDisplay,
  taskDisplay,
  goalReviewActions
} from '../goals.mjs?v=m1705';
export { GoalHandoff, buildGoalPrompt, goalAvailability } from '../goal-handoff.mjs?v=m1705';

const INTENTIONS = Object.freeze({
  approve: 'Acepto el resultado y sus evidencias. Esta meta quedará cerrada; esto no aprueba el Plan de Potencial ni una decisión de negocio.',
  resume: 'Quiero reanudar esta meta con la lectura actual del expediente. El agente conservará las evidencias ya guardadas.',
  stop: 'Quiero detener esta meta. Se conservará lo guardado y se cancelará el trabajo que siga en ejecución.'
});

export function mount(host, {
  state: officeState = null,
  conversation = null,
  selection = null,
  active = true,
  doc = host?.ownerDocument || document
} = {}) {
  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  let disposed = false;
  let currentSelection = selection || conversation?.selection || officeState?.getSelection?.() || null;
  let review = null;
  const draft = { ...DEFAULT_DURABLE_GOAL };

  const controller = new DurableGoals({
    transport: () => officeState?.getTransport?.(),
    getContext: () => ({
      selection: conversation?.selection || currentSelection,
      busy: Boolean(conversation?.busy || conversation?.stale)
    }),
    onUnauthorized: () => {
      conversation?.forgetProfile?.();
      conversation?.close?.();
    }
  });

  let modelState = controller.state();
  const unsub = controller.subscribe(next => {
    modelState = next;
    if (review && !modelState.model?.goals?.some(g => g.goal_id === review.id && g.revision === review.revision)) {
      review = null;
    }
    paint();
  });

  let stopWatch = null;
  function syncWatch(isActive) {
    stopWatch?.(); stopWatch = null;
    if (!isActive || !currentSelection?.goals?.ready) {
      controller.hide();
      return;
    }
    stopWatch = watchGoals(controller, { visible: () => doc.visibilityState !== 'hidden' });
  }

  function paint() {
    if (disposed) return;
    host.replaceChildren();
    const sel = conversation?.selection || currentSelection;
    if (sel?.goals?.ready !== true) {
      const sec = el('section', null, 'dossier-section');
      sec.append(
        el('h2', 'Tareas del agente'),
        el('p', 'El seguimiento automático de metas y evidencias en Sheets todavía no está activado en el motor.'),
        el('p', 'La conversación y su historial están en la pestaña Conversación.', 'muted')
      );
      host.append(sec);
      return;
    }

    const workerReady = Boolean(sel.goals.worker_ready);
    const goals = modelState.model?.goals || [];
    const activeGoal = goals.some(g => !['stopped', 'completed'].includes(g.status));
    const disabled = Boolean(modelState.busy || modelState.pending);

    const sec = el('section', null, 'dossier-section durable-goals');
    const head = el('div', null, 'durable-goals-head');
    head.append(el('h2', 'Metas y tareas'));
    const refBtn = el('button', modelState.busy ? 'Actualizando…' : 'Actualizar tareas', 'btn');
    refBtn.type = 'button';
    refBtn.disabled = Boolean(modelState.busy);
    refBtn.addEventListener('click', () => { void controller.read(); });
    head.append(refBtn);
    sec.append(
      head,
      el('p', 'El agente organiza el trabajo en tareas y guarda aquí sus resultados con evidencia. Las metas y sus avances se recuperan de Sheets.'),
      el('p', 'Herramientas de esta fase: consultar el expediente, planificar tareas y guardar evidencias.', 'durable-tools')
    );

    if (!workerReady) {
      const p = el('p', 'La última comprobación no encontró el motor disponible. Las metas guardadas quedarán en espera hasta que se conecte.', 'conversation-notice');
      p.setAttribute('role', 'status');
      sec.append(p);
    }
    if (modelState.notice) {
      const p = el('p', modelState.notice, 'conversation-notice');
      p.setAttribute('role', 'status');
      sec.append(p);
    }
    if (modelState.pending) {
      const box = el('div', null, 'durable-pending');
      box.append(el('p', 'Hay un guardado sin confirmar. Puedes consultar el estado o reintentar exactamente la misma acción.'));
      const b = el('button', 'Reintentar guardado', 'btn');
      b.type = 'button'; b.disabled = Boolean(modelState.busy);
      b.addEventListener('click', () => { void controller.retry(); });
      box.append(b);
      sec.append(box);
    }
    if (!modelState.model) {
      sec.append(el('p', modelState.busy ? 'Consultando las metas guardadas…' : 'Actualiza para consultar las metas del expediente.', 'muted'));
    } else if (!goals.length) {
      sec.append(el('p', 'Todavía no hay metas guardadas.', 'muted'));
    }

    const list = el('div', null, 'durable-goal-list');
    for (const goal of goals) {
      const card = el('article', null, 'dossier-record durable-goal');
      const gh = el('div', null, 'durable-goal-heading');
      gh.append(el('h3', goal.title), el('span', goalDisplay(goal).label, `durable-state durable-state-${goal.status}`));
      card.append(gh, el('p', goal.instruction), el('p', `Resultado esperado: ${goal.criterion}`, 'dossier-meta'));
      if (goal.summary) {
        const sum = el('div', null, 'durable-summary');
        sum.append(el('h4', 'Resultado y siguientes pasos'), el('p', goal.summary));
        card.append(sum);
      }
      if (goal.tasks?.length) {
        const ol = el('ol', null, 'durable-tasks');
        for (const task of goal.tasks) {
          const li = el('li');
          const th = el('div', null, 'durable-goal-heading');
          th.append(el('h4', task.title), el('span', taskDisplay(task, goal), 'durable-state'));
          li.append(th, el('p', `Comprobación: ${task.criterion}`, 'dossier-meta'));
          if (task.summary) li.append(el('p', task.summary));
          ol.append(li);
        }
        card.append(ol);
      }
      const actions = el('div', null, 'durable-actions');
      for (const actKey of goalReviewActions(goal)) {
        const b = el('button', actKey === 'approve' ? 'Aceptar resultado' : actKey === 'resume' ? 'Reanudar meta' : 'Detener meta', actKey === 'approve' ? 'btn btn-good' : 'btn');
        b.type = 'button';
        b.disabled = disabled || (actKey === 'resume' && activeGoal && goal.status === 'stopped');
        b.addEventListener('click', () => { review = { id: goal.goal_id, revision: goal.revision, action: actKey }; paint(); });
        actions.append(b);
      }
      card.append(actions);
      if (review?.id === goal.goal_id) {
        const rev = el('div', null, 'durable-review');
        rev.append(el('p', INTENTIONS[review.action] || ''));
        const okBtn = el('button', review.action === 'approve' ? 'Sí, aceptar resultado' : review.action === 'resume' ? 'Sí, reanudar' : 'Sí, detener', 'btn btn-good');
        okBtn.type = 'button'; okBtn.disabled = disabled;
        okBtn.addEventListener('click', async () => { if (await controller.review(review.id, review.action)) { review = null; paint(); } });
        const cancelBtn = el('button', 'Cancelar', 'btn');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => { review = null; paint(); });
        rev.append(okBtn, cancelBtn);
        card.append(rev);
      }
      list.append(card);
    }
    sec.append(list);

    const createBox = el('details', null, 'durable-create');
    createBox.append(el('summary', 'Definir una meta manualmente'));
    const form = el('form', null, 'goal-form');
    const nameInput = el('input'); nameInput.maxLength = 160; nameInput.required = true; nameInput.value = draft.title;
    nameInput.addEventListener('input', () => { draft.title = nameInput.value; });
    const instInput = el('textarea'); instInput.maxLength = 4000; instInput.rows = 4; instInput.required = true; instInput.value = draft.instruction;
    instInput.addEventListener('input', () => { draft.instruction = instInput.value; });
    const critInput = el('textarea'); critInput.maxLength = 1000; critInput.rows = 3; critInput.required = true; critInput.value = draft.criterion;
    critInput.addEventListener('input', () => { draft.criterion = critInput.value; });
    const l1 = el('label', 'Nombre'); l1.append(nameInput);
    const l2 = el('label', 'Qué quieres lograr'); l2.append(instInput);
    const l3 = el('label', 'Cómo sabrás que está listo'); l3.append(critInput);
    const submitBtn = el('button', 'Guardar meta y poner en cola', 'btn btn-good');
    submitBtn.type = 'submit';
    submitBtn.disabled = disabled || !modelState.model || activeGoal;
    form.append(l1, l2, l3, submitBtn);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      await controller.create(draft);
    });
    createBox.append(form);
    sec.append(createBox);
    host.append(sec);
  }

  syncWatch(active);
  paint();

  return {
    controller,
    update(ctx = {}) {
      if (ctx.selection !== undefined) currentSelection = ctx.selection;
      if (typeof ctx.active === 'boolean') syncWatch(ctx.active);
      paint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopWatch?.(); stopWatch = null;
      unsub?.();
      controller.hide();
      host.replaceChildren();
    }
  };
}
