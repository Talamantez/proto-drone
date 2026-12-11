// "Fly now": skip any setup that has not been done and jump into a simulation. It is a learning shortcut,
// so it is offered everywhere: the header, the map's bottom bar, every tour card and the map's run button.
import { $, setHint } from './util.js';
import { S } from './state.js';
import { heritageIssues, loadPreset } from './challenges.js';
import { cancelDraw } from './missions.js';
import { tourEnd } from './tour.js';

// `keepTour` is for the map's run button during the tour's "Fly it" step, where the tour should carry on to the next step.
export function flyNow({ keepTour = false } = {}) {
  if (!keepTour) tourEnd();
  // A half-drawn area: use it if it already has enough corners, otherwise drop it and fall back to the starter.
  if (S.drawing) { if ($('btnFinish').disabled) cancelDraw(); else $('btnFinish').click(); }
  let blocked = false;
  if (S.mission && !S.running && S.mission.params.heritage && heritageIssues().length) {
    blocked = true; loadPreset('demo');   // never tick a heritage pre-flight checklist on someone's behalf
  }
  if (!S.mission) loadPreset('demo');
  else if (S.mission.status === 'complete') $('btnReset').click();
  if (blocked) setHint('That mission needs its heritage checklist ticked, so Fly now loaded the starter mission instead.');
  if (!S.running) $('btnRun').click();
}
// The header and bottom-bar button follow the run: Fly now to start, Pause while flying, Resume when paused. It is never disabled.
const flyMode = () => S.drawing ? 'fly' : S.running ? 'pause' : $('btnRun').textContent === 'Resume' ? 'resume' : 'fly';
const LABEL = { fly: '✈ Fly now', pause: '⏸ Pause', resume: '▶ Resume' };
function syncFlyButtons() { const label = LABEL[flyMode()]; for (const id of ['btnFly', 'dbFly']) $(id).textContent = label; }
const press = () => flyMode() === 'fly' ? flyNow() : $('btnRun').click();
$('btnFly').onclick = press;
$('dbFly').onclick = press;
const watch = new MutationObserver(syncFlyButtons);
watch.observe($('btnRun'), { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
watch.observe($('drawBar'), { attributes: true, attributeFilter: ['class'] });
syncFlyButtons();
