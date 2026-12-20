import { enhanceSchoolHistory } from './school-history-motion.js';

const initial = document.getElementById('school-history-initial');
const caption = initial.querySelector('.school-history-photo-caption');
const scenes = [...initial.querySelectorAll('[data-history-scene]')];
const links = [...initial.querySelectorAll('.trilho-ponto')];
const milestones = [...initial.querySelectorAll('.tl-item')];

enhanceSchoolHistory(initial, (active) => {
  caption.textContent = milestones[active].querySelector('h3').textContent;
  scenes.forEach((scene, index) => {
    const current = index === active;
    scene.classList.toggle('ativa', current);
    if (scene.matches('img')) {
      if (current) scene.removeAttribute('aria-hidden');
      else scene.setAttribute('aria-hidden', 'true');
    }
    milestones[index].classList.toggle('ativo', current);
    links[index].classList.toggle('aceso', index <= active);
    if (current) links[index].setAttribute('aria-current', 'true');
    else links[index].removeAttribute('aria-current');
  });
});
